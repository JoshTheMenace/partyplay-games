import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_MESSAGE_BYTES, MAX_ROOM_PLAYERS } from '../../../party-contract/src/index';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { SnapshotDecoder, SnapshotEncoder, snapshotForCursor } from '../../../party-contract/src/snapshot-cache';
import { packPose, restPose } from '../../../party-xr/src/index';
import { manifest } from '../src/manifest';
import { rules, type Input, type State } from '../src/server';
import { BLEEP } from '../src/clean';
import { INK, packPoints, pointCount, tailOf, unpackPoints, type P3 } from '../src/ink';
import { LOOKALIKES, WORDS } from '../src/content';
import { judge, knownWords } from '../src/match';
import { DEFAULT_TUNING, TUNABLES, cleanTuning } from '../src/tuning';
import { DEFAULT_SETTINGS, FADE_MS, HAT, LAUGH_POINTS, LEVEL_FACTOR, NUDGE_MS, TWIST_FACTOR, TWISTS, turnCount, type HeadsetView, type Pen, type PhoneView, type PublicView, type TwistId } from '../src/types';

const NAMES = ['Mira', 'Oskar', 'Lin', 'Tess', 'Juno', 'Kit', 'Remy', 'Sol'];
const seats = (people: number) => [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: people }, (_, index) => ({ id: `p${index + 1}`, name: NAMES[index] ?? `Guest ${index + 1}`, color: '#28c6e7' }))];
let rooms = 0;
/** A room on a fake clock: the headset seat `hs` and `people` phones. Each table is its own room unless it names one. */
class Table {
  now = 1000; state: State; inputs = new Map<string, Input>();
  constructor(people = 3, settings: Record<string, unknown> = {}, seed = 7, roomId = `room-${++rooms}`, roundId = 'round') {
    const players = seats(people), valid = rules.validateSettings(settings); rules.validateStart!(players, valid);
    this.state = rules.create({ roomId, roundId, players, seed, nowMs: this.now }, valid);
  }
  hold(pen: Pen | null = null, worn = true) { this.inputs.set('hs', rules.parseInput({ pose: packPose({ ...restPose('standin'), worn }), tip: '', pen })); }
  run(ms: number, step = 100) { for (let t = 0; t < ms; t += step) { this.now += step; rules.tick(this.state, this.inputs, step / 1000, this.now); } }
  act(id: string, action: Record<string, unknown>) { rules.applyAction(this.state, id, rules.parseAction(['hat', 'unhat', 'sit', 'tune'].includes(action.kind as string) ? action : { turn: this.pub.turn, ...action }), this.now); }
  why(id: string, action: Record<string, unknown>) { try { this.act(id, action); return 'accepted'; } catch (error) { return (error as Error).message; } }
  get pub(): PublicView { return rules.publicView(this.state, { nowMs: this.now, phase: 'playing' }); }
  seat<T = PhoneView>(id: string) { return rules.playerView(this.state, id, { nowMs: this.now, phase: 'playing' }) as T; }
  get glasses() { return this.seat<HeadsetView>('hs'); }
  /** Glasses on, "that's me", the lesson if this wearer is new: the cards are on show. */
  cards() { this.hold(); this.run(1000); assert.equal(this.pub.phase, 'ready'); if (this.glasses.locked) this.act('hs', { kind: 'here' }); if (this.glasses.fresh) this.act('hs', { kind: 'taught' }); return this.glasses.choices!; }
  /** Wear the glasses and pick a word; returns the word. */
  live(index = 0) { const word = this.cards()[index].word; this.act('hs', { kind: 'pick', index }); assert.equal(this.pub.phase, 'live'); return word; }
  /** Draw one stroke through the held-input path, a tail at a time. */
  stroke(k: number, points: P3[], c = 1) {
    const all = packPoints(points), turn = this.pub.turn;
    for (let sent = 6; sent <= points.length + 5; sent += 6) { const d = all.slice(0, Math.min(sent, points.length) * 6); this.hold({ t: turn, k, c, ...tailOf(d), on: true }); this.run(100); }
    this.hold({ t: turn, k, c, ...tailOf(all), on: false }); this.run(100);
  }
  /** Ids of the phones that may guess this turn. */
  guessers() { return this.pub.roster.filter(seat => !seat.bot && seat.id !== this.pub.wearer).map(seat => seat.id); }
  at(id: string) { return this.pub.roster.findIndex(seat => seat.id === id); }
  /** Run the clock out and sit through the reveal. */
  finishTurn() { while (this.pub.phase === 'live') this.run(500); assert.equal(this.pub.phase, 'recap'); this.run(11100); }
}
const squiggle = (n: number, at = 0): P3[] => Array.from({ length: n }, (_, i) => [Math.sin(i / 3) * .2 + at, 1.4 + Math.cos(i / 5) * .2, -.6 + Math.sin(i / 7) * .1]);
const strings = (value: unknown): string[] => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
/** Every string the room and the phones receive (minus the phones named in `except`), to search for a leaked word. */
const everything = (table: Table, except: string[] = []) => strings([table.pub, ...table.pub.roster.filter(seat => !seat.bot && seat.id !== 'hs' && !except.includes(seat.id)).map(seat => table.seat(seat.id))]).join('\n').toLowerCase();
const KNOWN = knownWords(WORDS, LOOKALIKES), entryOf = (word: string) => WORDS.find(item => item.word === word)!;
/** A table whose first turn carries the twist asked for. */
const twisted = (twist: TwistId, people = 3, settings: Record<string, unknown> = {}) => { for (let seed = 1; seed < 200; seed++) { const table = new Table(people, { twists: 'all', tutorial: false, ...settings }, seed); if (table.pub.twist === twist) return table; } throw Error(`no seed deals ${twist}`); };

