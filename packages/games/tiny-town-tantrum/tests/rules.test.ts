import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR, CHUTE, DIZZY, DRIVE, FLAT, FLY, HAND, HELD, LOTS, RAY, SHOP, SHOPS, SKIP_MS, STARE, keepOnStreet, lotDistance, node, zapNeed } from '../src/model';
import { rules } from '../src/server';
import { SPECS, STEP, game, type Game, type Hand } from './harness';

const NO_BOTS = { bots: 'off' }, shop = LOTS[SHOPS[0]], house = LOTS.find(lot => lot.kind === 'house')!;
/** Put a driver's vehicle somewhere on the streets. */
const place = (g: Game, id: string, x: number, z: number) => { const car = g.car(id); [car.x, car.z] = keepOnStreet(x, z, g.sim.district); car.vx = car.vz = 0; return car; };
/** The kerb at a shop's town-side corner, and a spot beside the ray. */
const kerb = (index = 0): [number, number] => { const lot = LOTS[SHOPS[index]]; return [lot.x + Math.sign(-lot.x) * .075, lot.z + Math.sign(-lot.z) * .075]; };
/** One battery from shop to ray, by moving the vehicle (driving is tested on its own). */
function deliver(g: Game, id: string, index = 0) {
  g.until(() => !g.sim.stock[index] && !g.sim.flat[SHOPS[index]], 20000); place(g, id, ...kerb(index)); g.advance(STEP * 2); assert(g.car(id).cargo, 'picked up a battery');
  place(g, id, RAY.x + .05, RAY.z); g.advance(STEP * 2); assert(!g.car(id).cargo, 'delivered it');
}

test('settings, inputs and actions are validated', () => {
  assert.deepEqual(rules.validateSettings({}), { seconds: 60, turns: 3, district: 'mix', bots: 'auto', extraCharge: false });
  assert.throws(() => rules.validateSettings({ turns: 2 }), /1, 3 or 6 turns/); assert.throws(() => rules.validateSettings({ format: 'tour' }), /Invalid/);
  for (const extraCharge of ['false', null, 1, {}]) assert.throws(() => rules.validateSettings({ extraCharge }), /Extra charge/);
  assert.throws(() => rules.validateSettings({ seconds: 5 }), /60, 90 or 120/); assert.throws(() => rules.validateSettings({ extra: 1 }), /Invalid/);
  assert.equal(rules.parseInput(null), null);
  const steer = rules.parseInput({ k: 'd', x: 100, z: 100, b: 3 }); assert(steer?.k === 'd' && Math.abs(Math.hypot(steer.x, steer.z) - 1) < 1e-9 && steer.b === 3, 'a corner of the stick is clamped to full speed');
  for (const bad of [{ k: 'd', x: 101, z: 0, b: 0 }, { k: 'd', x: .5, z: 0, b: 0 }, { k: 'd', x: 0, z: 0 }, { k: 'h', t: 1, p: [1, 2, 3] }, { k: 'h', t: 'now', p: [] }, { k: 'x' }, 7, 'go']) assert.throws(() => rules.parseInput(bad));
  for (const bad of [{ kind: 'start' }, { kind: 'fire', turn: 1 }, { kind: 'start', turn: 1, extra: true }, null]) assert.throws(() => rules.parseAction(bad));
  assert.throws(() => rules.validateStart!([{ id: 'a', name: 'A', color: '#fff' }], rules.validateSettings({})), /No glasses yet/);
});

