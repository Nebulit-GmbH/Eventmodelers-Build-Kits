import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectNames, renameText, renamedCopy } from '../lib/project-name.js';

const CLI = fileURLToPath(new URL('../cli.js', import.meta.url));
const STACKS = fileURLToPath(new URL('../stacks', import.meta.url));

function files(dir) {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
}

function renamed(t, stack, name = 'My Shop') {
  const copy = renamedCopy(join(STACKS, stack, 'templates/root'), projectNames(name));
  t.after(copy.remove);
  return { dir: copy.dir, read: (f) => readFileSync(join(copy.dir, f), 'utf-8') };
}

test('projectNames derives every spelling and refuses unusable names', () => {
  assert.deepEqual(projectNames('My Shop'), { display: 'My Shop', kebab: 'my-shop', pkg: 'myshop', pascal: 'MyShop' });
  assert.deepEqual(projectNames('webShop_2'), { display: 'webShop_2', kebab: 'web-shop-2', pkg: 'webshop2', pascal: 'WebShop2' });
  assert.equal(projectNames('switch').pkg, 'switchapp');
  for (const bad of ['', '2shop', 'a&b', 'a/b', 'a"b']) assert.equal(projectNames(bad), null);
});

test('Java stacks: package, folders, class, pom and database follow the name', (t) => {
  for (const [stack, prefix] of [['axon', 'io.axoniq'], ['umadb', 'io.umadb'], ['kurrent', 'com.example'], ['opencqrs', 'com.example']]) {
    const { dir, read } = renamed(t, stack);
    assert.match(read(`src/main/java/${prefix.replace('.', '/')}/myshop/MyShopApplication.java`), new RegExp(`package ${prefix}\\.myshop;[^]*class MyShopApplication`));
    assert.match(read('pom.xml'), new RegExp(`<groupId>${prefix}\\.myshop</groupId>\\s*<artifactId>my-shop</artifactId>\\s*<name>My Shop</name>`));
    assert.match(read('docker-compose.yml'), /POSTGRES_DB=myshop[^]*pg_isready -U myshop/);
    assert.match(read('src/main/resources/application.properties'), /localhost:5432\/myshop/);
    // A placeholder added to a template later must not slip through in code or config.
    for (const f of files(dir)) {
      if (!/\.(java|xml|yml|properties|sql)$/.test(f)) continue;
      const code = readFileSync(f, 'utf-8').split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*|--)/.test(l)).join('\n');
      assert.doesNotMatch(code, /quickstart/i, f);
    }
  }
});

test('Node and Supabase stacks: package name, project id and title follow the name', (t) => {
  for (const stack of ['node', 'supabase', 'supabase-react', 'typescript-umadb-emmett']) {
    assert.equal(JSON.parse(renamed(t, stack).read('package.json')).name, 'my-shop');
  }
  assert.match(renamed(t, 'supabase').read('supabase/config.toml'), /^project_id = "my-shop"$/m);
  assert.match(renamed(t, 'supabase-react').read('index.html'), /<title>My Shop<\/title>/);
});

test('the shipped template itself is never changed', (t) => {
  renamed(t, 'axon');
  assert.ok(existsSync(join(STACKS, 'axon/templates/root/src/main/java/io/axoniq/quickstart/QuickstartApplication.java')));
});

test('skills keep their warning about the shipped package, and get the event type prefix', () => {
  const n = projectNames('My Shop');
  assert.equal(renameText('SKILL.md', 'never `io.axoniq.quickstart`', n), 'never `io.axoniq.quickstart`');
  assert.equal(renameText('SKILL.md', '"quickstart.{context-lower}.v1"', n), '"myshop.{context-lower}.v1"');
});

// `init` in an empty project, with a home of its own.
function init(t, ...args) {
  const root = mkdtempSync(join(tmpdir(), 'project-name-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [home, project] = ['home', 'app'].map((d) => join(root, d));
  for (const d of [home, project]) mkdirSync(d);
  const id = '00000000-0000-4000-8000-000000000000';
  const res = spawnSync(process.execPath, [CLI, '--print', 'init', '--token', id, '--board-id', id, '--organization-id', id, ...args], {
    cwd: project, encoding: 'utf-8', input: '', env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  return { ...res, project };
}

test('init refuses an unusable name, and a mode that installs no named project, before installing anything', (t) => {
  const bad = ['', '1shop', 'a<b', '../x'].map((name) => ['--stack', 'node', '--project-name', name]);
  const modes = [['--modeling'], ['--build-kit'], ['--prototype'], ['--vibe-coding'], ['--stack', 'acme', '--git', 'x']].map((m) => [...m, '--project-name', 'Shop']);
  for (const args of [...bad, ...modes]) {
    const res = init(t, ...args);
    assert.equal(res.status, 1, args.join(' '));
    assert.match(res.stderr, /--project-name/);
    assert.deepEqual(readdirSync(res.project), []);
  }
});

test('init says so when a stack has nothing to name', (t) => {
  const res = init(t, '--stack', 'classic', '--project-name', 'My Shop');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /changed nothing: the classic stack/);
});