test('a room needs exactly one pair of glasses; small rooms get computer guessers; the evening has a length', () => {
  assert.throws(() => rules.validateStart!(seats(2).slice(1), rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!([...seats(1), { ...seats(0)[0], id: 'hs2' }], rules.validateSettings({})), /Two devices/);
  assert.equal(manifest.players.max, MAX_ROOM_PLAYERS); rules.validateStart!(seats(63), rules.validateSettings({}));
  const solo = new Table(0).pub; assert.deepEqual(solo.roster.map(seat => [seat.id, seat.bot]), [['hs', false], ['bot-1', true], ['bot-2', true], ['bot-3', true]]); assert.equal(solo.wearer, 'hs');
  assert.deepEqual([1, 2, 3, 4, 8].map(people => new Table(people).pub.roster.filter(seat => seat.bot).length), [3, 2, 1, 0, 0]);
  assert.equal(new Table(3, { bots: 'off' }).pub.roster.length, 3);
  for (const phones of [0, 1]) assert.throws(() => new Table(phones, { bots: 'off' }), /two phones.*computer guessers/);
  // Quick, standard, long: for a solo room, three people, eight, and a full house.
  assert.deepEqual((['quick', 'standard', 'long'] as const).map(length => [0, 3, 8, 63].map(people => new Table(people, { length }).pub.turns)), [[3, 3, 6, 6], [4, 4, 8, 12], [8, 8, 16, 24]]);
  assert.equal(turnCount('standard', 5), 5); assert.equal(turnCount('long', 5), 10);
  for (const bad of [{ seconds: 30 }, { length: 'endless' }, { bots: 'many' }, { words: 'rude' }, { pack: 'nonsense' }, { twists: 'yes' }, { hat: 'on' }, { teams: 1 }]) assert.throws(() => rules.validateSettings(bad), JSON.stringify(bad));
  assert.deepEqual(rules.validateSettings({}), DEFAULT_SETTINGS); assert.deepEqual(rules.validateSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(rules.validateSettings({ laps: 2, seconds: 45 }), { ...DEFAULT_SETTINGS, seconds: 45 }, 'a setting from an older build is dropped, not refused');
  assert.throws(() => new Table(3, { teams: true }), /Teams need at least four/); assert.equal(new Table(4, { teams: true }).pub.teams!.length, 2);
  // The registry contract creates rounds with no lobby choice at all.
  const bare = rules.create({ roomId: 'r', roundId: 'x', seed: 1, nowMs: 0, players: seats(2).map(({ id, name, color }) => ({ id, name, color })) }, rules.validateSettings({}));
  assert.equal(bare.headsetId, 'hs'); assert.deepEqual(rules.outcome(bare).rows.map(row => row.playerId).sort(), ['p1', 'p2']);
});

test('the cards and the word reach the headset seat only, until the reveal', () => {
  const table = new Table(3); assert.equal(table.pub.phase, 'handoff'); assert.equal(table.glasses.choices, null); assert.equal(table.glasses.locked, true);
  table.hold(); table.run(1000);
  // The glasses are on a head, but perhaps still the last wearer's: no words until the new wearer says so.
  assert.equal(table.pub.phase, 'ready'); assert.equal(table.glasses.choices, null); assert.equal(table.why('hs', { kind: 'pick', index: 0 }), 'Pinch the big button first.');
  assert.equal(table.why(table.guessers()[0], { kind: 'here' }), 'Only the glasses can say they are on.'); table.act('hs', { kind: 'here' });
  // A first-time wearer has the lesson before the words.
  assert.equal(table.glasses.fresh, true); assert.equal(table.glasses.choices, null); assert.equal(table.pub.lesson, true); assert.equal(table.why('hs', { kind: 'pick', index: 0 }), 'Finish the lesson first.');
  assert.equal(table.why(table.guessers()[0], { kind: 'taught' }), 'Only the glasses take the lesson.'); table.act('hs', { kind: 'taught' }); assert.equal(table.pub.lesson, false);
  const choices = table.glasses.choices!; assert.deepEqual(choices.map(choice => choice.level), [1, 2, 3]); assert.equal(new Set(choices.map(choice => choice.pack)).size, 3, 'three different packs');
  assert.deepEqual(new Table(3, { words: 'easy' }).cards().map(choice => choice.level), [0, 1, 2]);
  assert(new Table(3, { pack: 'spooky' }).cards().every(choice => choice.pack === 'spooky'));
  const check = (when: string, except: string[] = []) => { for (const choice of choices) assert(!everything(table, except).includes(choice.word), `${choice.word} leaked ${when}`); };
  check('while choosing'); assert.equal(table.pub.mask, ''); assert.equal(table.pub.word, undefined);
  table.act('hs', { kind: 'pick', index: 1 }); const word = choices[1].word, wearer = table.pub.wearer!;
  assert.equal(table.glasses.word, word); assert.equal(table.glasses.choices, null);
  assert.equal(table.pub.mask, word.replace(/[a-z]/g, '_')); assert.equal(table.pub.level, 2); assert.equal(table.pub.pack, undefined);
  check('at the start'); assert.equal(table.seat(wearer).seat, 'phone', 'the wearer’s phone lies on a table: it gets nothing'); assert.equal(table.seat(wearer).authored, null);
  table.stroke(1, squiggle(30)); const [first, second] = table.guessers();
  table.act(first, { kind: 'guess', text: 'definitely a potato' }); table.run(500); table.act(second, { kind: 'guess', text: word }); check('after guesses', [second]);
  assert.equal(table.seat(second).mine[0].text, word, 'only the phone that typed the word holds it');
  // Hints: the pack at 30% of the turn, a letter or two at 50%, more at 75%. Never the word.
  const letters = () => [...table.pub.mask].filter(char => /[a-z]/.test(char)).length, total = word.replace(/[^a-z]/g, '').length, step = Math.max(1, Math.round(total / 7));
  table.run(16000); assert.equal(table.pub.pack, undefined); assert.equal(letters(), 0);
  table.run(4000); assert.equal(table.pub.pack, choices[1].pack); assert.equal(letters(), 0);
  table.run(14000); assert.equal(letters(), step); table.run(18000); assert.equal(letters(), step * 2); assert(total - letters() >= 2, 'two letters always stay hidden'); assert.equal(table.pub.word, undefined);
  table.run(18000); assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.word, word); assert.equal(table.pub.mask, word);
  for (const view of [table.pub, table.glasses, table.seat(first)]) assertSerializable(view);
  // The next wearer has not confirmed yet: the last one may still be looking, and sees nothing new.
  table.run(13000); assert.equal(table.pub.phase, 'ready'); assert.equal(table.pub.turn, 2); assert.equal(table.glasses.locked, true); assert.equal(table.glasses.choices, null); assert.equal(table.glasses.word, null);
});

test('the public feed shows wrong guesses in full, only that someone is close or right, and never a rude word', () => {
  const table = new Table(3), word = table.live(0), [first, second] = table.guessers(), entry = entryOf(word);
  table.stroke(1, squiggle(20));
  table.act(first, { kind: 'guess', text: '  A Purple\u0007   Walrus <b> ' }); table.run(500);
  const near = [...(entry.near ?? []), word.replace(/ /g, '').slice(0, 4), word.slice(0, -1) + 'q'].find(text => judge(text, entry, KNOWN) === 'close')!;
  table.act(first, { kind: 'guess', text: near }); table.run(500); table.act(second, { kind: 'guess', text: 'you absolute sh1thead' }); table.run(500); table.act(second, { kind: 'guess', text: word.toUpperCase() + '!' });
  assert.deepEqual(table.pub.feed.map(({ n, by, kind, text }) => [n, by, kind, text]), [[1, table.at(first), 'wrong', 'A Purple Walrus b'], [2, table.at(first), 'close', undefined], [3, table.at(second), 'wrong', BLEEP], [4, table.at(second), 'correct', undefined]]);
  assert.deepEqual(table.seat(first).mine.map(item => item.kind), ['wrong', 'close']); assert.equal(table.seat(first).points, null);
  assert.deepEqual(table.seat(second).mine.map(item => item.text), [BLEEP, word.toUpperCase() + '!'], 'a rude guess is not echoed back either');
  assert(table.seat(second).points! >= 500, 'early and first'); assert.deepEqual(table.pub.got, [table.at(second)]);
  assert(!everything(table, [first, second]).includes(near.toLowerCase()), 'a near miss is not shown to the room');
  table.finishTurn(); assert.equal(table.pub.phase, 'handoff');
  const again = new Table(3); again.live(); again.act(again.guessers()[0], { kind: 'guess', text: 'a sad potato' }); again.run(500); again.act(again.guessers()[1], { kind: 'guess', text: 'A SAD POTATO!' }); again.run(500); again.act(again.guessers()[1], { kind: 'guess', text: 'arse' });
  while (again.pub.phase === 'live') again.run(500);
  assert.deepEqual(again.pub.wrong!.map(item => item.text), ['a sad potato'], 'the reveal lists each wrong guess once and leaves the rude ones out');
});

test('guessing rules: who may guess, when, how fast, and for which turn', () => {
  const table = new Table(2); table.hold(); table.run(1000);
  const wearer = table.pub.wearer!, other = table.guessers()[0];
  assert.equal(table.why(other, { kind: 'guess', text: 'cat' }), 'Wait for the drawing to start.');
  assert.equal(table.why(other, { kind: 'pick', index: 0 }), 'Only the glasses choose the word.'); assert.equal(table.why(other, { kind: 'go' }), 'Only the person wearing the glasses can start.');
  table.act('hs', { kind: 'here' }); table.act('hs', { kind: 'taught' }); const word = table.glasses.choices![0].word;
  assert.equal(table.why('hs', { kind: 'pick', index: 3 }), 'There is no such card.'); table.act('hs', { kind: 'pick', index: 0 });
  assert.equal(table.why('hs', { kind: 'pick', index: 1 }), 'The word is already chosen.'); assert.equal(table.why(wearer, { kind: 'go' }), 'The word is already chosen.');
  assert.equal(table.why(wearer, { kind: 'guess', text: word }), 'You are drawing this one.');
  assert.equal(table.why('hs', { kind: 'guess', text: word }), 'The glasses draw. Phones guess.');
  assert.equal(table.why(other, { kind: 'tool', tool: 'clear' }), 'Only the glasses hold the pen.');
  assert.equal(table.why(other, { kind: 'guess', text: 'a spoon', turn: table.pub.turn + 1 }), 'That turn is over.');
  assert.equal(table.why(other, { kind: 'guess', text: 'a spoon?' }), 'accepted'); assert.equal(table.why(other, { kind: 'guess', text: 'a fork' }), 'One guess at a time.');
  table.run(500); assert.equal(table.why(other, { kind: 'guess', text: word }), 'accepted'); table.run(500); assert.equal(table.why(other, { kind: 'guess', text: word }), table.pub.phase === 'live' ? 'You already got it.' : 'Wait for the drawing to start.');
  for (const bad of [null, {}, { kind: 'guess', turn: 1 }, { kind: 'guess', turn: 1, text: '   ' }, { kind: 'guess', turn: 1, text: '́̂ ​' }, { kind: 'guess', turn: 1, text: 'x'.repeat(129) }, { kind: 'guess', turn: 0, text: 'cat' }, { kind: 'pick', turn: 1, index: 4 }, { kind: 'tool', turn: 1, tool: 'erase' }, { kind: 'guess', turn: 1, text: 'cat', extra: 1 }, { kind: 'laugh', turn: 1 }, { kind: 'sit' }, { kind: 'hat', text: 7 }])
    assert.throws(() => rules.parseAction(bad), JSON.stringify(bad));
  assert.deepEqual(rules.parseAction({ kind: 'guess', turn: 2, text: `  a\u0007 very ${'long '.repeat(9)}` }), { kind: 'guess', turn: 2, text: 'a very long long long long long' });
  assert.deepEqual(rules.parseAction({ kind: 'guess', turn: 2, text: 'Z͑ͫ̓a̴l̵g̶o <script> café' }), { kind: 'guess', turn: 2, text: 'Zalgo script café' }, 'no stacked marks, no markup');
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

test('120 separate dots fill the stroke budget and Undo restores it', () => {
  const table = new Table(4, { twists: 'off' }); table.live();
  for (let k = 1; k <= INK.strokes; k++) table.stroke(k, [[k * .01, 1, -.6]]);
  assert.equal(table.pub.used, 1);
  assert.equal(table.pub.ink.length, INK.strokes);
  table.act('hs', { kind: 'tool', tool: 'undo' });
  assert(table.pub.used < 1);
  table.stroke(INK.strokes + 1, squiggle(10));
  assert.equal(table.pub.ink.length, INK.strokes);
});

test('a full house: 63 phones, the largest drawing, every snapshot inside one message, and a screen that joins mid-turn gets all of it', () => {
  const table = new Table(63, { seconds: 90, length: 'quick' }); assert.equal(table.pub.roster.length, 63); assert.equal(table.pub.turns, 6);
  const word = table.live();
  const zigzag = (k: number): P3[] => Array.from({ length: 400 }, (_, i) => [(i % 2 ? .05 : -.05) + k * .01, 1 + i * .003, -.7]);
  table.stroke(1, zigzag(0)); assert.equal(pointCount(table.pub.ink[0].slice(1)), INK.strokePoints, 'a stroke stops at its cap');
  const short = (k: number): P3[] => Array.from({ length: 22 }, (_, i) => [(i % 2 ? .05 : -.05), 1 + i * .01, -.7 + k * .002]);
  // Fill the drawing well past both caps in fast forward.
  for (let k = 2; k < 150; k++) { const all = packPoints(k < 9 ? zigzag(k) : short(k)), turn = table.pub.turn; for (let sent = INK.tail; sent < 400 + INK.tail; sent += INK.tail) { table.hold({ t: turn, k, c: k % 6, ...tailOf(all.slice(0, sent * 6)), on: sent < 400 }); table.run(34, 34); } }
  // Everybody guesses: twenty wrong, forty right, two asleep.
  const phones = table.guessers(); assert.equal(phones.length, 62);
  phones.slice(0, 20).forEach((id, index) => table.act(id, { kind: 'guess', text: `wrong guess number ${index} padded out` })); table.run(500);
  phones.slice(0, 40).forEach(id => table.act(id, { kind: 'guess', text: word }));
  const view = table.pub, total = view.ink.reduce((sum, stroke) => sum + pointCount(stroke.slice(1)), 0), size = (pub: PublicView, mine: unknown) => Buffer.byteLength(JSON.stringify({ v: '1.0', type: 'game.snapshot', roundId: 'x'.repeat(36), revision: 123456, serverTime: 1e12, publicView: pub, privateView: mine }));
  assert(view.ink.length <= INK.strokes && total <= INK.points, `${view.ink.length} strokes, ${total} points`); assert(total > INK.points * .9); assert.equal(view.used, 1); assert.equal(view.got.length, 40); assert.equal(view.feed.length, 8);
  assertSerializable(view); assert(size(view, table.glasses) < MAX_MESSAGE_BYTES * .8, `${size(view, table.glasses)} bytes live`);
  // The snapshot cache: a screen at the current revision gets no ink; a new or reloaded screen gets every stroke.
  const encoder = new SnapshotEncoder(), encoded = encoder.encode('round', view, manifest.snapshotCache);
  const kept = snapshotForCursor('round', view, encoded, manifest.snapshotCache, { roundId: 'round', revision: view.rev }).publicView as Partial<PublicView>;
  assert.equal(kept.ink, undefined); assert.equal(kept.roster, undefined); assert.equal(kept.gallery, undefined); assert.equal(kept.tuning, undefined); assert(JSON.stringify(kept).length < 2400, `${JSON.stringify(kept).length} bytes a snapshot`);
  const fresh = snapshotForCursor('round', view, encoded, manifest.snapshotCache, undefined), decoder = new SnapshotDecoder();
  const joined = decoder.decode({ roundId: 'round', revision: 1, serverTime: 1, privateView: null, ...fresh }, manifest.snapshotCache)!.publicView as PublicView;
  assert.deepEqual(joined.ink, view.ink); assert.deepEqual(joined.roster, view.roster);
  const later = decoder.decode({ roundId: 'round', revision: 2, serverTime: 2, privateView: null, publicView: kept, publicCache: { revision: view.rev, reused: true } }, manifest.snapshotCache)!.publicView as PublicView;
  assert.deepEqual(later.ink, view.ink);
  // The reveal (every wrong guess on show) and the finale (the gallery on show) fit too.
  while (table.pub.phase === 'live') table.run(500);
  assert.equal(table.pub.wrong!.length, 20); assert(size(table.pub, table.seat(phones[0])) < MAX_MESSAGE_BYTES * .8, `${size(table.pub, table.seat(phones[0]))} bytes at the reveal`);
  for (let turn = 1; turn < 6; turn++) { table.run(11100); const next = table.live(); table.stroke(1, zigzag(0)); table.stroke(2, zigzag(1)); table.guessers().slice(0, turn * 9).forEach(id => table.act(id, { kind: 'guess', text: next })); while ((table.pub.phase as string) === 'live') table.run(500); }
  table.run(11100); const finale = table.pub; assert.equal(finale.phase, 'finale'); assert.deepEqual(finale.ink, []); assert.equal(finale.gallery.length, 3); assertSerializable(finale);
  assert(finale.gallery.every(item => item.ink.reduce((sum, stroke) => sum + pointCount(stroke.slice(1)), 0) <= 400), 'gallery drawings are cut down');
  assert(size(finale, table.seat(phones[0])) < MAX_MESSAGE_BYTES * .8, `${size(finale, table.seat(phones[0]))} bytes at the finale`);
});

test('scoring: quick guessers earn most, and the artist earns the room’s average, weighted by the card', () => {
  const table = new Table(4, { bots: 'off' }), word = table.live(2), wearer = table.pub.wearer!, [a, b, c] = table.guessers();
  table.stroke(1, squiggle(20)); table.run(7000);
  table.act(a, { kind: 'guess', text: word }); const first = table.seat(a).points!;
  table.run(30000); table.act(b, { kind: 'guess', text: word }); const second = table.seat(b).points!;
  assert(first > second + 100, `${first} then ${second}`); assert(first <= 600 && second >= 100); assert.equal(first % 10, 0);
  assert.equal(table.pub.phase, 'live'); table.run(1000); table.act(c, { kind: 'guess', text: word }); table.run(100);
  assert.equal(table.pub.phase, 'recap', 'everyone has it'); const third = table.pub.gains![table.at(c)];
  assert.equal(table.pub.gains![table.at(wearer)], Math.round((first - 100 + second + third) / 3 * LEVEL_FACTOR[3] / 10) * 10, 'the mean of the three, without the first-in bonus, at the fiendish rate');
  assert.deepEqual(table.pub.scores, table.pub.gains); assert.deepEqual(table.pub.got, [a, b, c].map(id => table.at(id)));
  // One of three gets it: the artist earns a third of that guess. Nobody gets it: nothing.
  const one = new Table(4, { bots: 'off' }), easy = one.live(0), [d] = one.guessers(); one.stroke(1, squiggle(20)); one.act(d, { kind: 'guess', text: easy }); const got = one.seat(d).points! - 100; while (one.pub.phase === 'live') one.run(500);
  assert.equal(one.pub.gains![one.at(one.state.turns.order[0])], Math.round(got / 3 / 10) * 10);
  const dud = new Table(2, { bots: 'off', seconds: 45 }); dud.live(); dud.run(46000); assert.equal(dud.pub.phase, 'recap'); assert.deepEqual(dud.pub.scores, [0, 0]);
  // The artist's share does not grow with the room: one in three and twenty in sixty pay the same.
  const big = new Table(61, { bots: 'off' }), bigWord = big.live(0); big.stroke(1, squiggle(20)); big.guessers().slice(0, 20).forEach(id => big.act(id, { kind: 'guess', text: bigWord })); while (big.pub.phase === 'live') big.run(500);
  assert(Math.abs(big.pub.gains![big.at(big.state.turns.order[0])] - one.pub.gains![one.at(one.state.turns.order[0])]) <= 20);
});

test('Done is a last call, not a full stop', () => {
  const table = new Table(3); table.live(); table.run(5000); table.act('hs', { kind: 'tool', tool: 'done' });
  assert.equal(table.pub.lastCall, true); assert(table.pub.remainingMs <= 10000 && table.pub.remainingMs > 9000);
  table.run(5000); table.act('hs', { kind: 'tool', tool: 'done' }); assert(table.pub.remainingMs > 4000, 'a second press does not restart or shorten it'); assert.equal(table.pub.phase, 'live');
  table.run(5200); assert.equal(table.pub.phase, 'recap');
});

test('Done does not cut off a computer guesser that was nearly there: it answers in the last call', () => {
  let rushed = 0, left = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const table = new Table(0, { seconds: 90, tutorial: false }, seed), word = table.live(1); table.stroke(1, squiggle(40)); table.run(15000);
    const turn = table.state.turn, due = (within: number) => turn.bots.filter(bot => bot.plan.at(-1)?.text === word && bot.plan.at(-1)!.at - turn.inkMs < within).length, near = due(20000), all = due(Infinity);
    assert.equal(table.pub.got.length, 0, 'nobody is there yet'); table.act('hs', { kind: 'tool', tool: 'done' }); table.run(10200);
    assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.got.length, near, `seed ${seed}`); rushed += near; left += all - near;
  }
  assert(rushed >= 4, `only ${rushed} answers were brought forward`); assert(left >= 1, 'an answer that was still far off stays unsaid');
});
test('an evening: everyone wears once, a lost headset pauses the clock, then the gallery, the awards and a rematch', () => {
  const table = new Table(4, { seconds: 45, twists: 'off' }), wearers: string[] = [], words: string[] = [];
  for (let turn = 1; turn <= 4; turn++) {
    assert.equal(table.pub.phase, 'handoff'); assert.equal(table.pub.turn, turn); assert.equal(table.pub.index, turn - 1); wearers.push(table.pub.wearer!);
    assert.equal(table.pub.next, turn < 4 ? table.at(table.state.turns.order[turn]) : undefined, 'the room is told who is next'); assert.equal(table.pub.fave?.text, turn === 4 ? 'spilt soup' : undefined, 'last turn’s crowd favourite is up while the glasses change heads');
    table.hold(null, false); table.run(3000); assert.equal(table.pub.phase, 'handoff', 'waits until the glasses are on');
    table.hold(); table.run(1000); assert.equal(table.pub.phase, 'ready'); table.run(30000); assert.equal(table.pub.phase, 'ready', 'nothing starts on a timer while the glasses change heads');
    // Turn 1: the pinch will not register, so the wearer starts from their own phone and gets a surprise word.
    if (turn === 1) { table.act(wearers[0], { kind: 'go' }); assert.equal(table.pub.phase, 'live'); assert(table.glasses.word); }
    else { table.act('hs', { kind: 'here' }); table.act('hs', { kind: 'taught' }); table.act('hs', { kind: 'pick', index: turn - 2 }); }
    words.push(table.glasses.word!);
    if (turn === 2) {
      table.run(10000); const left = table.pub.remainingMs; table.inputs.set('hs', null); table.run(3000); assert.equal(table.pub.phase, 'paused');
      table.run(8000); assert(Math.abs(table.pub.remainingMs - (left - 100)) <= 200, 'the clock is frozen and credited back'); table.act(table.guessers()[0], { kind: 'guess', text: 'a wild guess' });
      table.hold(); table.run(1000); assert.equal(table.pub.phase, 'live');
    }
    // Turn 3 is the one nobody gets; on the others, as many get it as the turn number.
    table.stroke(1, squiggle(40)); table.stroke(2, squiggle(30, .3));
    if (turn !== 3) table.guessers().slice(0, turn === 4 ? 3 : turn).forEach(id => table.act(id, { kind: 'guess', text: words.at(-1)! }));
    else { table.act(table.guessers()[0], { kind: 'guess', text: 'a confused octopus' }); table.act(table.guessers()[1], { kind: 'guess', text: 'spilt soup' }); }
    while (table.pub.phase === 'live') table.run(500);
    assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.word, words.at(-1)); assert.deepEqual(table.pub.gallery, [], 'the gallery waits for the finale');
    if (turn === 3) table.act(table.guessers()[2], { kind: 'laugh', n: table.pub.wrong![1].n });
    table.hold(null, false); table.run(11100);
  }
  assert.deepEqual([...wearers].sort(), ['p1', 'p2', 'p3', 'p4']); assert.equal(new Set(words).size, 4);
  const finale = table.pub; assert.equal(finale.phase, 'finale'); assert.equal(finale.wearer, null); assert.equal(rules.outcome(table.state).complete, false);
  assert(finale.scores.every(score => score > 0)); assert.deepEqual(finale.ink, []);
  // The gallery: the best-guessed drawings first, then the one nobody got, each with its artist and its funniest wrong guess.
  assert.deepEqual(finale.gallery.map(item => [item.word, item.got, item.of]), [[words[3], 3, 3], [words[1], 2, 3], [words[0], 1, 3], [words[2], 0, 3]]);
  assert.equal(finale.gallery[3].best, 'spilt soup'); assert.equal(finale.gallery[3].by, table.at(wearers[2])); assert(finale.gallery.every(item => item.ink.length === 2 && item.ink.every(stroke => /^\d[\w-]+$/.test(stroke))));
  const awards = Object.fromEntries(finale.awards!.map(award => [award.title, award]));
  assert.deepEqual(Object.keys(awards), ['Sharpest eyes', 'Lightning thumbs', 'Clearest hand', 'Abstract genius', 'Class clown']);
  assert.equal(awards['Clearest hand'].to, table.at(wearers[3])); assert.equal(awards['Clearest hand'].note, `3 of 3 got “${words[3]}”`); assert.equal(awards['Abstract genius'].to, table.at(wearers[2])); assert.equal(awards['Class clown'].note, '1 laugh');
  // A rematch inside the round: scores reset, turn ids keep counting, the words are new, nobody needs the lesson twice.
  table.act('p2', { kind: 'again' }); assert.equal(table.pub.phase, 'handoff'); assert.equal(table.pub.turn, 5); assert.deepEqual(table.pub.scores, [0, 0, 0, 0]); assert.deepEqual(table.pub.ink, []); assert.deepEqual(table.pub.gallery, []); assert.equal(table.pub.awards, undefined);
  table.hold(); table.run(1000); table.act('hs', { kind: 'here' }); assert.equal(table.glasses.fresh, table.pub.wearer === wearers[0], 'only the wearer who started from their phone has not had the lesson'); if (table.glasses.fresh) table.act('hs', { kind: 'taught' });
  assert(table.glasses.choices!.every(choice => !words.includes(choice.word)));
  for (let turn = 0; turn < 4; turn++) { if (turn) table.cards(); table.act('hs', { kind: 'pick', index: 0 }); table.finishTurn(); }
  assert.equal(table.pub.phase, 'finale'); assert.equal(table.why('p1', { kind: 'guess', text: 'x' }), 'Wait for the drawing to start.'); table.run(48100);
  const outcome = rules.outcome(table.state); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), ['p1', 'p2', 'p3', 'p4']); assertSerializable(outcome);
  assert(outcome.rows.every((row, i) => i === 0 || row.score! <= outcome.rows[i - 1].score!)); assert.equal(outcome.rows[0].rank, 1); assert(outcome.winners.length >= 1);
});

