import assert from 'node:assert/strict';
import test from 'node:test';
import { score } from '../src/score';
import type { XrSfx } from '../src/sfx';

const music = score({
  step: { beats: 4, bpm: 120, bars: 2, play({ note, drum }, i) {
    note(.5, 69 + i * 12, 1, .2, 'triangle', -.3); drum(1, 'kick', .06); drum(2, 'brush', .03);
  } },
  turn: { beats: 3, bpm: 90, bars: 1, play() {} },
});

test('switches sections at the bar line and drops missed bars after a pause', () => {
  const heard: [string, number][] = [];
  const run = music.conductor({ play(name, options) { heard.push([name, options?.delayMs ?? 0]); } });
  run(0, 'step'); run(20, 'step'); run(1930, 'step'); run(1970, 'step');
  run(2180, 'turn'); run(3940, 'turn');
  run(5100, null); run(6200, null); run(30000, 'step'); run(30010, 'step'); run(32000, 'step'); run(34000, 'step');
  assert.deepEqual(heard, [['music/step/0', 0], ['music/step/1', 70], ['music/turn/0', 60], ['music/step/0', 0], ['music/step/1', 0], ['music/step/0', 0]]);
});

test('the offline recipes keep pitch, beat lengths and level per instrument', () => {
  const calls: { at: number; from: number; ms: number; gain: number }[] = [];
  const add = (value: typeof calls[number]) => calls.push(value);
  music.recipes['music/step/1']({ tone: add, noise: add } as unknown as XrSfx, { pan: 0, gain: .5 });
  assert.deepEqual(calls.map(x => [x.at, x.from, x.ms, x.gain]), [[250, 880, 500, .1], [500, 136, 175, .03], [1000, 1550, 162, .015]]);
});
