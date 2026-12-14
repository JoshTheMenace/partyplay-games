import assert from 'node:assert/strict';
import test from 'node:test';
import { createXrRotationStore, offerXrTurn } from '../src/rotation.server';

test('seeded order is stable, and only real handoffs advance each room', () => {
  const store = createXrRotationStore(), first = { roomId: 'a', roundId: '1' }, ids = ['c', 'a', 'b'];
  const a = store.start(first, ids), b = store.start({ roomId: 'b', roundId: '1' }, ids);
  offerXrTurn(a, 'c');
  offerXrTurn(b, 'a');
  assert.deepEqual(store.start({ roomId: 'a', roundId: '2' }, ['b', 'c', 'a']).order, ['a', 'b', 'c']);
  assert.deepEqual(store.start({ roomId: 'b', roundId: '2' }, ['b', 'c', 'a']).order, ['c', 'b', 'a']);
  assert.deepEqual(createXrRotationStore().start(first, ids).order, ['c', 'a', 'b']);
});

test('newcomers follow those waiting, ahead of repeats, even at the end of a lap', () => {
  const store = createXrRotationStore(), start = (roundId: string, ids: string[]) => store.start({ roomId: 'room', roundId }, ids);
  const a = start('1', ['a', 'b', 'c', 'd']);
  offerXrTurn(a, 'a'); offerXrTurn(a, 'b');
  const b = start('2', ['b', 'e', 'd', 'f']);
  assert.deepEqual(b.order, ['d', 'e', 'f', 'b']);
  offerXrTurn(b, 'd'); offerXrTurn(b, 'f'); offerXrTurn(b, 'e');
  const c = start('3', ['b', 'e', 'g', 'f', 'd']);
  assert.deepEqual(c.order, ['g', 'b', 'd', 'f', 'e']);
  offerXrTurn(c, 'g'); offerXrTurn(c, 'b');
  assert.deepEqual(c.order, ['d', 'f', 'e', 'g', 'b']);
  assert.equal(c.waiting, 4);
});

test('a repeated round id starts from its seed and the store evicts old rooms', () => {
  const store = createXrRotationStore(2), start = (roomId: string, roundId = '1') => store.start({ roomId, roundId }, ['a', 'b']);
  offerXrTurn(start('a'), 'a');
  assert.deepEqual(start('a').order, ['a', 'b']);
  offerXrTurn(start('b'), 'a'); offerXrTurn(start('c'), 'a');
  assert.deepEqual(start('c', '2').order, ['b', 'a']);
  assert.deepEqual(start('a', '2').order, ['a', 'b']);
  assert.deepEqual(start('b', '2').order, ['a', 'b']);
});
