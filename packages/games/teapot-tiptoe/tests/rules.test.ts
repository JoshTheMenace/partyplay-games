import assert from 'node:assert/strict';
import test from 'node:test';
import { restPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules } from '../src/server';
import { SKIP_MS } from '../src/sim.server';
import { headline, news, upNext } from '../src/hud';
import { CUES, OWN, RECIPES, cue } from '../src/audio';
import type { Fx } from '../src/model';
import { Group, Vector3 } from 'three';
import { HOUSES, doorstep, floorOf, guideHeading, guideTo, houseOf, openingHeading, roomAt, route } from '../src/houses';
import { DRILL, GAZE, HOUSE_IDS, HX, HZ, KINDS, KIND_NAMES, RATTLE, RULES, SCALE, SPEED, TALL, TUNE_KEYS, TUNE_SPEC, aimAt, catchPoints, framePlace, gazeAngle, gazeFootprint, gazeLevel, gazeOf, inSight, inTorch, lookAt, onHouse, padCount, players, pull, readCrumbs, readDust, readMice, readProps, readTune, scalePose, settle, standable, stock, tableOver, tuned, turnStick, twoHands, type Hold } from '../src/model';
import { NORTH, SOUTH, SPECS, game, type Game } from './harness';

/** The dollhouse. In its garden, open to a head in the south; in the hallway, behind the wall from there; under the nursery's play tent. */
const D = houseOf('dollhouse'), OPEN: [number, number] = [1.3, .5], HIDDEN: [number, number] = [0, .1], TENT: [number, number] = [-.2, .72], HIDE = 45000, GRACE = tuned().grace;
test('the final card in the glasses names winners, counts ties and skips computer mice', () => {
  const view = game().view();
  view.phase = 'finale';
  view.cast = ['Ada', 'Jo', 'Bo', 'Computer'].map((name, i) => ({ id: name, name, color: '#fff', bot: i === 3 }));
  view.tally = [0, 0, 1, 0, 1, 1, 2, 1, 0, 0, 1, 2, 9, 0, 5, 3];
  assert.deepEqual(headline(view), ['Final standings', 'Jo wins with 1 point.']);
  view.tally[0] = 1;
  assert.equal(headline(view)[1], '2 players tie at 1 point.');
  view.cast[0].bot = view.cast[2].bot = true;
  assert.deepEqual(headline(view), ['Caught 1 of 3 mice', 'You scored 1 point.']);
  view.tally[2] = view.tally[10] = 5;
  assert.equal(headline(view)[0], 'Every mouse caught!');
});

const tent = D.furniture.findIndex(item => item.kind === 'tent');
/** Stand a hider somewhere, plain and still. */
const put = (hider: { x: number; z: number; speed: number }, x: number, z: number) => Object.assign(hider, { x, z, speed: 0 });
const fxOf = (g: Game, t: string) => g.view().fx.filter(item => item.t === t), who = (g: Game, id: string) => players(g.view()).find(person => person.id === id)!;

test('settings, held input and actions are validated', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 90, hide: 45, hiders: 4, house: 'tour', rule: 'classic', hunts: 2, music: true, tune: {} });
  assert.deepEqual(rules.validateSettings({ seconds: 150, hide: 90, hiders: 6, house: 'castle', rule: 'torch', hunts: 4, tune: { gaze: 9.4, hold: 500 } }), { seconds: 150, hide: 90, hiders: 6, house: 'castle', rule: 'torch', hunts: 4, music: true, tune: { gaze: 9, hold: 400 } }, 'tuning is snapped to its step and range');
  // The hide is never under 45 seconds: no setting offers less.
  for (const bad of [null, [], { seconds: 30 }, { hide: 44 }, { hide: 30 }, { hide: 10 }, { hide: 0 }, { hiders: 7 }, { hiders: 1.5 }, { extra: 1 }, { house: 'barn' }, { rule: 'easy' }, { hunts: 0 }, { hunts: 5 }, { seekers: 3 }, { music: 'loud' }, { tune: { nope: 1 } }, { tune: { gaze: 'wide' } }, { tune: [] }]) assert.throws(() => rules.validateSettings(bad), JSON.stringify(bad));
  const diagonal = rules.parseInput({ x: 1, y: 1 }); assert('stick' in diagonal && Math.abs(Math.hypot(diagonal.stick.x, diagonal.stick.y) - 1) < 1e-9, 'a diagonal is no faster'); assert.deepEqual(rules.parseInput({ x: .5, y: 0 }), { stick: { x: .5, y: 0 } });
  for (const bad of [null, { x: 2, y: 0 }, { x: 0 }, { x: 0, y: 0, z: 0 }, { x: NaN, y: 0 }, [1, 2, 3], { pose: [1, 2, 3], scale: .5 }]) assert.throws(() => rules.parseInput(bad));
  // A phone turns its stick by its camera's heading. A full push, rounded to thousandths as the pad sends it, must stay a legal stick: turned bare it can pass 1.
  assert(.209 * Math.cos(-1.36) - .978 * Math.sin(-1.36) > 1); const turned = rules.parseInput(turnStick({ x: .209, y: -.978 }, -1.36)); assert('stick' in turned && turned.stick.x > .9999 && turned.stick.x <= 1, 'clamped, it is a full push east');
  for (let yaw = -4; yaw <= 4; yaw += .013) for (let push = 0; push < 6.3; push += .05) rules.parseInput(turnStick({ x: Math.round(Math.cos(push) * 1000) / 1000, y: Math.round(Math.sin(push) * 1000) / 1000 }, yaw));
  const west = turnStick({ x: 0, y: -1 }, Math.PI / 2); assert(Math.abs(west.x + 1) < 1e-9 && Math.abs(west.y) < 1e-9, 'a camera east of the mouse looks west: up the screen runs west');
  // The glasses hold a pose and the size they show the house at; a bare pose is life size.
  const g = game(); g.look(SOUTH, [0, 0, 0], true, .64); g.advance(66); assert.equal(g.view().scale, 640); assert.deepEqual(g.view().pose!.slice(2, 5), [0, 2400, 2600]);
  const packed = g.view().pose!; assert.equal((rules.parseInput(packed) as { scale: number }).scale, 1);
  for (const scale of [0, .1, 1.5, NaN, '1']) assert.throws(() => rules.parseInput({ pose: packed, scale }), /Invalid scale/); assert.throws(() => rules.parseInput({ pose: packed, scale: .5, extra: 1 })); assert.throws(() => rules.parseInput({ pose: packed, scale: .5, on: 1 }), /Invalid pose/);
  assert.deepEqual(rules.parseAction({ t: 'poke', turn: 2, id: 31 }), { t: 'poke', turn: 2, id: 31 }); assert.deepEqual(rules.parseAction({ t: 'disguise', turn: 1, on: true }), { t: 'disguise', turn: 1, on: true });
  for (const t of ['start', 'squeak', 'shake', 'haunt', 'pass']) assert.deepEqual(rules.parseAction({ t, turn: 3 }), { t, turn: 3 });
  assert.deepEqual(rules.parseAction({ t: 'tune', turn: 1, key: 'gaze', value: 9 }), { t: 'tune', turn: 1, key: 'gaze', value: 9 }); assert.deepEqual(rules.parseAction({ t: 'tune', turn: 1, key: 'reset', value: 0 }), { t: 'tune', turn: 1, key: 'reset', value: 0 });
  for (const bad of [null, { t: 'poke', turn: 1 }, { t: 'poke', turn: 1, id: 1.5 }, { t: 'start' }, { t: 'squeak', turn: 1, id: 3 }, { t: 'disguise', turn: 1, on: 1 }, { t: 'win', turn: 1 }, { t: 'tune', turn: 1, key: 'speed', value: 2 }, { t: 'tune', turn: 1, key: 'gaze' }, { t: 'tune', turn: 1, key: 'toString', value: 1 }, { t: 'shake', turn: 1, id: 2 }]) assert.throws(() => rules.parseAction(bad));
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset' }, true), { xr: 'headset', standIn: false }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, true));
  assert.throws(() => rules.validateStart!([{ id: 'a', name: 'A', color: '#fff' }], rules.validateSettings({})), /No glasses yet/);
  const seats = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: 'P', color: '#fff', ...(i ? {} : { lobbyChoice: { xr: 'headset' } }) }));
  rules.validateStart!(seats(33), rules.validateSettings({})); assert.throws(() => rules.validateStart!(seats(34), rules.validateSettings({})), /seats 32/);
});