test('one person alone: the glasses seat is the giant and four computer drivers fill the town', () => {
  const g = game({ phones: 0 });
  assert.deepEqual(g.view().roster.map(seat => seat.bot), [false, true, true, true, true]);
  assert.equal(g.view().wearer, SPECS); assert.equal(g.view().drivers.length, 4); assert.equal(g.view().turns, 3);
  g.hands(); g.until(() => g.view().phase === 'ready'); g.advance(45000); assert.equal(g.view().phase, 'ready', 'solo still waits for space confirmation');
  g.start();
  // Left alone, the computer drivers fetch batteries and fire the ray.
  g.until(() => g.sim.zaps >= 1, 60000);
  assert(g.sim.tally.delivered + g.sim.tally.stars >= g.sim.need);
});
test('everyone on a phone drives; computer drivers make it four vehicles, and leave when enough people drive', () => {
  assert.deepEqual(game({ phones: 1 }).view().roster.map(seat => seat.bot), [false, false, true, true, true]);
  assert.equal(game({ phones: 3 }).view().drivers.length, 4);
  assert.deepEqual(game({ phones: 4 }).view().drivers, ['p0', 'p1', 'p2', 'p3']);
  const full = game({ phones: 8 }).view();
  assert.equal(full.drivers.length, 8); assert(full.roster.every(seat => !seat.bot)); assert.equal(full.need, zapNeed(8));
  assert.deepEqual(game({ phones: 1, settings: NO_BOTS }).view().drivers, ['p0']);
  // The giant is a player with the name and colour typed in the lobby.
  assert.deepEqual(full.roster[0], { id: SPECS, name: 'Glasses', color: '#ffffff', bot: false });
});

test('a turn waits for the glasses, starts on the Start button and not on a stray pinch', () => {
  const g = game({ settings: NO_BOTS }), driver = 'p0';
  g.advance(3000); assert.equal(g.view().phase, 'handoff');
  g.hands(); g.until(() => g.view().phase === 'ready');
  g.hands(null, { at: [0, .3, 0], pinch: true }); g.advance(300); g.hands(); g.advance(300);
  assert.equal(g.view().phase, 'ready');
  // Nobody swings an arm until the giant says there is room: with people in the room the turn never starts by itself.
  g.advance(45000); assert.equal(g.view().phase, 'ready');
  g.refuses(driver, { kind: 'start', turn: g.view().turn }, /Only the giant/); g.refuses(SPECS, { kind: 'start', turn: 99 }, /turn is over/);
  g.refuses(driver, { kind: 'skip', turn: g.view().turn }, /has the glasses on/);
  g.act(SPECS, { kind: 'start', turn: g.view().turn });
  assert.equal(g.view().phase, 'live'); assert.deepEqual(g.view().drivers, [driver]);
  g.refuses(driver, { kind: 'skip', turn: g.view().turn }, /Too late/);
});

test('a hand resting on the town does nothing, however long', () => {
  const g = game({ settings: NO_BOTS }); g.start();
  const id = g.view().drivers[0], car = place(g, id, ...kerb());
  // Palm flat on the car and the shop beside it for ten seconds, then sliding slowly across the street.
  g.hands(null, { at: [car.x, .02, car.z] }); g.advance(10000);
  g.sweep('right', [car.x, .02, car.z], [car.x + .2, .02, car.z + .1], 2500);
  assert.equal(car.state, DRIVE); assert(car.cargo, 'it even picked up a battery under the hand');
  assert.deepEqual(g.sim.flat.filter(Boolean), []); assert(Object.values(g.sim.tally).every(n => n === 0));
});

test('a slam flattens the building under it and squashes a vehicle beside it; both come back', () => {
  const g = game({ settings: NO_BOTS }); g.start();
  const id = g.view().drivers[0], car = place(g, id, house.x + .075, house.z), index = LOTS.indexOf(house);
  g.slam(house.x + .05, house.z);
  assert.equal(car.state, FLAT); assert(g.sim.flat[index] > 0); assert.deepEqual(g.happened('slam').length, 1);
  assert.equal(g.view().flat[index] > 0, true); assert.equal(g.view().cars[0][4], FLAT);
  // Squashed means out for a moment, then back with a grace period no hand can break.
  g.advance(CAR.flatMs + 50); assert.equal(car.state, DRIVE);
  g.sweep('right', [house.x + .05, .03, house.z], [house.x + .05, .3, house.z], 200); g.slam(car.x, car.z);
  assert.equal(car.state, DRIVE, 'protected just after popping back');
  g.until(() => !g.sim.flat[index], 12000); assert.equal(g.happened('pop').length, 1);
  assert.equal(g.sim.tally.squashed, 1); assert(g.sim.gains[g.sim.giant] >= 4);
});
test('a near miss only bounces a vehicle, and it keeps its battery', () => {
  const g = game({ settings: NO_BOTS }); g.start();
  const car = place(g, g.view().drivers[0], 0, .16); car.cargo = true;
  g.slam(car.x + .1, car.z);
  assert.equal(car.state, DIZZY); assert(car.cargo); g.advance(CAR.hopMs + 50); assert.equal(car.state, DRIVE);
});

