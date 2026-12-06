import assert from 'node:assert/strict';
import test from 'node:test';
import { restPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules } from '../src/server';
import { Group, Vector3 } from 'three';
import { CRUMB_SPOTS, DOORS, FURNITURE, GADGETS, GAZE, HOLES, HX, HZ, KINDS, PROP_SPOTS, RATTLE, RATTLES, ROOMS, RULES, SCALE, SPEED, aimAt, framePlace, gazeAngle, gazeFootprint, gazeLevel, inSight, lookAt, onHouse, pull, readCrumbs, readDust, readMice, readProps, roomAt, scalePose, settle, standable, turnStick, twoHands, underTable, type Hold } from '../src/model';
import { route } from '../src/bot';
import { NORTH, SOUTH, SPECS, game, type Game } from './harness';

/** In the garden, open to a head in the south; in the hallway, behind the wall from there; under the nursery's play tent. */
const OPEN: [number, number] = [1.3, .5], HIDDEN: [number, number] = [0, .1], TENT: [number, number] = [-.2, .72];
const tent = FURNITURE.findIndex(item => item.kind === 'tent');
/** Stand a hider somewhere, plain and still. */
const put = (hider: { x: number; z: number; speed: number }, x: number, z: number) => Object.assign(hider, { x, z, speed: 0 });
const fxOf = (g: Game, t: string) => g.view().fx.filter(item => item.t === t);

test('settings, held input and actions are validated', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 90, hiders: 4 }); assert.deepEqual(rules.validateSettings({ seconds: 150, hiders: 6 }), { seconds: 150, hiders: 6 });
  for (const bad of [null, [], { seconds: 30 }, { hiders: 7 }, { hiders: 1.5 }, { extra: 1 }]) assert.throws(() => rules.validateSettings(bad));
  const diagonal = rules.parseInput({ x: 1, y: 1 }); assert('stick' in diagonal && Math.abs(Math.hypot(diagonal.stick.x, diagonal.stick.y) - 1) < 1e-9, 'a diagonal is no faster'); assert.deepEqual(rules.parseInput({ x: .5, y: 0 }), { stick: { x: .5, y: 0 } });
  for (const bad of [null, { x: 2, y: 0 }, { x: 0 }, { x: 0, y: 0, z: 0 }, { x: NaN, y: 0 }, [1, 2, 3], { pose: [1, 2, 3], scale: .5 }]) assert.throws(() => rules.parseInput(bad));
  // A phone turns its stick by its camera's heading. A full push, rounded to thousandths as the pad sends it, must stay a legal stick: turned bare it can pass 1.
  assert(.209 * Math.cos(-1.36) - .978 * Math.sin(-1.36) > 1); const turned = rules.parseInput(turnStick({ x: .209, y: -.978 }, -1.36)); assert('stick' in turned && turned.stick.x > .9999 && turned.stick.x <= 1, 'clamped, it is a full push east');
  for (let yaw = -4; yaw <= 4; yaw += .013) for (let push = 0; push < 6.3; push += .05) rules.parseInput(turnStick({ x: Math.round(Math.cos(push) * 1000) / 1000, y: Math.round(Math.sin(push) * 1000) / 1000 }, yaw));
  const west = turnStick({ x: 0, y: -1 }, Math.PI / 2); assert(Math.abs(west.x + 1) < 1e-9 && Math.abs(west.y) < 1e-9, 'a camera east of the mouse looks west: up the screen runs west');
  // The glasses hold a pose and the size they show the house at; a bare pose is life size.
  const g = game(); g.look(SOUTH, [0, 0, 0], true, .64); g.advance(66); assert.equal(g.view().scale, 640); assert.deepEqual(g.view().pose!.slice(2, 5), [0, 2400, 2600]);
  const packed = g.view().pose!; assert.equal((rules.parseInput(packed) as { scale: number }).scale, 1);
  for (const scale of [0, .1, 1.5, NaN, '1']) assert.throws(() => rules.parseInput({ pose: packed, scale }), /Invalid scale/); assert.throws(() => rules.parseInput({ pose: packed, scale: .5, extra: 1 }));
  assert.deepEqual(rules.parseAction({ t: 'poke', turn: 2, id: 31 }), { t: 'poke', turn: 2, id: 31 }); assert.deepEqual(rules.parseAction({ t: 'disguise', turn: 1, on: true }), { t: 'disguise', turn: 1, on: true });
  for (const bad of [null, { t: 'poke', turn: 1 }, { t: 'poke', turn: 1, id: 1.5 }, { t: 'start' }, { t: 'squeak', turn: 1, id: 3 }, { t: 'disguise', turn: 1, on: 1 }, { t: 'win', turn: 1 }]) assert.throws(() => rules.parseAction(bad));
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset' }, true), { xr: 'headset', standIn: false }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, true));
  assert.throws(() => rules.validateStart!([{ id: 'a', name: 'A', color: '#fff' }], rules.validateSettings({})), /No glasses yet/);
  const seats = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: 'P', color: '#fff', ...(i ? {} : { lobbyChoice: { xr: 'headset' } }) }));
  rules.validateStart!(seats(11), rules.validateSettings({})); assert.throws(() => rules.validateStart!(seats(12), rules.validateSettings({})), /seats 10/);
});

test('a pose is turned into the house’s measure by its size: positions scale, directions do not', () => {
  const pose = { ...restPose(), head: { p: [.2, 1.1, .9] as Vec3, q: lookAt([.2, 1.1, .9], [0, 0, 0]) }, ray: { o: [.3, .9, .7] as Vec3, d: [0, -.6, -.8] as Vec3 }, hands: { right: [.3, .9, .7] as Vec3 }, palms: { right: [.3, .85, .75] as Vec3 } }, big = scalePose(pose, 1 / .45);
  assert.deepEqual(big.head.p.map(n => +n.toFixed(3)), [.444, 2.444, 2]); assert.deepEqual(big.head.q, pose.head.q); assert.deepEqual(big.ray.d, pose.ray.d); assert.deepEqual(big.hands!.right!.map(n => +n.toFixed(3)), [.667, 2, 1.556]); assert.equal(big.hands!.left, undefined);
  // The gaze lands on the same spot of the house whatever the size.
  assert(gazeAngle(big.head, 0, 0) < .02); assert.equal(scalePose(restPose(), 2).hands, undefined);
});