test('one table of tuning numbers: every one has a range, a default on its step, and says which way to turn it', () => {
  assert.equal(TUNE_KEYS.length, 15); assert.deepEqual(readTune(TUNE_KEYS.map(key => TUNE_SPEC[key].def)), tuned());
  for (const key of TUNE_KEYS) { const spec = TUNE_SPEC[key]; assert(spec.min < spec.max && spec.def >= spec.min && spec.def <= spec.max && spec.turn.length > 20 && spec.label.length <= 22, key); assert.equal(tuned({ [key]: spec.def })[key], spec.def, key); assert.equal(tuned({ [key]: 1e6 })[key], spec.max); assert.equal(tuned({ [key]: -1e6 })[key], spec.min); }
  assert.deepEqual(gazeOf(tuned()), GAZE); assert(Math.abs(GAZE.watch - 7 * Math.PI / 180) < 1e-9 && GAZE.pool === .3, 'the defaults are the gaze the game was tuned with');
  assert.deepEqual(readTune(undefined), tuned(), 'a screen with no numbers yet uses the defaults'); assert.equal(SCALE.start, TUNE_SPEC.size.def / 100);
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

test('four houses, each sound: every room joined, every spot free floor a mouse can walk to, enough of everything for a full room', () => {
  assert.deepEqual(HOUSES.map(house => [house.id, house.rooms.length]), [['dollhouse', 7], ['castle', 9], ['toyshop', 7], ['hotel', 11]]); assert.equal(KINDS.length, 20); assert.equal(KIND_NAMES.length, 20);
  for (const h of HOUSES) {
    const floor = floorOf(h), under = (x: number, z: number) => tableOver(h.furniture, x, z) >= 0, full = stock(31, h.rooms.length, false);
    assert.equal(h.gadgets.length, h.rooms.length, `${h.name}: a gadget a room`); assert(h.holes.length >= 5 && h.rattles.length >= 8 && h.doors.length >= 7, h.name);
    assert(floor.open.every((open, i) => !open || floor.reach[i]), `${h.name}: no floor is walled off`);
    assert(h.rooms.every(room => room.kinds.length >= 2 && room.kinds.every(kind => kind >= 0 && kind < KINDS.length)) && new Set(h.rooms.flatMap(room => room.kinds)).size >= 7, `${h.name}: its rooms have their own props`);
    // Enough real props that 31 disguised mice are a minority among them, and enough crumbs for a feast.
    assert(full.props >= 54 && floor.props.length >= full.props + 40, `${h.name}: ${floor.props.length} prop spots`); assert(floor.crumbs.length >= stock(31, h.rooms.length, true).crumbs, `${h.name}: ${floor.crumbs.length} crumb spots`);
    for (const room of h.rooms.keys()) { assert(floor.props.filter(spot => spot[2] === room).length >= 6, `props in the ${h.rooms[room].name}`); assert(floor.crumbs.filter(([x, z]) => roomAt(h, x, z) === room).length >= 3, `crumbs in the ${h.rooms[room].name}`); }
    for (const [x, z, room] of floor.props) { assert(standable(h, x, z, true, .05), `prop spot ${x},${z}`); assert.equal(roomAt(h, x, z), room); assert(h.doors.every(door => Math.hypot(door.x - x, door.z - z) > .16), 'no prop stands in a doorway'); }
    for (const queue of floor.starts) assert(queue.length * h.holes.length >= 31, `${h.name}: any hole can go first with 31 mice`);
    for (const [x, z] of floor.crumbs) { assert(standable(h, x, z, false), `crumb spot ${x},${z}`); assert(h.holes.every(hole => Math.hypot(hole.x - x, hole.z - z) >= .45), 'no crumb lies on a doorstep'); }
    for (const [spots, gap] of [[floor.props, .2], [floor.crumbs, .26]] as const) for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert(Math.hypot(a[0] - b[0], a[1] - b[1]) >= gap - 1e-9, `${a} and ${b} are too close`);
    assert(floor.crumbs.filter(([x, z]) => under(x, z)).length >= 8, 'a good few crumbs are under tables and beds');
    for (const [i, gadget] of h.gadgets.entries()) { assert(standable(h, gadget.x, gadget.z, false) && !under(gadget.x, gadget.z), `${h.name}: ${gadget.name}`); assert.equal(roomAt(h, gadget.x, gadget.z), i, gadget.name); assert(floor.crumbs.every(([x, z]) => Math.hypot(x - gadget.x, z - gadget.z) > .1)); }
    for (const door of h.doors) {
      const [dx, dz] = door.along === 'x' ? [0, .08] : [.08, 0]; assert(standable(h, door.x, door.z, true), 'a disguise fits through a doorway');
      assert(standable(h, door.x + dx, door.z + dz, false) && standable(h, door.x - dx, door.z - dz, false) && roomAt(h, door.x + dx, door.z + dz) !== roomAt(h, door.x - dx, door.z - dz), `${h.name}: doorway at ${door.x},${door.z}`);
    }
    for (const hole of h.holes) { assert(Math.abs(hole.x) === HX || Math.abs(hole.z) === HZ, 'a hole is in an outside wall'); assert(standable(h, ...doorstep(hole), false), `${h.name}: the doorstep of the hole at ${hole.x},${hole.z}`); }
    // From spots all over a mouse can walk to every hole, a step at a time, on free floor.
    for (const [x, z] of [...floor.props.filter((_, i) => i % 6 === 0), ...floor.crumbs.filter((_, i) => i % 6 === 0), ...h.gadgets.map(gadget => [gadget.x, gadget.z] as const)]) for (const hole of h.holes) {
      const path = route(h, x, z, hole.x, hole.z); assert(path.length > 1 && path.length < 400 && Math.hypot(path.at(-2)![0] - hole.x, path.at(-2)![1] - hole.z) < RULES.drop, `${h.name}: ${x},${z} to the hole at ${hole.x},${hole.z}`);
      for (const [i, point] of path.slice(0, -1).entries()) { assert(standable(h, point[0], point[1], false)); if (i) assert(Math.hypot(point[0] - path[i - 1][0], point[1] - path[i - 1][1]) < .06); }
    }
  }
  assert.deepEqual(settle(D, -.1, -1.33, false), [-.1, -1.27 + .028], 'a mouse is pushed out of the sofa by the nearest side');
  assert.deepEqual(settle(D, ...TENT, false), TENT, 'and walks under the play tent'); assert.notDeepEqual(settle(D, ...TENT, true), TENT, 'which a disguise does not fit under');
  const near = (a: readonly number[], b: readonly number[]) => a.every((n, i) => Math.abs(n - b[i]) < 1e-9);
  assert(near(settle(D, 9, -9, false), [HX - .048, -HZ + .048])); assert(near([Math.abs(settle(D, .6, -.25, false)[1] + .25)], [.048]), 'a wall is solid away from its doorways'); assert(near(settle(D, .05, -.25, false), [.05, -.25]), 'and open at them');
});

test('sight is a clear line from the head: walls hide what is behind them, doorways, a fence and a sill do not, tables hide from above only', () => {
  assert.equal(inSight(D, SOUTH, ...HIDDEN, .055), false, 'the hallway behind its wall, from the south'); assert.equal(inSight(D, NORTH, ...HIDDEN, .055), true, 'and over the far wall from the north');
  assert.equal(inSight(D, SOUTH, -.25, .1, .055), true, 'through the nursery doorway'); assert.equal(inSight(D, [0, 6, .1], ...HIDDEN, .055), true, 'from right above');
  // Down at mouse height in the hallway: the parlour through its doorway and nothing either side of it.
  assert.equal(inSight(D, [.05, .1, .1], .05, -.6, .055), true); assert.equal(inSight(D, [.05, .1, .1], .45, -.6, .055), false);
  assert.equal(inSight(D, SOUTH, ...TENT, .055), false, 'under the tent from above'); assert.equal(inSight(D, [-.2, .04, 1.4], ...TENT, .055), true, 'a head on the floor sees under it');
  assert.equal(inSight(D, [3, .3, 1], 1.45, 1, .055), true, 'over the garden fence'); assert.equal(inSight(D, [3, .3, -.6], 1.45, -.6, .055), false, 'but not through a wall of the same room height');
  // The castle's courtyard is ringed by low sills: open to a head above, cover from a head on the floor.
  const castle = houseOf('castle'); assert.equal(inSight(castle, SOUTH, -.5, .3, .055), true, 'into the courtyard over its sill'); assert.equal(inSight(castle, [-.5, .05, 1], -.5, .3, .055), false, 'the sill hides a mouse from floor height'); assert.equal(inSight(castle, SOUTH, -1.5, 0, .055), false, 'the chapel is behind a full wall');
  // The gaze: a cone of 7° (11° warns) whose pool on the floor stops growing at 30 cm, so standing back does not watch a whole room.
  const far = { p: SOUTH, q: lookAt(SOUTH, [OPEN[0], 0, OPEN[1]]) }, near = { p: [1.3, 1.2, .9] as Vec3, q: lookAt([1.3, 1.2, .9], [OPEN[0], 0, OPEN[1]]) };
  assert.deepEqual([0, .28, .4, .6].map(off => gazeLevel(far, OPEN[0] + off, OPEN[1])), [2, 2, 1, 0]); assert.deepEqual([0, .12, .2, .3].map(off => gazeLevel(near, OPEN[0] + off, OPEN[1])), [2, 2, 1, 0]);
  // Tuned wider, the same head watches more floor.
  assert.deepEqual([0, .28, .4, .6].map(off => gazeLevel(far, OPEN[0] + off, OPEN[1], gazeOf(tuned({ gaze: 14, pool: 60 })))), [2, 2, 2, 2]);
  for (const head of [far, near]) {
    const pool = gazeFootprint(head), wide = Math.min(GAZE.watch, Math.atan(GAZE.pool / Math.hypot(OPEN[0] - head.p[0], head.p[1], OPEN[1] - head.p[2]))); assert.equal(pool.length, 28);
    for (const [x, z] of pool) assert(Math.abs(gazeAngle(head, x, z) - wide) < .02 && Math.hypot(x - OPEN[0], z - OPEN[1]) < .6, 'the footprint is the rim of the pool on the floor');
    assert(gazeFootprint(head, true).every(([x, z]) => gazeLevel(head, x, z) < 2));
  }
  assert.deepEqual(gazeFootprint({ p: SOUTH, q: lookAt(SOUTH, [0, 5, -5]) }), [], 'a gaze at the ceiling has no pool');
  // Lights out: the torch is a disc of floor round the middle of the gaze.
  assert.deepEqual([0, .5, .7].map(off => inTorch(far, OPEN[0] - off, OPEN[1])), [true, true, false]); assert.equal(inTorch({ p: SOUTH, q: lookAt(SOUTH, [0, 5, -5]) }, 0, 0), false);
});

test('aim is forgiving: the suspect nearest the ray, a table only when the ray is on it, a warm-up target up on the sheet, and nothing at bare floor', () => {
  const suspects = [{ id: 1, x: 1.3, z: .5, tall: .09 }, { id: 2, x: 1.5, z: .5, tall: .09 }, { id: 3, x: .6, z: 1, tall: .055 }], table = D.rattles.find(item => item.id === RATTLE + D.furniture.findIndex(box => box.kind === 'table' && box.x0 > 1))!;
  const ray = (x: number, z: number, y = .03) => { const d = [x - SOUTH[0], y - SOUTH[1], z - SOUTH[2]], l = Math.hypot(...d); return { o: SOUTH, d: [d[0] / l, d[1] / l, d[2] / l] as Vec3 }; };
  assert.equal(aimAt(ray(1.32, .51), suspects)?.id, 1); assert.equal(aimAt(ray(1.42, .5), suspects)?.id, 2, 'the nearer of two'); assert.equal(aimAt(ray(.66, 1.06), suspects)?.id, 3, 'a wobbly aim still lands');
  assert.equal(aimAt(ray(.2, -.3), suspects), null); assert.equal(aimAt(ray(0, 0), []), null);
  assert.equal(aimAt(ray(1.42, .5), suspects, undefined, 1)?.id, 1, 'keep the lit ring when two suspects cross during a pinch');
  assert.equal(aimAt(ray(.2, -.3), suspects, undefined, 1), null, 'sliding off still cancels');
  assert.equal(aimAt(ray(.66, 1.06), suspects, 0), null, 'with no aim help the same wobble misses');
  for (const house of HOUSES) assert.equal(house.rattles.length, house.furniture.filter(box => box.y0 > 0 && box.y0 < .15).length);
  assert.equal(aimAt(ray(table.x, table.z), [...suspects, ...D.rattles])?.id, table.id, 'on the garden table'); assert.equal(aimAt(ray(table.x, table.z), [...suspects, { id: 4, x: table.x + .05, z: table.z, tall: .09 }, ...D.rattles])?.id, 4, 'a prop by the table wins');
  assert.equal(aimAt(ray(table.x + .3, table.z + .3), D.rattles), null, 'beside the table is not on it');
  const target = { id: DRILL, x: -.4, z: .2, tall: .09, y: TALL.sheet }; assert.equal(aimAt(ray(-.4, .2, TALL.sheet + .045), [target])?.id, DRILL); assert.equal(aimAt(ray(-.4, .8, .03), [target]), null, 'and the floor in front of it is not it');
});

test('seats: whoever joined as the glasses is the giant in every hunt, everyone on a phone hides in every one, computer mice fill the house, results list the giant too', () => {
  const solo = game({ phones: 0 });
  assert.deepEqual(solo.state.cast.map(person => [person.id, person.bot]), [[SPECS, false], ['bot-1', true], ['bot-2', true], ['bot-3', true], ['bot-4', true]]);
  assert.deepEqual(solo.state.turns.order, [SPECS, SPECS]); assert.equal(solo.own(SPECS), null, 'the glasses have no private view');
  assert.equal(game({ phones: 0, settings: { hiders: 0 } }).state.cast.length, 2, 'a house is never without a mouse');
  const trio = game({ phones: 3 });
  assert.deepEqual(trio.state.turns.order, [SPECS, SPECS], 'no phone is in the wearing order'); assert.equal(trio.state.headset, SPECS);
  assert.deepEqual(trio.state.cast.map(person => person.id), [SPECS, 'p0', 'p1', 'p2', 'bot-1'], 'three people hide, one bot makes four');
  assert.equal(game({ phones: 10 }).state.cast.length, 11, 'ten phones need no bots'); assert.equal(game({ phones: 2, settings: { hiders: 0 } }).state.cast.length, 3); assert.equal(game({ phones: 2, settings: { hiders: 6 } }).state.cast.length, 7);
  trio.hunt();
  assert.deepEqual([trio.view().wearer, trio.view().headset, trio.view().nth, trio.view().of], [SPECS, SPECS, 1, 2]); assert(!('next' in trio.view()), 'nobody is announced as next');
  assert.deepEqual(trio.state.hiders.map(hider => hider.person.id), ['p0', 'p1', 'p2', 'bot-1'], 'everyone on a phone hides');
  assert.deepEqual(players(trio.view()).map(person => person.role), ['seek', 'hide', 'hide', 'hide', 'hide']); assert.deepEqual(players(trio.view()).map(person => [person.id, person.bot]), trio.state.cast.map(person => [person.id, person.bot]));
  assert.deepEqual(rules.outcome(trio.state).rows.map(row => row.playerId).sort(), ['p0', 'p1', 'p2', SPECS], 'a row for the giant, none for a bot'); assert.equal(rules.outcome(trio.state).complete, false);
  // The setting is a number of hunts for the one giant, whatever the room: the glasses and 32 phones play two, not thirty-two.
  const crowd = game({ phones: 32 }); assert.equal(crowd.state.cast.length, 33); assert.deepEqual(crowd.state.turns.order, [SPECS, SPECS]);
  for (const hunts of [1, 2, 3, 4]) assert.deepEqual(game({ phones: 5, settings: { hunts } }).state.turns.order, Array(hunts).fill(SPECS));
  // The platform's contract test creates a round with no lobby choices at all: its first seat stands for the glasses, and the room waits.
  const bare = game({ phones: 11, headset: false, settings: { hunts: 4 } }); bare.advance(5000); assert.equal(bare.state.turns.phase, 'handoff'); assert.equal(bare.state.headset, 'p0'); assert.deepEqual(bare.state.turns.order, Array(4).fill('p0')); assert.equal(bare.own('p0'), null);
});

test('the fullest room: 32 phones hide 32 mice in each house, on free floor, and a snapshot stays small', () => {
  for (const house of HOUSE_IDS) {
    const g = game({ phones: 32, settings: { seconds: 45, house } }); g.start(); assert.equal(g.state.hiders.length, 32); assert.equal(g.state.props.length, 54); assert.equal(g.state.crumbs.length, 38);
    for (const { x, z, slot } of g.state.hiders) {
      assert(standable(g.state.house, x, z, true, .053), `${house}: a mouse can disguise at ${x},${z}`);
      assert(g.state.hiders.every(p => p.slot === slot || Math.hypot(x - p.x, z - p.z) >= .15), `${house}: separated mice`);
      assert(g.state.props.every(p => Math.hypot(x - p.x, z - p.z) >= .108), `${house}: no prop overlap`);
    }
    assert.equal(catchPoints(32), 1, 'a catch pays less in a crowd, where there are far more to catch'); assert.deepEqual([4, 8, 16].map(catchPoints), [3, 2, 1]);
    if (house !== 'castle') continue;
    // One whole turn with every stick pushed: the recap reveals everything, which is the largest snapshot there is.
    for (const hider of g.state.hiders) g.stick(hider.person.id, Math.sin(hider.slot), Math.cos(hider.slot));
    let most = 0; g.until(() => { if (g.state.sub === 'hunt') most = Math.max(most, JSON.stringify(g.own('p1')).length); return g.state.turns.phase === 'recap'; });
    assert.equal(readMice(g.view().mice).length, 32); const size = JSON.stringify(g.view()).length; assert(size < 12000, `the reveal is ${size} bytes`); assert(most < 4200, `a phone's largest snapshot was ${most} bytes`);
  }
});

test('a whole game: handoff, start, hide, hunt, recap, the same giant’s next hunt, finale, results', () => {
  const g = game({ phones: 2, settings: { seconds: 45 } }), [first, second] = ['p0', 'p1'];
  g.advance(3000); assert.equal(g.view().phase, 'handoff', 'waits for the glasses'); assert.equal(g.view().wearer, SPECS); assert.equal(g.own(first)!.role, 'hide'); assert.equal(g.own(second)!.role, 'hide');
  assert.deepEqual(headline(g.view()), ['Glasses, you’re up!', 'Sit down, put on the glasses and put The Dollhouse on the floor.']);
  g.look(SOUTH, [0, 0, 0], false); g.advance(2000); assert.equal(g.state.turns.phase, 'handoff', 'in the room but not on a head');
  g.look(SOUTH); g.advance(700); assert.equal(g.state.turns.phase, 'ready');
  g.look([.3, 2, 2], [0, 0, -5]); g.advance(5000); assert.equal(g.state.turns.phase, 'ready', 'no stray pinch or glance starts a turn');
  for (const id of [first, second]) g.refuses(id, { t: 'start', turn: 1 }, /not ready/); g.refuses(SPECS, { t: 'start', turn: 2 }, /turn is over/);
  g.act(SPECS, { t: 'start', turn: 1 }); assert.equal(g.state.turns.phase, 'live', 'only the glasses start a hunt'); g.refuses(SPECS, { t: 'start', turn: 1 }, /not ready/);
  assert.equal(g.view().sub, 'hide'); assert.equal(g.state.hiders.length, 4); assert.equal(g.state.props.length, 24); assert.equal(g.state.crumbs.length, RULES.crumbs); assert.deepEqual([g.view().house, g.view().hides, g.view().seconds], [0, 45, 45]);
  for (const room of D.rooms.keys()) assert(g.state.props.filter(prop => roomAt(D, prop.x, prop.z) === room && D.rooms[room].kinds.includes(prop.kind)).length >= 3, `${D.rooms[room].name} has its own props`);
  assert(g.view().hide > HIDE - 100); assert.equal(g.view().left, 45000); g.refuses(SPECS, { t: 'poke', turn: 1, id: g.state.props[0].id }, /Nothing to poke yet/);
  g.advance(HIDE + 100); assert.equal(g.view().sub, 'hunt'); assert.equal(fxOf(g, 'hunt').length, 1); assert(g.view().props.length > 0, 'the house appears');
  g.until(() => g.state.turns.phase === 'recap'); assert(g.now - 1000 > 45000 + HIDE + 5000);
  const recap = g.view(); assert.equal(recap.sub, 'over'); assert.equal(recap.left, 0); assert.equal(readMice(recap.mice).length, 4, 'everyone is revealed'); assert.equal(readProps(recap.props).length, 24);
  assert.equal(g.hider(second).points >= RULES.points.survive, true, 'survivors are paid'); g.refuses(second, { t: 'squeak', turn: 1 }, /once the hunt is on/);
  // Between hunts nothing is handed over: every screen says the same giant goes again.
  assert.equal(recap.wearer, SPECS); assert.match(headline(recap)[1], /Hunt 2 of 2 is next\.$/); assert.equal(upNext(recap), 'Hunt 2 of 2 is next.');
  g.advance(9800); assert.equal(g.view().phase, 'ready', 'the glasses are still on: straight to Start'); assert.equal(g.view().wearer, SPECS); assert.equal(g.view().turn, 2); assert.deepEqual([g.view().sub, g.view().mice, g.view().props, g.view().nth, g.view().of], ['wait', [], [], 2, 2]);
  g.refuses(SPECS, { t: 'start', turn: 1 }, /turn is over/); g.look(null); g.advance(3000); assert.deepEqual(headline(g.view()), ['Hunt 2 of 2, Glasses!', 'With the glasses on, put The Dollhouse on the floor.']);
  g.hunt(); for (const id of [first, second]) { assert.equal(g.own(id)!.role, 'hide'); assert.equal(g.own(id)!.me!.slot, g.hider(id).slot, 'the same people hide again'); }
  g.until(() => g.state.turns.phase === 'recap'); assert.equal(upNext(g.view()), '', 'nothing follows the last hunt'); assert.doesNotMatch(headline(g.view())[1], /next/);
  g.until(() => g.state.turns.phase === 'finale'); assert.equal(g.view().wearer, null); assert.equal(rules.outcome(g.state).complete, false);
  g.advance(9100); const outcome = rules.outcome(g.state); assert.equal(outcome.complete, true); assert.equal(g.view().phase, 'done');
  assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), [first, second, SPECS], 'the giant and both mice are in the results'); assert.deepEqual(outcome.rows.map(row => row.rank), outcome.rows.map(row => 1 + outcome.rows.filter(other => other.score! > row.score!).length)); assert(outcome.winners.includes(outcome.rows[0].playerId));
  const before = JSON.stringify(g.view().tally); g.advance(1000); assert.equal(JSON.stringify(g.view().tally), before, 'a finished game stays put');
});