test('awards are for the people in the room: a computer guesser takes one only when no person earned it', () => {
  // Two people, so two computer guessers fill in. The person guessing always gets there, but late: some bot is quicker.
  for (let seed = 1; seed < 40; seed++) {
    const table = new Table(2, { seconds: 90, length: 'quick', twists: 'off', tutorial: false }, seed);
    for (let turn = 0; turn < 3; turn++) { const word = table.live(1); table.stroke(1, squiggle(40)); table.run(50000); if (table.pub.phase === 'live') table.act(table.guessers()[0], { kind: 'guess', text: word }); table.finishTurn(); }
    const view = table.pub, quickest = (bot: boolean) => Math.min(...table.state.roster.filter(person => person.bot === bot).map(person => person.fastest)); assert.equal(view.phase, 'finale');
    if (!(quickest(true) < quickest(false))) continue;
    const thumbs = view.awards!.find(award => award.title === 'Lightning thumbs')!; assert.equal(view.roster[thumbs.to].bot, false, 'the quickest person, not the quicker bot');
    assert(view.awards!.every(award => !view.roster[award.to].bot)); return;
  }
  assert.fail('no seed had a bot beat the person');
});
test('with nobody on a phone, the computer guessers may take the guessing awards', () => {
  for (let seed = 1; seed < 40; seed++) {
    const table = new Table(0, { length: 'quick', twists: 'off', tutorial: false }, seed);
    for (let turn = 0; turn < 3; turn++) { table.live(0); table.stroke(1, squiggle(40)); table.finishTurn(); }
    const thumbs = table.pub.awards!.find(award => award.title === 'Lightning thumbs'); if (thumbs) { assert.equal(table.pub.roster[thumbs.to].bot, true); return; }
  }
  assert.fail('no bot ever got a word');
});
test('the wearing order goes round the whole room before anyone draws twice, across rematches', () => {
  const table = new Table(8, { length: 'quick', tutorial: false, twists: 'off' }), seen: string[] = [];
  for (let evening = 0; evening < 2; evening++) {
    for (let turn = 0; turn < 6; turn++) { seen.push(table.pub.wearer!); table.live(); table.finishTurn(); }
    assert.equal(table.pub.phase, 'finale'); if (!evening) table.act('p1', { kind: 'again' });
  }
  assert.equal(new Set(seen.slice(0, 8)).size, 8, 'eight different wearers before a repeat'); assert.deepEqual(seen.slice(8), seen.slice(0, 4));
});

