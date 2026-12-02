import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vec3 } from '../../../party-xr/src/pose';
import { rules } from '../src/server';
import { CRUMB_SPOTS, FURNITURE, GAZE, HOLES, KINDS, PROP_SPOTS, RULES, SPEED, aimAt, blocked, gazeAngle, gazeFootprint, gazeLevel, inSight, lookAt, readCrumbs, readMice, readProps, settle, standable, underTable } from '../src/model';
import { route } from '../src/bot';
import { SOUTH, SPECS, game } from './harness';

const NORTH: Vec3 = [0, .95, -1.25], OPEN: [number, number] = [.2, .14];
/** Stand a hider somewhere, plain and still. */
const put = (hider: { x: number; z: number; speed: number }, x: number, z: number) => Object.assign(hider, { x, z, speed: 0 });

test('settings, held input and actions are validated', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 90, hiders: 3 }); assert.deepEqual(rules.validateSettings({ seconds: 45, hiders: 0 }), { seconds: 45, hiders: 0 });
  for (const bad of [null, [], { seconds: 30 }, { hiders: 5 }, { hiders: 1.5 }, { extra: 1 }]) assert.throws(() => rules.validateSettings(bad));
  const diagonal = rules.parseInput({ x: 1, y: 1 }); assert('stick' in diagonal && Math.abs(Math.hypot(diagonal.stick.x, diagonal.stick.y) - 1) < 1e-9, 'a diagonal is no faster'); assert.deepEqual(rules.parseInput({ x: .5, y: 0 }), { stick: { x: .5, y: 0 } });
  for (const bad of [null, { x: 2, y: 0 }, { x: 0 }, { x: 0, y: 0, z: 0 }, { x: NaN, y: 0 }, [1, 2, 3]]) assert.throws(() => rules.parseInput(bad));
  assert.deepEqual(rules.parseAction({ t: 'poke', turn: 2, id: 31 }), { t: 'poke', turn: 2, id: 31 }); assert.deepEqual(rules.parseAction({ t: 'disguise', turn: 1, on: true }), { t: 'disguise', turn: 1, on: true });
  for (const bad of [null, { t: 'poke', turn: 1 }, { t: 'poke', turn: 1, id: 1.5 }, { t: 'start' }, { t: 'squeak', turn: 1, id: 3 }, { t: 'disguise', turn: 1, on: 1 }, { t: 'win', turn: 1 }]) assert.throws(() => rules.parseAction(bad));
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset' }, true), { xr: 'headset', standIn: false }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, true));
  assert.throws(() => rules.validateStart!([{ id: 'a', name: 'A', color: '#fff' }], rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!(Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: 'P', color: '#fff', ...(i ? {} : { lobbyChoice: { xr: 'headset' } }) })), rules.validateSettings({})), /seats 8/);
});

test('the room is sound: spots are free floor, apart from each other, and a bot can walk between any of them and both holes', () => {
  for (const [x, z] of PROP_SPOTS) assert(standable(x, z, true, .05), `prop spot ${x},${z}`);
  for (const [x, z] of CRUMB_SPOTS) assert(standable(x, z, false), `crumb spot ${x},${z}`);
  for (const spots of [PROP_SPOTS, CRUMB_SPOTS]) for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert(Math.hypot(a[0] - b[0], a[1] - b[1]) >= .09, `${a} and ${b} are too close`);
  assert.equal(CRUMB_SPOTS.filter(([x, z]) => underTable(x, z)).length, 2);
  for (const [x, z] of [...PROP_SPOTS, ...CRUMB_SPOTS]) for (const hole of HOLES) {
    const path = route(x, z, hole.x, hole.z); assert(path.length > 1 && path.length < 80);
    for (const [i, point] of path.slice(0, -1).entries()) { assert(standable(point[0], point[1], false)); if (i) assert(Math.hypot(point[0] - path[i - 1][0], point[1] - path[i - 1][1]) < .06); }
  }
  assert.deepEqual(settle(-.2, -.5, false), [-.2, -.39 + .028], 'a mouse is pushed out of the sofa by the nearest side');
  assert.deepEqual(settle(-.06, -.05, false), [-.06, -.05], 'and walks under a table'); assert.notDeepEqual(settle(-.06, -.05, true), [-.06, -.05], 'which a disguise does not fit under');
  assert.deepEqual(settle(5, -5, false), [.572, -.572]);
});

