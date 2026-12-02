import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, restPose, type XrPose } from '../../../party-xr/src/index';
import { cellKey, distances, hopPath, inBlock, route, twistBlock, walled, DIRS, type Cell } from '../src/maze';
import { PLAYS, TUNING, type Action, type PlayKind, type Settings } from '../src/model';
import { rules } from '../src/server';

const HEADSET = { id: 'glasses', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } };
const person = (id: string) => ({ id, name: id[0].toUpperCase() + id.slice(1), color: '#ff5748' });
const worn = (patch: Partial<XrPose> = {}) => packPose({ ...restPose('standin'), worn: true, ...patch });
/** A room on a fake clock: the headset's held input is whatever `pose` is, ticked 30 times a second. */
function room(people: string[], settings: Partial<Settings> = {}, seed = 4242) {
  const players = [HEADSET, ...people.map(person)], chosen = rules.validateSettings({ seconds: 60, ...settings });
  rules.validateStart!(players, chosen);
  let now = 100000, pose: number[] | null = null, selects = 0;
  const state = rules.create({ roomId: 'r', roundId: 'round', players, seed, nowMs: now }, chosen);
  const api = {
    state, get now() { return now; },
    run(ms: number) { for (const end = now + ms; now < end;) { now += 1000 / 30; rules.tick(state, new Map([['glasses', pose]]), 1 / 30, now); } },
    wear(patch: Partial<XrPose> = {}) { pose = worn({ selects, ...patch }); }, off() { pose = null; },
    pinch() { selects++; api.wear(); },
    act(playerId: string, action: Action) { rules.applyAction(state, playerId, rules.parseAction(action), now); },
    refuses(playerId: string, action: Action, reason: RegExp) { assert.throws(() => api.act(playerId, action), reason); },
    view() { const view = rules.publicView(state, { nowMs: now, phase: 'playing' }); assertSerializable(view); return view; },
    /** Put the glasses on and start the current turn. */
    start() { api.wear(); api.run(1000); assert.equal(state.turns.phase, 'ready'); api.pinch(); api.run(100); assert.equal(state.turns.phase, 'live'); },
    hop(to: Cell) { api.act('glasses', { k: 'hop', turn: state.turns.turn, cx: to[0], cy: to[1] }); },
    /** Walk the shortest route one square at a time, popping nothing: fails if a fake wall is in the way. */
    walk(to: Cell) { for (const cell of route(state.maze, [state.wearer.cx, state.wearer.cy], to)!.slice(1)) { if (state.turns.phase !== 'live') return; api.run(1200); api.hop(cell); } },
    play(by: string, kind: PlayKind, cell: Cell) { api.act(by, { k: 'play', turn: state.turns.turn, kind, cx: cell[0], cy: cell[1] }); },
    /** A square at least `min` king moves from the wearer that is free for a trap, preferring ones on the route to `towards`. */
    spot(min = 2, towards?: Cell): Cell {
      const wearer: Cell = [state.wearer.cx, state.wearer.cy], free = (cell: Cell) => Math.max(Math.abs(cell[0] - wearer[0]), Math.abs(cell[1] - wearer[1])) >= min && !state.traps.some(trap => trap.cx === cell[0] && trap.cy === cell[1]) && !(cell[0] === state.start[0] && cell[1] === state.start[1]) && !(cell[0] === state.exit[0] && cell[1] === state.exit[1]) && !(state.key && cell[0] === state.key[0] && cell[1] === state.key[1]);
      const onRoute = towards ? route(state.maze, wearer, towards)!.filter(free) : [];
      return onRoute[0] ?? Array.from({ length: 49 }, (_, i): Cell => [i % 7, Math.floor(i / 7)]).find(free)!;
    },
    fill(id: string) { state.gremlins.find(gremlin => gremlin.id === id)!.energy = TUNING.energyMax; },
  };
  return api;
}