test('an all-sitting rematch preserves the finale until an artist opts in, even beyond a quick rotation', () => {
  const t = new Table(9, { length: 'quick', twists: 'off' });
  const word = t.live();
  t.stroke(1, squiggle(70));
  t.act(t.guessers()[0], { kind: 'guess', text: word });
  t.finishTurn();
  const roster = [...t.state.rotation.order]; // Each handoff moves a name to the back.
  for (const id of roster) t.act(id, { kind: 'sit', on: true });
  const before = t.pub, queue = [...t.state.rotation.order];
  assert.equal(before.phase, 'finale');
  assert(before.needsArtist && before.gallery.length && before.scores.some(score => score > 0));
  for (const id of ['hs', 'p1']) assert.match(t.why(id, { kind: 'again' }), /opt in/);
  assert.deepEqual(t.pub, before);
  assert.deepEqual(t.state.rotation.order, queue);
  const artist = queue[before.turns];
  t.act(artist, { kind: 'sit', on: false });
  assert(!t.pub.needsArtist);
  t.act('p1', { kind: 'again' });
  assert.equal(t.pub.phase, 'handoff');
  assert.equal(t.pub.wearer, artist);
  assert(t.pub.scores.every(score => score === 0) && !t.pub.gallery.length);
});

test('a full room keeps the artist queue through quick lobby replays', () => {
  const phones = MAX_ROOM_PLAYERS - 1, seen: string[] = [];
  for (let round = 1; seen.length < phones; round++) {
    const t = new Table(phones, { length: 'quick' }, round, 'quick-queue', String(round));
    while (t.pub.wearer) { seen.push(t.pub.wearer); t.act(t.pub.wearer, { kind: 'skip' }); }
  }
  assert.equal(new Set(seen.slice(0, phones)).size, phones);
  assert.deepEqual(seen.slice(phones), seen.slice(0, seen.length - phones));
});

