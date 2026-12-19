import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { basename, dirname, join, relative, sep } from 'path';

const REGISTRY_URL = 'https://registry.npmjs.org/@eventmodelers/cli/latest';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 1500;

// Kit dirs `re-init` can refresh, and how to ask it to.
const REINIT_COMMANDS = {
  '.build-kit': 'eventmodelers re-init',
  '.agent-modeling-kit': 'eventmodelers re-init --modeling',
};

// Numeric compare of x.y.z versions — negative when a < b. Pre-release suffixes are ignored.
export function compareVersions(a, b) {
  const pa = String(a).split('-')[0].split('.').map(Number);
  const pb = String(b).split('-')[0].split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf-8')); } catch { return {}; }
}

// The latest published version, asked of the npm registry at most once a day — in between,
// the answer cached at cachePath is reused. Best effort: offline, slow or broken registry
// responses just yield whatever was cached last (or null).
export async function latestPublishedVersion({ cachePath, now = Date.now(), fetchImpl = fetch } = {}) {
  const cache = readJson(cachePath);
  if (cache.latest && now - (cache.checkedAt || 0) < CHECK_INTERVAL_MS) return cache.latest;

  try {
    const res = await fetchImpl(REGISTRY_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return cache.latest || null;
    const { version } = await res.json();
    if (!version) return cache.latest || null;
    try {
      mkdirSync(dirname(cachePath), { recursive: true });
      writeFileSync(cachePath, JSON.stringify({ latest: version, checkedAt: now }));
    } catch {}
    return version;
  } catch {
    return cache.latest || null;
  }
}

// A loud banner, so a stale CLI is not missed among the startup output — an old CLI can lack
// features the board expects (e.g. chat), and npx happily reuses a cached copy. Only the yellow
// frame is coloured; the text inside keeps the terminal's own foreground (bold), so it stays readable
// on light and dark themes alike. NO_COLOR is respected; plain box when piped.
function updateBanner(currentVersion, latestVersion) {
  const color = process.stderr.isTTY && !process.env.NO_COLOR;
  const frame = color ? (t) => `\x1b[33m${t}\x1b[0m` : (t) => t;
  const text = color ? (t) => `\x1b[1m${t}\x1b[0m` : (t) => t;
  const lines = [
    '!!  UPDATE REQUIRED — YOUR EVENTMODELERS CLI IS OUT OF DATE  !!',
    '',
    `Installed: ${currentVersion}        Latest: ${latestVersion}`,
    '',
    'Update now:',
    '',
    '  npx @eventmodelers/cli@latest <command>',
    '      (still old? clear the npx cache: rm -rf ~/.npm/_npx)',
    '',
    '  npm i -g @eventmodelers/cli@latest        (global install)',
    '',
    'Old versions miss features the board expects —',
    'e.g. agents that do not reply in the board chat.',
  ];
  const width = Math.max(...lines.map((l) => l.length));
  const bar = '█'.repeat(width + 6);
  const body = lines.map((l) => `${frame('██')} ${text(l.padEnd(width))} ${frame('██')}`);
  return ['', frame(bar), ...body, frame(bar), ''].join('\n');
}

// Hint lines for everything that's behind: this CLI against npm, and each installed kit
// against the CLI running now (its install manifest records the version that wrote it).
export function updateHints({ currentVersion, latestVersion, kitDirs = [], cwd = process.cwd() }) {
  const hints = [];
  if (latestVersion && compareVersions(currentVersion, latestVersion) < 0) {
    hints.push(updateBanner(currentVersion, latestVersion));
  }
  for (const kitDir of kitDirs) {
    const reinit = REINIT_COMMANDS[basename(kitDir)];
    const manifestPath = join(kitDir, '.eventmodelers', 'install-manifest.json');
    if (!reinit || !existsSync(manifestPath)) continue;
    const kitVersion = readJson(manifestPath).version;
    if (kitVersion && compareVersions(kitVersion, currentVersion) >= 0) continue;
    hints.push(`💡 ${relative(cwd, kitDir) || kitDir}/ was installed by CLI ${kitVersion || '(unknown version)'} — refresh it to ${currentVersion} with: ${reinit}`);
  }
  return hints;
}

// How this CLI can replace itself, from where it is running — null when it can't (a source
// checkout, a project-local install: the user's own package manager owns those). `globalRoot`
// is `npm root -g`; `args` the original command line, so the updated CLI picks up where this one stopped.
//   npx    → the cached copy is stale, so re-run through npx with @latest (a fresh resolve).
//   global → `npm i -g` first, then run the freshly installed binary.
export function selfUpdatePlan({ cliDir, globalRoot, args }) {
  if (cliDir.split(sep).includes('_npx')) {
    return { steps: [], run: ['npx', ['-y', '@eventmodelers/cli@latest', ...args]], label: 'npx @eventmodelers/cli@latest' };
  }
  if (globalRoot && cliDir.startsWith(join(globalRoot, '@eventmodelers') + sep)) {
    return {
      steps: [['npm', ['i', '-g', '@eventmodelers/cli@latest']]],
      run: ['eventmodelers', args],
      label: 'npm i -g @eventmodelers/cli@latest',
    };
  }
  return null;
}
