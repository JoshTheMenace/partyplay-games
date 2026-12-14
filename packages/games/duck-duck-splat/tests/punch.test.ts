import test from 'node:test';
import assert from 'node:assert/strict';
import { HeldInputChannel } from '../../../party-client/src/held-input';
import { packPose, quatFromYawPitch, restPose, unpackPose } from '../../../party-xr/src/pose';
import { playPinches, punchHands } from '../src/punch';
import { rules } from '../src/server';
import { PLAIN, STILL, Table } from './harness';

test('a Done pinch stays in the menu even when the network only sends the next frame off the button', () => {
  const t = new Table(4), pinch = playPinches(), sent: number[][] = [];
  t.until(() => t.state.turns.phase === 'ready');
  const channel = new HeldInputChannel((_, value) => {
    const input = rules.parseInput(value); assert(input.k === 'h'); t.inputs.set('hs', input);
    const pose = unpackPose(input.p); sent.push([input.t - t.now, pose.selects, Number(pose.select)]);
  });
  const sample = (ms: number, selects: number, pressed: boolean, select: boolean, busy: boolean) => {
    const raw = { ...restPose('ar'), worn: true, selects, select }, play = pinch(raw, pressed, busy);
    assert.deepEqual([raw.selects, raw.select], [selects, select], 'leave the headset sample alone');
    channel.set({ k: 'h', t: t.now + ms, p: packPose(play), ...(busy ? { b: 1 } : {}) }, t.now + ms);
  };
  const tick = (ms: number) => rules.tick(t.state, t.inputs, 1 / 60, t.now + ms);
  sample(0, 0, false, false, true); tick(0);
  sample(11, 1, true, true, true); sample(22, 1, false, true, false); sample(33, 1, false, true, false); tick(34);
  assert.deepEqual(sent, [[0, 0, 0], [33, 0, 0]]); assert.equal(t.state.turns.phase, 'ready');
  sample(44, 1, false, false, false); sample(55, 2, true, true, false); sample(66, 2, false, false, false); tick(67);
  assert.deepEqual(sent.at(-1), [66, 1, 0], 'a short play tap counts after release'); assert.equal(t.state.turns.phase, 'live');
  sample(99, 3, true, true, false); sample(132, 3, false, true, false); sample(165, 3, false, false, false);
  assert.deepEqual(sent.slice(-3), [[99, 2, 1], [132, 2, 1], [165, 2, 0]], 'spraying follows the raw hold and counts just one press');
});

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
