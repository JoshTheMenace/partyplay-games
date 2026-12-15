/** How the food fight works, one rule at a time: flight, every food's own dodge, the fight back, the gadgets, the big one and the latency policy. */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vec3 } from '../../../party-xr/src/pose';
import { HEAD_PAD, clearance, closestPass, extents, shotAt, shotEnds } from '../src/flight';
import { AMMO, ARENA, CAKE, CREAMED, FLAG, GADGET, HOUSE, KINDS, KITCHENS, KITCHEN_IDS, NET, PLAN, POINTS, STARS, SWING_MS, TH, TUNE_SPEC, VISOR, WEARER, aimOf, aimPoint, cakeRadius, clampAim, fanOf, foodsOf, place, reloadScale, type Kind, type Shot } from '../src/model';
import { rules } from '../src/server';
import { placeOf, played, request } from '../src/sim.server';
import { coverage, drip, packBlobs, palmOnVisor, splat, unpackBlobs, wipe } from '../src/visor';
import { PLAIN, STILL, Table, type Head } from './harness';

const near = (a: number, b: number, epsilon = 1e-3) => assert(Math.abs(a - b) <= epsilon, `${a} is not within ${epsilon} of ${b}`);
const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), clamp = (n: number) => Math.max(0, Math.min(1, n));
/** A wearer standing still who sweeps one hand through the place a flight will be when it is `reach` in front of the face, as it gets there. */
const swat = (shot: () => Shot | undefined, reach = .42) => (time: number): Head => {
  const flight = shot(); if (!flight) return { p: STILL };
  const when = flight.t0 + flight.ms * (1 - reach / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2])), at = shotAt(flight, when);
  return { p: STILL, right: [at[0] + .3 * Math.sin((time - when) / 80), at[1], at[2]] };
};
const quick = { ...PLAIN, length: 'quick' } as const, FOODS = KITCHEN_IDS.flatMap(foodsOf), GADGETS = ['can', 'wok', 'bell'] as const;
/** One throw of `kind` straight at a head that then moves by `move` (metres right and up) as it comes. */
function thrown(kind: Kind, move: [number, number], aim: [number, number] = [0, 1.6], kitchen: 'bakery' | 'noodle' | 'parlour' = 'bakery') {
  const t = new Table(2, { ...PLAIN, kitchen }); t.toLive(); const by = t.thrower; t.deal(by, kind);
  let t0 = Infinity; t.head = time => { const k = clamp((time - t0 - 250) / 350); return { p: [move[0] * k, 1.6 + move[1] * k, 0] }; };
  t.phone(t.state.roster[by].id); t.step(20); t0 = t.now + SWING_MS; const shot = t.throw(by, ...aim)!; assert.equal(shot.kind, kind);
  return { t, by, shot, result: t.verdict(shot.id) };
}

// --- Flight and shapes ------------------------------------------------------------------------------------------------

test('every kind lobs through its aim point on time, stays under a ceiling, and ends past the head or on the floor', () => {
  const from = place(16);
  for (const kind of KINDS) for (const [u, v] of FOODS.includes(kind) ? [[0, 1.6], [-.7, .8], [.7, 2.1]] as const : [[0, 1.6]] as const) {
    const house = (GADGETS as readonly Kind[]).includes(kind), start = house ? ARENA.house : kind === 'cake' ? ARENA.cakeFrom : from.hand, ms = AMMO[kind].flight * 1000, shot: Shot = { id: 1, kind, by: 0, t0: 5000, from: start, to: aimPoint(from, ...clampAim(kind, u, v)), ms };
    assert(gap(shotAt(shot, 5000 + ms), shot.to) < 1e-6, `${kind} misses its aim point`); assert.deepEqual(shotAt(shot, 4000), shot.from, 'a flight waits in the hand before launch');
    let top = 0; for (let t = 0; t <= ms; t += 10) top = Math.max(top, shotAt(shot, 5000 + t)[1]);
    assert(top < 2.8, `${kind} peaks at ${top.toFixed(2)} m`);
    const ends = shotEnds(shot); assert(ends <= ms / 1000 + ARENA.tail + 1e-9 && ends > ms / 1000 * .6); assert(shotAt(shot, 5000 + ends * 1000)[1] >= -1e-6);
  }
  // Aimed at a standing head, nothing climbs out of an ordinary room.
  for (const kind of FOODS) { const shot: Shot = { id: 1, kind, by: 0, t0: 0, from: from.hand, to: aimPoint(from, 0, 1.6), ms: AMMO[kind].flight * 1000 }; let top = 0; for (let t = 0; t <= shot.ms; t += 10) top = Math.max(top, shotAt(shot, t)[1]); assert(top < 2.5, `${kind} at a head peaks at ${top.toFixed(2)} m`); }
  // A prawn swings out to one side by half a metre and comes back in through its aim point; odd and even ids hook opposite ways.
  const prawn = (id: number): Shot => ({ id, kind: 'prawn', by: 0, t0: 0, from: place(0).hand, to: [0, 1.6, 0], ms: 1550 }), mid = (id: number) => shotAt(prawn(id), 775)[0];
  near(Math.abs(mid(1)), AMMO.prawn.curve!, .01); near(mid(2), -mid(1), 1e-6); near(shotAt(prawn(1), 1550)[0], 0, 1e-6); assert.deepEqual(shotAt({ ...prawn(1), by: WEARER }, 775)[0], 0, 'swatted back, it flies straight');
  // Every kitchen has five foods of its own, one of each kind of dodge, and a gadget and a big one of its own.
  assert.equal(new Set(FOODS).size, 15); assert.equal(new Set(KITCHEN_IDS.map(id => KITCHENS[id].gadget)).size, 3); assert.equal(new Set(KITCHEN_IDS.map(id => KITCHENS[id].big)).size, 3);
  for (const id of KITCHEN_IDS) { const foods = foodsOf(id); assert.equal(foods.length, 5); assert(foods.includes(KITCHENS[id].warm) && AMMO[KITCHENS[id].warm].shape === 'ball'); assert.equal(foods.filter(kind => AMMO[kind].shape === 'disc').length, 1, `${id} has one thing to duck`); assert.equal(foods.filter(kind => AMMO[kind].shape === 'stick' || AMMO[kind].shape === 'ring').length, 1, `${id} has one thing to lean around or through`); assert(foods.some(kind => AMMO[kind].flight < 1), 'and something fast'); }
});
test('each food asks its own move: round things either way, flat things a duck, tall things a lean, a ring a head through its hole', () => {
  const lean: [number, number] = [.45, 0], duck: [number, number] = [0, -.36], still: [number, number] = [0, 0];
  for (const [kind, move, hit] of [
    ['pie', lean, false], ['pie', duck, false], ['pie', still, true], ['tomato', lean, false], ['pizza', lean, true], ['pizza', duck, false], ['baguette', duck, true], ['baguette', lean, false],
    ['bao', lean, false], ['chili', lean, false], ['plate', lean, true], ['plate', duck, false], ['leek', duck, true], ['leek', lean, false], ['prawn', lean, false], ['prawn', still, true],
    ['scoop', lean, false], ['cherry', lean, false], ['waffle', lean, true], ['waffle', duck, false], ['jelly', lean, false], ['jelly', still, true],
  ] as const) { const { result } = thrown(kind, [...move]); assert(hit ? result.verdict === 'hit' : result.verdict === 'dodge' || result.verdict === 'shave', `${kind} against ${move === lean ? 'a lean' : move === duck ? 'a duck' : 'standing still'}: ${result.verdict}`); }
  // The shapes themselves: a wide flat disc, a tall stick, a band with a hole, and balls.
  const flat = { kind: 'pizza' as const, from: place(0).hand, to: [0, 1.6, 0] as Vec3 }, tall = { ...flat, kind: 'baguette' as const }, band = { ...flat, kind: 'sprinkles' as const };
  assert.deepEqual(extents(flat), [AMMO.pizza.rx, AMMO.pizza.ry]); assert(AMMO.pizza.rx > 2 * AMMO.pie.rx && AMMO.baguette.ry > 2 * AMMO.pie.ry);
  assert(clearance(flat, [0, 1.6, 0], [.4, 1.6, 0], HEAD_PAD) < 0 && clearance(flat, [0, 1.6, 0], [0, 1.4, 0], HEAD_PAD) > 0);
  assert(clearance(tall, [0, 1.6, 0], [0, 1.3, 0], HEAD_PAD) < 0 && clearance(tall, [0, 1.6, 0], [.25, 1.6, 0], HEAD_PAD) > 0);
  assert(clearance(band, [0, 1.6, 0], [0, 1.6, 0], HEAD_PAD) > 0 && clearance(band, [0, 1.6, 0], [.3, 1.6, 0], HEAD_PAD) < 0 && clearance(band, [0, 1.6, 0], [0, 1.9, 0], HEAD_PAD) < 0 && clearance(band, [0, 1.6, 0], [.5, 1.6, 0], HEAD_PAD) > 0 && clearance(band, [0, 1.6, .4], [.3, 1.6, 0], HEAD_PAD) > 0);
});
test('a sprinkle ring: stand in the hole and it passes around you, stand under the band and it does not, and a small move puts you through', () => {
  assert.equal(thrown('sprinkles', [0, 0], [0, 1.6], 'parlour').result.verdict, 'shave', 'held still in the hole: threaded, and always close');
  const off = thrown('sprinkles', [0, 0], [.3, 1.6], 'parlour'); assert.equal(off.result.verdict, 'hit', 'thrown off-centre at someone who does not move'); assert.equal(unpackBlobs(off.t.view().cream).length, 5, 'a scatter of sprinkles');
  const aim = aimOf(placeOf(off.t.state, off.by), off.shot.to)[0]; near(Math.abs(aim), .3, .01);
  // Lean the fifth of a metre toward its middle and it goes round; flinch the wrong way out of the hole and it gets you.
  assert.notEqual(thrown('sprinkles', [off.shot.to[0] * .7, 0], [.3, 1.6], 'parlour').result.verdict, 'hit'); assert.equal(thrown('sprinkles', [.3, 0], [0, 1.6], 'parlour').result.verdict, 'hit');
  for (const stand of [1.2, 1.6, 1.9]) for (const v of [0, 9]) assert(Math.abs(clampAim('sprinkles', 0, v, { stand, wide: .7, bob: .1, gentle: false })[1] - stand) <= .12 + 1e-9, 'its middle is always near head height');
});

