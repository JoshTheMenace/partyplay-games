import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_MESSAGE_BYTES } from '../../../party-contract/src/index';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { SnapshotDecoder, SnapshotEncoder, snapshotForCursor } from '../../../party-contract/src/snapshot-cache';
import { packPose, restPose } from '../../../party-xr/src/index';
import { manifest } from '../src/manifest';
import { rules, type Input, type State } from '../src/server';
import { INK, packPoints, pointCount, tailOf, unpackPoints, type P3 } from '../src/ink';
import { LOOKALIKES, WORDS } from '../src/content';
import { judge, knownWords } from '../src/match';
import type { HeadsetView, Pen, PhoneView, PublicView } from '../src/types';

const NAMES = ['Mira', 'Oskar', 'Lin', 'Tess', 'Juno', 'Kit', 'Remy', 'Sol'];
const seats = (people: number) => [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...NAMES.slice(0, people).map((name, index) => ({ id: `p${index + 1}`, name, color: '#28c6e7' }))];
/** A room on a fake clock: the headset seat `hs` and `people` phones. */
class Table {
  now = 1000; state: State; inputs = new Map<string, Input>();
  constructor(people = 3, settings: Record<string, unknown> = {}, seed = 7) {
    const players = seats(people), valid = rules.validateSettings(settings); rules.validateStart!(players, valid);
    this.state = rules.create({ roomId: 'room', roundId: 'round', players, seed, nowMs: this.now }, valid);
  }
  hold(pen: Pen | null = null, worn = true) { this.inputs.set('hs', rules.parseInput({ pose: packPose({ ...restPose('standin'), worn }), tip: '', pen })); }
  run(ms: number, step = 100) { for (let t = 0; t < ms; t += step) { this.now += step; rules.tick(this.state, this.inputs, step / 1000, this.now); } }
  act(id: string, action: Record<string, unknown>) { rules.applyAction(this.state, id, rules.parseAction({ turn: this.pub.turn, ...action }), this.now); }
  get pub(): PublicView { return rules.publicView(this.state, { nowMs: this.now, phase: 'playing' }); }
  seat<T = PhoneView>(id: string) { return rules.playerView(this.state, id, { nowMs: this.now, phase: 'playing' }) as T; }
  get glasses() { return this.seat<HeadsetView>('hs'); }
  /** Wear the glasses and pick a word; returns the word. */
  live(index = 0) { this.hold(); this.run(1000); assert.equal(this.pub.phase, 'ready'); if (!this.glasses.choices) this.act('hs', { kind: 'here' }); const word = this.glasses.choices![index].word; this.act('hs', { kind: 'pick', index }); assert.equal(this.pub.phase, 'live'); return word; }
  /** Draw one stroke through the held-input path, a tail at a time. */
  stroke(k: number, points: P3[], c = 1) {
    const all = packPoints(points), turn = this.pub.turn;
    for (let sent = 6; sent <= points.length + 5; sent += 6) { const d = all.slice(0, Math.min(sent, points.length) * 6); this.hold({ t: turn, k, c, ...tailOf(d), on: true }); this.run(100); }
    this.hold({ t: turn, k, c, ...tailOf(all), on: false }); this.run(100);
  }
  guessers() { return this.pub.roster.filter(seat => !seat.bot && seat.id !== this.pub.wearer).map(seat => seat.id); }
}
const squiggle = (n: number, at = 0): P3[] => Array.from({ length: n }, (_, i) => [Math.sin(i / 3) * .2 + at, 1.4 + Math.cos(i / 5) * .2, -.6 + Math.sin(i / 7) * .1]);
/** Everything the room and the phones receive (minus the phones named in `except`), as text to search for a leaked word. */
const everything = (table: Table, except: string[] = []) => JSON.stringify([table.pub, ...table.pub.roster.filter(seat => !seat.bot && seat.id !== 'hs' && !except.includes(seat.id)).map(seat => table.seat(seat.id))]).toLowerCase().replace(/handoff/g, '');
const KNOWN = knownWords(WORDS, LOOKALIKES);