test('sitting out survives lobby replay until a phone volunteers', () => {
  const first = new Table(4, {}, 1, 'sit-out', 'a');
  const roster = [...first.state.rotation.order];
  for (const id of roster) first.act(id, { kind: 'sit', on: true });
  const used = first.state.used.size, next = new Table(4, {}, 2, 'sit-out', 'b');
  assert.equal(next.pub.phase, 'finale');
  assert(next.pub.needsArtist && next.seat('p2').sit);
  assert.equal(next.state.used.size, used);
  next.act('p2', { kind: 'sit', on: false });
  next.act('p1', { kind: 'again' });
  assert.equal(next.pub.wearer, 'p2');
  assert(next.state.turns.order.every(id => id === 'p2'));
});

test('all 63 phones can keep three words apiece in the hat', () => {
  const phones = MAX_ROOM_PLAYERS - 1, t = new Table(phones);
  for (let i = 1; i <= phones; i++) {
    for (let j = 1; j <= 3; j++) t.act('p' + i, { kind: 'hat', text: `flying hat ${i} number ${j}` });
    assert.equal(t.seat('p' + i).hat.length, 3);
  }
  assert.equal(t.pub.hat, 3 * phones);
  assert.match(t.why('p1', { kind: 'hat', text: 'one more hat' }), /3 words waiting/);
});

test('a new round in the same room does not deal the same words again', () => {
  const words = new Set<string>();
  for (let round = 0; round < 6; round++) {
    const table = new Table(3, { tutorial: false, length: 'long' }, 7, 'the-same-room');
    for (let turn = 0; turn < 8; turn++) { for (const choice of table.cards()) { assert(!words.has(choice.word), `${choice.word} came round again in round ${round}`); words.add(choice.word); } table.act('hs', { kind: 'pick', index: 0 }); table.finishTurn(); }
  }
  assert.equal(words.size, 144);
});

test('solo: computer guessers wait for ink, guess wrong first, and their right answers pay the wearer', () => {
  let paid = 0, wrong = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const table = new Table(0, {}, seed), word = table.live(0);
    table.run(30000); assert.equal(table.pub.feed.length, 0, 'nobody guesses at an empty sky');
    table.stroke(1, squiggle(30));
    for (let t = 0; t < 40000 && table.pub.phase === 'live'; t += 500) { table.run(500); if (table.pub.phase === 'live') assert(table.pub.feed.every(item => item.text === undefined || judge(item.text, entryOf(word), KNOWN) === 'wrong'), 'bots do not blurt the word into the feed'); }
    while (table.pub.phase === 'live') table.run(500);
    const view = table.pub; assert.equal(view.phase, 'recap'); assert.equal(view.word, word);
    wrong += view.wrong!.length; assert.equal(view.gains![0] > 0, view.got.length > 0); paid += view.got.length;
    assert.deepEqual(rules.outcome(table.state).rows.map(row => row.playerId), ['hs'], 'results list the person, not the bots');
  }
  assert(paid >= 6 && paid <= 34, `bots solved ${paid} of 36`); assert(wrong >= 12, `only ${wrong} wrong guesses`);
});

test('the room follows the lesson: steps tick up from the glasses only, never go back, and leave with the lesson', () => {
  const table = new Table(3); table.hold(); table.run(1000);
  assert.match(table.why('hs', { kind: 'step', step: 1 }), /glasses/, 'not before the wearer says the glasses are on');
  table.act('hs', { kind: 'here' }); assert.equal(table.pub.lesson, true); assert.equal(table.pub.step, undefined);
  table.act('hs', { kind: 'step', step: 1 }); assert.equal(table.pub.step, 1);
  table.act('hs', { kind: 'step', step: 3 }); table.act('hs', { kind: 'step', step: 2 }); assert.equal(table.pub.step, 3);
  assert.match(table.why('p1', { kind: 'step', step: 1 }), /glasses/); assert.throws(() => rules.parseAction({ kind: 'step', turn: table.pub.turn, step: 4 }));
  table.act('hs', { kind: 'taught' }); assert.equal(table.pub.lesson, false); assert.equal(table.pub.step, undefined);
});