test('a swat sends a vehicle flying; one swatted off the island parachutes back', () => {
  const g = game({ settings: NO_BOTS }); g.start();
  const id = g.view().drivers[0], car = place(g, id, 0, .16); car.cargo = true;
  g.sweep('right', [-.2, .04, .16], [.2, .04, .16], 300);
  assert.equal(car.state, FLY); assert(!car.cargo); assert(car.vx > 0); assert.equal(g.sim.tally.swatted, 1);
  g.until(() => car.state !== FLY, 3000); assert.equal(car.state, DIZZY);
  g.until(() => car.state === DRIVE, 2000);
  // From the edge street, towards the edge: over it goes.
  place(g, id, .47, .16); g.advance(1200); g.sweep('right', [.3, .04, .16], [.6, .04, .16], 220);
  g.until(() => car.state === CHUTE, 3000); assert.equal(g.happened('over').length, 1);
  g.until(() => car.state === DRIVE, CAR.chuteMs + 200); assert.equal(car.y, 0); assert.deepEqual(keepOnStreet(car.x, car.z, g.sim.district), [car.x, car.z]);
});

test('a quick pinch and release between ticks uses the only tracked hand for both grabs and pats', () => {
  for (const left of [true, false]) for (const high of [true, false]) {
    const g = game({ settings: NO_BOTS }); g.start();
    const at: Hand['at'] = [0, high ? .36 : .05, .1];
    // The room receives the released pose with an advanced press count and no active selectHand.
    for (const pinch of [true, false]) { const hand = { at, pinch }; if (left) g.hands(hand); else g.hands(null, hand); }
    g.advance(STEP);
    assert.equal(g.sim.mark?.hand, high ? left ? 0 : 1 : undefined);
    g.advance(700);
    assert.equal(g.view().limp, high ? left ? 1 : 2 : 0);
  }
});

test('a pinch picks a vehicle up, carries it, and a release throws it with the hand', () => {
  const g = game({ settings: NO_BOTS }); g.start();
  const id = g.view().drivers[0], car = place(g, id, 0, .16);
  // A slow reach down (no slam), a pinch, a lift.
  g.sweep('right', [.01, .25, .25], [.01, .05, .25], 900, { open: false }); assert.equal(car.state, DRIVE);
  g.hands(null, { at: [.01, .05, .25], pinch: true }); g.advance(100);
  assert.equal(car.state, HELD); assert.equal(g.view().cars[0][4], HELD);
  g.sweep('right', [.01, .05, .25], [.01, .3, .25], 500, { pinch: true });
  assert(Math.abs(car.y - .28) < .02 && Math.abs(car.z - .17) < .02, 'it hangs from the fingertips');
  // Thrown towards the far side.
  g.sweep('right', [.01, .3, .25], [.01, .3, -.05], 250, { pinch: true }); g.hands(null, { at: [.01, .3, -.08] }); g.advance(STEP * 2);
  assert.equal(car.state, FLY); assert(car.vz < -.6, `thrown at ${car.vz}`); assert.equal(g.sim.tally.tossed, 1);
  // The throwing hand's follow-through hits nothing.
  g.until(() => car.state === DIZZY || car.state === CHUTE, 4000); assert.equal(g.sim.tally.swatted, 0);
});
test('a held vehicle wriggles free: after a while by itself, sooner if its driver mashes the button', () => {
  const hold = (mash: boolean) => {
    const g = game({ settings: NO_BOTS }); g.start(); const id = g.view().drivers[0], car = place(g, id, 0, .16); g.stick(id, 0, 0, 0);
    g.sweep('right', [0, .25, .24], [0, .05, .24], 900, { open: false }); g.hands(null, { at: [0, .05, .24], pinch: true }); g.advance(100); assert.equal(car.state, HELD);
    const from = g.now; let presses = 0;
    g.until(() => { if (mash) g.stick(id, 0, 0, ++presses & 255); return car.state !== HELD; }, 6000);
    assert.equal(g.happened('free').length, 1);
    return g.now - from;
  };
  const alone = hold(false), mashed = hold(true);
  assert(Math.abs(alone - HAND.holdMs) < 200, `held ${alone} ms`); assert(mashed < 600, `mashed free in ${mashed} ms`);
});
test('a hand the cameras lose keeps its grip for a moment, then drops', () => {
  const g = game({ settings: NO_BOTS }); g.start(); const car = place(g, g.view().drivers[0], 0, .16);
  g.sweep('right', [0, .25, .24], [0, .05, .24], 900, { open: false }); g.hands(null, { at: [0, .05, .24], pinch: true }); g.advance(100);
  g.sweep('right', [0, .05, .24], [0, .25, .24], 400, { pinch: true });
  g.hands(); g.advance(400); assert.equal(car.state, HELD, 'still held through a short loss');
  g.hands(null, { at: [0, .25, .24], pinch: true }); g.advance(200); assert.equal(car.state, HELD); assert.equal(g.happened('grab').length <= 1, true);
  g.hands(); g.advance(HAND.lostMs + 100); assert.equal(car.state, FLY, 'dropped once the hand stays lost');
});

