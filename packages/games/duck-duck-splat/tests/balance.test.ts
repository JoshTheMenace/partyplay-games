/**
 * The balance, as bands round what tools/balance.ts measured (README "Measured numbers"): whoever moves is hit less and
 * scores more, a middling wearer and the best chef finish about level, a full house neither buries the wearer nor leaves
 * anybody with nothing to do, and a slow connection does not change who comes out ahead. A scripted wearer against scripted
 * and computer chefs, quick turns, three evenings a row: the sim is seeded, so these are the tool's own numbers.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { LINE } from '../src/model';
import { measure } from '../tools/balance';
import { evening } from './players';

const row = (people: number, skill: number, extra = {}, lagMs = 0) => measure(people, skill, extra, lagMs, 3, 'quick');
const within = (value: number, low: number, high: number, what: string) => assert.ok(value >= low && value <= high, `${what}: ${value.toFixed(2)} is outside ${low} to ${high}`);

test('skill decides it: a statue is hit most and scores least, a sharp wearer the other way round, and a middling one finishes about level with the best chef', () => {
  const [statue, novice, middling, sharp] = [0, .3, .55, .85].map(skill => row(5, skill));
  // Measured: 63%, 36%, 26% and 15% of throws land; the wearer's turn is worth 4.2, 6.6, 10.5 and 18.7.
  assert.ok(statue.landed > novice.landed + .1 && novice.landed > middling.landed && middling.landed > sharp.landed + .05, 'the better the wearer moves, the less lands');
  assert.ok(statue.pot < novice.pot && novice.pot < middling.pot && middling.pot < sharp.pot, 'the better the wearer moves, the more their turn is worth');
  within(statue.landed, .5, .75, 'throws landing on somebody who does not move'); within(middling.landed, .18, .36, 'throws landing on a middling wearer'); within(sharp.landed, .06, .24, 'throws landing on a sharp wearer');
  // Standing still is no way to win, and neither is being the wearer: the best chef beats a statue three to one, a middling wearer edges the best chef.
  assert.ok(statue.best > statue.pot * 2 && sharp.pot > sharp.best * 2, 'a statue loses to the chefs and a sharp wearer beats them');
  within(middling.pot / middling.best, .7, 2, 'a middling wearer’s turn against the best chef’s takings from it');
  // Never blind for long, measured: a middling wearer sees more than half the view clear for nine tenths of the turn; even a statue for two thirds.
  within(middling.clear, .85, 1, 'share of a middling wearer’s turn with the view mostly clear'); within(statue.clear, .55, 1, 'share of a statue’s turn with the view mostly clear');
});

test('room size: the wearer is hit about as often alone, in a small room and in a full house, and thirty-one chefs throw no more than seven', () => {
  const solo = row(1, .55), three = row(3, .55), eight = row(8, .55), full = row(32, .55, { wearers: 4 });
  // Measured: 23%, 28%, 27% and 26% of throws land; 15.7, 17.6, 26.0 and 26.9 thrown in a quick turn.
  for (const [name, room] of [['alone', solo], ['three people', three], ['eight people', eight], ['thirty-two people', full]] as const) within(room.landed, .16, .38, `throws landing, ${name}`);
  assert.ok(Math.abs(full.landed - three.landed) < .1, 'a full house is no harder on the wearer than a small room');
  within(full.thrown / eight.thrown, .8, 1.2, 'throws in a turn, thirty-two people against eight');
  within(full.pot / three.pot, .6, 1.6, 'what a turn in the glasses is worth, full house against three people');
  // An evening in which four of thirty-two wore the glasses: everyone else is credited, by the house, with about a turn's worth.
  within(full.house, 4, 16, 'the house credit to those who never wore the glasses');
});

test('house rules and kitchens move the numbers a little, not the game: each stays inside the same bands', () => {
  // Measured, lands / pot: rush hour 28% / 8.2, golden hour 29% / 12.7, gentle 26% / 11.7, bakery 29% / 12.0, noodle bar 20% / 11.9, sundae parlour 32% / 7.1.
  for (const extra of [{ rule: 'rush' }, { rule: 'golden' }, { gentle: true }, { kitchen: 'bakery' }, { kitchen: 'noodle' }, { kitchen: 'parlour' }] as const) {
    const room = row(5, .55, extra), name = JSON.stringify(extra);
    within(room.landed, .14, .4, `throws landing with ${name}`); within(room.pot / room.best, .5, 2.4, `wearer against best chef with ${name}`); within(room.clear, .82, 1, `view mostly clear with ${name}`);
  }
});

test('the latency policy holds: a pose a quarter of a second late changes neither how often the wearer is hit nor who comes out ahead', () => {
  const none = row(5, .55), slow = row(5, .55, {}, 250);
  // Measured: 26% land with no delay, 30%, 22% and 31% at 60, 120 and 250 ms; the wearer's turn is worth 10.5 against 11.0.
  assert.ok(Math.abs(slow.landed - none.landed) < .1, `landing ${none.landed.toFixed(2)} with no delay, ${slow.landed.toFixed(2)} at 250 ms`);
  within(slow.pot / none.pot, .7, 1.4, 'the wearer’s turn at 250 ms against no delay');
});

test('a full house, turn by turn: nobody is idle, and the counter is never more than six', () => {
  const seenAt = new Map<number, Set<string>>(); let widest = 0, pumped = 0;
  const night = evening(32, .55, 7, 'quick', { wearers: 4 }, 0, table => {
    const s = table.state; if (s.turns.phase !== 'live') return; widest = Math.max(widest, s.line.length);
    for (const index of s.throwers) { const jobs = seenAt.get(s.turns.turn * 100 + index) ?? new Set<string>(); seenAt.set(s.turns.turn * 100 + index, jobs); if (s.line.includes(index)) jobs.add('counter'); else if (s.th[index].cards.length && (s.stage === 'warm' || s.stage === 'frenzy')) jobs.add('kitchen'); if (s.stage === 'charge') { jobs.add('charge'); pumped += s.th[index].pumps > 0 ? 1 : 0; } }
  });
  assert.equal(night.turns.length, 4); assert.equal(widest, LINE);
  for (const turn of night.turns) assert.equal(turn.throwers.length, 31, 'everybody but the wearer is a chef');
  // Every chef of every turn had the counter or the kitchen's order cards in front of them while food flew, and the big one to charge.
  for (const [key, jobs] of seenAt) assert.ok((jobs.has('counter') || jobs.has('kitchen')) && jobs.has('charge'), `turn ${Math.floor(key / 100)}, chef ${key % 100}: ${[...jobs].join(', ') || 'nothing to do'}`);
  assert.equal(seenAt.size, 4 * 31); assert.ok(pumped > 0);
  // Over an evening the counter is shared: with four turns of at least two shifts, at least half the room has stood at it.
  const stood = new Set([...seenAt].filter(([, jobs]) => jobs.has('counter')).map(([key]) => key % 100));
  assert.ok(stood.size >= 16, `${stood.size} of 32 stood at the counter in four quick turns`);
});