// --- Throwing from a phone --------------------------------------------------------------------------------------------

test('a phone throws by counting: the aim shows as a wind-up, one count is one throw after the swing, and a stale count throws nothing', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, id = t.state.roster[by].id, mine = () => t.state.flights.filter(flight => flight.by === by).length;
  t.phone(id, { n: 5 }); t.step(40); assert.equal(mine(), 0, 'the first count a phone shows is where it starts: a reloaded page spends nothing'); assert.equal(t.kt(by, 'n'), 5);
  t.phone(id, { a: [.2, 1.5] }); t.step(40); assert(t.th(by, 'windAt') > 0, 'the arm goes up while a finger is down'); assert.deepEqual([t.th(by, 'u'), t.th(by, 'v')], [200, 1500]);
  t.phone(id, { n: 6, f: [.2, 1.5] }); t.step(40); assert.equal(mine(), 0, 'still in the swing'); assert(t.th(by, 'fireAt') > t.now);
  t.step(SWING_MS); assert.equal(mine(), 1); const shot = t.state.flights[0], from = placeOf(t.state, by);
  assert.deepEqual(shot.from, from.hand.map(n => Math.round(n * 1000) / 1000)); near(gap(shot.to, aimPoint(from, .2, 1.5)), 0, 2e-3); assert.equal(shot.kind, 'pie'); assert.equal(t.th(by, 'windAt'), 0);
  t.phone(id, { n: 7 }); t.step(60); assert.equal(mine(), 1, 'reloading'); assert(t.th(by, 'readyAt') > t.now);
  t.load(); t.phone(id, { n: 12 }); t.step(SWING_MS + 60); assert.equal(mine(), 1, 'a count that jumps is a phone catching up, not five throws');
  t.phone(id, { n: 13, f: [4, -4] }); t.step(SWING_MS + 60); assert.equal(mine(), 2); assert.deepEqual(aimOf(from, t.state.flights[1].to).map(n => Math.round(n * 100) / 100), [ARENA.aimU, ARENA.aimVMin], 'a wild aim is brought into the window');
  // A phone that reloads mid-turn starts counting from nothing again: that is a phone catching up too, and its next tap throws.
  t.until(() => !t.state.flights.length, 4000); t.load(); t.phone(id, { n: 0, m: 0, w: 0, s: 0, o: 0 }); t.step(SWING_MS + 60); assert.equal(mine(), 0); t.phone(id, { n: 1 }); t.step(SWING_MS + 60); assert.equal(mine(), 1);
});
test('only offer swaps that change the item, gold or order', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, { tray } = t.state.th[by];
  assert.equal(t.th(by, 'flags') & FLAG.swap, 0);
  tray[1] = { ...tray[0], g: 1 };
  assert(t.th(by, 'flags') & FLAG.swap); assert(t.th(by, 'flags') & FLAG.nextGold);
  tray[1] = { ...tray[0], o: by };
  assert(t.th(by, 'flags') & FLAG.swap);
});

test('the tray holds two, and a chef may swap them', () => {
  const t = new Table(2, quick); t.toLive(); t.toStage('frenzy'); const by = t.thrower, id = t.state.roster[by].id; t.state.th[by].tray = [{ kind: 'pizza' }, { kind: 'baguette' }]; t.phone(id); t.step(20);
  assert.deepEqual([KINDS[t.th(by, 'kind')], KINDS[t.th(by, 'next')]], ['pizza', 'baguette']);
  t.phone(id, { s: 1 }); t.step(20); assert.deepEqual([KINDS[t.th(by, 'kind')], KINDS[t.th(by, 'next')]], ['baguette', 'pizza']); assert.equal(t.throw(by, 0, 1.6)!.kind, 'baguette');
  assert.equal(KINDS[t.th(by, 'kind')], 'pizza'); assert.equal(t.state.th[by].tray.length, 2, 'and the tray fills again');
  // The aim is held to what is in hand: a pizza cannot be aimed low, whatever was aimed with the baguette.
  t.until(() => !t.state.flights.length, 4000); t.load(); assert.equal(Math.round(aimOf(placeOf(t.state, by), t.throw(by, 0, .8)!.to)[1] * 100), 150);
});
test('who may throw, and when', () => {
  const t = new Table(3); const [a] = t.state.throwers;
  assert.match(request(t.state, a, 0, 1.6, t.now)!, /Wait for the turn/);
  t.toLive(); assert.match(request(t.state, t.wearer, 0, 1.6, t.now)!, /Only chefs throw/); assert.match(request(t.state, a, NaN, 1.6, t.now)!, /Bad aim/);
  assert.equal(request(t.state, a, 0, 1.6, t.now), null); assert.match(request(t.state, a, 0, 1.6, t.now)!, /Already throwing/); t.step(SWING_MS + 20); assert.match(request(t.state, a, 0, 1.6, t.now)!, /reloading/);
  // The room throws about as much however big it is, and the air is never fuller than a wearer can read.
  assert.equal(reloadScale(3), 1); assert.equal(reloadScale(1), 1); near(reloadScale(6), 2);
  const big = new Table(7); big.toLive(); assert.equal(big.state.line.length, 6); for (const index of big.state.line) request(big.state, index, 0, 1.6, big.now);
  big.step(SWING_MS + 30); assert.equal(big.state.flights.length, ARENA.maxFlights); assert(big.th(big.thrower, 'readyAt') - big.now > PLAN.full.reload[0] * 1.8);
});

