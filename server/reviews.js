// "My reviews": every ship the signed-in reviewer decided. Two sources:
//  - Terra's decided lists (GET /review/queue?filter=approved|changes|rejected), kept to the items whose
//    decidedBy is this reviewer. Moves to fraud or an admin aren't in those lists.
//  - Blanche's own record of the decisions it sent (reviews.jsonl, plus the older writes.jsonl log), which
//    fills in fraud/admin moves and marks which decisions went through Blanche.
const fs = require('node:fs');

const FILTERS = { approved: 'approved', changes: 'changes', rejected: 'rejected' };
const VERDICT = { approve: 'approved', approved: 'approved', changes: 'changes', reject: 'rejected', rejected: 'rejected', fraud: 'fraud', admin: 'admin', send_fraud: 'fraud', send_admin: 'admin' };

const lc = (x) => String(x || '').trim().toLowerCase();
function identities(me) {
  const u = (me && (me.user || me)) || {};
  return new Set([u.id, u.username, u.displayName, u.slackId, u.githubLogin].map(lc).filter(Boolean));
}
// decidedBy has been seen as a username; accept an object or an id too
function deciderNames(item) {
  const d = item.decidedBy ?? item.reviewer ?? item.decider;
  if (!d) return [];
  if (typeof d === 'object') return [d.id, d.username, d.displayName].map(lc).filter(Boolean);
  return [lc(d)];
}

function readJsonl(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
}

// Decisions Blanche sent: the reviews file (with titles), and, for older ones, the write log.
function blancheRecords({ reviewsFile, logFile }) {
  const out = new Map(); // sid -> record (latest wins)
  for (const w of readJsonl(logFile)) {
    const m = /^\/review\/shipment\/([0-9a-f-]{36})\/(approve|changes|reject|send)$/.exec(w.path || '');
    if (!m || w.status !== 'ok') continue;
    const verdict = m[2] === 'send' ? VERDICT[(w.body && w.body.hold) || 'fraud'] : VERDICT[m[2]];
    out.set(m[1], { id: m[1], decision: verdict, decidedAt: w.at, source: 'blanche' });
  }
  for (const r of readJsonl(reviewsFile)) {
    if (!r.id) continue;
    out.set(r.id, { ...out.get(r.id), ...r, decision: VERDICT[r.decision] || r.decision, source: 'blanche' });
  }
  return out;
}

async function myReviews({ terra, reviewsFile, logFile }) {
  const me = await terra.me();
  const ids = identities(me);
  const items = new Map();
  const seen = new Map(); // decidedBy value -> count, to explain an empty result
  let listed = 0;
  const errors = [];
  for (const [filter, decision] of Object.entries(FILTERS)) {
    let list = [];
    try { list = await terra.queue('review', filter); } catch (e) { errors.push(`${filter}: ${e.message}`); continue; }
    listed += list.length;
    for (const i of list) {
      const names = deciderNames(i);
      for (const n of names) seen.set(n, (seen.get(n) || 0) + 1);
      if (!names.some((n) => ids.has(n))) continue;
      items.set(i.id, {
        id: i.id, title: i.title || i.projectTitle || '(untitled)', player: i.username || null, seconds: i.seconds || 0,
        weekNumber: i.weekNumber ?? null, platforms: i.platforms || [], decision: VERDICT[i.decision] || decision,
        decidedAt: i.decidedAt || null, source: 'terra',
        // where the ship ended up, which can differ from your decision (e.g. you asked for changes and it
        // was rejected later): completed / rejected / changes_requested / ...
        outcome: i.status || null,
      });
    }
  }
  const mine = blancheRecords({ reviewsFile, logFile });
  for (const [sid, r] of mine) {
    const t = items.get(sid);
    if (t) items.set(sid, { ...t, viaBlanche: true, decidedAt: t.decidedAt || r.decidedAt });
    else items.set(sid, { title: '(not in Terra\'s lists)', player: null, seconds: 0, platforms: [], ...r, viaBlanche: true });
  }
  let week = null;
  try {
    const st = await terra.stats();
    const row = (st.reviewers || []).find((x) => ids.has(lc(x.username)));
    week = { key: (st.week && st.week.key) || null, total: row ? row.total : 0, counts: row ? row.counts : {}, rank: row ? (st.reviewers || []).indexOf(row) + 1 : null, reviewers: (st.reviewers || []).length };
  } catch (e) { errors.push(`stats: ${e.message}`); }

  const list = [...items.values()].sort((a, b) => (Date.parse(b.decidedAt) || 0) - (Date.parse(a.decidedAt) || 0));
  const counts = { total: list.length };
  for (const r of list) counts[r.decision] = (counts[r.decision] || 0) + 1;
  const u = (me && (me.user || me)) || {};
  return {
    me: { username: u.username || null },
    items: list, counts, week, errors,
    // Terra listed decisions but none matched this account: show whose they were, so a mismatch in
    // how Terra names the reviewer is visible instead of looking like "no reviews"
    unmatched: !list.some((r) => r.source === 'terra') && listed ? [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k) : null,
  };
}

// Called after Blanche sends a decision, so the history has the title and player even for fraud moves.
function recordReview(reviewsFile, rec) {
  try { fs.appendFileSync(reviewsFile, JSON.stringify(rec) + '\n', { mode: 0o600 }); } catch {}
}

module.exports = { myReviews, recordReview, blancheRecords, identities, deciderNames };
