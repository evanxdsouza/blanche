'use strict';
// The extra cards on a ship (resubmission, checklist, timeline, files, README) and the
// snippets, shortcuts and library dialogs. Uses el(), ext(), hours() and state from app.js.
const L = window.BlancheLib;
const MD = window.BlancheMarkdown;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// ---------- local storage ----------
function stored(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function store(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
// ticks for one ship: checklist items and verified fixes
const checksKey = (sid) => L.draftKey(sid, 'checks');
function ticks(sid) { return stored(checksKey(sid)) || { list: {}, fixes: {} }; }
function setTick(sid, kind, key, on) {
  const t = ticks(sid);
  t[kind] = t[kind] || {};
  if (on) t[kind][key] = true; else delete t[kind][key];
  t.at = Date.now();
  store(checksKey(sid), t);
}
function forgetShip(sid) {
  for (const tab of ['changes', 'reject', 'fraud', 'checks']) store(L.draftKey(sid, tab), null);
}
L.pruneDrafts(localStorage, Date.now(), 14 * 24 * 3600e3);

function ago(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const m = Math.round((Date.now() - t) / 60e3);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}
const whenEl = (iso) => el('time', { datetime: iso, title: iso ? new Date(iso).toLocaleString() : '' }, ago(iso));

// ---------- resubmission ----------
const STATUS = { fixed: ['Fixed', 'clean'], open: ['Still there', 'changes'], check: ['Check it', 'warn'] };

// Blanche's own record of what it asked for (exact finding ids), shown inside the re-ship card.
function resubmissionSection(a) {
  const r = a.resubmission;
  if (!r) return null;
  const t = ticks(a.sid);
  const verified = r.items.filter((i, k) => i.status === 'fixed' || t.fixes[k]).length;
  return el('div', { class: `resub${r.allFixed ? ' all' : ''}` },
    el('h4', {}, `What Blanche asked for · ${verified} of ${r.total} done`),
    r.items.length ? el('ul', { class: 'fixes' }, r.items.map((i, k) => {
      const [label, cls] = STATUS[i.status];
      const box = i.status === 'fixed' ? null : el('label', { class: 'verify' },
        el('input', { type: 'checkbox', checked: !!t.fixes[k] || null, onchange: (e) => { setTick(a.sid, 'fixes', k, e.target.checked); renderDetail(); } }),
        'I checked: it\'s addressed');
      return el('li', { class: i.status },
        el('div', { class: 'ft' }, el('span', { class: `tag ${cls}` }, label), i.title),
        i.note && i.note !== i.title ? el('div', { class: 'fd' }, i.note) : null, box);
    })) : el('p', { class: 'fd' }, 'That request had no findings left in its note.'));
}

// Only when Terra's decision list doesn't have the request (so there's no re-ship card to sit in).
function resubmissionCard(a) {
  const r = a.resubmission;
  if (!r) return null;
  return el('div', { class: 'card reship' },
    el('h3', {}, 'Re-ship'),
    el('div', { class: 'rmeta' }, `Changes requested from Blanche${r.reviewer ? ` by ${r.reviewer}` : ''} · `, whenEl(r.at)),
    resubmissionSection(a));
}

// ---------- checklist ----------
function checklistItems(a) {
  return L.checklistFor(state.status.checklist, L.trackOf(a.ship.platforms));
}
function checklistCard(a) {
  const items = checklistItems(a);
  if (!items.length) return null;
  const t = ticks(a.sid);
  const done = items.filter((i) => t.list[i.label]).length;
  return el('div', { class: 'card checklist' },
    el('h3', {}, `Checklist · ${L.trackOf(a.ship.platforms)} · ${done}/${items.length}`),
    el('ul', {}, items.map((i) => el('li', {}, el('label', {},
      el('input', { type: 'checkbox', checked: t.list[i.label] || null, onchange: (e) => { setTick(a.sid, 'list', i.label, e.target.checked); renderDetail(); } }),
      i.label)))));
}
function uncheckedCount(a) {
  const t = ticks(a.sid);
  return checklistItems(a).filter((i) => !t.list[i.label]).length;
}

// ---------- timeline ----------
function timelineCard(a) {
  const ev = a.timeline || [];
  const past = a.pastShips || [];
  if (!ev.length && !past.length) return null;
  return el('div', { class: 'card timeline' }, el('h3', {}, 'History'),
    ev.length ? el('ol', { class: 'events' }, ev.map((e) => el('li', { class: e.kind },
      el('div', { class: 'et' }, el('b', {}, e.title), e.who ? ` · ${e.who}` : '', e.seconds != null ? ` · ${hours(e.seconds)}` : '', ' · ', whenEl(e.at)),
      e.text ? (e.kind === 'devlog' ? el('div', { class: 'fd' }, e.text) : el('details', {}, el('summary', {}, 'Note'), el('pre', { class: 'quote' }, e.text))) : null)))
      : null,
    past.length ? [el('h4', {}, `Other ships by ${a.ship.username}`),
      el('ul', { class: 'past' }, past.map((p) => el('li', {}, p.title,
        el('span', { class: 'fd' }, [p.weekNumber != null ? ` · week ${p.weekNumber}` : '', p.status ? ` · ${p.status}` : '', p.seconds != null ? ` · ${hours(p.seconds)}` : ''].join('')))))] : null);
}

// ---------- files ----------
function filesCard(a) {
  if (!(a.files || []).length) return null;
  const tree = L.buildFileTree(a.files);
  const total = tree.seconds || 1;
  const row = (name, node, isFile) => el('span', { class: 'row' },
    el('span', { class: 'name' }, name),
    isFile && !node.inRepo ? el('span', { class: 'tag fraud' }, node.status === 'history' ? 'deleted' : 'not in repo') : el('span'),
    !isFile && node.outside ? el('span', { class: 'out' }, `${hours(node.outside)} outside`) : el('span'),
    el('span', { class: 'bar' }, el('span', { style: `width:${Math.max(1, Math.round((node.seconds / total) * 100))}%` })),
    el('span', { class: 'h' }, hours(node.seconds)));
  const dir = (d, depth) => el('details', { open: depth === 0 || d.outside > 0 || null },
    el('summary', {}, row(`${d.name}/`, d, false)),
    el('div', { class: 'kids' }, d.dirs.map((c) => dir(c, depth + 1)), d.files.map((f) => el('div', { class: `file${f.inRepo ? '' : ' outside'}` }, row(f.name, f, true)))));
  return el('div', { class: 'card files' },
    el('h3', {}, `Time by file · ${hours(tree.seconds)}${tree.outside ? ` · ${hours(tree.outside)} on files not in the repo` : ''}`),
    el('div', { class: 'tree' }, tree.dirs.map((d) => dir(d, 0)), tree.files.map((f) => el('div', { class: `file${f.inRepo ? '' : ' outside'}` }, row(f.name, f, true)))),
    a.files.length >= 3000 ? el('p', { class: 'fd' }, 'Showing the 3000 files with the most time.') : null);
}

// ---------- README ----------
function inlineNodes(nodes) {
  return nodes.map((n) => {
    switch (n.t) {
      case 'text': return n.v;
      case 'code': return el('code', {}, n.v);
      case 'strong': return el('strong', {}, inlineNodes(n.c));
      case 'em': return el('em', {}, inlineNodes(n.c));
      case 'del': return el('del', {}, inlineNodes(n.c));
      case 'br': return el('br');
      case 'link': return ext(n.href, inlineNodes(n.c));
      case 'img': return el('img', { src: n.src, alt: n.alt, loading: 'lazy', referrerpolicy: 'no-referrer' });
      default: return '';
    }
  });
}
function blockNodes(blocks) {
  return blocks.map((b) => {
    switch (b.t) {
      case 'h': return el(`h${Math.min(6, b.level + 1)}`, {}, inlineNodes(b.c));
      case 'p': return el('p', {}, inlineNodes(b.c));
      case 'code': return el('pre', {}, el('code', {}, b.v));
      case 'quote': return el('blockquote', {}, blockNodes(b.c));
      case 'hr': return el('hr');
      case 'list': return el(b.ordered ? 'ol' : 'ul', { start: b.ordered && b.start > 1 ? b.start : null },
        b.items.map((i) => el('li', { class: i.task != null ? 'task' : null },
          i.task != null ? el('input', { type: 'checkbox', disabled: true, checked: i.task || null }) : null, blockNodes(i.c))));
      case 'table': return el('div', { class: 'table' }, el('table', {},
        el('thead', {}, el('tr', {}, b.head.map((c) => el('th', {}, inlineNodes(c))))),
        el('tbody', {}, b.rows.map((r) => el('tr', {}, r.map((c) => el('td', {}, inlineNodes(c))))))));
      default: return null;
    }
  });
}
function readmeView(repo) {
  if (!repo || !repo.readme) return null;
  const rendered = el('div', { class: 'md' }, blockNodes(MD.parse(repo.readme, repo)));
  const source = el('pre', { class: 'src', hidden: true }, repo.readme);
  const toggle = el('button', { class: 'link', onclick: () => {
    source.hidden = !source.hidden; rendered.hidden = !source.hidden;
    toggle.textContent = source.hidden ? 'Show source' : 'Show rendered';
  } }, 'Show source');
  return el('details', { class: 'readme', open: true }, el('summary', {}, 'README ', toggle), rendered, source);
}

// ---------- snippets in a textarea ----------
function attachSnippets(area, onChange) {
  const pop = el('ul', { class: 'snips', role: 'listbox', hidden: true });
  let matches = [];
  let pick = 0;
  const hide = () => { pop.hidden = true; matches = []; };
  const insert = (s) => {
    const r = L.expandSnippet(area.value, area.selectionStart, s);
    if (!r) return;
    area.value = r.text;
    area.setSelectionRange(r.caret, r.caret);
    hide();
    area.focus();
    onChange();
  };
  const show = () => {
    if (area.selectionStart !== area.selectionEnd) return hide();
    const q = L.snippetQuery(area.value, area.selectionStart);
    matches = q ? L.matchSnippets(state.status.snippets, q.query).slice(0, 6) : [];
    if (!matches.length) return hide();
    pick = Math.min(pick, matches.length - 1);
    pop.replaceChildren(...matches.map((s, k) => el('li', { role: 'option', 'aria-selected': String(k === pick),
      onmousedown: (e) => { e.preventDefault(); insert(s); } },
      el('b', {}, `/${s.name}`), el('span', {}, s.body.replace(/\s+/g, ' ').slice(0, 80)))));
    pop.hidden = false;
  };
  area.addEventListener('input', () => { pick = 0; show(); });
  area.addEventListener('click', show);
  area.addEventListener('blur', () => setTimeout(hide, 100));
  area.addEventListener('keydown', (e) => {
    if (pop.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { pick = (pick + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length; show(); }
    else if ((e.key === 'Tab' || e.key === 'Enter') && !e.metaKey && !e.ctrlKey) insert(matches[pick]);
    else if (e.key === 'Escape') hide();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  return el('div', { class: 'snipwrap' }, area, pop);
}

// ---------- shortcuts ----------
const keyOverrides = () => stored('blanche:keys') || {};
function renderKeys() {
  const map = L.bindings(keyOverrides());
  const list = $('#keys-list');
  list.replaceChildren(...L.SHORTCUTS.map((s) => {
    const btn = el('button', { class: 'ghost', onclick: () => capture(s, btn) }, el('kbd', {}, L.prettyKey(map[s.id], MAC)));
    return el('li', {}, el('span', {}, s.label), btn);
  }));
  $('#keys-hint').textContent = 'Click a key to change it, then press the new one. Esc cancels. Plain keys only work outside text fields; add Ctrl/⌘ for ones that should work while typing.';
}
function capture(s, btn) {
  btn.replaceChildren(el('kbd', {}, 'press a key…'));
  const onKey = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { done(); return; }
    const b = L.bindingOf(e);
    if (!b) return;
    const map = L.bindings(keyOverrides());
    const clash = L.SHORTCUTS.find((x) => x.id !== s.id && map[x.id] === b);
    if (clash) { $('#keys-hint').textContent = `${L.prettyKey(b, MAC)} is already "${clash.label}".`; done(false); return; }
    const o = keyOverrides();
    if (b === s.key) delete o[s.id]; else o[s.id] = b;
    store('blanche:keys', o);
    done();
  };
  function done(rerender = true) {
    document.removeEventListener('keydown', onKey, true);
    if (rerender) renderKeys(); else btn.replaceChildren(el('kbd', {}, L.prettyKey(L.bindings(keyOverrides())[s.id], MAC)));
  }
  document.addEventListener('keydown', onKey, true);
}
function openKeys() { renderKeys(); $('#keys').showModal(); }
$('#keys-reset').addEventListener('click', () => { store('blanche:keys', null); renderKeys(); });
function renderKeyHints() {
  const map = L.bindings(keyOverrides());
  const k = (id) => el('kbd', {}, L.prettyKey(map[id], MAC));
  const hints = $('#key-hints');
  if (hints) hints.replaceChildren(k('next'), '/', k('prev'), ' next/previous · ', k('scan'), ' scan · ', k('rescan'), ' rescan ship · ',
    k('verlock'), ' Verlock · ', k('ignoreTop'), ' ignore top finding · ', k('tabApprove'), ' approve · ', k('send'), ' send decision · ', k('help'), ' all shortcuts');
}

// ---------- library: snippets and checklist ----------
function snippetRow(s = { name: '', body: '' }) {
  return el('li', { class: 'lib-row' },
    el('input', { name: 'name', value: s.name, placeholder: 'name', 'aria-label': 'Snippet name', maxlength: 32 }),
    el('textarea', { name: 'body', 'aria-label': 'Snippet text', rows: 2 }, s.body),
    el('button', { type: 'button', class: 'ghost', 'aria-label': 'Remove', onclick: (e) => e.target.closest('li').remove() }, '✕'));
}
function checklistRow(i = { label: '', tracks: ['software', 'hardware'] }) {
  const both = i.tracks.length === 2;
  const sel = el('select', { name: 'tracks', 'aria-label': 'Track' },
    [['both', 'Both'], ['software', 'Software'], ['hardware', 'Hardware']].map(([v, t]) =>
      el('option', { value: v, selected: (both ? v === 'both' : v === i.tracks[0]) || null }, t)));
  return el('li', { class: 'lib-row check' },
    el('input', { name: 'label', value: i.label, placeholder: 'What to check', 'aria-label': 'Checklist item', maxlength: 200 }), sel,
    el('button', { type: 'button', class: 'ghost', 'aria-label': 'Remove', onclick: (e) => e.target.closest('li').remove() }, '✕'));
}
function openLibrary() {
  $('#lib-snippets').replaceChildren(...state.status.snippets.map((s) => snippetRow(s)));
  $('#lib-checklist').replaceChildren(...state.status.checklist.map((i) => checklistRow(i)));
  $('#library').showModal();
}
$('#lib-add-snippet').addEventListener('click', () => $('#lib-snippets').append(snippetRow()));
$('#lib-add-check').addEventListener('click', () => $('#lib-checklist').append(checklistRow()));
async function saveLibrary(body) {
  try {
    await api('/api/settings', { method: 'POST', body });
    await loadStatus();
    $('#library').close();
    renderDetail();
    toast('Snippets and checklist saved.');
  } catch (e) { toast(e.message, true); }
}
$('#lib-save').addEventListener('click', () => {
  const snippets = [...$('#lib-snippets').children].map((li) => ({ name: li.querySelector('[name=name]').value, body: li.querySelector('[name=body]').value }));
  const checklist = [...$('#lib-checklist').children].map((li) => {
    const v = li.querySelector('[name=tracks]').value;
    return { label: li.querySelector('[name=label]').value, tracks: v === 'both' ? ['software', 'hardware'] : [v] };
  });
  saveLibrary({ snippets, checklist });
});
$('#lib-defaults').addEventListener('click', async () => {
  if (await ask('Restore the defaults?', 'Your own snippets and checklist items are removed.', 'Restore', 'danger')) saveLibrary({ resetLibrary: true });
});
$('#library-btn').addEventListener('click', openLibrary);
