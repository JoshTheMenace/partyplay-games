import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_MESSAGE_BYTES } from '../../../party-contract/src/index';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, quatFromYawPitch, restPose, type XrPose } from '../../../party-xr/src/index';
import { musicMood } from '../src/audio';
import { COGS } from '../src/house';
import { HOUSES } from '../src/houses/index';
import { PLAYS, TUNING, finaleTitle, openSpot, passLine, startHint, type Charm, type Held, type PlayKind, type Settings, type TrapKind } from '../src/model';
import { rules } from '../src/server';
import { DEFAULT_TUNING } from '../src/tuning';

const HEADSET = { id: 'glasses', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } };
const person = (id: string) => ({ id, name: id[0].toUpperCase() + id.slice(1), color: '#ff5748' });
const crowd = (count: number) => Array.from({ length: count }, (_, at) => `p${at + 1}`);
/** Everyone's first turn in these rooms is a minute and the first-timer's half-minute. */
const FIRST = 60000 + TUNING.rookieMs;
const worn = (patch: Partial<XrPose> = {}) => packPose({ ...restPose('standin'), worn: true, ...patch });
let rooms = 0;
/** A room on a fake clock: the headset's held input is whatever `pose` is, ticked 30 times a second. A fresh room id is a room that has never played. */
function room(people: string[], settings: Partial<Settings> = {}, seed = 4242, roomId = `room-${++rooms}`) {
  const players = [HEADSET, ...people.map(person)], chosen = rules.validateSettings({ seconds: 60, ...settings });
  rules.validateStart!(players, chosen);
  let now = 100000, pose: number[] | null = null, selects = 0; const held = new Map<string, Held>();
  const state = rules.create({ roomId, roundId: 'round', players, seed, nowMs: now }, chosen);
  const api = {
    state, held, get now() { return now; }, get house() { return state.house; },
    run(ms: number) { for (const end = now + ms; now < end;) { now += 1000 / 30; rules.tick(state, new Map<string, Held>([...held, ['glasses', pose]]), 1 / 30, now); } },
    wear(patch: Partial<XrPose> = {}) { pose = worn({ selects, ...patch }); }, off() { pose = null; },
    pinch() { selects++; api.wear(); },
    /** Turn the wearer's head to look at a point in the house from where they stand. */
    look(x: number, y: number, z: number) { const node = state.house.nodes[state.wearer.node], dx = x - node.x, dy = y - node.y - 1.6, dz = z - node.z; api.wear({ head: { p: [node.x, node.y + 1.6, node.z], q: quatFromYawPitch(Math.atan2(-dx, -dz), Math.asin(dy / Math.hypot(dx, dy, dz))) } }); },
    act(playerId: string, action: Record<string, unknown>) { rules.applyAction(state, playerId, rules.parseAction(action), now); },
    refuses(playerId: string, action: Record<string, unknown>, reason: RegExp) { assert.throws(() => api.act(playerId, action), reason); },
    view() { const view = rules.publicView(state, { nowMs: now, phase: 'playing' }); assertSerializable(view); return view; },
    /** Put the glasses on, skip the lesson and start the turn, with the computer gremlins asleep unless a test wakes them. The long wick changes no rule. */
    start(bots = false, charm: Charm = 'wick') {
      api.wear(); api.run(1000); assert.equal(state.turns.phase, 'ready'); if (state.lesson) api.act('glasses', { k: 'skip', turn: state.turns.turn });
      api.act('glasses', { k: 'start', turn: state.turns.turn, charm }); assert.equal(state.turns.phase, 'live'); if (!bots) state.gremlins.forEach(gremlin => { gremlin.nextBotAt = Infinity; });
    },
    hop(node: number) { api.act('glasses', { k: 'hop', turn: state.turns.turn, node }); },
    /** Walk the shortest way one spot at a time. */
    walk(to: number) { for (const node of state.house.route(state.wearer.node, to, state.machines)!.slice(1)) { if (state.turns.phase !== 'live') return; api.run(400); api.hop(node); } },
    gremlin(id: string) { return state.gremlins.find(gremlin => gremlin.id === id)!; },
    fill(id: string) { api.gremlin(id).energy = TUNING.energyMax; },
    /** Put a gremlin behind a vent without the run through the ducts. */
    lurk(id: string, vent: number) { assert(vent >= 0, 'there is such a vent'); Object.assign(api.gremlin(id), { vent, from: vent, leftAt: 0, arriveAt: 0 }); },
    /** A vent that looks into the room of `node`; one from which the wearer on `node` is within reach of a paw. */
    ventOf(node: number) { return state.house.vents.findIndex(vent => vent.room === state.house.nodes[node].room); },
    ventBy(node: number) { return state.house.vents.findIndex(vent => vent.node === node || state.house.nextTo(vent.node, state.machines).includes(node)); },
    /** Drop a trap on `node` from a vent in its room, with a full meter. */
    place(id: string, kind: TrapKind, node: number) { api.lurk(id, api.ventOf(node)); api.fill(id); api.act(api.gremlin(id).paw, { k: 'play', turn: state.turns.turn, kind, node }); },
    pull(id: string, kind: Exclude<PlayKind, TrapKind>) { api.act(api.gremlin(id).paw, { k: 'play', turn: state.turns.turn, kind }); },
    /** The spot `steps` along the wearer's way to the cog furthest off. */
    ahead(steps: number) { const house = state.house, ways = state.cogs.map(cog => house.route(state.wearer.node, cog, state.machines)!).sort((a, b) => b.length - a.length); assert(ways[0].length > steps, 'the furthest cog is far enough off'); return ways[0][steps]; },
    /** Sit out the rest of the turn and its recap. */
    finish() { for (let guard = 0; state.turns.phase !== 'recap' && guard < 800; guard++) api.run(250); assert.equal(state.turns.phase, 'recap'); api.run(state.config.recapMs + 200); },
  };
  return api;
}
type Game = ReturnType<typeof room>;

test('the TV and recorder follow the same music changes at the door, final countdown and recap', () => {
  const game = room(['sam']);
  assert.equal(musicMood(game.view()), 'lobby');
  game.start();
  assert.equal(musicMood(game.view()), 'turn');
  assert.equal(musicMood({ ...game.view(), awake: true }), 'awake');
  game.run(FIRST - 31000);
  assert.equal(musicMood(game.view()), 'turn');
  game.run(2000);
  assert.equal(musicMood(game.view()), 'awake');
  game.run(30000);
  assert.equal(musicMood(game.view()), 'between');
});
/** A head that jerks back and bodily away for a fifth of a second, then settles: what a real jump looks like to the glasses. */
function jump(game: Game, settle = 1500) {
  for (let i = 1; i <= 6; i++) { game.wear({ head: { p: [0, 1.6, i * .015], q: quatFromYawPitch(0, i * .12) }, jolt: { turn: 220, move: .9 } }); game.run(33); }
  game.wear(); game.run(settle);
}