test('the ray stings a hand that touches it and shelters what is beside it', () => {
  const g = game({ settings: NO_BOTS }); g.start(); const car = place(g, g.view().drivers[0], RAY.x + .05, RAY.z);
  g.slam(RAY.x + .02, RAY.z);
  assert.equal(car.state, DRIVE); assert.equal(g.happened('sting').length, 1); assert.equal(g.view().limp, 2);
  // A limp hand does nothing until the tingle wears off.
  g.sweep('right', [house.x, .03, house.z], [house.x, .3, house.z], 200); g.slam(house.x, house.z); assert.equal(g.sim.flat[LOTS.indexOf(house)], 0);
  g.advance(RAY.stingMs); g.sweep('right', [house.x, .03, house.z], [house.x, .3, house.z], 200); g.slam(house.x, house.z); assert(g.sim.flat[LOTS.indexOf(house)] > 0);
});

test('driving: steering moves the vehicle along the streets, walls stop it, boost has a cooldown', () => {
  const g = game({ settings: NO_BOTS }); g.start(); const id = g.view().drivers[0], car = place(g, id, ...node(2, 3));
  g.stick(id, 1, 0); g.advance(1000);
  assert(car.x > node(2, 3)[0] + .12 && Math.abs(car.z - node(2, 3)[1]) < 1e-6, 'drove east along the near street');
  g.stick(id, 0, 1); g.advance(1500); assert(car.z <= .64 / 2 - CAR.radius + 1e-9, 'the kerb holds');
  g.stick(id, -1, 0, 0); g.advance(STEP * 2); const slow = Math.hypot(car.vx, car.vz);
  g.stick(id, -1, 0, 1); g.advance(300); assert(Math.hypot(car.vx, car.vz) > slow * 1.6, 'boost');
  g.advance(CAR.boostMs); g.stick(id, -1, 0, 2); g.advance(300); assert(Math.hypot(car.vx, car.vz) < CAR.speed * 1.1, 'no second boost yet');
  // A driver who leaves stops; nothing drives their car for them.
  rules.onPresenceChange(g.state, id, false, g.now); g.advance(600); assert(Math.hypot(car.vx, car.vz) < .01); assert.deepEqual(g.view().away, [id]);
});

