import test from 'node:test';
import assert from 'node:assert/strict';
import { quatFromYawPitch } from '../../../party-xr/src/pose';
import { punchHands } from '../src/punch';
import { PLAIN, STILL, Table } from './harness';

test('a stand-in punches forward from a lean with two level hands, then returns to pointer input', () => {
  const head = { p: STILL, q: quatFromYawPitch(0, 0) };
  assert.equal(punchHands(head, -1), null);
  assert.deepEqual(punchHands(head, 0), { left: [-.14, 1.48, -.2], right: [.14, 1.48, -.2] });
  const side = punchHands({ p: [.35, 1.4, -.1], q: quatFromYawPitch(Math.PI / 2, .2) }, 160)!;
  assert(Math.abs(side.left[0] + .3) < 1e-6 && Math.abs(side.right[0] + .3) < 1e-6);
  assert(Math.abs(side.left[2] - .04) < 1e-6 && Math.abs(side.right[2] + .24) < 1e-6);
  assert.equal(punchHands(head, 320), null);
});

test('one well timed tap returns a cake at held-input cadence and an early tap misses', () => {
  for (const ms of [350, 2400, 2570, 2740]) {
    const t = new Table(3, { ...PLAIN, length: 'quick' });
    t.lagMs = 55;
    t.toLive(); t.toStage('cake');
    const cake = t.state.flights.find(f => f.kind === 'cake')!;
    const head = { p: STILL, q: quatFromYawPitch(0, 0) };
    t.head = time => ({ p: STILL, ...punchHands(head, Math.floor((time - cake.t0 - ms) / 30) * 30) });
    assert.equal(t.verdict(cake.id).verdict, ms > 1000 ? 'punch' : 'land', 'tap at ' + ms);
  }
});