test('at least 45 seconds to hide, whatever anybody does: no action ends it early and time with the glasses off does not count', () => {
  for (const hide of [45, 60, 90] as const) {
    const g = game({ phones: 3, settings: { hide, seconds: 45, hiders: 0 } }); g.start(); const from = g.now, [a] = g.state.hiders;
    assert.equal(g.view().hide, hide * 1000); g.advance(5000);
    // Everything a screen can send, from every seat: the hide goes on.
    for (const id of [SPECS, g.view().wearer!, a.person.id]) for (const t of ['start', 'pass', 'shake', 'squeak', 'haunt']) assert.throws(() => g.act(id, { t, turn: 1 }), `${id} ${t}`);
    g.until(() => !!g.view().drill.length); g.act(SPECS, { t: 'poke', turn: 1, id: g.view().drill[0] }); g.act(a.person.id, { t: 'disguise', turn: 1, on: true }); g.act(SPECS, { t: 'tune', turn: 1, key: 'stare', value: 300 });
    g.until(() => g.state.sub === 'hunt'); assert(g.now - from >= hide * 1000 && g.now - from < hide * 1000 + 100, `the hunt began ${g.now - from} ms after the start`);
  }
  // The glasses come off twenty seconds in and stay off for forty: the hiders get every second back.
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.start(); const from = g.now, [hider] = g.state.hiders; g.advance(20000); g.look(null); g.advance(40000);
  assert.deepEqual([g.view().phase, g.view().sub], ['paused', 'hide']); assert(g.view().hide >= 24900, `${g.view().hide} ms of hiding left while paused`);
  g.look(SOUTH); g.until(() => g.state.sub === 'hunt'); assert(g.now - from >= HIDE + 40000, 'forty-five seconds of play, not of wall clock'); assert.equal(hider.caught, false);
});

