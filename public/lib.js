'use strict';
// Pure helpers shared by the dashboard and the tests: note lines, snippets, the file tree,
// shortcuts, checklist tracks and local drafts. No DOM and no network in here.
(function (root, factory) {
  const lib = factory();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.BlancheLib = lib;
})(this, () => {
  // ---------- note lines (from ari's cutNotes) ----------
  // Whole lines only: one note can be the start of another, or sit inside a longer sentence.
  const linesOf = (text) => text.split('\n').map((l) => l.trim());

  function lineStart(text, line) {
    if (!line.trim()) return -1;
    const wanted = linesOf(line.trim());
    const lines = linesOf(text);
    for (let start = 0; start + wanted.length <= lines.length; start++) {
      if (wanted.every((w, i) => lines[start + i] === w)) return start;
    }
    return -1;
  }

  const hasLine = (text, line) => lineStart(text, line) >= 0;

  // Adds the line after the note's last bullet (so it lands in the list, above the sign-off). Never adds a line that's already there.
  function addLine(text, line) {
    if (!line.trim() || hasLine(text, line)) return text;
    if (!text.trim()) return line;
    const lines = text.split('\n');
    let last = -1;
    lines.forEach((l, i) => { if (/^\s*[-*•]\s/.test(l)) last = i; });
    if (last < 0) {
      // no bullets left: put it back under the intro ("...need fixing:"), else at the end
      const intro = lines.findIndex((l) => /:\s*$/.test(l));
      if (intro < 0) return `${text.trimEnd()}\n${line}`;
      const at = lines[intro + 1] === '' ? intro + 2 : intro + 1;
      lines.splice(at, 0, line);
      if (at < lines.length - 1 && lines[at + 1].trim() && !/^\s*[-*•]\s/.test(lines[at + 1])) lines.splice(at + 1, 0, '');
      return lines.join('\n');
    }
    lines.splice(last + 1, 0, line);
    return lines.join('\n');
  }

  function dropLine(text, line) {
    const start = lineStart(text, line);
    if (start < 0) return text;
    const lines = text.split('\n');
    lines.splice(start, linesOf(line.trim()).length);
    return lines.join('\n');
  }

  const bullet = (note) => `- ${note}`;

  // ---------- snippets ----------
  // A snippet is typed as /name. Returns the /word right before the caret, if it starts a word.
  function snippetQuery(text, caret) {
    const before = text.slice(0, caret);
    const m = /(^|\s)\/([a-z0-9_-]*)$/i.exec(before);
    if (!m) return null;
    return { start: caret - m[2].length - 1, query: m[2].toLowerCase() };
  }

  function matchSnippets(snippets, query) {
    const q = (query || '').toLowerCase();
    const list = (snippets || []).filter((s) => s.name.toLowerCase().includes(q));
    return list.sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name));
  }

  function expandSnippet(text, caret, snippet) {
    const q = snippetQuery(text, caret);
    if (!q) return null;
    const next = text.slice(0, q.start) + snippet.body + text.slice(caret);
    return { text: next, caret: q.start + snippet.body.length };
  }

  const SNIPPET_NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/i;

  // ---------- file tree (from ari's fileTree) ----------
  // files: [{ path, seconds, status }]. status "head" means the file is in the repo now.
  function buildFileTree(files) {
    const root = { name: '', path: '', dirs: [], files: [], seconds: 0, outside: 0 };
    const byPath = new Map([['', root]]);
    const dirFor = (p) => {
      if (byPath.has(p)) return byPath.get(p);
      const cut = p.lastIndexOf('/');
      const parent = dirFor(cut >= 0 ? p.slice(0, cut) : '');
      const node = { name: p.slice(cut + 1), path: p, dirs: [], files: [], seconds: 0, outside: 0 };
      parent.dirs.push(node);
      byPath.set(p, node);
      return node;
    };
    for (const f of files || []) {
      const path = String(f.path || '').replace(/^\/+/, '');
      if (!path) continue;
      const cut = path.lastIndexOf('/');
      const dir = dirFor(cut >= 0 ? path.slice(0, cut) : '');
      const seconds = Math.max(0, Number(f.seconds) || 0);
      const inRepo = f.status === 'head';
      dir.files.push({ name: path.slice(cut + 1), path, seconds, status: f.status || 'none', inRepo });
      // every directory up the chain carries the total
      for (let p = dir.path; ; p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') {
        const d = byPath.get(p);
        d.seconds += seconds;
        if (!inRepo) d.outside += seconds;
        if (p === '') break;
      }
    }
    const sort = (d) => {
      d.dirs.sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
      d.files.sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
      d.dirs.forEach(sort);
    };
    sort(root);
    // a chain of single folders reads better as one row (src/main/java)
    const squash = (d) => {
      d.dirs = d.dirs.map((c) => {
        while (c.dirs.length === 1 && !c.files.length) c = { ...c.dirs[0], name: `${c.name}/${c.dirs[0].name}` };
        squash(c);
        return c;
      });
    };
    squash(root);
    return root;
  }

  // ---------- review track and checklist ----------
  // Terra marks hardware ships with the "other" platform (see the video rule in server/rules.js).
  const trackOf = (platforms) => ((platforms || []).map((p) => String(p).toLowerCase()).includes('other') ? 'hardware' : 'software');
  const checklistFor = (items, track) => (items || []).filter((i) => (i.tracks || ['software', 'hardware']).includes(track));

  // ---------- shortcuts (from ari's keybindRules) ----------
  // Ids are what's stored under blanche:keys in localStorage: never rename one.
  const SHORTCUTS = [
    { id: 'next', label: 'Next ship', key: 'j' },
    { id: 'prev', label: 'Previous ship', key: 'k' },
    { id: 'scan', label: 'Scan the queue', key: 's' },
    { id: 'rescan', label: 'Rescan this ship', key: 'r' },
    { id: 'verlock', label: 'Open in Verlock', key: 'v' },
    { id: 'terra', label: 'Open in Terra', key: 'o' },
    { id: 'tabChanges', label: 'Decision: request changes', key: 'c' },
    { id: 'tabReject', label: 'Decision: reject', key: 'x' },
    { id: 'tabFraud', label: 'Decision: move to fraud', key: 'f' },
    { id: 'tabApprove', label: 'Decision: approve', key: 'a' },
    { id: 'ignoreTop', label: 'Ignore the top finding', key: 'i' },
    { id: 'focusNote', label: 'Write in the note', key: 'e' },
    { id: 'send', label: 'Preview or send the decision', key: 'n' },
    { id: 'sendTyping', label: 'Preview or send, while typing', key: 'mod+Enter' },
    { id: 'help', label: 'Show shortcuts', key: '?' },
  ];

  // "mod" is Ctrl, or Cmd on a Mac. Shift only counts for named keys (Enter, ArrowUp...), since
  // a printed character like "?" already says whether Shift was held.
  function bindingOf(e) {
    if (['Control', 'Meta', 'Shift', 'Alt'].includes(e.key)) return null;
    const parts = [];
    if (e.metaKey || e.ctrlKey) parts.push('mod');
    if (e.altKey) parts.push('alt');
    const named = e.key.length > 1;
    if (e.shiftKey && named) parts.push('shift');
    parts.push(named ? e.key : e.key.toLowerCase() === e.key.toUpperCase() ? e.key : e.key.toLowerCase());
    return parts.join('+');
  }

  function bindings(overrides) {
    const o = overrides || {};
    return Object.fromEntries(SHORTCUTS.map((s) => [s.id, typeof o[s.id] === 'string' && o[s.id] ? o[s.id] : s.key]));
  }

  function actionFor(e, overrides) {
    const b = bindingOf(e);
    if (!b) return null;
    const map = bindings(overrides);
    return SHORTCUTS.find((s) => map[s.id] === b)?.id || null;
  }

  // Shortcuts without a modifier would eat typing, so they only fire outside text fields.
  const worksWhileTyping = (binding) => /^(mod|alt)\+/.test(binding);

  function prettyKey(binding, mac) {
    return binding.split('+').map((p) => ({ mod: mac ? '⌘' : 'Ctrl', alt: mac ? '⌥' : 'Alt', shift: '⇧', Enter: '↵', ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[p] || p)).join(mac ? '' : '+');
  }

  // ---------- submission date filter ----------
  // filter: { preset, from, to }. from/to are datetime-local strings ("2026-12-01T09:30"), read as local time.
  const DATE_PRESETS = [
    ['any', 'Submitted any time'],
    ['24h', 'Last 24 hours'],
    ['3d', 'Last 3 days'],
    ['7d', 'Last 7 days'],
    ['older3d', 'Older than 3 days'],
    ['older7d', 'Older than 7 days'],
    ['custom', 'Between dates…'],
  ];
  const HOUR = 3600e3;

  // -> { from, to } in ms (either may be null), or null when nothing is filtered
  function dateRange(filter, now) {
    const f = filter || {};
    const back = { '24h': 24, '3d': 72, '7d': 168 }[f.preset];
    if (back) return { from: now - back * HOUR, to: null };
    const older = { older3d: 72, older7d: 168 }[f.preset];
    if (older) return { from: null, to: now - older * HOUR };
    if (f.preset === 'custom') {
      const from = f.from ? Date.parse(f.from) : NaN;
      const to = f.to ? Date.parse(f.to) : NaN;
      if (!Number.isFinite(from) && !Number.isFinite(to)) return null;
      return { from: Number.isFinite(from) ? from : null, to: Number.isFinite(to) ? to : null };
    }
    return null;
  }

  function inDateRange(iso, filter, now) {
    const r = dateRange(filter, now);
    if (!r) return true;
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return false;
    return (r.from == null || t >= r.from) && (r.to == null || t <= r.to);
  }

  // ---------- platform filter ----------
  const PLATFORMS = [['web', 'Web'], ['windows', 'Windows'], ['macos', 'macOS'], ['linux', 'Linux'], ['other', 'Other']];
  const KNOWN_PLATFORMS = new Set(['web', 'windows', 'macos', 'linux']);

  // A ship's platforms as filter keys. Anything Terra sends that isn't web/windows/macos/linux,
  // or no platform at all, counts as "other".
  function platformKeys(platforms) {
    const keys = new Set((platforms || []).map((p) => {
      const k = String(p).toLowerCase();
      return KNOWN_PLATFORMS.has(k) ? k : 'other';
    }));
    if (!keys.size) keys.add('other');
    return keys;
  }

  // Matches when the ship runs on any of the picked platforms. Nothing picked matches everything.
  function onPlatform(platforms, picked) {
    if (!picked || !picked.length) return true;
    const keys = platformKeys(platforms);
    return picked.some((k) => keys.has(k));
  }

  // ---------- local drafts (from ari's draftAutosave) ----------
  const DRAFT_PREFIX = 'blanche:draft:';
  const draftKey = (sid, tab) => `${DRAFT_PREFIX}${sid}:${tab}`;

  function pruneDrafts(storage, now, maxAgeMs) {
    const gone = [];
    for (let i = storage.length - 1; i >= 0; i--) {
      const k = storage.key(i);
      if (!k || !k.startsWith(DRAFT_PREFIX)) continue;
      let at = 0;
      try { at = JSON.parse(storage.getItem(k)).at || 0; } catch {}
      if (now - at > maxAgeMs) gone.push(k);
    }
    gone.forEach((k) => storage.removeItem(k));
    return gone.length;
  }

  return {
    hasLine, addLine, dropLine, bullet,
    snippetQuery, matchSnippets, expandSnippet, SNIPPET_NAME,
    buildFileTree, trackOf, checklistFor,
    DATE_PRESETS, dateRange, inDateRange,
    PLATFORMS, platformKeys, onPlatform,
    SHORTCUTS, bindingOf, bindings, actionFor, worksWhileTyping, prettyKey,
    draftKey, pruneDrafts,
  };
});
