import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { closestPass, hitRadius, shotAt, shotEnds } from '../src/flight';
import { AMMO, ARENA, KINDS, NET, POINTS, TRAY, aimOf, aimPoint, booth, boothAngles, reloadMs, type Kind, type Shot } from '../src/model';
import { manifest } from '../src/manifest';
import { rules } from '../src/server';
import { STILL, Table } from './harness';

const near = (a: number, b: number, epsilon = 1e-3) => assert(Math.abs(a - b) <= epsilon, `${a} is not within ${epsilon} of ${b}`);
const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lean = (from: number, to: number, start: number, ms: number) => (t: number) => ({ p: [from + (to - from) * Math.max(0, Math.min(1, (t - start) / ms)), 1.6, 0] as Vec3 });

test('every kind lobs through its aim point on time, stays under a ceiling, and ends past the head or on the floor', () => {
  const from = booth(16);
  for (const kind of KINDS) for (const [u, v] of [[0, 1.6], [-.7, .8], [.7, 2.1]] as const) {
    const shot: Shot = { id: 1, kind, by: 0, t0: 5000, from: kind === 'gold' ? ARENA.house : from.launch, to: aimPoint(from, u, v), wobble: 1.3 }, { flight } = AMMO[kind];
    assert(gap(shotAt(shot, 5000 + flight * 1000), shot.to) < 1e-6, `${kind} misses its aim point`);
    assert.deepEqual(shotAt(shot, 4000), shot.from, 'a flight waits in the pouch before launch');
    let top = 0; for (let t = 0; t <= flight * 1000; t += 10) top = Math.max(top, shotAt(shot, 5000 + t)[1]);
    assert(top < 2.75, `${kind} peaks at ${top.toFixed(2)} m`);
    const ends = shotEnds(shot); assert(ends <= flight + ARENA.tail + 1e-9 && ends > flight * .6); assert(shotAt(shot, 5000 + ends * 1000)[1] >= -1e-6);
  }
});
test('the chicken weaves off the straight line and straightens out before it arrives; a tomato is the fastest thing in the air', () => {
  const from = booth(0), to = aimPoint(from, 0, 1.6), chicken: Shot = { id: 1, kind: 'chicken', by: 0, t0: 0, from: from.launch, to, wobble: .4 }, pie: Shot = { ...chicken, kind: 'pie' };
  let widest = 0; for (let t = 0; t <= 1900; t += 10) widest = Math.max(widest, Math.abs(shotAt(chicken, t)[0]));
  assert(widest > .2 && widest < .35, `weave of ${widest.toFixed(2)} m`);
  for (let t = 0; t <= 1500; t += 10) near(shotAt(pie, t)[0], 0, 1e-9);
  // Arrives along the straight line: the last tenth of a second has no sideways motion to speak of.
  assert(Math.abs(shotAt(chicken, 1800)[0]) < .03); near(shotAt(chicken, 1900)[0], 0, 1e-9);
  assert.deepEqual([...KINDS].sort((a, b) => AMMO[a].flight - AMMO[b].flight)[0], 'tomato');
});
test('booths sit in front of the wearer on a narrow arc and each aim window faces its booth', () => {
  for (let count = 1; count <= 8; count++) {
    const angles = boothAngles(count); assert.equal(angles.length, count); near(angles.reduce((sum, a) => sum + a, 0), 0, 1e-9);
    assert(Math.max(...angles.map(Math.abs)) <= 42 + 1e-9);
    for (let i = 1; i < count; i++) assert(angles[i] - angles[i - 1] >= 12 - 1e-9, 'booths at least 12° apart');
    for (const angle of angles) { const b = booth(angle); near(Math.hypot(b.at[0], b.at[2]), ARENA.boothRadius); assert(b.at[2] < -2.5, 'always ahead of the wearer'); near(b.right[0] * b.at[0] + b.right[2] * b.at[2], 0, 1e-9); }
  }
  // Straight ahead, the thrower's right is the wearer's left.
  const ahead = aimPoint(booth(0), .3, 1.5); near(ahead[0], -.3); near(ahead[1], 1.5); near(ahead[2], 0);
  const b = booth(-30), [u, v] = aimOf(b, aimPoint(b, -.42, 1.2)); near(u, -.42); near(v, 1.2);
});

