// The pieces taken over from ari: note lines, snippets, file tree, shortcuts, drafts, the README
// reader, resubmission checks, the timeline and the scan time limit.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../public/lib');
const MD = require('../public/markdown');
const { compareRound, RoundStore, bulletLines } = require('../server/rounds');
const { buildTimeline } = require('../server/timeline');
const { cleanSnippets, cleanChecklist } = require('../server/library');
const { withTimeout } = require('../server/analyze');

const NOTE = 'Hey! Thanks.\n\n- Add a demo link.\n- Add a screenshot.\n\nShip it again after.';

test('note lines: added into the list, removed whole, never twice', () => {
  const added = L.addLine(NOTE, '- Explain how to run it.');
  assert.equal(added, 'Hey! Thanks.\n\n- Add a demo link.\n- Add a screenshot.\n- Explain how to run it.\n\nShip it again after.');
  assert.equal(L.addLine(added, '- Explain how to run it.'), added);
  assert.equal(L.dropLine(added, '- Add a demo link.'), 'Hey! Thanks.\n\n- Add a screenshot.\n- Explain how to run it.\n\nShip it again after.');
  // a line that only starts the same way isn't a match
  assert.equal(L.hasLine(NOTE, '- Add a demo'), false);
  assert.equal(L.dropLine(NOTE, '- Add a demo'), NOTE);
  assert.equal(L.addLine('', '- x'), '- x');
  assert.equal(L.addLine('no bullets', '- x'), 'no bullets\n- x');
});

test('snippets: /name before the caret expands, mid-word slashes do not', () => {
  const snippets = [{ name: 'readme', body: 'Please expand the README.' }, { name: 'reship', body: 'Ship again.' }];
  assert.deepEqual(L.snippetQuery('Hi /rea', 7), { start: 3, query: 'rea' });
  assert.equal(L.snippetQuery('see a/b', 7), null);
  assert.deepEqual(L.matchSnippets(snippets, 're').map((s) => s.name), ['readme', 'reship']);
  assert.deepEqual(L.matchSnippets(snippets, 'ship').map((s) => s.name), ['reship']);
  const r = L.expandSnippet('Hi /rea and more', 7, snippets[0]);
  assert.equal(r.text, 'Hi Please expand the README. and more');
  assert.equal(r.caret, 'Hi Please expand the README.'.length);
});

test('file tree: totals roll up, time outside the repo is counted, single folders squash', () => {
  const tree = L.buildFileTree([
    { path: 'src/main/java/App.java', seconds: 3600, status: 'head' },
    { path: 'src/main/java/Old.java', seconds: 1800, status: 'history' },
    { path: 'README.md', seconds: 600, status: 'head' },
    { path: 'constructor/x.js', seconds: 60, status: 'head' },
  ]);
  assert.equal(tree.seconds, 6060);
  assert.equal(tree.outside, 1800);
  assert.equal(tree.dirs[0].name, 'src/main/java');
  assert.equal(tree.dirs[0].seconds, 5400);
  assert.equal(tree.dirs[0].files[1].inRepo, false);
  assert.equal(tree.files[0].name, 'README.md');
  assert.equal(tree.dirs[1].name, 'constructor');
});

test('shortcuts: bindings, overrides and typing', () => {
  const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });
  assert.equal(L.actionFor(key('j')), 'next');
  assert.equal(L.actionFor(key('J', { shiftKey: true })), 'next');
  assert.equal(L.actionFor(key('?', { shiftKey: true })), 'help');
  assert.equal(L.actionFor(key('Enter', { ctrlKey: true })), 'sendTyping');
  assert.equal(L.actionFor(key('Enter', { metaKey: true })), 'sendTyping');
  assert.equal(L.actionFor(key('n')), 'send');
  assert.equal(L.actionFor(key('j', { ctrlKey: true })), null);
  assert.equal(L.actionFor(key('n'), { next: 'n', send: 'm' }), 'next');
  assert.equal(L.actionFor(key('j'), { next: 'n' }), null);
  assert.equal(L.worksWhileTyping('mod+Enter'), true);
  assert.equal(L.worksWhileTyping('j'), false);
  assert.equal(L.bindingOf(key('Shift', { shiftKey: true })), null);
});