test('sight is a clear line from the head: furniture hides, tables hide from above only, walls never do', () => {
  const piano = FURNITURE.find(item => item.kind === 'piano')!, behind: [number, number] = [-.38, piano.z0 - .06];
  assert.equal(inSight(SOUTH, ...behind, .04), false, 'behind the piano from the south'); assert.equal(inSight(NORTH, ...behind, .04), true, 'in the open from the north');
  assert.equal(inSight([-.38, 1.6, .6], ...behind, .04), true, 'and from right above it');
  assert.equal(inSight(SOUTH, -.06, -.05, .04), false, 'under the coffee table from standing'); assert.equal(inSight([.3, .1, .9], -.06, -.05, .04), true, 'a crouch sees under it'); assert.equal(inSight([0, .1, .9], -.06, -.05, .04), false, 'unless the ottoman is in the way');
  assert.equal(inSight([0, .3, 3], .3, .5, .04), true, 'the south wall is no obstacle'); assert.equal(blocked([0, 1, 1], .2, .012, .14), false);
  // The cone: 7° is watched, 11° warns.
  const head = { p: SOUTH, q: lookAt(SOUTH, [0, 0, 0]) };
  assert.equal(gazeLevel(head, 0, 0), 2); assert(gazeAngle(head, 0, 0) < .03); assert.equal(gazeLevel(head, .5, -.5), 0);
  const edge = Math.tan(GAZE.watch) * Math.hypot(.95, 1.25); assert.equal(gazeLevel(head, edge * .9, 0), 2); assert.equal(gazeLevel(head, edge * 1.25, 0), 1); assert.equal(gazeLevel(head, edge * 1.8, 0), 0);
  const pool = gazeFootprint(head); assert.equal(pool.length, 28);
  for (const [x, z] of pool) assert(Math.abs(gazeAngle(head, x, z) - GAZE.watch) < .02 && Math.hypot(x, z) < .45, 'the footprint is the rim of the cone on the floor');
  assert.equal(gazeFootprint({ p: SOUTH, q: lookAt(SOUTH, [0, 5, -5]) }).every(([x, z]) => Math.hypot(x - SOUTH[0], z - SOUTH[2]) <= 3.01), true, 'a gaze at the ceiling is cut off, not infinite');
});

test('aim is forgiving: the suspect nearest the ray within four degrees, and nothing when pointing at bare floor', () => {
  const suspects = [{ id: 1, x: 0, z: 0, tall: .07 }, { id: 2, x: .12, z: 0, tall: .07 }, { id: 3, x: -.4, z: .3, tall: .04 }];
  const ray = (x: number, z: number) => { const d = [x - SOUTH[0], .03 - SOUTH[1], z - SOUTH[2]], l = Math.hypot(...d); return { o: SOUTH, d: [d[0] / l, d[1] / l, d[2] / l] as Vec3 }; };
  assert.equal(aimAt(ray(.01, .01), suspects)?.id, 1); assert.equal(aimAt(ray(.07, 0), suspects)?.id, 2, 'the nearer of two'); assert.equal(aimAt(ray(-.36, .34), suspects)?.id, 3, 'a wobbly aim still lands');
  assert.equal(aimAt(ray(.45, -.45), suspects), null); assert.equal(aimAt(ray(0, 0), []), null);
});