test('settings: defaults, every option, and rejection of anything else', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 150, scares: true, comfort: 'blink', tvMap: 'auto', bots: 'auto', house: 'tour', wearers: 8, tuning: {} });
  assert.deepEqual(rules.validateSettings({ seconds: 60, scares: false, comfort: 'glide', tvMap: 'off', bots: 'off', house: 'playhouse', wearers: 4, tuning: { gaze: 99, nonsense: 1 } }), { seconds: 60, scares: false, comfort: 'glide', tvMap: 'off', bots: 'off', house: 'playhouse', wearers: 4, tuning: { gaze: 50 } });
  for (const bad of [null, [], { seconds: 45 }, { scares: 'yes' }, { comfort: 'smooth' }, { extra: 1 }, { bots: 'many' }, { house: 'castle' }, { wearers: 5 }, { tvMap: true }, { tuning: [] }]) assert.throws(() => rules.validateSettings(bad));
});
test('seats: one device is the glasses, up to 63 people are the phones, computer gremlins fill a small room and packs share a big one', () => {
  assert.throws(() => rules.validateStart!([person('ann')], rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!([HEADSET, { ...HEADSET, id: 'second' }], rules.validateSettings({})), /Two devices/);
  assert.throws(() => rules.validateStart!([HEADSET, person('ann')], rules.validateSettings({ bots: 'off' })), /at least two people/);
  assert.throws(() => rules.validateStart!([HEADSET, ...crowd(64).map(person)], rules.validateSettings({})), /seats 63 people/); rules.validateStart!([HEADSET, ...crowd(63).map(person)], rules.validateSettings({}));
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset' }, true), { xr: 'headset', standIn: false }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, false));
  const solo = room([]); assert.equal(solo.state.solo, true); assert.deepEqual(solo.state.turns.order, ['glasses']); assert.deepEqual(solo.state.gremlins.map(gremlin => gremlin.id), ['bot-1', 'bot-2']);
  const one = room(['ann']); assert.deepEqual(one.state.turns.order, ['ann']); assert.deepEqual(one.state.gremlins.map(gremlin => gremlin.bot), [true, true]);
  const two = room(['ann', 'bo']), wearer = two.state.turns.order[0]; assert.deepEqual(two.state.gremlins.map(gremlin => [gremlin.id === wearer, gremlin.bot]), [[false, false], [false, true]]);
  const full = room('abcdefgh'.split('')), house = full.house; assert.equal(full.state.gremlins.length, 7); assert(full.state.gremlins.every(gremlin => !gremlin.bot && gremlin.size === 1 && gremlin.paw === gremlin.id && gremlin.id !== full.state.turns.order[0])); assert.deepEqual([...full.state.turns.order].sort(), 'abcdefgh'.split(''));
  // Everyone starts behind a different vent, none of them in the room the wearer starts in.
  assert.equal(new Set(full.state.gremlins.map(gremlin => gremlin.vent)).size, 7); assert(full.state.gremlins.every(gremlin => house.vents[gremlin.vent].room !== house.nodes[house.start].room));
  // Nine people: eight gremlins, still one each. Ten: the walls are full, so they are dealt into eight packs.
  const nine = room(crowd(9)); assert.deepEqual(nine.state.gremlins.map(gremlin => gremlin.size), [1, 1, 1, 1, 1, 1, 1, 1]);
  const ten = room(crowd(10)), view = ten.view(); assert.deepEqual(view.gremlins.map(gremlin => [gremlin.id, gremlin.size]), [['pack-1', 2], ['pack-2', 1], ['pack-3', 1], ['pack-4', 1], ['pack-5', 1], ['pack-6', 1], ['pack-7', 1], ['pack-8', 1]]);
  assert.equal(view.people.find(item => item.id === view.turn.wearer)!.pack, -1); assert.deepEqual(view.people.filter(item => item.id !== view.turn.wearer).map(item => item.pack).sort(), [0, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(room(['ann', 'bo', 'cy'], { bots: 'off' }).state.gremlins.length, 2);
  assert.equal(rules.parseInput(null), null); assert.throws(() => rules.parseInput([1, 2, 3])); assert.equal(rules.neutralInput(), null);
  assert.deepEqual(rules.parseInput({ sx: 3, sy: -.5 }), { sx: 1, sy: -.5 }); assert.throws(() => rules.parseInput({ sx: 'left', sy: 0 }));
});
test('a turn waits for the glasses; a pinch alone does not start it; it pauses when they come off and resumes', () => {
  const game = room(['ann', 'bo']), { state } = game, first = state.turns.order[0], near = game.house.hops(game.house.start, state.machines)[0];
  game.run(3000); assert.equal(state.turns.phase, 'handoff'); assert.equal(game.view().turn.wearerName, first === 'ann' ? 'Ann' : 'Bo');
  game.refuses('glasses', { k: 'hop', turn: 1, node: near }, /Wait for the turn/); game.refuses(first, { k: 'start', turn: 1 }, /glasses on first/);
  game.wear(); game.run(1000); assert.equal(state.turns.phase, 'ready'); game.pinch(); game.run(500); assert.equal(state.turns.phase, 'ready', 'pinches belong to the lesson');
  game.refuses('glasses', { k: 'start', turn: 1 }, /Finish the lesson/); game.act(first, { k: 'start', turn: 1 }); assert.equal(state.turns.phase, 'live'); assert.equal(game.view().lesson, null);
  game.run(5000); const before = game.view().turn.remainingMs; assert(before < FIRST - 4900 && before > FIRST - 6000);
  game.off(); game.run(4000); assert.equal(state.turns.phase, 'paused'); const frozen = game.view().turn.remainingMs; game.run(6000); assert.equal(game.view().turn.remainingMs, frozen);
  game.refuses('glasses', { k: 'hop', turn: 1, node: near }, /Paused/);
  game.wear(); game.run(1200); assert.equal(state.turns.phase, 'live'); assert(Math.abs(game.view().turn.remainingMs - frozen) < 500);
});
test('a dropout and a full pause hold the paw, pocket theft, signal and timers together', () => {
  const game = room(crowd(63)), { state } = game;
  game.start(); game.run(600);
  const pack = state.gremlins[0], [driver, scout] = pack.members, signal = { k: 'signal', turn: 1, vent: (pack.vent + 1) % state.house.vents.length };
  game.act(scout, signal);
  const before = game.view().turn.remainingMs, shift = pack.pawUntil - game.now;
  state.wearer.cogs = 1; state.darkUntil = game.now + 3000;
  state.grab = { id: 101, by: pack.id, vent: pack.vent, at: game.now, until: game.now + 2000, seen: 0 };
  game.off(); game.run(1000);
  assert.equal(state.turns.phase, 'live');
  game.refuses(scout, { k: 'wind', turn: 1 }, /Paused/);
  game.wear(); game.run(120); game.off(); game.run(14500);
  assert.equal(game.view().turn.phase, 'paused');
  assert.equal(pack.paw, driver); assert(state.grab && state.grab.until - game.now > 1700);
  game.wear(); game.run(950);
  const after = game.view();
  assert.equal(after.turn.phase, 'live'); assert.equal(after.gremlins[0].signal?.vent, signal.vent);
  assert(after.turn.remainingMs >= before - 500); assert(pack.pawUntil - game.now >= shift - 500);
  assert(state.darkUntil - game.now > 2500);
  assert.equal(state.wearer.cogs, 1); assert(state.grab && state.grab.until - game.now > 1500);
});

test('the recap names the next wearer even when the queue changes', () => {
  const game = room(['ann', 'bo', 'sam']), [, second, third] = game.state.turns.order;
  game.start(); game.run(FIRST + 100);
  assert.equal(passLine(game.view()), `Pass the glasses to ${person(second).name}.`);
  rules.onPresenceChange(game.state, second, false, game.now);
  assert.equal(passLine(game.view()), `Pass the glasses to ${person(third).name}.`);
  assert.equal(passLine(game.view(), third), 'You’re next. Take the glasses.');
  game.run(game.state.config.recapMs); assert.equal(game.view().turn.wearer, third);
  game.start(); game.run(FIRST + 100); assert.equal(passLine(game.view()), 'Final scores next.');
});

test('solo learners have no deadline until the charms, groups see the automatic start', () => {
  const solo = room([]); solo.wear(); solo.run(92000);
  assert.equal(solo.view().turn.phase, 'ready'); assert.equal(startHint(solo.view().turn, solo.now), 'Take your time');
  solo.act('glasses', { k: 'skip', turn: 1 });
  assert.equal(solo.view().turn.autoStartAt, solo.now + TUNING.lessonGoMs);
  solo.run(TUNING.lessonGoMs + 100); assert.equal(solo.view().turn.phase, 'live');
  const group = room(['ann', 'bo']); group.wear(); group.run(1000);
  assert.equal(startHint(group.view().turn, group.now), 'Starts in 90s');
  group.run(89000); assert.equal(startHint(group.view().turn, group.now), 'Starts in 1s');
  group.run(1000); assert.equal(group.view().turn.phase, 'live');
});

test('passing and starting another evening both prefer phones in the room', () => {
  const game = room(crowd(4)), { state } = game, [a, b, c, d] = state.turns.order;
  rules.onPresenceChange(state, b, false, game.now);
  game.act(a, { k: 'pass', turn: 1 }); assert.equal(game.view().turn.wearer, c);
  game.act(c, { k: 'pass', turn: state.turns.turn }); game.act(d, { k: 'pass', turn: state.turns.turn });
  game.act(a, { k: 'again', turn: 0 });
  assert(!state.turns.order.includes(b));
});

test('the lesson: a first-time wearer blinks, bonks a gremlin and pops a fake before the clock starts; next time there is none', () => {
  const game = room(['ann']), { state } = game, house = game.house, home = house.nodes[house.start].room;
  game.wear(); game.run(1000); const lesson = game.view().lesson!; assert.equal(lesson.step, 0); assert.equal(house.vents[lesson.vent].room, home); assert.equal(house.nodes[lesson.node].room, home); assert.notEqual(lesson.node, house.start);
  const inside = house.hops(house.start, state.machines).find(node => house.nodes[node].room === home && node !== lesson.node)!, outside = house.hops(house.start, state.machines).find(node => house.nodes[node].room !== home);
  if (outside !== undefined) game.refuses('glasses', { k: 'hop', turn: 1, node: outside }, /Not until your turn starts/);
  // One: blink to a wisp.
  game.hop(inside); assert.equal(state.wearer.node, inside); assert.equal(game.view().lesson!.step, 1); assert.deepEqual([game.view().events.at(-1)!.kind, game.view().events.at(-1)!.score], ['lesson', 1]);
  // Nothing is at stake yet: the gremlins wait, and the clock has not started.
  game.refuses('ann', { k: 'wind', turn: 1 }, /Wait for the turn/); assert(state.gremlins.every(gremlin => gremlin.nextBotAt === Infinity)); assert.equal(game.view().turn.remainingMs, FIRST); assert.equal(game.view().turn.rookie, true);
  // Two: bonk the gremlin at the vent. A wild swing teaches nothing.
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'nothing' }); assert.equal(game.view().lesson!.step, 1); game.run(1000);
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: 'lesson' }); assert.equal(game.view().lesson!.step, 2); assert.equal(game.view().bonk!.hit, 'gremlin');
  const fake = game.view().traps[0]; assert.deepEqual([fake.kind, fake.node, fake.by, fake.id], ['decoy', game.view().lesson!.node, 'lesson', game.view().lesson!.trap]);
  // Wherever their first blink took them, the fake is somewhere else in the same room: never under their feet, where it could not be pointed at.
  for (const from of game.house.nodes.map((_, index) => index).filter(index => game.house.nodes[index].room === game.house.nodes[game.house.start].room)) {
    const other = room(['ann']); other.wear(); other.run(1000); other.state.wearer.node = from; other.state.lesson!.step = 1;
    other.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: 'lesson' }); const spot = other.view().traps[0].node; assert.notEqual(spot, from); assert.equal(other.house.nodes[spot].room, other.house.nodes[from].room);
  }
  // Three: pop the fake cog, which cannot be walked into.
  game.run(1000); game.refuses('glasses', { k: 'hop', turn: 1, node: fake.node }, /Pop the fake first/); game.refuses('glasses', { k: 'start', turn: 1 }, /Finish the lesson/);
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: fake.id }); assert.equal(game.view().lesson!.step, 3); assert.equal(game.view().traps.length, 0); assert.equal(state.wearer.score, 0, 'practice scores nothing');
  // Then a charm starts the turn, from the glasses.
  assert.equal(state.turns.phase, 'ready'); game.act('glasses', { k: 'start', turn: 1, charm: 'glove' }); assert.equal(state.turns.phase, 'live'); assert.equal(game.view().turn.charm, 'glove'); assert.equal(game.view().lesson, null);
  // The same person again: no lesson, and the turn starts by itself after half a minute with the charm they chose.
  game.finish(); game.act('ann', { k: 'again', turn: 1 }); assert.equal(game.view().lesson, null); game.wear(); game.run(1000); assert.equal(state.turns.phase, 'ready');
  game.hop(game.house.hops(game.house.start, state.machines).find(node => game.house.nodes[node].room === game.house.nodes[game.house.start].room)!); game.run(28000); assert.equal(state.turns.phase, 'ready'); game.run(2000); assert.equal(state.turns.phase, 'live'); assert.equal(game.view().turn.charm, 'glove');
  // A lesson left alone after its last step starts the turn too, and it can be skipped from the wearer's phone.
  const slow = room(['ann']); slow.wear(); slow.run(1000); slow.act('ann', { k: 'skip', turn: 1 }); assert.equal(slow.view().lesson!.step, 3); slow.run(TUNING.lessonGoMs - 500); assert.equal(slow.state.turns.phase, 'ready'); slow.run(700); assert.equal(slow.state.turns.phase, 'live');
  assert(['galoshes', 'wick', 'glove'].includes(slow.view().turn.charm!)); slow.refuses('ann', { k: 'skip', turn: 1 }, /no lesson to skip/);
});
test('the wearer’s phone can start the turn or pass the glasses on; a stuck room can move on; stale turns, strangers and nonsense are refused', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, [first, second] = state.turns.order;
  game.refuses(second, { k: 'pass', turn: 1 }, /Only the person who is up/); game.refuses('zed', { k: 'pass', turn: 1 }, /joined after the evening began/);
  game.act(first, { k: 'pass', turn: 1 }); assert.equal(state.turns.turn, 2); assert.equal(game.view().turn.wearer, second); assert.equal(state.turns.phase, 'handoff');
  game.wear(); game.run(1000); game.refuses(first, { k: 'start', turn: 2 }, /wearer starts/); game.act(second, { k: 'start', turn: 2 }); assert.equal(state.turns.phase, 'live');
  game.refuses(second, { k: 'pass', turn: 2 }, /already started/); game.refuses('glasses', { k: 'hop', turn: 1, node: 1 }, /That turn is over/);
  for (const bad of [{ k: 'hop', turn: 2, node: 1.5 }, { k: 'hop', turn: 2, node: 99 }, { k: 'go', turn: 2, vent: -1 }, { k: 'play', turn: 2, kind: 'banana', node: 1 }, { k: 'play', turn: 2, kind: 'goo' }, { k: 'bonk', turn: 2, hit: 'wall' }, { k: 'fly', turn: 2 }, { k: 'hop', node: 1 }, { k: 'start', turn: 2, charm: 'cape' }, { k: 'gentle', turn: 2 }]) assert.throws(() => rules.parseAction(bad));
  // Nobody picks the glasses up: after a while anyone may move the evening on. Sooner, if the person who is up has gone.
  const stuck = room(['ann', 'bo']), other = stuck.state.turns.order[1]; stuck.run(TUNING.idleMs - 2000); stuck.refuses(other, { k: 'pass', turn: 1 }, /Only the person who is up/); stuck.run(2100); stuck.act(other, { k: 'pass', turn: 1 }); assert.equal(stuck.view().turn.wearer, other);
  const away = room(['ann', 'bo']), last = away.state.turns.order[1]; away.act(away.state.turns.order[0], { k: 'pass', turn: 1 }); rules.onPresenceChange(away.state, last, false, away.now); away.run(TUNING.goneMs - 1000); assert.equal(away.state.turns.phase, 'handoff'); away.run(1200); assert.equal(away.state.turns.phase, 'finale', 'a wearer whose phone has gone is passed over without anybody pressing anything');
  const gone = room(['ann', 'bo']), [left, stays] = gone.state.turns.order; rules.onPresenceChange(gone.state, left, false, gone.now); gone.act(stays, { k: 'pass', turn: 1 }); assert.equal(gone.view().turn.wearer, stays);
  room([]).refuses('glasses', { k: 'pass', turn: 1 }, /nobody to pass/);
});
test('blinks go to wisps in sight, with a short landing; only the glasses move', () => {
  const game = room(['ann', 'bo']), { state } = game, house = game.house; game.start();
  const reach = house.hops(house.start, state.machines), far = house.nodes.findIndex((_, at) => at !== house.start && !reach.includes(at));
  assert(reach.length >= 2); game.run(500); game.refuses('glasses', { k: 'hop', turn: 1, node: far }, /cannot hop there/); game.refuses('glasses', { k: 'hop', turn: 1, node: house.start }, /cannot hop there/);
  game.refuses(state.gremlins[0].id, { k: 'hop', turn: 1, node: reach[0] }, /Only the glasses/); game.refuses(state.turns.order[0], { k: 'hop', turn: 1, node: reach[0] }, /Only the glasses/);
  game.hop(reach[0]); assert.equal(state.wearer.node, reach[0]); assert.equal(state.wearer.from, house.start);
  game.refuses('glasses', { k: 'hop', turn: 1, node: house.start }, /Still landing/); game.run(400); game.hop(house.start);
  assert.equal(game.view().wearer.node, house.start); assert.equal(game.view().wearer.hopAt, game.now);
});
test('a whole evening: three cogs wake the Great Door, out through it, a different house for the next person, the finale and people-only results', () => {
  const game = room(['ann', 'bo']), { state } = game, [first, second] = state.turns.order, house = game.house; game.start();
  assert.equal(house.id, 'crookback'); assert.equal(state.cogs.length, COGS); assert(house.solvable(house.start, state.cogs, state.machines));
  // The door is locked until the house is awake.
  const cogs = [...state.cogs]; game.walk(cogs[0]); assert.equal(state.wearer.cogs, 1); assert(!game.view().cogs.includes(cogs[0])); assert.equal(game.view().events.at(-1)!.kind, 'cog');
  game.walk(cogs[1]); game.walk(cogs[2]); assert.equal(state.awake, true); assert.deepEqual(game.view().events.slice(-2).map(event => event.kind), ['cog', 'awake']); assert.equal(state.wearer.score, 3 * TUNING.cogPoints);
  game.walk(house.exit); assert(state.openAt > 0); assert.equal(state.turns.phase, 'live'); game.refuses('glasses', { k: 'hop', turn: 1, node: house.nextTo(house.exit, state.machines)[0] }, /Great Door is opening/);
  game.run(TUNING.openMs + 100); assert.equal(state.turns.phase, 'recap'); const recap = game.view().recap!; assert.equal(recap.escaped, true); assert.equal(recap.cogs, 3);
  assert.equal(recap.score, 3 * TUNING.cogPoints + TUNING.escapeBase + Math.ceil((FIRST - recap.ms) / TUNING.escapeMsPerPoint)); assert(recap.ms > 3000 && recap.ms < FIRST);
  game.run(9200); assert.equal(state.turns.phase, 'handoff'); assert.equal(game.view().turn.wearer, second);
  assert.equal(game.house.id, 'playhouse', 'the tour moves on'); assert.equal(game.view().turn.house, 1); assert.equal(state.wearer.node, game.house.start); assert.equal(state.cogs.length, 3); assert.equal(game.view().machines.length, game.house.machines.length);
  assert.deepEqual(state.gremlins.filter(gremlin => !gremlin.bot).map(gremlin => gremlin.id), [first]);
  // The second wearer reaches the Great Door with no cogs, then runs out of time.
  game.start(); game.walk(game.house.exit); assert.equal(state.turns.phase, 'live'); assert.equal(state.openAt, 0); assert.deepEqual(game.view().events.at(-1), { id: game.view().events.at(-1)!.id, at: game.view().events.at(-1)!.at, kind: 'locked', score: 3 - state.wearer.cogs });
  game.run(FIRST + 1000); assert.equal(state.turns.phase, 'recap'); assert.equal(game.view().recap!.escaped, false);
  game.run(9200); assert.equal(state.turns.phase, 'finale'); const table = game.view().standings; assert.deepEqual(table.map(row => row.id).sort(), ['ann', 'bo']); assert.equal(table[0].id, first); assert(table[0].escapeMs !== null && table[1].escapeMs === null); assert(table.every(row => row.wore));
  assert.deepEqual(game.view().awards.map(award => award.title), ['Fastest out']); assert.equal(game.view().awards[0].name, first === 'ann' ? 'Ann' : 'Bo');
  assert.equal(rules.outcome(state).complete, false); game.run(60500); assert.equal(state.turns.phase, 'done');
  const outcome = rules.outcome(state); assertSerializable(outcome); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId), [first, second]); assert(!outcome.rows.some(row => row.playerId === 'glasses')); assert(outcome.winners.includes(first));
  assert.match(outcome.rows[0].label!, /Out in \d+ s · \d+ mischief/); assert.match(outcome.rows[1].label!, /\d of 3 cogs · \d+ mischief/);
  // One house only, if the host asks for it.
  const fixed = room(['ann', 'bo'], { house: 'playhouse' }); assert.equal(fixed.house.id, 'playhouse'); fixed.start(); fixed.finish(); assert.equal(fixed.house.id, 'playhouse'); assert.equal(fixed.state.turns.turn, 2);
});
test('play again inside the round keeps the wearer in XR, and a room bigger than the evening gets round everybody', () => {
  const game = room(['ann']), { state } = game; game.start(); game.finish(); assert.equal(state.turns.phase, 'finale');
  game.refuses('glasses', { k: 'hop', turn: 1, node: 1 }, /Wait for the turn/); game.act('ann', { k: 'again', turn: 1 });
  assert.equal(state.turns.phase, 'handoff'); assert.equal(state.turns.turn, 2); assert.equal(game.view().standings[0].total, 0); assert.equal(rules.outcome(state).complete, false);
  const early = room(['ann']); early.refuses('ann', { k: 'again', turn: 1 }, /not over yet/);
  // Ten people, four wearers an evening: nobody wears twice before everybody has worn once, across Play again and across rounds.
  const big = room(crowd(10), { wearers: 4 }, 7, 'big-room'), wore: string[] = [];
  for (let evening = 0; evening < 2; evening++) { assert.equal(big.state.turns.order.length, 4); for (const id of big.state.turns.order.slice()) { wore.push(id); big.act(id, { k: 'pass', turn: big.state.turns.turn }); } assert.equal(big.state.turns.phase, 'finale'); big.act('p1', { k: 'again', turn: 0 }); }
  assert.equal(new Set(wore).size, 8); const next = room(crowd(10), { wearers: 4 }, 8, 'big-room').state.turns.order, left = crowd(10).filter(id => !wore.includes(id));
  assert(left.every(id => next.includes(id)), 'the two who have not worn them are up in the next round');
});
test('a first turn in the glasses is half a minute longer; a second finds the gremlins a quarter quicker', () => {
  const game = room(['ann', 'bo'], {}, 5, 'seasoned'), { state } = game, [first, second] = state.turns.order; game.start();
  assert.deepEqual([game.view().turn.rookie, game.view().turn.totalMs], [true, FIRST]); state.gremlins.forEach(gremlin => { gremlin.energy = 0; }); game.run(3000); assert(Math.abs(state.gremlins[0].energy - 1) < .05);
  // Passing the glasses on is not a turn played: they are still a first-timer next time.
  game.finish(); game.act(second, { k: 'pass', turn: 2 }); game.act(first, { k: 'again', turn: 0 });
  for (let turn = 0; turn < 2; turn++) {
    const wearer = game.view().turn.wearer, seasoned = wearer === first; game.start(); assert.deepEqual([game.view().turn.rookie, game.view().turn.totalMs], [!seasoned, seasoned ? 60000 : FIRST]);
    state.gremlins.forEach(gremlin => { gremlin.energy = 0; }); game.run(3000); assert(Math.abs(state.gremlins[0].energy - (seasoned ? TUNING.veteranRefill : 1)) < .05, `${state.gremlins[0].energy}`); game.finish();
  }
  // The room remembers across rounds, and across houses.
  assert.equal(room(['ann', 'bo'], {}, 6, 'seasoned').view().turn.rookie, false);
});
test('gremlins run the ducts and reach only into the room their vent looks into; the wearer cannot play gremlin', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, house = game.house, wearer = state.turns.order[0], [gremlin, other] = state.gremlins.map(item => item.id); game.start();
  const node = game.ahead(2), here = game.ventOf(node), away = house.vents.findIndex(vent => vent.room !== house.nodes[node].room && vent.room !== house.vents[game.gremlin(gremlin).vent].room), energy = () => game.gremlin(gremlin).energy;
  game.refuses(wearer, { k: 'play', turn: 1, kind: 'goo', node }, /cannot play gremlin/); game.refuses('glasses', { k: 'go', turn: 1, vent: 0 }, /cannot play gremlin/);
  // A run takes time: nothing can be done from inside a duct.
  game.lurk(gremlin, away); game.fill(gremlin); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node }, /only reach into the room/);
  game.act(gremlin, { k: 'go', turn: 1, vent: here }); const run = game.gremlin(gremlin).arriveAt - game.now; assert(run >= 400 && run < 12000, `${run} ms in the ducts`);
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node }, /Get to a vent first/); game.refuses(gremlin, { k: 'go', turn: 1, vent: away }, /Already on the move/);
  game.run(run + 50); const before = energy(); game.act(gremlin, { k: 'play', turn: 1, kind: 'goo', node }); assert(Math.abs(before - energy() - PLAYS.goo.cost) < .01); assert.equal(game.view().traps.length, 1); assert(game.view().gremlins[0].peekUntil > game.now, 'it shows itself when it acts');
  game.lurk(other, here); game.fill(other); game.refuses(other, { k: 'play', turn: 1, kind: 'boo', node }, /already there/);
  game.lurk(gremlin, game.ventOf(house.start)); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node: house.start }, /under their feet/);
  game.lurk(gremlin, game.ventOf(house.exit)); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node: house.exit }, /doorstep/);
  game.lurk(gremlin, game.ventOf(state.cogs[0])); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'decoy', node: state.cogs[0] }, /real cog there/);
  game.gremlin(gremlin).energy = 1; game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node: game.ahead(1) }, /costs 2 energy/);
  const free = house.nodes.map((_, at) => at).filter(at => at !== house.start && at !== house.exit && !state.cogs.includes(at) && at !== node);
  game.place(gremlin, 'decoy', free[0]); game.place(gremlin, 'decoy', free[1]); game.fill(gremlin); game.lurk(gremlin, game.ventOf(free[2])); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node: free[2] }, /already have 3 traps/);
  game.lurk(other, game.ventOf(free[2])); game.fill(other); game.refuses(other, { k: 'play', turn: 1, kind: 'decoy', node: free[2] }, /Two fake cogs/);
  // Energy refills over time and stops at the cap; more gremlins each refill slower.
  state.gremlins.forEach(item => { item.energy = 0; }); game.run(4000); assert(Math.abs(energy() - 4000 / 3000) < .1, `two gremlins refill one point every 3 s (${energy()})`); assert.equal(game.view().gremlins[0].energy, Math.floor(energy() * 10));
  game.run(FIRST); assert.equal(state.turns.phase, 'recap'); assert(state.gremlins.every(item => item.energy <= TUNING.energyMax));
});
test('goo slows the wearer to short hops with a long landing for a while, and scores at once', () => {
  const game = room(['ann', 'bo']), { state } = game, house = game.house, gremlin = state.gremlins[0].id; game.start();
  const puddle = game.ahead(2); game.place(gremlin, 'goo', puddle); game.walk(puddle);
  assert.equal(state.wearer.gooUntil, game.now + TUNING.gooMs); assert.equal(state.gremlins[0].points, TUNING.gooPoints); assert.equal(game.view().traps.length, 0);
  const short = house.hops(puddle, state.machines, 1), long = house.hops(puddle, state.machines).find(node => !short.includes(node));
  game.run(400); game.refuses('glasses', { k: 'hop', turn: 1, node: short[0] }, /Still landing/); game.run(800);
  if (long !== undefined) game.refuses('glasses', { k: 'hop', turn: 1, node: long }, /cannot hop there/);
  game.hop(short[0]); game.run(TUNING.gooMs); assert(state.wearer.gooUntil < game.now);
});
test('a boo trap springs as the wearer comes near it, and the flinch meter pays for a jump but not for a calm head', () => {
  const run = (jumpy: boolean, dark: boolean) => {
    const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
    const box = game.ahead(3); game.place(gremlin, 'boo', box); assert(['crate', 'sheet', 'spider'].includes(game.view().traps[0].boo!));
    if (dark) { game.fill(gremlin); game.pull(gremlin, 'dark'); assert(game.view().darkUntil > game.now); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'dark'), /just out/); }
    for (const node of game.house.route(game.house.start, box, state.machines)!.slice(1)) { game.run(400); if (state.sprung) break; game.hop(node); }
    assert(state.sprung, 'sprung before stepping on it'); assert.notEqual(state.wearer.node, box); assert.equal(game.view().sprung!.by, gremlin); assert.equal(game.view().traps.length, 0);
    game.run(200); if (jumpy) jump(game); else game.run(1700);
    const flinch = game.view().flinch!; assert.equal(flinch.by, gremlin); assert.equal(state.gremlins[0].points, flinch.points); game.run(2000); assert.equal(game.view().sprung, null);
    // The TV gets the head's movement to replay: pitch, turn, tilt and speed, a few dozen samples.
    assert(flinch.trace.length >= 40 && flinch.trace.length <= 124 && flinch.trace.length % 4 === 0 && flinch.trace.every(Number.isInteger)); if (jumpy) assert(Math.max(...flinch.trace.filter((_, at) => at % 4 === 0)) >= 30, 'the head tips back in the replay');
    game.run(6000); assert.equal(game.view().flinch, null, 'the moment passes');
    return flinch;
  };
  const calm = run(false, false), jumped = run(true, false), inTheDark = run(true, true);
  assert.equal(calm.score, 0); assert.equal(calm.points, 0); assert(jumped.score >= 80, `a jump scores high (${jumped.score})`); assert.equal(jumped.points, Math.round(jumped.score / 10)); assert.equal(inTheDark.points, Math.round(inTheDark.score / 10 * TUNING.darkBonus));
});
test('the gentle game has no boo traps and no pouncing, and a clatterbug only ties laces', () => {
  const game = room(['ann', 'bo'], { scares: false }), { state } = game, house = game.house, gremlin = state.gremlins[0].id; game.start();
  const node = game.ahead(2); game.lurk(gremlin, game.ventOf(node)); game.fill(gremlin);
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node }, /switched off/); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'pounce' }, /switched off/);
  game.act(gremlin, { k: 'play', turn: 1, kind: 'goo', node }); assert.equal(game.view().settings.scares, false); assert.equal(game.view().turn.gentle, true);
  // A bug on the wearer's toes: laces tied, points, but nothing springs and no flinch is measured.
  const here = house.nodes[state.wearer.node]; state.bugs.push({ id: 99, by: gremlin, x: here.x + .3, y: here.y, z: here.z, yaw: 0, until: game.now + 5000, flippedAt: 0, caught: false }); game.run(100);
  assert(state.wearer.tiedUntil > game.now); assert.equal(state.sprung, null); assert.equal(state.flinches.length, 0); assert.equal(state.gremlins[0].points, TUNING.tanglePoints);
});
test('a first trap is affordable from the first second in any room: a boo in a scary turn, goo in a gentle one', () => {
  const people = Array.from({ length: 9 }, (_, at) => `p${at}`);
  for (const scares of [true, false]) { const game = room(people, { scares }); game.start(); for (const gremlin of game.state.gremlins) assert(gremlin.energy >= PLAYS[scares ? 'boo' : 'goo'].cost, `${scares ? 'boo' : 'goo'} with ${gremlin.energy}`); }
});
test('one person can ask for gentle rules for their own turn: it holds for that turn, not the next person’s, and is remembered for them', () => {
  const game = room(['ann', 'bo']), { state } = game, [first, second] = state.turns.order;
  assert.equal(game.view().turn.gentle, false); game.refuses(second, { k: 'gentle', turn: 1, on: true }, /Only the person who is up/);
  game.act(first, { k: 'gentle', turn: 1, on: true }); assert.equal(game.view().turn.gentle, true); game.act('glasses', { k: 'gentle', turn: 1, on: false }); assert.equal(game.view().turn.gentle, false); game.act('glasses', { k: 'gentle', turn: 1, on: true });
  game.start(); game.refuses(first, { k: 'gentle', turn: 1, on: false }, /Too late/);
  const node = game.ahead(2); game.lurk(second, game.ventOf(node)); game.fill(second); game.refuses(second, { k: 'play', turn: 1, kind: 'boo', node }, /switched off for this turn/); game.act(second, { k: 'play', turn: 1, kind: 'decoy', node });
  // The next person gets the full game.
  game.finish(); assert.equal(game.view().turn.wearer, second); assert.equal(game.view().turn.gentle, false); game.start(); const spot = game.ahead(2); game.place(first, 'boo', spot); assert.equal(game.view().traps[0].kind, 'boo');
  // And the first is not asked again next evening. A host who switched scares off cannot be overruled.
  game.finish(); assert.equal(state.turns.phase, 'finale'); game.act(first, { k: 'again', turn: 0 }); while (game.view().turn.wearer !== first) game.act(second, { k: 'pass', turn: state.turns.turn }); assert.equal(game.view().turn.gentle, true);
  const soft = room(['ann'], { scares: false }); soft.act('ann', { k: 'gentle', turn: 1, on: false }); assert.equal(soft.view().turn.gentle, true);
});
test('a fake cog costs the wearer time and pays the gremlin, unless they bonk it first', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
  const fake = game.ahead(1); game.place(gremlin, 'decoy', fake); game.run(400);
  const before = game.view().turn.remainingMs; game.hop(fake); assert(Math.abs(before - game.view().turn.remainingMs - TUNING.decoyPenaltyMs) < 100); assert.equal(state.gremlins[0].points, TUNING.decoyPoints); assert.equal(state.wearer.cogs, 0);
  const second = game.ahead(1); game.place(gremlin, 'decoy', second); game.run(1000); const trap = state.traps[0].id;
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: trap }); assert.equal(state.traps.length, 0); assert.equal(state.wearer.score, TUNING.defusePoints); assert.deepEqual([game.view().bonk!.hit, game.view().events.at(-1)!.hit], ['decoy', 'decoy']);
});
test('the glove: a gremlin caught at its grille is dazed and loses energy; a boo trap is set off safely; a miss still flies', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, house = game.house, [gremlin, other] = state.gremlins.map(item => item.id); game.start(); game.run(500);
  const near = game.ventOf(house.start), far = house.vents.findIndex(vent => !house.sees(house.start, vent.node, state.machines));
  game.lurk(gremlin, near); game.lurk(other, far); game.fill(gremlin);
  // Out of sight: the glove flies at nothing.
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: other }); assert.equal(game.view().bonk!.hit, 'nothing'); assert.equal(game.gremlin(other).dazedUntil, 0);
  game.refuses('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: gremlin }, /winding back/); game.run(TUNING.bonkCooldownMs);
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: gremlin }); const dazed = game.gremlin(gremlin);
  assert.equal(dazed.dazedUntil, game.now + TUNING.dazeMs); assert.equal(dazed.energy, TUNING.energyMax - TUNING.bonkEnergy); assert.equal(state.wearer.score, TUNING.bonkPoints); assert.equal(game.view().bonk!.hit, 'gremlin');
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node: house.nextTo(house.start, state.machines)[0] }, /seeing stars/); game.refuses(gremlin, { k: 'go', turn: 1, vent: far }, /seeing stars/);
  // It gets a moment to run before it can be bonked again.
  game.run(TUNING.dazeMs + 200); game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: gremlin }); assert.equal(game.view().bonk!.hit, 'nothing'); game.act(gremlin, { k: 'go', turn: 1, vent: far });
  // A boo trap in sight goes off harmlessly: no scare, no flinch, points to the wearer.
  const node = house.nextTo(house.start, state.machines)[0]; game.place(other, 'boo', node); game.run(TUNING.bonkCooldownMs); const score = state.wearer.score;
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: state.traps[0].id }); assert.equal(state.traps.length, 0); assert.equal(state.sprung, null); assert.equal(state.wearer.score, score + TUNING.defusePoints); assert.equal(game.view().bonk!.hit, 'boo');
  // Goo is not a thing to punch.
  game.place(other, 'goo', node); game.run(TUNING.bonkCooldownMs); game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: state.traps[0].id }); assert.equal(state.traps.length, 1); assert.equal(game.view().bonk!.hit, 'nothing');
});
test('one cog wins when nobody escapes and tied totals share first place', () => {
  for (const phones of [2, 3]) {
    const game = room(crowd(phones), { bots: 'off' }), { state } = game;
    for (let i = 1; i < phones; i++) { game.start(); game.walk(state.cogs[0]); game.finish(); }
    game.act(game.view().turn.wearer!, { k: 'pass', turn: phones }); game.run(60500);
    const view = game.view(), outcome = rules.outcome(state);
    assert(outcome.complete); assert.equal(view.standings[0].total, TUNING.cogPoints);
    assert.deepEqual(outcome.winners.sort(), state.turns.order.slice(0, -1).sort());
    assert.deepEqual(outcome.rows.map(row => row.rank), phones === 2 ? [1, 2] : [1, 1, 3]);
    assert.equal(finaleTitle(view), phones === 2 ? `${view.standings[0].name} wins!` : `Tied at ${TUNING.cogPoints} points`);
  }
});
test('a late flinch updates the recap, the pack and its combo partner once, through to the results', () => {
  for (const phones of [2, 3, 5, 63]) {
    const game = room(crowd(phones), { bots: 'off' }), { state } = game, [pack, partner] = state.gremlins;
    game.start(); game.run(FIRST - 1000);
    if (partner) { const node = game.ahead(1); game.place(partner.id, 'goo', node); game.hop(node); }
    game.run(600); game.lurk(pack.id, game.ventBy(state.wearer.node)); game.fill(pack.id);
    const paw = pack.paw; game.pull(pack.id, 'pounce'); jump(game, 400);
    const before = game.view(); assert.equal(before.turn.phase, 'recap'); assert.equal(before.flinch, null);
    game.run(1000); const after = game.view(), points = after.flinch!.points + (partner ? TUNING.comboPoints : 0);
    assert(after.rev > before.rev); assert(after.flinch!.points > 0);
    assert.equal(after.recap!.best!.by, paw); assert.equal(after.recap!.top!.points, points);
    assert.equal(pack.total, points); assert.equal(pack.points, points);
    if (partner) assert.equal(partner.total, TUNING.gooPoints + TUNING.comboPoints);
    game.finish();
    for (let turn = 2; turn <= state.turns.order.length; turn++) game.act(game.view().turn.wearer!, { k: 'pass', turn });
    game.run(60500); const result = rules.outcome(state);
    assert(result.complete); assert.deepEqual(result.winners.sort(), [...pack.members].sort());
    for (const row of after.standings) {
      const earned = pack.members.includes(row.id) ? points : partner?.members.includes(row.id) ? TUNING.gooPoints + TUNING.comboPoints : 0;
      assert.equal(row.mischief, earned); assert.equal(result.rows.find(other => other.playerId === row.id)!.score, row.total);
    }
  }
});
test('a pounce needs the wearer under the vent, is scored by the flinch meter, and needs a breath between', () => {
  const game = room(['ann', 'bo']), { state } = game, house = game.house, gremlin = state.gremlins[0].id; game.start();
  game.lurk(gremlin, house.vents.findIndex(vent => !house.sees(house.start, vent.node, state.machines))); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'pounce'), /not close enough/);
  const vent = game.ventBy(house.start); game.lurk(gremlin, vent); game.pull(gremlin, 'pounce');
  assert.deepEqual([state.sprung!.kind, state.sprung!.vent, state.sprung!.by], ['pounce', vent, gremlin]); game.run(200); jump(game);
  assert.equal(game.view().flinch!.scare, 'pounce'); assert(state.gremlins[0].points >= 8); game.run(1500); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'pounce'), /Catch your breath/);
});
test('a clatterbug is steered by its owner’s stick, ties the wearer’s laces, and can be flipped with the glove', () => {
  const game = room(['ann', 'bo']), { state } = game, house = game.house, gremlin = state.gremlins[0].id; game.start();
  game.lurk(gremlin, house.vents.findIndex(vent => vent.node === house.start)); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'bug'), /Too close/);
  game.lurk(gremlin, house.vents.findIndex(vent => vent.room === 'gallery')); game.pull(gremlin, 'bug'); assert.equal(state.bugs.length, 1); assert.throws(() => { game.fill(gremlin); game.pull(gremlin, 'bug'); }, /still out/);
  // Stick forward: it walks the way it faces, and stays on the lanes.
  const bug = state.bugs[0], from = { x: bug.x, z: bug.z }; game.held.set(gremlin, { sx: 0, sy: 1 }); game.run(1000); const walked = Math.hypot(bug.x - from.x, bug.z - from.z); assert(walked > 1 && walked <= TUNING.bugSpeed * 1.05, `${walked} m in a second`);
  const yaw = bug.yaw; game.held.set(gremlin, { sx: 1, sy: 0 }); game.run(500); assert(bug.yaw < yaw - 1, 'stick right turns it clockwise'); game.held.delete(gremlin);
  // Flipped on its back it is done for.
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'bug', id: bug.id }); assert(bug.flippedAt > 0); assert.equal(state.wearer.score, TUNING.bonkPoints); game.run(1700); assert.equal(state.bugs.length, 0);
  game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'bug'), /winding the next one/);
  // One that reaches the wearer ties their laces and makes them jump.
  const here = house.nodes[state.wearer.node]; state.bugs.push({ id: 77, by: gremlin, x: here.x + .4, y: here.y, z: here.z, yaw: 0, until: game.now + 5000, flippedAt: 0, caught: false }); game.run(100);
  assert.equal(state.wearer.tiedUntil > game.now, true); assert.equal(state.sprung!.kind, 'bug'); game.refuses('glasses', { k: 'hop', turn: 1, node: house.nextTo(house.start, state.machines)[0] }, /laces are tied/);
  game.run(TUNING.tiedMs); game.hop(house.nextTo(house.start, state.machines)[0]);
});
for (const { id, name } of HOUSES) test(`${name}: levers move the house but never seal the wearer in, never move the wearer, and score the detour`, () => {
  let scored = 0, sealed = 0, moved = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const game = room(['ann', 'bo'], { house: id }, seed), { state } = game, house = game.house, gremlin = state.gremlins[0].id; game.start();
    // Somewhere along the way, so that levers behind and ahead of the wearer both come up.
    const path = house.route(house.start, state.cogs[seed % 3], state.machines)!; for (const node of path.slice(1, 1 + seed % path.length)) { game.run(400); game.hop(node); }
    for (const [at, machine] of house.machines.entries()) {
      const vent = house.vents.findIndex((_, index) => house.machineAt(index) === at), before = [...state.machines], stood = state.wearer.node; game.lurk(gremlin, vent); game.fill(gremlin);
      try { game.pull(gremlin, 'lever'); } catch (error) { sealed++; assert.match((error as Error).message, machine.clear && machine.rooms.includes(house.nodes[stood].room) ? /standing on it/ : /seal them in/); assert.deepEqual(state.machines, before); continue; }
      moved++; assert.notDeepEqual(state.machines, before); assert.equal(state.wearer.node, stood); assert.equal(game.view().moved[at], game.now); assert.equal(game.view().movedFrom[at], before[at]);
      assert(house.solvable(state.wearer.node, state.cogs, state.machines), `seed ${seed}: ${machine.name} left a way to every cog and out`); assert(house.hops(state.wearer.node, state.machines).length > 0, 'somewhere to blink to');
      const event = game.view().events.at(-1)!; assert.deepEqual([event.kind, event.machine], ['lever', at]); assert(event.points! >= 0 && event.points! <= TUNING.leverMaxPoints); scored += event.points!;
      game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'lever'), /still settling/);
    }
    const none = house.vents.findIndex((_, index) => house.machineAt(index) < 0); game.lurk(gremlin, none); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'lever'), /no machine in this room/);
  }
  assert(moved >= 80 && sealed >= 5 && scored > 0, `moved ${moved}, refused ${sealed}, scored ${scored}`);
});
test('a machine that sweeps the floor cannot be worked while the wearer stands on it', () => {
  const game = room(['ann', 'bo'], { house: 'playhouse' }), { state } = game, house = game.house, gremlin = state.gremlins[0].id, revolve = house.machines.findIndex(machine => machine.clear); game.start();
  game.walk(house.nodeIndex('ts')); game.lurk(gremlin, house.vents.findIndex((_, vent) => house.machineAt(vent) === revolve)); game.fill(gremlin);
  assert.throws(() => game.pull(gremlin, 'lever'), /standing on it/); game.walk(house.nodeIndex('c0')); game.pull(gremlin, 'lever'); assert.equal(game.view().moved[revolve], game.now);
});
test('two gremlins landing something within a few seconds of each other is a combo for both', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, [a, b] = state.gremlins.map(item => item.id); game.start();
  game.place(a, 'goo', game.ahead(1)); game.place(b, 'decoy', game.ahead(2)); const path = [game.ahead(1), game.ahead(2)];
  game.run(400); game.hop(path[0]); game.run(1300); game.hop(path[1]);
  const combo = game.view().events.find(event => event.kind === 'combo')!; assert.deepEqual([combo.by, combo.with, combo.points], [b, a, TUNING.comboPoints]);
  assert.equal(game.gremlin(a).points, TUNING.gooPoints + TUNING.comboPoints); assert.equal(game.gremlin(b).points, TUNING.decoyPoints + TUNING.comboPoints);
  // The same gremlin twice is no combo.
  const solo = room(['ann', 'bo', 'cy']); solo.start(); const one = solo.state.gremlins[0].id, way = [solo.ahead(1), solo.ahead(2)]; solo.place(one, 'goo', way[0]); solo.place(one, 'decoy', way[1]);
  solo.run(400); solo.hop(way[0]); solo.run(1300); solo.hop(way[1]); assert(!solo.view().events.some(event => event.kind === 'combo'));
});
test('a snatch takes a cog from the wearer’s pocket back into the house, unless they look at the thief, bonk it or hop away', () => {
  const game = room(['ann', 'bo']), { state } = game, house = game.house, gremlin = state.gremlins[0].id; game.start();
  game.lurk(gremlin, game.ventBy(house.start)); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'snatch'), /no cog to take/);
  game.walk(state.cogs[0]); assert.equal(state.wearer.cogs, 1); const here = state.wearer.node, far = house.vents.findIndex(vent => !house.sees(here, vent.node, state.machines));
  game.lurk(gremlin, far); assert.throws(() => game.pull(gremlin, 'snatch'), /not close enough/);
  // Unseen, it takes two seconds and a bit; the cog goes to a free spot the wearer can still reach, and the thief is paid.
  const vent = game.ventBy(here); game.lurk(gremlin, vent); game.pull(gremlin, 'snatch'); assert.deepEqual([game.view().grab!.by, game.view().grab!.vent, game.view().events.at(-1)!.kind], [gremlin, vent, 'reach']);
  assert(game.view().gremlins[0].peekUntil >= game.view().grab!.until, 'its arm is out for all to see'); game.refuses(gremlin, { k: 'go', turn: 1, vent: far }, /paw is in their pocket/);
  game.run(TUNING.snatchMs - 200); assert.equal(state.wearer.cogs, 1); game.run(300); assert.equal(state.wearer.cogs, 0); assert.equal(state.cogs.length, 3); assert.equal(game.view().grab, null);
  const taken = game.view().events.at(-1)!; assert.deepEqual([taken.kind, taken.by, taken.points], ['snatched', gremlin, TUNING.snatchPoints]); assert(house.cogSpots.includes(taken.node!) && taken.node !== here && state.cogs.includes(taken.node!));
  assert(house.solvable(here, state.cogs, state.machines)); assert.equal(game.gremlin(gremlin).points, TUNING.snatchPoints); assert(Math.abs(state.snatchReadyAt - game.now - TUNING.snatchCooldownMs) < 200);
  // With all three in hand the house is awake; lose one and it goes back to sleep.
  state.wearer.cogs = 3; state.awake = true; game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'snatch'), /watching their pockets/); game.run(TUNING.snatchCooldownMs);
  game.pull(gremlin, 'snatch'); game.run(TUNING.snatchMs + 100); assert.equal(state.wearer.cogs, 2); assert.equal(state.awake, false); game.walk(house.exit); assert.equal(game.view().events.at(-1)!.kind, 'locked');
  game.fill(gremlin); game.run(TUNING.snatchCooldownMs); game.lurk(gremlin, game.ventBy(state.wearer.node)); assert.throws(() => game.pull(gremlin, 'snatch'), /sewn their pockets shut/);
  // Looked at for a quarter of a second, the thief is caught red-handed and sees stars.
  const watch = room(['ann', 'bo']), thief = watch.state.gremlins[0].id; watch.start(); watch.walk(watch.state.cogs[0]); const grille = watch.house.vents[watch.ventBy(watch.state.wearer.node)];
  watch.lurk(thief, watch.ventBy(watch.state.wearer.node)); watch.fill(thief); watch.pull(thief, 'snatch'); watch.run(600); assert(watch.view().grab, 'looking elsewhere, nothing happens yet');
  watch.look(grille.x, grille.y, grille.z); watch.run(TUNING.spotMs + 100); assert.equal(watch.view().grab, null); assert.equal(watch.state.wearer.cogs, 1); assert.equal(watch.gremlin(thief).dazedUntil > watch.now, true);
  assert.deepEqual([watch.view().events.at(-1)!.kind, watch.view().events.at(-1)!.points], ['spotted', TUNING.spotPoints]); assert.equal(watch.state.wearer.score, TUNING.cogPoints + TUNING.spotPoints);
  // A glove in the face makes it let go.
  const swat = room(['ann', 'bo']), paw = swat.state.gremlins[0].id; swat.start(); swat.walk(swat.state.cogs[0]); swat.lurk(paw, swat.ventBy(swat.state.wearer.node)); swat.fill(paw); swat.pull(paw, 'snatch'); swat.run(500);
  swat.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: paw }); assert.equal(swat.view().grab, null); swat.run(TUNING.snatchMs); assert.equal(swat.state.wearer.cogs, 1);
  // Hopping out of reach before the paw closes saves the cog too.
  const dodge = room(['ann', 'bo']), slow = dodge.state.gremlins[0].id; dodge.start(); dodge.walk(dodge.state.cogs[0]); const from = dodge.ventBy(dodge.state.wearer.node); dodge.lurk(slow, from); dodge.fill(slow); dodge.pull(slow, 'snatch');
  const out = dodge.house.route(dodge.state.wearer.node, dodge.house.exit, dodge.state.machines)!.slice(1, 4); for (const node of out) { dodge.run(400); dodge.hop(node); }
  if (dodge.ventBy(dodge.state.wearer.node) !== from) { dodge.run(TUNING.snatchMs); assert.equal(dodge.state.wearer.cogs, 1); assert(!dodge.view().events.some(event => event.kind === 'snatched')); }
});
test('Tatters rings stay independently open and closed for taps and drops at the backstage and dock vents', () => {
  const game = room(['ann', 'bo'], { house: 'playhouse' }), house = game.house;
  game.start();
  const ring = (vent: number, id: string, kind: TrapKind = 'goo') => openSpot(house, game.view(), vent, house.nodes.findIndex(n => n.id === id), kind);
  assert(ring(6, 'k1') && ring(6, 'k2') && ring(12, 'd2') && !ring(12, 'x0'));
  game.state.cogs = [house.nodes.findIndex(n => n.id === 'k2')];
  assert(!ring(6, 'k2', 'decoy') && ring(6, 'k2', 'boo'));
  game.place(game.state.gremlins[0].id, 'goo', house.nodes.findIndex(n => n.id === 'k1'));
  assert(!ring(6, 'k1') && !ring(12, 'k2') && ring(6, 'k2'));
  game.state.wearer.node = house.nodes.findIndex(n => n.id === 'd2');
  assert(!ring(12, 'd2'));
});
test('rattling a grille is free, turns heads, and anyone in a pack may do it', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start(); const before = game.gremlin(gremlin).energy;
  game.pull(gremlin, 'rattle'); const event = game.view().events.at(-1)!; assert.deepEqual([event.kind, event.by, event.node], ['rattle', gremlin, game.house.vents[game.gremlin(gremlin).vent].node]); assert(game.view().gremlins[0].rattleUntil > game.now);
  assert.equal(game.gremlin(gremlin).energy, before); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'rattle' }, /still rattling/); assert.equal(game.view().events.filter(item => item.kind === 'rattle').length, 1, 'not a drum roll');
  game.run(TUNING.rattleMs); game.pull(gremlin, 'rattle'); assert.equal(game.view().events.filter(item => item.kind === 'rattle').length, 2);
});
test('a rattle cools down for the whole pack, including after the grille stops moving', () => {
  const game = room(crowd(63)), [driver, scout, other] = game.state.gremlins[0].members;
  game.start();
  const rattle = { k: 'play', turn: 1, kind: 'rattle' };
  game.act(scout, rattle);
  const { rattleReadyAt, rattleUntil } = game.view().gremlins[0];
  assert.equal(rattleReadyAt, game.now + TUNING.rattleMs);
  game.run(rattleUntil - game.now + 50);
  for (const id of [driver, other]) game.refuses(id, rattle, /still rattling/);
  game.run(rattleReadyAt - game.now); game.act(driver, rattle);
  assert.equal(game.view().events.filter(item => item.kind === 'rattle').length, 2);
});
test('charms change the wearer’s turn: galoshes halve goo and laces, the quick glove winds back twice as fast', () => {
  const wet = room(['ann', 'bo']), gremlin = wet.state.gremlins[0].id; wet.start(false, 'galoshes'); const puddle = wet.ahead(1); wet.place(gremlin, 'goo', puddle); wet.run(500); wet.hop(puddle); assert.equal(wet.state.wearer.gooUntil, wet.now + TUNING.gooMs / 2);
  const here = wet.house.nodes[puddle]; wet.state.bugs.push({ id: 5, by: gremlin, x: here.x + .3, y: here.y, z: here.z, yaw: 0, until: wet.now + 5000, flippedAt: 0, caught: false }); wet.run(40); assert(Math.abs(wet.state.wearer.tiedUntil - wet.now - TUNING.tiedMs / 2) < 50);
  const quick = room(['ann', 'bo']), target = quick.state.gremlins[0].id; quick.start(false, 'glove'); quick.run(500); quick.lurk(target, quick.ventOf(quick.house.start));
  quick.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: target }); assert.equal(quick.gremlin(target).dazedUntil, quick.now + TUNING.dazeMs + 3000); assert.equal(quick.state.wearer.bonkReadyAt, quick.now + TUNING.bonkCooldownMs / 2);
});
test('a big room shares the gremlins: one phone holds the paw, the rest wind the spring, the paw goes round and the points are everyone’s', () => {
  const game = room(crowd(20), { seconds: 120 }), { state } = game, wearer = state.turns.order[0]; game.start();
  assert.deepEqual(state.gremlins.map(gremlin => gremlin.size), [3, 3, 3, 2, 2, 2, 2, 2]); assert.deepEqual(game.view().gremlins.slice(0, 2).map(gremlin => gremlin.name), ['Soot Sprites', 'Rust Buckets']);
  const pack = state.gremlins[0], [a, b, c] = pack.members, far = game.ventOf(game.ahead(2)); assert.equal(pack.paw, a); assert(!pack.members.includes(wearer));
  // Only the paw runs and plays; anyone may rattle; the wearer has no paw at all.
  game.refuses(b, { k: 'go', turn: 1, vent: far }, /has the paw\. Wind the spring/); game.refuses(c, { k: 'play', turn: 1, kind: 'dark' }, /has the paw/); game.act(b, { k: 'play', turn: 1, kind: 'rattle' }); game.refuses(wearer, { k: 'wind', turn: 1 }, /cannot play gremlin/);
  // Winding: left alone a pack refills at three quarters of a lone gremlin's rate; with both packmates at it, at one and a quarter.
  state.gremlins.forEach(gremlin => { gremlin.energy = 0; }); for (let second = 0; second < 9; second++) { game.act(b, { k: 'wind', turn: 1 }); game.act(c, { k: 'wind', turn: 1 }); game.run(1000); }
  assert(Math.abs(state.gremlins[1].energy - 9 / 12 * TUNING.windBase) < .05, `eight gremlins refill a point every twelve seconds, an idle pack slower (${state.gremlins[1].energy})`); assert(Math.abs(pack.energy - 9 / 12 * (TUNING.windBase + TUNING.windBoost)) < .1, `a wound pack refills faster (${pack.energy})`); assert.equal(game.view().gremlins[0].wind, 1);
  game.run(2000); assert.equal(game.view().gremlins[0].wind, 0, 'winding stops when the tapping stops');
  // The pack's mischief is the pack's: a trap laid by the paw pays all three at the end of the turn.
  const puddle = game.ahead(1); game.lurk(pack.id, game.ventOf(puddle)); game.fill(pack.id); game.act(a, { k: 'play', turn: 1, kind: 'goo', node: puddle }); assert.equal(game.view().traps[0].by, 'pack-1'); game.hop(puddle); assert.equal(pack.points, TUNING.gooPoints);
  // The paw goes round: twenty seconds each here, past a phone that has dropped, and at once if its holder drops.
  game.run(9100); assert.equal(pack.paw, b); assert.equal(game.view().gremlins[0].paw, b); game.refuses(a, { k: 'go', turn: 1, vent: far }, /has the paw/); game.act(b, { k: 'go', turn: 1, vent: far });
  rules.onPresenceChange(state, c, false, game.now); game.run(20100); assert.equal(pack.paw, a, 'the paw skips a phone that has gone');
  rules.onPresenceChange(state, a, false, game.now); game.run(100); assert.equal(pack.paw, b); rules.onPresenceChange(state, a, true, game.now); rules.onPresenceChange(state, c, true, game.now);
  // A clatterbug keeps its driver until it is spent.
  game.run(3000); game.fill(pack.id); game.act(b, { k: 'play', turn: 1, kind: 'bug' }); pack.pawUntil = game.now; game.run(500); assert.equal(pack.paw, b); state.bugs.length = 0; game.run(100); assert.notEqual(pack.paw, b);
  game.finish(); const table = game.view().standings; for (const member of [a, b, c]) assert.equal(table.find(row => row.id === member)!.mischief, TUNING.gooPoints); assert.equal(table.find(row => row.id === wearer)!.wore, true); assert.equal(table.filter(row => row.wore).length, 1);
});
test('after short escapes the least experienced drivers get the paw, including on a fresh host replay', () => {
  const people = crowd(63), seen = new Set<string>(), id = `drivers-${++rooms}`;
  for (let turn = 0; turn < 9; turn++) {
    // Even when every player keeps their seat and the host draws exactly the same shuffle.
    const game = room(people, { wearers: 4 }, 7184, id), { state } = game;
    const untried = people.filter(person => person !== state.turns.order[0] && !seen.has(person));
    const drivers = state.gremlins.map(gremlin => gremlin.paw);
    assert.equal(drivers.filter(driver => !seen.has(driver)).length, Math.min(8, untried.length));
    game.start();
    for (const driver of drivers) seen.add(driver);
    state.wearer.cogs = 3; state.openAt = game.now; game.run(TUNING.openMs + 100);
    assert.equal(state.turns.phase, 'recap');
  }
  assert.equal(seen.size, people.length);
});