test('a room needs exactly one pair of glasses; solo rooms get computer guessers and three turns', () => {
  assert.throws(() => rules.validateStart!(seats(2).slice(1), rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!([...seats(1), { ...seats(0)[0], id: 'hs2' }], rules.validateSettings({})), /Two devices/);
  const solo = new Table(0).pub; assert.deepEqual(solo.roster.map(seat => [seat.id, seat.bot]), [['hs', false], ['bot-1', true], ['bot-2', true], ['bot-3', true]]); assert.equal(solo.turns, 3); assert.equal(solo.wearer, 'hs');
  assert.deepEqual([1, 2, 3, 4, 8].map(people => new Table(people).pub.roster.filter(seat => seat.bot).length), [3, 2, 1, 0, 0]);
  assert.deepEqual([1, 2, 3, 8].map(people => new Table(people).pub.turns), [3, 4, 3, 8]); assert.equal(new Table(4, { laps: 2 }).pub.turns, 8);
  assert.equal(new Table(3, { bots: 'off' }).pub.roster.length, 3);
  for (const bad of [{ seconds: 30 }, { laps: 3 }, { bots: 'many' }, { words: 'rude' }, { extra: 1 }, []]) assert.throws(() => rules.validateSettings(bad));
  assert.deepEqual(rules.validateSettings({}), { seconds: 70, laps: 1, bots: 'auto', words: 'hard' });
  // The registry contract creates rounds with no lobby choice at all.
  const bare = rules.create({ roomId: 'r', roundId: 'x', seed: 1, nowMs: 0, players: seats(2).map(({ id, name, color }) => ({ id, name, color })) }, rules.validateSettings({}));
  assert.equal(bare.headsetId, 'hs'); assert.deepEqual(rules.outcome(bare).rows.map(row => row.playerId), ['p1', 'p2']);
});

test('the three choices and the word reach the headset seat only, until the reveal', () => {
  const table = new Table(3); assert.equal(table.pub.phase, 'handoff'); assert.equal(table.glasses.choices, null);
  table.hold(); table.run(1000);
  // The glasses are on a head, but perhaps still the last wearer's: no words until the new wearer says so.
  assert.equal(table.pub.phase, 'ready'); assert.equal(table.glasses.choices, null); assert.throws(() => table.act('hs', { kind: 'pick', index: 0 }), /Pinch the big button first/);
  assert.throws(() => table.act(table.guessers()[0], { kind: 'here' }), /Only the glasses/); table.act('hs', { kind: 'here' });
  const choices = table.glasses.choices!; assert.deepEqual(choices.map(choice => choice.level), [1, 2, 3]);
  const easy = new Table(3, { words: 'easy' }); easy.hold(); easy.run(1000); easy.act('hs', { kind: 'here' }); assert.deepEqual(easy.glasses.choices!.map(choice => choice.level), [0, 1, 2]);
  for (const { word } of choices) assert(!everything(table).includes(word), `${word} leaked while choosing`);
  assert.equal(table.pub.mask, ''); assert.equal(table.pub.word, undefined);
  table.act('hs', { kind: 'pick', index: 1 }); const word = choices[1].word, wearer = table.pub.wearer!;
  assert.equal(table.glasses.word, word); assert.equal(table.glasses.choices, null);
  assert.equal(table.pub.mask.replace(/ /g, '').length, word.replace(/ /g, '').length); assert.match(table.pub.mask, /^[_ -]+$/); assert.equal(table.pub.level, 2);
  const check = (when: string, except: string[] = []) => { for (const choice of choices) assert(!everything(table, except).includes(choice.word), `${choice.word} leaked ${when}`); };
  check('at the start'); assert.equal(table.seat(wearer).seat, 'phone', 'the wearer’s phone lies on a table: it gets nothing');
  table.stroke(1, squiggle(30)); const [first, second] = table.guessers();
  table.act(first, { kind: 'guess', text: 'definitely a potato' }); table.run(500); table.act(second, { kind: 'guess', text: word }); check('after guesses', [second]);
  assert.equal(table.seat(second).mine[0].text, word, 'only the phone that typed the word holds it');
  // Half time: one letter of the blanks is filled in, and nothing else.
  table.run(36000); const hinted = table.pub.mask.replace(/ /g, ''); assert.equal([...hinted].filter(char => /[a-z]/.test(char)).length, 1); assert.equal(table.pub.word, undefined);
  table.run(40000); assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.word, word); assert.equal(table.pub.mask.replace(/ {3}/g, '/').replace(/ /g, '').replace(/\//g, ' '), word);
  for (const view of [table.pub, table.glasses, table.seat(first)]) assertSerializable(view);
});

test('the public feed shows wrong guesses in full, and only that someone is close or right', () => {
  const table = new Table(3), word = table.live(0), [first, second] = table.guessers(), entry = WORDS.find(item => item.word === word)!;
  table.stroke(1, squiggle(20));
  table.act(first, { kind: 'guess', text: '  A Purple   Walrus ' }); table.run(500);
  const near = [...(entry.near ?? []), word.replace(/ /g, '').slice(0, 4), word.slice(0, -1) + 'q'].find(text => judge(text, entry, KNOWN) === 'close')!;
  table.act(first, { kind: 'guess', text: near }); table.run(500); table.act(second, { kind: 'guess', text: word.toUpperCase() + '!' });
  assert.deepEqual(table.pub.feed.map(({ by, kind, text }) => [by, kind, text]), [[first, 'wrong', 'A Purple Walrus'], [first, 'close', undefined], [second, 'correct', undefined]]);
  assert.deepEqual(table.seat(first).mine.map(item => item.kind), ['wrong', 'close']); assert.equal(table.seat(first).points, null);
  assert(table.seat(second).points! >= 500, 'early and first'); assert.deepEqual(table.pub.got, [second]);
  assert(!JSON.stringify(table.pub).toLowerCase().includes(near.toLowerCase()), 'a near miss is not shown to the room');
});

test('guessing rules: who may guess, when, how fast, and for which turn', () => {
  const table = new Table(2); table.hold(); table.run(1000);
  const wearer = table.pub.wearer!, other = table.guessers()[0], reason = (id: string, action: Record<string, unknown>) => { try { table.act(id, action); return 'accepted'; } catch (error) { return (error as Error).message; } };
  assert.equal(reason(other, { kind: 'guess', text: 'cat' }), 'Wait for the drawing to start.');
  assert.equal(reason(other, { kind: 'pick', index: 0 }), 'Only the glasses choose the word.'); assert.equal(reason(other, { kind: 'go' }), 'Only the person wearing the glasses can start.');
  table.act('hs', { kind: 'here' }); const word = table.glasses.choices![0].word; table.act('hs', { kind: 'pick', index: 0 });
  assert.equal(reason('hs', { kind: 'pick', index: 1 }), 'The word is already chosen.'); assert.equal(reason(wearer, { kind: 'go' }), 'The word is already chosen.');
  assert.equal(reason(wearer, { kind: 'guess', text: word }), 'You are drawing this one.');
  assert.equal(reason('hs', { kind: 'guess', text: word }), 'The glasses draw. Phones guess.');
  assert.equal(reason(other, { kind: 'tool', tool: 'clear' }), 'Only the glasses hold the pen.');
  assert.equal(reason(other, { kind: 'guess', text: 'a spoon', turn: table.pub.turn + 1 }), 'That turn is over.');
  assert.equal(reason(other, { kind: 'guess', text: 'a spoon?' }), 'accepted'); assert.equal(reason(other, { kind: 'guess', text: 'a fork' }), 'One guess at a time.');
  table.run(500); assert.equal(reason(other, { kind: 'guess', text: word }), 'accepted'); table.run(500); assert.equal(reason(other, { kind: 'guess', text: word }), table.pub.phase === 'live' ? 'You already got it.' : 'Wait for the drawing to start.');
  for (const bad of [null, {}, { kind: 'guess', turn: 1 }, { kind: 'guess', turn: 1, text: '   ' }, { kind: 'guess', turn: 1, text: 'x'.repeat(65) }, { kind: 'guess', turn: 0, text: 'cat' }, { kind: 'pick', turn: 1, index: 3 }, { kind: 'tool', turn: 1, tool: 'erase' }, { kind: 'guess', turn: 1, text: 'cat', extra: 1 }]) assert.throws(() => rules.parseAction(bad), JSON.stringify(bad));
  assert.deepEqual(rules.parseAction({ kind: 'guess', turn: 2, text: `  a\u0007 very ${'long '.repeat(9)}` }), { kind: 'guess', turn: 2, text: 'a very long long long long long' });
});

test('strokes: built from overlapping tails, simplified on pen up, undone, cleared and capped', () => {
  const table = new Table(2); table.live();
  const points = squiggle(70), turn = table.pub.turn, all = packPoints(points), revBefore = table.pub.rev;
  // The open stroke is public as a tail while it grows; the closed stroke replaces it.
  table.hold({ t: turn, k: 1, c: 3, ...tailOf(all.slice(0, 30 * 6)), on: true }); table.run(100);
  assert.equal(table.pub.ink.length, 0); assert.equal(table.pub.pen!.k, 1); assert.equal(table.pub.pen!.c, 3); assert.deepEqual([table.pub.pen!.i, pointCount(table.pub.pen!.d)], [0, 30]);
  table.hold({ t: turn, k: 1, c: 3, ...tailOf(all.slice(0, 60 * 6)), on: true }); table.run(200);
  assert.deepEqual([table.pub.pen!.i, pointCount(table.pub.pen!.d)], [60 - INK.tail, INK.tail], 'screens get the tail, not the whole open stroke'); assert.equal(table.pub.rev, revBefore, 'an open stroke does not resend the drawing');
  table.hold({ t: turn, k: 1, c: 3, ...tailOf(all), on: false }); table.run(300);
  assert.equal(table.pub.pen, null); assert.equal(table.pub.ink.length, 1); assert.equal(table.pub.ink[0][0], '3'); assert.equal(table.pub.rev, revBefore + 1); assert.equal(table.glasses.closed, 1);
  const kept = unpackPoints(table.pub.ink[0].slice(1)); assert(kept.length < 70 && kept.length > 8, String(kept.length));
  assert.deepEqual(kept[0].map(n => Math.round(n * 500)), points[0].map(n => Math.round(n * 500))); assert.deepEqual(kept.at(-1)!.map(n => Math.round(n * 500)), points.at(-1)!.map(n => Math.round(n * 500)));
  // The held state still says "stroke 1, pen up": nothing is added twice.
  table.run(500); assert.equal(table.pub.ink.length, 1);
  table.stroke(2, squiggle(20, .5)); table.stroke(3, squiggle(20, -.5)); assert.equal(table.pub.ink.length, 3);
  table.act('hs', { kind: 'tool', tool: 'undo' }); assert.equal(table.pub.ink.length, 2); const used = table.pub.used; assert(used > 0);
  table.act('hs', { kind: 'tool', tool: 'clear' }); assert.deepEqual(table.pub.ink, []); assert.equal(table.pub.used, 0); table.act('hs', { kind: 'tool', tool: 'undo' }); assert.deepEqual(table.pub.ink, []);
  // A pen held from an earlier turn, or a stroke number already finished, draws nothing.
  table.hold({ t: turn + 1, k: 9, c: 0, ...tailOf(all), on: false }); table.run(200); table.hold({ t: turn, k: 3, c: 0, ...tailOf(all), on: false }); table.run(200); assert.deepEqual(table.pub.ink, []);
  // A headset that goes quiet lifts the pen.
  table.hold({ t: turn, k: 4, c: 0, ...tailOf(all.slice(0, 120)), on: true }); table.run(100); assert.equal(table.pub.pen!.k, 4); table.inputs.set('hs', null); table.run(100); assert.equal(table.pub.pen, null); assert.equal(table.pub.ink.length, 1);
  for (const bad of [{}, { pose: packPose(restPose()), tip: 'x', pen: null }, { pose: [1, 2], tip: '', pen: null }, { pose: packPose(restPose()), tip: '', pen: { t: 1, k: 1, c: 6, i: 0, d: '', on: true } }, { pose: packPose(restPose()), tip: '', pen: { t: 1, k: 1, c: 0, i: 0, d: all.slice(0, (INK.tail + 1) * 6), on: true } }, { pose: packPose(restPose()), tip: '', pen: { t: 1, k: 1, c: 0, i: 0, d: 'ABC', on: true } }]) assert.throws(() => rules.parseInput(bad), JSON.stringify(bad).slice(0, 60));
  assert.equal(rules.parseInput(null), null);
});

test('ink caps hold, the largest drawing fits one message, and a screen that joins mid-turn gets all of it', () => {
  const table = new Table(1, { seconds: 90, bots: 'off' }); table.live();
  const zigzag = (k: number): P3[] => Array.from({ length: 400 }, (_, i) => [(i % 2 ? .05 : -.05) + k * .01, 1 + i * .003, -.7]);
  table.stroke(1, zigzag(0)); assert.equal(pointCount(table.pub.ink[0].slice(1)), INK.strokePoints, 'a stroke stops at its cap');
  const short = (k: number): P3[] => Array.from({ length: 22 }, (_, i) => [(i % 2 ? .05 : -.05), 1 + i * .01, -.7 + k * .002]);
  // Fill the drawing well past both caps in fast forward.
  for (let k = 2; k < 150; k++) { const all = packPoints(k < 9 ? zigzag(k) : short(k)), turn = table.pub.turn; for (let sent = INK.tail; sent < 400 + INK.tail; sent += INK.tail) { table.hold({ t: turn, k, c: k % 6, ...tailOf(all.slice(0, sent * 6)), on: sent < 400 }); table.run(34, 34); } }
  const view = table.pub, total = view.ink.reduce((sum, stroke) => sum + pointCount(stroke.slice(1)), 0);
  assert(view.ink.length <= INK.strokes && total <= INK.points, `${view.ink.length} strokes, ${total} points`); assert(total > INK.points * .9); assert.equal(view.used, 1);
  assertSerializable(view); const bytes = Buffer.byteLength(JSON.stringify({ v: '1.0', type: 'game.snapshot', roundId: 'x'.repeat(36), revision: 123456, serverTime: 1e12, publicView: view, privateView: table.glasses }));
  assert(bytes < MAX_MESSAGE_BYTES * .6, `${bytes} bytes`);
  // The snapshot cache: a screen at the current revision gets no ink; a new or reloaded screen gets every stroke.
  const encoder = new SnapshotEncoder(), encoded = encoder.encode('round', view, manifest.snapshotCache);
  const kept = snapshotForCursor('round', view, encoded, manifest.snapshotCache, { roundId: 'round', revision: view.rev }).publicView as Partial<PublicView>;
  assert.equal(kept.ink, undefined); assert.equal(kept.roster, undefined); assert(JSON.stringify(kept).length < 1500, `${JSON.stringify(kept).length} bytes a snapshot`);
  const fresh = snapshotForCursor('round', view, encoded, manifest.snapshotCache, undefined), decoder = new SnapshotDecoder();
  const joined = decoder.decode({ roundId: 'round', revision: 1, serverTime: 1, privateView: null, ...fresh }, manifest.snapshotCache)!.publicView as PublicView;
  assert.deepEqual(joined.ink, view.ink); assert.deepEqual(joined.roster, view.roster);
  const later = decoder.decode({ roundId: 'round', revision: 2, serverTime: 2, privateView: null, publicView: kept, publicCache: { revision: view.rev, reused: true } }, manifest.snapshotCache)!.publicView as PublicView;
  assert.deepEqual(later.ink, view.ink);
});

test('scoring: early and first guessers earn most, the wearer earns per guesser, and a full house ends the turn', () => {
  const table = new Table(4, { bots: 'off' }), word = table.live(2), wearer = table.pub.wearer!, [a, b, c] = table.guessers(), index = (id: string) => table.pub.roster.findIndex(seat => seat.id === id);
  table.stroke(1, squiggle(20)); table.run(7000);
  table.act(a, { kind: 'guess', text: word }); const first = table.seat(a).points!;
  table.run(30000); table.act(b, { kind: 'guess', text: word }); const second = table.seat(b).points!;
  assert(first > second + 100, `${first} then ${second}`); assert(first <= 600 && second >= 100); assert.equal(first % 10, 0);
  assert.equal(table.pub.phase, 'live'); table.run(1000); table.act(c, { kind: 'guess', text: word }); table.run(100);
  assert.equal(table.pub.phase, 'recap', 'everyone has it'); assert.equal(table.pub.gains![index(wearer)], 750, 'three guessers at the fiendish rate');
  assert.deepEqual(table.pub.scores, table.pub.gains); assert.deepEqual(table.pub.got, [a, b, c]);
  // Nobody gets it: the wearer earns nothing.
  const dud = new Table(2, { bots: 'off', seconds: 45 }); dud.live(); dud.run(46000); assert.equal(dud.pub.phase, 'recap'); assert.deepEqual(dud.pub.scores, [0, 0]);
});

test('Done is a last call, not a full stop', () => {
  const table = new Table(3); table.live(); table.run(5000); table.act('hs', { kind: 'tool', tool: 'done' });
  assert.equal(table.pub.lastCall, true); assert(table.pub.remainingMs <= 10000 && table.pub.remainingMs > 9000);
  table.run(5000); table.act('hs', { kind: 'tool', tool: 'done' }); assert(table.pub.remainingMs > 4000, 'a second press does not restart or shorten it'); assert.equal(table.pub.phase, 'live');
  table.run(5200); assert.equal(table.pub.phase, 'recap');
});

test('an evening: everyone wears once, an idle wearer gets a word, a lost headset pauses the clock, then results and a rematch', () => {
  const table = new Table(3, { seconds: 45 }), wearers: string[] = [], words: string[] = [];
  for (let turn = 1; turn <= 3; turn++) {
    assert.equal(table.pub.phase, 'handoff'); assert.equal(table.pub.turn, turn); assert.equal(table.pub.index, turn - 1); wearers.push(table.pub.wearer!);
    table.hold(null, false); table.run(3000); assert.equal(table.pub.phase, 'handoff', 'waits until the glasses are on');
    table.hold(); table.run(1000); assert.equal(table.pub.phase, 'ready'); table.run(60000); assert.equal(table.pub.phase, 'ready', 'nothing starts on a timer while the glasses change heads');
    // Turn 1: the pinch will not register, so the wearer starts from their own phone and gets a surprise word.
    if (turn === 1) { table.act(wearers[0], { kind: 'go' }); assert.equal(table.pub.phase, 'live'); assert(table.glasses.word); }
    else { table.act('hs', { kind: 'here' }); table.act('hs', { kind: 'pick', index: turn - 1 }); }
    words.push(table.glasses.word!);
    if (turn === 2) {
      table.run(10000); const left = table.pub.remainingMs; table.inputs.set('hs', null); table.run(3000); assert.equal(table.pub.phase, 'paused');
      table.run(8000); assert(Math.abs(table.pub.remainingMs - (left - 100)) <= 200, 'the clock is frozen and credited back'); table.act(table.guessers()[0], { kind: 'guess', text: 'a wild guess' });
      table.hold(); table.run(1000); assert.equal(table.pub.phase, 'live');
    }
    table.stroke(1, squiggle(20)); table.act(table.guessers()[0], { kind: 'guess', text: words.at(-1)! }); while (table.pub.phase === 'live') table.run(500);
    assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.word, words.at(-1)); table.hold(null, false); table.run(9100);
  }
  assert.deepEqual([...wearers].sort(), ['p1', 'p2', 'p3']); assert.equal(new Set(words).size, 3);
  assert.equal(table.pub.phase, 'finale'); assert.equal(table.pub.wearer, null); assert.equal(rules.outcome(table.state).complete, false);
  const scores = table.pub.scores.slice(0, 3); assert(scores.every(score => score > 0));
  // A rematch inside the round: scores reset, turn ids keep counting, the words are new.
  table.act('p2', { kind: 'again' }); assert.equal(table.pub.phase, 'handoff'); assert.equal(table.pub.turn, 4); assert.deepEqual(table.pub.scores, [0, 0, 0, 0]); assert.deepEqual(table.pub.ink, []);
  table.hold(); table.run(1000); table.act('hs', { kind: 'here' }); assert(table.glasses.choices!.every(choice => !words.includes(choice.word)));
  for (let turn = 0; turn < 3; turn++) { if (turn) { table.run(1000); table.act('hs', { kind: 'here' }); } table.act('hs', { kind: 'pick', index: 0 }); while (table.pub.phase === 'live') table.run(500); table.run(9100); }
  assert.equal(table.pub.phase, 'finale'); assert.throws(() => table.act('p1', { kind: 'guess', text: 'x' })); table.run(20100);
  const outcome = rules.outcome(table.state); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), ['p1', 'p2', 'p3']); assertSerializable(outcome);
  assert(outcome.rows.every((row, i) => i === 0 || row.score! <= outcome.rows[i - 1].score!)); assert.equal(outcome.rows[0].rank, 1); assert(outcome.winners.length >= 1);
});