test('track and checklist', () => {
  const items = [{ label: 'a', tracks: ['software'] }, { label: 'b', tracks: ['hardware'] }, { label: 'c' }];
  assert.equal(L.trackOf(['web']), 'software');
  assert.equal(L.trackOf(['Other']), 'hardware');
  assert.deepEqual(L.checklistFor(items, 'hardware').map((i) => i.label), ['b', 'c']);
});

test('old drafts are pruned, recent ones and other keys stay', () => {
  const data = new Map([
    [L.draftKey('a', 'changes'), JSON.stringify({ at: 0 })],
    [L.draftKey('b', 'changes'), JSON.stringify({ at: 990 })],
    ['blanche:keys', '{}'],
  ]);
  const storage = { get length() { return data.size; }, key: (i) => [...data.keys()][i], getItem: (k) => data.get(k), removeItem: (k) => data.delete(k) };
  assert.equal(L.pruneDrafts(storage, 1000, 100), 1);
  assert.deepEqual([...data.keys()], [L.draftKey('b', 'changes'), 'blanche:keys']);
});

test('README: relative images load raw, links open on GitHub, unsafe URLs drop', () => {
  const repo = { owner: 'ana', name: 'app', defaultBranch: 'main' };
  const blocks = MD.parse([
    '# App', '', 'Hello **bold** and [docs](docs/guide.md) ![shot](./img/a.png)',
    '<img src="img/b.png" width="300"> <script>alert(1)</script>',
    '[bad](javascript:alert(1)) ![blob](https://github.com/ana/app/blob/main/c.png)',
    '', '- [x] done', '- two', '', '```js', 'const a = 1 < 2;', '```', '', '| a | b |', '| - | - |', '| 1 | 2 |',
  ].join('\n'), repo);
  assert.equal(blocks[0].t, 'h');
  const flat = JSON.stringify(blocks);
  assert.ok(flat.includes('https://raw.githubusercontent.com/ana/app/main/img/a.png'));
  assert.ok(flat.includes('https://raw.githubusercontent.com/ana/app/main/img/b.png'));
  assert.ok(flat.includes('https://github.com/ana/app/blob/main/docs/guide.md'));
  assert.ok(flat.includes('https://raw.githubusercontent.com/ana/app/main/c.png'));
  assert.ok(!flat.includes('javascript'));
  assert.ok(!flat.includes('<script>'));
  const list = blocks.find((b) => b.t === 'list');
  assert.equal(list.items[0].task, true);
  assert.equal(blocks.find((b) => b.t === 'code').v, 'const a = 1 < 2;');
  assert.equal(blocks.find((b) => b.t === 'table').rows[0].length, 2);
  assert.equal(MD.resolveUrl('a.png', null), null);
  assert.equal(MD.resolveUrl('//evil.example/x.png', 'https://raw.githubusercontent.com/a/b/HEAD/'), null);
});

test('resubmission from Blanche: gone is fixed, found is open, unread repo needs a check', () => {
  const saved = { sid: 'old', at: '2026-11-01T00:00:00Z', findings: [
    { id: 'demo-none', title: 'No demo link' }, { id: 'readme-no-images', title: 'No screenshot' }, { id: 'single-commit', title: '1 commit' },
  ] };
  const findings = [{ id: 'readme-no-images', note: 'x' }];
  const ok = compareRound({ sid: 'new', saved, decisions: [], findings, repo: { status: 'ok' } });
  assert.equal(ok.source, 'blanche');
  assert.deepEqual(ok.items.map((i) => i.status), ['fixed', 'open', 'fixed']);
  assert.equal(ok.allFixed, false);
  const limited = compareRound({ sid: 'new', saved, decisions: [], findings: [], repo: { status: 'ok', partial: true } });
  assert.deepEqual(limited.items.map((i) => i.status), ['fixed', 'check', 'check']);
  // the same ship (Blanche just sent it) isn't compared with itself
  assert.equal(compareRound({ sid: 'old', saved, decisions: [], findings, repo: {} }), null);
  const all = compareRound({ sid: 'new', saved: { ...saved, findings: [saved.findings[0]] }, findings: [], repo: { status: 'ok' } });
  assert.equal(all.allFixed, true);
});