test('the next paw skips a disconnected scout and follows the actual handoff', () => {
  const game = room(crowd(63)), pack = game.state.gremlins[0], [a, b, c] = pack.members;
  game.start(); assert.equal(game.view().gremlins[0].nextPaw, undefined);
  game.run(7500); assert.equal(game.view().gremlins[0].nextPaw, b);
  rules.onPresenceChange(game.state, b, false, game.now); assert.equal(game.view().gremlins[0].nextPaw, c);
  rules.onPresenceChange(game.state, a, false, game.now); game.run(100);
  assert.equal(pack.paw, c); game.run(7500);
  assert.equal(game.view().gremlins[0].nextPaw, pack.members[3]);
});

test('the biggest room: 63 phones in eight packs, every snapshot inside one message, eight wearers an evening and everyone in the results', () => {
  const names = crowd(63), game = room(names, { seconds: 60 }), { state } = game; assert.equal(state.turns.order.length, 8); game.start();
  assert.deepEqual(state.gremlins.map(gremlin => gremlin.size), [8, 8, 8, 8, 8, 8, 7, 7]); assert.equal(new Set(state.gremlins.flatMap(gremlin => gremlin.members)).size, 62);
  // Every pack lays what it can; the house does not fill up, and the wearer can always move.
  for (let round = 0; round < 6; round++) {
    for (const gremlin of state.gremlins) { const node = game.house.nodes.findIndex((_, at) => at !== game.house.exit && at !== state.wearer.node && !state.traps.some(trap => trap.node === at) && !state.cogs.includes(at) && (at + round) % 2 === 0); try { game.place(gremlin.id, round % 2 ? 'decoy' : 'goo', node); } catch { /* a cap said no */ } }
    game.run(1000);
  }
  const view = game.view(), wire = JSON.stringify(view), { people: _people, standings: _standings, awards: _awards, tuning: _tuning, ...live } = view;
  assert(view.traps.length <= game.house.nodes.length - 2 && view.traps.filter(trap => trap.kind === 'decoy').length <= TUNING.maxDecoys); assert(state.gremlins.every(gremlin => view.traps.filter(trap => trap.by === gremlin.id).length <= TUNING.maxOwn));
  assert(wire.length < MAX_MESSAGE_BYTES / 2, `a full snapshot is ${wire.length} bytes`); assert(JSON.stringify(live).length < 6000, `what travels twenty times a second is ${JSON.stringify(live).length} bytes`); assert.equal(view.people.length, 63); assert.equal(view.standings.length, 63);
  assert(game.house.hops(state.wearer.node, state.machines, 1).length > 0);
  // The cached fields change only when they must.
  const rev = view.rev; game.run(3000); assert.equal(game.view().rev, rev); game.finish(); assert(game.view().rev > rev);
  for (let turn = 2; turn <= 8; turn++) game.act(game.view().turn.wearer!, { k: 'pass', turn });
  assert.equal(state.turns.phase, 'finale'); assert.equal(game.view().standings.length, 63); const first = new Set(state.turns.order); game.act('p9', { k: 'again', turn: 0 });
  assert.equal(state.turns.order.length, 8); assert(state.turns.order.every(id => !first.has(id)), 'eight other people wear them next evening');
  for (let turn = 0; turn < 8; turn++) game.act(game.view().turn.wearer!, { k: 'pass', turn: state.turns.turn }); game.run(60500);
  const outcome = rules.outcome(state); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), [...names].sort()); assert(outcome.rows.every(row => row.rank === 1)); assert.deepEqual(outcome.winners, []); assert.equal(finaleTitle(game.view()), 'No points scored');
});
test('the owner’s numbers: a change reaches the rules at once, the room remembers it, and the host’s settings win when they change', () => {
  const game = room(['ann', 'bo'], {}, 1, 'tuned'), { state } = game; assert.deepEqual(game.view().tuning, DEFAULT_TUNING); const rev = game.view().rev;
  game.act('bo', { k: 'tune', values: { reach: 4, gaze: 500, bogus: 3 } }); assert.equal(game.view().tuning.reach, 4); assert.equal(game.view().tuning.gaze, 50); assert(!('bogus' in game.view().tuning)); assert(game.view().rev > rev);
  // The longest hop is a rule: with four metres, a two-step blink across the room is gone.
  game.start(); game.run(500); const house = game.house, long = house.hops(house.start, state.machines).find(node => !house.hops(house.start, state.machines, 2, 4).includes(node));
  if (long !== undefined) game.refuses('glasses', { k: 'hop', turn: 1, node: long }, /cannot hop there/);
  game.act('glasses', { k: 'tune', values: { pinch: 600 } }); game.hop(house.hops(house.start, state.machines, 2, 4)[0]); assert.equal(state.wearer.hopReadyAt, game.now + 600);
  assert.deepEqual(room(['ann', 'bo'], {}, 2, 'tuned').view().tuning, { ...DEFAULT_TUNING, reach: 4, gaze: 50, pinch: 600 });
  assert.equal(room(['ann', 'bo'], { tuning: { reach: 9 } }, 3, 'tuned').view().tuning.reach, 9, 'the host changed it');
  const later = room(['ann', 'bo'], { tuning: { reach: 9 } }, 4, 'tuned'); later.act('glasses', { k: 'tune', values: { reach: 6 } });
  assert.deepEqual(room(['ann', 'bo'], { tuning: { reach: 9 } }, 5, 'tuned').view().tuning, { ...DEFAULT_TUNING, reach: 6, gaze: 50, pinch: 600 }, 'the glasses changed it since, and the host has not');
});
test('only the wearer can start calibration and gentle turns block it on every device', () => {
  const start = { k: 'calibrate', turn: 1, on: true };
  for (const scares of [true, false]) {
    const game = room(['ann', 'bo'], { scares }), [wearer, friend] = game.state.turns.order;
    game.wear(); game.run(1000);
    game.refuses(friend, start, /Only the wearer/);
    if (scares) {
      game.act(wearer, start); game.run(12500); assert.equal(game.view().cal?.step, 'wait');
      game.act('glasses', { k: 'gentle', turn: 1, on: true });
    }
    assert.equal(game.view().cal, null);
    for (const id of ['glasses', wearer]) game.refuses(id, start, /off for gentle/);
    game.run(20000); assert(!game.view().events.some(event => event.kind === 'boo'));
  }
});
test('stopping calibration or removing the glasses cancels the next cue and leaves time to choose', () => {
  for (const stop of [true, false]) {
    const game = room([]), start = { k: 'calibrate', turn: 1, on: true };
    game.wear(); game.run(1000); game.act('glasses', { k: 'skip', turn: 1 }); game.act('glasses', start);
    game.run(12500); assert.equal(game.view().cal?.step, 'wait');
    if (stop) game.act('glasses', { ...start, on: false }); else { game.off(); game.run(100); game.wear(); }
    game.run(5000);
    assert.equal(game.view().cal, null); assert.equal(game.view().turn.phase, 'ready');
    assert(!game.view().events.some(event => event.kind === 'boo'));
  }
});
test('calibrating the flinch meter on a real person: look about, flinch three times on cue, and the meter is set from it', () => {
  const game = room(['ann']), { state } = game; game.refuses('ann', { k: 'calibrate', turn: 1, on: true }, /glasses on first/);
  game.wear(); game.run(1000); game.act('ann', { k: 'calibrate', turn: 1, on: true }); assert.equal(game.view().cal!.step, 'look'); assert.equal(game.view().turn.autoStartAt, null);
  // A lively person: their head never stops, turning at up to 90°/s and bobbing 30°/s, which the default floors would score.
  // On each cue they jerk back for a fifth of a second, a little late, and settle.
  let t = 0, cue = -Infinity, boos = 0, seen = -1;
  for (let guard = 0; guard < 1500 && game.view().cal?.step !== 'done'; guard++, t += 1000 / 30) {
    const cal = game.view().cal!, since = t - cue - 170, kick = since < 0 ? 0 : since < 200 ? since / 200 : Math.max(0, 1 - (since - 200) / 700);
    if (cal.step === 'boo' && cal.n !== seen) { seen = cal.n; boos++; cue = t; assert.equal(game.view().events.at(-1)!.kind, 'boo'); }
    game.wear({ head: { p: [0, 1.6, kick * .09], q: quatFromYawPitch(Math.sin(t / 600) * .9, Math.sin(t / 250) * .13 + kick * .7) }, jolt: since >= 0 && since < 200 ? { turn: 220, move: .9 } : { turn: 95, move: .32 } }); game.run(33);
    if (t < 11500) assert.equal(cal.step, 'look');
  }
  const result = game.view().cal!.result!, tuning = game.view().tuning; assert.equal(boos, 3); assert.equal(result.jumps.length, 3); assert(t > 20000 && t < 36000, `calibration took ${Math.round(t / 1000)} s`);
  assert(result.jumps.every(score => score >= 60 && score <= 90), `their jumps now score ${result.jumps}`); assert(result.look <= 12, `looking about now scores ${result.look}`);
  assert(tuning.tilt > DEFAULT_TUNING.tilt && tuning.recoil > DEFAULT_TUNING.recoil, `floors rose to ${tuning.tilt}°/s and ${tuning.recoil} cm/s`); assert.notEqual(tuning.gain, DEFAULT_TUNING.gain);
  assert.equal(state.turns.phase, 'ready', 'the turn waits for it'); game.run(9100); assert.equal(game.view().cal, null);
  game.act('ann', { k: 'start', turn: 1 }); game.refuses('ann', { k: 'calibrate', turn: 1, on: true }, /between turns/);
});
test('tuning holds the turn: it starts itself half a minute after the panel was last touched, and after a calibration', () => {
  const game = room(['ann']), { state } = game; game.wear(); game.run(1000); game.act('ann', { k: 'skip', turn: 1 }); game.act('ann', { k: 'start', turn: 1 }); game.finish(); game.act('ann', { k: 'again', turn: 1 }); game.wear(); game.run(25000); assert.equal(state.turns.phase, 'ready');
  // Opening the panel in the glasses sends an empty change; so does each button in it.
  game.act('glasses', { k: 'tune', values: {} }); game.run(25000); assert.equal(state.turns.phase, 'ready', 'still tuning'); game.act('glasses', { k: 'tune', values: { wisp: 150 } }); game.run(29000); assert.equal(state.turns.phase, 'ready'); assert.equal(game.view().tuning.wisp, 150);
  game.run(1500); assert.equal(state.turns.phase, 'live', 'left alone, the turn starts');
  // A calibration takes longer than the half minute: the turn waits for it and then gives the same half minute.
  game.finish(); game.act('ann', { k: 'again', turn: game.view().turn.id }); game.wear(); game.run(1000); const turn = game.view().turn.id; game.act('ann', { k: 'calibrate', turn, on: true });
  for (let i = 0; i < 80 && game.view().cal; i++) game.run(1000); assert.equal(game.view().cal, null); assert.equal(state.turns.phase, 'ready'); game.run(28000); assert.equal(state.turns.phase, 'ready'); game.run(2500); assert.equal(state.turns.phase, 'live');
});
test('see-through glasses hush the TV: it must not show what the wearer can see it showing', () => {
  const auto = room(['ann']); auto.wear(); auto.run(200); assert.equal(auto.view().hush, false); auto.wear({ mode: 'ar' }); auto.run(100); assert.equal(auto.view().hush, true); auto.off(); auto.run(100); assert.equal(auto.view().hush, true);
  const on = room(['ann'], { tvMap: 'on' }); on.wear({ mode: 'ar' }); on.run(100); assert.equal(on.view().hush, false); assert.equal(room(['ann'], { tvMap: 'off' }).view().hush, true);
});
test('the evening’s honours name the biggest jump, the chief gremlin and the most bonked', () => {
  const game = room(['ann', 'bo']), { state } = game, [first, second] = state.turns.order, house = game.house; game.start(); game.run(500);
  game.lurk(second, game.ventBy(house.start)); game.fill(second); game.pull(second, 'pounce'); game.run(200); jump(game); assert(game.view().flinch!.score >= 80);
  for (let i = 0; i < 2; i++) { game.run(TUNING.dazeMs + TUNING.safeMs + 500); game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: second }); }
  game.finish(); const recap = state.recap; game.act(second, { k: 'pass', turn: 2 }); assert.equal(state.turns.phase, 'finale');
  const awards = game.view().awards, named = (id: string) => id === 'ann' ? 'Ann' : 'Bo'; assert.deepEqual(awards.map(award => [award.title, award.name]), [['Biggest jump', named(first)], ['Chief gremlin', named(second)], ['Most bonked', named(second)]]);
  assert.match(awards[0].detail, /\d+ on the flinch meter, at (Ann|Bo)'s pounce/); assert.match(awards[2].detail, /took the glove 2 times/); assert.equal(recap, null);
});
for (const { id, name } of HOUSES) test(`${name}, alone with computer gremlins: they play legally for a whole turn, the house stays fair, and the solo result is not a seat row`, () => {
  const kinds = new Set<string>();
  for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
    const game = room([], { seconds: 120, house: id }, seed), { state } = game, house = game.house; game.start(true);
    for (let step = 0; step < 260 && state.turns.phase === 'live'; step++) {
      game.run(500); if (state.turns.phase !== 'live') break; const view = game.view(); for (const event of view.events) kinds.add(event.kind === 'placed' ? `placed ${event.play}` : event.kind);
      assert(new Set(view.traps.map(trap => trap.node)).size === view.traps.length); assert(view.traps.filter(trap => trap.kind === 'decoy').length <= TUNING.maxDecoys);
      for (const trap of view.traps) { assert(trap.by.startsWith('bot-')); assert.notEqual(trap.node, house.exit); assert(!(trap.kind === 'decoy' && view.cogs.includes(trap.node))); }
      for (const gremlin of view.gremlins) { assert(gremlin.energy >= 0 && gremlin.energy <= TUNING.energyMax * 10); assert(view.traps.filter(trap => trap.by === gremlin.id).length <= TUNING.maxOwn); }
      assert(house.solvable(view.wearer.node, view.cogs, view.machines), 'the computer never seals the wearer in'); assert.equal(view.cogs.length + view.wearer.cogs, COGS, 'no cog is ever lost or made');
      // A slow, steady wearer: one spot at a time toward the nearest cog, then the door.
      if (view.openAt || game.now < view.wearer.hopReadyAt || game.now < view.wearer.tiedUntil || step % 3) continue;
      const goal = view.cogs.length && view.wearer.cogs < COGS ? [...view.cogs].sort((p, q) => house.route(view.wearer.node, p, view.machines)!.length - house.route(view.wearer.node, q, view.machines)!.length)[0] : house.exit, next = house.route(view.wearer.node, goal, view.machines)![1];
      if (next !== undefined) game.hop(next);
    }
    assert.notEqual(state.turns.phase, 'live');
    game.run(10000); assert.equal(state.turns.phase, 'finale'); const table = game.view().standings; assert.equal(table.length, 1); assert.equal(table[0].name, 'You'); assert.deepEqual(rules.outcome(state).rows, []);
    assert(game.view().gremlins.every(gremlin => gremlin.bot && gremlin.total >= 0));
  }
  // Between them the computers used the toolbox.
  for (const kind of ['placed boo', 'placed goo', 'lever', 'sprung']) assert(kinds.has(kind), `no "${kind}" in ${[...kinds].join(', ')}`);
});
test('eight people each take a turn in rotation, the houses alternate, and all eight are in the results', () => {
  const names = 'abcdefgh'.split(''), game = room(names), { state } = game, wore = new Set<string>(), visited: string[] = [];
  for (let turn = 1; turn <= 8; turn++) {
    assert.equal(state.turns.turn, turn); const wearer = game.view().turn.wearer!; wore.add(wearer); visited.push(game.house.id); game.start();
    assert.equal(game.view().gremlins.length, 7); assert(!game.view().gremlins.some(gremlin => gremlin.id === wearer || gremlin.bot));
    // Every gremlin gets something in; the refill is slow enough that seven of them do not bury the wearer.
    game.run(10500); assert(Math.abs(state.gremlins[0].energy - (TUNING.startShare / 7 + 1)) < .1, `seven gremlins start with 16 between them and refill a point every ten and a half seconds (${state.gremlins[0].energy})`);
    const spots = game.house.nodes.map((_, at) => at).filter(at => at !== game.house.start && at !== game.house.exit && !state.cogs.includes(at)); for (const [at, gremlin] of state.gremlins.slice(0, 3).entries()) game.place(gremlin.id, 'goo', spots[at * 3 + turn % 2]);
    assert.equal(game.view().traps.length, 3); game.run(FIRST - 9500); assert.equal(state.turns.phase, 'recap'); game.run(9200);
  }
  assert.equal(wore.size, 8); assert.deepEqual(visited, [0, 1, 2, 3, 4, 5, 6, 7].map(at => HOUSES[at % HOUSES.length].id)); assert.equal(state.turns.phase, 'finale'); assert.equal(game.view().standings.length, 8); game.run(60500);
  const outcome = rules.outcome(state); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), names); assert(outcome.rows.every(row => row.rank === 1 && row.score === 0)); assert.deepEqual(outcome.winners, []);
});