test('seats: the glasses are a device, people rotate as seeker, computer mice fill the room, results list people', () => {
  const solo = game({ phones: 0 });
  assert.deepEqual(solo.state.cast.map(person => [person.id, person.bot]), [[SPECS, false], ['bot-1', true], ['bot-2', true], ['bot-3', true]]);
  assert.deepEqual(solo.state.turns.order, [SPECS]); assert.equal(solo.own(SPECS), null, 'the glasses have no private view');
  assert.equal(game({ phones: 0, settings: { hiders: 0 } }).state.cast.length, 2, 'a room is never without a mouse');
  const trio = game({ phones: 3 });
  assert.deepEqual([...trio.state.turns.order].sort(), ['p0', 'p1', 'p2']); assert.equal(trio.state.headset, SPECS);
  assert.deepEqual(trio.state.cast.map(person => person.id), ['p0', 'p1', 'p2', 'bot-1'], 'two people hide, one bot makes three');
  assert.equal(game({ phones: 8 }).state.cast.length, 8, 'eight phones need no bots'); assert.equal(game({ phones: 2, settings: { hiders: 0 } }).state.cast.length, 2);
  trio.hunt();
  const wearer = trio.view().wearer!; assert.equal(wearer, trio.state.turns.order[0]);
  assert.deepEqual(trio.state.hiders.map(hider => hider.person.id).sort(), ['bot-1', 'p0', 'p1', 'p2'].filter(id => id !== wearer).sort(), 'the wearer does not hide');
  assert.deepEqual(trio.view().cast.map(person => person.role), trio.state.cast.map(person => person.id === wearer ? 'seek' : 'hide'));
  assert.deepEqual(rules.outcome(trio.state).rows.map(row => row.playerId).sort(), ['p0', 'p1', 'p2'], 'no row for the glasses or a bot'); assert.equal(rules.outcome(trio.state).complete, false);
  // The platform's contract test creates a round with no lobby choices at all: its first seat stands for the glasses, and the room waits.
  const bare = game({ phones: 9, headset: false }); bare.advance(5000); assert.equal(bare.state.turns.phase, 'handoff'); assert.equal(bare.state.headset, 'p0'); assert.equal(bare.state.turns.order.length, 8);
});

test('a whole evening: handoff, bell, hide, hunt, recap, the next wearer, finale, results', () => {
  const g = game({ phones: 2, settings: { seconds: 45 } }), [first, second] = g.state.turns.order;
  g.advance(3000); assert.equal(g.view().phase, 'handoff', 'waits for the glasses'); assert.equal(g.view().wearer, first); assert.equal(g.own(first)!.role, 'seek'); assert.equal(g.own(second)!.role, 'hide');
  g.look(SOUTH, [0, 0, 0], false); g.advance(2000); assert.equal(g.state.turns.phase, 'handoff', 'in the room but not on a head');
  g.look(SOUTH); g.advance(700); assert.equal(g.state.turns.phase, 'ready');
  g.look([.3, 1, 1], [0, 0, -5]); g.advance(5000); assert.equal(g.state.turns.phase, 'ready', 'no stray pinch or glance starts a turn');
  g.refuses(second, { t: 'start', turn: 1 }, /not ready/); g.refuses(SPECS, { t: 'start', turn: 2 }, /turn is over/);
  g.act(first, { t: 'start', turn: 1 }); assert.equal(g.state.turns.phase, 'live', 'the wearer’s own phone can ring the bell'); g.refuses(SPECS, { t: 'start', turn: 1 }, /not ready/);
  assert.equal(g.view().sub, 'hide'); assert.equal(g.state.hiders.length, 3); assert.equal(g.state.props.length, 9); assert.equal(g.state.crumbs.length, RULES.crumbs);
  assert(g.view().hide > 6900); assert.equal(g.view().left, 45000); g.refuses(SPECS, { t: 'poke', turn: 1, id: g.state.props[0].id }, /Nothing to poke yet/);
  g.advance(7100); assert.equal(g.view().sub, 'hunt'); assert.equal(g.view().fx.at(-1)!.t, 'hunt'); assert(g.view().props.length > 0, 'the room appears');
  g.until(() => g.state.turns.phase === 'recap'); assert(g.now - 1000 > 45000 + 7000 + 5000);
  const recap = g.view(); assert.equal(recap.sub, 'over'); assert.equal(recap.left, 0); assert.equal(readMice(recap.mice).length, 3, 'everyone is revealed'); assert.equal(readProps(recap.props).length, 9);
  assert.equal(g.hider(second).points >= RULES.points.survive, true, 'survivors are paid'); g.refuses(second, { t: 'squeak', turn: 1 }, /once the hunt is on/);
  g.advance(8100); assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().wearer, second); assert.equal(g.view().turn, 2); assert.deepEqual([g.view().sub, g.view().mice, g.view().props], ['wait', [], []]);
  g.refuses(SPECS, { t: 'start', turn: 1 }, /turn is over/);
  g.hunt(); assert.equal(g.own(second)!.role, 'seek'); assert.equal(g.own(first)!.me!.slot, g.hider(first).slot);
  g.until(() => g.state.turns.phase === 'finale'); assert.equal(g.view().wearer, null); assert.equal(rules.outcome(g.state).complete, false);
  g.advance(9100); const outcome = rules.outcome(g.state); assert.equal(outcome.complete, true); assert.equal(g.view().phase, 'done');
  assert.deepEqual(outcome.rows.map(row => row.rank), outcome.rows[0].score === outcome.rows[1].score ? [1, 1] : [1, 2]); assert(outcome.winners.includes(outcome.rows[0].playerId));
  const before = JSON.stringify(g.view()); g.advance(1000); assert.equal(JSON.stringify(g.view().cast), JSON.stringify(JSON.parse(before).cast), 'a finished game stays put');
});

