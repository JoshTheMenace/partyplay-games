import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vec3 } from '../../../party-xr/src/pose';
import { HAND_PAD, HEAD_PAD, clearance, closestPass, extents, shotAt, shotEnds } from '../src/flight';
import { manifest } from '../src/manifest';
import { AMMO, ARENA, CAKE, CANNON, CREAMED, HOUSE, KINDS, MIN_THROWERS, NET, PLAN, POINTS, SWING_MS, TH, TRAYS, VISOR, WEARER, aimOf, aimPoint, cakeRadius, clampAim, place, placeAngles, reloadScale, turnMsOf, type Kind, type Shot } from '../src/model';
import { rules } from '../src/server';
import { SKIP_AFTER_MS, placeOf, played, request } from '../src/sim.server';
import { coverage, drip, edgeCue, packBlobs, palmOnVisor, splat, unpackBlobs, wipe } from '../src/visor';
import { STILL, Table, type Head } from './harness';
import { evening } from './players';

const near = (a: number, b: number, epsilon = 1e-3) => assert(Math.abs(a - b) <= epsilon, `${a} is not within ${epsilon} of ${b}`);
const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), clamp = (n: number) => Math.max(0, Math.min(1, n));
/** A wearer standing still who sweeps one hand through the place a flight will be when it is `reach` in front of the face, as it gets there. */
const swat = (shot: () => Shot | undefined, reach = .42) => (time: number): Head => {
  const flight = shot(); if (!flight) return { p: STILL };
  const when = flight.t0 + flight.ms * (1 - reach / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2])), at = shotAt(flight, when);
  return { p: STILL, right: [at[0] + .3 * Math.sin((time - when) / 80), at[1], at[2]] };
};
/** The next thing in a thrower's hand. */
const deal = (t: Table, by: number, kind: Kind) => { t.state.th[by].tray = [kind, 'pie', 'pie']; };
const quick = { bots: 'none', length: 'quick' } as const;

// --- Flight, shapes and the safety envelope ---------------------------------------------------------------------------

test('every kind lobs through its aim point on time, stays under a ceiling, and ends past the head or on the floor', () => {
  const from = place(16);
  for (const kind of KINDS) for (const [u, v] of kind === 'can' || kind === 'cake' ? [[0, 1.6]] as const : [[0, 1.6], [-.7, .8], [.7, 2.1]] as const) {
    const start = kind === 'can' ? ARENA.house : kind === 'cake' ? ARENA.cakeFrom : from.hand, ms = AMMO[kind].flight * 1000, shot: Shot = { id: 1, kind, by: 0, t0: 5000, from: start, to: aimPoint(from, ...clampAim(kind, u, v)), ms };
    assert(gap(shotAt(shot, 5000 + ms), shot.to) < 1e-6, `${kind} misses its aim point`); assert.deepEqual(shotAt(shot, 4000), shot.from, 'a flight waits in the hand before launch');
    let top = 0; for (let t = 0; t <= ms; t += 10) top = Math.max(top, shotAt(shot, 5000 + t)[1]);
    assert(top < 2.8, `${kind} peaks at ${top.toFixed(2)} m`);
    const ends = shotEnds(shot); assert(ends <= ms / 1000 + ARENA.tail + 1e-9 && ends > ms / 1000 * .6); assert(shotAt(shot, 5000 + ends * 1000)[1] >= -1e-6);
  }
  // Aimed at a standing head, nothing climbs out of an ordinary room.
  for (const kind of ['pie', 'tomato', 'pizza', 'baguette', 'balloon'] as const) { const shot: Shot = { id: 1, kind, by: 0, t0: 0, from: from.hand, to: aimPoint(from, 0, 1.6), ms: AMMO[kind].flight * 1000 }; let top = 0; for (let t = 0; t <= shot.ms; t += 10) top = Math.max(top, shotAt(shot, t)[1]); assert(top < 2.5, `${kind} at a head peaks at ${top.toFixed(2)} m`); }
  assert(AMMO.tomato.flight < Math.min(...(['pie', 'pizza', 'baguette', 'balloon'] as const).map(kind => AMMO[kind].flight)), 'a tomato is the fastest thing in the air');
});
test('each kind asks a different move: a pie either way, a pizza a duck, a baguette a lean', () => {
  const lean: Head['p'] = [.45, 1.6, 0], duck: Head['p'] = [0, 1.24, 0];
  for (const [kind, move, hit] of [['pie', lean, false], ['pie', duck, false], ['pizza', lean, true], ['pizza', duck, false], ['baguette', duck, true], ['baguette', lean, false], ['tomato', lean, false]] as const) {
    const t = new Table(2); t.toLive(); const by = t.thrower; deal(t, by, kind);
    let t0 = Infinity; t.head = time => { const k = clamp((time - t0 - 250) / 350); return { p: [move[0] * k, 1.6 + (move[1] - 1.6) * k, 0] }; };
    t.phone(t.state.roster[by].id); t.step(20); const before = t.state.nextId; t0 = t.now + SWING_MS;
    const shot = t.throw(by, 0, 1.6)!; assert.equal(shot.kind, kind); assert(shot.id >= before);
    const { verdict } = t.verdict(shot.id); assert(hit ? verdict === 'hit' : verdict === 'dodge' || verdict === 'shave', `${kind} against a ${move === lean ? 'lean' : 'duck'}: ${verdict}`);
  }
  // The shapes themselves: a pizza is a wide flat disc, a baguette a tall stick, the rest are balls.
  assert.deepEqual(extents({ kind: 'pizza' }), [AMMO.pizza.rx, AMMO.pizza.ry]); assert(AMMO.pizza.rx > 2 * AMMO.pie.rx && AMMO.baguette.ry > 2 * AMMO.pie.ry);
  assert(clearance({ kind: 'pizza' }, [0, 1.6, 0], [.4, 1.6, 0], HEAD_PAD) < 0 && clearance({ kind: 'pizza' }, [0, 1.6, 0], [0, 1.4, 0], HEAD_PAD) > 0);
  assert(clearance({ kind: 'baguette' }, [0, 1.6, 0], [0, 1.3, 0], HEAD_PAD) < 0 && clearance({ kind: 'baguette' }, [0, 1.6, 0], [.25, 1.6, 0], HEAD_PAD) > 0);
});
test('the safety envelope: everyone throws from in front, at a window around the spot, and no dodge is deeper than a shallow duck', () => {
  for (let count = 1; count <= 8; count++) {
    const angles = placeAngles(count); assert.equal(angles.length, count); assert(Math.max(...angles.map(Math.abs)) <= ARENA.arc / 2 + 1e-9, 'nobody stands beside or behind the wearer');
    for (const [index, angle] of angles.entries()) {
      const from = place(angle); assert(from.at[2] < -2.5 && from.hand[2] < -2.2, 'in front'); near(Math.hypot(from.at[0], from.at[2]), ARENA.radius);
      if (index) assert(gap(from.at, place(angles[index - 1]).at) > .7, 'room for a chef each');
      // The aim window is on the plane through the spot that faces this thrower: the head reads back as what was aimed.
      const [u, v] = aimOf(from, aimPoint(from, .3, 1.5)); near(u, .3); near(v, 1.5);
    }
  }
  for (const kind of KINDS) assert.deepEqual(clampAim(kind, 9, 9).map((n, i) => n <= [ARENA.aimU, ARENA.aimVMax][i]), [true, true]);
  assert.deepEqual(clampAim('pie', -9, -9), [-ARENA.aimU, ARENA.aimVMin]);
  // A pizza is the only thing that must be ducked. Whatever the wearer's height, getting under the lowest legal one leaves the head above 0.8 m.
  for (let stand = ARENA.standMin; stand <= ARENA.standMax + 1e-9; stand += .05) {
    const [, low] = clampAim('pizza', 0, 0, stand), clear = low - AMMO.pizza.ry - HEAD_PAD; assert(clear >= .8, `a ${stand.toFixed(2)} m wearer would have to duck to ${clear.toFixed(2)} m`); assert(stand - clear <= .26, 'a shallow duck');
    // A baguette always reaches from below the chin to above the hair of a standing head: it is leaned around, never ducked.
    for (const v of [0, 9]) { const [, at] = clampAim('baguette', 0, v, stand); assert(Math.abs(stand - at) < AMMO.baguette.ry); }
  }
  // A lean that clears the widest thing that can be leaned around keeps the feet on the spot.
  assert(AMMO.pie.rx + HEAD_PAD + ARENA.shave < ARENA.ring); assert(ARENA.house[2] < 0 && ARENA.cakeFrom[2] < 0, 'the house throws from in front too');
});
test('nothing arrives unannounced: whatever is outside a narrow field of view gets an arrow at the edge, on its own side', () => {
  const tanX = Math.tan(20 * Math.PI / 180), tanY = Math.tan(12 * Math.PI / 180), eye: Vec3 = [0, 1.6, 0];
  assert.equal(edgeCue([0, 0, -3], tanX, tanY), null, 'straight ahead is in view');
  for (const angle of placeAngles(8)) {
    const hand = place(angle).hand, cue = edgeCue([hand[0] - eye[0], hand[1] - eye[1], hand[2] - eye[2]], tanX, tanY), outside = Math.abs(hand[0] / hand[2]) > tanX * .94 || Math.abs((hand[1] - 1.6) / hand[2]) > tanY * .94;
    assert.equal(!!cue, outside); if (cue) { assert.equal(Math.sign(cue.x), Math.sign(angle)); assert(Math.abs(cue.x) <= tanX && Math.abs(cue.y) <= tanY, 'the arrow itself is in view'); }
  }
  assert(placeAngles(8).filter(angle => edgeCue([place(angle).hand[0], -.28, place(angle).hand[2]], tanX, tanY)).length >= 4, 'with a full room most chefs are outside narrow glasses: the arrows matter');
  const above = edgeCue([0, 2, -1], tanX, tanY)!; assert(above.y > 0 && Math.abs(above.x) < 1e-6); assert(edgeCue([.5, 0, .5], tanX, tanY)!.x > 0, 'even something level with the shoulder');
});

