import assert from 'node:assert/strict';
import test from 'node:test';
import { manifest } from '../src/manifest';
import { CAR, CHAIN, DISTRICTS, DRIVE, FLAT, LOTS, PINCH_DELAY, PROTECTED, RAY, SHOPS, SKIP_MS, SPAWNS, STAR_MS, destination, keepOnStreet, node, shopDelay, threatened, waypoint, zapNeed } from '../src/model';
import { rules } from '../src/server';
import { SPECS, STEP, game } from './harness';

const soloDriver = { bots: 'off', turns: 1, seconds: 45 };
test('following the two arrows delivers from all 32 starting positions in each district', () => {
  for (const [district, { name }] of DISTRICTS.entries()) for (const spawn of SPAWNS) {
    const g = game({ settings: { ...soloDriver, district } }); g.start();
    const car = g.sim.cars[0]; [car.x, car.z] = node(...spawn);
    for (let ms = 0; ms < 10000 && !g.sim.tally.delivered; ms += 100) {
      const view = g.view(), wire = view.cars[0], x = wire[0] / 1000, z = wire[1] / 1000;
      const goal = waypoint(view, x, z, !!(wire[5] & 1)), distance = Math.hypot(goal.x - x, goal.z - z) || 1;
      g.stick(car.id, (goal.x - x) / distance, (goal.z - z) / distance); g.advance(100);
    }
    assert.equal(g.sim.tally.delivered, 1, `${name} from ${spawn}`);
  }
});

test('a recovering car needs no shield or hand warning until protection ends', () => {
  const g = game({ settings: soloDriver }); g.start();
  const car = g.sim.cars[0], action = { kind: 'shield', turn: g.view().turn };
  g.slam(car.x, car.z); assert.equal(car.state, FLAT); g.hands(); g.until(() => car.state === DRIVE);
  const view = g.view(), wire = view.cars[0];
  view.mark = [wire[0], wire[1], 350];
  assert(wire[5] & PROTECTED); assert(!(wire[5] & 16)); assert(!threatened(view, wire));
  g.refuses(car.id, action, /still safe/);
  g.advance(1200); assert(threatened(view, g.view().cars[0]));
  g.act(car.id, action); assert(!threatened(view, g.view().cars[0]));
});

test('the driver warning sees nearby palms and marks, ignores stunned hands and respects mega range', () => {
  const g = game({ settings: soloDriver }); g.start();
  const view = g.view(), car = view.cars[0], x = car[0] / 1000, z = car[1] / 1000;
  assert(!threatened(view, car, { left: [x, .36, z] }));
  assert(threatened(view, car, { left: [x, .26, z] }));
  view.limp = 1;
  assert(!threatened(view, car, { left: [x, .26, z] }));
  view.mark = [car[0] + 150, car[1], 350];
  assert(!threatened(view, car));
  view.chain = CHAIN;
  assert(threatened(view, car));
});

test('a head ray and a brief select work without fingertips, with a warning and cooldown', () => {
  const g = game({ settings: soloDriver }); g.start();
  const car = g.sim.cars[0];
  g.pinchAt(car.x, car.z);
  assert(g.view().mark); assert.equal(g.happened('warning').length, 1);
  g.advance(PINCH_DELAY / 2); assert.equal(car.state, DRIVE); g.pinchAt(-.4, .25);
  g.advance(PINCH_DELAY / 2 + STEP); assert.equal(car.state, FLAT);
  assert.equal(g.happened('slam').length, 1); assert.equal(g.happened('warning').length, 1);
  g.advance(1200); g.pinchAt(1, .2); assert.equal(g.view().mark, null);
  g.pinchAt(RAY.x, RAY.z); g.advance(PINCH_DELAY + STEP); assert.equal(g.happened('sting').length, 1);
});