test('six simultaneous releases tell the waiting chef to try again, then clear the warning on the next throw', () => {
  const t = new Table(7); t.toLive();
  for (const index of t.state.line) t.phone(t.state.roster[index].id, { n: 1 });
  t.step(40);
  const hits = t.state.line.filter(index => t.th(index, 'fireAt') > 0), missed = t.state.line.filter(index => t.th(index, 'flags') & FLAG.refused);
  assert.equal(hits.length, ARENA.maxFlights); assert.equal(missed.length, 1);
  const by = missed[0], id = t.state.roster[by].id;
  assert.equal(t.kt(by, 'n'), 1); assert.equal(t.th(by, 'readyAt'), 0);
  assert(t.th(by, 'flags') & FLAG.crowded);
  assert(t.state.line.every(index => t.th(index, 'flags') & FLAG.full));
  t.until(() => !(t.th(by, 'flags') & FLAG.full), 3000);
  assert(t.th(by, 'flags') & FLAG.crowded, 'the reason survives until the next acknowledgement');
  t.phone(id, { n: 2 }); t.step(40); assert.equal(t.kt(by, 'n'), 2);
  assert.equal(t.th(by, 'flags') & (FLAG.refused | FLAG.crowded), 0);
  assert(t.th(by, 'fireAt') > 0);
});

test('a quick full-screen rub clears the cream at the minimum time without a second gesture', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, id = t.state.roster[by].id;
  t.state.th[by].creamedAt = t.now;
  t.step(300); t.phone(id, { w: 1 }); t.step(CREAMED.minMs - 320);
  assert(t.th(by, 'creamedAt') > 0);
  t.step(40); assert.equal(t.th(by, 'creamedAt'), 0);
});

// --- A fight in both directions ---------------------------------------------------------------------------------------

