import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readEvents } from '../shared/build-kit/lib/slice-events.js';
import { fold } from '../shared/build-kit/lib/slice-state.js';
import { blockStuckSlice } from '../shared/build-kit/lib/ralph.js';
import { observeBoard } from '../shared/build-kit/lib/slice-projection.js';
import { quiet, tempKit } from './helpers.js';

// An auto-blocked slice is a `blocked` event; the files the agent reads are its projection.

const planned = { id: 's1', title: 'Add item', ctx: 'cart' };

function kitWithSlice(t) {
  const kit = join(tempKit(t), '.build-kit');
  const dir = join(kit, '.slices', 'cart');
  mkdirSync(join(dir, 'additem'), { recursive: true });
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ slices: [{ id: 's1', folder: 'additem', status: 'Planned', definition: { id: 's1', status: 'Planned' } }] }));
  writeFileSync(join(dir, 'additem', 'slice.json'), JSON.stringify({ id: 's1', status: 'Planned', commands: ['AddItem'] }));
  return kit;
}
const read = (kit, ...p) => JSON.parse(readFileSync(join(kit, '.slices', 'cart', ...p), 'utf-8'));

test('blocking a stuck slice appends one blocked event with the reason and the last reply', async (t) => {
  quiet(t);
  const kit = kitWithSlice(t);
  await blockStuckSlice(kit, {}, false, planned, 5, 'I could not find the command');
  const blocked = readEvents(kit).filter((e) => e.type === 'blocked');
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].slice, 's1');
  assert.match(blocked[0].reason, /5 times in a row/);
  assert.match(blocked[0].reason, /I could not find the command/);
  assert.equal(fold(readEvents(kit)).slices.s1.blocked.reason, blocked[0].reason);
});

test('the Blocked status and its note are projected into index.json and slice.json, nothing else touched', async (t) => {
  quiet(t);
  const kit = kitWithSlice(t);
  await blockStuckSlice(kit, {}, false, planned, 5, null);
  const entry = read(kit, 'index.json').slices[0];
  assert.equal(entry.status, 'Blocked');
  assert.equal(entry.definition.status, 'Blocked');
  assert.match(entry.blockedReason, /Auto-blocked/);
  assert.match(entry.blockedAt, /^\d{4}-\d{2}-\d{2}T/);
  const slice = read(kit, 'additem', 'slice.json');
  assert.equal(slice.status, 'Blocked');
  assert.deepEqual(slice.commands, ['AddItem']);
});

test('without a board it blocks locally, and the reason lives on the event — no progress.txt is written', async (t) => {
  quiet(t);
  const kit = kitWithSlice(t);
  await blockStuckSlice(kit, {}, false, planned, 5, null);
  assert.equal(existsSync(join(dirname(kit), 'progress.txt')), false);
  assert.equal(existsSync(join(kit, 'events.log')), true);
  assert.match(fold(readEvents(kit)).slices.s1.blocked.reason, /Auto-blocked/);
});

test('after the Blocked push succeeds the board is noted as Blocked, so moving it back to Planned is observed', async (t) => {
  quiet(t);
  const kit = kitWithSlice(t);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  t.after(() => { globalThis.fetch = realFetch; });
  const cfg = { baseUrl: 'http://x', organizationId: 'o', boardId: 'b', token: 't' };
  await blockStuckSlice(kit, cfg, true, planned, 5);
  assert.equal(fold(readEvents(kit)).slices.s1.lastBoardStatus, 'Blocked');
  // The modeling agent puts it back to Planned: that must be a change, and lift the block.
  observeBoard(kit, [{ id: 's1', status: 'Planned' }], {});
  const s = fold(readEvents(kit)).slices.s1;
  assert.equal(s.status, 'Planned');
  assert.equal(s.blocked, null);
});