test('a pie at a head that stands still is a hit for the thrower', () => {
  const table = new Table(); table.toLive();
  const shot = table.throw(table.thrower, 0, 1.6), result = table.verdict(shot.id);
  assert.equal(result.verdict, 'hit'); assert.equal(result.thrower, POINTS.hit); assert.equal(result.wearer, 0);
  assert.equal(table.state.scores[table.thrower], 3); assert.equal(table.state.scores[table.wearer], 0); assert.equal(table.state.tally.hits, 1);
  // Decided as the pie reaches the face, not after it has flown through.
  assert(result.at < shot.t0 + 1500 && result.at > shot.t0 + 1350);
  // The splat is in front of the eyes: straight ahead is −Z in the head's own axes.
  assert(result.p[2] < 0 && Math.hypot(result.p[0], result.p[1]) < .25, JSON.stringify(result.p));
});
test('leaning clear is a dodge, a small lean is a close shave, and a pie that was never on target scores nobody', () => {
  const run = (to: number, u = 0) => { const table = new Table(); table.toLive(); const start = table.now; table.head = lean(0, to, start + 500, 400); const shot = table.throw(table.thrower, u, 1.6); return { table, result: table.verdict(shot.id) }; };
  const dodge = run(.55); assert.equal(dodge.result.verdict, 'dodge'); assert.equal(dodge.result.wearer, POINTS.dodge); assert.equal(dodge.table.state.scores[dodge.table.wearer], 1); assert.equal(dodge.result.thrower, 0);
  const shave = run(.3); assert.equal(shave.result.verdict, 'shave'); assert.equal(shave.result.wearer, POINTS.shave); assert.equal(shave.table.state.tally.shaves, 1);
  // Aimed 0.65 m wide of a head that never moved.
  const wide = run(0, .65); assert.equal(wide.result.verdict, 'wide'); assert.equal(wide.result.wearer + wide.result.thrower, 0);
  // A miss is only called once the pie is past the head.
  assert(dodge.result.at >= dodge.table.state.results[0].at && dodge.result.at > 1500);
});
test('ducking under a pie works, and nothing can be aimed below 0.8 m or outside the ring', () => {
  const table = new Table(); table.toLive(); const start = table.now;
  table.head = t => ({ p: [0, 1.6 - .4 * Math.max(0, Math.min(1, (t - start - 500) / 400)), 0] });
  // The pie drops behind a ducked head, so a 40 cm duck is scored a close shave or a dodge, never a hit.
  const ducked = table.verdict(table.throw(table.thrower, 0, 1.6).id); assert(ducked.verdict === 'shave' || ducked.verdict === 'dodge', ducked.verdict); assert(ducked.wearer > 0);
  table.state.hands[table.thrower].readyAt = 0;
  const low = table.throw(table.thrower, -3, .1); near(low.to[1], ARENA.aimVMin); near(Math.hypot(low.to[0], low.to[2]), ARENA.aimU);
  assert(ARENA.aimU - ARENA.ring < .2, 'the aim window barely leaves the ring');
});