test('a pie in the face: points to the chef, a spotless point gone, cream on the visor and a mark on the avatar', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, w = t.wearer;
  assert.equal(t.state.scores[w], PLAN.full.clean); assert.equal(t.view().clean, PLAN.full.clean); near(t.view().stand, 1.6);
  const shot = t.throw(by, 0, 1.6)!, result = t.verdict(shot.id), view = t.view();
  assert.equal(result.verdict, 'hit'); assert.equal(result.thrower, POINTS.hit); assert.equal(view.scores[by], POINTS.hit); assert.equal(view.scores[w], PLAN.full.clean - 1); assert.equal(view.clean, PLAN.full.clean - 1); assert.equal(view.tally.taken, 1); assert.equal(view.hits[by], 1);
  assert(result.at - shot.t0 > 1100 && result.at - shot.t0 <= 1350, 'it lands when the pie does'); assert(result.p[2] < 0 && Math.hypot(result.p[0], result.p[1]) < .1, 'square in the face, in the head’s own axes');
  const blobs = unpackBlobs(view.cream); assert.equal(blobs.length, 1); assert(Math.abs(blobs[0].x) < .2 && Math.abs(blobs[0].y) < .2 && coverage(blobs) > .25); assert.equal(KINDS[blobs[0].kind], 'pie');
  assert.equal(view.marks.length, 4); assert.equal(KINDS[view.marks[0]], 'pie'); assert(view.marks[3] > 0);
  // Standing there for ever costs no more than the spotless points: the wearer's score never goes below nothing.
  t.state.volleys = []; for (let i = 0; i < PLAN.full.clean + 3; i++) { t.load(); t.verdict(t.throw(by, 0, 1.6)!.id); }
  assert.equal(t.view().clean, 0); assert.equal(t.view().scores[w], 0); assert(unpackBlobs(t.view().cream).length <= VISOR.max);
});
test('a dodge scores nothing for anyone: staying spotless is its own reward, and a near miss is called a close shave', () => {
  for (const [lean, verdict] of [[.45, 'dodge'], [.3, 'shave']] as const) {
    const { result, t } = thrown('pie', [lean, 0]);
    assert.equal(result.verdict, verdict); assert.deepEqual([result.thrower, result.wearer], [0, 0]); assert.equal(t.view().clean, PLAN.full.clean); assert.equal(t.view().tally.shaves, verdict === 'shave' ? 1 : 0);
  }
  // Thrown wide of someone who never moved is nobody's dodge.
  const t = new Table(2); t.toLive(); assert.equal(t.verdict(t.throw(t.thrower, .7, 2.1)!.id).verdict, 'wide');
});
test('swatted back: the pie flies home, its chef wears it and cannot throw until they have wiped their screen', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, id = t.state.roster[by].id, air = () => t.state.flights.find(flight => flight.by === by); t.head = swat(air);
  const shot = t.throw(by, 0, 1.6)!, result = t.verdict(shot.id);
  assert.equal(result.verdict, 'back'); assert.deepEqual([result.thrower, result.wearer], [0, POINTS.back]); assert.equal(t.view().tally.backs, 1); assert.equal(t.view().clean, PLAN.full.clean);
  const home = t.state.flights.find(flight => flight.by === WEARER)!; assert.equal(home.at, by); assert.equal(home.kind, 'pie'); near(gap(home.to, [placeOf(t.state, by).at[0], 1.22, placeOf(t.state, by).at[2]]), 0); assert(gap(home.from, STILL) < .9, 'it leaves from where it was swatted');
  assert(t.view().shots.some(other => other.id === home.id && other.at === by), 'every screen sees it fly back');
  const creamed = t.verdict(home.id); assert.equal(creamed.verdict, 'creamed'); assert.equal(creamed.on, by); assert.equal(creamed.at, home.t0 + home.ms); assert(t.th(by, 'creamedAt') > 0); assert.equal(t.view().tally.creamed, 1);
  t.load(); assert.match(request(t.state, by, 0, 1.6, t.now)!, /Wipe your screen/);
  t.phone(id, { w: 1 }); t.step(40); assert(t.th(by, 'creamedAt') > 0, 'a twitch the instant it lands is not a wipe');
  t.step(CREAMED.minMs); t.phone(id, { w: 2 }); t.step(40); assert.equal(t.th(by, 'creamedAt'), 0); assert.equal(request(t.state, by, 0, 1.6, t.now), null);
  // Nobody is locked out for good: a screen that is never wiped clears itself.
  t.step(SWING_MS + 20); t.until(() => t.state.th[by].creamedAt > 0, 4000); t.step(CREAMED.maxMs + 100); assert.equal(t.th(by, 'creamedAt'), 0);
});
test('a still hand is not a shield, one hand cannot swat twice in a breath, and a slower swat counts once the speed is tuned down', () => {
  const still = new Table(2); still.toLive(); still.head = () => ({ p: STILL, right: [0, 1.58, -.4] });
  assert.equal(still.verdict(still.throw(still.thrower, 0, 1.6)!.id).verdict, 'hit');
  const t = new Table(3); t.toLive(); const [a, b] = t.state.throwers; t.head = swat(() => t.state.flights.find(flight => flight.by === a));
  request(t.state, a, 0, 1.6, t.now); t.step(200); request(t.state, b, 0, 1.6, t.now); t.step(SWING_MS + 60);
  const first = t.state.flights.find(flight => flight.by === a)!, second = t.state.flights.find(flight => flight.by === b)!;
  assert.equal(t.verdict(first.id).verdict, 'back'); assert.equal(t.verdict(second.id).verdict, 'hit', `the hand has cream on it for ${ARENA.swatRestMs} ms`);
  // A gentle push through the pie, 0.45 m/s: nothing at the default speed, a swat once the wearer has tuned it down.
  const slow = (speed: number) => { const s = new Table(2); s.act('hs', { type: 'tune', key: 'swatSpeed', value: speed }); s.toLive(); s.head = time => { const flight = s.state.flights[0]; if (!flight) return { p: STILL }; const meet = flight.t0 + flight.ms - 180, at = shotAt(flight, meet); return { p: STILL, right: [at[0] + .45 * (time - meet) / 1000, at[1], at[2]] }; }; return s.verdict(s.throw(s.thrower, 0, 1.6)!.id).verdict; };
  assert.equal(slow(TUNE_SPEC.swatSpeed.def), 'hit'); assert.equal(slow(.4), 'back');
});
test('a hand the cameras lose mid-swing still finishes its swat; one that has been gone a while does not', () => {
  // A straight sweep at 2 m/s through the place the pie will be, which the cameras stop seeing `goneMs` before it gets there.
  const run = (goneMs: number) => { const t = new Table(2); t.toLive(); t.head = time => { const flight = t.state.flights.find(flight => flight.by === t.thrower); if (!flight) return { p: STILL }; const meet = flight.t0 + flight.ms * (1 - .42 / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2])), at = shotAt(flight, meet); return time > meet - goneMs ? { p: STILL } : { p: STILL, right: [at[0] + 2 * (time - meet) / 1000, at[1], at[2]] }; }; return t.verdict(t.throw(t.thrower, 0, 1.6)!.id).verdict; };
  assert.equal(run(120), 'back', `lost ${120} ms before it met the pie: it was already on its way`); assert.equal(run(600), 'hit'); assert(ARENA.lostHandMs >= 150 && ARENA.lostHandMs <= 250);
});
test('a water balloon cannot be dodged by a small lean: it soaks unless it is swatted at arm’s length', () => {
  const run = (head: (t0: number, air: () => Shot | undefined) => (time: number) => Head) => { const t = new Table(2); t.toLive(); const by = t.thrower; t.deal(by, 'balloon'); t.phone(t.state.roster[by].id); t.step(20); t.head = head(t.now + SWING_MS, () => t.state.flights[0]); const result = t.verdict(t.throw(by, 0, 1.6)!.id); return { result, view: t.view() }; };
  const leaned = run(t0 => time => ({ p: [.3 * clamp((time - t0 - 600) / 400), 1.6, 0] })); assert.equal(leaned.result.verdict, 'soak'); assert.equal(leaned.result.thrower, POINTS.soak); assert.equal(leaned.view.clean, PLAN.full.clean - 1); assert.equal(unpackBlobs(leaned.view.cream).length, 3, 'three drops');
  const popped = run((_t0, air) => swat(air)); assert.equal(popped.result.verdict, 'pop'); assert.deepEqual([popped.result.thrower, popped.result.wearer], [0, POINTS.pop]); assert.equal(popped.view.cream.length, 0); assert(!popped.view.shots.some(shot => shot.by === WEARER), 'a balloon does not fly back');
  assert.equal(run(t0 => time => ({ p: [.42 * clamp((time - t0 - 500) / 400), 1.3, 0] })).result.verdict, 'dodge', 'getting right away from it works too');
});
test('a chili burns: fan your face in time and that is that; leave it and it costs another point, unless no hand has been seen all turn', () => {
  const hit = (head: (hitAt: number) => (time: number) => Head, before: Head = { p: STILL, left: [.4, 1.2, -.3] }) => { const t = new Table(2, { ...PLAIN, kitchen: 'noodle' }); t.head = () => before; t.toLive(); const by = t.thrower; t.deal(by, 'chili'); const result = t.verdict(t.throw(by, 0, 1.6)!.id); assert.equal(result.verdict, 'hit'); assert(t.view().fire > t.now); near(t.view().fire - result.at, VISOR.fireMs, 2); t.head = head(result.at); t.step(VISOR.fireMs + 300); return { t, by }; };
  const left = hit(() => () => ({ p: STILL, left: [.4, 1.2, -.3] })), burn = left.t.state.results.find(result => result.verdict === 'burn')!;
  assert(burn, 'left alone, it burns'); assert.deepEqual([burn.kind, burn.by, burn.thrower], ['chili', left.by, POINTS.burn]); assert.equal(left.t.view().clean, PLAN.full.clean - 2); assert.equal(left.t.view().scores[left.by], AMMO.chili.pay! + POINTS.burn); assert.deepEqual(FOODS.filter(kind => AMMO[kind].pay).map(kind => [kind, AMMO[kind].pay, AMMO[kind].flight < 1]), [['tomato', 3, true], ['chili', 3, true], ['cherry', 3, true]], 'the small fast one in each kitchen is the harder shot and pays 3'); assert.equal(left.t.view().fire, 0);
  const fanned = hit(() => time => ({ p: STILL, left: [.25 * Math.sin(time / 110), 1.62, -.3] })); assert(!fanned.t.state.results.some(result => result.verdict === 'burn')); assert.equal(fanned.t.view().clean, PLAN.full.clean - 1); assert.equal(fanned.t.view().fire, 0);
  // A wearer whose hands the glasses never saw cannot fan anything: the burn goes out by itself and costs nothing more.
  const blind = hit(() => () => ({ p: STILL }), { p: STILL }); assert(!blind.t.state.results.some(result => result.verdict === 'burn')); assert.equal(blind.t.view().clean, PLAN.full.clean - 1);
});
test('a jelly sticks to the hand that swats it: lean instead, because that hand is no use for a while', () => {
  const t = new Table(3, { ...PLAIN, kitchen: 'parlour' }); t.toLive(); const [a, b] = t.state.line; t.deal(a, 'jelly'); t.head = swat(() => t.state.flights.find(flight => flight.by === a || flight.by === b));
  const stuck = t.verdict(t.throw(a, 0, 1.6)!.id); assert.equal(stuck.verdict, 'stuck'); assert.deepEqual([stuck.thrower, stuck.wearer], [POINTS.stuck, 0]); assert.equal(t.view().cream.length, 0, 'it is on the hand, not the face'); assert(!t.state.flights.some(flight => flight.by === WEARER), 'and it does not fly back');
  assert.equal(t.view().stuck[0], 0); near(t.view().stuck[1] - stuck.at, ARENA.stuckMs, 2);
  // The same hand, a second later, swings at a scoop and does nothing; once it has come unstuck it swats again.
  t.step(700); t.deal(b, 'scoop'); assert.equal(t.verdict(t.throw(b, 0, 1.6)!.id).verdict, 'hit'); t.step(ARENA.stuckMs); assert.equal(t.view().stuck[1], 0); t.load(); t.deal(b, 'scoop'); assert.equal(t.verdict(t.throw(b, 0, 1.6)!.id).verdict, 'back');
});
test('cream on the visor: a hand passed in front of the face wipes it, and it slides off by itself for a wearer with no hands', () => {
  const blobs = splat('pie', [.02, .01, -.2], 1, 0); assert.equal(blobs.length, 1); assert.deepEqual(unpackBlobs(packBlobs(blobs)), blobs);
  assert.equal(palmOnVisor([0, 0, -.05]), null, 'a hand on the glasses is not a wipe'); assert.equal(palmOnVisor([0, 0, -.8]), null); assert.equal(palmOnVisor([0, 0, .3]), null, 'nor one behind the head'); assert(palmOnVisor([0, 0, -.6], .7), 'the wiping distance is tuned');
  assert.equal(wipe(blobs, [0, 0, -.3], [0, 0, -.3], .03), 0, 'a hand held still wipes nothing'); assert.equal(blobs[0].left, 1);
  assert.equal(wipe(blobs, [-.05, 0, -.3], [0, 0, -.3], .03), 2); assert(blobs[0].left < 1); assert.equal(wipe(blobs, [.5, 0, -.3], [.6, 0, -.3], .03), 1, 'one that misses the cream is only fanning');
  const cake = splat('cake', [0, 0, -.3], 10, 0); assert.equal(cake.length, 5); assert.equal(coverage(cake), 1, 'the big one covers everything'); const pile = [...blobs, ...cake, ...splat('pie', [0, 0, -.2], 20, 0)]; drip(pile, 0); assert.equal(pile.length, VISOR.max);
  drip(pile, TUNE_SPEC.drip.def + .1); assert.equal(pile.length, 0);
  // In the game: one pie, wiped off in about a second of waving.
  const t = new Table(2); t.head = () => ({ p: STILL, left: [.4, 1.2, -.3] }); t.toLive(); t.verdict(t.throw(t.thrower, 0, 1.6)!.id); assert.equal(unpackBlobs(t.view().cream).length, 1);
  t.step(2000); const waiting = unpackBlobs(t.view().cream)[0].left; assert(waiting < 1 && waiting > .8, 'dripping slowly');
  t.head = time => ({ p: STILL, left: [.25 * Math.sin(time / 110), 1.62, -.3] }); t.step(1500); assert.equal(t.view().cream.length, 0, 'wiped');
  // Left alone it is gone before long; for a wearer whose hands were never seen, in well under half the time.
  const lazy = new Table(2); lazy.head = () => ({ p: STILL, left: [.4, 1.2, -.3] }); lazy.toLive(); lazy.verdict(lazy.throw(lazy.thrower, 0, 1.6)!.id); lazy.step(TUNE_SPEC.drip.def * 1000 + 200); assert.equal(lazy.view().cream.length, 0);
  const handless = new Table(2); handless.toLive(); handless.verdict(handless.throw(handless.thrower, 0, 1.6)!.id); handless.step(TUNE_SPEC.drip.def * 400 + 200); assert.equal(handless.view().cream.length, 0);
});