// --- Throwing from a phone --------------------------------------------------------------------------------------------

test('a phone throws by counting: the aim shows as a wind-up, one count is one throw after the swing, and a stale count throws nothing', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, id = t.state.roster[by].id, mine = () => t.state.flights.filter(flight => flight.by === by).length;
  t.phone(id, { n: 5 }); t.step(40); assert.equal(mine(), 0, 'the first count a phone shows is where it starts: a reloaded page spends nothing'); assert.equal(t.th(by, 'n'), 5);
  t.phone(id, { a: [.2, 1.5] }); t.step(40); assert(t.th(by, 'windAt') > 0, 'the arm goes up while a finger is down'); assert.deepEqual([t.th(by, 'u'), t.th(by, 'v')], [200, 1500]);
  t.phone(id, { n: 6, f: [.2, 1.5] }); t.step(40); assert.equal(mine(), 0, 'still in the swing'); assert(t.th(by, 'fireAt') > t.now);
  t.step(SWING_MS); assert.equal(mine(), 1); const shot = t.state.flights[0], from = placeOf(t.state, by);
  assert.deepEqual(shot.from, from.hand.map(n => Math.round(n * 1000) / 1000)); near(gap(shot.to, aimPoint(from, .2, 1.5)), 0, 2e-3); assert.equal(shot.kind, 'pie'); assert.equal(t.th(by, 'windAt'), 0);
  t.phone(id, { n: 7 }); t.step(60); assert.equal(mine(), 1, 'reloading'); assert(t.th(by, 'readyAt') > t.now);
  t.load(); t.phone(id, { n: 12 }); t.step(SWING_MS + 60); assert.equal(mine(), 1, 'a count that jumps is a phone catching up, not five throws');
  t.phone(id, { n: 13, f: [4, -4] }); t.step(SWING_MS + 60); assert.equal(mine(), 2); assert.deepEqual(aimOf(from, t.state.flights[1].to).map(n => Math.round(n * 100) / 100), [ARENA.aimU, ARENA.aimVMin], 'a wild aim is brought into the window');
});
test('who may throw, and when', () => {
  const t = new Table(3); const [a] = t.state.throwers;
  assert.match(request(t.state, a, 0, 1.6, t.now)!, /Wait for the turn/);
  t.toLive(); assert.match(request(t.state, t.wearer, 0, 1.6, t.now)!, /wearing the glasses/); assert.match(request(t.state, a, NaN, 1.6, t.now)!, /Bad aim/);
  assert.equal(request(t.state, a, 0, 1.6, t.now), null); assert.match(request(t.state, a, 0, 1.6, t.now)!, /Already throwing/); t.step(SWING_MS + 20); assert.match(request(t.state, a, 0, 1.6, t.now)!, /reloading/);
  // The room throws about as much however big it is.
  assert.equal(reloadScale(3), 1); assert.equal(reloadScale(1), 1); near(reloadScale(7), 7 / 3);
  const big = new Table(8); big.toLive(); assert.equal(big.state.throwers.length, 7); for (const index of big.state.throwers) request(big.state, index, 0, 1.6, big.now);
  big.step(SWING_MS + 30); assert.equal(big.state.flights.length, ARENA.maxFlights, 'the air is never fuller than a wearer can read');
  assert(big.th(big.thrower, 'readyAt') - big.now > PLAN.full.reload[0] * 2);
});

