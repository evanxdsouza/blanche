// Demo mode (`npm run demo`): a fake Terra, GitHub and demo checker with one ship per rule,
// so the dashboard can be tried and tested without a Terra login. Nothing leaves the machine.
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const { shortDiff } = require('./github');
const H = 3600;
const now = Date.now();
const ago = (h) => new Date(now - h * H * 1000).toISOString();
const goodReadme = (title, img = true) => `# ${title}

${title} is a small app I built to learn how the pieces of a real project fit together. It lets you
plan your week, keeps track of what you finished, and shows a summary chart at the end of each week.
I wrote the UI first, then the storage layer, then spent a lot of time on the chart because drawing
it by hand on a canvas turned out to be harder than I thought.
${img ? '\n![screenshot of the app](docs/screenshot.png)\n' : ''}
## How to use it

Download the latest release, unzip it and run the executable. Or open the hosted version in your
browser and click "New week" to start. Everything is saved locally, nothing is sent anywhere.

## Building from source

Install Node 20, run \`npm install\` and then \`npm start\`.
`;

const MESSAGES = ['Set up the project', 'Add the main screen', 'Wire up storage', 'Fix layout on small screens',
  'Draw the weekly chart', 'Handle empty state', 'Add settings page', 'Clean up styles', 'Write the README',
  'Fix chart labels', 'Add keyboard shortcuts', 'Polish colors', 'Add export button', 'Bump version', 'Tidy code', 'Last fixes',
  'Add tests', 'Fix typo', 'Ship it', 'Small tweaks', 'Refactor storage'];

// Commits oldest first; the first two thirds are tagged to journals 1 and 2, the rest to journal 3
// except the last two, which no journal claims (like work pushed after the last devlog).
const commits = (n, spanH, startH = 72, journals = []) => Array.from({ length: n }, (_, i) => ({
  sha: (i + 1).toString(16).padStart(40, 'a'), message: MESSAGES[i % MESSAGES.length],
  committedAt: ago(startH - (spanH * i) / Math.max(1, n - 1)), authorLogin: 'player', additions: 40 - i, deletions: 3 + (i % 4),
  devlogId: journals.length && i < n - 2 ? journals[Math.min(journals.length - 1, Math.floor((i * 3) / n))] : null,
}));

// local midnight (UTC-5 like a real Terra window) n days back, and an hourly coding heatmap that
// spreads the ship's hours over the last 4 days, with one day of coding and no commits
const dayStart = (n) => { const d = new Date(now - n * 86400e3); d.setUTCHours(5, 0, 0, 0); return d.toISOString(); };
const heatmapFor = (s) => [4, 3, 2, 1].map((n, i) => {
  const date = new Date(Date.parse(dayStart(n)) - 5 * H * 1000).toISOString().slice(0, 10);
  const share = [0.3, 0.25, 0.3, 0.15][i];
  const ship = Array(24).fill(0);
  let left = Math.round(s.hours * H * share);
  for (let h = 14; left > 0 && h < 24; h++) { ship[h] = Math.min(3600, left); left -= ship[h]; }
  return { date, ship, other: Array(24).fill(0) };
});

const journalsFor = (s) => {
  const titles = ['Day 1: getting started', 'Day 2: the hard part', 'Day 3: polish and ship'];
  const bodies = [
    'Set up the project and got the main screen showing. Spent a while choosing how to store data.',
    'The chart took most of today. Drawing it by hand on a canvas was harder than I expected, but it works now.',
    'Fixed a pile of small bugs, cleaned up the styles and wrote the README. Shipping it!',
  ];
  return titles.map((title, i) => ({
    id: uuid(500 + s.n * 10 + i), title, body: bodies[i], creditedSeconds: (s.hours * H) / 3, hackatimeSeconds: (s.hours * H) / 3,
    createdAt: ago(50 - i * 18), images: [],
  }));
};