test('the warm-up: while mice hide the wearer pops targets on the dust sheet, which earn Shakes and tell nothing about the house', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.start(); assert.deepEqual([g.view().drill, g.view().popped, g.view().shakes], [[], 0, 1]);
  g.advance(1600); const [id, x, z] = g.view().drill; assert.equal(id, DRILL); assert(Math.abs(x) < 600 && Math.abs(z) < 400, 'the first stands near the middle, in easy reach');
  g.refuses(SPECS, { t: 'poke', turn: 1, id: DRILL + 1 }, /Nothing to poke yet/); g.refuses(g.state.hiders[0].person.id, { t: 'poke', turn: 1, id }, /Only the glasses/);
  g.act(SPECS, { t: 'poke', turn: 1, id }); assert.deepEqual([g.view().drill, g.view().popped], [[], 1]); assert.deepEqual(fxOf(g, 'pop').map(item => [item.x * 1000, item.z * 1000, item.tier]), [[x, z, 1]]);
  g.refuses(SPECS, { t: 'poke', turn: 1, id }, /Too quick/); g.advance(RULES.drillMs + 34);
  const spots = new Set<string>();
  for (let popped = 1; popped < 8; popped++) { const [next, nx, nz] = g.view().drill; assert.equal(next, DRILL + popped); assert(Math.abs(nx) <= (HX - .35) * 1000 && Math.abs(nz) <= (HZ - .3) * 1000); spots.add(`${nx},${nz}`); g.act(SPECS, { t: 'poke', turn: 1, id: next }); g.advance(RULES.drillMs + 34); }
  assert.equal(spots.size, 7, 'each somewhere new'); assert.deepEqual([g.view().popped, g.view().shakes], [8, 3], 'three pops earn a second Shake and seven a third');
  g.until(() => g.state.sub === 'hunt'); assert.deepEqual(g.view().drill, []); g.refuses(SPECS, { t: 'poke', turn: 1, id: DRILL + 8 }, /does not rattle/); assert.equal(g.view().shakes, 3);
});

test('the seeker’s screens list exactly what the head can see, through doorways too, and a pretend prop reads the same as a real one', () => {
  const g = game({ phones: 1, settings: { hiders: 0 } }); g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...HIDDEN); g.advance(400);
  assert.equal(readMice(g.view().mice).length, 0, 'behind the hallway wall: not sent'); assert.equal(g.own(id)!.me!.watch, 0); assert.equal(readMice(g.own(id)!.mice).length, 1, 'its own phone knows');
  assert(readProps(g.view().props).length < g.state.props.length, 'real props behind walls are held back too'); assert.equal(readProps(g.own(id)!.props!).length, 24); assert(readCrumbs(g.view().crumbs).length < readCrumbs(g.own(id)!.crumbs).length, 'and crumbs');
  // One step sideways puts it in line with a doorway.
  put(hider, -.25, .1); g.advance(66); assert.equal(readMice(g.view().mice).length, 1, 'seen through the doorway'); put(hider, ...HIDDEN); g.advance(66); assert.equal(readMice(g.view().mice).length, 0, 'and gone again on the next tick');
  // The wearer slides the house past: the same mouse, a head somewhere else in the house's frame.
  g.look(NORTH, [1.5, 0, -1]); g.advance(100);
  const seen = readMice(g.view().mice); assert.deepEqual(seen.map(mouse => [mouse.slot, mouse.kind, mouse.caught]), [[hider.slot, -1, false]]); assert(Math.abs(seen[0].x - hider.x) < .001); assert.equal(g.own(id)!.me!.watch, 1);
  // Disguise: the kind of the nearest prop in the same room, a fresh id, and a row shaped like every other prop's.
  g.look(SOUTH); put(hider, ...OPEN); g.advance(100);
  const mouseId = hider.id, nearest = g.state.props.filter(prop => roomAt(D, prop.x, prop.z) === 6).sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0];
  g.act(id, { t: 'disguise', turn: 1, on: true }); g.advance(100);
  assert.equal(hider.kind, nearest.kind); assert(D.rooms[6].kinds.includes(hider.kind), 'it belongs in the garden'); assert.notEqual(hider.id, mouseId); assert.equal(readMice(g.view().mice).length, 0);
  const props = readProps(g.view().props), mine = props.find(prop => prop.id === hider.id)!;
  assert.deepEqual(Object.keys(mine), Object.keys(props.find(prop => prop.id !== hider.id)!)); assert.equal(g.view().props.length, props.length * 6); assert.equal(KINDS[mine.kind], KINDS[nearest.kind]); assert.equal(mine.haunted, false);
  assert.deepEqual(props.map(prop => prop.id), props.map(prop => prop.id).sort((a, b) => a - b), 'sorted by random id, so order says nothing');
  // It slides at a third of the pace, is stopped by tables, and vanishes from the list behind a wall like anything else.
  const from = hider.z; g.stick(id, 0, -1); g.advance(330); assert(Math.abs(from - hider.z - SPEED.slide * .33) < .002); g.stick(id, 0, 0);
  put(hider, ...HIDDEN); g.advance(100); assert.equal(readProps(g.view().props).some(prop => prop.id === hider.id), false);
  g.act(id, { t: 'disguise', turn: 1, on: false }); put(hider, ...TENT); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /under here/); assert.equal(g.own(id)!.me!.table, true);
  g.stick(id, 1, 0); g.advance(330); assert(Math.abs(hider.x - (TENT[0] + SPEED.run * .33)) < .004, 'a plain mouse runs under the tent');
});

test('a phone is sent the props once a second, and at once when a ghost moves one', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt(); const [hider] = g.state.hiders, id = hider.person.id, ask = () => rules.playerView(g.state, id, { nowMs: g.now, phase: 'playing' })!;
  hider.propsAt = g.now; assert.equal(ask().props, undefined); hider.propsAt = g.now - 999; assert.equal(ask().props, undefined, 'not yet');
  hider.propsAt = g.now - 1000; assert.equal(readProps(ask().props!).length, 24, 'a second on'); assert.equal(ask().props, undefined, 'and not again straight after');
  g.state.movedAt = g.now; assert.equal(readProps(ask().props!).length, 24, 'a moved prop is sent at once'); assert.equal(g.own(id)!.props!.length, 24 * 6, 'and the phone keeps what it was last sent');
});

test('freeze when watched: a stare at a moving mouse spots it, a still one or a quick sweep or cover is safe', () => {
  const g = game({ phones: 1, settings: { hiders: 0 } }); g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id, stare = () => g.look(SOUTH, [hider.x, 0, hider.z]);
  put(hider, ...OPEN); g.act(id, { t: 'disguise', turn: 1, on: true }); stare(); g.advance(3000);
  assert.equal(g.own(id)!.me!.watch, 3); assert.equal(hider.heat, 0); assert.equal(fxOf(g, 'spot').length, 0, 'still under the stare: just a watering can');
  // A sweep that crosses it for a third of a second while it slides is not enough, and the heat drains again.
  g.stick(id, 1, 0); stare(); g.advance(330); assert(g.own(id)!.me!.heat > 30); g.look(SOUTH, [-1.5, 0, 1]); g.advance(700); assert.equal(hider.heat, 0); assert.equal(g.own(id)!.me!.watch, 1);
  // Sliding near the gaze warns the phone without heating.
  g.look(SOUTH, [hider.x + .4, 0, hider.z]); g.advance(66); assert.equal(g.own(id)!.me!.watch, 2); assert.equal(hider.heat, 0);
  // The stare follows the sliding prop: spotted.
  g.hider(id).carry = 1; const crumbs = g.state.crumbs.length;
  for (let i = 0; i < 24 && !fxOf(g, 'spot').length; i++) { stare(); g.advance(33); }
  const [spot] = fxOf(g, 'spot'); assert(spot, 'spotted within 0.8 s'); assert.equal(spot.slot, hider.slot); assert(Math.abs(spot.x - hider.x) < .01);
  assert.equal(hider.kind, -1, 'the disguise is off'); assert.equal(hider.carry, 0); assert.equal(g.state.crumbs.length, crumbs + 1, 'and the crumb is on the floor');
  assert(g.own(id)!.me!.exposed > RULES.exposedMs - 200); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /spotted/); assert.equal(who(g, g.view().wearer!).turn, RULES.points.spot);
  // Exposed shows through walls until it wears off.
  g.stick(id, 0, 0); put(hider, ...HIDDEN); g.look(SOUTH); g.advance(1000);
  assert.deepEqual(readMice(g.view().mice).map(mouse => [mouse.slot, mouse.exposed]), [[hider.slot, true]]); g.advance(RULES.exposedMs - 800); assert.equal(readMice(g.view().mice).length, 0);
  // Moving under the gaze but out of sight heats nothing.
  g.stick(id, 1, 0); for (let i = 0; i < 12; i++) { g.look(SOUTH, [hider.x, 0, hider.z]); g.advance(33); } assert(hider.x > HIDDEN[0] + .1); assert.equal(hider.heat, 0); assert.equal(fxOf(g, 'spot').length, 1);
});

test('tuning from the glasses changes the rules at once: a wider gaze watches more, a shorter stare spots sooner', () => {
  const g = game({ phones: 2, settings: { hiders: 0, tune: { stare: 900 } } }); g.hunt();
  const [hider] = g.state.hiders, id = hider.person.id, rev = g.view().rev; assert.equal(readTune(g.view().tune).stare, 900, 'the host’s numbers start the game');
  put(hider, ...OPEN); g.look(SOUTH, [OPEN[0] + .4, 0, OPEN[1]]); g.advance(66); assert.equal(g.own(id)!.me!.watch, 2, 'near the gaze');
  g.refuses(id, { t: 'tune', turn: 1, key: 'pool', value: 60 }, /wears the glasses/);
  g.act(SPECS, { t: 'tune', turn: 1, key: 'pool', value: 60 }); g.act(SPECS, { t: 'tune', turn: 99, key: 'gaze', value: 99 }); g.advance(66);
  assert.equal(g.own(id)!.me!.watch, 3, 'inside it now'); assert.deepEqual([readTune(g.view().tune).pool, readTune(g.view().tune).gaze, g.view().rev], [60, 14, rev + 2]);
  // 300 ms of staring is enough once the stare is tuned down to 300.
  g.act(g.view().wearer!, { t: 'tune', turn: 1, key: 'stare', value: 300 }); g.stick(id, 1, 0); for (let i = 0; i < 11 && !fxOf(g, 'spot').length; i++) { g.look(SOUTH, [hider.x, 0, hider.z]); g.advance(33); } assert.equal(fxOf(g, 'spot').length, 1);
  g.act(SPECS, { t: 'tune', turn: 1, key: 'reset', value: 0 }); assert.deepEqual(readTune(g.view().tune), tuned({ stare: 900 }), 'reset goes back to what the host set');
});