test('settings: defaults, every option, and rejection of anything else', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 150, scares: true, comfort: 'blink', tvMap: true, bots: 'auto' });
  assert.deepEqual(rules.validateSettings({ seconds: 60, scares: false, comfort: 'glide', tvMap: false, bots: 'off' }), { seconds: 60, scares: false, comfort: 'glide', tvMap: false, bots: 'off' });
  for (const bad of [null, [], { seconds: 45 }, { scares: 'yes' }, { comfort: 'smooth' }, { extra: 1 }, { bots: 'many' }]) assert.throws(() => rules.validateSettings(bad));
});
test('seats: a room needs exactly one device as the glasses; people are the phones; bots fill in', () => {
  assert.throws(() => rules.validateStart!([person('ann')], rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!([HEADSET, { ...HEADSET, id: 'second' }], rules.validateSettings({})), /Two devices/);
  assert.throws(() => rules.validateStart!([HEADSET, person('ann')], rules.validateSettings({ bots: 'off' })), /at least two people/);
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset' }, true), { xr: 'headset', standIn: false }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, false));
  const solo = room([]); assert.equal(solo.state.solo, true); assert.deepEqual(solo.state.turns.order, ['glasses']); assert.deepEqual(solo.state.gremlins.map(gremlin => gremlin.id), ['bot-1', 'bot-2']);
  const one = room(['ann']); assert.deepEqual(one.state.turns.order, ['ann']); assert.deepEqual(one.state.gremlins.map(gremlin => gremlin.bot), [true, true]);
  const two = room(['ann', 'bo']), wearer = two.state.turns.order[0]; assert.deepEqual(two.state.gremlins.map(gremlin => [gremlin.id === wearer, gremlin.bot]), [[false, false], [false, true]]);
  const four = room(['ann', 'bo', 'cy', 'di']); assert.equal(four.state.gremlins.length, 3); assert(four.state.gremlins.every(gremlin => !gremlin.bot && gremlin.id !== four.state.turns.order[0])); assert.deepEqual([...four.state.turns.order].sort(), ['ann', 'bo', 'cy', 'di']);
  assert.equal(room(['ann', 'bo', 'cy'], { bots: 'off' }).state.gremlins.length, 2);
  assert.equal(rules.parseInput(null), null); assert.throws(() => rules.parseInput([1, 2, 3])); assert.equal(rules.neutralInput(), null);
});
test('a turn waits for the glasses, starts on a pinch, pauses when they come off and resumes', () => {
  const game = room(['ann', 'bo']), { state } = game, first = state.turns.order[0];
  game.run(3000); assert.equal(state.turns.phase, 'handoff'); assert.equal(game.view().turn.wearerName, first === 'ann' ? 'Ann' : 'Bo');
  game.refuses('glasses', { k: 'hop', turn: 1, cx: 0, cy: 0 }, /Wait for the turn/); game.refuses(first, { k: 'start', turn: 1 }, /glasses on first/);
  game.start(); game.run(5000); const before = game.view().turn.remainingMs; assert(before < 55100 && before > 54000);
  game.off(); game.run(4000); assert.equal(state.turns.phase, 'paused'); const frozen = game.view().turn.remainingMs; game.run(6000); assert.equal(game.view().turn.remainingMs, frozen);
  game.refuses('glasses', { k: 'hop', turn: 1, cx: 0, cy: 0 }, /Paused/);
  game.wear(); game.run(1200); assert.equal(state.turns.phase, 'live'); assert(Math.abs(game.view().turn.remainingMs - frozen) < 500);
});
test('the wearer’s phone can start the turn or pass the glasses on; a stale turn id is refused', () => {
  const game = room(['ann', 'bo']), { state } = game, [first, second] = state.turns.order;
  game.refuses(second, { k: 'pass', turn: 1 }, /Only the person who is up/);
  game.act(first, { k: 'pass', turn: 1 }); assert.equal(state.turns.turn, 2); assert.equal(game.view().turn.wearer, second); assert.equal(state.turns.phase, 'handoff');
  game.wear(); game.run(1000); game.refuses(first, { k: 'start', turn: 2 }, /wearer starts/); game.act(second, { k: 'start', turn: 2 }); assert.equal(state.turns.phase, 'live');
  game.refuses(second, { k: 'pass', turn: 2 }, /already started/); game.refuses('glasses', { k: 'hop', turn: 1, cx: 0, cy: 0 }, /That turn is over/);
  assert.throws(() => rules.parseAction({ k: 'hop', turn: 2, cx: 1.5, cy: 0 })); assert.throws(() => rules.parseAction({ k: 'play', turn: 2, kind: 'banana', cx: 1, cy: 1 })); assert.throws(() => rules.parseAction({ k: 'fly', turn: 2 }));
});
test('hops are straight and legal, with a short cooldown; only the glasses move', () => {
  const game = room(['ann', 'bo']), { state } = game; game.start();
  const from: Cell = [state.wearer.cx, state.wearer.cy], open = DIRS.map(([dx, dy], dir) => ({ dir, cell: [from[0] + dx, from[1] + dy] as Cell })).filter(option => !walled(state.maze, from, option.dir));
  const shut = DIRS.map(([dx, dy], dir) => ({ dir, cell: [from[0] + dx, from[1] + dy] as Cell })).find(option => walled(state.maze, from, option.dir) && option.cell[0] >= 0 && option.cell[1] >= 0 && option.cell[0] < 7 && option.cell[1] < 7);
  if (shut) game.refuses('glasses', { k: 'hop', turn: 1, cx: shut.cell[0], cy: shut.cell[1] }, /cannot hop there/);
  game.refuses('glasses', { k: 'hop', turn: 1, cx: from[0] + 1, cy: from[1] + 1 }, /cannot hop|Invalid/); game.refuses(state.gremlins[0].id, { k: 'hop', turn: 1, cx: open[0].cell[0], cy: open[0].cell[1] }, /Only the glasses/);
  game.hop(open[0].cell); assert.deepEqual([state.wearer.cx, state.wearer.cy], open[0].cell); assert.deepEqual([state.wearer.fromX, state.wearer.fromY], from);
  game.refuses('glasses', { k: 'hop', turn: 1, cx: from[0], cy: from[1] }, /Still landing/); game.run(400); game.hop(from);
  // The longest legal straight hop from somewhere is at most three squares.
  for (const cell of Array.from({ length: 49 }, (_, i): Cell => [i % 7, Math.floor(i / 7)])) { const path = hopPath(state.maze, from, cell, TUNING.hopRange); if (path) assert(path.length <= 3); }
});
test('a whole evening: key, exit, score, the next person, the finale and people-only results', () => {
  const game = room(['ann', 'bo'], { bots: 'auto' }), { state } = game, [first, second] = state.turns.order;
  game.start(); state.gremlins.forEach(gremlin => { gremlin.nextBotAt = Infinity; });
  const exit = state.exit, key = state.key!; game.walk(key); assert.equal(state.wearer.hasKey, true); assert.equal(game.view().key, null); assert(game.view().events.some(event => event.kind === 'key'));
  game.walk(exit); assert.equal(state.turns.phase, 'recap'); const recap = game.view().recap!; assert.equal(recap.escaped, true); assert.equal(recap.score, TUNING.escapeBase + Math.ceil((60000 - recap.ms) / 1000)); assert(recap.ms > 3000 && recap.ms < 60000);
  const firstMaze = JSON.stringify(state.maze); game.run(8200); assert.equal(state.turns.phase, 'handoff'); assert.equal(game.view().turn.wearer, second); assert.notEqual(JSON.stringify(state.maze), firstMaze, 'a new maze for the next wearer');
  assert.deepEqual(state.gremlins.filter(gremlin => !gremlin.bot).map(gremlin => gremlin.id), [first]);
  // The second wearer reaches the exit without the key, then runs out of time.
  game.start(); state.gremlins.forEach(gremlin => { gremlin.nextBotAt = Infinity; }); const blockedByKey = route(state.maze, [state.wearer.cx, state.wearer.cy], state.exit, cell => !!state.key && cell[0] === state.key[0] && cell[1] === state.key[1]);
  if (blockedByKey) { for (const cell of blockedByKey.slice(1)) { game.run(400); game.hop(cell); } assert.equal(state.turns.phase, 'live'); assert(game.view().events.some(event => event.kind === 'locked')); }
  game.run(61000); assert.equal(state.turns.phase, 'recap'); assert.equal(game.view().recap!.escaped, false);
  game.run(8200); assert.equal(state.turns.phase, 'finale'); const table = game.view().standings; assert.deepEqual(table.map(row => row.id).sort(), ['ann', 'bo']); assert.equal(table[0].id, first); assert(table[0].escapeMs !== null && table[1].escapeMs === null);
  assert.equal(rules.outcome(state).complete, false); game.run(60500); assert.equal(state.turns.phase, 'done');
  const outcome = rules.outcome(state); assertSerializable(outcome); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId), [first, second]); assert(!outcome.rows.some(row => row.playerId === 'glasses')); assert(outcome.winners.includes(first)); assert.match(outcome.rows[0].label!, /Out in \d+ s · \d+ mischief/);
});
test('play again inside the round keeps the wearer in XR: a new evening, fresh scores, rising turn ids', () => {
  const game = room(['ann']), { state } = game; game.start(); game.run(61000); game.run(8200); assert.equal(state.turns.phase, 'finale');
  game.refuses('ann', { k: 'hop', turn: 1, cx: 0, cy: 0 }, /Wait for the turn/); game.act('ann', { k: 'again', turn: 1 });
  assert.equal(state.turns.phase, 'handoff'); assert.equal(state.turns.turn, 2); assert.equal(game.view().standings[0].total, 0); assert.equal(rules.outcome(state).complete, false);
  const early = room(['ann']); early.refuses('ann', { k: 'again', turn: 1 }, /not over yet/);
});
test('gremlins spend energy under the placement rules; the wearer and the glasses cannot play gremlin', () => {
  const game = room(['ann', 'bo', 'cy']), { state } = game, wearer = state.turns.order[0], [gremlin, other] = state.gremlins.map(item => item.id); game.start();
  const cell = game.spot(2, state.key!), energy = () => state.gremlins.find(item => item.id === gremlin)!.energy;
  game.refuses(wearer, { k: 'play', turn: 1, kind: 'slime', cx: cell[0], cy: cell[1] }, /cannot play gremlin/); game.refuses('glasses', { k: 'play', turn: 1, kind: 'slime', cx: cell[0], cy: cell[1] }, /cannot play gremlin/);
  const before = energy(); game.play(gremlin, 'slime', cell); assert(Math.abs(before - energy() - PLAYS.slime.cost) < .01); assert.equal(game.view().traps.length, 1); assert.equal('seenAt' in game.view().traps[0], false);
  game.refuses(other, { k: 'play', turn: 1, kind: 'wall', cx: cell[0], cy: cell[1] }, /already there/);
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'wall', cx: state.wearer.cx, cy: state.wearer.cy }, /Too close/); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'wall', cx: state.exit[0], cy: state.exit[1] }, /Not on the start, the key or the exit|Too close/);
  game.refuses(gremlin, { k: 'play', turn: 1, kind: 'wall', cx: 9, cy: 9 }, /inside the maze/);
  state.gremlins.find(item => item.id === gremlin)!.energy = 1; game.refuses(gremlin, { k: 'play', turn: 1, kind: 'wall', cx: 3, cy: 3 }, /costs 3 energy/);
  game.fill(gremlin); game.play(gremlin, 'wall', game.spot()); game.fill(gremlin); game.play(gremlin, 'wall', game.spot()); game.fill(gremlin);
  const fourth = game.spot(); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'slime', cx: fourth[0], cy: fourth[1] }, /already have 3 traps/);
  // Energy refills over time and stops at the cap; more gremlins each refill slower.
  state.gremlins.forEach(item => { item.energy = 0; }); game.run(4000); assert(Math.abs(energy() - 4000 / 3000) < .1, `two gremlins refill one point every 3 s (${energy()})`); game.run(60000); assert.equal(state.turns.phase, 'recap');
});
test('a fake wall blocks hops, scores the seconds it fools the wearer, and pops when poked; a real wall goes bonk', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start(); state.gremlins.forEach(item => { item.nextBotAt = Infinity; });
  const path = route(state.maze, [state.wearer.cx, state.wearer.cy], state.key!)!, wall = path.find((cell, index) => index >= 2 && Math.max(Math.abs(cell[0] - path[0][0]), Math.abs(cell[1] - path[0][1])) >= 2)!, stop = path[path.findIndex(cell => cell === wall) - 1];
  game.fill(gremlin); game.play(gremlin, 'wall', wall);
  for (const cell of path.slice(1, path.indexOf(wall))) { game.run(400); game.hop(cell); }
  assert.deepEqual([state.wearer.cx, state.wearer.cy], stop); game.run(400); game.refuses('glasses', { k: 'hop', turn: 1, cx: wall[0], cy: wall[1] }, /cannot hop there/);
  game.run(5000); game.act('glasses', { k: 'poke', turn: 1, cx: wall[0], cy: wall[1] });
  const pop = game.view().events.find(event => event.kind === 'pop')!; assert.equal(pop.by, gremlin); assert(pop.points! >= 4 && pop.points! <= 6, `fooled for about five seconds (${pop.points})`);
  assert.equal(state.gremlins[0].points, pop.points); assert.equal(game.view().traps.length, 0); game.run(400); game.hop(wall);
  game.run(400); const here: Cell = [state.wearer.cx, state.wearer.cy], solid = DIRS.map(([dx, dy]) => [here[0] + dx, here[1] + dy] as Cell)[DIRS.findIndex((_, dir) => walled(state.maze, here, dir))];
  game.act('glasses', { k: 'poke', turn: 1, cx: solid[0], cy: solid[1] }); assert.equal(game.view().events.at(-1)!.kind, 'bonk');
});
test('slime slows hops to one square with a long cooldown for a while and scores at once', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start(); state.gremlins.forEach(item => { item.nextBotAt = Infinity; });
  const path = route(state.maze, [state.wearer.cx, state.wearer.cy], state.key!)!, puddle = path.find((cell, index) => index >= 2 && Math.max(Math.abs(cell[0] - path[0][0]), Math.abs(cell[1] - path[0][1])) >= 2)!;
  game.fill(gremlin); game.play(gremlin, 'slime', puddle);
  for (const cell of path.slice(1, path.indexOf(puddle) + 1)) { game.run(400); game.hop(cell); }
  assert(state.wearer.slimedUntil > game.now); assert.equal(state.gremlins[0].points, TUNING.slimePoints); assert.equal(game.view().traps.length, 0);
  const next = path[path.indexOf(puddle) + 1]; game.run(400); game.refuses('glasses', { k: 'hop', turn: 1, cx: next[0], cy: next[1] }, /Still landing/); game.run(800); game.hop(next);
  game.run(TUNING.slimeMs); assert(state.wearer.slimedUntil < game.now);
});
test('a scare box springs when the wearer comes beside it; the flinch meter turns the head jolt into points', () => {
  const run = (turn: number, dark: boolean) => {
    const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start(); state.gremlins.forEach(item => { item.nextBotAt = Infinity; });
    const path = route(state.maze, [state.wearer.cx, state.wearer.cy], state.key!)!, box = path.find((cell, index) => index >= 3 && Math.max(Math.abs(cell[0] - path[0][0]), Math.abs(cell[1] - path[0][1])) >= 2)!;
    game.fill(gremlin); game.play(gremlin, 'scare', box); assert(['jack', 'chicken', 'ghost'].includes(game.view().traps[0].scare!));
    if (dark) { game.fill(gremlin); game.play(gremlin, 'dark', [0, 0]); assert(game.view().darkUntil > game.now); game.fill(gremlin); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'dark', cx: 0, cy: 0 }, /just out/); }
    game.wear({ jolt: { turn: 12, move: .02 } });
    for (const cell of path.slice(1, path.indexOf(box))) { game.run(400); if (state.sprung) break; game.hop(cell); }
    assert(state.sprung, 'sprung before stepping on it'); assert.equal(game.view().sprung!.by, gremlin); assert.equal(game.view().traps.length, 0);
    game.run(200); game.wear({ jolt: { turn, move: turn / 600 } }); game.run(400); game.wear({ jolt: { turn: 12, move: .02 } }); game.run(1500);
    const flinch = game.view().flinch!; assert.equal(flinch.by, gremlin); assert.equal(state.gremlins[0].points, flinch.points); game.run(2000); assert.equal(game.view().sprung, null);
    return flinch;
  };
  const calm = run(14, false), jump = run(330, false), inTheDark = run(330, true);
  assert.equal(calm.score, 0); assert.equal(calm.points, 0); assert(jump.score >= 80, `a jump scores high (${jump.score})`); assert.equal(jump.points, Math.round(jump.score / 10)); assert.equal(inTheDark.points, Math.round(inTheDark.score / 10 * TUNING.darkFlinchBonus));
  const gentle = room(['ann', 'bo'], { scares: false }); gentle.start(); const spot = gentle.spot(); gentle.refuses(gentle.state.gremlins[0].id, { k: 'play', turn: 1, kind: 'scare', cx: spot[0], cy: spot[1] }, /switched off/);
});
test('a decoy door costs the wearer time and pays the gremlin; two are the limit; its keyhole is the wrong one', () => {
  const game = room(['ann', 'bo']), { state } = game, gremlin = state.gremlins[0].id; game.start(); state.gremlins.forEach(item => { item.nextBotAt = Infinity; });
  const path = route(state.maze, [state.wearer.cx, state.wearer.cy], state.key!)!, door = path.find((cell, index) => index >= 2 && Math.max(Math.abs(cell[0] - path[0][0]), Math.abs(cell[1] - path[0][1])) >= 2)!;
  game.fill(gremlin); game.play(gremlin, 'decoy', door); assert.notEqual(game.view().traps[0].symbol, game.view().symbol);
  for (const cell of path.slice(1, path.indexOf(door))) { game.run(400); game.hop(cell); }
  game.run(400); const before = game.view().turn.remainingMs; game.hop(door); assert(Math.abs(before - game.view().turn.remainingMs - TUNING.decoyPenaltyMs) < 100); assert.equal(state.gremlins[0].points, TUNING.decoyPoints);
  game.state.gremlins[0].energy = 99; state.traps.length = 0; const a = game.spot(), b = (game.play(gremlin, 'decoy', a), game.spot()), c = (game.play(gremlin, 'decoy', b), game.spot()); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'decoy', cx: c[0], cy: c[1] }, /Two decoy doors/);
});
test('a twist turns a block of walls, never traps the wearer and scores the detour', () => {
  let scored = 0, refused = 0, turned = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const game = room(['ann', 'bo'], {}, seed), { state } = game, gremlin = state.gremlins[0].id; game.start(); state.gremlins.forEach(item => { item.nextBotAt = Infinity; });
    const tap: Cell = [seed % 7, (seed * 5) % 7], block = twistBlock(state.maze, tap), wearer: Cell = [state.wearer.cx, state.wearer.cy], before = JSON.stringify(state.maze), rev = state.rev;
    game.fill(gremlin);
    try { game.play(gremlin, 'twist', tap); } catch (error) { refused++; assert.match((error as Error).message, /Too close|seal them in/); assert.equal(JSON.stringify(state.maze), before); assert.equal(inBlock(block, wearer) || /seal/.test((error as Error).message), true); continue; }
    turned++; assert.notEqual(JSON.stringify(state.maze), before); assert.equal(state.rev, rev + 1); assert.deepEqual(game.view().twist, { ...block, at: game.now });
    const reach = distances(state.maze, wearer); assert(reach[cellKey(state.maze, state.exit)] >= 0 && reach[cellKey(state.maze, state.key!)] >= 0, 'still solvable');
    const event = game.view().events.at(-1)!; assert.equal(event.kind, 'twist'); assert(event.points! >= 0 && event.points! <= TUNING.twistMaxPoints); scored += event.points!;
    game.fill(gremlin); game.refuses(gremlin, { k: 'play', turn: 1, kind: 'twist', cx: tap[0], cy: tap[1] }, /still settling|Too close|seal/); game.run(1300); assert.equal(game.view().twist, null);
  }
  assert(turned >= 20 && refused >= 1 && scored > 0, `turned ${turned}, refused ${refused}, scored ${scored}`);
});
test('alone with computer gremlins: they play legally for a whole turn and the solo result is not a seat row', () => {
  const game = room([], { seconds: 120 }), { state } = game; game.start();
  let placed = 0, seen = 0;
  for (let step = 0; step < 240 && state.turns.phase === 'live'; step++) {
    game.run(500); const view = game.view(); seen = Math.max(seen, view.events.at(-1)?.id ?? 0); placed += view.traps.length;
    for (const trap of view.traps) { assert(trap.by.startsWith('bot-')); assert(!(trap.cx === view.exit[0] && trap.cy === view.exit[1])); assert(new Set(view.traps.map(item => item.cx + ',' + item.cy)).size === view.traps.length); }
    for (const gremlin of view.gremlins) { assert(gremlin.energy >= 0 && gremlin.energy <= TUNING.energyMax * 10); assert(view.traps.filter(trap => trap.by === gremlin.id).length <= TUNING.maxOwn); }
    // Wander: take the first legal hop towards the key, then the exit, popping fake walls in the way.
    const here: Cell = [view.wearer.cx, view.wearer.cy], goal = (view.key ?? view.exit) as Cell, isFake = (cell: Cell) => view.traps.some(trap => trap.kind === 'wall' && trap.cx === cell[0] && trap.cy === cell[1]), next = route(view.maze, here, goal)?.[1];
    if (!next || game.now < view.wearer.hopReadyAt) continue;
    game.act('glasses', { k: isFake(next) ? 'poke' : 'hop', turn: state.turns.turn, cx: next[0], cy: next[1] });
  }
  assert(placed > 0 && seen > 5, 'the bots did things'); assert.notEqual(state.turns.phase, 'live');
  game.run(9000); assert.equal(state.turns.phase, 'finale'); const table = game.view().standings; assert.equal(table.length, 1); assert.equal(table[0].name, 'You'); assert.deepEqual(rules.outcome(state).rows, []);
  assert(game.view().gremlins.every(gremlin => gremlin.bot && gremlin.total >= 0));
});