// --- Earned and chosen ------------------------------------------------------------------------------------------------

test('a chef’s special: three splats earn the next throw three at once, spread the way that food is dodged, and only the first to land counts', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower; t.state.volleys = [];
  for (let i = 0; i < STARS; i++) { assert.equal(t.kt(by, 'stars'), i); assert.equal(t.th(by, 'flags') & FLAG.special, 0); t.load(); assert.equal(t.verdict(t.throw(by, 0, 1.6)!.id).verdict, 'hit'); }
  assert.equal(t.kt(by, 'stars'), STARS); assert.equal(t.th(by, 'flags') & FLAG.special, FLAG.special, 'the phone and the name tag know'); t.until(() => !t.state.flights.length, 3000); t.load();
  const first = t.throw(by, 0, .8)!, three = t.state.flights.filter(flight => flight.s === first.id); assert.equal(three.length, 3); assert.equal(t.kt(by, 'stars'), 0, 'spent');
  // Pies come as a column: the same lean clears all three, a bob does not, and none of it is under 0.8 m.
  assert.deepEqual(three.map(flight => Math.round(aimOf(placeOf(t.state, by), flight.to)[1] * 100)), [80, 105, 130]); assert(three.every(flight => Math.abs(flight.to[0]) < 1e-6 && flight.t0 === first.t0));
  t.head = () => ({ p: [0, 1.05, 0] }); const results = three.map(flight => t.verdict(flight.id)), landed = results.filter(result => result.verdict === 'hit');
  assert.equal(landed.length, 1); assert.equal(landed[0].thrower, POINTS.hit + POINTS.special); assert.deepEqual(results.filter(result => result !== landed[0]).map(result => result.verdict), ['void', 'void']); assert.equal(t.view().tally.taken, STARS + 1);
  // Sticks fan out sideways and stay inside the window; flat things and rings come one after another.
  assert.deepEqual(fanOf('baguette'), { u: .17, v: 0, ms: 0 }); assert.equal(clampAim('leek', 9, 1.6, undefined, true)[0], ARENA.aimU - .17); assert(fanOf('pizza').ms > 200 && fanOf('sprinkles').ms > 200 && !fanOf('pizza').u && !fanOf('pizza').v);
  const disc = new Table(2); disc.toLive(); disc.state.th[disc.thrower].stars = STARS; disc.deal(disc.thrower, 'pizza'); const head = disc.throw(disc.thrower, 0, 1.6)!, burst = disc.state.flights.filter(flight => flight.s === head.id);
  assert.deepEqual(burst.map(flight => flight.t0 - head.t0), [0, fanOf('pizza').ms, 2 * fanOf('pizza').ms]); assert(burst.every(flight => gap(flight.to, head.to) < 1e-6));
  // With the air nearly full a special waits: the throw is an ordinary one and the stars are kept.
  const busy = new Table(6); busy.toLive(); const [a, b, c, d] = busy.state.line; busy.state.th[d].stars = STARS; for (const index of [a, b, c]) request(busy.state, index, .7, 2.1, busy.now); busy.step(SWING_MS + 30);
  assert.equal(busy.th(d, 'flags') & FLAG.special, 0); assert(busy.th(d, 'flags') & FLAG.saved);
  request(busy.state, d, 0, 1.6, busy.now); busy.step(SWING_MS + 30); assert.equal(busy.state.flights.filter(flight => flight.by === d).length, 1); assert.equal(busy.state.th[d].stars, STARS);
  busy.until(() => !!(busy.th(d, 'flags') & FLAG.special), 3000); assert.equal(busy.th(d, 'flags') & FLAG.saved, 0);
});
test('golden hour: now and then something golden is dealt, worth two more to whoever comes out of it better', () => {
  const dealt = new Table(3, { ...quick, rule: 'golden' }); dealt.toLive(); dealt.toStage('frenzy'); let gold = 0, all = 0;
  for (let i = 0; i < 300; i++) { const chef = dealt.state.th[dealt.thrower]; chef.tray = []; chef.readyAt = 0; dealt.step(20); request(dealt.state, dealt.thrower, .7, 2.1, dealt.now); dealt.step(SWING_MS + 20); for (const item of chef.tray) { all++; if (item.g) gold++; } }
  assert(gold / all > .1 && gold / all < .3, `${gold} of ${all} golden`); assert.equal(new Table(3, quick).view().base.rule, 'classic');
  const t = new Table(2, { ...PLAIN, rule: 'golden' }); t.toLive(); const by = t.thrower; t.deal(by, 'pie', { g: 1 }); t.phone(t.state.roster[by].id); t.step(20); assert.equal(t.th(by, 'flags') & FLAG.gold, FLAG.gold);
  const hit = t.verdict(t.throw(by, 0, 1.6)!.id); assert.equal(hit.g, 1); assert.equal(hit.thrower, POINTS.hit + POINTS.golden);
  t.until(() => !t.state.flights.length, 3000); t.load(); t.deal(by, 'pie', { g: 1 }); t.head = swat(() => t.state.flights.find(flight => flight.by === by)); assert.equal(t.verdict(t.throw(by, 0, 1.6)!.id).wearer, POINTS.back + POINTS.golden);
});

// --- Throwing together, and the wearer's own weapons ------------------------------------------------------------------