test('scouts agree on a shortcut without moving the driver, altering another pack, or leaving a stale vote', () => {
  const game = room(crowd(63), { house: 'moonwick' });
  game.start();
  const pack = game.state.gremlins[0], [driver, b, c, d] = pack.members, start = pack.vent;
  const vents = game.house.vents.map((_, v) => v).filter(v => v !== start).sort((a, b) => game.house.crawl(start, b).total - game.house.crawl(start, a).total);
  const [a, other] = vents, signal = (vent: number) => ({ k: 'signal', turn: 1, vent });
  game.refuses(driver, signal(a), /driver/);
  game.refuses(b, signal(start), /different vent/);
  game.refuses(game.state.turns.order[0], signal(a), /wearer/);
  game.act(b, signal(a)); game.refuses(b, signal(other), /still ringing/);
  game.act(c, signal(other));
  assert.deepEqual(game.view().gremlins[0].signal, { vent: other, votes: 1 });
  game.act(d, signal(a));
  const view = game.view();
  assert.deepEqual(view.gremlins[0].signal, { vent: a, votes: 2 });
  assert.equal(view.gremlins[0].vent, start); assert(!('scouts' in view.gremlins[0])); assert(!view.gremlins[1].signal);
  rules.onPresenceChange(game.state, d, false, game.now);
  assert.deepEqual(game.view().gremlins[0].signal, { vent: other, votes: 1 });
  game.run(TUNING.signalMs + 50); assert(!game.view().gremlins[0].signal);
  game.act(b, signal(a)); game.act(driver, { k: 'go', turn: 1, vent: a });
  assert(!game.view().gremlins[0].signal);
  const regular = game.house.crawl(start, a).total / TUNING.scurry * 1000;
  assert(Math.abs(pack.arriveAt - game.now - regular * .75) < .001);
});

test('Moonwick’s dial locks opposite gates, opens both and always leaves a way through a fair deal', () => {
  const game = room(['ann', 'bo'], { house: 'moonwick' });
  const garden = game.house;
  assert.equal(garden.rooms.length, 9);
  assert.deepEqual([0, 1, 2].map(pos => [garden.doorOpen(0, [pos]), garden.doorOpen(1, [pos])]), [[false, true], [true, true], [true, false]]);
  game.start();
  while (game.state.cogs.length) game.walk(game.state.cogs[0]);
  game.walk(garden.exit); game.run(TUNING.openMs + 100);
  assert.equal(game.view().recap?.escaped, true);
});