test('the seeker’s screens list exactly what the head can see, and a pretend prop reads the same as a real one', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }), piano = FURNITURE.find(item => item.kind === 'piano')!; g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id; put(hider, -.38, piano.z0 - .06); g.advance(400);
  assert.equal(readMice(g.view().mice).length, 0, 'behind the piano: not sent'); assert.equal(g.own(id)!.me!.watch, 0); assert.equal(readMice(g.own(id)!.mice).length, 1, 'its own phone knows');
  assert(readProps(g.view().props).length < g.state.props.length || g.state.props.every(prop => inSight(SOUTH, prop.x, prop.z, .07)), 'real props behind furniture are held back too');
  g.look(NORTH); g.advance(100);
  const seen = readMice(g.view().mice); assert.deepEqual(seen.map(mouse => [mouse.slot, mouse.kind, mouse.caught]), [[hider.slot, -1, false]]); assert(Math.abs(seen[0].x - hider.x) < .001); assert.equal(g.own(id)!.me!.watch, 1);
  // Disguise: the kind of the nearest prop, a fresh id, and a row shaped like every other prop's.
  const mouseId = hider.id, nearest = [...g.state.props].sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0];
  g.act(id, { t: 'disguise', turn: 1, on: true }); g.advance(100);
  assert.equal(hider.kind, nearest.kind); assert.notEqual(hider.id, mouseId); assert.equal(readMice(g.view().mice).length, 0);
  const props = readProps(g.view().props), mine = props.find(prop => prop.id === hider.id)!;
  assert.deepEqual(Object.keys(mine), Object.keys(props.find(prop => prop.id !== hider.id)!)); assert.equal(g.view().props.length, props.length * 5); assert.equal(KINDS[mine.kind], KINDS[nearest.kind]);
  assert.deepEqual(props.map(prop => prop.id), props.map(prop => prop.id).sort((a, b) => a - b), 'sorted by random id, so order says nothing');
  assert(!JSON.stringify(g.view()).includes(id.toUpperCase()) && g.view().cast.find(person => person.id === id)!.slot === hider.slot);
  // It slides at a third of the pace, is stopped by tables, and vanishes from the list behind cover like anything else.
  const from = hider.z; g.stick(id, 0, -1); g.advance(330); assert(Math.abs(from - hider.z - SPEED.slide * .33) < .002); g.stick(id, 0, 0);
  g.look(SOUTH); g.advance(500); assert.equal(readProps(g.view().props).some(prop => prop.id === hider.id), false);
  g.act(id, { t: 'disguise', turn: 1, on: false }); put(hider, -.06, -.05); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /under a table/);
  g.stick(id, 1, 0); g.advance(330); assert(Math.abs(hider.x - (-.06 + SPEED.run * .33)) < .004, 'a plain mouse runs under the table');
});