test('a volley: everyone still holding an aim when the count ends throws at the same instant, and a hit is worth more', () => {
  const t = new Table(4, quick); t.toLive(); const [a, b, c] = t.state.throwers, id = (index: number) => t.state.roster[index].id;
  for (const index of [a, b, c]) t.phone(id(index));
  t.until(() => t.state.volleyAt > 0); const at = t.state.volleyAt; near(at - t.now, 3000, 60); assert.equal(t.view().volleyAt, Math.round(at)); assert.equal(t.view().stage, 'frenzy');
  assert.match(request(t.state, a, 0, 1.6, t.now)!, /Hold your aim/);
  t.phone(id(a), { a: [0, 1.6] }); t.phone(id(b), { a: [0, 1.6] }); t.phone(id(c), { a: [.3, 1.2] }); t.step(1500); assert(t.th(a, 'windAt') > 0);
  t.phone(id(c)); t.until(() => t.state.volleyAt === 0, 4000); t.step(20);
  const flights = t.state.flights.filter(flight => flight.v); assert.deepEqual(flights.map(flight => flight.by).sort(), [a, b].sort(), 'whoever let go sits it out');
  assert.equal(flights[0].t0, flights[1].t0); near(flights[0].t0, at, 20); assert(flights.every(flight => flight.kind === 'pie' && flight.ms < AMMO.pie.flight * 1000));
  const results = flights.map(flight => t.verdict(flight.id)); assert(results.every(result => result.v === 1)); assert.equal(results[0].verdict, 'hit'); assert.equal(results[0].thrower, POINTS.hit + POINTS.volley);
  assert.deepEqual(PLAN.full.volleys.length, 2); assert(PLAN.full.volleys.every(at => at > PLAN.full.warm && at < PLAN.full.frenzy - 2000));
  // An arm that only went up in the last beat has not been seen: it sits this one out.
  const late = new Table(3, quick); late.toLive(); late.until(() => late.state.volleyAt > 0); late.phone('p0'); late.phone('p1'); late.until(() => late.state.volleyAt - late.now < 150); late.phone(late.state.roster[late.thrower].id, { a: [0, 1.6] }); late.until(() => late.state.volleyAt === 0, 1000); late.step(20); assert.equal(late.state.flights.length, 0);
});
test('the cream cannon: lobbed within reach, caught with a hand, and a pinch creams whoever stays in the spray', () => {
  const t = new Table(4, quick), lean: Vec3 = [.3, 1.6, 0]; t.head = () => ({ p: lean }); t.toLive(); const [a, b] = t.state.throwers, w = t.wearer;
  t.until(() => t.state.flights.some(flight => flight.kind === 'can')); const can = t.state.flights.find(flight => flight.kind === 'can')!;
  near(played(t.state, t.now), PLAN.quick.gadget, 60); assert.equal(can.by, HOUSE); assert.deepEqual(can.from, ARENA.house);
  t.head = () => ({ p: lean, left: can.to }); const caught = t.verdict(can.id); assert.equal(caught.verdict, 'caught'); assert.deepEqual(t.view().gadget.slice(0, 1), [KINDS.indexOf('can')]); near(t.view().gadget[1] - caught.at, GADGET.ms, 2); assert.equal(t.view().gadget[3], 1, 'in the left hand');
  const ray = (index: number): Vec3 => { const to = placeOf(t.state, index).at, d: Vec3 = [to[0] - lean[0], 1.15 - lean[1], to[2] - lean[2]], n = Math.hypot(...d); return [d[0] / n, d[1] / n, d[2] / n]; }, score = t.state.scores[w];
  t.head = () => ({ p: lean, ray: ray(a) }); t.step(500); assert.equal(t.th(a, 'creamedAt'), 0, 'pointing is not spraying');
  t.head = () => ({ p: lean, ray: ray(a), select: true }); t.step(100); assert.equal(t.view().gadget[2], a, 'everyone sees who is in the spray'); t.step(GADGET.soak * 1000);
  assert(t.th(a, 'creamedAt') > 0); assert.equal(t.th(b, 'creamedAt'), 0); assert.equal(t.state.scores[w], score + POINTS.spray);
  const result = t.state.results.at(-1)!; assert.deepEqual([result.kind, result.verdict, result.on, result.by], ['can', 'creamed', a, WEARER]);
  // Hosing the same chef again once they have wiped is funny, and free.
  t.step(CREAMED.minMs); t.phone(t.state.roster[a].id); t.step(20); t.phone(t.state.roster[a].id, { w: 1 }); t.step(GADGET.soak * 1000 + 200); assert(t.th(a, 'creamedAt') > 0); assert.equal(t.state.scores[w], score + POINTS.spray);
  t.head = () => ({ p: lean, ray: ray(b), select: true }); t.step(GADGET.soak * 1000 + 100); assert.equal(t.state.scores[w], score + 2 * POINTS.spray);
  t.step(GADGET.ms); assert.deepEqual(t.view().gadget, [-1, 0, -1, 0], 'it runs dry');
  // Missed, it is simply lost.
  const miss = new Table(2, quick); miss.toLive(); miss.until(() => miss.state.flights.some(flight => flight.kind === 'can')); assert.equal(miss.verdict(miss.state.flights.find(flight => flight.kind === 'can')!.id).verdict, 'lost'); assert.equal(miss.view().gadget[0], -1);
});
test('the wok lid: caught, it turns back whatever reaches the hand that holds it, moving or not, and follows the gaze when no hand is seen', () => {
  const noodle = { ...quick, kitchen: 'noodle' } as const;
  const run = (hand: boolean) => {
    const t = new Table(3, noodle); t.toLive(); t.until(() => t.state.flights.some(flight => flight.kind === 'wok')); const lid = t.state.flights.find(flight => flight.kind === 'wok')!;
    t.head = () => ({ p: STILL, right: lid.to }); assert.equal(t.verdict(lid.id).verdict, 'caught'); assert.equal(t.view().gadget[3], 2);
    // Held still in front of the face: a still hand is a shield now. With the hand out of the cameras' sight, the lid stays up in front of the eyes.
    t.head = () => hand ? { p: STILL, right: [0, 1.56, -.36] } : { p: STILL }; t.load(); const [a] = t.state.line, score = t.state.scores[t.wearer];
    const blocked = t.verdict(t.throw(a, 0, 1.6)!.id); assert.equal(blocked.verdict, 'back', hand ? 'held up' : 'no hand seen'); assert.equal(t.state.scores[t.wearer], score + POINTS.back);
    const home = t.state.flights.find(flight => flight.by === WEARER)!; assert.equal(t.verdict(home.id).on, a, 'and its chef wears it');
    t.step(GADGET.ms); assert.equal(t.view().gadget[0], -1); t.until(() => !t.state.th[a].creamedAt, CREAMED.maxMs + 500); t.load(); assert.equal(t.verdict(t.throw(a, 0, 1.6)!.id).verdict, 'hit', 'gone, it is a hand again');
  };
  run(true); run(false);
  // What it does not reach still lands: a lid held down by the hip is no shield for the face.
  const low = new Table(3, noodle); low.toLive(); low.until(() => low.state.flights.some(flight => flight.kind === 'wok')); const lid = low.state.flights.find(flight => flight.kind === 'wok')!; low.head = () => ({ p: STILL, right: lid.to }); low.verdict(lid.id);
  low.head = () => ({ p: STILL, right: [.45, .95, -.15] }); low.load(); low.deal(low.thrower, 'bao'); assert.equal(low.verdict(low.throw(low.thrower, 0, 1.6)!.id).verdict, 'hit');
});
test('the service bell: caught, a pinch rings it; everything in the air fizzles, the whole counter wears it, and it rings itself when its time is up', () => {
  const parlour = { ...quick, kitchen: 'parlour' } as const;
  const hold = () => { const t = new Table(4, parlour); t.toLive(); t.until(() => t.state.flights.some(flight => flight.kind === 'bell')); const bell = t.state.flights.find(flight => flight.kind === 'bell')!; t.head = () => ({ p: STILL, left: bell.to }); assert.equal(t.verdict(bell.id).verdict, 'caught'); t.head = () => ({ p: STILL }); t.load(); return t; };
  const t = hold(), [a, b, c] = t.state.line, score = t.state.scores[t.wearer]; const first = t.throw(a, 0, 1.6)!, second = t.throw(b, 0, 1.6)!; t.step(200); t.selects++; t.step(60);
  assert.deepEqual([first, second].map(flight => t.state.results.find(result => result.id === flight.id)?.verdict), ['void', 'void']); assert([a, b, c].every(index => t.th(index, 'creamedAt') > 0)); assert.equal(t.state.scores[t.wearer], score + POINTS.bell); assert.equal(t.view().clean, PLAN.quick.clean);
  const rung = t.state.results.at(-1)!; assert.deepEqual([rung.kind, rung.verdict, rung.by, rung.wearer], ['bell', 'creamed', WEARER, POINTS.bell]); assert.equal(t.view().gadget[0], -1, 'once');
  // Nobody loses it for want of a pinch: held to the end, it rings by itself.
  const idle = hold(), was = idle.state.scores[idle.wearer]; idle.step(GADGET.ms + 100); assert.equal(idle.state.scores[idle.wearer], was + POINTS.bell); assert(idle.state.line.every(index => idle.th(index, 'creamedAt') > 0));
});