test('holding the house: a slide, a turn and a resize keep the held point under the hands, and the head is judged in the house’s own frame', () => {
  // The scene's own graph: an unscaled frame on the stage with the scaled house inside it. The glasses send their pose in that frame, divided by the size.
  const frame = new Group(), house = new Group(); frame.add(house);
  const stand = (hold: Hold) => { const [x, z, turn] = framePlace(hold); frame.position.set(x, 0, z); frame.rotation.set(0, turn, 0); house.scale.setScalar(hold.scale); frame.updateMatrixWorld(true); };
  const onStage = (hold: Hold, x: number, z: number) => { stand(hold); return house.localToWorld(new Vector3(x, 0, z)); }, close = (a: number, b: number, what: string) => assert(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`);
  for (const hold of [{ x: 0, z: 0, yaw: 0, scale: SCALE.start }, { x: 1.2, z: -.7, yaw: .9, scale: .64 }, { x: -2, z: 1.4, yaw: -2.3, scale: .3 }]) {
    // The house point at the stage's middle is the held one, and a stage point reads back as the house point drawn there.
    const middle = onStage(hold, hold.x, hold.z); close(middle.x, 0, 'middle x'); close(middle.z, 0, 'middle z');
    const drawn = onStage(hold, .7, -1.1), [x, z] = onHouse(hold, drawn.x, drawn.z); close(x, .7, 'x'); close(z, -1.1, 'z');
    // A head somewhere in the room: its place in the frame, divided by the size, is the same house point straight above.
    const head = new Vector3(.4, 1.15, 1.3), sent = frame.worldToLocal(head.clone()).divideScalar(hold.scale), [hx, hz] = onHouse(hold, head.x, head.z); close(sent.x, hx, 'head x'); close(sent.z, hz, 'head z'); close(sent.y, 1.15 / hold.scale, 'head height');
    // One hand: the floor point pinched follows the hand.
    const slid = { ...hold }, held = onHouse(slid, .2, .3); pull(slid, held, .05, .45); const under = onStage(slid, ...held); if (Math.abs(slid.x) < HX && Math.abs(slid.z) < HZ) { close(under.x, .05, 'slid x'); close(under.z, .45, 'slid z'); }
    // Two hands: 25 cm apart, then 40 cm apart, turned a third of a radian and moved. The point between them stays between them.
    const two = { ...hold, x: 0, z: 0, scale: .45 }, grip = { held: onHouse(two, .1, .2), wide: .25, turn: 0, yaw: two.yaw, scale: two.scale }, tick = onStage(two, grip.held[0] + .1, grip.held[1]).sub(onStage(two, ...grip.held));
    twoHands(two, grip, [.15, .1], .4, .33); const between = onStage(two, ...grip.held), tock = onStage(two, grip.held[0] + .1, grip.held[1]).sub(between);
    close(between.x, .15, 'between x'); close(between.z, .1, 'between z'); close(two.scale, .45 * .4 / .25, 'size'); close(tock.length() / tick.length(), 1.6, 'drawn size');
    close(Math.atan2(Math.sin(Math.atan2(-tock.z, tock.x) - Math.atan2(-tick.z, tick.x) - .33), 1), 0, 'the house turns the way the hands do');
  }
  // The house cannot be slid off the stage, or made smaller or larger than a wearer can use.
  const far = { x: 0, z: 0, yaw: 0, scale: .45 }; pull(far, [0, 0], 9, -9); assert.deepEqual([far.x, far.z], [-HX, HZ]);
  twoHands(far, { held: [0, 0], wide: .1, turn: 0, yaw: 0, scale: .45 }, [0, 0], 5, 0); assert.equal(far.scale, SCALE.max); twoHands(far, { held: [0, 0], wide: 1, turn: 0, yaw: 0, scale: .45 }, [0, 0], .01, 0); assert.equal(far.scale, SCALE.min);
});
test('the house is sound: seven rooms over eight times the old floor, every spot free floor, every room joined by doorways', () => {
  assert(HX * 2 * HZ * 2 / 1.44 >= 8); assert.equal(ROOMS.length, 7); assert.equal(DOORS.length, 10); assert.equal(HOLES.length, 5); assert.equal(GADGETS.length, ROOMS.length);
  for (const [room, spots] of PROP_SPOTS.entries()) { assert(spots.length >= 6); for (const [x, z] of spots) { assert(standable(x, z, true, .05), `prop spot ${x},${z}`); assert.equal(roomAt(x, z), room, `prop spot ${x},${z} is in the ${ROOMS[room].name}`); } }
  for (const [x, z] of CRUMB_SPOTS) assert(standable(x, z, false), `crumb spot ${x},${z}`);
  for (const room of ROOMS.keys()) assert(CRUMB_SPOTS.filter(([x, z]) => roomAt(x, z) === room).length >= 3, `crumbs in the ${ROOMS[room].name}`);
  for (const spots of [PROP_SPOTS.flat(), CRUMB_SPOTS]) for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert(Math.hypot(a[0] - b[0], a[1] - b[1]) >= .09, `${a} and ${b} are too close`);
  assert(CRUMB_SPOTS.filter(([x, z]) => underTable(x, z)).length >= 5, 'a good few crumbs are under tables and beds');
  for (const [i, gadget] of GADGETS.entries()) { assert(standable(gadget.x, gadget.z, false), gadget.name); assert.equal(roomAt(gadget.x, gadget.z), i); assert(CRUMB_SPOTS.every(([x, z]) => Math.hypot(x - gadget.x, z - gadget.z) > .1)); }
  for (const door of DOORS) {
    const [dx, dz] = door.along === 'x' ? [0, .08] : [.08, 0]; assert(standable(door.x, door.z, true), 'a disguise fits through a doorway');
    assert(standable(door.x + dx, door.z + dz, false) && standable(door.x - dx, door.z - dz, false) && roomAt(door.x + dx, door.z + dz) !== roomAt(door.x - dx, door.z - dz), `doorway at ${door.x},${door.z}`);
  }
  // From every spot a mouse can walk to every hole, a step at a time, on free floor.
  for (const [x, z] of [...PROP_SPOTS.flat(), ...CRUMB_SPOTS, ...GADGETS.map(gadget => [gadget.x, gadget.z] as const)]) for (const hole of HOLES) {
    const path = route(x, z, hole.x, hole.z); assert(path.length > 1 && path.length < 260 && Math.hypot(path.at(-2)![0] - hole.x, path.at(-2)![1] - hole.z) < RULES.drop, `${x},${z} to the hole at ${hole.x},${hole.z}`);
    for (const [i, point] of path.slice(0, -1).entries()) { assert(standable(point[0], point[1], false)); if (i) assert(Math.hypot(point[0] - path[i - 1][0], point[1] - path[i - 1][1]) < .06); }
  }
  assert.deepEqual(settle(-.1, -1.33, false), [-.1, -1.27 + .028], 'a mouse is pushed out of the sofa by the nearest side');
  assert.deepEqual(settle(...TENT, false), TENT, 'and walks under the play tent'); assert.notDeepEqual(settle(...TENT, true), TENT, 'which a disguise does not fit under');
  const near = (a: readonly number[], b: readonly number[]) => a.every((n, i) => Math.abs(n - b[i]) < 1e-9);
  assert(near(settle(9, -9, false), [HX - .048, -HZ + .048])); assert(near([Math.abs(settle(.6, -.25, false)[1] + .25)], [.048]), 'a wall is solid away from its doorways'); assert(near(settle(.05, -.25, false), [.05, -.25]), 'and open at them');
});

test('sight is a clear line from the head: walls hide what is behind them, doorways and a fence do not, tables hide from above only', () => {
  assert.equal(inSight(SOUTH, ...HIDDEN, .055), false, 'the hallway behind its wall, from the south'); assert.equal(inSight(NORTH, ...HIDDEN, .055), true, 'and over the far wall from the north');
  assert.equal(inSight(SOUTH, -.25, .1, .055), true, 'through the nursery doorway'); assert.equal(inSight([0, 6, .1], ...HIDDEN, .055), true, 'from right above');
  // Down at mouse height in the hallway: the parlour through its doorway and nothing either side of it.
  assert.equal(inSight([.05, .1, .1], .05, -.6, .055), true); assert.equal(inSight([.05, .1, .1], .45, -.6, .055), false);
  assert.equal(inSight(SOUTH, ...TENT, .055), false, 'under the tent from above'); assert.equal(inSight([-.2, .04, 1.4], ...TENT, .055), true, 'a head on the floor sees under it');
  assert.equal(inSight([3, .3, 1], 1.45, 1, .055), true, 'over the garden fence'); assert.equal(inSight([3, .3, -.6], 1.45, -.6, .055), false, 'but not through a wall of the same room height');
  // The gaze: a cone of 7° (11° warns) whose pool on the floor stops growing at 30 cm, so standing back does not watch a whole room.
  const far = { p: SOUTH, q: lookAt(SOUTH, [OPEN[0], 0, OPEN[1]]) }, near = { p: [1.3, 1.2, .9] as Vec3, q: lookAt([1.3, 1.2, .9], [OPEN[0], 0, OPEN[1]]) };
  assert.deepEqual([0, .28, .4, .6].map(off => gazeLevel(far, OPEN[0] + off, OPEN[1])), [2, 2, 1, 0]); assert.deepEqual([0, .12, .2, .3].map(off => gazeLevel(near, OPEN[0] + off, OPEN[1])), [2, 2, 1, 0]);
  for (const head of [far, near]) {
    const pool = gazeFootprint(head), wide = Math.min(GAZE.watch, Math.atan(GAZE.pool / Math.hypot(OPEN[0] - head.p[0], head.p[1], OPEN[1] - head.p[2]))); assert.equal(pool.length, 28);
    for (const [x, z] of pool) assert(Math.abs(gazeAngle(head, x, z) - wide) < .02 && Math.hypot(x - OPEN[0], z - OPEN[1]) < .6, 'the footprint is the rim of the pool on the floor');
    assert(gazeFootprint(head, true).every(([x, z]) => gazeLevel(head, x, z) < 2));
  }
  assert.deepEqual(gazeFootprint({ p: SOUTH, q: lookAt(SOUTH, [0, 5, -5]) }), [], 'a gaze at the ceiling has no pool');
});

test('aim is forgiving: the suspect nearest the ray, a table only when the ray is on it, and nothing at bare floor', () => {
  const suspects = [{ id: 1, x: 1.3, z: .5, tall: .09 }, { id: 2, x: 1.5, z: .5, tall: .09 }, { id: 3, x: .6, z: 1, tall: .055 }], table = RATTLES.find(item => item.id === RATTLE + FURNITURE.findIndex(box => box.kind === 'table' && box.x0 > 1))!;
  const ray = (x: number, z: number) => { const d = [x - SOUTH[0], .03 - SOUTH[1], z - SOUTH[2]], l = Math.hypot(...d); return { o: SOUTH, d: [d[0] / l, d[1] / l, d[2] / l] as Vec3 }; };
  assert.equal(aimAt(ray(1.32, .51), suspects)?.id, 1); assert.equal(aimAt(ray(1.42, .5), suspects)?.id, 2, 'the nearer of two'); assert.equal(aimAt(ray(.66, 1.06), suspects)?.id, 3, 'a wobbly aim still lands');
  assert.equal(aimAt(ray(.2, -.3), suspects), null); assert.equal(aimAt(ray(0, 0), []), null);
  assert.equal(RATTLES.length, FURNITURE.filter(box => box.y0 > 0 && box.y0 < .15).length); assert(RATTLES.length >= 10);
  assert.equal(aimAt(ray(table.x, table.z), [...suspects, ...RATTLES])?.id, table.id, 'on the garden table'); assert.equal(aimAt(ray(table.x, table.z), [...suspects, { id: 4, x: table.x + .05, z: table.z, tall: .09 }, ...RATTLES])?.id, 4, 'a prop by the table wins');
  assert.equal(aimAt(ray(table.x + .3, table.z + .3), RATTLES), null, 'beside the table is not on it');
});

test('seats: the glasses are a device, people rotate as seeker, computer mice fill the house, results list people', () => {
  const solo = game({ phones: 0 });
  assert.deepEqual(solo.state.cast.map(person => [person.id, person.bot]), [[SPECS, false], ['bot-1', true], ['bot-2', true], ['bot-3', true], ['bot-4', true]]);
  assert.deepEqual(solo.state.turns.order, [SPECS]); assert.equal(solo.own(SPECS), null, 'the glasses have no private view');
  assert.equal(game({ phones: 0, settings: { hiders: 0 } }).state.cast.length, 2, 'a house is never without a mouse');
  const trio = game({ phones: 3 });
  assert.deepEqual([...trio.state.turns.order].sort(), ['p0', 'p1', 'p2']); assert.equal(trio.state.headset, SPECS);
  assert.deepEqual(trio.state.cast.map(person => person.id), ['p0', 'p1', 'p2', 'bot-1', 'bot-2'], 'two people hide, two bots make four');
  assert.equal(game({ phones: 10 }).state.cast.length, 10, 'ten phones need no bots'); assert.equal(game({ phones: 2, settings: { hiders: 0 } }).state.cast.length, 2); assert.equal(game({ phones: 2, settings: { hiders: 6 } }).state.cast.length, 7);
  trio.hunt();
  const wearer = trio.view().wearer!; assert.equal(wearer, trio.state.turns.order[0]);
  assert.deepEqual(trio.state.hiders.map(hider => hider.person.id).sort(), ['bot-1', 'bot-2', 'p0', 'p1', 'p2'].filter(id => id !== wearer).sort(), 'the wearer does not hide');
  assert.deepEqual(trio.view().cast.map(person => person.role), trio.state.cast.map(person => person.id === wearer ? 'seek' : 'hide'));
  assert.deepEqual(rules.outcome(trio.state).rows.map(row => row.playerId).sort(), ['p0', 'p1', 'p2'], 'no row for the glasses or a bot'); assert.equal(rules.outcome(trio.state).complete, false);
  // The platform's contract test creates a round with no lobby choices at all: its first seat stands for the glasses, and the room waits.
  const bare = game({ phones: 11, headset: false }); bare.advance(5000); assert.equal(bare.state.turns.phase, 'handoff'); assert.equal(bare.state.headset, 'p0'); assert.equal(bare.state.turns.order.length, 10);
});

test('the largest house: ten phones hide nine mice from five holes, all on free floor and apart', () => {
  const g = game({ phones: 10, settings: { seconds: 45 } }); g.start(); assert.equal(g.state.hiders.length, 9);
  for (const [i, a] of g.state.hiders.entries()) { assert(standable(a.x, a.z, false, .0279)); for (const b of g.state.hiders.slice(i + 1)) assert(Math.hypot(a.x - b.x, a.z - b.z) > .05); }
  for (const hider of g.state.hiders) g.stick(hider.person.id, Math.sin(hider.slot), Math.cos(hider.slot));
  g.until(() => g.state.turns.phase === 'recap'); assert.equal(readMice(g.view().mice).length, 9); assert(JSON.stringify(g.view()).length < 6000, 'a full snapshot stays small');
});

test('a whole evening: handoff, start, hide, hunt, recap, the next wearer, finale, results', () => {
  const g = game({ phones: 2, settings: { seconds: 45 } }), [first, second] = g.state.turns.order;
  g.advance(3000); assert.equal(g.view().phase, 'handoff', 'waits for the glasses'); assert.equal(g.view().wearer, first); assert.equal(g.own(first)!.role, 'seek'); assert.equal(g.own(second)!.role, 'hide');
  g.look(SOUTH, [0, 0, 0], false); g.advance(2000); assert.equal(g.state.turns.phase, 'handoff', 'in the room but not on a head');
  g.look(SOUTH); g.advance(700); assert.equal(g.state.turns.phase, 'ready');
  g.look([.3, 2, 2], [0, 0, -5]); g.advance(5000); assert.equal(g.state.turns.phase, 'ready', 'no stray pinch or glance starts a turn');
  g.refuses(second, { t: 'start', turn: 1 }, /not ready/); g.refuses(SPECS, { t: 'start', turn: 2 }, /turn is over/);
  g.act(first, { t: 'start', turn: 1 }); assert.equal(g.state.turns.phase, 'live', 'the wearer’s own phone can start the turn'); g.refuses(SPECS, { t: 'start', turn: 1 }, /not ready/);
  assert.equal(g.view().sub, 'hide'); assert.equal(g.state.hiders.length, 4); assert.equal(g.state.props.length, RULES.props); assert.equal(g.state.crumbs.length, RULES.crumbs);
  for (const room of ROOMS.keys()) assert(g.state.props.filter(prop => roomAt(prop.x, prop.z) === room && ROOMS[room].kinds.includes(prop.kind)).length >= 3, `${ROOMS[room].name} has its own props`);
  assert(g.view().hide > RULES.hideMs - 100); assert.equal(g.view().left, 45000); g.refuses(SPECS, { t: 'poke', turn: 1, id: g.state.props[0].id }, /Nothing to poke yet/);
  g.advance(RULES.hideMs + 100); assert.equal(g.view().sub, 'hunt'); assert.equal(fxOf(g, 'hunt').length, 1); assert(g.view().props.length > 0, 'the house appears');
  g.until(() => g.state.turns.phase === 'recap'); assert(g.now - 1000 > 45000 + RULES.hideMs + 5000);
  const recap = g.view(); assert.equal(recap.sub, 'over'); assert.equal(recap.left, 0); assert.equal(readMice(recap.mice).length, 4, 'everyone is revealed'); assert.equal(readProps(recap.props).length, RULES.props);
  assert.equal(g.hider(second).points >= RULES.points.survive, true, 'survivors are paid'); g.refuses(second, { t: 'squeak', turn: 1 }, /once the hunt is on/);
  g.advance(9100); assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().wearer, second); assert.equal(g.view().turn, 2); assert.deepEqual([g.view().sub, g.view().mice, g.view().props], ['wait', [], []]);
  g.refuses(SPECS, { t: 'start', turn: 1 }, /turn is over/);
  g.hunt(); assert.equal(g.own(second)!.role, 'seek'); assert.equal(g.own(first)!.me!.slot, g.hider(first).slot);
  g.until(() => g.state.turns.phase === 'finale'); assert.equal(g.view().wearer, null); assert.equal(rules.outcome(g.state).complete, false);
  g.advance(9100); const outcome = rules.outcome(g.state); assert.equal(outcome.complete, true); assert.equal(g.view().phase, 'done');
  assert.deepEqual(outcome.rows.map(row => row.rank), outcome.rows[0].score === outcome.rows[1].score ? [1, 1] : [1, 2]); assert(outcome.winners.includes(outcome.rows[0].playerId));
  const before = JSON.stringify(g.view()); g.advance(1000); assert.equal(JSON.stringify(g.view().cast), JSON.stringify(JSON.parse(before).cast), 'a finished game stays put');
});

test('the seeker’s screens list exactly what the head can see, through doorways too, and a pretend prop reads the same as a real one', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...HIDDEN); g.advance(400);
  assert.equal(readMice(g.view().mice).length, 0, 'behind the hallway wall: not sent'); assert.equal(g.own(id)!.me!.watch, 0); assert.equal(readMice(g.own(id)!.mice).length, 1, 'its own phone knows');
  assert(readProps(g.view().props).length < g.state.props.length, 'real props behind walls are held back too'); assert.equal(readProps(g.own(id)!.props).length, RULES.props); assert(readCrumbs(g.view().crumbs).length < readCrumbs(g.own(id)!.crumbs).length, 'and crumbs');
  // One step sideways puts it in line with a doorway.
  put(hider, -.25, .1); g.advance(66); assert.equal(readMice(g.view().mice).length, 1, 'seen through the doorway'); put(hider, ...HIDDEN); g.advance(66); assert.equal(readMice(g.view().mice).length, 0, 'and gone again on the next tick');
  // The wearer slides the house past: the same mouse, a head somewhere else in the house's frame.
  g.look(NORTH, [1.5, 0, -1]); g.advance(100);
  const seen = readMice(g.view().mice); assert.deepEqual(seen.map(mouse => [mouse.slot, mouse.kind, mouse.caught]), [[hider.slot, -1, false]]); assert(Math.abs(seen[0].x - hider.x) < .001); assert.equal(g.own(id)!.me!.watch, 1);
  // Disguise: the kind of the nearest prop in the same room, a fresh id, and a row shaped like every other prop's.
  g.look(SOUTH); put(hider, ...OPEN); g.advance(100);
  const mouseId = hider.id, nearest = g.state.props.filter(prop => roomAt(prop.x, prop.z) === 6).sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0];
  g.act(id, { t: 'disguise', turn: 1, on: true }); g.advance(100);
  assert.equal(hider.kind, nearest.kind); assert(ROOMS[6].kinds.includes(hider.kind), 'it belongs in the garden'); assert.notEqual(hider.id, mouseId); assert.equal(readMice(g.view().mice).length, 0);
  const props = readProps(g.view().props), mine = props.find(prop => prop.id === hider.id)!;
  assert.deepEqual(Object.keys(mine), Object.keys(props.find(prop => prop.id !== hider.id)!)); assert.equal(g.view().props.length, props.length * 5); assert.equal(KINDS[mine.kind], KINDS[nearest.kind]);
  assert.deepEqual(props.map(prop => prop.id), props.map(prop => prop.id).sort((a, b) => a - b), 'sorted by random id, so order says nothing');
  // It slides at a third of the pace, is stopped by tables, and vanishes from the list behind a wall like anything else.
  const from = hider.z; g.stick(id, 0, -1); g.advance(330); assert(Math.abs(from - hider.z - SPEED.slide * .33) < .002); g.stick(id, 0, 0);
  put(hider, ...HIDDEN); g.advance(100); assert.equal(readProps(g.view().props).some(prop => prop.id === hider.id), false);
  g.act(id, { t: 'disguise', turn: 1, on: false }); put(hider, ...TENT); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /under here/); assert.equal(g.own(id)!.me!.table, true);
  g.stick(id, 1, 0); g.advance(330); assert(Math.abs(hider.x - (TENT[0] + SPEED.run * .33)) < .004, 'a plain mouse runs under the tent');
});

test('freeze when watched: a stare at a moving mouse spots it, a still one or a quick sweep or cover is safe', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id, stare = () => g.look(SOUTH, [hider.x, 0, hider.z]);
  put(hider, ...OPEN); g.act(id, { t: 'disguise', turn: 1, on: true }); stare(); g.advance(3000);
  assert.equal(g.own(id)!.me!.watch, 3); assert.equal(hider.heat, 0); assert.equal(fxOf(g, 'spot').length, 0, 'still under the stare: just a watering can');
  // A sweep that crosses it for a third of a second while it slides is not enough, and the heat drains again.
  g.stick(id, 1, 0); stare(); g.advance(330); assert(g.own(id)!.me!.heat > 30); g.look(SOUTH, [-1.5, 0, 1]); g.advance(700); assert.equal(hider.heat, 0); assert.equal(g.own(id)!.me!.watch, 1);
  // Sliding near the gaze warns the phone without heating.
  g.look(SOUTH, [hider.x + .4, 0, hider.z]); g.advance(66); assert.equal(g.own(id)!.me!.watch, 2); assert.equal(hider.heat, 0);
  // The stare follows the sliding prop: spotted.
  g.hider(id).carry = true; const crumbs = g.state.crumbs.length;
  for (let i = 0; i < 24 && !fxOf(g, 'spot').length; i++) { stare(); g.advance(33); }
  const [spot] = fxOf(g, 'spot'); assert(spot, 'spotted within 0.8 s'); assert.equal(spot.slot, hider.slot); assert(Math.abs(spot.x - hider.x) < .01);
  assert.equal(hider.kind, -1, 'the disguise is off'); assert.equal(hider.carry, false); assert.equal(g.state.crumbs.length, crumbs + 1, 'and the crumb is on the floor');
  assert(g.own(id)!.me!.exposed > RULES.exposedMs - 200); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /spotted/); assert.equal(g.view().cast.find(person => person.id === g.view().wearer)!.turn, RULES.points.spot);
  // Exposed shows through walls until it wears off.
  g.stick(id, 0, 0); put(hider, ...HIDDEN); g.look(SOUTH); g.advance(1000);
  assert.deepEqual(readMice(g.view().mice).map(mouse => [mouse.slot, mouse.exposed]), [[hider.slot, true]]); g.advance(RULES.exposedMs - 800); assert.equal(readMice(g.view().mice).length, 0);
  // Moving under the gaze but out of sight heats nothing.
  g.stick(id, 1, 0); for (let i = 0; i < 12; i++) { g.look(SOUTH, [hider.x, 0, hider.z]); g.advance(33); } assert(hider.x > HIDDEN[0] + .1); assert.equal(hider.heat, 0); assert.equal(fxOf(g, 'spot').length, 1);
});

test('poking: a mouse is caught, a real prop costs time, and only what was shown can be poked', () => {
  const g = game({ phones: 3, settings: { hiders: 0, seconds: 90 } }); g.hunt();
  const [a, b] = g.state.hiders, seekerId = g.view().wearer!, score = () => g.state.cast.find(person => person.id === seekerId)!.score;
  put(a, ...OPEN); put(b, ...HIDDEN); g.act(a.person.id, { t: 'disguise', turn: 1, on: true }); g.advance(600);
  g.refuses(a.person.id, { t: 'poke', turn: 1, id: a.id }, /Only the glasses/); g.refuses(SPECS, { t: 'poke', turn: 1, id: b.id }, /out of sight/); g.refuses(SPECS, { t: 'poke', turn: 1, id: 4999 }, /out of sight/);
  const left = g.view().left, real = g.state.props.find(prop => readProps(g.view().props).some(shown => shown.id === prop.id))!;
  g.act(SPECS, { t: 'poke', turn: 1, id: real.id });
  assert.equal(g.view().left, left - RULES.missMs, 'a wrong poke costs time'); assert.deepEqual([g.view().fx.at(-1)!.t, g.view().fx.at(-1)!.kind], ['miss', real.kind]); assert.equal(score(), 0);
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

test('rattling a table, bed or bench spots whoever is under it; an empty one costs a little time', () => {
  const g = game({ phones: 3, settings: { hiders: 0 } }); g.hunt();
  const [a, b] = g.state.hiders, seekerId = g.view().wearer!; put(a, ...TENT); put(b, TENT[0] + .1, TENT[1] + .1); g.advance(RULES.graceMs + 100);
  assert.equal(readMice(g.view().mice).length, 0, 'nobody shows under the tent'); g.refuses(SPECS, { t: 'poke', turn: 1, id: a.id }, /out of sight/);
  g.refuses(SPECS, { t: 'poke', turn: 1, id: RATTLE + FURNITURE.findIndex(item => item.kind === 'sofa') }, /does not rattle/); g.refuses(SPECS, { t: 'poke', turn: 1, id: RATTLE + 400 }, /does not rattle/);
  const left = g.view().left; g.act(SPECS, { t: 'poke', turn: 1, id: RATTLE + tent }); g.advance(33);
  assert.deepEqual(fxOf(g, 'rattle').map(item => [item.kind, item.tier]), [[tent, 2]]); assert.equal(fxOf(g, 'spot').length, 2); assert(left - g.view().left < 200, 'a hit costs no time');
  assert.deepEqual(readMice(g.view().mice).map(mouse => mouse.exposed), [true, true], 'both show through the tent'); assert.equal(g.state.cast.find(person => person.id === seekerId)!.score, 2 * RULES.points.spot);
  g.advance(RULES.pokeMs); g.act(SPECS, { t: 'poke', turn: 1, id: a.id }); assert.equal(a.caught, true, 'and can be poked while they do');
  g.advance(RULES.pokeMs); const before = g.view().left; g.act(SPECS, { t: 'poke', turn: 1, id: RATTLE + FURNITURE.findIndex(item => item.kind === 'cot') });
  assert.equal(g.view().left, before - RULES.rattleMs); assert.equal(fxOf(g, 'rattle').at(-1)!.tier, 0);
});

test('a wrong poke in the last seconds ends the turn', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 45 } }); g.hunt(); g.until(() => g.view().left < 5000);
  g.look(SOUTH, [0, 0, 0]); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: readProps(g.view().props)[0].id }); g.advance(66);
  assert.equal(g.state.turns.phase, 'recap'); assert.equal(g.hider(g.state.hiders[0].person.id).points, RULES.points.survive);
});

test('crumbs: carried to any hole for points, replaced, shown to the seeker only in sight, and dropped where a mouse is caught', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id, crumb = { ...g.state.crumbs[0] }, mine = () => readCrumbs(g.own(id)!.crumbs);
  assert.deepEqual(g.view().crumbs, [], 'hidden with the house during the hide'); assert.equal(mine().length, RULES.crumbs);
  assert(RULES.hideMs >= 45000, 'at least 45 seconds to hide'); put(hider, crumb.x, crumb.z); g.advance(66); assert.equal(g.own(id)!.me!.carry, false, 'crumbs wait for the hunt'); put(hider, 0, 0); g.advance(RULES.hideMs + 100);
  put(hider, crumb.x, crumb.z); g.advance(66); assert.equal(g.own(id)!.me!.carry, true); assert.equal(mine().some(item => item.x === crumb.x && item.z === crumb.z), false);
  const other = g.state.crumbs[0]; put(hider, other.x + .2, other.z); put(hider, other.x, other.z); g.advance(66); assert.equal(g.state.crumbs.includes(other), true, 'one at a time');
  put(hider, ...OPEN); g.advance(RULES.crumbMs); assert.equal(g.state.crumbs.length, RULES.crumbs - 1, 'the house holds ten, counting the one being carried');
  for (const [i, hole] of HOLES.entries()) {
    hider.carry = true; put(hider, ...settle(hole.x + hole.nx * .04, hole.z + hole.nz * .04, false)); g.advance(66);
    assert.equal(hider.carry, false); assert.equal(hider.points, RULES.points.crumb * (i + 1)); assert.deepEqual([fxOf(g, 'home').at(-1)!.kind, fxOf(g, 'home').at(-1)!.x], [i, hole.x], 'the seeker hears which hole');
  }
  g.advance(RULES.crumbMs + 100); assert.equal(g.state.crumbs.length, RULES.crumbs);
  hider.carry = true; put(hider, ...OPEN); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: hider.id });
  assert.equal(g.state.crumbs.some(item => item.x === OPEN[0] && item.z === OPEN[1]), true); assert.equal(hider.points, RULES.points.crumb * HOLES.length);
});

test('leads: a running mouse swings doors and trails dust the seeker sees only in sight; a tiptoe or a disguise leaves neither', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }), AWAY: Vec3 = [1.5, 0, 1]; g.start(); g.look(SOUTH, AWAY);
  const [hider] = g.state.hiders, id = hider.person.id, cross = (push: number) => { put(hider, -.25, .1); g.stick(id, 0, push); g.until(() => hider.z > .42); g.stick(id, 0, 0); g.advance(1600); };
  cross(1); assert.equal(g.state.dust.length, 0, 'no leads before the hunt'); assert.equal(fxOf(g, 'door').length, 0); g.until(() => g.state.sub === 'hunt');
  put(hider, -.25, .1); g.stick(id, 0, 1); g.advance(200); assert.equal(g.own(id)!.me!.dusty, true); cross(1);
  const door = DOORS.findIndex(item => item.x === -.25 && item.z === .25); assert.deepEqual(fxOf(g, 'door').map(item => [item.kind, item.x, item.z]), [[door, -.25, .25]], 'the door is left swinging');
  assert(g.state.dust.length >= 3, 'and a trail of dust'); assert(g.state.dust.every(puff => Math.abs(puff.x + .25) < .01 && puff.z > .05 && puff.z < .45));
  const shown = readDust(g.view().dust); assert(shown.length >= 1 && shown.length <= g.state.dust.length && shown.every(puff => puff.age > 1 && puff.age < RULES.dustMs / 1000 + .2));
  // From the north the nursery's side of the wall is in shadow: the dust there is not sent (the harness checks every puff).
  g.look([0, .5, -2.6], AWAY); g.advance(100); assert(readDust(g.view().dust).length < g.state.dust.length); g.look(SOUTH, AWAY);
  g.advance(RULES.dustMs); assert.equal(g.state.dust.length, 0, 'dust settles'); assert.deepEqual(g.view().dust, []);
  cross(.6); assert.equal(g.own(id)!.me!.dusty, false); assert.equal(g.state.dust.length, 0, 'a tiptoe leaves no dust'); assert.equal(fxOf(g, 'door').length, 0, 'and does not swing the door');
  put(hider, -.25, .1); g.act(id, { t: 'disguise', turn: 1, on: true }); cross(1); assert.equal(g.state.dust.length + fxOf(g, 'door').length, 0, 'nor does a sliding disguise');
  // A mouse dithering in a doorway bangs it once, not thirty times a second.
  g.act(id, { t: 'disguise', turn: 1, on: false }); for (let i = 0; i < 12; i++) { put(hider, -.25, i % 2 ? .3 : .2); g.stick(id, 0, i % 2 ? -1 : 1); g.advance(330); } assert(fxOf(g, 'door').length <= 3 && fxOf(g, 'door').length >= 1);
});

test('gadgets: a mouse that steps up to one sets it off for points, once each a turn, with a bonus for all seven', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 150 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id; put(hider, GADGETS[0].x, GADGETS[0].z); g.advance(100); assert.equal(hider.done, 0, 'not during the hide'); g.until(() => g.state.sub === 'hunt');
  g.advance(66); assert.equal(hider.points, RULES.points.gadget); assert.deepEqual(fxOf(g, 'prank').map(item => [item.kind, item.x, item.z]), [[0, GADGETS[0].at[0], GADGETS[0].at[2]]], 'the seeker hears the kettle, where the kettle is');
  g.advance(500); assert.equal(hider.points, RULES.points.gadget, 'once'); assert.equal(g.own(id)!.me!.done, 1);
  for (const gadget of GADGETS.slice(1)) { put(hider, gadget.x + .03, gadget.z); g.advance(66); }
  assert.equal(g.own(id)!.me!.done, 127); assert.equal(hider.points, RULES.points.gadget * 7 + RULES.points.tour); assert.equal(fxOf(g, 'prank').length <= 7, true);
});

test('squeaks pay more the bolder they are, are blurred for the seeker, and need a breath between', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 150 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id; g.refuses(id, { t: 'squeak', turn: 1 }, /once the hunt is on/); g.advance(RULES.hideMs + 100);
  const squeak = (tier: number) => { g.advance(RULES.squeakMs + 33); const before = hider.points; g.act(id, { t: 'squeak', turn: 1 }); const fx = g.view().fx.at(-1)!; assert.deepEqual([fx.t, fx.tier, fx.slot], ['squeak', tier, undefined]); assert.equal(hider.points - before, RULES.points.squeak[tier]); return fx; };
  put(hider, ...HIDDEN); squeak(0);
  g.refuses(id, { t: 'squeak', turn: 1 }, /breath/); assert(g.own(id)!.me!.squeak > RULES.squeakMs - 1000);
  put(hider, ...OPEN); g.look(SOUTH, [-1.5, 0, 1]); squeak(1); g.look(SOUTH, [OPEN[0], 0, OPEN[1]]);
  const blurred = Array.from({ length: 9 }, () => squeak(2)), far = blurred.map(fx => Math.hypot(fx.x - OPEN[0], fx.z - OPEN[1]));
  assert(far.every(d => d <= RULES.blur + .001) && far.some(d => d > .03) && new Set(far.map(d => d.toFixed(3))).size > 5, 'near the mouse but not on it');
  assert.equal(hider.heat, 0, 'squeaking is not moving');
});

test('a dropped headset pauses the room and gives the time back', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt(); g.advance(5000);
  const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...OPEN); g.stick(id, 1, 0); g.look(null); g.advance(3000);
  assert.equal(g.view().phase, 'paused'); assert.equal(g.view().pose, null); const left = g.view().left, x = hider.x; g.advance(10000); assert.equal(g.view().left, left); assert.equal(hider.x, x, 'nobody moves while paused');
  assert.deepEqual([g.view().mice, g.view().props, g.view().dust], [[], [], []], 'no head, no sight');
  g.look(SOUTH); g.advance(1000); assert.equal(g.view().phase, 'live'); assert(Math.abs(g.view().left - left) < 500); g.stick(id, -1, 0); g.advance(300); assert(hider.x < x);
  rules.onPresenceChange(g.state, SPECS, false, g.now); g.advance(3000); assert.equal(g.view().phase, 'paused', 'a disconnected seat counts as off even if input lingers');
  rules.onPresenceChange(g.state, id, false, g.now); rules.onPresenceChange(g.state, SPECS, true, g.now); g.advance(1500); assert.equal(g.view().phase, 'live'); const stopped = hider.x; g.advance(500); assert.equal(hider.x, stopped, 'a disconnected phone’s mouse stands still');
});

test('computer mice play a whole solo turn: they stay on the floor, use the whole house, hide from a stare, and nothing unseen is sent', () => {
  for (const seed of [3, 5, 8]) {
    const g = game({ phones: 0, seed }); g.start(); let disguised = 0, ticks = 0; const rooms = new Set<number>();
    // A seeker who circles the house, sweeping the gaze across the floor.
    g.until(() => {
      const t = g.now / 1000, head: Vec3 = [Math.sin(t / 7) * 3, 1.4 + Math.sin(t / 3), Math.cos(t / 7) * 2.6]; g.look(head, [Math.sin(t * 1.1) * 1.8, 0, Math.cos(t * .7) * 1.2]);
      for (const hider of g.state.hiders) { assert(standable(hider.x, hider.z, hider.kind >= 0, .0279), `bot at ${hider.x},${hider.z}`); rooms.add(roomAt(hider.x, hider.z)); if (g.state.sub === 'hunt') { ticks++; if (hider.kind >= 0) disguised++; } }
      return g.state.turns.phase === 'recap';
    });
    assert(disguised / ticks > .25 && disguised / ticks < .98, `bots disguise in sight and run in cover (${(disguised / ticks).toFixed(2)})`); assert(rooms.size >= 5, `bots spread through the house (${rooms.size} rooms)`);
    assert(g.state.cast.every(person => !person.bot || person.score === 0) && g.state.hiders.every(hider => hider.points === 0), 'and score nothing: they are quarry');
  }
});

test('computer mice are quarry, not rivals: they fetch and meddle for no points, while a person who only fetches crumbs scores well', () => {
  let bots = 0, jobs = 0, person = 0; const seeds = [2, 4, 6, 9];
  for (const seed of seeds) {
    const g = game({ phones: 2, seed }); g.start(); g.look([0, 3, 6], [0, 9, 20]);
    const me = g.state.hiders.find(hider => !hider.person.bot)!, near = <T extends { x: number; z: number }>(items: readonly T[]) => [...items].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    let tick = 0; const seen = new Set<number>();
    g.until(() => {
      for (const item of g.state.fx) if ((item.t === 'home' || item.t === 'prank') && !seen.has(item.n)) { seen.add(item.n); jobs++; }
      // The plainest play a person has: walk to the nearest crumb, carry it to the nearest hole, repeat.
      if (tick++ % 6 === 0) { const goal = near<{ x: number; z: number }>(me.carry ? HOLES : g.state.crumbs), path = goal ? route(me.x, me.z, goal.x, goal.z) : [], [x, z] = path.find(point => Math.hypot(point[0] - me.x, point[1] - me.z) > .05) ?? path.at(-1) ?? [me.x, me.z], far = Math.hypot(x - me.x, z - me.z) || 1; g.stick(me.person.id, (x - me.x) / far, (z - me.z) / far); }
      return g.state.turns.phase === 'recap';
    });
    for (const hider of g.state.hiders) if (hider.person.bot) bots += hider.points + hider.person.score; else person += hider.points;
  }
  const human = person / seeds.length; if (process.env.TEAPOT_BALANCE) console.log(`crumb-fetching person ${human.toFixed(1)} a turn; ${jobs} crumbs home and gadgets set off in ${seeds.length} turns, the person's included`);
  assert.equal(bots, 0, 'a computer mouse never scores'); assert(human >= 20, `a person fetching crumbs makes ${human.toFixed(1)} a turn`);
  assert(jobs > person / RULES.points.crumb, 'and the computer mice still carry crumbs home and set off gadgets, which are leads for the seeker');
});
