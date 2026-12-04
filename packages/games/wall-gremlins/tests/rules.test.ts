import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, quatFromYawPitch, restPose, type XrPose } from '../../../party-xr/src/index';
import { EXIT, MACHINE_IDS, NODES, START, VENTS, hops, machineAt, nextTo, route, solvable } from '../src/house';
import { PLAYS, TUNING, type Action, type Held, type PlayKind, type Settings, type TrapKind } from '../src/model';
import { rules } from '../src/server';

const HEADSET = { id: 'glasses', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } };
const person = (id: string) => ({ id, name: id[0].toUpperCase() + id.slice(1), color: '#ff5748' });
const worn = (patch: Partial<XrPose> = {}) => packPose({ ...restPose('standin'), worn: true, ...patch });
/** A room on a fake clock: the headset's held input is whatever `pose` is, ticked 30 times a second. */
function room(people: string[], settings: Partial<Settings> = {}, seed = 4242) {
  const players = [HEADSET, ...people.map(person)], chosen = rules.validateSettings({ seconds: 60, ...settings });
  rules.validateStart!(players, chosen);
  let now = 100000, pose: number[] | null = null, selects = 0; const held = new Map<string, Held>();
  const state = rules.create({ roomId: 'r', roundId: 'round', players, seed, nowMs: now }, chosen);
  const api = {
    state, held, get now() { return now; },
    run(ms: number) { for (const end = now + ms; now < end;) { now += 1000 / 30; rules.tick(state, new Map<string, Held>([...held, ['glasses', pose]]), 1 / 30, now); } },
    wear(patch: Partial<XrPose> = {}) { pose = worn({ selects, ...patch }); }, off() { pose = null; },
    pinch() { selects++; api.wear(); },
    act(playerId: string, action: Action) { rules.applyAction(state, playerId, rules.parseAction(action), now); },
    refuses(playerId: string, action: Action, reason: RegExp) { assert.throws(() => api.act(playerId, action), reason); },
    view() { const view = rules.publicView(state, { nowMs: now, phase: 'playing' }); assertSerializable(view); return view; },
    /** Put the glasses on and start the current turn, with the computer gremlins asleep unless a test wakes them. */
    start(bots = false) { api.wear(); api.run(1000); assert.equal(state.turns.phase, 'ready'); api.pinch(); api.run(100); assert.equal(state.turns.phase, 'live'); if (!bots) state.gremlins.forEach(gremlin => { gremlin.nextBotAt = Infinity; }); },
    hop(node: number) { api.act('glasses', { k: 'hop', turn: state.turns.turn, node }); },
    /** Walk the shortest way one spot at a time. */
    walk(to: number) { for (const node of route(state.wearer.node, to, state.machines)!.slice(1)) { if (state.turns.phase !== 'live') return; api.run(400); api.hop(node); } },
    gremlin(id: string) { return state.gremlins.find(gremlin => gremlin.id === id)!; },
    fill(id: string) { api.gremlin(id).energy = TUNING.energyMax; },
    /** Put a gremlin behind a vent of `room` without the run through the ducts. */
    lurk(id: string, vent: number) { Object.assign(api.gremlin(id), { vent, from: vent, leftAt: 0, arriveAt: 0 }); },
    /** Drop a trap on `node` from a vent in its room, with a full meter. */
    place(id: string, kind: TrapKind, node: number) { api.lurk(id, VENTS.findIndex(vent => vent.room === NODES[node].room)); api.fill(id); api.act(id, { k: 'play', turn: state.turns.turn, kind, node }); },
    pull(id: string, kind: Exclude<PlayKind, TrapKind>) { api.act(id, { k: 'play', turn: state.turns.turn, kind }); },
    /** The spot `steps` along the wearer's way to the first cog. */
    ahead(steps: number) { return route(state.wearer.node, state.cogs[0], state.machines)![steps]; },
  };
  return api;
}
/** A head that jerks back and bodily away for a fifth of a second, then settles: what a real jump looks like to the glasses. */
function jump(game: ReturnType<typeof room>) {
  for (let i = 1; i <= 6; i++) { game.wear({ head: { p: [0, 1.6, i * .015], q: quatFromYawPitch(0, i * .12) }, jolt: { turn: 220, move: .9 } }); game.run(34); }
  game.wear(); game.run(1500);
}