test('resubmission from Terra: a bullet Blanche would still write is open, others need a check', () => {
  const decisions = [
    { decision: 'changes', createdAt: '2026-11-01T00:00:00Z', reviewer: { username: 'r1' }, noteToMaker: 'Hi\n- Add a screenshot.\n* Explain the streaks.\n' },
    { decision: 'changes', createdAt: '2026-10-01T00:00:00Z', noteToMaker: '- older' },
  ];
  const r = compareRound({ sid: 'x', saved: null, decisions, findings: [{ id: 'readme-no-images', title: 'No screenshot', note: 'Add a screenshot.' }], repo: { status: 'ok' } });
  assert.equal(r.source, 'terra');
  assert.equal(r.reviewer, 'r1');
  assert.deepEqual(r.items.map((i) => [i.id || null, i.status]), [['readme-no-images', 'open'], [null, 'check']]);
  // a newer request sent from Terra wins over an older Blanche record
  const newer = compareRound({ sid: 'x', saved: { sid: 'o', at: '2026-09-01T00:00:00Z', findings: [] }, decisions, findings: [], repo: {} });
  assert.equal(newer.source, 'terra');
  assert.equal(compareRound({ sid: 'x', saved: null, decisions: [{ decision: 'approved' }], findings: [] }), null);
  assert.deepEqual(bulletLines('- a\n  * b\nc\n• d'), ['a', 'b', 'd']);
});

test('round store keeps the last 10 per project', () => {
  const file = require('node:path').join(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'blanche-')), 'rounds.json');
  const store = new RoundStore(file);
  for (let i = 0; i < 12; i++) store.record('p', { sid: String(i) });
  assert.equal(new RoundStore(file).latest('p').sid, '11');
  assert.equal(new RoundStore(file).load().p.length, 10);
  assert.equal(store.latest('none'), null);
});

test('timeline is newest first with decisions and earlier versions, without journals', () => {
  const t = buildTimeline({
    shipment: { submittedAt: '2026-11-03T00:00:00Z', changesRounds: 1 },
    maker: { username: 'ana' },
    project: { parent: { ships: [{ weekLabel: 'Week 1', completedAt: '2026-10-01T00:00:00Z', seconds: 100 }] } },
    decisions: [{ decision: 'changes', reviewer: 'r1', createdAt: '2026-11-02T00:00:00Z', noteToMaker: 'fix it' }],
    devlogs: [{ title: 'Day 1', createdAt: '2026-11-01T00:00:00Z', creditedSeconds: 60 }],
  });
  assert.deepEqual(t.map((e) => e.kind), ['submitted', 'changes', 'version']);
  assert.equal(t[0].title, 'Shipped again');
  assert.equal(t[1].who, 'r1');
});