test('freeze when watched: a stare at a moving mouse spots it, a still one or a quick sweep or cover is safe', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id, stare = () => g.look(SOUTH, [hider.x, 0, hider.z]);
  put(hider, ...OPEN); g.act(id, { t: 'disguise', turn: 1, on: true }); stare(); g.advance(3000);
  assert.equal(g.own(id)!.me!.watch, 3); assert.equal(hider.heat, 0); assert.equal(g.view().fx.some(item => item.t === 'spot'), false, 'still under the stare: just a teapot');
  // A sweep that crosses it for a third of a second while it slides is not enough, and the heat drains again.
  g.stick(id, 1, 0); stare(); g.advance(330); assert(g.own(id)!.me!.heat > 30); g.look(SOUTH, [-.5, 0, -.5]); g.advance(700); assert.equal(hider.heat, 0); assert.equal(g.own(id)!.me!.watch, 1);
  // Sliding near the gaze warns the phone without heating.
  const off = Math.tan(9 * Math.PI / 180) * Math.hypot(SOUTH[1], SOUTH[2] - hider.z); g.look(SOUTH, [hider.x + off, 0, hider.z]); g.advance(66); assert.equal(g.own(id)!.me!.watch, 2); assert.equal(hider.heat, 0);
  // The stare follows the sliding teapot: spotted.
  g.hider(id).carry = true; const crumbs = g.state.crumbs.length;
  for (let i = 0; i < 24 && !g.view().fx.some(item => item.t === 'spot'); i++) { stare(); g.advance(33); }
  const spot = g.view().fx.find(item => item.t === 'spot')!; assert(spot, 'spotted within 0.8 s'); assert.equal(spot.slot, hider.slot); assert(Math.abs(spot.x - hider.x) < .01);
  assert.equal(hider.kind, -1, 'the disguise is off'); assert.equal(hider.carry, false); assert.equal(g.state.crumbs.length, crumbs + 1, 'and the crumb is on the floor');
  assert(g.own(id)!.me!.exposed > 2400); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /spotted/);
  // Exposed shows through furniture until it wears off.
  g.stick(id, 0, 0); const piano = FURNITURE.find(item => item.kind === 'piano')!; put(hider, -.38, piano.z0 - .06); g.look(SOUTH); g.advance(1000);
  assert.deepEqual(readMice(g.view().mice).map(mouse => [mouse.slot, mouse.exposed]), [[hider.slot, true]]); g.advance(2000); assert.equal(readMice(g.view().mice).length, 0);
  // Moving under the gaze but out of sight heats nothing.
  put(hider, -.46, piano.z0 - .06); g.stick(id, 1, 0); for (let i = 0; i < 12; i++) { g.look(SOUTH, [hider.x, 0, hider.z]); g.advance(33); } assert(hider.x > -.36); assert.equal(hider.heat, 0); assert.equal(g.view().fx.filter(item => item.t === 'spot').length, 1);
});