test('refusing a turn: pass from your own phone, sit the evening out, or be passed over by a room that has waited', () => {
  const table = new Table(3, { bots: 'off' }), first = table.pub.wearer!, other = table.guessers()[0];
  assert.equal(table.why(other, { kind: 'skip' }), 'Only the person whose turn it is can pass.'); assert.equal(table.pub.nudge, false);
  table.act(first, { kind: 'skip' }); assert.equal(table.pub.phase, 'handoff'); assert.equal(table.pub.turn, 2); assert.notEqual(table.pub.wearer, first); assert.equal(table.pub.index, 1); assert.equal(table.pub.turns, 4, 'a pass by choice is final');
  table.live(); assert.equal(table.why(table.pub.wearer!, { kind: 'skip' }), 'Too late to pass: the turn has started.');
  // The last person passing ends the evening.
  const short = new Table(4); for (let turn = 0; turn < 4; turn++) short.act(short.pub.wearer!, { kind: 'skip' }); assert.equal(short.pub.phase, 'finale'); assert.deepEqual(short.pub.gallery, []);
  // The room waits forty seconds, then anyone may pass the glasses on; whoever was passed over is asked once more at the end.
  const slow = new Table(4), away = slow.pub.wearer!, friend = slow.guessers()[0]; slow.run(NUDGE_MS - 1000); assert.equal(slow.pub.nudge, false); assert.equal(slow.why(friend, { kind: 'skip' }), 'Only the person whose turn it is can pass.');
  slow.run(1000); assert.equal(slow.pub.nudge, true); assert.equal(slow.why('hs', { kind: 'skip' }), 'Only the person whose turn it is can pass.'); slow.act(friend, { kind: 'skip' });
  assert.notEqual(slow.pub.wearer, away); assert.equal(slow.pub.turns, 5); assert.equal(slow.state.turns.order.at(-1), away); assert.equal(slow.pub.nudge, false);
  // Putting the glasses on and taking the lesson each restart the wait.
  slow.hold(); slow.run(30000); slow.act('hs', { kind: 'here' }); slow.run(30000); assert.equal(slow.pub.nudge, false); slow.act('hs', { kind: 'taught' }); slow.run(39000); assert.equal(slow.pub.nudge, false); slow.run(1000); assert.equal(slow.pub.nudge, true);
  // Sitting out: no glasses for me tonight, but I still guess. Whoever is up when they sit down is passed at once.
  const shy = new Table(4, { tutorial: false }), sitter = shy.state.turns.order[1]; shy.act(sitter, { kind: 'sit', on: true }); assert.equal(shy.seat(sitter).sit, true); assert.equal(shy.why('hs', { kind: 'sit', on: true }), 'Only phones can sit out.');
  const word = shy.live(); shy.act(sitter, { kind: 'guess', text: word }); assert(shy.seat(sitter).points! > 0); shy.finishTurn();
  assert.equal(shy.pub.wearer, shy.state.turns.order[2]); assert.equal(shy.pub.index, 2); const up = shy.pub.wearer!; shy.act(up, { kind: 'sit', on: true }); assert.equal(shy.pub.wearer, shy.state.turns.order[3]); assert.equal(shy.pub.turns, 4);
  shy.act(shy.pub.wearer!, { kind: 'sit', on: true }); assert.equal(shy.pub.phase, 'finale');
});

test('a brief reload by the last unsolved guesser keeps the drawing open and the artist’s average intact', () => {
  for (const phones of [2, 3, 5, 63]) {
    const table = new Table(phones, { bots: 'off', twists: 'off' }), word = table.live(), [last, ...others] = table.guessers(), artist = table.at(table.pub.wearer!);
    for (const id of others) table.act(id, { kind: 'guess', text: word });
    rules.onPresenceChange(table.state, last, false, table.now); table.run(500);
    assert.equal(table.pub.of, phones - 1); assert.equal(table.pub.phase, 'live');
    rules.onPresenceChange(table.state, last, true, table.now); table.act(last, { kind: 'guess', text: word }); table.run(100);
    assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.got.length, phones - 1); assert.equal(table.pub.of, phones - 1);
    assert.equal(table.pub.gains![artist], Math.round(table.state.turn.times.reduce((a, b) => a + b) / (phones - 1) / 10) * 10);
  }
  const timed = new Table(3, { bots: 'off', seconds: 45 }), word = timed.live(), [a, b] = timed.guessers(), artist = timed.at(timed.pub.wearer!);
  timed.act(a, { kind: 'guess', text: word }); timed.run(44000);
  rules.onPresenceChange(timed.state, b, false, timed.now); timed.run(1000);
  assert.equal(timed.pub.phase, 'recap'); assert.equal(timed.pub.of, 2);
  assert.equal(timed.pub.gains![artist], Math.round(timed.state.turn.times[timed.at(a)] / 20) * 10);
});

test('phones that drop: a gone guesser does not hold the turn open, and a gone wearer is passed over, then asked again at the end', () => {
  const table = new Table(3, { bots: 'off' }); const word = table.live(0), order = table.state.turns.order, [, b, a] = order;
  rules.onPresenceChange(table.state, b, false, table.now); assert.deepEqual(table.pub.away, [table.at(b)]); assert.equal(table.pub.next, table.at(b), 'gone a moment: still next');
  table.act(a, { kind: 'guess', text: word }); table.run(19900);
  assert.equal(table.pub.phase, 'live'); assert.equal(table.pub.of, 2);
  table.run(100); assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.of, 1);
  for (const id of ['hs', a, b]) assertSerializable(table.seat(id)); assertSerializable(table.pub);
  // `b` is next but has now been gone twenty seconds: the glasses go to `a` instead, and `b` is asked again at the end.
  table.run(9000); assert.equal(table.pub.next, table.at(a)); table.run(2100); assert.equal(table.pub.wearer, a); assert.equal(table.pub.turns, 5); assert.equal(order.at(-1), b);
  // Still gone at the end: the evening finishes without them.
  table.live(); table.finishTurn(); assert.equal(table.pub.wearer, order[3]); table.live(); table.finishTurn(); assert.equal(table.pub.phase, 'finale');
  rules.onPresenceChange(table.state, b, true, table.now); assert.equal(table.pub.of, 1, 'a return after the game cannot change the last drawing’s result');
  // A phone that only blinked (a reload, a locked screen woken up) keeps its turn.
  const blink = new Table(3, { tutorial: false }), next = blink.state.turns.order[1]; blink.live(); while (blink.pub.phase === 'live') blink.run(500);
  rules.onPresenceChange(blink.state, next, false, blink.now); blink.run(11100); assert.equal(blink.pub.wearer, next); assert.equal(blink.pub.turns, 4);
  // A reload mid-turn loses nothing: the phone's guesses and points come back from the server.
  const reload = new Table(3), answer = reload.live(), [c] = reload.guessers(); reload.act(c, { kind: 'guess', text: 'a bowl of fog' }); reload.run(500); reload.act(c, { kind: 'guess', text: answer });
  rules.onPresenceChange(reload.state, c, false, reload.now); reload.run(2000); rules.onPresenceChange(reload.state, c, true, reload.now);
  assert.deepEqual(reload.seat(c).mine.map(item => item.kind), ['wrong', 'correct']); assert(reload.seat(c).points! > 0); assert.deepEqual(reload.pub.away, []);
});

test('a word from the hat needs someone other than its writer and artist to guess it', () => {
  const pair = new Table(2, { bots: 'off' });
  assert.equal(pair.pub.hat, undefined); assert.match(pair.why(pair.guessers()[0], { kind: 'hat', text: 'a unicorn' }), /switched off/);
  const table = new Table(3, { bots: 'off' }), [guesser, artist, writer] = table.state.turns.order;
  table.act(writer, { kind: 'hat', text: 'a unicorn' }); table.act(guesser, { kind: 'skip' });
  assert.equal(table.pub.wearer, artist); assert.equal(table.cards()[3].word, 'a unicorn');
  rules.onPresenceChange(table.state, guesser, false, table.now); table.run(20000);
  assert.equal(table.glasses.choices!.length, 3); assert.match(table.why('hs', { kind: 'pick', index: 3 }), /no such card/); assert.equal(table.pub.hat, 1);
  rules.onPresenceChange(table.state, guesser, true, table.now); table.act('hs', { kind: 'pick', index: 3 });
  assert.equal(table.pub.of, 1); table.act(guesser, { kind: 'guess', text: 'a unicorn' }); table.run(100);
  assert.equal(table.pub.phase, 'recap'); assert(table.pub.gains![table.at(writer)] > 0);
});