test('latency policy: the verdict is the same whatever the uplink delay inside the wait window', () => {
  // The head snaps aside in the last 120 ms. The server's latest pose at arrival still shows it in the way.
  for (const [name, path, expected] of [['late dodge', (start: number) => lean(0, .5, start + 1380, 100), ['shave', 'dodge']], ['late step into the path', (start: number) => lean(.5, 0, start + 1300, 120), ['hit']]] as const) {
    const verdicts = [0, 40, 100, 140].map(lagMs => {
      const table = new Table(); table.lagMs = lagMs; table.toLive(); table.head = path(table.now);
      const shot = table.throw(table.thrower, 0, 1.6), result = table.verdict(shot.id);
      // The screens hear about it at most the wait (plus a pose period and a tick) after the instant it describes.
      assert(table.now - result.at <= Math.max(lagMs, 0) + 25 + 50 + 17, `${name}: ${table.now - result.at} ms late at ${lagMs} ms lag`);
      return { verdict: result.verdict, offset: result.at - shot.t0 };
    });
    assert(expected.includes(verdicts[0].verdict as never), `${name}: ${verdicts[0].verdict}`);
    for (const item of verdicts) { assert.equal(item.verdict, verdicts[0].verdict, `${name} changed with lag`); assert(Math.abs(item.offset - verdicts[0].offset) <= 2 * NET.stepMs + 17); }
  }
});
test('latency policy: beyond the wait the last known head stands, and a stamp cannot reach back past the trust window', () => {
  const table = new Table(); table.lagMs = 320; table.toLive(); table.head = lean(0, .5, table.now + 1380, 100);
  // 320 ms late: the dodge is not heard in time, so the head is judged where it was last heard.
  assert.equal(table.verdict(table.throw(table.thrower, 0, 1.6).id).verdict, 'hit');
  // A stamp from the distant past is pulled up to 250 ms before arrival, and one from the future down to now.
  const fake = new Table(); fake.toLive(); const before = fake.state.history.latestMs!;
  fake.inputs.set('hs', rules.parseInput({ k: 'h', t: fake.now - 5000, p: packPose({ ...restPose(), worn: true }) })); rules.tick(fake.state, fake.inputs, 1 / 60, fake.now += 17);
  assert.equal(fake.state.history.latestMs, Math.max(before, fake.now - NET.trustMs), 'old stamps are clamped or dropped, never believed');
  fake.inputs.set('hs', rules.parseInput({ k: 'h', t: fake.now + 9000, p: packPose({ ...restPose(), worn: true }) })); rules.tick(fake.state, fake.inputs, 1 / 60, fake.now += 17);
  assert.equal(fake.state.history.latestMs, fake.now, 'a stamp from the future is pulled back to now');
});
test('a head that goes silent is not fair game: flights fizzle, throws are refused, and the turn pauses with its clock held', () => {
  const table = new Table(); table.toLive();
  const shot = table.throw(table.thrower, 0, 1.6); table.step(600); table.head = () => null;
  const result = table.verdict(shot.id); assert.equal(result.verdict, 'void'); assert.equal(result.thrower + result.wearer, 0);
  table.state.hands[table.thrower].readyAt = 0; const thrower = table.state.roster[table.thrower].id;
  assert.match(table.tryAct(thrower, { type: 'throw', u: 0, v: 1.6 })!, /dropped out|Paused/);
  table.until(() => table.state.turns.phase === 'paused'); const left = table.view().left; table.step(5000);
  assert.equal(table.view().left, left, 'the clock does not run while the glasses are off'); assert.equal(table.view().pose, null);
  table.head = () => ({ p: STILL }); table.until(() => table.state.turns.phase === 'live');
  assert.match(table.tryAct(thrower, { type: 'throw', u: 0, v: 1.6 })!, /reloading/, 'a breath after resuming before anyone fires');
  table.step(900); assert.equal(table.tryAct(thrower, { type: 'throw', u: 0, v: 1.6 }), null);
});