test('poking: a mouse is caught, a real prop costs time, and only what was shown can be poked', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 90 } }); g.hunt();
  const [a, b] = g.state.hiders, seekerId = g.view().wearer!, score = () => g.state.cast.find(person => person.id === seekerId)!.score, CATCH = catchPoints(2);
  put(a, ...OPEN); put(b, ...HIDDEN); g.act(a.person.id, { t: 'disguise', turn: 1, on: true }); g.advance(600);
  g.refuses(a.person.id, { t: 'poke', turn: 1, id: a.id }, /Only the glasses/); g.refuses(SPECS, { t: 'poke', turn: 1, id: b.id }, /out of sight/); g.refuses(SPECS, { t: 'poke', turn: 1, id: 8999 }, /out of sight/);
  const left = g.view().left, real = g.state.props.find(prop => readProps(g.view().props).some(shown => shown.id === prop.id))!;
  g.act(SPECS, { t: 'poke', turn: 1, id: real.id });
  assert.equal(g.view().left, left - RULES.missMs, 'a wrong poke costs time'); assert.deepEqual([g.view().fx.at(-1)!.t, g.view().fx.at(-1)!.kind], ['miss', real.kind]); assert.equal(score(), 0);
  g.refuses(SPECS, { t: 'poke', turn: 1, id: a.id }, /Too quick/); assert.equal(a.caught, false); g.advance(RULES.pokeMs);
  const was = a.id, kind = a.kind; g.act(SPECS, { t: 'poke', turn: 1, id: was });
  assert.equal(a.caught, true); assert.equal(CATCH, 3); assert.equal(score(), CATCH); const fx = g.view().fx.at(-1)!; assert.deepEqual([fx.t, fx.slot, fx.kind], ['catch', a.slot, kind]);
  assert.equal(who(g, a.person.id).caught, true); assert.equal(g.own(a.person.id)!.me!.caught, true); assert.equal(a.kind, -1);
  g.advance(RULES.pokeMs); g.refuses(SPECS, { t: 'poke', turn: 1, id: was }, /out of sight/); g.refuses(SPECS, { t: 'poke', turn: 1, id: a.id }, /out of sight/); g.refuses(a.person.id, { t: 'disguise', turn: 1, on: true }, /Not now/);
  // The last catch ends the turn at once with the sweep bonus; nobody is paid for surviving.
  g.look(NORTH); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: b.id });
  assert.equal(g.state.turns.phase, 'recap'); assert.equal(g.view().sub, 'over'); assert.equal(score(), CATCH * 2 + RULES.points.sweep); assert.equal(who(g, seekerId).turn, score());
  assert.deepEqual(g.state.hiders.map(hider => hider.points), [0, 0]); assert(g.view().left > 60000, 'the clock stops where it was');
});

test('a caught mouse is a ghost: it drifts through walls unseen, squeaks decoys, and slides a real prop to fool the seeker', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 150 } }); g.hunt();
  const [a, b] = g.state.hiders, id = a.person.id; put(a, ...OPEN); put(b, ...HIDDEN); g.refuses(id, { t: 'haunt', turn: 1 }, /Only a ghost/); g.advance(100);
  g.act(SPECS, { t: 'poke', turn: 1, id: a.id }); assert.equal(g.own(id)!.me!.caught, true);
  // Through the garden wall, faster than a mouse runs, and never on the seeker's screens (the harness checks every tick).
  g.stick(id, -1, 0); g.advance(2500); assert(a.x < .3 && Math.abs(a.x - (OPEN[0] - SPEED.ghost * 2.5)) < .03, `the ghost is at ${a.x}`); assert.equal(readMice(g.view().mice).length, 0); assert.equal(readMice(g.own(b.person.id)!.mice).filter(mouse => mouse.caught).length, 1, 'the other mice see it');
  g.stick(id, -1, -1); g.advance(20000); assert(Math.abs(a.x + HX - .04) < 1e-9 && Math.abs(a.z + HZ - .04) < 1e-9, 'but it stays in the house');
  // A ghost's squeak sounds like any other and pays nothing.
  g.act(id, { t: 'squeak', turn: 1 }); assert.deepEqual([g.view().fx.at(-1)!.t, g.view().fx.at(-1)!.tier, a.points], ['squeak', 0, 0]);
  // Haunting: float up to a real prop, take hold, and slide it. On the seeker's screens it is a prop that moves, as a disguised mouse does.
  const lonely = [-1.9, -1.5, -1, -.5, 0, .5, 1, 1.5, 1.9].flatMap(x => [-1.2, -.6, 0, .6, 1.2].map(z => [x, z] as const)).find(([x, z]) => g.state.props.every(prop => Math.hypot(prop.x - x, prop.z - z) > .4))!;
  g.stick(id, 0, 0); put(a, ...lonely); assert.equal(g.own(id)!.me!.haunt, -1); g.refuses(id, { t: 'haunt', turn: 1 }, /Float up to a prop/);
  const prop = g.state.props[0]; Object.assign(prop, { x: 1.3, z: .55 }); put(a, 1.32, .56); assert.equal(g.own(id)!.me!.haunt, prop.kind);
  g.act(id, { t: 'haunt', turn: 1 }); assert.deepEqual([a.x, a.z], [1.3, .55]); g.stick(id, -1, 0); g.look(SOUTH, [1.3, 0, .55]); g.advance(1000);
  assert(Math.abs(prop.x - (1.3 - SPEED.slide)) < .005, 'it slides at a disguise’s pace'); assert(g.own(id)!.me!.ride > 1000);
  const shown = readProps(g.view().props).find(item => item.id === prop.id)!; assert(Math.abs(shown.x - prop.x) < .001 && !shown.haunted, 'the seeker sees it move and is told nothing more');
  assert.equal(readProps(g.own(b.person.id)!.props!).filter(item => item.haunted).length, 1, 'the mice are told'); assert.equal(fxOf(g, 'spot').length, 0, 'a stare does not spot a haunted prop: that is how a patient seeker tells');
  g.refuses(b.person.id, { t: 'haunt', turn: 1 }, /Only a ghost/); g.refuses(id, { t: 'haunt', turn: 1 }, /strength/);
  // Fooled: the seeker pokes it. A miss as usual, and the ghost is paid.
  const left = g.view().left; g.act(SPECS, { t: 'poke', turn: 1, id: prop.id });
  assert.equal(g.view().left, left - RULES.missMs); assert.deepEqual(fxOf(g, 'fool').map(item => item.slot), [a.slot]); assert.equal(a.points, RULES.points.fool); assert.equal(who(g, id).turn, RULES.points.fool);
  g.advance(RULES.pokeMs); g.act(SPECS, { t: 'poke', turn: 1, id: prop.id }); assert.equal(a.points, RULES.points.fool, 'once a haunting');
  // It lets go after a while, and must rest before the next.
  g.advance(RULES.rideMs); const at = prop.x; g.advance(500); assert.equal(prop.x, at); assert.equal(g.own(id)!.me!.ride, 0); assert(g.own(id)!.me!.rest > 0); g.refuses(id, { t: 'haunt', turn: 1 }, /strength/);
  g.stick(id, 0, 0); put(a, prop.x, prop.z); g.advance(RULES.hauntMs); g.act(id, { t: 'haunt', turn: 1 }); g.advance(RULES.fooledMs + 100); g.act(SPECS, { t: 'poke', turn: 1, id: prop.id }); assert.equal(a.points, RULES.points.fool, 'a prop left alone a while is just a prop again');
});

test('a Shake: after a warning, every mouse still moving yelps and loses its disguise; one that froze is safe', () => {
  const g = game({ phones: 4, settings: { hiders: 0, seconds: 150 } }); g.start(); g.look(SOUTH, [-1.5, 0, 1]); g.refuses(SPECS, { t: 'shake', turn: 1 }, /once the hunt is on/); g.until(() => g.state.sub === 'hunt');
  const [a, b, c] = g.state.hiders; put(a, ...OPEN); put(b, 1.1, .5); put(c, ...HIDDEN); g.act(a.person.id, { t: 'disguise', turn: 1, on: true }); g.act(b.person.id, { t: 'disguise', turn: 1, on: true });
  g.refuses(a.person.id, { t: 'shake', turn: 1 }, /Only the glasses/); g.act(SPECS, { t: 'shake', turn: 1 }); assert.deepEqual([g.view().shakes, g.view().quake, fxOf(g, 'quake').length], [0, RULES.quakeMs, 1]); g.refuses(SPECS, { t: 'shake', turn: 1 }, /No shakes left/);
  // One slides on, one stops in time, one runs behind a wall.
  g.stick(a.person.id, 1, 0); g.stick(b.person.id, 1, 0); g.stick(c.person.id, 1, 0); g.advance(RULES.quakeMs - 300); g.stick(b.person.id, 0, 0); const id = b.id; g.advance(400);
  assert.deepEqual([a.kind >= 0, b.kind >= 0, b.id === id], [false, true, true]); assert.equal(g.view().quake, 0);
  const yelps = fxOf(g, 'yelp'); assert.equal(yelps.length, 2); assert(yelps.every(yelp => [a, c].some(mouse => Math.hypot(yelp.x - mouse.x, yelp.z - mouse.z) <= RULES.yelp + .02) && yelp.slot === undefined), 'a yelp is heard near its mouse and does not say whose');
  assert.equal(news(g.view(), fxOf(g, 'quake').at(-1)!), 'Shake! 2 mice yelped.'); assert.equal(a.caught, false, 'a Shake reveals; it does not catch');
});

test('rattling a table, bed or bench spots whoever is under it; an empty one costs a little time', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt();
  const [a, b] = g.state.hiders, seekerId = g.view().wearer!; put(a, ...TENT); put(b, TENT[0] + .1, TENT[1] + .1); g.advance(GRACE + 100);
  assert.equal(readMice(g.view().mice).length, 0, 'nobody shows under the tent'); g.refuses(SPECS, { t: 'poke', turn: 1, id: a.id }, /out of sight/);
  g.refuses(SPECS, { t: 'poke', turn: 1, id: RATTLE + D.furniture.findIndex(item => item.kind === 'sofa') }, /does not rattle/); g.refuses(SPECS, { t: 'poke', turn: 1, id: RATTLE + 400 }, /does not rattle/);
  const left = g.view().left; g.act(SPECS, { t: 'poke', turn: 1, id: RATTLE + tent }); g.advance(33);
  assert.deepEqual(fxOf(g, 'rattle').map(item => [item.kind, item.tier]), [[tent, 2]]); assert.equal(fxOf(g, 'spot').length, 2); assert(left - g.view().left < 200, 'a hit costs no time');
  assert.deepEqual(readMice(g.view().mice).map(mouse => mouse.exposed), [true, true], 'both show through the tent'); assert.equal(g.state.cast.find(person => person.id === seekerId)!.score, 2 * RULES.points.spot);
  g.advance(RULES.pokeMs); g.act(SPECS, { t: 'poke', turn: 1, id: a.id }); assert.equal(a.caught, true, 'and can be poked while they do');
  g.advance(RULES.pokeMs); const before = g.view().left; g.act(SPECS, { t: 'poke', turn: 1, id: RATTLE + D.furniture.findIndex(item => item.kind === 'cot') });
  assert.equal(g.view().left, before - RULES.rattleMs); assert.equal(fxOf(g, 'rattle').at(-1)!.tier, 0);
});

