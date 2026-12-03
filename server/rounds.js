// Resubmissions: what was asked last time, and whether it's fixed now (after ari's fix verification).
// When Blanche sends "request changes", it remembers which findings were in the note, per project.
// When that project ships again, each of those findings is either gone (fixed), still found (open),
// or couldn't be checked this time. Requests sent from Terra's own page have no finding ids, so their
// bullet lines are matched against the notes Blanche would write now: still there means open,
// anything else needs a look.
const fs = require('node:fs');
const path = require('node:path');

// findings that need the repo to have been read before their absence means anything
const REPO_RULES = /^(readme-|release-|repo-|single-commit|commit-burst|fork|tiny-repo|no-build|leetcode|school|tutorial)/;
// findings that need the live demo check
const DEMO_RULES = /^demo-(broken|slow|login)$/;

class RoundStore {
  constructor(file) {
    this.file = file;
    this.data = null;
  }

  load() {
    if (this.data) return this.data;
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = {}; }
    return this.data;
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
  }

  latest(projectId) {
    const list = this.load()[projectId];
    return list && list.length ? list[list.length - 1] : null;
  }

  record(projectId, round) {
    if (!projectId) return;
    const all = this.load();
    const list = all[projectId] || [];
    list.push(round);
    all[projectId] = list.slice(-10);
    this.save();
  }

  seed(rounds) {
    const all = this.load();
    for (const [pid, list] of Object.entries(rounds)) if (!all[pid]) all[pid] = list;
    this.save();
  }
}

const reviewerName = (r) => (typeof r === 'string' ? r : r && (r.username || r.displayName || r.name)) || null;
const isChanges = (d) => /change/i.test(String(d && d.decision));

function bulletLines(note) {
  return String(note || '').split('\n').map((l) => /^\s*[-*•]\s+(.*\S)\s*$/.exec(l)).filter(Boolean).map((m) => m[1]);
}

// -> null, or { source, at, reviewer, note, items: [{ id?, title, note, status }], fixed, total, allFixed }
function compareRound({ sid, saved, decisions, findings, repo, demoCheck }) {
  const terra = (decisions || []).filter(isChanges)
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))[0] || null;
  const savedAt = saved ? Date.parse(saved.at) : NaN;
  const terraAt = terra ? Date.parse(terra.createdAt) : NaN;
  // Blanche's record is used when it's for an earlier ship and it is the latest request
  // (sent within a few minutes of Terra's, or Terra's list doesn't have it)
  const useSaved = saved && saved.sid !== sid && (!terra || !Number.isFinite(terraAt) || savedAt >= terraAt - 10 * 60e3);
  const now = new Map(findings.map((f) => [f.id, f]));
  const repoRead = repo && repo.status === 'ok' && !repo.partial;
  const demoRead = !!demoCheck;

  let items;
  let base;
  if (useSaved) {
    base = { source: 'blanche', at: saved.at, reviewer: saved.reviewer || null, note: saved.note || '' };
    items = (saved.findings || []).map((f) => {
      const status = now.has(f.id) ? 'open'
        : (REPO_RULES.test(f.id) && !repoRead) || (DEMO_RULES.test(f.id) && !demoRead) ? 'check'
        : 'fixed';
      return { id: f.id, title: f.title, note: f.note, status };
    });
  } else if (terra) {
    base = { source: 'terra', at: terra.createdAt || null, reviewer: reviewerName(terra.reviewer), note: terra.noteToMaker || '' };
    const notes = new Map(findings.filter((f) => f.note).map((f) => [f.note.trim(), f]));
    items = bulletLines(terra.noteToMaker).map((line) => {
      const f = notes.get(line.trim());
      return f ? { id: f.id, title: f.title, note: line, status: 'open' } : { title: line, note: line, status: 'check' };
    });
  } else return null;

  const fixed = items.filter((i) => i.status === 'fixed').length;
  return { ...base, items, fixed, total: items.length, allFixed: items.length > 0 && fixed === items.length };
}

module.exports = { RoundStore, compareRound, bulletLines, reviewerName };