test('a moving hand swats a pie out of the air; a still hand is not a shield', () => {
  const swing = (speed: number, kind: Kind = 'pie', back = 150) => {
    const table = new Table(); table.toLive(); table.state.hands[table.thrower].tray = [kind, 'pie'];
    const shot = table.throw(table.thrower, 0, 1.6), meet = shot.t0 + AMMO[kind].flight * 1000 - back, where = shotAt(shot, meet);
    table.head = t => ({ p: STILL, right: [where[0] + (t - meet) / 1000 * speed, where[1], where[2]] });
    return { table, result: table.verdict(shot.id), meet };
  };
  const swat = swing(4); assert.equal(swat.result.verdict, 'swat'); assert.equal(swat.result.wearer, POINTS.swat); assert.equal(swat.table.state.scores[swat.table.wearer], 3);
  assert(swat.result.at < swat.meet + 20, 'swatted before it reaches the face');
  assert.equal(swing(0).result.verdict, 'hit');
  // A balloon bursts in the hand: at arm's length that is a clean swat, in front of the face it is still a soaking.
  const soaked = swing(4, 'balloon', 80); assert.equal(soaked.result.verdict, 'splash'); assert.equal(soaked.result.thrower, POINTS.splash);
  const clean = swing(4, 'balloon', 420); assert.equal(clean.result.verdict, 'swat');
  // Without tracked hands the game is the same game: nothing is swatted and nothing breaks.
  const none = new Table(); none.toLive(); assert.equal(none.verdict(none.throw(none.thrower, 0, 1.6).id).verdict, 'hit');
});
test('a water balloon splashes what a pie would only shave, and has to be dodged by more', () => {
  const run = (kind: Kind, to: number) => { const table = new Table(); table.toLive(); table.state.hands[table.thrower].tray = [kind, 'pie']; table.head = lean(0, to, table.now + 300, 400); return table.verdict(table.throw(table.thrower, 0, 1.6).id); };
  assert.equal(run('pie', .3).verdict, 'shave');
  const splash = run('balloon', .3); assert.equal(splash.verdict, 'splash'); assert.equal(splash.thrower, POINTS.splash); assert.equal(splash.wearer, 0);
  assert.equal(run('balloon', .6).verdict, 'dodge'); assert.equal(run('balloon', 0).verdict, 'hit');
  assert.equal(run('tomato', 0).verdict, 'hit'); assert.equal(run('chicken', 0).verdict, 'hit'); assert.equal(run('chicken', .55).verdict, 'dodge');
  assert(hitRadius('tomato') < hitRadius('pie') && ARENA.splash > hitRadius('pie') + ARENA.shave);
});
test('the house lobs three golden doughnuts a turn, beside the head and inside the ring; catching one needs a lean, not a step', () => {
  const table = new Table(2, { bots: 'none', turnSeconds: 60 }); table.toLive(); const seen: Shot[] = []; let caught = 0;
  table.head = t => { const gold = table.state.flights.find(flight => flight.kind === 'gold'); return { p: gold && caught < 2 && t > gold.t0 + 800 ? [gold.to[0], gold.to[1], 0] : STILL }; };
  table.until(() => { const gold = table.state.flights.find(flight => flight.kind === 'gold'); if (gold && !seen.some(shot => shot.id === gold.id)) { seen.push(gold); assert(table.view().shots.some(shot => shot.kind === 'gold' && shot.by === -1)); } caught = table.state.tally.golds; return table.state.turns.phase !== 'live'; });
  assert.equal(seen.length, 3); assert.equal(table.state.tally.golds, 2); assert.equal(table.state.scores[table.wearer], 2 * POINTS.gold);
  assert.deepEqual(table.state.results.filter(result => result.kind === 'gold').map(result => result.verdict).slice(-1), ['lost']);
  for (const gold of seen) { const offset = Math.abs(gold.to[0]); assert(offset >= .3 && offset <= .5 && gold.to[1] >= 1.05 && gold.to[1] <= 1.85 && Math.hypot(gold.to[0], gold.to[2]) < ARENA.ring, JSON.stringify(gold.to)); assert(closestPass(gold, [0, 1.6, .07]) > ARENA.catchHead, 'a doughnut never just lands on a head that stands still'); }
});