test('poking: a mouse is caught, a real prop costs time, and only what was shown can be poked', () => {
  const g = game({ phones: 3, settings: { hiders: 0, seconds: 90 } }); g.hunt();
  const [a, b] = g.state.hiders, seekerId = g.view().wearer!, score = () => g.state.cast.find(person => person.id === seekerId)!.score;
  put(a, ...OPEN); put(b, -.38, FURNITURE.find(item => item.kind === 'piano')!.z0 - .06); g.act(a.person.id, { t: 'disguise', turn: 1, on: true }); g.advance(600);
  g.refuses(a.person.id, { t: 'poke', turn: 1, id: a.id }, /Only the glasses/); g.refuses(SPECS, { t: 'poke', turn: 1, id: b.id }, /out of sight/); g.refuses(SPECS, { t: 'poke', turn: 1, id: 4999 }, /out of sight/);
  const left = g.view().left, real = g.state.props.find(prop => readProps(g.view().props).some(shown => shown.id === prop.id))!;
  g.act(SPECS, { t: 'poke', turn: 1, id: real.id });
  assert.equal(g.view().left, left - RULES.missMs, 'a wrong poke costs six seconds'); assert.deepEqual([g.view().fx.at(-1)!.t, g.view().fx.at(-1)!.kind], ['miss', real.kind]); assert.equal(score(), 0);
  g.refuses(SPECS, { t: 'poke', turn: 1, id: a.id }, /Too quick/); assert.equal(a.caught, false); g.advance(RULES.pokeMs);
  g.act(SPECS, { t: 'poke', turn: 1, id: a.id });
  assert.equal(a.caught, true); assert.equal(score(), RULES.points.catch); const fx = g.view().fx.at(-1)!; assert.deepEqual([fx.t, fx.slot, fx.kind], ['catch', a.slot, a.kind]);
  assert.equal(g.view().cast.find(person => person.id === a.person.id)!.caught, true); assert.equal(g.own(a.person.id)!.me!.caught, true);
  g.stick(a.person.id, 1, 0); const x = a.x; g.advance(700); assert.equal(a.x, x, 'caught is out for the turn'); g.refuses(a.person.id, { t: 'squeak', turn: 1 }, /hunt is on/); g.refuses(SPECS, { t: 'poke', turn: 1, id: a.id }, /out of sight/);
  // The last catch ends the turn at once with the sweep bonus; nobody is paid for surviving.
  g.look(NORTH); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: b.id });
  assert.equal(g.state.turns.phase, 'recap'); assert.equal(g.view().sub, 'over'); assert.equal(score(), RULES.points.catch * 2 + RULES.points.sweep); assert.equal(g.view().cast.find(person => person.id === seekerId)!.turn, score());
  assert.deepEqual(g.state.hiders.map(hider => hider.points), [0, 0]); assert(g.view().left > 60000, 'the clock stops where it was');
});

test('a wrong poke in the last seconds ends the turn', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 45 } }); g.hunt(); g.until(() => g.view().left < 5000);
  g.look(SOUTH, [0, 0, 0]); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: readProps(g.view().props)[0].id }); g.advance(66);
  assert.equal(g.state.turns.phase, 'recap'); assert.equal(g.hider(g.state.hiders[0].person.id).points, RULES.points.survive);
});

test('crumbs: carried to a hole for points, public, replaced, and dropped where a mouse is caught', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id, crumb = { ...g.state.crumbs[0] };
  assert.deepEqual(g.view().crumbs, [], 'hidden with the room during the hide'); g.advance(7100); assert.equal(readCrumbs(g.view().crumbs).length, RULES.crumbs);
  put(hider, crumb.x, crumb.z); g.advance(66); assert.equal(g.own(id)!.me!.carry, true); assert.equal(readCrumbs(g.view().crumbs).some(item => item.x === crumb.x && item.z === crumb.z), false, 'the seeker sees it go');
  const other = g.state.crumbs[0]; put(hider, other.x, other.z); g.advance(66); assert.equal(g.state.crumbs.includes(other), true, 'one at a time');
  g.advance(RULES.crumbMs); assert.equal(g.state.crumbs.length, RULES.crumbs - 1, 'the room holds five, counting the one being carried');
  put(hider, HOLES[1].x + .03, HOLES[1].z); g.advance(66); assert.equal(hider.carry, false); assert.equal(hider.points, RULES.points.crumb); assert.equal(g.own(id)!.me!.points, RULES.points.crumb);
  g.advance(RULES.crumbMs + 100); assert.equal(g.state.crumbs.length, RULES.crumbs);
  const next = g.state.crumbs[0]; put(hider, next.x, next.z); g.advance(66); put(hider, ...OPEN); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: hider.id });
  assert.equal(g.state.crumbs.some(item => item.x === OPEN[0] && item.z === OPEN[1]), true); assert.equal(hider.points, RULES.points.crumb);
});