test('leaning in to stare slows the vehicles under the giant\'s nose; a look from standing height does not, and a boost breaks away', () => {
  const g = game({ phones: 2, settings: NO_BOTS }); g.start();
  const [id, other] = g.view().drivers, [x, z] = node(1, 1), run = (presses = 0) => { const car = place(g, id, x, z); g.stick(id, 1, 0, presses); g.advance(600); return car.x - x; };
  const free = run();
  assert.equal(g.view().gaze?.[2], 0, 'from over the near edge the giant only looks'); assert.equal(g.view().cars[0][5] & 8, 0);
  // Head down to 40 cm above the street, half a metre from the spot it looks at.
  g.look([x + .05, .4, z + .295], 0, -Math.atan2(.4, .295)); g.hands(); g.advance(STEP * 2);
  const stared = run();
  assert.equal(g.view().gaze?.[2], 1); assert.equal(g.view().cars[0][5] & 8, 8, 'the vehicle knows it is being stared at');
  assert(Math.abs(stared / free - STARE.slow) < .08, `stared ${stared.toFixed(3)} vs free ${free.toFixed(3)}`);
  assert.equal(g.car(other).spooked, false, 'a vehicle elsewhere is not');
  g.stick(id, 0, 0, 0); g.advance(STEP * 2);
  assert(run(1) > free, 'a boost is not slowed');
});
test('batteries: shops restock, a flattened shop sells nothing, vehicles pump it back up', () => {
  const g = game({ phones: 2, settings: NO_BOTS }); g.start(); const [a, b] = g.view().drivers;
  place(g, a, ...kerb()); g.advance(STEP * 2); assert(g.car(a).cargo); assert.equal(g.view().stock[0], 0);
  place(g, b, ...kerb()); g.advance(STEP * 2); assert(!g.car(b).cargo, 'the counter is empty');
  g.advance(SHOP.restockMs); assert(g.car(b).cargo, 'restocked');
  place(g, a, 0, .16); place(g, b, 0, -.16); g.car(b).cargo = false; g.slam(shop.x, shop.z);
  assert(g.sim.flat[SHOPS[0]] > 0); g.advance(1500); place(g, b, ...kerb()); g.advance(STEP * 3);
  assert(!g.car(b).cargo); assert.equal(g.view().cars[1][5] & 4, 4, 'pumping');
  const before = g.now; g.until(() => !g.sim.flat[SHOPS[0]], 20000);
  assert(g.now - before < SHOP.flatMs / 3, 'pumped up long before it would pop back alone'); assert.equal(lotDistance(shop, g.car(b).x, g.car(b).z) <= SHOP.pumpReach, true);
  assert.equal(g.sim.gains[g.car(b).seat], 10);
});

test('enough batteries fire the ray: the giant is tickled, drops what it holds, and three zaps win the turn for the town', () => {
  const g = game({ phones: 2, settings: NO_BOTS }); g.start(); const [a, b] = g.view().drivers, need = g.view().need, giant = SPECS;
  assert.equal(need, zapNeed(2));
  g.sim.star = 3; g.sim.starAt = g.now + 60000; // Keep shops 0 and 1 single-charge for the exact-count test.
  // The giant is holding the other vehicle when the ray fires.
  place(g, b, 0, .16); g.sweep('right', [0, .25, .24], [0, .05, .24], 900, { open: false }); g.hands(null, { at: [0, .05, .24], pinch: true }); g.advance(100); assert.equal(g.car(b).state, HELD);
  g.hands(null, { at: [0, .3, .24], pinch: true });
  for (let i = 0; i < need; i++) { g.sim.cars.find(car => car.id === b)!.until = g.now + 99999; deliver(g, a, i % 2); }
  assert.equal(g.view().zaps, 1); assert.equal(g.view().charge, 0); assert.equal(g.view().limp, 3); assert.notEqual(g.car(b).state, HELD);
  g.slam(house.x, house.z); assert.equal(g.sim.flat[LOTS.indexOf(house)], 0, 'tickled hands flatten nothing');
  for (let i = 0; i < need * 2; i++) deliver(g, a, i % 2);
  const view = g.view();
  assert.equal(view.phase, 'recap'); assert.equal(view.won, 'town'); assert.equal(view.zaps, 3);
  const seat = (id: string) => view.roster.findIndex(item => item.id === id);
  assert.equal(view.gains![seat(a)], need * 3 * 20 + 3 * 5 + 40); assert.equal(view.gains![seat(b)], 3 * 5 + 40); assert.equal(view.gains![seat(giant)], 3);
  assert.deepEqual(view.scores, view.gains);
});