test('a shield blocks one pat and saves the star, then recharges on play time', () => {
  const g = game({ settings: soloDriver }); g.start();
  const car = g.sim.cars[0], shield = { kind: 'shield', turn: g.view().turn };
  car.star = car.cargo = true;
  g.refuses(SPECS, shield, /road/); g.refuses(car.id, { ...shield, turn: 3 }, /turn/);
  g.pinchAt(car.x, car.z); g.act(car.id, shield);
  assert(g.view().cars[0][5] & 16); g.refuses(car.id, shield, /recharging/);
  g.advance(PINCH_DELAY + 100);
  assert.equal(car.state, DRIVE); assert.equal(g.sim.tally.blocked, 1); assert(car.star && car.cargo); assert.equal(g.sim.gains[car.seat], 8);
  assert.equal(g.sim.chain, 1, 'popping the bubble counts toward a mega pat');
  assert.equal(g.view().cars[0][5] & 16, 0);
  g.off(); g.until(() => g.view().phase === 'paused'); const wait = g.view().cars[0][7];
  g.advance(9000); assert.equal(g.view().cars[0][7], wait);
  g.refuses(car.id, shield, /while driving/); g.hands(); g.until(() => g.view().phase === 'live');
  g.refuses(car.id, shield, /recharging/); g.advance(CAR.shieldEveryMs); g.act(car.id, shield);
  assert(g.view().cars[0][5] & 16);
});

test('a zap gives the giant one charged pat after the tickle wears off', () => {
  const g = game({ settings: soloDriver }); g.start();
  const car = g.sim.cars[0];
  car.x = .055; car.z = 0; car.cargo = car.star = true;
  g.advance(STEP); assert.equal(g.sim.zaps, 1); assert.equal(g.sim.chain, CHAIN);
  car.x = .095; car.z = .285;
  g.slam(0, .285); assert.equal(car.state, DRIVE); assert.equal(g.sim.chain, CHAIN);
  g.advance(RAY.tickleMs); g.slam(0, .285);
  assert.equal(car.state, FLAT); assert.equal(g.happened('mega').length, 1); assert.equal(g.sim.chain, 0);
});

test('shops alternate first service in a queue and the navigation arrow picks a stocked shop', () => {
  const g = game({ phones: 32 }); g.start();
  const cars = [g.sim.cars[0], g.sim.cars[30]], lot = LOTS[SHOPS[0]];
  assert.equal(destination(g.view(), lot.x, lot.z, false), lot);
  for (const index of [0, 1, 0, 1]) {
    cars.forEach((car, i) => { car.cargo = car.star = false; car.x = lot.x + .079; car.z = lot.z + (i ? .025 : -.025); });
    g.sim.stock[0] = 0; g.advance(STEP);
    assert(cars[index].cargo); assert(!cars[1 - index].cargo);
    assert.notEqual(destination(g.view(), lot.x, lot.z, false), lot);
    assert.equal(destination(g.view(), lot.x, lot.z, true), RAY);
  }
});

test('three quick disruptions earn exactly one bigger pat', () => {
  const g = game({ phones: 5 }); g.start();
  const [a, b, c, d] = g.sim.cars;
  [a, b, c].forEach((car, i) => { car.z = .285; car.x = -.03 + i * .03; }); d.z = -.285; d.x = .105;
  g.slam(0, .285); assert.equal(g.view().chain, CHAIN);
  g.hands(); g.advance(STEP); g.slam(0, -.285);
  assert.equal(g.happened('mega').length, 1); assert.equal(d.state, FLAT);
  assert.equal(g.view().chain, 0);
  g.hands(); g.advance(CAR.flatMs + 1200); g.slam(d.x, d.z);
  assert.equal(g.view().chain, 1); g.advance(5000); assert.equal(g.view().chain, 0);
});

test('one mega pat cannot recharge itself from a queue of drivers with and without shields', () => {
  const g = game({ phones: 32 }); g.start();
  const line = g.sim.cars.slice(0, 6);
  line.forEach((car, i) => {
    car.x = -.085 + .034 * i; car.z = .285;
    if (i % 2) g.act(car.id, { kind: 'shield', turn: g.view().turn });
  });
  g.sim.chain = CHAIN;
  g.slam(0, .285);
  assert(g.sim.tally.squashed >= 3); assert.equal(g.sim.tally.blocked, 3);
  assert.equal(g.sim.gains[g.sim.giant], 8, 'a whole splash earns up to one star hit');
  for (const car of line.filter((_, i) => i % 2)) assert.equal(g.sim.gains[car.seat], 8, 'each successful shield still scores in full');
  assert.equal(g.view().chain, 0);
  g.hands(); g.advance(STEP); g.slam(0, -.285);
  assert.equal(g.happened('mega').length, 1); assert.equal(g.happened('slam').length, 1);
});