// --- The finale -------------------------------------------------------------------------------------------------------

test('the big one: the whole room charges it with taps, and nobody taps faster than a person can', () => {
  const t = new Table(3, quick); t.toLive(); const [a, b] = t.state.throwers, id = (index: number) => t.state.roster[index].id; t.phone(id(a)); t.phone(id(b));
  t.toStage('charge'); assert.match(request(t.state, a, 0, 1.6, t.now)!, /big one/); assert.deepEqual(t.view().cake.slice(0, 2), [0, 1]); near(t.view().cake[2] - t.now, PLAN.quick.charge, 60); near(t.view().left, PLAN.quick.charge, 60);
  t.phone(id(a), { m: 500 }); t.step(60); assert(t.kt(a, 'pumps') <= 8, 'five hundred taps in one message is a script, not a thumb');
  let taps = 500; t.until(() => { t.phone(id(a), { m: ++taps }); t.phone(id(b), { m: taps }); return t.state.stage === 'cake'; }, 8000);
  assert(t.kt(a, 'pumps') > 40 && t.kt(b, 'pumps') > 40); const cake = t.state.flights.find(flight => flight.kind === 'cake')!;
  assert.equal(cake.tiers, CAKE.tiers, 'two people tapping flat out fill it'); assert.deepEqual(cake.from, ARENA.cakeFrom); assert.deepEqual(cake.to, [0, 1.48, 0]); assert.equal(cake.ms, CAKE.flightMs); assert(cakeRadius(CAKE.tiers) > 2 * AMMO.pie.rx);
  // Standing there, it lands: everyone who tapped scores, and the wearer loses a spotless point a tier and one more.
  const clean = t.view().clean, landed = t.verdict(cake.id); assert.equal(landed.verdict, 'land'); assert.equal(landed.thrower, POINTS.cakeLand + CAKE.tiers);
  assert.deepEqual([a, b].map(index => t.state.turnScores[index]), [landed.thrower, landed.thrower]); assert.equal(t.view().clean, Math.max(0, clean - 1 - CAKE.tiers)); assert.equal(t.view().tally.cake, -1); assert.equal(t.view().marks.at(-3), 127);
  assert.equal(t.view().stage, 'over'); t.until(() => t.state.turns.phase === 'recap', CAKE.lingerMs + 500); assert.deepEqual([t.view().base.clip?.replay.verdict, t.view().base.clip?.replay.kind], ['land', 'cake'], 'the replay is the big one');
  // Nobody tapped: one sad tier, and nobody is paid for it.
  const idle = new Table(3, quick); idle.toLive(); idle.toStage('cake'); const small = idle.state.flights.find(flight => flight.kind === 'cake')!; assert.equal(small.tiers, 1); assert.equal(idle.verdict(small.id).verdict, 'land'); assert.deepEqual(idle.state.throwers.map(index => idle.state.turnScores[index]), [0, 0]);
});
test('punch it away: two hands thrown at the big one send it back over the counter and every chef wears it', () => {
  const thrust = (t0: number) => (time: number) => -.25 - .43 * clamp((time - t0 - 2250) / 250);
  const run = (hands: (z: number, time: number) => Partial<Head>, people = 3) => { const t = new Table(people, quick); t.toLive(); t.toStage('cake'); const cake = t.state.flights.find(flight => flight.kind === 'cake')!, z = thrust(cake.t0); t.head = time => ({ p: STILL, ...hands(z(time), time) }); return { t, cake, result: t.verdict(cake.id) }; };
  const both = run(z => ({ left: [-.15, 1.48, z], right: [.15, 1.48, z] })); assert.equal(both.result.verdict, 'punch'); assert.equal(both.result.wearer, POINTS.cakePunch + 1); assert.equal(both.t.view().tally.cake, 1);
  assert(both.result.at - both.cake.t0 > 2200 && both.result.at - both.cake.t0 < 2900, 'as it arrives'); assert.equal(both.t.state.turnScores[both.t.wearer], PLAN.quick.clean + POINTS.cakePunch + 1);
  both.t.step(700); assert(both.t.state.throwers.every(index => both.t.th(index, 'creamedAt') > 0), 'cake for everyone');
  const [fast, slow] = both.t.state.throwers;
  both.t.phone(both.t.state.roster[fast].id, { w: 1 }); both.t.step(CREAMED.minMs);
  assert.equal(both.t.th(fast, 'creamedAt'), 0, 'a quick wipe also works after the big one');
  assert(both.t.th(slow, 'creamedAt') > 0, 'only the phone that swiped is clean');
  both.t.until(() => both.t.state.turns.phase === 'recap', CAKE.lingerMs + 500); assert.equal(both.t.view().base.clip?.replay.verdict, 'punch');
  // Glasses only track hands in front of their cameras: one tracked hand is enough when the other is out of sight.
  assert.equal(run(z => ({ right: [.15, 1.48, z] })).result.verdict, 'punch');
  // One hand is not two.
  assert.equal(run(z => ({ left: [-.15, 1.3, -.25], right: [.15, 1.48, z] })).result.verdict, 'land');
  // Arms held out are not a punch, and neither is wiping cream off or flapping.
  assert.equal(run(() => ({ left: [-.15, 1.48, -.68], right: [.15, 1.48, -.68] })).result.verdict, 'land');
  assert.equal(run((_z, time) => ({ right: [.3 * Math.sin(time / 90), 1.6, -.3] })).result.verdict, 'land');
  // With no hands tracked at all, a pinch as it arrives does it; a pinch long before does not.
  const pinch = new Table(3, quick); pinch.toLive(); pinch.toStage('cake'); const flight = pinch.state.flights.find(item => item.kind === 'cake')!; pinch.step(600); pinch.selects++; pinch.step(1900); assert(pinch.state.flights.includes(flight), 'too early'); pinch.selects++; assert.equal(pinch.verdict(flight.id).verdict, 'punch');
  // The more tiers, the more it is worth either way.
  assert(cakeRadius(4) - cakeRadius(1) > .2);
});

// --- Deciding a hit fairly --------------------------------------------------------------------------------------------

