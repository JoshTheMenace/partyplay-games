import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vec3 } from '../../../party-xr/src/pose';
import { stepHand, type Gesture, type HandSample, type HandTrack } from '../src/gesture';

/** Play a palm path at 30 samples a second and collect what the hand did. */
function play(path: (tMs: number) => Vec3, ms: number, shape: { open?: boolean; pinch?: (tMs: number) => boolean } = {}, from: HandTrack | null = null, startMs = 0) {
  let track = from; const gestures: Gesture[] = [];
  for (let t = 0; t <= ms; t += 1000 / 30) {
    const palm = path(t), sample: HandSample = { t: startMs + t, palm, tip: [palm[0], palm[1], palm[2] - .08], open: shape.open ?? true, pinch: shape.pinch?.(t) ?? false };
    const step = stepHand(track, sample); track = step.track; gestures.push(...step.gestures);
  }
  return { track: track!, gestures, kinds: gestures.map(gesture => gesture.kind) };
}
const fall = (from: number, to: number, ms: number, x = .1, z = 0) => (t: number): Vec3 => [x, from + (to - from) * Math.min(1, t / ms), z];

test('a hand that rests, hovers or drifts does nothing', () => {
  assert.deepEqual(play(() => [.1, .02, 0], 5000).kinds, []);
  assert.deepEqual(play(t => [.1 + Math.sin(t / 400) * .01, .2 + Math.sin(t / 300) * .01, 0], 5000).kinds, []);
  // Lowered gently onto the town, slid slowly across it, lifted off again.
  assert.deepEqual(play(fall(.3, .02, 1500), 1600).kinds, []);
  assert.deepEqual(play(t => [-.3 + t / 3000 * .6, .03, 0], 3000).kinds, []);
});
test('an open hand brought down fast is one slam where it landed', () => {
  const { gestures } = play(fall(.3, .03, 250), 500);
  assert.equal(gestures.length, 1); assert.equal(gestures[0].kind, 'slam');
  const slam = gestures[0] as Extract<Gesture, { kind: 'slam' }>;
  assert(Math.abs(slam.x - .1) < 1e-9 && slam.power > .9);
});
test('a slam may stop at roof height: nobody has a table to hit', () => {
  assert.deepEqual(play(fall(.4, .13, 220), 500).kinds, ['slam']);
  // Stopping well above the roofs is not one.
  assert.deepEqual(play(fall(.5, .25, 220), 500).kinds, []);
});
test('a closed hand must come down hard; a quick reach to pinch is not a slam', () => {
  assert.deepEqual(play(fall(.3, .03, 400), 600, { open: false }).kinds, []);          // 0.68 m/s, fist
  assert.deepEqual(play(fall(.3, .03, 200), 500, { open: false }).kinds, ['slam']);    // 1.35 m/s, fist
});
test('the hand must lift before it can slam again', () => {
  const down = play(fall(.3, .03, 200), 400);
  // Drumming a few centimetres up and down on the spot.
  const drum = play(t => [.1, .03 + Math.abs(Math.sin(t / 60)) * .04, 0], 1500, {}, down.track, 500);
  assert.deepEqual(drum.kinds, []);
  const lifted = play(fall(.03, .3, 300), 400, {}, drum.track, 2100), again = play(fall(.3, .03, 200), 400, {}, lifted.track, 2600);
  assert.deepEqual([...lifted.kinds, ...again.kinds], ['slam']);
});
test('a fast sideways sweep near the ground is a swat; a high or slow one is not', () => {
  const sweep = (y: number, ms: number) => play(t => [-.2 + .4 * Math.min(1, t / ms), y, .1], ms + 100);
  const low = sweep(.04, 300);
  assert(low.kinds.length >= 3 && low.kinds.every(kind => kind === 'swat'));
  const step = low.gestures[0] as Extract<Gesture, { kind: 'swat' }>;
  assert(step.vx > 1 && Math.abs(step.vz) < 1e-6 && step.bx > step.ax);
  assert.deepEqual(sweep(.2, 300).kinds, []);
  assert.deepEqual(sweep(.04, 1200).kinds, []);
});
test('a tracking gap or a jump no arm can make judges nothing', () => {
  const start = play(() => [-.3, .03, 0], 200);
  // The hand vanishes for half a second and is found on the other side of town.
  assert.deepEqual(stepHand(start.track, { t: 800, palm: [.3, .03, 0], tip: [.3, .03, -.08], open: true, pinch: false }).gestures, []);
  // Same jump between two consecutive samples.
  const jump = stepHand(start.track, { t: start.track.t + 33, palm: [.3, .03, 0], tip: [.3, .03, -.08], open: true, pinch: false });
  assert.deepEqual(jump.gestures, []); assert.equal(jump.track.armed, false);
});
test('a headset that reports only five times a second still slams and swats, and a resting hand still does nothing', () => {
  const sparse = (path: (tMs: number) => Vec3, ms: number) => { let track: HandTrack | null = null; const kinds: string[] = []; for (let t = 0; t <= ms; t += 200) { const palm = path(t), step = stepHand(track, { t, palm, tip: [palm[0], palm[1], palm[2] - .08], open: true, pinch: false }); track = step.track; kinds.push(...step.gestures.map(gesture => gesture.kind)); } return kinds; };
  assert.deepEqual(sparse(fall(.3, .03, 250), 800), ['slam']);
  assert(sparse(t => [-.2 + Math.min(1, t / 300) * .4, .04, 0], 800).includes('swat'));
  assert.deepEqual(sparse(() => [.1, .03, 0], 3000), []);
  assert.deepEqual(sparse(fall(.3, .02, 1500), 2000), []);
});
test('a pinch and its release are reported with the fingertip and the hand\'s speed', () => {
  const { gestures } = play(t => [t < 500 ? 0 : (t - 500) / 1000 * 1.2, .05, 0], 900, { pinch: t => t >= 200 && t < 800 });
  assert.deepEqual(gestures.map(gesture => gesture.kind), ['pinch', 'release']);
  const release = gestures[1] as Extract<Gesture, { kind: 'release' }>;
  assert(release.vel[0] > .9 && release.vel[0] < 1.4, `thrown at ${release.vel[0]}`);
  // A pinching hand neither slams nor swats, however it moves.
  assert.deepEqual(play(fall(.3, .03, 150), 300, { pinch: () => true }).kinds, ['pinch']);
});
test('stale or repeated stamps are ignored', () => {
  const { track } = play(() => [0, .2, 0], 100);
  assert.equal(stepHand(track, { ...track, t: track.t }).track, track);
  assert.equal(stepHand(track, { ...track, t: track.t - 50 }).track, track);
});