test('solo: computer guessers wait for ink, guess wrong first, and their right answers pay the wearer', () => {
  let paid = 0, wrong = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const table = new Table(0, {}, seed), word = table.live(0);
    table.run(30000); assert.equal(table.pub.feed.length, 0, 'nobody guesses at an empty sky');
    table.stroke(1, squiggle(30));
    for (let t = 0; t < 40000 && table.pub.phase === 'live'; t += 500) { table.run(500); if (table.pub.phase === 'live') assert(table.pub.feed.every(item => item.text === undefined || judge(item.text, WORDS.find(entry => entry.word === word)!, KNOWN) === 'wrong'), 'bots do not blurt the word into the feed'); }
    while (table.pub.phase === 'live') table.run(500);
    const view = table.pub; assert.equal(view.phase, 'recap'); assert.equal(view.word, word);
    wrong += view.wrong!.length; assert.equal(view.gains![0], view.got.length * 150); paid += view.got.length;
    assert.deepEqual(rules.outcome(table.state).rows.map(row => row.playerId), ['hs'], 'results list the person, not the bots');
  }
  assert(paid >= 6 && paid <= 34, `bots solved ${paid} of 36`); assert(wrong >= 12, `only ${wrong} wrong guesses`);
});

test('a person can pass the glasses on before their turn starts, but not once it runs', () => {
  const table = new Table(3), first = table.pub.wearer!, other = table.guessers()[0];
  assert.throws(() => table.act(other, { kind: 'skip' }), /Only the person whose turn/);
  table.act(first, { kind: 'skip' }); assert.equal(table.pub.phase, 'handoff'); assert.equal(table.pub.turn, 2); assert.notEqual(table.pub.wearer, first); assert.equal(table.pub.index, 1);
  table.live(); assert.throws(() => table.act(table.pub.wearer!, { kind: 'skip' }), /Too late to pass/);
  // The last person passing ends the evening.
  const short = new Table(3); for (let turn = 0; turn < 3; turn++) short.act(short.pub.wearer!, { kind: 'skip' }); assert.equal(short.pub.phase, 'finale');
});

test('a disconnected guesser does not hold the turn open, and views stay serializable in every phase', () => {
  const table = new Table(3, { bots: 'off' }); const word = table.live(0), [a, b] = table.guessers();
  rules.onPresenceChange(table.state, b, false, table.now); assert.deepEqual(table.pub.away, [b]);
  table.stroke(1, squiggle(20)); table.act(a, { kind: 'guess', text: word }); table.run(100); assert.equal(table.pub.phase, 'recap');
  for (const id of ['hs', a, b]) assertSerializable(table.seat(id)); assertSerializable(table.pub);
});