test('rattling the same occupied cover preserves the catch target and pays once per mouse', () => {
  const g = game({ phones: 3, settings: { hiders: 0 } }); g.hunt();
  const [a, b] = g.state.hiders;
  put(a, ...TENT); put(b, TENT[0] + .1, TENT[1] + .1);
  const rattle = () => g.act(SPECS, { t: 'poke', turn: 1, id: RATTLE + tent });
  rattle();
  const id = a.id, end = a.exposedUntil;
  g.advance(RULES.pokeMs + 50); rattle();
  assert.equal(a.id, id); assert.equal(a.exposedUntil, end);
  for (let i = 0; i < 6; i++) { g.advance(RULES.pokeMs + 100); rattle(); }
  assert(a.exposedUntil > end);
  assert.equal(g.state.seekPoints, 2 * RULES.points.spot);
});

test('a wrong poke in the last seconds ends the turn', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 45 } }); g.hunt(); g.until(() => g.view().left < 5000);
  g.look(SOUTH, [0, 0, 0]); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: readProps(g.view().props)[0].id }); g.advance(66);
  assert.equal(g.state.turns.phase, 'recap'); assert.equal(g.hider(g.state.hiders[0].person.id).points, RULES.points.survive);
});

test('crumbs: carried to any hole for points, replaced, shown to the seeker only in sight, and dropped where a mouse is caught', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id, crumb = { ...g.state.crumbs[0] }, mine = () => readCrumbs(g.own(id)!.crumbs), at = (x: number, z: number) => mine().some(item => Math.abs(item.x - x) < 6e-4 && Math.abs(item.z - z) < 6e-4);
  assert.deepEqual(g.view().crumbs, [], 'hidden with the house during the hide'); assert.equal(mine().length, RULES.crumbs);
  put(hider, crumb.x, crumb.z); g.advance(66); assert.equal(g.own(id)!.me!.carry, 0, 'crumbs wait for the hunt'); put(hider, 0, 0); g.advance(HIDE + 100);
  put(hider, crumb.x, crumb.z); g.advance(66); assert.equal(g.own(id)!.me!.carry, 1); assert.equal(at(crumb.x, crumb.z), false);
  const other = g.state.crumbs[0]; put(hider, other.x + .2, other.z); put(hider, other.x, other.z); g.advance(66); assert.equal(g.state.crumbs.includes(other), true, 'one at a time');
  put(hider, ...OPEN); g.advance(RULES.crumbMs); assert.equal(g.state.crumbs.length, RULES.crumbs - 1, 'the house holds ten, counting the one being carried');
  for (const [i, hole] of D.holes.entries()) {
    hider.carry = 1; put(hider, ...settle(D, hole.x + hole.nx * .04, hole.z + hole.nz * .04, false)); g.advance(66);
    assert.equal(hider.carry, 0); assert.equal(hider.points, RULES.points.crumb * (i + 1)); assert.deepEqual([fxOf(g, 'home').at(-1)!.kind, fxOf(g, 'home').at(-1)!.x, fxOf(g, 'home').at(-1)!.tier], [i, hole.x, 1], 'the seeker hears which hole');
  }
  g.advance(RULES.crumbMs + 100); assert.equal(g.state.crumbs.length, RULES.crumbs);
  hider.carry = 1; put(hider, ...OPEN); g.advance(100); g.act(SPECS, { t: 'poke', turn: 1, id: hider.id });
  assert.equal(g.state.crumbs.some(item => item.x === OPEN[0] && item.z === OPEN[1]), true); assert.equal(hider.points, RULES.points.crumb * D.holes.length);
});

test('the golden crumb: announced by its room, far from any hole, slow to carry, worth three ordinary ones; then another', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 150 } }); g.hunt(); const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...HIDDEN); g.look(SOUTH, [0, 0, 1]);
  g.advance(RULES.goldMs[0] - 500); assert.equal(g.state.crumbs.some(crumb => crumb.gold), false); g.advance(600);
  const gold = g.state.crumbs.find(crumb => crumb.gold)!, [told] = fxOf(g, 'gold'), room = roomAt(D, gold.x, gold.z); assert(gold && told); assert.equal(told.kind, room, 'everybody is told which room');
  assert(D.holes.every(hole => Math.hypot(hole.x - gold.x, hole.z - gold.z) >= 1)); assert(Math.abs(told.x - (D.rooms[room].x0 + D.rooms[room].x1) / 2) < .001, 'and not where in it');
  assert.equal(readCrumbs(g.own(id)!.crumbs).filter(crumb => crumb.gold).length, 1); assert.equal(g.state.crumbs.length, RULES.crumbs + 1, 'it is one more than the house holds');
  put(hider, gold.x, gold.z); g.advance(66); assert.equal(g.own(id)!.me!.carry, 2);
  put(hider, ...OPEN); g.stick(id, 1, 0); g.advance(330); assert(Math.abs(hider.x - (OPEN[0] + SPEED.run * SPEED.gold * .33)) < .004, 'heavy'); g.stick(id, 0, 0);
  const hole = D.holes[0]; put(hider, ...settle(D, hole.x + hole.nx * .04, hole.z + hole.nz * .04, false)); g.advance(66);
  assert.deepEqual([hider.carry, hider.points, fxOf(g, 'home').at(-1)!.tier], [0, RULES.points.gold, 2]); assert.equal(RULES.points.gold, 3 * RULES.points.crumb);
  g.advance(RULES.goldMs[1] - 500); assert.equal(g.state.crumbs.some(crumb => crumb.gold), false); g.advance(600); assert.equal(g.state.crumbs.filter(crumb => crumb.gold).length, 1, 'the next appears a while after the last went home');
});

test('house rules: with the lights out the seeker’s screens get only what the torch is on; a feast doubles the crumbs', () => {
  const g = game({ phones: 2, settings: { hiders: 0, rule: 'torch' } }); g.hunt(); const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...OPEN);
  g.look(SOUTH, [-1.5, 0, 1]); g.advance(100); assert.equal(inSight(D, SOUTH, ...OPEN, TALL.mouse), true); assert.equal(readMice(g.view().mice).length, 0, 'in plain sight but in the dark'); assert.equal(g.own(id)!.me!.watch, 0);
  assert(readProps(g.view().props).every(prop => Math.hypot(prop.x + 1.5, prop.z - 1) <= RULES.torch + .01)); assert.equal(g.view().rule, 1);
  g.look(SOUTH, [OPEN[0] + .2, 0, OPEN[1]]); g.advance(100); assert.equal(readMice(g.view().mice).length, 1, 'the torch finds it'); assert.equal(g.own(id)!.me!.watch, 3);
  const feast = game({ phones: 2, settings: { hiders: 0, rule: 'feast' } }); feast.start(); assert.equal(feast.state.crumbs.length, RULES.crumbs * 2); assert.equal(feast.state.stock.crumbMs, RULES.crumbMs / 2);
});

test('Velvet paws is private, requires two distinct pads and a disguise, and spends only full-speed hunt time', () => {
  const g = game({ phones: 3, settings: { hiders: 0 } }); g.start();
  const start = g.now, [hider, other] = g.state.hiders, id = hider.person.id, me = () => g.own(id)!.me!;
  const pad = (i: number) => { const { x, z } = D.gadgets[i]; put(hider, x, z); g.advance(99); };
  pad(0); pad(0); assert.equal(me().scouted, 1); assert.equal(me().quiet, 0);
  put(hider, ...TENT); g.refuses(id, { t: 'disguise', turn: 1, on: true }, /No room/); assert(!me().tried);
  pad(1); assert.equal(me().quiet, 0); put(hider, ...OPEN);
  g.act(id, { t: 'disguise', turn: 1, on: true }); assert.equal(me().quiet, 5000); assert(me().tried);
  assert.equal(g.own(other.person.id)!.me!.quiet, 0);
  assert(!/quiet|scouted|tried/.test(JSON.stringify(g.view())));
  assert.deepEqual([hider.points, hider.done, fxOf(g, 'prank').length, g.state.dust.length], [0, 0, 0, 0]);
  g.look(null); g.advance(6000); g.look(SOUTH, [1.5, 0, 1]);
  g.until(() => g.state.sub === 'hunt'); assert(g.now - start >= HIDE + 3000);
  const move = (speed: number) => { put(hider, -.25, .1); g.stick(id, 0, speed); g.until(() => hider.z > .42); g.stick(id, 0, 0); };
  move(1); assert.equal(me().quiet, 5000);
  g.act(id, { t: 'disguise', turn: 1, on: false }); move(.5); assert.equal(me().quiet, 5000);
  move(1); const left = me().quiet; assert(left > 0 && left < 5000 && !me().dusty); g.advance(6000); assert.equal(me().quiet, left);
  assert.equal(g.state.dust.length + fxOf(g, 'door').length, 0);
  while (me().quiet > 0) move(1);
  move(1); assert(g.state.dust.length && fxOf(g, 'door').length);
});

test('the opening phone camera points down the trail with room for a first step in every starting slot', () => {
  for (const h of HOUSES) for (const queue of floorOf(h).starts) for (const [x, z] of queue.slice(0, Math.ceil(31 / h.holes.length))) {
    // Mice reach the phone with their heading rounded to whole degrees.
    const angle = Math.round(openingHeading(h, x, z) * 180 / Math.PI) * Math.PI / 180;
    const push = turnStick({ x: 0, y: -1 }, angle - Math.PI);
    assert(guideTo(h, x, z, 0).slice(0, 4).some(([a, b]) => (a - x) * push.x + (b - z) * push.y > .025), h.name);
    for (let step = 1; step <= 16; step++) {
      const length = SPEED.run * .5 * step / 16;
      assert(standable(h, x + length * push.x, z + length * push.y, false), `${h.name} at ${x},${z}`);
    }
  }
});

test('following the stick arrow with eight-way input clears the bends to two pads', () => {
  for (const h of HOUSES) for (const queue of floorOf(h).starts) {
    let [x, z] = queue[0], mask = 0;
    const yaw = openingHeading(h, x, z) - Math.PI;
    for (let step = 0; step < 100; step++) {
      const heading = guideHeading(h, x, z, guideTo(h, x, z, mask));
      const angle = Math.round((Math.PI - heading + yaw) * 4 / Math.PI) * Math.PI / 4;
      const push = turnStick({ x: Math.sin(angle), y: -Math.cos(angle) }, yaw);
      for (let tick = 0; tick < 6; tick++) {
        [x, z] = settle(h, x + push.x * SPEED.run / 30, z + push.y * SPEED.run / 30, false);
        const pad = h.gadgets.findIndex(g => Math.hypot(g.x - x, g.z - z) < RULES.reach);
        if (pad >= 0) mask |= 1 << pad;
      }
      if (padCount(mask) >= 2) break;
    }
    assert.equal(padCount(mask), 2, h.name);
  }
});