test('the hat: words the room writes for each other, kept friendly, drawn by someone else, and worth points to their writer', () => {
  const table = new Table(4, { tutorial: false, twists: 'off', bots: 'off' }), order = table.state.turns.order, writer = order[2];
  assert.equal(table.why('hs', { kind: 'hat', text: 'the cat' }), 'Words for the hat come from phones.');
  table.act(writer, { kind: 'hat', text: '  Oskar’s  Terrible Parking! ' }); assert.deepEqual(table.seat(writer).hat, ["oskar's terrible parking"]); assert.equal(table.pub.hat, 1);
  assert.equal(table.why(order[0], { kind: 'hat', text: 'OSKARS terrible parking' }), 'That one is already in the hat.');
  assert.equal(table.why(order[0], { kind: 'hat', text: 'what a d1ckhead' }), 'Keep it friendly: that one is not going in the hat.');
  for (const bad of ['x', '???', '12', 'смех']) assert.equal(table.why(order[0], { kind: 'hat', text: bad }), 'Use plain letters, at least two.', bad);
  assert.equal(rules.parseAction({ kind: 'hat', text: 'Café  Crème brûlée, obviously' }).kind, 'hat'); assert.deepEqual(rules.parseAction({ kind: 'hat', text: 'Café  Crème brûlée, obviously' }), { kind: 'hat', text: 'cafe creme brulee obviously' });
  for (const text of ['one', 'two', 'three']) table.act(order[0], { kind: 'hat', text: `karaoke face ${text}` });
  assert.equal(table.why(order[0], { kind: 'hat', text: 'a fourth' }), `You have ${HAT.mine} words waiting. They need drawing first.`);
  table.act(order[0], { kind: 'unhat', text: 'Karaoke Face TWO' }); assert.match(table.why(order[1], { kind: 'unhat', text: 'karaoke face one' }), /isn’t in your hat/); assert.deepEqual(table.seat(order[0]).hat, ['karaoke face one', 'karaoke face three'], 'only your own come back out');
  assert(!everything(table, [writer, order[0]]).includes('parking'), 'nobody else sees what is in the hat'); assert.equal(table.pub.hat, 3);
  for (const text of ['karaoke face one', 'karaoke face three']) table.act(order[0], { kind: 'unhat', text });
  // Turn 1 was dealt before the hat had anything in it; turn 2's wearer is offered the card, the writer never is.
  assert.equal(table.cards().length, 3); table.act('hs', { kind: 'pick', index: 0 }); table.finishTurn();
  const cards = table.cards(); assert.deepEqual(cards.map(card => card.pack), [cards[0].pack, cards[1].pack, cards[2].pack, 'hat']); assert.equal(cards[3].word, "oskar's terrible parking"); assert.equal(cards[3].level, 2);
  assert.match(table.why(writer, { kind: 'unhat', text: "oskar's terrible parking" }), /on a card/); assert.equal(table.pub.hat, 1, 'a card on offer cannot be pulled back out');
  table.act('hs', { kind: 'pick', index: 3 }); assert.equal(table.pub.hat, 0); assert.equal(table.pub.pack, 'hat', 'the room knows from the start that one of them wrote it'); assert.equal(table.pub.mask, "_____'_ ________ _______");
  assert.equal(table.seat(writer).authored, "oskar's terrible parking"); assert.equal(table.why(writer, { kind: 'guess', text: 'oskars terrible parking' }), 'You wrote this one. Sit back and enjoy it.');
  assert(!everything(table, [writer]).includes('parking')); table.stroke(1, squiggle(30));
  const [a, b] = table.guessers().filter(id => id !== writer); table.act(a, { kind: 'guess', text: 'Oskars terrible parking' }); assert.equal(table.pub.phase, 'live', 'the writer is not waited for, but the other guesser is');
  table.act(b, { kind: 'guess', text: 'oskar terrible parking' }); table.run(100); assert.equal(table.pub.phase, 'recap'); assert.equal(table.pub.author, table.at(writer));
  const gains = table.pub.gains!; assert(gains[table.at(writer)] > 0); assert.equal(gains[table.at(writer)], gains[table.at(order[1])], 'the writer scores what the artist scores');
  assert.equal(gains[table.at(order[1])], Math.round((gains[table.at(a)] - 100 + gains[table.at(b)]) / 2 * LEVEL_FACTOR[2] / 10) * 10);
  // The writer's own turn never offers their own word; a word still in the hat survives a rematch.
  table.run(11100); assert.equal(table.pub.wearer, writer); table.act(writer, { kind: 'hat', text: 'my own word' }); table.act(order[0], { kind: 'hat', text: 'grandma on a scooter' });
  table.act(table.pub.wearer!, { kind: 'skip' }); const last = table.cards(); assert.equal(last.length, 4); assert.equal(last[3].word, table.pub.wearer === order[0] ? 'my own word' : last[3].word);
  const off = new Table(3, { hat: false }); assert.equal(off.why('p1', { kind: 'hat', text: 'anything' }), 'The hat is switched off for this room.');
});

test('an unchosen hat word can be withdrawn after the artist picks another card or passes', () => {
  for (const pass of [false, true]) {
    const table = new Table(4), order = table.state.turns.order, writer = order[0], text = 'a magic carpet';
    table.act(writer, { kind: 'hat', text });
    for (const id of order.slice(0, -1)) table.act(id, { kind: 'skip' });
    assert.equal(table.cards()[3].word, text);
    if (pass) table.act(order.at(-1)!, { kind: 'skip' });
    else table.act('hs', { kind: 'pick', index: 0 });
    table.act(writer, { kind: 'unhat', text });
    assert.equal(table.pub.hat, 0);
  }
});

test('the hat survives into the next round of the same room, for the people still in it', () => {
  const first = new Table(3, { tutorial: false }, 7, 'hat-room'); first.act('p1', { kind: 'hat', text: 'the neighbours cat' }); first.act('p3', { kind: 'hat', text: 'dad dancing at a wedding' });
  const second = new Table(2, { tutorial: false }, 8, 'hat-room'); assert.equal(second.pub.hat, 1, 'p3 has gone home, and their word with them'); assert.deepEqual(second.seat('p1').hat, ['the neighbours cat']);
});

test('twists: one line at a time, vanishing ink, a rush job, and an artist who cannot see', () => {
  const one = twisted('oneline'); assert.equal(one.pub.twist, 'oneline'); one.live();
  one.stroke(1, squiggle(20)); one.stroke(2, squiggle(20, .3)); assert.equal(one.pub.ink.length, 1, 'the second line wiped the first'); assert.equal(one.pub.ink[0], one.state.turn.strokes[0].c + one.state.turn.strokes[0].d);
  // A twitch of the fingers (under four points) wipes nothing until it becomes a line.
  const turn = one.pub.turn, dot = packPoints(squiggle(3, .6)); one.hold({ t: turn, k: 3, c: 1, i: 0, d: dot, on: true }); one.run(100); assert.equal(one.pub.ink.length, 1); one.hold({ t: turn, k: 3, c: 1, i: 0, d: dot, on: false }); one.run(100); assert.equal(one.pub.ink.length, 2);
  one.stroke(4, squiggle(20, -.3)); assert.equal(one.pub.ink.length, 1); while (one.pub.phase === 'live') one.run(500); assert.equal(one.pub.ink.length, 4, 'the reveal brings back everything that was drawn');
  const fade = twisted('fade'); fade.live(); fade.stroke(1, squiggle(12)); fade.run(FADE_MS - 3000); fade.stroke(2, squiggle(12, .3)); assert.equal(fade.pub.ink.length, 2);
  fade.run(2800); assert.equal(fade.pub.ink.length, 1, 'the first line has gone'); fade.run(FADE_MS); assert.equal(fade.pub.ink.length, 0); assert(fade.pub.used > 0, 'vanished ink still counts against the budget');
  fade.act('hs', { kind: 'tool', tool: 'done' }); fade.run(10100); assert.equal(fade.pub.phase, 'recap'); assert.equal(fade.pub.ink.length, 2);
  const rush = twisted('rush', 3, { seconds: 70 }); assert.equal(rush.pub.turnMs, 35000); assert.equal(rush.pub.remainingMs, 35000); rush.live(); rush.run(34000); assert.equal(rush.pub.phase, 'live'); rush.run(1100); assert.equal(rush.pub.phase, 'recap');
  assert.equal(twisted('rush', 3, { seconds: 45 }).pub.turnMs, 25000, 'never under 25 seconds');
  // Invisible ink is kept by the glasses; the rules only announce it. A twist turn pays the artist half as much again.
  const blind = twisted('blind', 4, { bots: 'off' }), word = blind.live(0), [a] = blind.guessers(); blind.stroke(1, squiggle(20)); assert.equal(blind.pub.ink.length, 1); blind.act(a, { kind: 'guess', text: word }); const got = blind.seat(a).points! - 100;
  while (blind.pub.phase === 'live') blind.run(500); assert.equal(blind.pub.gains![blind.at(blind.state.turns.order[0])], Math.round(got / 3 * TWIST_FACTOR / 10) * 10); assert.equal(blind.pub.twist, 'blind');
  blind.run(11100); assert(blind.pub.twist && blind.pub.twist !== 'blind', 'with twists on every turn, never the same one twice running');
});

