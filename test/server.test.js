// End-to-end against the demo-mode server: every sample ship lands in the bucket it was built for,
// and decisions go through the request guards.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.BLANCHE_DEMO = '1';
process.env.BLANCHE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'blanche-'));
const { server } = require('../server/index');
const { uuid } = require('../server/fixtures');

let base;
test.before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => server.close());

const get = (p) => fetch(base + p).then((r) => r.json());
const post = (p, body, headers = { 'X-Blanche': '1' }) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('every sample ship gets the expected verdict', async () => {
  const expected = {
    1: ['changes', 'demo-none'], 2: ['changes', 'demo-source'], 3: ['changes', 'demo-render'], 4: ['changes', 'demo-video'],
    5: ['changes', 'demo-broken'], 6: ['changes', 'readme-no-images'], 7: ['changes', 'readme-template'], 8: ['reject', 'school'],
    9: ['fraud', 'danger-flags'], 10: ['fraud', 'double-dip'], 11: ['changes', 'release-source-only'], 12: ['changes', 'demo-streamlit'],
    13: ['clean', null], 14: ['clean', 'fixes-done'],
  };
  for (const [n, [verdict, id]] of Object.entries(expected)) {
    const a = await get(`/api/analyze/${uuid(Number(n))}`);
    assert.equal(a.verdict, verdict, `ship ${n} ${a.ship.title}: ${JSON.stringify(a.findings.map((f) => f.id))}`);
    if (id) assert.ok(a.findings.some((f) => f.id === id), `ship ${n} missing ${id}`);
    assert.match(a.links.verlock, /^https:\/\/verlock\.hackclub\.dev\/\?r=https%3A%2F%2Fgithub\.com%2F/);
  }
});

test('queue carries scan results', async () => {
  const q = await get('/api/queue');
  assert.equal(q.items.length, 14);
  assert.ok(q.items.filter((i) => i.analysis && i.analysis.easy).length >= 8);
});

test('writes need the X-Blanche header and a real note', async () => {
  const sid = uuid(1);
  assert.equal((await post(`/api/decide/${sid}`, { verdict: 'changes', note: 'x'.repeat(40) }, {})).status, 403);
  assert.equal((await post(`/api/decide/${sid}`, { verdict: 'changes', note: 'short' })).status, 400);
  assert.equal((await post(`/api/decide/${sid}`, { verdict: 'approve', note: 'x'.repeat(40) })).status, 400);
  // fetch drops a custom Host header, so use http directly (DNS rebinding check)
  const status = await new Promise((resolve, reject) => {
    const u = new URL(base);
    require('node:http').get({ host: u.hostname, port: u.port, path: '/api/status', headers: { Host: 'evil.example' } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject);
  });
  assert.equal(status, 421);
});

test('dry run shows claim then decision; live run removes it from the queue', async () => {
  const sid = uuid(1);
  const dry = await (await post(`/api/decide/${sid}`, { verdict: 'changes', note: 'Please add a demo link people can open.' })).json();
  assert.equal(dry.dryRun, true);
  assert.deepEqual(dry.steps.map((s) => `${s.method} ${s.path}`), [`POST /review/shipment/${sid}/claim`, `POST /review/shipment/${sid}/changes`]);
  assert.equal(dry.steps[1].body.evidenceVersion, 1);
  const live = await (await post(`/api/decide/${sid}`, { verdict: 'changes', note: 'Please add a demo link people can open.', dryRun: false })).json();
  assert.equal(live.dryRun, false);
  assert.ok(!(await get('/api/queue')).items.some((i) => i.id === sid));
  const fraud = await (await post(`/api/decide/${uuid(9)}`, { verdict: 'fraud', note: 'Danger flag: scripted heartbeats.' })).json();
  assert.deepEqual(fraud.steps[1].body, { hold: 'fraud', note: 'Danger flag: scripted heartbeats.' });
});

test('stale evidence is refused', async () => {
  const r = await post(`/api/decide/${uuid(2)}`, { verdict: 'changes', note: 'Please link a build, not the repo.', evidenceVersion: 0 });
  assert.equal(r.status, 409);
});

test('resubmissions are checked against the last changes request', async () => {
  const fixed = await get(`/api/analyze/${uuid(14)}`);
  assert.equal(fixed.resubmission.source, 'blanche');
  assert.equal(fixed.resubmission.allFixed, true);
  const terra = await get(`/api/analyze/${uuid(6)}`);
  assert.equal(terra.resubmission.source, 'terra');
  assert.deepEqual(terra.resubmission.items.map((i) => i.status), ['open', 'check']);
  assert.ok(terra.findings.find((f) => f.id === 'readme-no-images').repeat);
  assert.ok(terra.timeline.some((e) => e.kind === 'changes'));
  assert.ok(terra.files.length > 0);
  const q = await get('/api/queue');
  assert.deepEqual(q.items.find((i) => i.id === uuid(14)).analysis.resub, { fixed: 2, total: 2, allFixed: true });
});

test('a live changes request remembers only the findings left in the note', async () => {
  const sid = uuid(5);
  const a = await get(`/api/analyze/${sid}`);
  const ids = a.findings.filter((f) => f.verdict === 'changes' && f.note).map((f) => f.id);
  assert.ok(ids.length >= 2);
  const r = await post(`/api/decide/${sid}`, { verdict: 'changes', note: 'Please fix the demo link and the README.', dryRun: false, findingIds: [ids[0], 'made-up'] });
  assert.equal(r.status, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(process.env.BLANCHE_DATA, 'rounds.json'), 'utf8'));
  const round = saved[a.ship.projectId].at(-1);
  assert.deepEqual(round.findings.map((f) => f.id), [ids[0]]);
  assert.equal(round.sid, sid);
});

test('snippets and checklist save, refuse bad input, and reset', async () => {
  const before = await get('/api/status');
  assert.ok(before.snippets.length && before.checklist.length);
  assert.equal((await post('/api/settings', { snippets: [{ name: 'bad name', body: 'x' }] })).status, 400);
  assert.equal((await post('/api/settings', { snippets: [{ name: 'hi', body: 'Hello!' }], checklist: [{ label: 'Tried it', tracks: ['software'] }] })).status, 200);
  const after = await get('/api/status');
  assert.deepEqual(after.snippets, [{ name: 'hi', body: 'Hello!' }]);
  assert.deepEqual(after.checklist, [{ label: 'Tried it', tracks: ['software'] }]);
  await post('/api/settings', { resetLibrary: true });
  assert.deepEqual((await get('/api/status')).snippets, before.snippets);
});
