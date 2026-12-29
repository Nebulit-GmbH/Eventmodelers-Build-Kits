import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specsOf } from '../stacks/modeling-kit/templates/.claude/skills/prototype/assets/scaffold.mjs';

const seats = (fields) => ({ type: 'READMODEL', title: 'License Seats', fields });
const expectOf = (scenario) => specsOf({}, { specifications: [{ title: 's', given: [], when: [], ...scenario }] }).specs[0].expect;

test('a read model scenario without an example table expects the row written on the read model', () => {
  const then = [seats([{ name: 'orgaId' }, { name: 'freeSeats', example: '4' }, { name: 'unlimited', example: 'false' }])];
  assert.deepEqual(expectOf({ then, examples: [] }), [{ freeSeats: 4, unlimited: false }]);
  assert.deepEqual(expectOf({ then }), [{ freeSeats: 4, unlimited: false }]);
});

test('an example table wins over the field examples', () => {
  const then = [seats([{ name: 'freeSeats', example: '4' }])];
  assert.deepEqual(expectOf({ then, examples: [{ freeSeats: '1' }, { freeSeats: '2' }] }), [{ freeSeats: 1 }, { freeSeats: 2 }]);
});

test('expectEmptyList means no rows, whatever the fields say', () => {
  assert.deepEqual(expectOf({ then: [seats([{ name: 'freeSeats', example: '4' }])], examples: [], expectEmptyList: true }), []);
});

test('a scenario that names no values expects no rows', () => {
  assert.deepEqual(expectOf({ then: [seats([{ name: 'freeSeats' }])], examples: [] }), []);
});

test('a read model that is only asked in `when` does not become the expected row', () => {
  assert.deepEqual(expectOf({ when: [seats([{ name: 'orgaId', example: 'org-1' }])], then: [] }), []);
});