test('a hit is judged where the head was when the food was there, however late the pose arrives', () => {
  for (const kind of ['pie', 'chili', 'jelly'] as const) {
    const verdicts = [0, 60, 120, 230, 400].map(lag => {
      const t = new Table(2, { ...PLAIN, kitchen: kind === 'pie' ? 'bakery' : kind === 'chili' ? 'noodle' : 'parlour' }); t.lagMs = lag; t.toLive(); const by = t.thrower; t.deal(by, kind); let start = Infinity;
      // A flinch of 0.45 m in 150 ms that has the head out from under it 20 ms before it would have touched: the last moment a person could.
      const lean = (time: number) => .45 * clamp((time - start) / 150), still: Vec3 = [0, 1.6, ARENA.headBack]; t.head = time => ({ p: [lean(time), 1.6, 0] });
      t.phone(t.state.roster[by].id); t.step(20); const shot = t.throw(by, 0, 1.6)!; let touch = shot.t0; while (clearance(shot, shotAt(shot, touch), still, HEAD_PAD) >= 0) touch++;
      start = touch - (AMMO[kind].rx + HEAD_PAD) / .003 - 20; const result = t.verdict(shot.id);
      // A server that judged against the newest pose it had would call this last-moment lean a hit.
      let naive = Infinity; for (let time = shot.t0; time <= shot.t0 + shot.ms + 350; time += 8) naive = Math.min(naive, clearance(shot, shotAt(shot, time), [lean(time - 120), 1.6, ARENA.headBack], HEAD_PAD));
      assert(naive < 0, 'the test is only worth something if 120 ms would have mattered'); return result.verdict;
    });
    // Up to a quarter of a second of delay changes nothing: the server waits that long for the pose it needs, and no longer. A link
    // slower than that is judged on the newest pose it has, and there this lean is too late.
    assert.deepEqual(verdicts, ['shave', 'shave', 'shave', 'shave', 'hit'], `${kind} with 0, 60, 120, 230 and 400 ms of delay`);
  }
  assert.deepEqual(NET, { waitMs: 250, trustMs: 250, staleMs: 400, historyMs: 1000, stepMs: 8 }); assert.equal(ARENA.grace, .04); near(HEAD_PAD, ARENA.headRadius - .04);
  // A swat is judged in the past too: the same swing sends the pie back at any delay the server waits for.
  for (const lag of [0, 120, 220]) { const t = new Table(2); t.lagMs = lag; t.toLive(); t.head = swat(() => t.state.flights.find(flight => flight.by === t.thrower)); assert.equal(t.verdict(t.throw(t.thrower, 0, 1.6)!.id).verdict, 'back', `${lag} ms`); }
});
test('a silent headset is not fair game: what is in the air fizzles and nobody may throw', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, shot = t.throw(by, 0, 1.6)!; t.step(300); t.head = () => null;
  const result = t.verdict(shot.id); assert.equal(result.verdict, 'void'); assert.deepEqual([result.thrower, result.wearer], [0, 0]); assert.equal(t.view().clean, PLAN.full.clean); assert.equal(t.view().pose, null);
  t.load(); assert.match(request(t.state, by, 0, 1.6, t.now)!, /Paused|dropped out/);
  // A link that simply stops is the same: after the policy's limit the air clears and the chefs hold fire.
  const frozen = new Table(2); frozen.toLive(); const last = frozen.throw(frozen.thrower, 0, 1.6)!; frozen.frozen = true; frozen.step(NET.staleMs + 100); assert.equal(frozen.state.results.find(item => item.id === last.id)?.verdict, 'void'); frozen.load(); assert.match(request(frozen.state, frozen.thrower, 0, 1.6, frozen.now)!, /dropped out/);
  // A headset whose clock claims its poses are older than can be trusted has them taken as no older than the limit: it cannot rewrite the past.
  const slow = new Table(2); slow.toLive(); slow.lagMs = 900; slow.step(1200); near(slow.now - slow.state.history.latestMs!, NET.trustMs, 30);
  // A head that moves between two poses is judged in between them, not at either.
  const shotA: Shot = { id: 1, kind: 'pie', by: 0, t0: 0, from: place(0).hand, to: [0, 1.6, 0], ms: 1350 }; assert(closestPass(shotA, [0, 1.6, ARENA.headBack]) < 0 && closestPass(shotA, [.5, 1.6, ARENA.headBack]) > .2);
});

// --- The wire -----------------------------------------------------------------------------------------------------------

test('held input and actions are validated, and garbage never reaches the rules', () => {
  const phone = { k: 'p', n: 3, f: [.1, 1.5], m: 0, w: 2, s: 1, o: 4, c: 2, a: [0, 1] };
  assert.deepEqual(rules.parseInput(phone), phone); assert.deepEqual(rules.parseInput({ k: 'p', n: 3, f: [.1, 1.5], m: 0, w: 2 }), { k: 'p', n: 3, f: [.1, 1.5], m: 0, w: 2, s: 0, o: 0, c: 0 }); assert.deepEqual(rules.parseInput({ k: 'n' }), { k: 'n' }); assert.deepEqual(rules.neutralInput(), { k: 'n' });
  for (const bad of [null, [], { k: 'p' }, { ...phone, n: -1 }, { ...phone, n: 1.5 }, { ...phone, f: [0, NaN] }, { ...phone, f: [0, 99] }, { ...phone, a: [1] }, { ...phone, x: 1 }, { ...phone, c: 3 }, { ...phone, s: -2 }, { k: 'h', t: 1, p: [1, 2, 3] }, { k: 'h', t: Infinity, p: [] }, { k: 'z' }]) assert.throws(() => rules.parseInput(bad), `accepted ${JSON.stringify(bad)}`);
  assert.deepEqual(rules.parseAction({ type: 'tune', turn: 2, key: 'swatSpeed', value: .5 }), { type: 'tune', turn: 2, key: 'swatSpeed', value: .5 }); assert.deepEqual(rules.parseAction({ type: 'tune', turn: 2, key: 'reset' }), { type: 'tune', turn: 2, key: 'reset', value: 0 });
  for (const type of ['again', 'skip', 'gentle', 'calibrate', 'taught']) assert.deepEqual(rules.parseAction({ type, turn: 1 }), { type, turn: 1 });
  for (const bad of [{ type: 'throw', turn: 1 }, { type: 'start', turn: 1 }, { type: 'again' }, { type: 'again', turn: 1.5 }, { type: 'skip', turn: 1, u: 0 }, { type: 'tune', turn: 1, key: 'gravity', value: 1 }, { type: 'tune', turn: 1, key: 'bob', value: NaN }, { type: 'again', turn: 1, key: 'bob' }]) assert.throws(() => rules.parseAction(bad), `accepted ${JSON.stringify(bad)}`);
  // The wearer's seat is never a chef: phone counters sent from it change nothing.
  const t = new Table(2); t.toLive(); t.phone(t.state.roster[t.wearer].id); t.step(20); t.phone(t.state.roster[t.wearer].id, { n: 1, m: 5, w: 3, s: 1, o: 1 }); t.step(SWING_MS + 60); assert.equal(t.state.flights.length, 0); assert.equal(t.state.pass.length, 0);
  void TH;
});

test('three close shaves restore only a lost spotless point, without undoing a hit or its marks', () => {
  const t = new Table(2, { ...PLAIN, kitchen: 'parlour' }); t.toLive();
  const by = t.thrower, wearer = t.wearer;
  t.state.volleys = [];
  const toss = (kind: Kind) => { t.load(); t.deal(by, kind); return t.verdict(t.throw(by, 0, 1.6)!.id); };
  assert.equal(toss('pie').verdict, 'hit');
  for (let i = 1; i <= 6; i++) {
    const result = toss('sprinkles');
    assert.equal(result.verdict, 'shave'); assert.equal(result.wearer, i === 3 ? 1 : 0);
    assert.equal(t.view().clean, PLAN.full.clean - (i < 3 ? 1 : 0));
    assert.equal(t.state.scores[wearer], t.view().clean);
  }
  assert.equal(t.view().tally.taken, 1); assert.equal(t.view().marks.length, 4);
});