test('if the clock runs out first the tantrum wins; the same giant plays the next turn, and only glasses left off for a minute let a phone skip one', () => {
  const g = game({ settings: { seconds: 60, bots: 'off' } }); g.start(); const driver = 'p0';
  g.sim.star = 3; deliver(g, driver); g.advance(60000);
  let view = g.view(); assert.equal(view.phase, 'recap'); assert.equal(view.won, 'giant'); assert.deepEqual(view.gains, [40 + 5 * 3, 20]);
  g.until(() => g.view().phase === 'handoff', 12000); view = g.view();
  assert.equal(view.wearer, SPECS); assert.deepEqual(view.drivers, [driver]); assert.equal(view.turn, 2); assert.equal(view.index, 1); assert.equal(view.charge, 0); assert.deepEqual(view.scores, [55, 20]);
  // The glasses are on a head: no phone can skip the giant's turn, however long the room waits.
  g.refuses(driver, { kind: 'skip', turn: 2 }, /has the glasses on/); g.advance(SKIP_MS + 5000); assert.equal(g.view().phase, 'ready'); g.refuses(driver, { kind: 'skip', turn: 2 }, /has the glasses on/);
  // They come off and stay off: after a minute a phone may skip that turn, and the same giant is up for the next one.
  g.off(); g.until(() => g.view().phase === 'handoff', 3000); g.advance(SKIP_MS - 1000); g.refuses(driver, { kind: 'skip', turn: 2 }, /Give the giant a minute/);
  g.advance(1100); g.act(driver, { kind: 'skip', turn: 2 }); view = g.view();
  assert.equal(view.phase, 'handoff'); assert.equal(view.turn, 3); assert.equal(view.index, 2); assert.equal(view.wearer, SPECS); assert.deepEqual(view.drivers, [driver]);
  g.refuses(driver, { kind: 'skip', turn: 3 }, /Give the giant a minute/); g.advance(SKIP_MS + 100); g.act(driver, { kind: 'skip', turn: 3 });
  assert.equal(g.view().phase, 'finale'); assert.deepEqual(g.view().scores, [55, 20]); assert.equal(rules.outcome(g.state).complete, false);
  // Play again, asked for on the phone: the glasses seat is still the giant.
  g.act(driver, { kind: 'again', turn: g.view().turn }); view = g.view(); assert.equal(view.phase, 'handoff'); assert.deepEqual(view.scores, [0, 0]); assert.equal(view.turn, 4); assert.equal(view.index, 0); assert.equal(view.wearer, SPECS);
  for (const turn of [4, 5, 6]) { g.advance(SKIP_MS + 100); g.act(driver, { kind: 'skip', turn }); }
  g.advance(21000);
  const outcome = rules.outcome(g.state); assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), ['p0', SPECS]); assert.equal(outcome.winners.length, 2);
});

test('a phone that is in the room before the glasses never becomes the giant: three turns, a finale, and the same giant after Play again', () => {
  const g = game({ phones: 2, phoneFirst: true, settings: { seconds: 45 } });
  assert.deepEqual(g.players.map(player => player.id), ['p0', 'p1', SPECS]); assert.deepEqual(g.state.turns.order, [SPECS, SPECS, SPECS]);
  assert.deepEqual(g.view().roster.map(seat => seat.id), [SPECS, 'p0', 'p1', 'bot-1', 'bot-2']); assert.deepEqual(g.view().drivers, ['p0', 'p1', 'bot-1', 'bot-2']);
  const districts = new Set<number>();
  for (let index = 0; index < 3; index++) {
    g.refuses('p0', { kind: 'start', turn: g.view().turn }, /Only the giant/); g.start();
    assert.equal(g.view().index, index); assert.equal(g.view().turns, 3); districts.add(g.view().district);
    g.until(() => g.view().phase === 'recap', 46000); g.until(() => g.view().phase !== 'recap', 8000);
  }
  // `check()` has held the glasses seat to be the wearer on every tick of all three turns.
  assert.equal(districts.size, 3); assert.equal(g.view().phase, 'finale'); assert.equal(g.view().wearer, null);
  assert.deepEqual(rules.outcome(g.state).rows.map(row => row.playerId).sort(), ['p0', 'p1', SPECS]);
  g.act('p1', { kind: 'again', turn: g.view().turn }); assert.equal(g.view().wearer, SPECS); assert.equal(g.view().index, 0); assert.deepEqual(g.view().drivers, ['p0', 'p1', 'bot-1', 'bot-2']);
});

