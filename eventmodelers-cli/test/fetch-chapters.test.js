import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runFetch } from '../lib/fetch.js';
import { quiet } from './helpers.js';

const slice = { id: 's1', title: 'Add Team', status: 'Created', context: 'Teams', chapterId: 'c1' };
const chapter = (id, description) => ({ id, title: id, description, lanes: [{ id: 'l1', label: 'Team', type: 'swimlane', description: 'lane note' }] });
const respondWith = (t, payload) => t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => payload }));
const run = (cwd) => runFetch({ cwd, kitDir: null, cfg: { token: 't', organizationId: 'o', boardId: 'b', baseUrl: 'http://p' }, opts: { context: 'Teams' } });

test('fetch writes the chapters of the context to chapters.json and merges by id', async (t) => {
  quiet(t);
  const cwd = mkdtempSync(join(tmpdir(), 'fetch-chapters-'));
  respondWith(t, { slices: [slice], chapters: [chapter('c1', 'first'), chapter('c2', 'other')] });
  await run(cwd);
  const file = join(cwd, '.slices', 'teams', 'chapters.json');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')).chapters.map((c) => c.id), ['c1', 'c2']);

  t.mock.restoreAll();
  respondWith(t, { slices: [slice], chapters: [chapter('c1', 'changed')] });
  await run(cwd);
  const chapters = JSON.parse(readFileSync(file, 'utf-8')).chapters;
  assert.deepEqual(chapters.map((c) => [c.id, c.description]), [['c1', 'changed'], ['c2', 'other']]);
});

test('fetch writes no chapters.json when the backend sends no chapters', async (t) => {
  quiet(t);
  const cwd = mkdtempSync(join(tmpdir(), 'fetch-chapters-'));
  respondWith(t, { slices: [slice] });
  await run(cwd);
  assert.ok(!existsSync(join(cwd, '.slices', 'teams', 'chapters.json')));
});
