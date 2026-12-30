import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, dirname, join } from 'path';

// What makes a name safe to drop into XML, JSON, TOML, .properties and a Java package unescaped.
const VALID = /^[A-Za-z][A-Za-z0-9 ._-]*$/;

const JAVA_KEYWORDS = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends '
  + 'false final finally float for goto if implements import instanceof int interface long native new null package private protected public '
  + 'return short static strictfp super switch synchronized this throw throws transient true try void volatile while').split(' '));

// "My Shop" → { display: 'My Shop', kebab: 'my-shop', pkg: 'myshop', pascal: 'MyShop' }, or null if it can't be used.
export function projectNames(name) {
  const display = name.trim();
  if (!VALID.test(display)) return null;
  const words = display.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const pkg = words.join('').toLowerCase();
  return {
    display,
    kebab: words.join('-').toLowerCase(),
    pkg: JAVA_KEYWORDS.has(pkg) ? `${pkg}app` : pkg,
    pascal: words.map((w) => w[0].toUpperCase() + w.slice(1)).join(''),
  };
}

// The placeholder names the built-in stacks ship. Prose that merely says "quickstart" is left alone.
export function renameText(file, text, n) {
  const name = basename(file);
  if (name === 'package.json') return text.replace('"name": "project"', `"name": "${n.kebab}"`);
  if (name === 'config.toml') return text.replace(/^project_id = ".*"$/m, `project_id = "${n.kebab}"`);
  // Skills warn against hardcoding the shipped package; renaming that would forbid the project's own.
  if (name === 'SKILL.md') return text.replace(/"quickstart\.\{/g, `"${n.pkg}.{`);
  return text
    .replace('<title>vite-scaffold</title>', `<title>${n.display}</title>`)
    .replace(/\b(io\.axoniq|io\.umadb|com\.example)\.quickstart\b/g, `$1.${n.pkg}`)
    .replace(/\bQuickstartApplication\b/g, `${n.pascal}Application`)
    .replace('<artifactId>quickstart</artifactId>', `<artifactId>${n.kebab}</artifactId>`)
    .replace(/^spring\.application\.name=.*$/m, `spring.application.name=${n.kebab}`)
    .replace(/\b(Axoniq Platform|Axoniq|Kurrent|OpenCQRS|UmaDB) Quickstart\b/g, n.display)
    .replace(/(POSTGRES_(?:DB|USER|PASSWORD)=|pg_isready -U |localhost:5432\/|spring\.datasource\.(?:username|password)=)quickstart\b/g, `$1${n.pkg}`)
    .replace(/tag:\/\/quickstart\b/g, `tag://${n.pkg}`)
    .replace(/"quickstart\.\{/g, `"${n.pkg}.{`);
}

function renameFile(file, n) {
  const text = readFileSync(file, 'utf-8');
  if (text.includes('\0') || text.includes('\uFFFD')) return 0; // binary
  const renamed = renameText(file, text, n);
  if (renamed === text) return 0;
  writeFileSync(file, renamed);
  return 1;
}

// Returns how many files were changed.
function renameTree(dir, n) {
  let changed = 0;
  for (const entry of readdirSync(dir)) {
    const target = entry === 'quickstart' ? n.pkg : entry.replace(/^QuickstartApplication/, `${n.pascal}Application`);
    const path = join(dir, target);
    if (target !== entry) renameSync(join(dir, entry), path);
    if (statSync(path).isDirectory()) changed += renameTree(path, n);
    else changed += renameFile(path, n);
  }
  return changed;
}

// A renamed temporary copy of a template directory. Renaming before the install, not after it,
// means no file the user already has in the project is ever rewritten. The caller removes it.
export function renamedCopy(srcDir, n) {
  const dest = join(mkdtempSync(join(tmpdir(), 'eventmodelers-template-')), basename(srcDir));
  mkdirSync(dest);
  cpSync(srcDir, dest, { recursive: true });
  const changed = renameTree(dest, n);
  return { dir: dest, changed, remove: () => rmSync(dirname(dest), { recursive: true, force: true }) };
}