test('a giant who walks off for a minute forfeits the turn: no bonus for anyone, and the evening moves on', () => {
  const g = game({ settings: NO_BOTS }); g.start();
  g.off(); g.until(() => g.state.turns.phase === 'paused', 10000); g.refuses('p0', { kind: 'skip', turn: 1 }, /Too late/); g.until(() => g.state.turns.phase === 'recap', 70000);
  assert.equal(g.view().won, 'town'); assert.deepEqual(g.view().gains, [0, 0]); assert.equal(g.view().scores[0], 0);
  // The next turn is the same giant's: it waits for the glasses.
  g.until(() => g.view().phase === 'handoff', 8000); assert.equal(g.view().wearer, SPECS); assert.equal(g.view().index, 1);
});
test('a pose that is late or stale: stamps are clamped, and a silent headset has no hands', () => {
  // A headset whose clock is two seconds off still slams: its stamps are clamped to the last quarter second.
  const g = game({ settings: NO_BOTS }); g.lag = 2000; g.start(); const car = place(g, g.view().drivers[0], house.x + .075, house.z);
  g.slam(house.x + .05, house.z); assert.equal(car.state, FLAT);
  g.advance(CAR.flatMs + 1200); assert.equal(car.state, DRIVE);
  // The glasses go quiet mid-swing: nothing is judged from the last pose, and after two seconds the turn pauses.
  g.sweep('right', [house.x + .05, .03, house.z], [car.x, .3, car.z], 200); g.advance(100); g.off(); g.advance(1500);
  assert.equal(car.state, DRIVE); assert.deepEqual(g.sim.hands, [null, null]);
  g.advance(1000); assert.equal(g.view().phase, 'paused'); const left = g.view().remainingMs; g.advance(3000); assert.equal(g.view().remainingMs, left);
  g.hands(); g.until(() => g.view().phase === 'live', 3000);
});

test('a headset whose clock runs ahead, with poses that miss a tick now and then, is judged at its true speed', () => {
  const g = game({ settings: NO_BOTS }); g.start(); const car = place(g, g.view().drivers[0], house.x + .075, house.z), x = house.x + .05;
  // Hover, then straight down at 1.6 m/s. Every third pose misses its tick and is judged with the next one; stamps are 17 ms in the server's future.
  const path = (ms: number): Hand => ({ at: [x, Math.max(.03, .3 - Math.max(0, ms - 100) * .0016), house.z] });
  for (let tick = 0; tick < 12; tick++) g.advance(STEP, () => { if (tick % 3 === 1) return; const delayed = tick % 3 === 2; g.lag = delayed ? STEP - 17 : -17; g.hands(null, path((tick - (delayed ? 1 : 0)) * STEP)); }, false);
  const [slam] = g.happened('slam'); assert(slam, 'the slam was judged'); assert(Math.abs(slam.a! - 160) <= 12, `judged at ${slam.a! / 100} m/s, not 1.6`); assert.equal(car.state, FLAT);
});
test('the fullest room: the giant and 32 vehicles, every view transportable through a whole turn', () => {
  const g = game({ phones: 32, settings: { seconds: 60 } }); g.start();
  const drivers = g.view().drivers; assert.equal(drivers.length, 32);
  let presses = 0;
  g.advance(60000, elapsed => { drivers.forEach((id, index) => g.stick(id, Math.sin(elapsed / 700 + index), Math.cos(elapsed / 900 + index * 2), elapsed % 4000 < 40 ? ++presses & 255 : presses & 255)); if (elapsed % 1500 < STEP) g.hands({ at: [-.2, .03 + (elapsed % 3000 < 1500 ? .27 : 0), 0] }, { at: [.2, .3 - (elapsed % 3000 < 1500 ? .27 : 0), .1] }); });
  assert.equal(g.view().phase, 'recap'); assert(JSON.stringify(g.view()).length < 10000, `view is ${JSON.stringify(g.view()).length} bytes`);
});