test('how often twists come up: never when off, never first or twice running under "some", about a third of turns', () => {
  let twists = 0, turns = 0; const kinds = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    const table = new Table(6, { length: 'long', tutorial: false, twists: 'some' }, seed); let before = true;
    for (let turn = 0; turn < 12; turn++) {
      const twist = table.pub.twist; if (twist) { twists++; kinds.add(twist); assert(turn > 0, 'never the first turn'); assert(!before, 'never twice running'); } before = !!twist || turn === 0 && false; turns++;
      table.live(); table.finishTurn();
    }
  }
  assert.deepEqual([...kinds].sort(), Object.keys(TWISTS).sort()); assert(twists / turns > .2 && twists / turns < .35, `${twists} of ${turns}`);
  const off = new Table(4, { twists: 'off', tutorial: false }); for (let turn = 0; turn < 4; turn++) { assert.equal(off.pub.twist, undefined); off.live(); off.finishTurn(); }
  // A first-time wearer is spared: they have a lesson to get through.
  for (let seed = 1; seed <= 20; seed++) { const fresh = new Table(4, { twists: 'some' }, seed); for (let turn = 0; turn < 4; turn++) { assert.equal(fresh.pub.twist, undefined); fresh.live(); fresh.finishTurn(); } }
});

test('the laugh vote: one vote each at the reveal, not for yourself, and the favourite earns its points', () => {
  const table = new Table(4, { bots: 'off', tutorial: false }), [a, b, c] = (table.live(), table.guessers()), wearer = table.pub.wearer!;
  table.act(a, { kind: 'guess', text: 'a haunted trombone' }); table.act(b, { kind: 'guess', text: 'soup, but angry' });
  assert.equal(table.why(c, { kind: 'laugh', n: 1 }), 'Voting is closed.'); while (table.pub.phase === 'live') table.run(500);
  const [trombone, soup] = table.pub.wrong!; assert.deepEqual([trombone.text, trombone.by, trombone.laughs], ['a haunted trombone', table.at(a), 0]);
  assert.equal(table.why(a, { kind: 'laugh', n: trombone.n }), 'You cannot vote for your own guess.'); assert.equal(table.why('hs', { kind: 'laugh', n: soup.n }), 'Phones vote for the funniest guess.'); assert.equal(table.why(c, { kind: 'laugh', n: 99 }), 'That guess is not on the list.');
  table.act(c, { kind: 'laugh', n: trombone.n }); assert.equal(table.seat(c).voted, trombone.n); table.act(c, { kind: 'laugh', n: soup.n }); assert.deepEqual(table.pub.wrong!.map(item => item.laughs), [0, 1], 'a second vote moves the first');
  table.act(a, { kind: 'laugh', n: soup.n }); table.act(wearer, { kind: 'laugh', n: trombone.n }); table.act(b, { kind: 'laugh', n: trombone.n }); assert.deepEqual(table.pub.wrong!.map(item => item.laughs), [2, 2]);
  assert.equal(table.pub.fave, undefined); table.run(11100);
  assert.deepEqual(table.pub.fave, { by: table.at(a), text: 'a haunted trombone' }, 'a tie goes to the earlier guess'); assert.equal(table.pub.scores[table.at(a)], LAUGH_POINTS); assert.equal(table.pub.scores[table.at(b)], 0);
  // No laughs, no favourite.
  table.live(); table.act(table.guessers()[0], { kind: 'guess', text: 'beige' }); table.finishTurn(); assert.equal(table.pub.fave, undefined);
});

test('teams: sides alternate down the wearing order, the room sees both averages, and the better side wins together', () => {
  const table = new Table(5, { teams: true, tutorial: false, twists: 'off' }), order = table.state.turns.order, team = (id: string) => table.pub.roster[table.at(id)].team;
  assert.deepEqual(order.map(team), [0, 1, 0, 1, 0]); assert.deepEqual(table.pub.teams, [0, 0]);
  const word = table.live(); table.stroke(1, squiggle(20)); const [quick] = table.guessers().filter(id => team(id) === 1); table.act(quick, { kind: 'guess', text: word }); table.finishTurn();
  const scores = table.pub.scores, mean = (side: number) => Math.round(table.pub.roster.reduce((sum, seat, index) => sum + (seat.team === side ? scores[index] : 0), 0) / table.pub.roster.filter(seat => seat.team === side).length);
  assert.deepEqual(table.pub.teams, [mean(0), mean(1)]); assert(table.pub.teams![1] > table.pub.teams![0], 'two players share the guess on one side, three share the drawing on the other');
  assert.deepEqual(rules.outcome(table.state).winners.sort(), order.filter(id => team(id) === 1).sort());
  assert.equal(new Table(4).pub.roster[0].team, undefined); assert.equal(new Table(4).pub.teams, undefined);
});

test('tuning the glasses: any seat may change the feel settings; values are clamped, relayed in the cached view, and kept for the room', () => {
  const table = new Table(2, {}, 7, 'tuning-room'), rev = table.pub.rev; assert.deepEqual(table.pub.tuning, {});
  table.act('hs', { kind: 'tune', values: { ...DEFAULT_TUNING } }); assert.deepEqual(table.pub.tuning, DEFAULT_TUNING); assert.equal(table.pub.rev, rev + 1, 'screens are sent the change once');
  table.act('p1', { kind: 'tune', values: { smooth: 61, cardDist: 9999, width: 7.26, speed: 3.4, nonsense: 4, glow: 'bright' } });
  assert.deepEqual(table.pub.tuning, { ...DEFAULT_TUNING, smooth: 60, cardDist: 300, width: 7, speed: 3 }, 'snapped to the step, clamped to the range, unknown keys dropped');
  for (const bad of [{ kind: 'tune' }, { kind: 'tune', values: {} }, { kind: 'tune', values: { nonsense: 1 } }, { kind: 'tune', values: [1] }]) assert.throws(() => rules.parseAction(bad), JSON.stringify(bad));
  assert(JSON.stringify(rules.parseAction({ kind: 'tune', values: DEFAULT_TUNING })).length < 400, 'a full set fits the action size limit');
  assert.deepEqual(TUNABLES.filter(item => item.value < item.min || item.value > item.max || !item.raise || !item.lower), [], 'every default is inside its range and says when to turn it');
  assert.equal(new Table(2, {}, 8, 'tuning-room').pub.tuning.smooth, 60, 'the next round in the room starts from what was set');
  // The room also remembers who has had the lesson.
  table.cards(); const taught = table.pub.wearer!, again = new Table(2, {}, 7, 'tuning-room'); again.hold(); again.run(1000); again.act('hs', { kind: 'here' }); assert.equal(again.glasses.fresh, again.pub.wearer !== taught);
  assert.deepEqual(cleanTuning(null), {}); assert.deepEqual(cleanTuning({ step: -5 }), { step: 2 });
});