test('the three districts change the roads, each shortcut and its payoff', () => {
  for (const [district, city] of DISTRICTS.entries()) {
    const g = game({ settings: { ...soloDriver, district } }); g.start();
    assert.equal(g.view().district, district);
    const car = g.sim.cars[0], pad = LOTS[city.pads[0]];
    car.x = pad.x; car.z = pad.z; car.cargo = car.star = true;
    g.advance(STEP);
    if (district === 0) assert(g.view().cars[0][5] & 2);
    if (district === 1) assert(g.view().cars[0][5] & 16);
    if (district === 2) {
      assert.equal(g.happened('warp').length, 1); assert.equal(g.sim.tally.stars, 1); assert.equal(g.sim.gains[car.seat], 35);
      assert.equal(g.sim.zaps, 1); assert.equal(g.sim.charge, 0);
    }
    const next = district === 2 ? 0 : district === 1 ? 2 : 1;
    assert.notDeepEqual(keepOnStreet(pad.x, pad.z, next), [pad.x, pad.z]);
  }
});

test('star delivery carries excess into the next charge and the shop moves', () => {
  const g = game({ phones: 4, settings: { bots: 'off' } }); g.start();
  const car = g.sim.cars[0], star = g.sim.star;
  const [x, z] = node(star % 2 ? 4 : 1, star < 2 ? 1 : 2);
  car.x = x + Math.sign(x) * .02; car.z = z + Math.sign(z) * .02;
  g.advance(STEP); assert(car.star); assert.equal(g.happened('star').length, 1);
  g.sim.charge = g.sim.need - 1; car.x = .05; car.z = 0; g.advance(STEP);
  assert.equal(g.sim.charge, 1); assert.equal(g.sim.zaps, 1); assert.equal(g.happened('double').length, 1);
  g.advance(STAR_MS); assert.notEqual(g.sim.star, star);
});

test('route only moves a car while held, and a disconnected driver cannot earn deliveries', () => {
  const g = game({ settings: soloDriver }); g.start();
  const car = g.sim.cars[0]; g.route(car.id); g.until(() => g.sim.tally.delivered > 0, 12000);
  g.inputs.set(car.id, null); g.advance(900); assert(!car.guide); assert(Math.hypot(car.vx, car.vz) < .001);
  rules.onPresenceChange(g.state, car.id, false, g.now); car.x = .05; car.z = 0; car.cargo = true;
  g.advance(200); assert.equal(g.sim.tally.delivered, 1);
  rules.onPresenceChange(g.state, car.id, true, g.now); g.advance(STEP); assert.equal(g.sim.tally.delivered, 2);
});

test('expert drivers add 20% charge rounded up per zap across durations and rematches', () => {
  for (const [seconds, standard, expert] of [[45, 47, 57], [60, 63, 76], [90, 94, 113], [120, 125, 150]]) {
    const normal = game({ phones: 31, settings: { seconds, turns: 1 } });
    const extra = game({ phones: 31, settings: { seconds, turns: 1, extraCharge: true } });
    assert.equal(normal.view().need, standard); assert.equal(extra.view().need, expert);
    assert.deepEqual(extra.view(), { ...normal.view(), need: expert });
    extra.advance(SKIP_MS + 100); extra.act('p0', { kind: 'skip', turn: extra.view().turn });
    extra.act('p0', { kind: 'again', turn: extra.view().turn });
    assert.equal(extra.view().need, expert);
  }
  assert.equal(zapNeed(1, 45, true), 3);
});