const SHIPS = [
  { n: 1, title: 'Pixel Garden', user: 'maya', hours: 6.2, platforms: ['web'], demo: '', code: 'https://github.com/maya/pixel-garden' },
  { n: 2, title: 'Chess CLI', user: 'oskar', hours: 9.5, platforms: ['linux', 'windows'], demo: 'https://github.com/oskar/chess-cli', code: 'https://github.com/oskar/chess-cli' },
  { n: 3, title: 'Stock Charts', user: 'lena', hours: 4.1, platforms: ['web'], demo: 'https://stock-charts.onrender.com', code: 'https://github.com/lena/stock-charts' },
  { n: 4, title: 'Tiny Platformer', user: 'arjun', hours: 12.3, platforms: ['windows'], demo: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', code: 'https://github.com/arjun/tiny-platformer' },
  { n: 5, title: 'Weather Now', user: 'sofia', hours: 3.4, platforms: ['web'], demo: 'https://weather-now-sofia.vercel.app', code: 'https://github.com/sofia/weather-now' },
  { n: 6, title: 'Habit Hero', user: 'kenji', hours: 7.8, platforms: ['web'], demo: 'https://kenji.github.io/habit-hero', code: 'https://github.com/kenji/habit-hero' },
  { n: 7, title: 'React Todo', user: 'priya', hours: 5.0, platforms: ['web'], demo: 'https://priya-todo.netlify.app', code: 'https://github.com/priya/react-todo' },
  { n: 8, title: 'Grade Calculator', user: 'tom', hours: 4.5, platforms: ['web'], demo: 'https://tom.github.io/grade-calc', code: 'https://github.com/tom/grade-calc' },
  { n: 9, title: 'Snake Deluxe', user: 'zoe', hours: 18.0, platforms: ['windows'], demo: 'https://github.com/zoe/snake-deluxe/releases/latest', code: 'https://github.com/zoe/snake-deluxe' },
  { n: 10, title: 'Synth Pad', user: 'liam', hours: 10.0, platforms: ['web'], demo: 'https://synth-pad.vercel.app', code: 'https://github.com/liam/synth-pad' },
  { n: 11, title: 'Note Vault', user: 'emma', hours: 8.0, platforms: ['windows', 'linux'], demo: 'https://github.com/emma/note-vault/releases/tag/v1.0', code: 'https://github.com/emma/note-vault' },
  { n: 12, title: 'Data Explorer', user: 'noah', hours: 6.0, platforms: ['web'], demo: 'https://data-explorer.streamlit.app', code: 'https://github.com/noah/data-explorer' },
  { n: 13, title: 'Orbit Sim', user: 'ivy', hours: 14.0, platforms: ['web', 'windows'], demo: 'https://orbit-sim.vercel.app', code: 'https://github.com/ivy/orbit-sim' },
  { n: 14, title: 'Pocket Planner', user: 'ana', hours: 7.0, platforms: ['web'], demo: 'https://pocket-planner.vercel.app', code: 'https://github.com/ana/pocket-planner' },
];

const NOTES = {
  demoNone: 'There\'s no demo link. Add a link where anyone can try the project: a hosted website, a GitHub release with a build (.exe, .AppImage, .dmg, ...), a package on PyPI/npm/crates.io, or a store page.',
  readmeImages: 'The README has no screenshots or photos. Add at least one image showing the project in action.',
};
const requestNote = (title, lines) => `Hey! Thanks for shipping "${title}". Before it can be approved, a few things need fixing:\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\nOnce that's done, ship it again and it'll go back in the queue.`;

// Ship 14 is a resubmission Blanche asked changes on, and both fixes are in now. (Ship 6's request
// was written in Terra, so it only gets the topic-based re-ship check.)
const PREVIOUS = {
  14: { at: ago(50), note: requestNote('Pocket Planner', [NOTES.demoNone, NOTES.readmeImages]) },
};
const SEED_ROUNDS = {
  [uuid(114)]: [{ sid: uuid(914), at: PREVIOUS[14].at, reviewer: 'demo-reviewer', note: PREVIOUS[14].note, findings: [
    { id: 'demo-none', title: 'No demo link', note: NOTES.demoNone },
    { id: 'readme-no-images', title: 'No screenshots in the README', note: NOTES.readmeImages },
  ] }],
};

const filesFor = (s) => {
  const t = s.hours * H;
  const list = [
    { path: 'src/main.js', seconds: Math.round(t * 0.35), status: 'head' },
    { path: 'src/ui/view.js', seconds: Math.round(t * 0.25), status: 'head' },
    { path: 'src/ui/styles.css', seconds: Math.round(t * 0.1), status: 'head' },
    { path: 'README.md', seconds: Math.round(t * 0.05), status: 'head' },
  ];
  if (s.n === 13) list.push({ path: 'scratch/old-physics.js', seconds: Math.round(t * 0.25), status: 'history' });
  else list.push({ path: 'src/lib/utils.js', seconds: Math.round(t * 0.25), status: 'head' });
  return list;
};

const REPOS = {
  'maya/pixel-garden': { readme: goodReadme('Pixel Garden') },
  'oskar/chess-cli': { readme: goodReadme('Chess CLI'), releases: [] },
  'lena/stock-charts': { readme: goodReadme('Stock Charts') },
  'arjun/tiny-platformer': { readme: goodReadme('Tiny Platformer'), releases: [{ tag: 'v1', assets: ['tiny-platformer.exe'] }] },
  'sofia/weather-now': { readme: '# Weather Now\n\nShows the weather. Uses an API.\n' },
  'kenji/habit-hero': { readme: goodReadme('Habit Hero', false) },
  'priya/react-todo': { readme: '# Getting Started with Create React App\n\nThis project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).\n\n## Available Scripts\n\nIn the project directory, you can run:\n\n### `npm start`\n' },
  'tom/grade-calc': { readme: goodReadme('Grade Calculator') + '\nThis was my final project for my computer science class this semester.\n' },
  'zoe/snake-deluxe': { readme: goodReadme('Snake Deluxe'), releases: [{ tag: 'v2.0', assets: ['snake-deluxe-win.zip'] }] },
  'liam/synth-pad': { readme: goodReadme('Synth Pad'), codeBytes: 1800 },
  'emma/note-vault': { readme: goodReadme('Note Vault'), releases: [{ tag: 'v1.0', assets: [] }] },
  'noah/data-explorer': { readme: goodReadme('Data Explorer') },
  'ana/pocket-planner': { readme: goodReadme('Pocket Planner') },
  'ivy/orbit-sim': { readme: goodReadme('Orbit Sim'), releases: [{ tag: 'v1.2', assets: ['orbit-sim-setup.exe', 'orbit-sim.AppImage'] }] },
};

const DEMOS = {
  'https://weather-now-sofia.vercel.app/': { status: 404, ms: 210, broken: true, confident: true },
};

function detail(s) {
  const id = uuid(s.n);
  const extra = {
    9: { flags: [{ kind: 'hackatime_pattern', severity: 'danger', title: 'Heartbeats look scripted' }] },
    10: { unified: [{ program: 'Summer of Making', url: s.code }] },
  }[s.n] || {};
  const journals = journalsFor(s);
  const ids = journals.map((j) => j.id);
  return {
    shipment: {
      id, projectId: uuid(100 + s.n), title: s.title, weekNumber: 3, platforms: s.platforms, stage: 'review',
      notes: 'Shipped it! Let me know what you think.', aiDeclaration: s.n === 13 ? 'Used Copilot for autocomplete' : '',
      submittedAt: ago(20 + s.n), evidenceVersion: 1, changesRounds: s.n === 6 || PREVIOUS[s.n] ? 1 : 0, fraudPending: true,
      hackatimeSeconds: s.hours * H,
    },
    project: {
      title: s.title, description: s.n === 5 ? '' : `${s.title}: a project I built this week.`, codeUrl: s.code, demoUrl: s.demo,
      screenshotUrl: s.n === 8 ? '' : `https://cdn.example/shots/${s.n}.png`, isUpdate: false, hackatimeProjects: [s.title.toLowerCase()],
    },
    maker: { username: s.user, displayName: s.user, githubLogin: s.user, createdAt: ago(800),
      pastShips: s.n === 14 ? [{ title: 'Pocket Planner', weekNumber: 2, status: 'changes', overrideSeconds: null }, { title: 'Dice Roller', weekNumber: 1, status: 'approved', overrideSeconds: 3 * H }] : [] },
    viewer: { canReview: true, isOwner: false, isAdmin: false, videoOptional: false },
    claims: { review: null },
    evidence: {
      version: 1, builtAt: ago(19),
      data: {
        time: { creditedSeconds: s.hours * H, totalSeconds: s.hours * H, aiSeconds: s.n === 13 ? s.hours * H * 0.2 : 0 },
        commits: s.n === 2 ? commits(1, 0, 72, ids) : s.n === 9 ? commits(6, 0.5, 72, ids)
          : s.n === 12 ? commits(8 + s.n, 60, 72, ids).map((c, i) => (i % 3 ? { ...c, message: 'Add files via upload', additions: 400 } : c))
          : commits(8 + s.n, 60, 72, ids),
        files: filesFor(s),
        sessions: [{ start: ago(30), end: ago(28), seconds: 2 * H }],
        window: { start: dayStart(4), end: ago(1) },
        heatmap: heatmapFor(s),
        unifiedUrlMatches: extra.unified || [],
      },
    },
    devlogs: journals,
    decisions: s.n === 6 ? [{
      decision: 'changes', createdAt: ago(30), reviewer: { username: 'ada_reviews' },
      noteToMaker: "Love the habit tracker! Two things before it can be approved:\n1. Your README has no screenshots, please add a picture of the app running.\n2. Add how to run it locally to the README.",
    }, { decision: 'send_fraud', createdAt: ago(60), reviewer: { username: 'ada_reviews' }, noteToMaker: '' }] : PREVIOUS[s.n] ? [{ decision: 'changes', reviewer: { username: 'demo-reviewer' }, createdAt: PREVIOUS[s.n].at, noteToMaker: PREVIOUS[s.n].note }] : [],
    votes: { averageStars: 5.1, round: 1, suggestedMultiplier: 1.1, list: [] },
    flags: extra.flags || [],
    fraudSuggestion: null,
  };
}

// ships decided in the past, by the demo reviewer and by someone else (who must not show up in "My reviews")
const PAST = [
  ['Rocket Garden', 'mia', 8.2, 'approved', 'demo-reviewer', 5], ['Tide Clock', 'jon', 4.0, 'changes', 'demo-reviewer', 9],
  ['Pong 3D', 'li', 11.5, 'approved', 'demo-reviewer', 26], ['Homework Helper', 'sam', 3.1, 'rejected', 'demo-reviewer', 50],
  ['Lofi Radio', 'ana', 6.6, 'changes', 'demo-reviewer', 75], ['Cloud Notes', 'raj', 9.0, 'approved', 'ada_reviews', 7],
  ['Bug Hunt', 'kim', 5.0, 'rejected', 'ada_reviews', 30],
].map(([title, player, hours, decision, by, agoH], i) => ({ id: uuid(900 + i), title, player, hours, decision, by, ago: agoH }));

class FakeTerra {
  constructor() {
    this.writes = [];
    this.done = new Map(); // sid -> decision
  }
  async me() { return { user: { username: 'demo-reviewer', displayName: 'Demo Reviewer', roles: ['reviewer'], isAdmin: false } }; }
  async counts() { return { review: SHIPS.length - this.done.size }; }
  async weeks() { return [{ number: 3, label: 'Week 1', startDate: ago(100), endDate: ago(-68), rentRequired: true }]; }
  async stats() {
    return { week: { key: '2026-W50' }, reviewers: [
      { username: 'ada_reviews', total: 41, counts: { approved: 30, changes: 9, rejected: 2 } },
      { username: 'demo-reviewer', total: PAST.filter((x) => x.by === 'demo-reviewer').length + this.done.size, counts: {} },
    ] };
  }
  async queue(queue = 'review', filter = 'waiting') {
    if (filter !== 'waiting') {
      return PAST.filter((x) => x.decision === filter).map((x) => ({
        id: x.id, title: x.title, username: x.player, weekNumber: 3, seconds: x.hours * H, platforms: ['web'],
        danger: 0, warn: 0, queuedAt: ago(x.ago + 20), claimedBy: null, claimedByMe: false, hold: null,
        decision: x.decision, decidedBy: x.by, decidedAt: ago(x.ago),
      }));
    }
    return SHIPS.filter((s) => !this.done.has(uuid(s.n))).map((s) => ({
      id: uuid(s.n), title: s.title, username: s.user, weekNumber: 3, seconds: s.hours * H, platforms: s.platforms,
      danger: s.n === 9 ? 1 : 0, warn: 0, queuedAt: ago(20 + s.n), claimedBy: null, claimedByMe: false, hold: null, decision: null,
    }));
  }
  async shipment(id) {
    const s = SHIPS.find((x) => uuid(x.n) === id);
    if (!s) throw Object.assign(new Error('Shipment not found'), { status: 404 });
    return detail(s);
  }
  async write(method, path, body) {
    this.writes.push({ method, path, body });
    const m = path.match(/shipment\/([0-9a-f-]{36})\/(changes|reject|send|approve)$/);
    if (m) this.done.set(m[1], m[2]);
    return { ok: true, demo: true };
  }
  async upload(path, { size, type }) {
    this.writes.push({ method: 'UPLOAD', path, body: { size, type } });
    return { ok: true, url: 'https://terra.hackclub-assets.com/00000000-demo.mp4' };
  }
}

const fakeGitHub = {
  async repo(url) {
    const key = url.replace(/^https:\/\/github\.com\//, '');
    const r = REPOS[key];
    if (!r) return { status: 'missing' };
    const [owner, name] = key.split('/');
    return { status: 'ok', owner, name, fork: false, license: 'MIT', releases: r.releases ?? [], codeBytes: r.codeBytes ?? 48000, readme: r.readme };
  },
  async commit(url, sha) {
    const n = parseInt(sha.slice(-4), 16) || 1;
    const lines = (k) => Array.from({ length: k }, (_, i) => `+  const step${i} = plan.items[${i}] ?? null;`);
    return shortDiff({
      sha, html_url: `${url}/commit/${sha}`, stats: { additions: 40 - n + 1, deletions: 3 },
      files: [
        { filename: 'src/main.js', status: 'modified', additions: 30, deletions: 3, changes: 33,
          patch: ['@@ -10,7 +10,30 @@ function render(plan) {', '-  draw(plan);', '-  save();', '-  return;', ...lines(60)].join('\n') },
        { filename: 'src/style.css', status: 'modified', additions: 8, deletions: 0, changes: 8,
          patch: '@@ -1,3 +1,11 @@\n+.chart { display: grid; }\n+.chart .bar { background: var(--accent); }' },
        { filename: 'docs/screenshot.png', status: n % 2 ? 'added' : 'modified', additions: 0, deletions: 0, changes: 0 },
      ],
    });
  },
};

async function fakeCheckDemo(url) {
  return DEMOS[url] || DEMOS[url + '/'] || { status: 200, ms: 180, broken: false, confident: false, gated: false, finalUrl: url };
}

module.exports = { FakeTerra, fakeGitHub, fakeCheckDemo, SHIPS, uuid, SEED_ROUNDS };
