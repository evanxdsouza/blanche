// Reviewer-owned text: snippets typed as /name in a note (after ari's program snippets), and a
// checklist per track for what the rules can't check (after ari's checklist items).
// Both live in .blanche/config.json; these are the starting sets and the checks on what's saved.
const G = require('./guidelines');

const DEFAULT_SNIPPETS = [
  { name: 'thanks', body: 'Hey! Thanks for shipping this. ' },
  { name: 'demo', body: 'The demo link needs to be something anyone can try without setting it up themselves: a hosted website, a GitHub release with a build, a package, or a store page.' },
  { name: 'readme', body: 'Please expand the README: say what the project is, how to run or use it, and add a screenshot or photo.' },
  { name: 'screenshot', body: 'Please add a screenshot of the project (a PNG or JPG of it running) to the ship and to the README.' },
  { name: 'reship', body: "Once that's done, ship it again and it'll go back in the queue." },
  { name: 'guidelines', body: `(See the YSWS submission guidelines: ${G.HOME})` },
];

const DEFAULT_CHECKLIST = [
  { label: 'Opened the demo and it does what the README says', tracks: ['software'] },
  { label: 'The repo has real code for the hours logged (not just a template)', tracks: ['software', 'hardware'] },
  { label: 'Devlogs match the commits and the time', tracks: ['software', 'hardware'] },
  { label: 'Photos or a video show the physical build working', tracks: ['hardware'] },
  { label: 'Schematic, PCB or CAD files are in the repo', tracks: ['hardware'] },
];

const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const TRACKS = ['software', 'hardware'];

// -> { value } or { error }
function cleanSnippets(list) {
  if (!Array.isArray(list)) return { error: 'snippets must be a list' };
  if (list.length > 100) return { error: 'at most 100 snippets' };
  const seen = new Set();
  const value = [];
  for (const s of list) {
    const name = String((s && s.name) || '').trim().replace(/^\//, '');
    const body = String((s && s.body) || '');
    if (!name && !body.trim()) continue;
    if (!NAME.test(name)) return { error: `"${name}" isn't a snippet name: use letters, digits, - and _ (up to 32)` };
    if (seen.has(name.toLowerCase())) return { error: `two snippets are called /${name}` };
    if (!body.trim()) return { error: `/${name} has no text` };
    if (body.length > 4000) return { error: `/${name} is over 4000 characters` };
    seen.add(name.toLowerCase());
    value.push({ name, body });
  }
  return { value };
}

function cleanChecklist(list) {
  if (!Array.isArray(list)) return { error: 'checklist must be a list' };
  if (list.length > 50) return { error: 'at most 50 checklist items' };
  const value = [];
  for (const i of list) {
    const label = String((i && i.label) || '').trim();
    if (!label) continue;
    if (label.length > 200) return { error: 'a checklist item is over 200 characters' };
    const tracks = Array.isArray(i.tracks) ? TRACKS.filter((t) => i.tracks.includes(t)) : TRACKS;
    if (!tracks.length) return { error: `"${label}" isn't on any track` };
    value.push({ label, tracks });
  }
  return { value };
}

module.exports = { DEFAULT_SNIPPETS, DEFAULT_CHECKLIST, cleanSnippets, cleanChecklist };