test('squeaks pay more the bolder they are, are blurred for the seeker, and need a breath between', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 120 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id; g.refuses(id, { t: 'squeak', turn: 1 }, /once the hunt is on/); g.advance(7100);
  const squeak = (tier: number) => { g.advance(RULES.squeakMs + 33); const before = hider.points; g.act(id, { t: 'squeak', turn: 1 }); const fx = g.view().fx.at(-1)!; assert.deepEqual([fx.t, fx.tier, fx.slot], ['squeak', tier, undefined]); assert.equal(hider.points - before, RULES.points.squeak[tier]); return fx; };
  put(hider, -.38, FURNITURE.find(item => item.kind === 'piano')!.z0 - .06); squeak(0);
  g.refuses(id, { t: 'squeak', turn: 1 }, /breath/); assert(g.own(id)!.me!.squeak > 6000);
  put(hider, ...OPEN); g.look(SOUTH, [-.4, 0, -.4]); squeak(1); g.look(SOUTH, [OPEN[0], 0, OPEN[1]]);
  const blurred = Array.from({ length: 9 }, () => squeak(2)), far = blurred.map(fx => Math.hypot(fx.x - OPEN[0], fx.z - OPEN[1]));
  assert(far.every(d => d <= RULES.blur + .001) && far.some(d => d > .02) && new Set(far.map(d => d.toFixed(3))).size > 5, 'near the mouse but not on it');
  assert.equal(hider.heat, 0, 'squeaking is not moving');
});

test('a dropped headset pauses the room and gives the time back', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt(); g.advance(5000);
  const [hider] = g.state.hiders, id = hider.person.id; g.stick(id, 1, 0); g.look(null); g.advance(3000);
  assert.equal(g.view().phase, 'paused'); assert.equal(g.view().pose, null); const left = g.view().left, x = hider.x; g.advance(10000); assert.equal(g.view().left, left); assert.equal(hider.x, x, 'nobody moves while paused');
  assert.deepEqual(g.view().mice, [], 'no head, no sight');
  g.look(SOUTH); g.advance(1000); assert.equal(g.view().phase, 'live'); assert(Math.abs(g.view().left - left) < 500); g.stick(id, -1, 0); g.advance(300); assert(hider.x < x);
  rules.onPresenceChange(g.state, SPECS, false, g.now); g.advance(3000); assert.equal(g.view().phase, 'paused', 'a disconnected seat counts as off even if input lingers');
  rules.onPresenceChange(g.state, id, false, g.now); rules.onPresenceChange(g.state, SPECS, true, g.now); g.advance(1500); assert.equal(g.view().phase, 'live'); const stopped = hider.x; g.advance(500); assert.equal(hider.x, stopped, 'a disconnected phone’s mouse stands still');
});

test('computer mice play a whole solo turn: they stay on the floor, earn crumbs unwatched, hide from a stare, and nothing unseen is sent', () => {
  const idle = game({ phones: 0, seed: 11 }); idle.start(); idle.look([0, 1.6, 3], [0, 5, 9]);
  idle.until(() => idle.state.turns.phase === 'recap'); assert(idle.state.hiders.reduce((sum, hider) => sum + hider.points, 0) >= 3 * RULES.points.survive + 6 * RULES.points.crumb, 'unwatched bots carry crumbs home');
  for (const seed of [3, 5, 8]) {
    const g = game({ phones: 0, seed }); g.start(); let spots = 0, disguised = 0, ticks = 0;
    // A seeker who walks a circle around the room, sweeping the gaze across the floor.
    g.until(() => {
      const t = g.now / 1000, head: Vec3 = [Math.sin(t / 7) * 1.3, .5 + .4 * Math.sin(t / 3), Math.cos(t / 7) * 1.3]; g.look(head, [Math.sin(t * 1.1) * .45, 0, Math.cos(t * .7) * .45]);
      for (const hider of g.state.hiders) { assert(standable(hider.x, hider.z, hider.kind >= 0, .0279), `bot at ${hider.x},${hider.z}`); if (g.state.sub === 'hunt') { ticks++; if (hider.kind >= 0) disguised++; } }
      spots = Math.max(spots, g.view().fx.filter(item => item.t === 'spot').length);
      return g.state.turns.phase === 'recap';
    });
    assert(disguised / ticks > .3 && disguised / ticks < .98, `bots disguise in sight and run in cover (${(disguised / ticks).toFixed(2)})`);
    assert(g.state.hiders.reduce((sum, hider) => sum + hider.points, 0) >= 3 * RULES.points.survive, 'and still score');
  }
});