test('settings: defaults, every option, and rejection of anything else', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 150, scares: true, comfort: 'blink', tvMap: true, bots: 'auto' });
  assert.deepEqual(rules.validateSettings({ seconds: 60, scares: false, comfort: 'glide', tvMap: false, bots: 'off' }), { seconds: 60, scares: false, comfort: 'glide', tvMap: false, bots: 'off' });
  for (const bad of [null, [], { seconds: 45 }, { scares: 'yes' }, { comfort: 'smooth' }, { extra: 1 }, { bots: 'many' }]) assert.throws(() => rules.validateSettings(bad));
});
test('seats: one device is the glasses, up to eight people are the phones, computer gremlins fill in', () => {
  assert.throws(() => rules.validateStart!([person('ann')], rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!([HEADSET, { ...HEADSET, id: 'second' }], rules.validateSettings({})), /Two devices/);
  assert.throws(() => rules.validateStart!([HEADSET, person('ann')], rules.validateSettings({ bots: 'off' })), /at least two people/);
  assert.throws(() => rules.validateStart!([HEADSET, ...'abcdefghi'.split('').map(person)], rules.validateSettings({})), /seats 8 people/);
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset' }, true), { xr: 'headset', standIn: false }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, false));
  const solo = room([]); assert.equal(solo.state.solo, true); assert.deepEqual(solo.state.turns.order, ['glasses']); assert.deepEqual(solo.state.gremlins.map(gremlin => gremlin.id), ['bot-1', 'bot-2']);
  const one = room(['ann']); assert.deepEqual(one.state.turns.order, ['ann']); assert.deepEqual(one.state.gremlins.map(gremlin => gremlin.bot), [true, true]);
  const two = room(['ann', 'bo']), wearer = two.state.turns.order[0]; assert.deepEqual(two.state.gremlins.map(gremlin => [gremlin.id === wearer, gremlin.bot]), [[false, false], [false, true]]);
  const full = room('abcdefgh'.split('')); assert.equal(full.state.gremlins.length, 7); assert(full.state.gremlins.every(gremlin => !gremlin.bot && gremlin.id !== full.state.turns.order[0])); assert.deepEqual([...full.state.turns.order].sort(), 'abcdefgh'.split(''));
  // Everyone starts behind a different vent, none of them in the room the wearer starts in.
  assert.equal(new Set(full.state.gremlins.map(gremlin => gremlin.vent)).size, 7); assert(full.state.gremlins.every(gremlin => VENTS[gremlin.vent].room !== NODES[START].room));
  assert.equal(room(['ann', 'bo', 'cy'], { bots: 'off' }).state.gremlins.length, 2);
  assert.equal(rules.parseInput(null), null); assert.throws(() => rules.parseInput([1, 2, 3])); assert.equal(rules.neutralInput(), null);
  assert.deepEqual(rules.parseInput({ sx: 3, sy: -.5 }), { sx: 1, sy: -.5 }); assert.throws(() => rules.parseInput({ sx: 'left', sy: 0 }));
});
test('a turn waits for the glasses, starts on a pinch, pauses when they come off and resumes', () => {
  const game = room(['ann', 'bo']), { state } = game, first = state.turns.order[0], near = hops(START, state.machines)[0];
  game.run(3000); assert.equal(state.turns.phase, 'handoff'); assert.equal(game.view().turn.wearerName, first === 'ann' ? 'Ann' : 'Bo');
  game.refuses('glasses', { k: 'hop', turn: 1, node: near }, /Wait for the turn/); game.refuses(first, { k: 'start', turn: 1 }, /glasses on first/);
  game.start(); game.run(5000); const before = game.view().turn.remainingMs; assert(before < 55100 && before > 54000);
  game.off(); game.run(4000); assert.equal(state.turns.phase, 'paused'); const frozen = game.view().turn.remainingMs; game.run(6000); assert.equal(game.view().turn.remainingMs, frozen);
  game.refuses('glasses', { k: 'hop', turn: 1, node: near }, /Paused/);
  game.wear(); game.run(1200); assert.equal(state.turns.phase, 'live'); assert(Math.abs(game.view().turn.remainingMs - frozen) < 500);
});
test('the wearer’s phone can start the turn or pass the glasses on; a stale turn id and nonsense are refused', () => {
  const game = room(['ann', 'bo']), { state } = game, [first, second] = state.turns.order;
  game.refuses(second, { k: 'pass', turn: 1 }, /Only the person who is up/);
  game.act(first, { k: 'pass', turn: 1 }); assert.equal(state.turns.turn, 2); assert.equal(game.view().turn.wearer, second); assert.equal(state.turns.phase, 'handoff');
  game.wear(); game.run(1000); game.refuses(first, { k: 'start', turn: 2 }, /wearer starts/); game.act(second, { k: 'start', turn: 2 }); assert.equal(state.turns.phase, 'live');
  game.refuses(second, { k: 'pass', turn: 2 }, /already started/); game.refuses('glasses', { k: 'hop', turn: 1, node: 1 }, /That turn is over/);
  for (const bad of [{ k: 'hop', turn: 2, node: 1.5 }, { k: 'hop', turn: 2, node: NODES.length }, { k: 'go', turn: 2, vent: -1 }, { k: 'play', turn: 2, kind: 'banana', node: 1 }, { k: 'play', turn: 2, kind: 'goo' }, { k: 'bonk', turn: 2, hit: 'wall' }, { k: 'fly', turn: 2 }, { k: 'hop', node: 1 }]) assert.throws(() => rules.parseAction(bad));
});
test('blinks go to wisps in sight, with a short landing; only the glasses move', () => {
  const game = room(['ann', 'bo']), { state } = game; game.start();
  const reach = hops(START, state.machines), far = NODES.findIndex((_, index) => index !== START && !reach.includes(index));
  assert(reach.length >= 2); game.refuses('glasses', { k: 'hop', turn: 1, node: far }, /cannot hop there/); game.refuses('glasses', { k: 'hop', turn: 1, node: START }, /cannot hop there/);
  game.refuses(state.gremlins[0].id, { k: 'hop', turn: 1, node: reach[0] }, /Only the glasses/); game.refuses(state.turns.order[0], { k: 'hop', turn: 1, node: reach[0] }, /Only the glasses/);
  game.hop(reach[0]); assert.equal(state.wearer.node, reach[0]); assert.equal(state.wearer.from, START);
  game.refuses('glasses', { k: 'hop', turn: 1, node: START }, /Still landing/); game.run(400); game.hop(START);
  assert.equal(game.view().wearer.node, START); assert.equal(game.view().wearer.hopAt, game.now);
});
test('a whole evening: three cogs wake the Great Door, out through it, the next person, the finale and people-only results', () => {
  const game = room(['ann', 'bo']), { state } = game, [first, second] = state.turns.order; game.start();
  assert.equal(state.cogs.length, TUNING.cogs); assert(solvable(START, state.cogs, state.machines));
  // The door is locked until the house is awake.
  const cogs = [...state.cogs]; game.walk(cogs[0]); assert.equal(state.wearer.cogs, 1); assert(!game.view().cogs.includes(cogs[0])); assert.equal(game.view().events.at(-1)!.kind, 'cog');
  game.walk(cogs[1]); game.walk(cogs[2]); assert.equal(state.awake, true); assert.deepEqual(game.view().events.slice(-2).map(event => event.kind), ['cog', 'awake']); assert.equal(state.wearer.score, 3 * TUNING.cogPoints);
  game.walk(EXIT); assert(state.openAt > 0); assert.equal(state.turns.phase, 'live'); game.refuses('glasses', { k: 'hop', turn: 1, node: nextTo(EXIT, state.machines)[0] }, /Great Door is opening/);
  game.run(TUNING.openMs + 100); assert.equal(state.turns.phase, 'recap'); const recap = game.view().recap!; assert.equal(recap.escaped, true); assert.equal(recap.cogs, 3);
  assert.equal(recap.score, 3 * TUNING.cogPoints + TUNING.escapeBase + Math.ceil((60000 - recap.ms) / 1000)); assert(recap.ms > 3000 && recap.ms < 60000);
  const layout = JSON.stringify([state.cogs.length, state.machines]); game.run(8200); assert.equal(state.turns.phase, 'handoff'); assert.equal(game.view().turn.wearer, second);
  assert.notEqual(JSON.stringify([state.cogs, state.machines]), JSON.stringify([cogs, JSON.parse(layout)[1]]), 'a different house for the next wearer'); assert.equal(state.wearer.node, START); assert.equal(state.cogs.length, 3);
  assert.deepEqual(state.gremlins.filter(gremlin => !gremlin.bot).map(gremlin => gremlin.id), [first]);
  // The second wearer reaches the Great Door with no cogs, then runs out of time.
  game.start(); game.walk(EXIT); assert.equal(state.turns.phase, 'live'); assert.equal(state.openAt, 0); assert.deepEqual(game.view().events.at(-1), { id: game.view().events.at(-1)!.id, at: game.view().events.at(-1)!.at, kind: 'locked', score: 3 - state.wearer.cogs });
  game.run(61000); assert.equal(state.turns.phase, 'recap'); assert.equal(game.view().recap!.escaped, false);
  game.run(8200); assert.equal(state.turns.phase, 'finale'); const table = game.view().standings; assert.deepEqual(table.map(row => row.id).sort(), ['ann', 'bo']); assert.equal(table[0].id, first); assert(table[0].escapeMs !== null && table[1].escapeMs === null);
  assert.equal(rules.outcome(state).complete, false); game.run(60500); assert.equal(state.turns.phase, 'done');
  const outcome = rules.outcome(state); assertSerializable(outcome); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId), [first, second]); assert(!outcome.rows.some(row => row.playerId === 'glasses')); assert(outcome.winners.includes(first));
  assert.match(outcome.rows[0].label!, /Out in \d+ s · \d+ mischief/); assert.match(outcome.rows[1].label!, /\d of 3 cogs · \d+ mischief/);
});
test('play again inside the round keeps the wearer in XR: a new evening, fresh scores, rising turn ids', () => {
  const game = room(['ann']), { state } = game; game.start(); game.run(61000); game.run(8200); assert.equal(state.turns.phase, 'finale');
  game.refuses('glasses', { k: 'hop', turn: 1, node: 1 }, /Wait for the turn/); game.act('ann', { k: 'again', turn: 1 });
  assert.equal(state.turns.phase, 'handoff'); assert.equal(state.turns.turn, 2); assert.equal(game.view().standings[0].total, 0); assert.equal(rules.outcome(state).complete, false);
  const early = room(['ann']); early.refuses('ann', { k: 'again', turn: 1 }, /not over yet/);
});
test('gremlins run the ducts and reach only into the room their vent looks into; the wearer cannot play gremlin', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, wearer = state.turns.order[0], [gremlin, other] = state.gremlins.map(item => item.id); game.start();
  const node = game.ahead(2), here = VENTS.findIndex(vent => vent.room === NODES[node].room), away = VENTS.findIndex(vent => vent.room !== NODES[node].room && vent.room !== VENTS[game.gremlin(gremlin).vent].room), energy = () => game.gremlin(gremlin).energy;
  game.refuses(wearer, { k: 'play', turn: 1, kind: 'goo', node }, /cannot play gremlin/); game.refuses('glasses', { k: 'go', turn: 1, vent: 0 }, /cannot play gremlin/);
  // A run takes time: nothing can be done from inside a duct.
  game.lurk(gremlin, away); game.fill(gremlin); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node }, /only reach into the room/);
  game.act(gremlin, { k: 'go', turn: 1, vent: here }); const run = game.gremlin(gremlin).arriveAt - game.now; assert(run >= 400 && run < 12000, `${run} ms in the ducts`);
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node }, /Get to a vent first/); game.refuses(gremlin, { k: 'go', turn: 1, vent: away }, /Already on the move/);
  game.run(run + 50); const before = energy(); game.act(gremlin, { k: 'play', turn: 1, kind: 'goo', node }); assert(Math.abs(before - energy() - PLAYS.goo.cost) < .01); assert.equal(game.view().traps.length, 1); assert(game.view().gremlins[0].peekUntil > game.now, 'it shows itself when it acts');
  game.lurk(other, here); game.fill(other); game.refuses(other, { k: 'play', turn: 1, kind: 'boo', node }, /already there/);
  game.lurk(gremlin, VENTS.findIndex(vent => vent.room === NODES[START].room)); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node: START }, /under their feet/);
  game.lurk(gremlin, VENTS.findIndex(vent => vent.room === NODES[EXIT].room)); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node: EXIT }, /doorstep/);
  game.lurk(gremlin, VENTS.findIndex(vent => vent.room === NODES[state.cogs[0]].room)); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'decoy', node: state.cogs[0] }, /real cog there/);
  game.gremlin(gremlin).energy = 1; game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node: game.ahead(1) }, /costs 3 energy/);
  const free = NODES.map((_, index) => index).filter(index => index !== START && index !== EXIT && !state.cogs.includes(index) && index !== node);
  game.place(gremlin, 'decoy', free[0]); game.place(gremlin, 'decoy', free[1]); game.fill(gremlin); game.lurk(gremlin, VENTS.findIndex(vent => vent.room === NODES[free[2]].room)); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node: free[2] }, /already have 3 traps/);
  game.lurk(other, VENTS.findIndex(vent => vent.room === NODES[free[2]].room)); game.fill(other); game.refuses(other, { k: 'play', turn: 1, kind: 'decoy', node: free[2] }, /Two fake cogs/);
  // Energy refills over time and stops at the cap; more gremlins each refill slower.
  state.gremlins.forEach(item => { item.energy = 0; }); game.run(4000); assert(Math.abs(energy() - 4000 / 3000) < .1, `two gremlins refill one point every 3 s (${energy()})`); assert.equal(game.view().gremlins[0].energy, Math.floor(energy() * 10));
  game.run(60000); assert.equal(state.turns.phase, 'recap'); assert(state.gremlins.every(item => item.energy <= TUNING.energyMax));
});
test('goo slows the wearer to short hops with a long landing for a while, and scores at once', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
  const puddle = game.ahead(2); game.place(gremlin, 'goo', puddle); game.walk(puddle);
  assert(state.wearer.gooUntil > game.now); assert.equal(state.gremlins[0].points, TUNING.gooPoints); assert.equal(game.view().traps.length, 0);
  const short = hops(puddle, state.machines, 1), long = hops(puddle, state.machines).find(node => !short.includes(node));
  game.run(400); game.refuses('glasses', { k: 'hop', turn: 1, node: short[0] }, /Still landing/); game.run(800);
  if (long !== undefined) game.refuses('glasses', { k: 'hop', turn: 1, node: long }, /cannot hop there/);
  game.hop(short[0]); game.run(TUNING.gooMs); assert(state.wearer.gooUntil < game.now);
});
test('a boo trap springs as the wearer comes near it, and the flinch meter pays for a jump but not for a calm head', () => {
  const run = (jumpy: boolean, dark: boolean) => {
    const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
    const box = game.ahead(3); game.place(gremlin, 'boo', box); assert(['crate', 'sheet', 'spider'].includes(game.view().traps[0].boo!));
    if (dark) { game.fill(gremlin); game.pull(gremlin, 'dark'); assert(game.view().darkUntil > game.now); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'dark'), /just out/); }
    for (const node of route(START, box, state.machines)!.slice(1)) { game.run(400); if (state.sprung) break; game.hop(node); }
    assert(state.sprung, 'sprung before stepping on it'); assert.notEqual(state.wearer.node, box); assert.equal(game.view().sprung!.by, gremlin); assert.equal(game.view().traps.length, 0);
    game.run(200); if (jumpy) jump(game); else game.run(1700);
    const flinch = game.view().flinch!; assert.equal(flinch.by, gremlin); assert.equal(state.gremlins[0].points, flinch.points); game.run(2000); assert.equal(game.view().sprung, null);
    return flinch;
  };
  const calm = run(false, false), jumped = run(true, false), inTheDark = run(true, true);
  assert.equal(calm.score, 0); assert.equal(calm.points, 0); assert(jumped.score >= 80, `a jump scores high (${jumped.score})`); assert.equal(jumped.points, Math.round(jumped.score / 10)); assert.equal(inTheDark.points, Math.round(inTheDark.score / 10 * TUNING.darkBonus));
});
test('the gentle game has no boo traps and no pouncing, and a clatterbug only ties laces', () => {
  const game = room(['ann', 'bo'], { scares: false }), { state } = game, gremlin = state.gremlins[0].id; game.start();
  const node = game.ahead(2), vent = VENTS.findIndex(item => item.room === NODES[node].room); game.lurk(gremlin, vent); game.fill(gremlin);
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'boo', node }, /switched off/); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'pounce' }, /switched off/);
  game.act(gremlin, { k: 'play', turn: 1, kind: 'goo', node }); assert.equal(game.view().settings.scares, false);
  // A bug on the wearer's toes: laces tied, points, but nothing springs and no flinch is measured.
  const here = NODES[state.wearer.node]; state.bugs.push({ id: 99, by: gremlin, x: here.x + .3, y: here.y, z: here.z, yaw: 0, until: game.now + 5000, flippedAt: 0, caught: false }); game.run(100);
  assert(state.wearer.tiedUntil > game.now); assert.equal(state.sprung, null); assert.equal(state.flinches.length, 0); assert.equal(state.gremlins[0].points, TUNING.tanglePoints);
});
test('a fake cog costs the wearer time and pays the gremlin, unless they bonk it first', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
  const fake = game.ahead(1); game.place(gremlin, 'decoy', fake); game.run(400);
  const before = game.view().turn.remainingMs; game.hop(fake); assert(Math.abs(before - game.view().turn.remainingMs - TUNING.decoyPenaltyMs) < 100); assert.equal(state.gremlins[0].points, TUNING.decoyPoints); assert.equal(state.wearer.cogs, 0);
  const second = game.ahead(1); game.place(gremlin, 'decoy', second); game.run(1000); const trap = state.traps[0].id;
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: trap }); assert.equal(state.traps.length, 0); assert.equal(state.wearer.score, TUNING.defusePoints); assert.deepEqual([game.view().bonk!.hit, game.view().events.at(-1)!.hit], ['decoy', 'decoy']);
});
test('the glove: a gremlin caught at its grille is dazed and loses energy; a boo trap is set off safely; a miss still flies', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, [gremlin, other] = state.gremlins.map(item => item.id); game.start();
  const near = VENTS.findIndex(vent => vent.room === NODES[START].room), far = VENTS.findIndex(vent => vent.room === 'attic');
  game.lurk(gremlin, near); game.lurk(other, far); game.fill(gremlin);
  // Out of sight: the glove flies at nothing.
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: other }); assert.equal(game.view().bonk!.hit, 'nothing'); assert.equal(game.gremlin(other).dazedUntil, 0);
  game.refuses('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: gremlin }, /winding back/); game.run(TUNING.bonkCooldownMs);
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: gremlin }); const dazed = game.gremlin(gremlin);
  assert.equal(dazed.dazedUntil, game.now + TUNING.dazeMs); assert.equal(dazed.energy, TUNING.energyMax - TUNING.bonkEnergy); assert.equal(state.wearer.score, TUNING.bonkPoints); assert.equal(game.view().bonk!.hit, 'gremlin');
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'goo', node: nextTo(START, state.machines)[0] }, /seeing stars/); game.refuses(gremlin, { k: 'go', turn: 1, vent: far }, /seeing stars/);
  // It gets a moment to run before it can be bonked again.
  game.run(TUNING.dazeMs + 200); game.act('glasses', { k: 'bonk', turn: 1, hit: 'gremlin', id: gremlin }); assert.equal(game.view().bonk!.hit, 'nothing'); game.act(gremlin, { k: 'go', turn: 1, vent: far });
  // A boo trap in sight goes off harmlessly: no scare, no flinch, points to the wearer.
  const node = nextTo(START, state.machines)[0]; game.place(other, 'boo', node); game.run(TUNING.bonkCooldownMs); const score = state.wearer.score;
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: state.traps[0].id }); assert.equal(state.traps.length, 0); assert.equal(state.sprung, null); assert.equal(state.wearer.score, score + TUNING.defusePoints); assert.equal(game.view().bonk!.hit, 'boo');
  // Goo is not a thing to punch.
  game.place(other, 'goo', node); game.run(TUNING.bonkCooldownMs); game.act('glasses', { k: 'bonk', turn: 1, hit: 'trap', id: state.traps[0].id }); assert.equal(state.traps.length, 1); assert.equal(game.view().bonk!.hit, 'nothing');
});
test('a pounce needs the wearer under the vent, is scored by the flinch meter, and needs a breath between', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
  game.lurk(gremlin, VENTS.findIndex(vent => vent.room === 'attic')); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'pounce'), /not close enough/);
  const vent = VENTS.findIndex(item => item.node === START || nextTo(item.node, state.machines).includes(START)); game.lurk(gremlin, vent); game.pull(gremlin, 'pounce');
  assert.deepEqual([state.sprung!.kind, state.sprung!.vent, state.sprung!.by], ['pounce', vent, gremlin]); game.run(200); jump(game);
  assert.equal(game.view().flinch!.scare, 'pounce'); assert(state.gremlins[0].points >= 8); game.run(1500); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'pounce'), /Catch your breath/);
});
test('a clatterbug is steered by its owner’s stick, ties the wearer’s laces, and can be flipped with the glove', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start();
  game.lurk(gremlin, VENTS.findIndex(vent => vent.room === NODES[START].room && vent.node !== START)); game.fill(gremlin);
  if (Math.hypot(NODES[VENTS[game.gremlin(gremlin).vent].node].x - NODES[START].x, NODES[VENTS[game.gremlin(gremlin).vent].node].z - NODES[START].z) < 2.5) assert.throws(() => game.pull(gremlin, 'bug'), /Too close/);
  game.lurk(gremlin, VENTS.findIndex(vent => vent.room === 'gallery')); game.pull(gremlin, 'bug'); assert.equal(state.bugs.length, 1); assert.throws(() => { game.fill(gremlin); game.pull(gremlin, 'bug'); }, /still out/);
  // Stick forward: it walks the way it faces, and stays on the lanes.
  const bug = state.bugs[0], from = { x: bug.x, z: bug.z }; game.held.set(gremlin, { sx: 0, sy: 1 }); game.run(1000); const walked = Math.hypot(bug.x - from.x, bug.z - from.z); assert(walked > 1 && walked <= TUNING.bugSpeed * 1.05, `${walked} m in a second`);
  const yaw = bug.yaw; game.held.set(gremlin, { sx: 1, sy: 0 }); game.run(500); assert(bug.yaw < yaw - 1, 'stick right turns it clockwise'); game.held.delete(gremlin);
  // Flipped on its back it is done for.
  game.act('glasses', { k: 'bonk', turn: 1, hit: 'bug', id: bug.id }); assert(bug.flippedAt > 0); assert.equal(state.wearer.score, TUNING.bonkPoints); game.run(1700); assert.equal(state.bugs.length, 0);
  game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'bug'), /winding the next one/);
  // One that reaches the wearer ties their laces and makes them jump.
  const here = NODES[state.wearer.node]; state.bugs.push({ id: 77, by: gremlin, x: here.x + .4, y: here.y, z: here.z, yaw: 0, until: game.now + 5000, flippedAt: 0, caught: false }); game.run(100);
  assert(state.wearer.tiedUntil > game.now); assert.equal(state.sprung!.kind, 'bug'); game.refuses('glasses', { k: 'hop', turn: 1, node: nextTo(START, state.machines)[0] }, /laces are tied/);
  game.run(TUNING.tiedMs); game.hop(nextTo(START, state.machines)[0]);
});
test('levers move the house but never seal the wearer in, never move the wearer, and score the detour', () => {
  let scored = 0, sealed = 0, moved = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const game = room(['ann', 'bo'], {}, seed), { state } = game, gremlin = state.gremlins[0].id; game.start();
    // Somewhere along the way, so that levers behind and ahead of the wearer both come up.
    const path = route(START, state.cogs[seed % 3], state.machines)!; for (const node of path.slice(1, 1 + seed % path.length)) { game.run(400); game.hop(node); }
    for (const id of MACHINE_IDS) {
      const vent = VENTS.findIndex((_, index) => machineAt(index) === id), before = JSON.stringify(state.machines), stood = state.wearer.node; game.lurk(gremlin, vent); game.fill(gremlin);
      try { game.pull(gremlin, 'lever'); } catch (error) { sealed++; assert.match((error as Error).message, /seal them in/); assert.equal(JSON.stringify(state.machines), before); continue; }
      moved++; assert.notEqual(JSON.stringify(state.machines), before); assert.equal(state.wearer.node, stood); assert.equal(game.view().moved[id], game.now);
      assert(solvable(state.wearer.node, state.cogs, state.machines), `seed ${seed}: ${id} left a way to every cog and out`); assert(hops(state.wearer.node, state.machines).length > 0, 'somewhere to blink to');
      const event = game.view().events.at(-1)!; assert.deepEqual([event.kind, event.machine], ['lever', id]); assert(event.points! >= 0 && event.points! <= TUNING.leverMaxPoints); scored += event.points!;
      game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'lever'), /still settling/);
    }
    const none = VENTS.findIndex((_, index) => machineAt(index) === null); game.lurk(gremlin, none); game.fill(gremlin); assert.throws(() => game.pull(gremlin, 'lever'), /no machine in this room/);
  }
  assert(moved >= 120 && sealed >= 5 && scored > 0, `moved ${moved}, refused ${sealed}, scored ${scored}`);
});
test('two gremlins landing something within a few seconds of each other is a combo for both', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, [a, b] = state.gremlins.map(item => item.id); game.start();
  const path = route(START, state.cogs[0], state.machines)!; game.place(a, 'goo', path[1]); game.place(b, 'decoy', path[2]);
  game.run(400); game.hop(path[1]); game.run(1300); game.hop(path[2]);
  const combo = game.view().events.find(event => event.kind === 'combo')!; assert.deepEqual([combo.by, combo.with, combo.points], [b, a, TUNING.comboPoints]);
  assert.equal(game.gremlin(a).points, TUNING.gooPoints + TUNING.comboPoints); assert.equal(game.gremlin(b).points, TUNING.decoyPoints + TUNING.comboPoints);
  // Too far apart, or the same gremlin twice, is no combo.
  const solo = room(['ann', 'bo', 'cy']); solo.start(); const way = route(START, solo.state.cogs[0], solo.state.machines)!, one = solo.state.gremlins[0].id; solo.place(one, 'goo', way[1]); solo.place(one, 'decoy', way[2]);
  solo.run(400); solo.hop(way[1]); solo.run(1300); solo.hop(way[2]); assert(!solo.view().events.some(event => event.kind === 'combo'));
});
test('alone with computer gremlins: they play legally for a whole turn, the house stays fair, and the solo result is not a seat row', () => {
  const kinds = new Set<string>();
  for (const seed of [11, 12, 13]) {
    const game = room([], { seconds: 120 }, seed), { state } = game; game.start(true);
    for (let step = 0; step < 260 && state.turns.phase === 'live'; step++) {
      game.run(500); const view = game.view(); for (const event of view.events) kinds.add(event.kind === 'placed' ? `placed ${event.play}` : event.kind);
      assert(new Set(view.traps.map(trap => trap.node)).size === view.traps.length); assert(view.traps.filter(trap => trap.kind === 'decoy').length <= TUNING.maxDecoys);
      for (const trap of view.traps) { assert(trap.by.startsWith('bot-')); assert.notEqual(trap.node, EXIT); assert(!(trap.kind === 'decoy' && view.cogs.includes(trap.node))); }
      for (const gremlin of view.gremlins) { assert(gremlin.energy >= 0 && gremlin.energy <= TUNING.energyMax * 10); assert(view.traps.filter(trap => trap.by === gremlin.id).length <= TUNING.maxOwn); }
      assert(solvable(view.wearer.node, view.cogs, view.machines), 'the computer never seals the wearer in');
      // A slow, steady wearer: one spot at a time toward the nearest cog, then the door.
      if (view.openAt || game.now < view.wearer.hopReadyAt || game.now < view.wearer.tiedUntil || step % 3) continue;
      const goal = view.cogs.length ? [...view.cogs].sort((p, q) => route(view.wearer.node, p, view.machines)!.length - route(view.wearer.node, q, view.machines)!.length)[0] : EXIT, next = route(view.wearer.node, goal, view.machines)![1];
      if (next !== undefined) game.hop(next);
    }
    assert.notEqual(state.turns.phase, 'live');
    game.run(9000); assert.equal(state.turns.phase, 'finale'); const table = game.view().standings; assert.equal(table.length, 1); assert.equal(table[0].name, 'You'); assert.deepEqual(rules.outcome(state).rows, []);
    assert(game.view().gremlins.every(gremlin => gremlin.bot && gremlin.total >= 0));
  }
  // Between them the computers used the whole toolbox.
  for (const kind of ['placed boo', 'placed goo', 'lever', 'sprung']) assert(kinds.has(kind), `no "${kind}" in ${[...kinds].join(', ')}`);
});
test('the biggest room: eight people each take a turn in rotation, and all eight are in the results', () => {
  const names = 'abcdefgh'.split(''), game = room(names), { state } = game, worn = new Set<string>();
  for (let turn = 1; turn <= 8; turn++) {
    assert.equal(state.turns.turn, turn); const wearer = game.view().turn.wearer!; worn.add(wearer); game.start();
    assert.equal(game.view().gremlins.length, 7); assert(!game.view().gremlins.some(gremlin => gremlin.id === wearer || gremlin.bot));
    // Every gremlin gets something in; the refill is slow enough that seven of them do not bury the wearer.
    game.run(9000); assert(Math.abs(state.gremlins[0].energy - (TUNING.energyStart + 1)) < .2, `seven gremlins refill a point every nine seconds (${state.gremlins[0].energy})`);
    for (const [index, gremlin] of state.gremlins.entries()) { const node = [1, 2, 3, 4, 5, 6, 7][index] + (turn % 2) * 8; if (index < 3) game.place(gremlin.id, 'goo', node); }
    assert.equal(game.view().traps.length, 3); game.run(52000); assert.equal(state.turns.phase, 'recap'); game.run(8200);
  }
  assert.equal(worn.size, 8); assert.equal(state.turns.phase, 'finale'); assert.equal(game.view().standings.length, 8); game.run(60500);
  const outcome = rules.outcome(state); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), names); assert.deepEqual(outcome.rows.map(row => row.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
});
