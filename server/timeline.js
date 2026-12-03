// The ship's history, newest first, from what Terra's shipment page already returns (after ari's
// ship timeline): earlier versions of an update, devlogs, the submission, and every decision.
const { reviewerName } = require('./rounds');

const VERBS = [
  [/approv/i, 'approved', 'Approved'],
  [/change/i, 'changes', 'Changes requested'],
  [/reject/i, 'rejected', 'Rejected'],
  [/fraud/i, 'fraud', 'Sent to fraud'],
  [/admin/i, 'admin', 'Sent to an admin'],
];

function decisionKind(d) {
  const v = String(d || '');
  const hit = VERBS.find(([re]) => re.test(v));
  return hit ? { kind: hit[1], verb: hit[2] } : { kind: 'other', verb: v || 'Decision' };
}

const clip = (s, n) => {
  const t = String(s || '').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

function buildTimeline(d) {
  const s = d.shipment || {};
  const p = d.project || {};
  const events = [];
  if (s.submittedAt) events.push({ at: s.submittedAt, kind: 'submitted', title: s.changesRounds ? 'Shipped again' : 'Shipped', who: (d.maker || {}).username || null });
  for (const x of d.decisions || []) {
    const { kind, verb } = decisionKind(x.decision);
    events.push({ at: x.createdAt || null, kind, title: verb, who: reviewerName(x.reviewer), text: clip(x.noteToMaker, 2000) });
  }
  for (const x of d.devlogs || []) {
    events.push({ at: x.createdAt || null, kind: 'devlog', title: x.title || 'Devlog', seconds: x.creditedSeconds ?? x.hackatimeSeconds ?? null, text: clip(x.body, 600) });
  }
  for (const x of (p.parent && p.parent.ships) || []) {
    events.push({ at: x.completedAt || null, kind: 'version', title: `Earlier version${x.weekLabel ? ` (${x.weekLabel})` : ''}`, seconds: x.seconds ?? null });
  }
  return events.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)).slice(0, 80);
}

function pastShips(d) {
  return ((d.maker || {}).pastShips || []).slice(0, 30).map((x) => ({
    title: x.title || '(untitled)', weekNumber: x.weekNumber ?? null, status: x.status || null,
    seconds: x.overrideSeconds ?? null,
  }));
}

module.exports = { buildTimeline, pastShips, decisionKind };
