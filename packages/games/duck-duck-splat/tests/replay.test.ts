import assert from 'node:assert/strict';
import test from 'node:test';
import { clipsOf, clipFrame, playhead } from '../src/replay';
import { Table, PLAIN } from './harness';

test('Splat Cam seeks and loops real motion without advancing or changing the room', () => {
  const table = new Table(2, { ...PLAIN, length: 'quick' });
  table.turn();
  const view = table.view(), snapshot = JSON.stringify(view);
  const [clip] = clipsOf(view);
  assert(clip && clip.poses.length && clip.shots.length);
  const play = { phaseAt: view.phaseAt, offset: 0, index: 0, angle: 0, playingAt: 10 };
  assert.equal(playhead(clip, play, 1010), clip.t0 + 550);
  assert.equal(playhead(clip, { ...play, offset: clip.t1 - clip.t0 - 20 }, 1010), clip.t0 + 530);
  const frozen = { ...play, playingAt: null, offset: clip.replay.at - clip.t0 };
  for (const wall of [3000, 4000, 100000]) assert.equal(playhead(clip, frozen, wall), clip.replay.at);
  const shot = clip.shots.find(item => item.id === clip.replay.id)!;
  assert(shot);
  const before = clipFrame(view, clip, clip.replay.at - 1, 0), after = clipFrame(view, clip, clip.replay.at + 1, 0);
  assert(before.view.shots.some(item => item.id === shot.id));
  assert(!after.view.shots.some(item => item.id === shot.id));
  assert.deepEqual(after.replay.tape.find(item => item.id === shot.id), shot, 'seeking straight into a rebound still has its original trajectory');
  assert(after.pose?.head.p.every(Number.isFinite));
  assert.deepEqual(clipFrame(view, clip, clip.replay.at - 1, 0), before);
  assert.equal(JSON.stringify(view), snapshot);
  assert.equal(clipsOf({ ...view, phase: 'live' }).length, 0);
});