test('a full fleet has separate spawns and can win with every phone holding Route', () => {
  const g = game({ phones: manifest.players.max - 1, settings: { turns: 1 } }); g.start();
  assert(g.players.slice(1).every(p => p.name.length === 16));
  const cars = g.sim.cars;
  assert.equal(cars.length, 32); assert.equal(cars.length, SPAWNS.length);
  assert(cars.every((a, i) => cars.slice(i + 1).every(b => Math.hypot(a.x - b.x, a.z - b.z) > CAR.radius * 2)));
  assert(shopDelay(cars.length) < shopDelay(4)); assert(zapNeed(32) > zapNeed(4) * 7);
  for (const car of cars) g.route(car.id);
  g.until(() => g.view().phase === 'recap', 61000);
  assert.equal(g.view().won, 'town'); assert.equal(g.view().zaps, 3);
  assert(cars.every(car => g.sim.gains[car.seat] > 55), 'each phone made a delivery');
  g.until(() => g.view().phase === 'done'); assert.equal(rules.outcome(g.state).rows.length, 33);
});

test('three turns change district, rematches keep the same giant and expire stale actions', () => {
  const g = game({ phones: 2 });
  for (let match = 0; match < 3; match++) {
    const districts = new Set<number>();
    for (let i = 0; i < 3; i++) {
      const { turn, wearer, district, index } = g.view(); assert.equal(g.view().turns, 3); assert.equal(wearer, SPECS); assert.equal(index, i); districts.add(district);
      g.advance(SKIP_MS + 100); g.act('p0', { kind: 'skip', turn });
    }
    assert.equal(districts.size, 3);
    const replay = { kind: 'again', turn: g.view().turn }; g.act('p0', replay); g.refuses('p0', replay, /turn is over/);
    assert(g.view().scores.every(score => score === 0));
  }
});

test('host replay and any seed keep the glasses seat as the giant, wherever it sits in the room, for as many turns as the host chose', () => {
  const { players: [specs, ...phones] } = game({ phones: 32 });
  for (const turns of [1, 3, 6]) for (let i = 0; i < 33; i++) {
    const s = rules.create({ roomId: 'town', roundId: String(i), players: [...phones.slice(0, i), specs, ...phones.slice(i)], seed: i + 1, nowMs: 0 }, rules.validateSettings({ turns }));
    assert.deepEqual(s.turns.order, Array(turns).fill(SPECS)); assert.equal(s.roster[0].id, SPECS); assert.equal(s.sim.cars.length, 32); rules.dispose(s);
  }
  // A driver who leaves keeps their vehicle and their seat; the giant does not change.
  const g = game({ phones: 4 }); rules.onPresenceChange(g.state, 'p1', false, g.now); g.advance(SKIP_MS + 100); g.act('p0', { kind: 'skip', turn: 1 });
  assert.equal(g.view().wearer, SPECS); assert.deepEqual(g.view().drivers, ['p0', 'p1', 'p2', 'p3']); assert.deepEqual(g.view().away, ['p1']);
});

test('solo, one turn: a scored finale, and the headset can ask for another game', () => {
  const g = game({ phones: 0, settings: { turns: 1 } }); g.start();
  g.pinchAt(.38, -.19); g.advance(PINCH_DELAY + STEP); assert(g.sim.tally.flattened >= 1);
  g.until(() => g.view().phase === 'finale'); assert(g.view().scores[0] > 0);
  g.act(SPECS, { kind: 'again', turn: g.view().turn });
  assert.equal(g.view().wearer, SPECS); assert.equal(g.view().scores[0], 0);
  g.start(); g.until(() => g.view().phase === 'done');
  const outcome = rules.outcome(g.state); assert.equal(outcome.rows.length, 1); assert.deepEqual(outcome.winners, [SPECS]);
});

test('malformed powers, mixed inputs and over-capacity rooms are rejected', () => {
  for (const settings of [{ turns: 2 }, { turns: '3' }, { district: -1 }, { district: '0' }]) assert.throws(() => rules.validateSettings(settings));
  for (const raw of [{ k: 'd', x: 0, z: 0, b: 0, route: 'true' }, { k: 'd', x: 0, z: 0, b: 0, p: [] }]) assert.throws(() => rules.parseInput(raw));
  const max = game({ phones: 32 }); assert.throws(() => rules.validateStart!([...max.players, { id: 'guest', color: '#fff', name: 'Guest' }], max.state.settings), /32/);
});
