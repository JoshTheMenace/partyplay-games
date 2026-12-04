import assert from 'node:assert/strict';
import test from 'node:test';
import { quatFromYawPitch } from '../../../party-xr/src/index';
import { FLINCH, flinchScore, flinchWord, headSample, remember, type HeadSample } from '../src/flinch';

const DEG = Math.PI / 180, AT = 10000;
/** A head trace at 30 Hz from a second before the scare to a second and a half after. `shape` gives heading, elevation and the headset's own speeds at each moment (ms after the scare). */
function trace(shape: (ms: number) => Partial<Omit<HeadSample, 't'>>) {
  const samples: HeadSample[] = [];
  for (let ms = -1000; ms <= 1500; ms += 1000 / 30) remember(samples, { t: AT + ms, yaw: 0, pitch: 0, roll: 0, turn: 0, move: 0, ...shape(ms) });
  return samples;
}
const within = (ms: number, from: number, to: number) => Math.max(0, Math.min(to - from, ms - from)) / 1000;
/** Looking round: `rate` degrees a second of pure turn, which moves the eyes about the neck but not the body. */
const lookRound = (rate: number, from: number, to: number) => (ms: number) => ({ yaw: within(ms, from, to) * rate * DEG, turn: ms > from && ms <= to ? rate : 0, move: ms > from && ms <= to ? rate * DEG * FLINCH.neck : 0 });
/** A startle: the head tips at `rate` degrees a second while the body recoils at `recoil` metres a second. */
const startle = (rate: number, recoil: number, from: number, to: number) => (ms: number) => ({ pitch: within(ms, from, to) * rate * DEG, turn: ms > from && ms <= to ? rate : 0, move: ms > from && ms <= to ? recoil + rate * DEG * FLINCH.neck : 0 });

test('a still head scores nothing; so does ordinary fidgeting', () => {
  assert.equal(flinchScore(trace(() => ({})), AT), 0);
  assert.equal(flinchScore(trace(ms => ({ yaw: Math.sin(ms / 300) * 2 * DEG, pitch: Math.cos(ms / 400) * 1.5 * DEG, turn: 8, move: .03 })), AT), 0);
  assert.equal(flinchScore([], AT), 0);
});
test('a quick look round after a scare is not a flinch', () => {
  const brisk = flinchScore(trace(lookRound(250, 300, 700)), AT), fast = flinchScore(trace(lookRound(400, 300, 600)), AT);
  assert(brisk <= 15, `a brisk look round scores ${brisk}`); assert(fast <= 30, `even a whip of the head scores ${fast}`); assert.equal(flinchWord(brisk), brisk >= 12 ? 'BARELY BLINKED' : 'NERVES OF STEEL');
});
test('a twitch scores a little, a real jump scores high, and they keep their order', () => {
  const twitch = flinchScore(trace(startle(70, .12, 200, 350)), AT), jolt = flinchScore(trace(startle(140, .3, 180, 400)), AT), jump = flinchScore(trace(startle(220, .5, 180, 400)), AT);
  assert(twitch >= 12 && twitch <= 45, `twitch ${twitch}`); assert(jolt > twitch && jolt < jump, `${twitch} < ${jolt} < ${jump}`); assert(jump >= 80, `jump ${jump}`); assert.equal(flinchWord(jump), 'JUMPED A MILE');
  assert(jump > flinchScore(trace(lookRound(400, 300, 600)), AT) * 2, 'a jump beats the fastest look round by a wide margin');
});
test('only a reaction counts: movement before the scare, or already under way, is the baseline', () => {
  // Jerking about before anything happened, then holding still.
  assert.equal(flinchScore(trace(startle(220, .5, -500, -200)), AT), 0);
  // Already sweeping the room when it springs, and carrying on at the same pace.
  assert.equal(flinchScore(trace(lookRound(300, -900, 1400)), AT), 0);
  // Nobody reacts in a tenth of a second: a jerk that is over by then was not caused by the scare.
  assert(flinchScore(trace(startle(220, .5, -60, 20)), AT) <= 5);
  // Too late to be the scare.
  assert.equal(flinchScore(trace(startle(220, .5, 1200, 1400)), AT), 0);
});
test('samples come from the pose: elevation and tilt are read apart from heading, and old ones are forgotten', () => {
  const level = headSample(0, { head: { p: [0, 1.6, 0], q: quatFromYawPitch(1.1, 0) }, jolt: { turn: 3, move: .1 } }), up = headSample(0, { head: { p: [0, 1.6, 0], q: quatFromYawPitch(1.1, .5) }, jolt: { turn: 0, move: 0 } });
  assert(Math.abs(level.yaw - 1.1) < 1e-6 && Math.abs(level.pitch) < 1e-6 && Math.abs(level.roll) < 1e-6); assert(Math.abs(up.pitch - .5) < 1e-6 && Math.abs(up.yaw - 1.1) < 1e-6); assert.deepEqual([level.turn, level.move], [3, .1]);
  const samples: HeadSample[] = []; for (let t = 0; t <= 10000; t += 100) remember(samples, { t, yaw: 0, pitch: 0, roll: 0, turn: 0, move: 0 });
  assert(samples[0].t >= 10000 - FLINCH.keepMs && samples.at(-1)!.t === 10000);
  assert.deepEqual([0, 12, 30, 55, 80].map(flinchWord), ['NERVES OF STEEL', 'BARELY BLINKED', 'A TWITCH', 'GOT THEM', 'JUMPED A MILE']);
});