test('throw budget: one item at a time from a dealt tray, a reload that grows with the room, five in the air at most', () => {
  assert.deepEqual([1, 2, 3, 4, 6, 8].map(reloadMs), [2000, 2000, 2700, 3600, 5000, 5000]);
  for (const throwers of [1, 3, 8]) assert(throwers / (reloadMs(throwers) / 1000) <= 1.61, 'the room never throws more than about 1.6 things a second');
  const table = new Table(3); table.toLive(); const [a, b] = table.state.throwers, view = table.view();
  assert.deepEqual(view.base.throwers, [a, b]); assert.equal(view.base.reloadMs, 2000);
  for (const index of [a, b]) assert.deepEqual([...table.state.hands[index].tray].sort(), [...TRAY].sort());
  const first = table.state.hands[a].tray[0], shot = table.throw(a, .1, 1.5); assert.equal(shot.kind, first); assert.equal(shot.by, a);
  assert.equal(table.view().hands[a][0], Math.round(table.now + 2000)); assert.equal(KINDS[table.view().hands[a][1]], table.state.hands[a].tray[0]);
  assert.match(table.tryAct(table.state.roster[a].id, { type: 'throw', u: 0, v: 1.5 })!, /reloading/);
  table.step(1900); assert.match(table.tryAct(table.state.roster[a].id, { type: 'throw', u: 0, v: 1.5 })!, /reloading/);
  table.step(150); assert.equal(table.tryAct(table.state.roster[a].id, { type: 'throw', u: 0, v: 1.5 }), null);
  // The tray never runs dry over a long turn.
  for (let i = 0; i < 20; i++) { table.state.hands[b].readyAt = 0; table.step(700); table.throw(b, .65, 2); assert(table.state.hands[b].tray.length >= 2); }
  // Cap: force the reloads open and fill the sky.
  table.step(3000); let refused = '';
  for (let i = 0; i < 8 && !refused; i++) { table.state.hands[a].readyAt = 0; refused = table.tryAct(table.state.roster[a].id, { type: 'throw', u: .6, v: 2 }) ?? ''; }
  assert.match(refused, /sky is full/); assert.equal(table.state.flights.filter(flight => flight.kind !== 'gold').length, ARENA.maxFlights);
});
test('only this turn’s throwers throw: not the wearer, not the glasses, not a stale turn, not before the start', () => {
  const table = new Table(3);
  assert.match(table.tryAct('p1', { type: 'throw', u: 0, v: 1.5 })!, /Wait for the turn/);
  table.toLive(); const wearer = table.state.roster[table.wearer].id, other = table.state.roster[table.thrower].id;
  assert.match(table.tryAct(wearer, { type: 'throw', u: 0, v: 1.5 })!, /wearing the glasses/);
  assert.match(table.tryAct('hs', { type: 'throw', u: 0, v: 1.5 })!, /not throwing/);
  assert.match(table.tryAct(other, { type: 'throw', turn: table.state.turns.turn - 1, u: 0, v: 1.5 })!, /turn is over/);
  assert.equal(table.tryAct(other, { type: 'throw', u: 0, v: 1.5 }), null);
});