test('snippets and checklist are checked before saving', () => {
  assert.deepEqual(cleanSnippets([{ name: '/demo', body: 'x' }, { name: '', body: '' }]).value, [{ name: 'demo', body: 'x' }]);
  assert.match(cleanSnippets([{ name: 'a b', body: 'x' }]).error, /isn't a snippet name/);
  assert.match(cleanSnippets([{ name: 'a', body: 'x' }, { name: 'A', body: 'y' }]).error, /two snippets/);
  assert.match(cleanSnippets([{ name: 'a', body: ' ' }]).error, /no text/);
  assert.deepEqual(cleanChecklist([{ label: 'x', tracks: ['hardware', 'nope'] }, { label: ' ' }]).value, [{ label: 'x', tracks: ['hardware'] }]);
  assert.match(cleanChecklist([{ label: 'x', tracks: [] }]).error, /any track/);
});

test('a check that takes too long counts as failed', async () => {
  const slow = new Promise((r) => setTimeout(() => r('late'), 200));
  assert.deepEqual(await withTimeout(slow, 20, (e) => ({ status: 'error', error: e.message })), { status: 'error', error: 'no answer in 0s' });
  assert.equal(await withTimeout(Promise.resolve('ok'), 50, () => 'no'), 'ok');
  assert.equal(await withTimeout(Promise.reject(new Error('boom')), 50, (e) => e.message), 'boom');
});

test('a line added to an emptied list goes back under the intro', () => {
  const emptied = L.dropLine(NOTE.replace('- Add a screenshot.\n', ''), '- Add a demo link.');
  assert.equal(emptied, 'Hey! Thanks.\n\n\nShip it again after.');
  assert.equal(L.addLine('Please fix:\n\n\nThen reship.', '- x'), 'Please fix:\n\n- x\n\nThen reship.');
  assert.equal(L.addLine('Please fix:\nThen reship.', '- x'), 'Please fix:\n- x\n\nThen reship.');
});

test('submission date filter: presets, custom range, and unknown dates', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  const hoursAgo = (h) => new Date(now - h * 3600e3).toISOString();
  const keep = (filter, h) => L.inDateRange(hoursAgo(h), filter, now);
  assert.equal(keep({ preset: 'any' }, 500), true);
  assert.equal(keep(undefined, 500), true);
  assert.equal(keep({ preset: '24h' }, 23), true);
  assert.equal(keep({ preset: '24h' }, 25), false);
  assert.equal(keep({ preset: '7d' }, 160), true);
  assert.equal(keep({ preset: 'older3d' }, 71), false);
  assert.equal(keep({ preset: 'older3d' }, 73), true);
  assert.equal(keep({ preset: 'older7d' }, 169), true);
  // custom: either end may be left open; both empty filters nothing
  const from = new Date(now - 48 * 3600e3);
  const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
  assert.equal(keep({ preset: 'custom', from: local(from) }, 47), true);
  assert.equal(keep({ preset: 'custom', from: local(from) }, 49), false);
  assert.equal(keep({ preset: 'custom', to: local(from) }, 49), true);
  assert.equal(keep({ preset: 'custom', from: local(from), to: local(new Date(now - 24 * 3600e3)) }, 12), false);
  assert.equal(L.dateRange({ preset: 'custom', from: '', to: '' }, now), null);
  // a ship without a submission time only shows while nothing is filtered
  assert.equal(L.inDateRange(null, { preset: '24h' }, now), false);
  assert.equal(L.inDateRange(null, { preset: 'any' }, now), true);
});

test('platform filter: any picked platform matches, unknown and missing count as other', () => {
  assert.deepEqual([...L.platformKeys(['Windows', 'linux'])], ['windows', 'linux']);
  assert.deepEqual([...L.platformKeys(['android'])], ['other']);
  assert.deepEqual([...L.platformKeys([])], ['other']);
  assert.deepEqual([...L.platformKeys(undefined)], ['other']);
  assert.equal(L.onPlatform(['web'], []), true);
  assert.equal(L.onPlatform(['web'], undefined), true);
  assert.equal(L.onPlatform(['web', 'windows'], ['windows']), true);
  assert.equal(L.onPlatform(['linux'], ['windows', 'macos']), false);
  assert.equal(L.onPlatform(['macos'], ['windows', 'macos']), true);
  assert.equal(L.onPlatform([], ['other']), true);
  assert.equal(L.onPlatform(['other'], ['web']), false);
});