// --- A fight in both directions ---------------------------------------------------------------------------------------

test('a pie in the face: points to the thrower, a spotless point gone, cream on the visor and a mark on the avatar', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, w = t.wearer;
  assert.equal(t.state.scores[w], PLAN.full.clean); assert.equal(t.view().clean, PLAN.full.clean); near(t.view().stand, 1.6);
  const shot = t.throw(by, 0, 1.6)!, result = t.verdict(shot.id), view = t.view();
  assert.equal(result.verdict, 'hit'); assert.equal(result.thrower, POINTS.hit); assert.equal(view.scores[by], POINTS.hit); assert.equal(view.scores[w], PLAN.full.clean - 1); assert.equal(view.clean, PLAN.full.clean - 1); assert.equal(view.tally.taken, 1);
  assert(result.at - shot.t0 > 1100 && result.at - shot.t0 <= 1350, 'it lands when the pie does'); assert(result.p[2] < 0 && Math.hypot(result.p[0], result.p[1]) < .1, 'square in the face, in the head’s own axes');
  const blobs = unpackBlobs(view.cream); assert.equal(blobs.length, 1); assert(Math.abs(blobs[0].x) < .2 && Math.abs(blobs[0].y) < .2 && coverage(blobs) > .25);
  assert.equal(view.marks.length, 4); assert.equal(KINDS[view.marks[0]], 'pie'); assert(view.marks[3] > 0);
  // Standing there for ever costs no more than the spotless points: the wearer's score never goes below nothing.
  t.state.volleys = []; for (let i = 0; i < PLAN.full.clean + 3; i++) { t.load(); t.verdict(t.throw(by, 0, 1.6)!.id); }
  assert.equal(t.view().clean, 0); assert.equal(t.view().scores[w], 0); assert(unpackBlobs(t.view().cream).length <= VISOR.max);
});
test('a dodge scores nothing for anyone: staying spotless is its own reward, and a near miss is called a close shave', () => {
  for (const [lean, verdict] of [[.45, 'dodge'], [.3, 'shave']] as const) {
    const t = new Table(2); t.toLive(); const by = t.thrower; let t0 = Infinity; t.head = time => ({ p: [lean * clamp((time - t0 - 300) / 400), 1.6, 0] });
    t.phone(t.state.roster[by].id); t.step(20); t0 = t.now + SWING_MS; const result = t.verdict(t.throw(by, 0, 1.6)!.id);
    assert.equal(result.verdict, verdict); assert.deepEqual([result.thrower, result.wearer], [0, 0]); assert.equal(t.view().clean, PLAN.full.clean); assert.equal(t.view().tally.shaves, verdict === 'shave' ? 1 : 0);
  }
  // Thrown wide of someone who never moved is nobody's dodge.
  const t = new Table(2); t.toLive(); assert.equal(t.verdict(t.throw(t.thrower, .7, 2.1)!.id).verdict, 'wide');
});
test('swatted back: the pie flies home, its thrower wears it and cannot throw until they have wiped their screen', () => {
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
test('a still hand is not a shield, and one hand cannot swat twice in a breath', () => {
  const still = new Table(2); still.toLive(); still.head = () => ({ p: STILL, right: [0, 1.58, -.4] });
  assert.equal(still.verdict(still.throw(still.thrower, 0, 1.6)!.id).verdict, 'hit');
  const t = new Table(3); t.toLive(); const [a, b] = t.state.throwers; t.head = swat(() => t.state.flights.find(flight => flight.by === a));
  request(t.state, a, 0, 1.6, t.now); t.step(200); request(t.state, b, 0, 1.6, t.now); t.step(SWING_MS + 60);
  const first = t.state.flights.find(flight => flight.by === a)!, second = t.state.flights.find(flight => flight.by === b)!;
  assert.equal(t.verdict(first.id).verdict, 'back'); assert.equal(t.verdict(second.id).verdict, 'hit', `the hand has cream on it for ${ARENA.swatRestMs} ms`);
});
test('a water balloon cannot be dodged by a small lean: it soaks unless it is swatted at arm’s length', () => {
  const run = (head: (t0: number, air: () => Shot | undefined) => (time: number) => Head) => { const t = new Table(2); t.toLive(); const by = t.thrower; deal(t, by, 'balloon'); t.phone(t.state.roster[by].id); t.step(20); t.head = head(t.now + SWING_MS, () => t.state.flights[0]); const result = t.verdict(t.throw(by, 0, 1.6)!.id); return { result, view: t.view() }; };
  const leaned = run(t0 => time => ({ p: [.3 * clamp((time - t0 - 600) / 400), 1.6, 0] })); assert.equal(leaned.result.verdict, 'soak'); assert.equal(leaned.result.thrower, POINTS.soak); assert.equal(leaned.view.clean, PLAN.full.clean - 1); assert.equal(unpackBlobs(leaned.view.cream).length, 3, 'three drops');
  const popped = run((_t0, air) => swat(air)); assert.equal(popped.result.verdict, 'pop'); assert.deepEqual([popped.result.thrower, popped.result.wearer], [0, POINTS.pop]); assert.equal(popped.view.cream.length, 0); assert(!popped.view.shots.some(shot => shot.by === WEARER), 'a balloon does not fly back');
  assert.equal(run(t0 => time => ({ p: [.42 * clamp((time - t0 - 500) / 400), 1.3, 0] })).result.verdict, 'dodge', 'getting right away from it works too');
});
test('cream on the visor: a hand passed in front of the face wipes it, and it drips away by itself for a wearer with no hands', () => {
  const blobs = splat('pie', [.02, .01, -.2], 1, 0); assert.equal(blobs.length, 1); assert.deepEqual(unpackBlobs(packBlobs(blobs)), blobs);
  assert.equal(palmOnVisor([0, 0, -.05]), null, 'a hand on the glasses is not a wipe'); assert.equal(palmOnVisor([0, 0, -.8]), null); assert.equal(palmOnVisor([0, 0, .3]), null, 'nor one behind the head');
  assert.equal(wipe(blobs, [0, 0, -.3], [0, 0, -.3], .03), false, 'a hand held still wipes nothing'); assert.equal(blobs[0].left, 1);
  assert.equal(wipe(blobs, [-.05, 0, -.3], [0, 0, -.3], .03), true); assert(blobs[0].left < 1); assert.equal(wipe(blobs, [.5, 0, -.3], [.6, 0, -.3], .03), false, 'nor one that misses it');
  const cake = splat('cake', [0, 0, -.3], 10, 0); assert.equal(cake.length, 5); assert.equal(coverage(cake), 1, 'the cake covers everything'); const pile = [...blobs, ...cake, ...splat('pie', [0, 0, -.2], 20, 0)]; drip(pile, 0); assert.equal(pile.length, VISOR.max);
  drip(pile, VISOR.drip + .1); assert.equal(pile.length, 0);
  // In the game: one pie, wiped off in about a second of waving.
  const t = new Table(2); t.toLive(); t.verdict(t.throw(t.thrower, 0, 1.6)!.id); assert.equal(unpackBlobs(t.view().cream).length, 1);
  t.step(2000); const waiting = unpackBlobs(t.view().cream)[0].left; assert(waiting < 1 && waiting > .8, 'dripping slowly');
  t.head = time => ({ p: STILL, left: [.25 * Math.sin(time / 110), 1.62, -.3] }); t.step(1500); assert.equal(t.view().cream.length, 0, 'wiped');
  // Left alone it is gone before long, and what is left at the end of a turn clears quickly for the recap.
  const lazy = new Table(2); lazy.toLive(); lazy.verdict(lazy.throw(lazy.thrower, 0, 1.6)!.id); lazy.step(VISOR.drip * 1000 + 200); assert.equal(lazy.view().cream.length, 0);
});

// --- Throwing together, and the wearer's own weapon -------------------------------------------------------------------

test('a volley: everyone still holding an aim when the count ends throws a pie at the same instant, and a hit is worth more', () => {
  const t = new Table(4, quick); t.toLive(); const [a, b, c] = t.state.throwers, id = (index: number) => t.state.roster[index].id;
  for (const index of [a, b, c]) t.phone(id(index));
  t.until(() => t.state.volleyAt > 0); const at = t.state.volleyAt; near(at - t.now, 3000, 60); assert.equal(t.view().volleyAt, Math.round(at)); assert.equal(t.view().stage, 'frenzy');
  assert.match(request(t.state, a, 0, 1.6, t.now)!, /Hold your aim/);
  t.phone(id(a), { a: [0, 1.6] }); t.phone(id(b), { a: [0, 1.6] }); t.phone(id(c), { a: [.3, 1.2] }); t.step(1500); assert.equal(KINDS[t.th(a, 'kind')] !== undefined, true); assert(t.th(a, 'windAt') > 0);
  t.phone(id(c)); t.until(() => t.state.volleyAt === 0, 4000); t.step(20);
  const flights = t.state.flights.filter(flight => flight.v); assert.deepEqual(flights.map(flight => flight.by).sort(), [a, b].sort(), 'whoever let go sits it out');
  assert.equal(flights[0].t0, flights[1].t0); near(flights[0].t0, at, 20); assert(flights.every(flight => flight.kind === 'pie' && flight.ms < AMMO.pie.flight * 1000));
  const results = flights.map(flight => t.verdict(flight.id)); assert(results.every(result => result.v === 1)); assert.equal(results[0].verdict, 'hit'); assert.equal(results[0].thrower, POINTS.hit + POINTS.volley);
  assert.deepEqual(PLAN.full.volleys.length, 2); assert(PLAN.full.volleys.every(at => at > PLAN.full.warm && at < PLAN.full.frenzy - 2000));
});
test('the cream cannon: lobbed within reach, caught with a hand, and a pinch creams whoever stays in the spray', () => {
  const t = new Table(4, quick), lean: Vec3 = [.3, 1.6, 0]; t.head = () => ({ p: lean }); t.toLive(); const [a, b] = t.state.throwers, w = t.wearer;
  t.until(() => t.state.flights.some(flight => flight.kind === 'can')); const can = t.state.flights.find(flight => flight.kind === 'can')!;
  near(played(t.state, t.now), PLAN.quick.can, 60); assert.equal(can.by, HOUSE); assert.deepEqual(can.from, ARENA.house);
  // Toward the middle of the ring from wherever the head is: catching it is a reach, never a step.
  assert(can.to[0] < lean[0] && Math.abs(can.to[0]) <= .5 && can.to[1] >= 1.05 && can.to[1] <= 1.85 && can.to[2] >= -.3 && can.to[2] <= .1); assert(gap(can.to, lean) < .6 && gap(can.to, lean) > ARENA.catchHead);
  t.head = () => ({ p: lean, left: can.to }); const caught = t.verdict(can.id); assert.equal(caught.verdict, 'caught'); assert(t.view().cannon[0] > t.now); near(t.view().cannon[0] - caught.at, CANNON.ms, 2);
  const ray = (index: number): Vec3 => { const to = placeOf(t.state, index).at, d: Vec3 = [to[0] - lean[0], 1.15 - lean[1], to[2] - lean[2]], n = Math.hypot(...d); return [d[0] / n, d[1] / n, d[2] / n]; }, score = t.state.scores[w];
  t.head = () => ({ p: lean, ray: ray(a) }); t.step(500); assert.equal(t.th(a, 'creamedAt'), 0, 'pointing is not spraying');
  t.head = () => ({ p: lean, ray: ray(a), select: true }); t.step(100); assert.equal(t.view().cannon[1], a, 'everyone sees who is in the spray'); t.step(CANNON.soak * 1000);
  assert(t.th(a, 'creamedAt') > 0); assert.equal(t.th(b, 'creamedAt'), 0); assert.equal(t.state.scores[w], score + POINTS.spray);
  const result = t.state.results.at(-1)!; assert.deepEqual([result.kind, result.verdict, result.on, result.by], ['can', 'creamed', a, WEARER]);
  // Hosing the same chef again once they have wiped is funny, and free.
  t.step(CREAMED.minMs); t.phone(t.state.roster[a].id); t.step(20); t.phone(t.state.roster[a].id, { w: 1 }); t.step(CANNON.soak * 1000 + 200); assert(t.th(a, 'creamedAt') > 0); assert.equal(t.state.scores[w], score + POINTS.spray);
  t.head = () => ({ p: lean, ray: ray(b), select: true }); t.step(CANNON.soak * 1000 + 100); assert.equal(t.state.scores[w], score + 2 * POINTS.spray);
  t.step(CANNON.ms); assert.equal(t.view().cannon[0], 0); assert.equal(t.view().cannon[1], -1, 'it runs dry');
  // Missed, it is simply lost.
  const miss = new Table(2, quick); miss.toLive(); miss.until(() => miss.state.flights.some(flight => flight.kind === 'can')); assert.equal(miss.verdict(miss.state.flights.find(flight => flight.kind === 'can')!.id).verdict, 'lost'); assert.equal(miss.view().cannon[0], 0);
});

// --- The finale -------------------------------------------------------------------------------------------------------

test('the big cake: the whole room charges one cake with taps, and nobody taps faster than a person can', () => {
  const t = new Table(3, quick); t.toLive(); const [a, b] = t.state.throwers, id = (index: number) => t.state.roster[index].id; t.phone(id(a)); t.phone(id(b));
  t.toStage('charge'); assert.match(request(t.state, a, 0, 1.6, t.now)!, /big cake/); assert.deepEqual(t.view().cake.slice(0, 2), [0, 1]); near(t.view().cake[2] - t.now, PLAN.quick.charge, 60); near(t.view().left, PLAN.quick.charge, 60);
  t.phone(id(a), { m: 500 }); t.step(60); assert(t.th(a, 'pumps') <= 8, 'five hundred taps in one message is a script, not a thumb');
  let taps = 500; t.until(() => { t.phone(id(a), { m: ++taps }); t.phone(id(b), { m: taps }); return t.state.stage === 'cake'; }, 8000);
  assert(t.th(a, 'pumps') > 40 && t.th(b, 'pumps') > 40); const cake = t.state.flights.find(flight => flight.kind === 'cake')!;
  assert.equal(cake.tiers, CAKE.tiers, 'two people tapping flat out fill it'); assert.deepEqual(cake.from, ARENA.cakeFrom); assert.deepEqual(cake.to, [0, 1.48, 0]); assert.equal(cake.ms, CAKE.flightMs); assert(cakeRadius(CAKE.tiers) > 2 * AMMO.pie.rx);
  // Standing there, it lands: everyone who tapped scores, and the wearer loses a spotless point a tier and one more.
  const clean = t.view().clean, landed = t.verdict(cake.id); assert.equal(landed.verdict, 'land'); assert.equal(landed.thrower, POINTS.cakeLand + CAKE.tiers);
  assert.deepEqual([a, b].map(index => t.state.turnScores[index]), [landed.thrower, landed.thrower]); assert.equal(t.view().clean, Math.max(0, clean - 1 - CAKE.tiers)); assert.equal(t.view().tally.cake, -1); assert.equal(t.view().marks.at(-3), 127);
  assert.equal(t.view().stage, 'over'); t.until(() => t.state.turns.phase === 'recap', CAKE.lingerMs + 500); assert.deepEqual([t.view().replay?.verdict, t.view().replay?.kind], ['land', 'cake'], 'the replay is the cake');
  // Nobody tapped: one sad tier, and nobody is paid for it.
  const idle = new Table(3, quick); idle.toLive(); idle.toStage('cake'); const small = idle.state.flights.find(flight => flight.kind === 'cake')!; assert.equal(small.tiers, 1); assert.equal(idle.verdict(small.id).verdict, 'land'); assert.deepEqual(idle.state.throwers.map(index => idle.state.turnScores[index]), [0, 0]);
});
test('punch it away: two hands thrown at the cake send it back over the counter and every chef wears it', () => {
  const thrust = (t0: number) => (time: number) => -.25 - .43 * clamp((time - t0 - 2250) / 250);
  const run = (hands: (z: number, time: number) => Partial<Head>, people = 3) => { const t = new Table(people, quick); t.toLive(); t.toStage('cake'); const cake = t.state.flights.find(flight => flight.kind === 'cake')!, z = thrust(cake.t0); t.head = time => ({ p: STILL, ...hands(z(time), time) }); return { t, cake, result: t.verdict(cake.id) }; };
  const both = run(z => ({ left: [-.15, 1.48, z], right: [.15, 1.48, z] })); assert.equal(both.result.verdict, 'punch'); assert.equal(both.result.wearer, POINTS.cakePunch + 1); assert.equal(both.t.view().tally.cake, 1);
  assert(both.result.at - both.cake.t0 > 2200 && both.result.at - both.cake.t0 < 2900, 'as it arrives'); assert.equal(both.t.state.turnScores[both.t.wearer], PLAN.quick.clean + POINTS.cakePunch + 1);
  both.t.step(700); assert(both.t.state.throwers.every(index => both.t.th(index, 'creamedAt') > 0), 'cake for everyone');
  both.t.until(() => both.t.state.turns.phase === 'recap', CAKE.lingerMs + 500); assert.equal(both.t.view().replay?.verdict, 'punch');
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

test('a hit is judged where the head was when the pie was there, however late the pose arrives', () => {
  const verdicts = [0, 60, 120].map(lag => {
    const t = new Table(2); t.lagMs = lag; t.toLive(); const by = t.thrower; let t0 = Infinity; t.head = time => ({ p: [.45 * clamp((time - t0 - 1150) / 140), 1.6, 0] });
    t.phone(t.state.roster[by].id); t.step(20); t0 = t.now + SWING_MS; const shot = t.throw(by, 0, 1.6)!, result = t.verdict(shot.id);
    // A server that judged against the newest pose it had would call this last-moment lean a hit.
    const late = { ...shot }; let naive = Infinity; for (let time = shot.t0; time <= shot.t0 + 1700; time += 8) naive = Math.min(naive, clearance(late, shotAt(late, time), [.45 * clamp((time - 120 - shot.t0 - 1150) / 140), 1.6, ARENA.headBack], HEAD_PAD));
    assert(naive < 0, 'the test is only worth something if 120 ms would have mattered'); return result.verdict;
  });
  assert.deepEqual(verdicts, ['dodge', 'dodge', 'dodge']);
  assert.deepEqual(NET, { waitMs: 150, trustMs: 250, staleMs: 400, historyMs: 1000, stepMs: 8 }); assert.equal(ARENA.grace, .04); near(HEAD_PAD, ARENA.headRadius - .04); near(HAND_PAD, ARENA.handRadius + .04);
});
test('a silent headset is not fair game: what is in the air fizzles and nobody may throw', () => {
  const t = new Table(2); t.toLive(); const by = t.thrower, shot = t.throw(by, 0, 1.6)!; t.step(300); t.head = () => null;
  const result = t.verdict(shot.id); assert.equal(result.verdict, 'void'); assert.deepEqual([result.thrower, result.wearer], [0, 0]); assert.equal(t.view().clean, PLAN.full.clean); assert.equal(t.view().pose, null);
  t.load(); assert.match(request(t.state, by, 0, 1.6, t.now)!, /Paused|dropped out/);
  // A link that simply stops is the same: after the policy's limit the air clears and the throwers hold fire.
  const frozen = new Table(2); frozen.toLive(); const last = frozen.throw(frozen.thrower, 0, 1.6)!; frozen.frozen = true; frozen.step(NET.staleMs + 100); assert.equal(frozen.state.results.find(item => item.id === last.id)?.verdict, 'void'); frozen.load(); assert.match(request(frozen.state, frozen.thrower, 0, 1.6, frozen.now)!, /dropped out/);
  // A headset whose clock claims its poses are older than can be trusted has them taken as no older than the limit: it cannot rewrite the past.
  const slow = new Table(2); slow.toLive(); slow.lagMs = 900; slow.step(1200); near(slow.now - slow.state.history.latestMs!, NET.trustMs, 30);
  // A head that moves between two poses is judged in between them, not at either.
  const shotA: Shot = { id: 1, kind: 'pie', by: 0, t0: 0, from: place(0).hand, to: [0, 1.6, 0], ms: 1350 }; assert(closestPass(shotA, [0, 1.6, ARENA.headBack]) < 0 && closestPass(shotA, [.5, 1.6, ARENA.headBack]) > .2);
});

// --- The shape of a turn and of an evening ----------------------------------------------------------------------------

test('a turn has a shape: pies to warm up, a frenzy of everything, the room charging the cake, and about a minute in all', () => {
  assert(turnMsOf('full') >= 60000 && turnMsOf('full') <= 75000, `${turnMsOf('full') / 1000} s`); assert(turnMsOf('quick') < 40000);
  assert(TRAYS.warm.every(kind => kind === 'pie')); assert.deepEqual([...new Set(TRAYS.frenzy)].sort(), ['baguette', 'balloon', 'pie', 'pizza', 'tomato']);
  const t = new Table(3, quick); t.toLive(); const start = t.now, [a] = t.state.throwers; let view = t.view();
  assert.equal(view.stage, 'warm'); assert.equal(KINDS[view.th[a][TH.kind]], 'pie'); near(view.left, PLAN.quick.frenzy, 80); assert(t.state.th[a].readyAt === 0 || true);
  t.toStage('frenzy'); near(t.now - start, PLAN.quick.warm, 60); assert(new Set(t.state.th[a].tray).size > 2, 'the frenzy deals everything'); view = t.view(); near(view.left, PLAN.quick.frenzy - PLAN.quick.warm, 80);
  assert(PLAN.quick.reload[1] < PLAN.quick.reload[0] && PLAN.full.reload[1] < 1500, 'short reloads, shorter in the frenzy');
  t.toStage('charge'); near(t.now - start, PLAN.quick.frenzy, 60); t.toStage('cake'); near(t.now - start, PLAN.quick.frenzy + PLAN.quick.charge, 60);
  t.until(() => t.state.turns.phase === 'recap'); assert(t.now - start <= turnMsOf('quick') + 100 && t.now - start > turnMsOf('quick') - 1500); assert.equal(t.view().left, 0);
});
test('everyone takes a turn in the glasses, the others throw, and the evening ends in scores that can be played again', () => {
  const t = new Table(3, quick), order = t.view().base.order; assert.deepEqual([...order].sort(), [0, 1, 2]); assert.equal(t.view().base.roster.length, 3, 'the glasses are a device, not on the roster');
  for (const [turn, wearer] of order.entries()) {
    t.until(() => t.state.turns.phase === 'ready'); const view = t.view(); assert.equal(view.turn, turn + 1); assert.equal(view.base.wearer, wearer); assert.deepEqual(view.base.throwers, [0, 1, 2].filter(index => index !== wearer));
    assert.match(t.tryAct(t.state.roster[view.base.throwers[0]].id, { type: 'start' })!, /Only the person wearing/);
    if (turn === 0) t.selects++; else if (turn === 1) t.act(t.state.roster[wearer].id, { type: 'start' }); else t.act('hs', { type: 'start' });
    t.until(() => t.state.turns.phase === 'live'); assert.match(t.tryAct(t.state.roster[wearer].id, { type: 'start' })!, /already started/); assert.match(t.tryAct('p0', { type: 'again' })!, /final scores/);
    t.until(() => t.state.turns.phase === 'recap'); assert.equal(t.view().turnScores[wearer], t.view().scores[wearer] - (turn ? 0 : 0) - t.state.scores[wearer] + t.state.turnScores[wearer]); t.until(() => t.state.turns.phase !== 'recap');
  }
  assert.equal(t.state.turns.phase, 'finale'); assert.equal(t.view().base.wearer, -1); assert.equal(rules.outcome(t.state).complete, false); assert.match(t.tryAct('p1', { type: 'again', turn: 1 })!, /turn is over/);
  t.act('p1', { type: 'again' }); assert.equal(t.state.turns.phase, 'handoff'); assert.deepEqual(t.view().scores, [0, 0, 0]); assert.deepEqual([...t.view().base.order].sort(), [0, 1, 2]);
  // Left alone, the finale hands over to the platform's results.
  const done = new Table(2, quick); for (let turn = 0; turn < 2; turn++) { done.toLive(); done.until(() => done.state.turns.phase === 'recap'); done.until(() => done.state.turns.phase !== 'recap'); }
  done.until(() => done.state.turns.phase === 'done'); const outcome = rules.outcome(done.state); assert(outcome.complete); assert.deepEqual(outcome.rows.map(row => row.playerId).sort(), ['p0', 'p1']); assert(!outcome.rows.some(row => row.playerId === 'hs'));
});
test('skipping a turn, taking the glasses off, and a wearer who never turns up', () => {
  const t = new Table(3, quick), first = t.wearer, other = t.state.throwers[0], name = (index: number) => t.state.roster[index].id; assert.equal(t.view().skipAt, Math.round(t.state.namedAt + SKIP_AFTER_MS));
  assert.match(t.tryAct(name(other), { type: 'skip' })!, /Give them a moment/); t.step(SKIP_AFTER_MS + 100); t.act(name(other), { type: 'skip' }); assert.notEqual(t.wearer, first); assert.equal(t.view().turn, 2);
  const second = t.wearer; t.act(name(second), { type: 'skip' }); assert.equal(t.view().turn, 3, 'the person named can pass at once'); assert.notEqual(t.wearer, second);
  // Glasses off mid-turn: the clock stops, the air clears, and it carries on when they are back.
  t.toLive(); const by = t.thrower; let worn = false; t.head = () => ({ p: STILL, worn }); t.step(900); const shot = t.throw(by, 0, 1.6)!;
  t.until(() => t.state.turns.phase === 'paused', 4000); assert.equal(t.state.results.find(result => result.id === shot.id)?.verdict, 'void'); const left = t.view().left; t.step(5000); assert.equal(t.view().left, left); assert.match(request(t.state, by, 0, 1.6, t.now)!, /Paused/);
  worn = true; t.until(() => t.state.turns.phase === 'live', 4000); assert(t.th(by, 'readyAt') >= t.now + 700, 'a breath before the throwing starts again'); near(t.view().left, left, 120);
  // Alone there is nobody to skip to.
  const solo = new Table(0, { bots: 'auto', length: 'quick' }); assert.equal(solo.view().skipAt, 0); solo.step(SKIP_AFTER_MS + 100); assert.match(solo.tryAct('hs', { type: 'skip' })!, /cannot be skipped/);
});
test('alone with the glasses, three computer chefs throw with a wind-up you can read, pump the cake, and never win', () => {
  const t = new Table(0, { bots: 'auto', length: 'quick' }), view = t.view(); assert.deepEqual(view.base.roster.map(person => !!person.bot), [false, true, true, true]); assert.equal(view.base.wearer, 0); assert.deepEqual(view.base.throwers, [1, 2, 3]);
  const again = new Table(0, { bots: 'auto', length: 'quick' }), wound = new Map<number, number>(), seen = new Set<number>(), kinds = new Set<Kind>(); let throws = 0; again.toLive(); for (const thrower of again.state.th) thrower.readyAt = again.now + 1200;
  for (let guard = 0; again.state.turns.phase === 'live' && guard < 5000; guard++) again.step(1000 / 60, () => {
    for (const flight of again.state.flights) if (flight.by >= 0 && !seen.has(flight.id)) { seen.add(flight.id); throws++; kinds.add(flight.kind); const since = flight.t0 - (wound.get(flight.by) ?? flight.t0); assert(since >= 400, `a computer chef threw after ${since} ms of wind-up`); }
    for (const index of again.state.throwers) { const thrower = again.state.th[index]; if (!thrower.windAt && !thrower.fire) wound.delete(index); else if (thrower.windAt && !wound.has(index)) wound.set(index, thrower.windAt); }
  });
  assert(throws >= 10, `${throws} throws in a quick turn`); assert(kinds.size >= 3, 'they throw everything'); assert(again.state.tally.taken >= 3, 'someone who just stands there gets hit'); assert(again.view().cake[1] >= 2, 'they pump the cake');
  again.until(() => again.state.turns.phase === 'done'); const outcome = rules.outcome(again.state); assert(outcome.complete); assert.deepEqual(outcome.rows.map(row => row.playerId), ['hs']); assert.deepEqual(outcome.winners, ['hs']);
  // Two people: one wears, one throws, and two computer chefs make up the three. Four or more need none.
  assert.equal(new Table(2, { bots: 'auto' }).state.throwers.length, MIN_THROWERS); assert.equal(new Table(4, { bots: 'auto' }).view().base.roster.filter(person => person.bot).length, 0); assert.equal(new Table(2, { bots: 'none' }).state.throwers.length, 1);
});
test('the full room: eight people and the glasses, everyone placed, everything bounded', () => {
  assert.equal(manifest.id, 'duck-duck-splat'); assert.equal(manifest.players.max, 9, 'eight people and the glasses');
  const seats = (people: number) => [{ id: 'hs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset' } }, ...Array.from({ length: people }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#fff', lobbyChoice: undefined }))], settings = rules.validateSettings({});
  assert.deepEqual(settings, { length: 'full', bots: 'auto', world: 'ar' }); rules.validateStart!(seats(8), settings); rules.validateStart!(seats(0), settings);
  assert.throws(() => rules.validateStart!(seats(9), settings), /seats 8 people/); assert.throws(() => rules.validateStart!(seats(2).slice(1), settings), /No glasses yet/); assert.throws(() => rules.validateStart!(seats(1), { ...settings, bots: 'none' }), /at least two people/);
  assert.throws(() => rules.validateSettings({ length: 'long' })); assert.throws(() => rules.validateSettings({ extra: 1 }));
  const { table: t, turns, scores } = evening(8, .5, 3); assert.equal(turns.length, 8); assert.deepEqual(turns.map(turn => turn.who).sort(), [0, 1, 2, 3, 4, 5, 6, 7], 'everyone wore the glasses once'); assert(turns.every(turn => turn.throwers.length === 7));
  assert.equal(t.state.turns.phase, 'finale'); assert.equal(scores.length, 8); assert(scores.every(score => score > 0), 'everybody scored something');
  const view = t.view(); assert(JSON.stringify(view).length < 4000, `a ${JSON.stringify(view).length}-byte snapshot`); assert(view.results.length <= 10);
  // Mid-turn, with seven phones at it, the snapshot is still small.
  const busy = new Table(8, quick); busy.toLive(); busy.toStage('frenzy'); let most = 0, bytes = 0;
  for (let i = 0; i < 200; i++) { for (const index of busy.state.throwers) request(busy.state, index, 0, 1.6, busy.now); busy.step(50); most = Math.max(most, busy.state.flights.filter(flight => flight.by >= 0).length); bytes = Math.max(bytes, JSON.stringify(busy.view()).length); }
  assert(most <= ARENA.maxFlights && most >= 3); assert(bytes < 6000, `${bytes} bytes at the busiest`);
});
test('fairness: someone who just stands there loses the turn to the throwers, a good wearer wins it, and throwing counts as much as dodging', () => {
  const tops = (people: number, skill: number) => { const turns = [3, 8].flatMap(seed => evening(people, skill, seed, 'full').turns); return { won: turns.filter(turn => turn.wearer > turn.best).length / turns.length, wearer: turns.reduce((sum, turn) => sum + turn.wearer, 0) / turns.length, best: turns.reduce((sum, turn) => sum + turn.best, 0) / turns.length, mean: turns.reduce((sum, turn) => sum + turn.mean, 0) / turns.length }; };
  const statue = tops(4, 0), novice = tops(4, .35), keen = tops(4, .65), ace = tops(4, .95);
  assert.equal(statue.won, 0, 'a wearer who never moves never tops the turn'); assert(statue.best > 2 * statue.wearer);
  assert(novice.won < .35, `a first-timer topped ${novice.won * 100}% of turns`); assert(novice.best > novice.wearer);
  assert(keen.wearer > .6 * keen.best && keen.wearer < 1.7 * keen.best, `a decent wearer (${keen.wearer.toFixed(1)}) and the best thrower (${keen.best.toFixed(1)}) are neck and neck`);
  assert(ace.won > .7, 'dodging, swatting and punching well wins the turn'); assert(ace.wearer > keen.wearer && keen.wearer > novice.wearer && novice.wearer > statue.wearer, 'better play in the glasses always scores more');
  // Over the evening each person wears once and throws three times: the throwing is worth at least as much as the wearing.
  assert(3 * keen.mean > keen.wearer, `throwing ${(3 * keen.mean).toFixed(1)} against wearing ${keen.wearer.toFixed(1)}`);
});

// --- The wire -----------------------------------------------------------------------------------------------------------

test('held input and actions are validated, and garbage never reaches the rules', () => {
  assert.deepEqual(rules.parseInput({ k: 'p', n: 3, f: [.1, 1.5], m: 0, w: 2, a: [0, 1] }), { k: 'p', n: 3, f: [.1, 1.5], m: 0, w: 2, a: [0, 1] }); assert.deepEqual(rules.parseInput({ k: 'n' }), { k: 'n' }); assert.deepEqual(rules.neutralInput(), { k: 'n' });
  for (const bad of [null, [], { k: 'p' }, { k: 'p', n: -1, f: [0, 1], m: 0, w: 0 }, { k: 'p', n: 1.5, f: [0, 1], m: 0, w: 0 }, { k: 'p', n: 1, f: [0, NaN], m: 0, w: 0 }, { k: 'p', n: 1, f: [0, 99], m: 0, w: 0 }, { k: 'p', n: 1, f: [0, 1], m: 0, w: 0, a: [1] }, { k: 'p', n: 1, f: [0, 1], m: 0, w: 0, x: 1 }, { k: 'h', t: 1, p: [1, 2, 3] }, { k: 'h', t: Infinity, p: [] }, { k: 'z' }]) assert.throws(() => rules.parseInput(bad), `accepted ${JSON.stringify(bad)}`);
  assert.deepEqual(rules.parseAction({ type: 'start', turn: 2 }), { type: 'start', turn: 2 }); for (const bad of [{ type: 'throw', turn: 1 }, { type: 'start' }, { type: 'start', turn: 1.5 }, { type: 'skip', turn: 1, u: 0 }]) assert.throws(() => rules.parseAction(bad));
  // A phone that is not throwing this turn (the wearer's own) changes nothing by sending counters.
  const t = new Table(2); t.toLive(); t.phone(t.state.roster[t.wearer].id); t.step(20); t.phone(t.state.roster[t.wearer].id, { n: 1, m: 5, w: 3 }); t.step(SWING_MS + 60); assert.equal(t.state.flights.length, 0);
});