test('an evening: everyone wears the glasses once, scores add up across turns, the finale can go again, results list people only', () => {
  const table = new Table(3, { bots: 'none', turnSeconds: 30 }), wore: string[] = [], view = table.view();
  assert.equal(view.phase, 'handoff'); assert.equal(view.base.roster.length, 3); assert.equal(view.base.headset, 'hs'); assert.deepEqual([...view.base.order].sort(), [0, 1, 2]);
  for (let turn = 1; turn <= 3; turn++) {
    assert.equal(table.state.turns.turn, turn); table.toLive(); const wearer = table.wearer; wore.push(table.state.roster[wearer].id);
    assert.equal(table.view().base.wearer, wearer); assert(!table.state.throwers.includes(wearer)); assert.equal(table.state.throwers.length, 2);
    near(table.view().left, 30000, 60);
    // One hit by the first thrower, then the wearer dodges one.
    assert.equal(table.verdict(table.throw(table.state.throwers[0], 0, 1.6).id).verdict, 'hit');
    table.state.hands[table.state.throwers[1]].readyAt = 0; table.head = lean(0, .55, table.now + 300, 300);
    assert.equal(table.verdict(table.throw(table.state.throwers[1], 0, 1.6).id).verdict, 'dodge'); table.head = () => ({ p: STILL });
    table.until(() => table.state.turns.phase === 'recap'); assert.equal(table.view().left, 0); assert.equal(table.state.flights.length, 0);
    assert.deepEqual(table.view().tally, { hits: 1, splashes: 0, shaves: 0, dodges: 1, swats: 0, golds: 0, taken: 1 }); assert.equal(table.view().turnScores[wearer], 1);
    assert.match(table.tryAct(table.state.roster[table.state.throwers[0]].id, { type: 'throw', u: 0, v: 1.6 })!, /Wait for the turn/);
    table.until(() => table.state.turns.phase !== 'recap');
  }
  assert.deepEqual([...wore].sort(), ['p0', 'p1', 'p2']); assert.equal(table.state.turns.phase, 'finale'); assert.equal(table.view().base.wearer, -1);
  // Each person: +1 as wearer, and +3 for each turn in which they were the first thrower.
  assert.equal(table.state.scores.reduce((sum, score) => sum + score, 0), 3 * 4); assert(!rules.outcome(table.state).complete);
  assert.match(table.tryAct('p0', { type: 'again', turn: 99 })!, /turn is over/);
  table.act('p1', { type: 'again' });
  assert.equal(table.state.turns.phase, 'handoff'); assert.equal(table.state.turns.turn, 4); assert.deepEqual(table.state.scores, [0, 0, 0]); assert.equal(table.view().results.length, 0);
  assert.match(table.tryAct('p1', { type: 'again' })!, /final scores/);
  for (let turn = 0; turn < 3; turn++) { table.toLive(); if (turn === 0) table.verdict(table.throw(table.state.throwers[0], 0, 1.6).id); table.until(() => table.state.turns.phase !== 'live'); table.until(() => table.state.turns.phase !== 'recap'); }
  table.until(() => table.state.turns.phase === 'done');
  const outcome = rules.outcome(table.state); assert(outcome.complete); assert.equal(outcome.rows.length, 3); assert(outcome.rows.every(row => /^p\d$/.test(row.playerId)));
  assert.deepEqual(outcome.rows.map(row => row.score), [3, 0, 0]); assert.deepEqual(outcome.rows.map(row => row.rank), [1, 2, 2]); assert.equal(outcome.winners.length, 1);
});
test('the wearer’s own phone can start the turn; nobody else can, and not before the glasses are on', () => {
  const table = new Table(2); table.head = () => null; table.step(2000);
  const wearer = table.state.roster[table.wearer].id, other = table.state.roster[table.thrower].id;
  assert.match(table.tryAct(wearer, { type: 'start' })!, /Put the glasses on/);
  table.head = () => ({ p: STILL }); table.until(() => table.state.turns.phase === 'ready');
  assert.match(table.tryAct(other, { type: 'start' })!, /Only the person wearing/);
  table.act(wearer, { type: 'start' }); assert.equal(table.state.turns.phase, 'live'); assert.match(table.tryAct(wearer, { type: 'start' })!, /already started/);
  // Nobody fires in the first second.
  assert.match(table.tryAct(other, { type: 'throw', u: 0, v: 1.6 })!, /reloading/);
  // Somebody who would rather not wear the glasses passes; the room can move things on after a wait; scores are untouched.
  const shy = new Table(3), named = shy.state.roster[shy.wearer].id, friend = shy.state.roster[shy.thrower].id, turn = shy.state.turns.turn;
  assert.match(shy.tryAct(friend, { type: 'skip' })!, /Give them a moment/);
  shy.act(named, { type: 'skip' }); assert.equal(shy.state.turns.phase, 'handoff'); assert.equal(shy.state.turns.turn, turn + 1); assert.notEqual(shy.state.roster[shy.wearer].id, named); assert(shy.state.throwers.includes(shy.state.roster.findIndex(person => person.id === named)));
  shy.step(12100); shy.act(shy.state.roster[shy.thrower].id, { type: 'skip' }); shy.toLive(); assert.match(shy.tryAct(friend, { type: 'skip' })!, /cannot be skipped/);
  shy.until(() => shy.state.turns.phase === 'finale'); assert.deepEqual(shy.view().base.order.length, 3);
  assert.match(new Table(1, { bots: 'auto' }).tryAct('p0', { type: 'skip' })!, /cannot be skipped/, 'a lone player has nobody to pass to');
  // Left alone in ready, a worn headset starts by itself.
  const idle = new Table(2); idle.until(() => idle.state.turns.phase === 'ready'); idle.step(30500); assert.equal(idle.state.turns.phase, 'live');
});
test('alone with the glasses: three computer throwers fill in, they hit a still head more than a moving one, and results list the solo seat', () => {
  const play = (moving: boolean) => {
    const table = new Table(0, { bots: 'auto', turnSeconds: 60 }, 11); assert.equal(table.view().base.roster.filter(person => person.bot).length, 3); assert.equal(table.state.people, 1);
    table.toLive(); const start = table.now; let most = 0, pulled = false;
    if (moving) table.head = t => ({ p: [.35 * Math.sin((t - start) / 420), 1.5 + .12 * Math.sin((t - start) / 310), 0] });
    table.until(() => { most = Math.max(most, table.state.flights.filter(flight => flight.kind !== 'gold').length); pulled ||= table.view().pulls.length > 0; return table.state.turns.phase !== 'live'; });
    return { table, most, pulled, thrown: table.state.nextId - 1 };
  };
  const still = play(false), moving = play(true);
  assert.deepEqual(still.table.state.throwers, [1, 2, 3]); assert(still.pulled, 'bots visibly wind up before they throw');
  assert(still.thrown > 40 && still.thrown < 75, `${still.thrown} throws in a minute`); assert(still.most <= ARENA.maxFlights);
  assert(still.table.state.tally.taken >= 20, `still head taken ${still.table.state.tally.taken}`);
  assert(moving.table.state.tally.taken < still.table.state.tally.taken * .7, `moving ${moving.table.state.tally.taken} vs still ${still.table.state.tally.taken}`);
  assert(moving.table.state.tally.dodges + moving.table.state.tally.shaves > 5);
  still.table.until(() => still.table.state.turns.phase === 'done');
  const outcome = rules.outcome(still.table.state); assert.deepEqual(outcome.rows.map(row => row.playerId), ['hs']); assert.deepEqual(outcome.winners, ['hs']); assert(outcome.complete);
  // One person with a phone: they wear, the computer throws, and only they are listed.
  const one = new Table(1, { bots: 'auto' }); assert.deepEqual(one.state.throwers, [1, 2, 3]); assert.deepEqual(rules.outcome(one.state).rows.map(row => row.playerId), ['p0']);
  // A full room needs no computer throwers; three people get one so that two are always throwing.
  assert.equal(new Table(8, { bots: 'auto' }).view().base.roster.length, 8); assert.equal(new Table(3, { bots: 'auto' }).view().base.roster.filter(person => person.bot).length, 1);
});
test('a full room: eight phones, seven booths a turn, every projection inside the transport contract', () => {
  const table = new Table(8); table.toLive(); const view = table.view();
  assert.equal(view.base.throwers.length, 7); assert.equal(view.base.reloadMs, 5000);
  for (const index of table.state.throwers.slice(0, 5)) table.throw(index, .2, 1.4);
  table.inputs.set('p1', rules.parseInput({ k: 'p', u: 9e-1, v: 4 })); table.step(34);
  const busy = table.view(); assert.equal(busy.shots.length, 5); assert(JSON.stringify(busy).length < 4000, `${JSON.stringify(busy).length} bytes a snapshot`);
  if (table.wearer !== 1) assert.deepEqual(busy.pulls, [1, 700, 2100], 'a pull is clamped to the aim window');
  assert.equal(rules.playerView(table.state, 'p1', { nowMs: table.now, phase: 'playing' }), null);
  // The platform's contract test creates rounds without lobby choices: the first seat then stands for the glasses.
  for (const count of [manifest.players.min, manifest.players.max]) {
    const state = rules.create({ roomId: 'r', roundId: 'r', seed: 1, nowMs: 1000, players: Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Player000000000${i}`, color: '#ff5748' })) }, rules.validateSettings({}));
    assertSerializable(rules.publicView(state, { nowMs: 1000, phase: 'playing' })); assertSerializable(rules.outcome(state)); assert.equal(state.headset, 'p0');
  }
});
test('settings, seats, held input and actions are validated', () => {
  assert.deepEqual(rules.validateSettings({}), { turnSeconds: 60, bots: 'auto' }); assert.deepEqual(rules.validateSettings({ turnSeconds: 30, bots: 'none' }), { turnSeconds: 30, bots: 'none' });
  for (const bad of [null, [], { turnSeconds: 45 }, { bots: 'lots' }, { extra: 1 }]) assert.throws(() => rules.validateSettings(bad));
  assert.deepEqual(rules.parseLobbyChoice!({ xr: 'headset', standIn: true }, true), { xr: 'headset', standIn: true }); assert.deepEqual(rules.parseLobbyChoice!(undefined, true), { xr: 'phone' }); assert.throws(() => rules.parseLobbyChoice!({ xr: 'tv' }, false));
  const seat = (id: string, glasses = false) => ({ id, name: id, color: '#fff', ...(glasses ? { lobbyChoice: { xr: 'headset', standIn: false } } : {}) });
  assert.throws(() => rules.validateStart!([seat('a'), seat('b')], rules.validateSettings({})), /No glasses yet/);
  assert.throws(() => rules.validateStart!([seat('a', true), seat('b', true)], rules.validateSettings({})), /Two devices/);
  assert.throws(() => rules.validateStart!([seat('g', true), ...Array.from({ length: 9 }, (_, i) => seat(`p${i}`))], rules.validateSettings({})), /seats 8 people/);
  assert.throws(() => rules.validateStart!([seat('g', true), seat('a')], rules.validateSettings({ bots: 'none' })), /at least two people/);
  rules.validateStart!([seat('g', true)], rules.validateSettings({})); rules.validateStart!([seat('g', true), seat('a'), seat('b')], rules.validateSettings({ bots: 'none' }));
  const pose = packPose(restPose());
  assert.deepEqual(rules.parseInput({ k: 'h', t: 5, p: pose }), { k: 'h', t: 5, p: pose }); assert.deepEqual(rules.parseInput({ k: 'p', u: .2, v: 1.5 }), { k: 'p', u: .2, v: 1.5 }); assert.deepEqual(rules.neutralInput(), { k: 'n' });
  for (const bad of [null, 'h', {}, { k: 'h', t: 5 }, { k: 'h', t: NaN, p: pose }, { k: 'h', t: 5, p: pose.slice(1) }, { k: 'p', u: 'x', v: 1 }, { k: 'p', u: 0, v: 99 }, { k: 'p', u: 0, v: 1, extra: 1 }, { k: 'z' }]) assert.throws(() => rules.parseInput(bad));
  assert.deepEqual(rules.parseAction({ type: 'throw', turn: 2, u: .1, v: 1.2 }), { type: 'throw', turn: 2, u: .1, v: 1.2 }); assert.deepEqual(rules.parseAction({ type: 'again', turn: 3 }), { type: 'again', turn: 3 });
  for (const bad of [null, {}, { type: 'throw', turn: 1 }, { type: 'throw', turn: 1.5, u: 0, v: 1 }, { type: 'throw', turn: 1, u: Infinity, v: 1 }, { type: 'start' }, { type: 'start', turn: 1, u: 0 }, { type: 'win', turn: 1 }]) assert.throws(() => rules.parseAction(bad));
  assert.deepEqual(rules.parseAction({ type: 'skip', turn: 4 }), { type: 'skip', turn: 4 });
});