test('phone route guides every spawn to two reachable pads in succession and back to a hole', () => {
  for (const house of HOUSES) for (const hole of house.holes) {
    let [x, z] = doorstep(hole), mask = 0;
    for (let i = 0; i < 3; i++) {
      for (const [px, pz] of guideTo(house, x, z, i === 2 ? null : mask)) {
        assert(standable(house, px, pz, false)); assert(Math.hypot(x - px, z - pz) < .1);
        x = px; z = pz;
      }
      if (i === 2) assert(house.holes.some(h => Math.hypot(h.x - x, h.z - z) < RULES.drop));
      else {
        const pad = house.gadgets.findIndex(g => Math.hypot(g.x - x, g.z - z) < RULES.reach);
        assert(pad >= 0 && !(mask >> pad & 1)); mask |= 1 << pad;
      }
    }
  }
});

test('leads: a running mouse swings doors and trails dust the seeker sees only in sight; a tiptoe or a disguise leaves neither', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }), AWAY: Vec3 = [1.5, 0, 1]; g.start(); g.look(SOUTH, AWAY);
  const [hider] = g.state.hiders, id = hider.person.id, cross = (push: number) => { put(hider, -.25, .1); g.stick(id, 0, push); g.until(() => hider.z > .42); g.stick(id, 0, 0); g.advance(1600); };
  cross(1); assert.equal(g.state.dust.length, 0, 'no leads before the hunt'); assert.equal(fxOf(g, 'door').length, 0); g.until(() => g.state.sub === 'hunt');
  put(hider, -.25, .1); g.stick(id, 0, 1); g.advance(200); assert.equal(g.own(id)!.me!.dusty, true); cross(1);
  const door = D.doors.findIndex(item => item.x === -.25 && item.z === .25); assert.deepEqual(fxOf(g, 'door').map(item => [item.kind, item.x, item.z]), [[door, -.25, .25]], 'the door is left swinging');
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

test('gadgets: a mouse that steps up to one sets it off for points, once each a turn, with a bonus for every one in the house', () => {
  for (const house of HOUSE_IDS) {
    const g = game({ phones: 2, settings: { hiders: 0, seconds: 150, house } }), h = houseOf(house), all = h.gadgets.length; g.start();
    const [hider] = g.state.hiders, id = hider.person.id; put(hider, h.gadgets[0].x, h.gadgets[0].z); g.advance(100); assert.equal(hider.done, 0, 'not during the hide'); g.until(() => g.state.sub === 'hunt');
    g.advance(66); assert.equal(hider.points, RULES.points.gadget); assert.deepEqual(fxOf(g, 'prank').map(item => [item.kind, item.x, item.z]), [[0, h.gadgets[0].at[0], h.gadgets[0].at[2]]], 'the seeker hears it, where the gadget is');
    g.advance(500); assert.equal(hider.points, RULES.points.gadget, 'once'); assert.equal(g.own(id)!.me!.done, 1);
    for (const gadget of h.gadgets.slice(1)) { put(hider, gadget.x + .03, gadget.z); g.advance(66); }
    assert.equal(g.own(id)!.me!.done, (1 << all) - 1); assert.equal(hider.points, RULES.points.gadget * all + RULES.points.tour, house);
  }
});

test('squeaks pay more the bolder they are, are blurred for the seeker, and need a breath between', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 150 } }); g.start();
  const [hider] = g.state.hiders, id = hider.person.id; g.refuses(id, { t: 'squeak', turn: 1 }, /once the hunt is on/); g.advance(HIDE + 100);
  const squeak = (tier: number) => { g.advance(RULES.squeakMs + 33); const before = hider.points; g.act(id, { t: 'squeak', turn: 1 }); const fx = g.view().fx.at(-1)!; assert.deepEqual([fx.t, fx.tier, fx.slot], ['squeak', tier, undefined]); assert.equal(hider.points - before, RULES.points.squeak[tier]); return fx; };
  put(hider, ...HIDDEN); squeak(0);
  g.refuses(id, { t: 'squeak', turn: 1 }, /breath/); assert(g.own(id)!.me!.squeak > RULES.squeakMs - 1000);
  put(hider, ...OPEN); g.look(SOUTH, [-1.5, 0, 1]); squeak(1); g.look(SOUTH, [OPEN[0], 0, OPEN[1]]);
  const blurred = Array.from({ length: 9 }, () => squeak(2)), far = blurred.map(fx => Math.hypot(fx.x - OPEN[0], fx.z - OPEN[1]));
  assert(far.every(d => d <= RULES.blur + .001) && far.some(d => d > .03) && new Set(far.map(d => d.toFixed(3))).size > 5, 'near the mouse but not on it');
  assert.equal(hider.heat, 0, 'squeaking is not moving');
});

test('losing sight of the wearer cannot open the hunt during hiding, even inside the grace period', () => {
  for (const gap of [1400, 13000]) {
    const g = game({ phones: 2, settings: { hiders: 0 } }); g.start();
    const [mouse] = g.state.hiders, id = mouse.person.id, turn = g.state.turns.turn;
    g.advance(HIDE - 1200); g.look(null); g.advance(100);
    const hide = g.view().hide;
    g.stick(id, 1, 0); const before = [mouse.x, mouse.z];
    g.advance(gap);
    assert.deepEqual([g.view().sub, g.view().hide, mouse.x, mouse.z], ['hide', hide, ...before]);
    assert(hide > 1000 && hide <= 1200);
    g.refuses(id, { t: 'squeak', turn }, /glasses/i);
    assert.equal(mouse.points, 0);
    g.stick(id, 0, 0); g.look(SOUTH); g.until(() => g.view().phase === 'live');
    g.until(() => g.view().sub === 'hunt', 1800);
    assert(g.view().left <= 90000 && g.view().left > 89800);
  }
});

test('squeaks, shake warnings and action deadlines use only time in play across repeated pauses', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt();
  const [mouse] = g.state.hiders, id = mouse.person.id, turn = g.state.turns.turn;
  g.act(id, { t: 'squeak', turn }); g.act(SPECS, { t: 'shake', turn });
  const timers = () => [g.view().left, g.view().quake, g.own(id)!.me!.squeak].map(Math.round);
  for (const gap of [700, 16000, 3800]) {
    g.look(null); g.advance(100); const held = timers();
    g.advance(gap);
    assert.deepEqual(timers(), held);
    g.refuses(id, { t: 'disguise', on: true, turn }, /glasses/i);
    g.look(SOUTH); g.until(() => g.view().phase === 'live', 1500);
    assert.deepEqual(timers(), held);
    assert(Number.isFinite(mouse.speed));
    g.refuses(id, { t: 'squeak', turn }, /breath/);
  }
  g.advance(RULES.squeakMs); g.act(id, { t: 'squeak', turn });
  const latest = fxOf(g, 'squeak').at(-1)!;
  assert.equal(latest.at, g.now);
  assert.equal(g.view().quake, 0);
});

test('a dropped headset pauses the room and gives the time back', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt(); g.advance(5000);
  const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...OPEN); g.stick(id, 1, 0); g.look(null); g.advance(3000);
  assert.equal(g.view().phase, 'paused'); assert.equal(g.view().pose, null); const left = g.view().left, x = hider.x; assert.equal(x, OPEN[0], 'the mouse never moved in the grace period');
  g.stick(id, 0, 0); // The disabled phone pad releases even if the thumb is still down.
  g.advance(10000); assert.equal(g.view().left, left); assert.equal(hider.x, x, 'nobody moves while paused');
  assert.deepEqual([g.view().mice, g.view().props, g.view().dust], [[], [], []], 'no head, no sight');
  g.look(SOUTH); g.advance(1000); assert.equal(g.view().phase, 'live'); assert(Math.abs(g.view().left - left) < 500); g.stick(id, -1, 0); g.advance(300); assert(hider.x < x);
  rules.onPresenceChange(g.state, SPECS, false, g.now); g.advance(3000); assert.equal(g.view().phase, 'paused', 'a disconnected seat counts as off even if input lingers');
  rules.onPresenceChange(g.state, SPECS, true, g.now); g.advance(1500); assert.equal(g.view().phase, 'live');
});

test('a phone that locks or drops: its mouse stands still a moment, then the computer hides it until the phone is back', () => {
  const g = game({ phones: 2, settings: { hiders: 0 } }); g.hunt(); const [hider] = g.state.hiders, id = hider.person.id; put(hider, ...OPEN); g.look(SOUTH, [-1.5, 0, 1]);
  g.stick(id, 1, 0); g.advance(300); rules.onPresenceChange(g.state, id, false, g.now); const stopped = hider.x; g.advance(RULES.absentMs - 200); assert.equal(hider.x, stopped, 'a blip is not taken over');
  g.until(() => hider.kind >= 0 && Math.hypot(hider.x - stopped, hider.z - OPEN[1]) > .2, 60000); assert(hider.auto, 'the computer has tucked it away somewhere else, in disguise');
  g.until(() => g.view().left < 30000); assert.equal(hider.squeakAt, 0, 'it hides; it does not squeak for points'); assert.equal(hider.caught, false);
  rules.onPresenceChange(g.state, id, true, g.now); g.advance(66); assert.equal(hider.auto, null); const x = hider.x; g.stick(id, -1, 0); g.advance(660); assert(hider.x < x || hider.kind >= 0 && Math.abs(hider.x - x) < .1, 'the stick is theirs again');
  g.until(() => g.state.turns.phase === 'recap'); assert(hider.points >= RULES.points.survive, 'and surviving still pays');
});

test('a sleeping phone leaves the golden crumb for others, keeps earned points and gets no computer bonuses', () => {
  const g = game({ phones: 2, settings: { hiders: 0, seconds: 45 } }); g.hunt();
  const [mouse] = g.state.hiders, id = mouse.person.id;
  g.act(id, { t: 'squeak', turn: 1 }); const earned = mouse.person.score; assert(earned > 0);
  put(mouse, ...OPEN); mouse.carry = 2; rules.onPresenceChange(g.state, id, false, g.now);
  g.until(() => !!mouse.auto); assert.equal(mouse.carry, 0); assert(g.state.crumbs.some(crumb => crumb.gold));
  const pad = g.state.house.gadgets[0]; put(mouse, pad.x, pad.z); g.advance(33); assert.equal(mouse.done, 0);
  g.until(() => g.state.turns.phase === 'recap');
  assert.equal(mouse.carry, 0); assert.equal(mouse.points, earned); assert.equal(mouse.person.score, earned);
});

test('play again keeps the wearer: nothing remembers who wore, whatever order the seats joined in and whatever the seed', () => {
  const { players } = game({ phones: 3 }), late = [...players.slice(1), players[0]];
  for (let i = 0; i < 6; i++) {
    const s = rules.create({ roomId: 'tea-tour', roundId: String(i), players: late, seed: 33 + i, nowMs: 0 }, rules.validateSettings({ hunts: 3 }));
    assert.deepEqual(s.turns.order, [SPECS, SPECS, SPECS]); assert.deepEqual(s.cast.map(person => person.id), [SPECS, 'p0', 'p1', 'p2', 'bot-1'], 'the giant first, though its seat joined last');
    rules.dispose(s);
  }
});

test('skipping a hunt: only a phone, and only once the glasses have been off a head for a minute before it; the same giant’s next hunt follows, or the results', () => {
  const g = game({ phones: 2, settings: { hiders: 0, hunts: 3 } }), no = /only once the glasses have been off for a minute/;
  g.advance(SKIP_MS - 1000); assert.equal(g.view().skip, false); g.refuses('p0', { t: 'pass', turn: 1 }, no);
  // On a head the glasses are never skipped, however long they take: not while the house is still being put down (the pose says not worn yet), and not once they are ready.
  g.look(SOUTH, [0, 0, 0], false, .45, true); g.advance(90000); assert.deepEqual([g.view().phase, g.view().skip], ['handoff', false]); g.refuses('p1', { t: 'pass', turn: 1 }, no);
  g.look(SOUTH); g.advance(700); assert.equal(g.view().phase, 'ready'); g.advance(30000); assert.equal(g.view().skip, false); g.refuses('p0', { t: 'pass', turn: 1 }, no);
  // They come off before Start. A minute later, and not before, the phones are offered the skip; the glasses' own seat and a screen outside the game are not.
  g.look(null); g.advance(3000); assert.equal(g.view().phase, 'handoff'); g.advance(SKIP_MS - 4000); assert.equal(g.view().skip, false); g.refuses('p0', { t: 'pass', turn: 1 }, no); g.advance(4100); assert.equal(g.view().skip, true);
  g.refuses(SPECS, { t: 'pass', turn: 1 }, /Only a phone/); g.refuses('tv', { t: 'pass', turn: 1 }, /Only a phone/); g.act('p1', { t: 'pass', turn: 1 });
  assert.deepEqual([g.view().wearer, g.view().turn, g.view().nth, g.view().phase, g.view().sub, g.view().skip, fxOf(g, 'skip').length], [SPECS, 2, 2, 'handoff', 'wait', false, 1], 'straight to the same giant’s next hunt, with no recap, and the minute starts again');
  assert.equal(news(g.view(), fxOf(g, 'skip')[0]), 'That hunt was skipped.'); g.refuses('p0', { t: 'pass', turn: 2 }, no);
  // Glasses that have dropped out of the room are off, whatever they last sent; back and worn, they are not.
  g.look(SOUTH); rules.onPresenceChange(g.state, SPECS, false, g.now); g.advance(SKIP_MS + 100); assert.deepEqual([g.view().phase, g.view().skip], ['handoff', true]);
  rules.onPresenceChange(g.state, SPECS, true, g.now); g.advance(700); assert.deepEqual([g.view().phase, g.view().skip], ['ready', false]); g.refuses('p0', { t: 'pass', turn: 2 }, no);
  g.act(SPECS, { t: 'start', turn: 2 }); g.advance(SKIP_MS + 100); g.refuses('p0', { t: 'pass', turn: 2 }, no); assert.equal(g.view().wearer, SPECS, 'and a hunt that is on is never skipped');
  // Every hunt skipped: the game ends with nothing scored rather than waiting for ever, and the giant is still in the results.
  const shy = game({ phones: 2 }); for (const turn of [1, 2]) { assert.equal(shy.view().wearer, SPECS); shy.advance(SKIP_MS + 100); shy.act('p0', { t: 'pass', turn }); }
  assert.equal(shy.view().phase, 'finale'); shy.advance(9100); assert.equal(rules.outcome(shy.state).complete, true); assert.deepEqual(rules.outcome(shy.state).rows.map(row => [row.playerId, row.score]), [[SPECS, 0], ['p0', 0], ['p1', 0]]);
  // The glasses alone: there is no phone to skip anything, and the room waits.
  const solo = game({ phones: 0 }); solo.advance(SKIP_MS * 3); assert.equal(solo.view().phase, 'handoff'); solo.refuses(SPECS, { t: 'pass', turn: 1 }, /Only a phone/);
});

test('a tour plays a different house each hunt; a chosen house stays', () => {
  const g = game({ phones: 1, settings: { house: 'tour', hiders: 0, hunts: 4 } }), seen = [g.view().house], skip = (room: Game, turn: number) => { room.advance(SKIP_MS + 100); room.act('p0', { t: 'pass', turn }); };
  g.start(); for (const prop of g.state.props) assert(standable(g.state.house, prop.x, prop.z, true, .05)); g.state.turns.phase = 'handoff'; g.state.sub = 'wait'; g.look(null);
  for (let turn = 1; turn < HOUSES.length; turn++) { skip(g, turn); seen.push(g.view().house); }
  assert.deepEqual([...seen].sort(), HOUSES.map(h => h.index), `the houses in turn (${seen})`);
  const fixed = game({ phones: 3, settings: { house: 'toyshop' } }); skip(fixed, 1); assert.equal(fixed.view().house, 2); assert.equal(fixed.state.house.id, 'toyshop');
});

test('computer mice play a whole solo turn in every house: they stay on the floor, use the whole house, hide from a stare, and nothing unseen is sent', () => {
  for (const [i, seed] of [3, 5, 8, 13].entries()) {
    const g = game({ phones: 0, seed, settings: { house: HOUSE_IDS[i] } }), h = g.state.house; g.start(); let disguised = 0, ticks = 0; const rooms = new Set<number>();
    // A seeker who circles the house, sweeping the gaze across the floor, shaking it once and poking whatever is in the middle of the gaze now and then.
    g.until(() => {
      const t = g.now / 1000, head: Vec3 = [Math.sin(t / 7) * 3, 1.4 + Math.sin(t / 3), Math.cos(t / 7) * 2.6]; g.look(head, [Math.sin(t * 1.1) * 1.8, 0, Math.cos(t * .7) * 1.2]);
      for (const hider of g.state.hiders) { if (!hider.caught) assert(standable(h, hider.x, hider.z, hider.kind >= 0, .0279), `bot at ${hider.x},${hider.z}`); rooms.add(roomAt(h, hider.x, hider.z)); if (g.state.sub === 'hunt' && !hider.caught) { ticks++; if (hider.kind >= 0) disguised++; } }
      if (g.state.sub === 'hunt' && g.state.shakes && g.view().left < 60000) g.act(SPECS, { t: 'shake', turn: 1 });
      const mouse = g.state.sub === 'hunt' && g.now % 4000 < 34 && readMice(g.view().mice)[0]; if (mouse) try { g.act(SPECS, { t: 'poke', turn: 1, id: mouse.id }); } catch { /* Too quick. */ }
      return g.state.turns.phase === 'recap';
    });
    assert(disguised / ticks > .25 && disguised / ticks < .98, `${h.name}: bots disguise in sight and run in cover (${(disguised / ticks).toFixed(2)})`); assert(rooms.size >= 5, `bots spread through the house (${rooms.size} rooms)`);
    assert(g.state.props.every(prop => standable(h, prop.x, prop.z, true, .0279)), 'a prop a ghost slid is still on free floor');
    assert(g.state.cast.every(person => !person.bot || person.score === 0) && g.state.hiders.every(hider => hider.points === 0), 'and score nothing: they are quarry');
  }
});

test('computer mice are quarry, not rivals: they fetch and meddle for no points, while a person who only fetches crumbs scores well', () => {
  let bots = 0, jobs = 0, person = 0; const seeds = [2, 4, 6, 9];
  for (const seed of seeds) {
    const g = game({ phones: 1, seed }); g.start(); g.look([0, 3, 6], [0, 9, 20]);
    const me = g.state.hiders.find(hider => !hider.person.bot)!, near = <T extends { x: number; z: number }>(items: readonly T[]) => [...items].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    let tick = 0; const seen = new Set<number>();
    g.until(() => {
      for (const item of g.state.fx) if ((item.t === 'home' || item.t === 'prank') && !seen.has(item.n)) { seen.add(item.n); jobs++; }
      // The plainest play a person has: walk to the nearest crumb, carry it to the nearest hole, repeat.
      if (tick++ % 6 === 0) { const goal = near<{ x: number; z: number }>(me.carry ? D.holes : g.state.crumbs), path = goal ? route(D, me.x, me.z, goal.x, goal.z) : [], [x, z] = path.find(point => Math.hypot(point[0] - me.x, point[1] - me.z) > .05) ?? path.at(-1) ?? [me.x, me.z], far = Math.hypot(x - me.x, z - me.z) || 1; g.stick(me.person.id, (x - me.x) / far, (z - me.z) / far); }
      return g.state.turns.phase === 'recap';
    });
    for (const hider of g.state.hiders) if (hider.person.bot) bots += hider.points + hider.person.score; else person += hider.points;
  }
  const human = person / seeds.length; if (process.env.TEAPOT_BALANCE) console.log(`crumb-fetching person ${human.toFixed(1)} a turn; ${jobs} crumbs home and gadgets set off in ${seeds.length} turns, the person's included`);
  assert.equal(bots, 0, 'a computer mouse never scores'); assert(human >= 20, `a person fetching crumbs makes ${human.toFixed(1)} a turn`);
  assert(jobs > person / RULES.points.crumb, 'and the computer mice still carry crumbs home and set off gadgets, which are leads for the seeker');
});

test('every event the room can hear, and every cue between turns, has a sound of its own', () => {
  const plain = ['spot', 'catch', 'miss', 'rattle', 'squeak', 'door', 'home', 'hunt', 'over', 'pop', 'quake', 'yelp', 'fool', 'gold', 'skip'] as const, heard = new Set<string>();
  const hear = (house: number, t: Fx['t'], more: Partial<Fx> = {}) => { const name = cue({ n: 1, at: 0, t, x: 0, z: 0, ...more }, null, HOUSES[house])?.name; assert(name && RECIPES[name], `${t} ${JSON.stringify(more)} in ${HOUSES[house].name}`); heard.add(name); return name; };
  for (const t of plain) hear(0, t);
  assert.notEqual(hear(0, 'quake', { tier: 1 }), hear(0, 'quake'), 'the rumble and the thump'); assert.notEqual(hear(0, 'home', { tier: 2 }), hear(0, 'home', { tier: 1 }), 'a golden crumb home');
  // Each gadget sounds like itself (the chapel bell is not the bell that opens the hunt), and no two in a house sound the same.
  for (const house of HOUSES) assert.deepEqual(house.gadgets.map((gadget, kind) => hear(house.index, 'prank', { kind })), house.gadgets.map(gadget => gadget.name === 'bell' ? 'toll' : gadget.name), house.name);
  for (const house of HOUSES) assert.equal(new Set(house.gadgets.map(gadget => gadget.name)).size, house.gadgets.length, house.name);
  for (const name of [...Object.values(CUES), 'resume', 'tick', 'lift', 'place', ...OWN]) { assert(RECIPES[name], name); heard.add(name); }
  assert.deepEqual(Object.keys(RECIPES).filter(name => !name.startsWith('bed:') && !heard.has(name)), [], 'no sound without an event');
});
