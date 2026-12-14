import assert from 'node:assert/strict';
import test from 'node:test';
import { angleBetween, forward, mixPose, packPose, quatFromYawPitch, restPose, unpackPose, yawOf, type XrPose } from '../src/pose';
import { FlinchMeter, HeadMotion, flinchScore } from '../src/flinch';
import { MAX_ROOM_PLAYERS } from '../../party-contract/src/index';
import { computerFill, computerPlayers, headsetWait, isHeadsetSeat, isStandInSeat, parseXrSeat, roundXrSeats, splitXrSeats, validateXrStart } from '../src/seats';
import { XR_TURN_DEFAULTS, createXrTurns, finishXrTurn, restartXrTurns, skipXrTurn, startXrTurn, stepXrTurns, xrNextWearer, xrRemainingMs, xrTurnOrder, xrWearer, type XrTurnEvent } from '../src/turns';
import { PoseHistory, PoseTrack } from '../src/track';

const near = (a: number, b: number, epsilon = 1e-3) => assert(Math.abs(a - b) <= epsilon, `${a} is not within ${epsilon} of ${b}`);

test('pose codec round-trips within a millimetre and a hundredth of a degree, in 17 to 29 integers', () => {
  const pose: XrPose = { worn: true, mode: 'ar', select: true, selectHand: 'right', selects: 300, head: { p: [1.2345, 1.6021, -3.4567], q: quatFromYawPitch(1.1, -.4) }, ray: { o: [1.3, 1.2, -3.3], d: [.6, -.48, -.64] }, jolt: { turn: 187.6, move: .734 }, hands: { right: [1.31, 1.18, -3.72] } };
  const wire = packPose(pose), back = unpackPose(JSON.parse(JSON.stringify(wire)));
  assert.equal(wire.length, 23); assert(wire.every(Number.isInteger)); assert(JSON.stringify(wire).length < 140);
  assert.equal(back.worn, true); assert.equal(back.selectHand, 'right'); assert.equal(back.mode, 'ar'); assert.equal(back.select, true); assert.equal(back.selects, 300 & 255);
  back.head.p.forEach((value, index) => near(value, pose.head.p[index])); assert(angleBetween(back.head.q, pose.head.q) < .02);
  back.ray.d.forEach((value, index) => near(value, pose.ray.d[index], 2e-4));
  assert.deepEqual(back.jolt, { turn: 188, move: .73 }); assert.equal(back.hands?.left, undefined); back.hands!.right!.forEach((value, index) => near(value, pose.hands!.right![index]));
  assert.deepEqual(back.palms, { right: back.hands!.right }, 'a hand sent without a palm repeats its fingertip'); assert.deepEqual(back.open, { right: false });
  const both = unpackPose(packPose({ ...pose, hands: { left: [0, 1, 2], right: [3, 4, 5] }, palms: { left: [0, 1, 2.1], right: [3, 4, 5.1] }, open: { left: true } }));
  assert.deepEqual(both.hands, { left: [0, 1, 2], right: [3, 4, 5] }); assert.deepEqual(both.palms, { left: [0, 1, 2.1], right: [3, 4, 5.1] }); assert.deepEqual(both.open, { left: true, right: false });
  assert.equal(packPose(both).length, 29);
  assert.equal(packPose(restPose()).length, 17); assert.deepEqual(unpackPose(packPose(restPose('vr'))), restPose('vr'));
});
test('pose codec rejects malformed, oversized and out-of-range held input', () => {
  const good = packPose(restPose());
  for (const bad of [null, {}, 'pose', [], good.slice(0, 16), [...good, 1], [...good, 1, 2, 3], [...good, 1, 2, 3, 4, 5, 6], good.map((n, i) => i === 0 ? n | 256 : n), good.map((n, i) => i === 3 ? 1.5 : n), good.map((n, i) => i === 2 ? 100001 : n), good.map((n, i) => i === 0 ? 256 : n), good.map((n, i) => i === 0 ? 192 : n), good.map((n, i) => i === 0 ? 12 : n), good.map((n, i) => i >= 5 && i <= 8 ? 0 : n), good.map((n, i) => i === 5 ? 10001 : n), good.map((n, i) => i === 1 ? 256 : n), good.map((n, i) => i === 15 ? -1 : n)]) assert.throws(() => unpackPose(bad), /pose|rotation|range/);
});
test('heading helpers agree with WebXR axes and the mirror blends along the shortest arc', () => {
  near(yawOf(quatFromYawPitch(.7, .3)), .7); const f = forward(quatFromYawPitch(Math.PI / 2, 0)); near(f[0], -1); near(f[2], 0);
  near(forward(quatFromYawPitch(0, .5))[1], Math.sin(.5));
  const a = { ...restPose(), head: { p: [0, 1.6, 0] as [number, number, number], q: quatFromYawPitch(3.0, 0) } }, b = { ...restPose(), selects: 9, head: { p: [2, 1.6, 0] as [number, number, number], q: quatFromYawPitch(-3.0, 0) } };
  const half = mixPose(a, b, .5); near(half.head.p[0], 1); near(Math.abs(yawOf(half.head.q)), Math.PI, 1e-6); assert.equal(half.selects, 9);
  near(Math.hypot(...mixPose(a, { ...b, ray: { o: [0, 0, 0], d: [1, 0, 0] } }, .5).ray.d), 1);
});
test('mirror interpolation presents delayed poses between snapshots and never extrapolates', () => {
  const track = new PoseTrack(100), at = (x: number): XrPose => ({ ...restPose('vr'), worn: true, head: { p: [x, 1.6, 0], q: [0, 0, 0, 1] } });
  assert.equal(track.sample(1000), null);
  track.push(1000, at(0)); track.push(1100, at(1)); track.push(1200, at(2));
  near(track.sample(1150)!.head.p[0], .5); near(track.sample(1250)!.head.p[0], 1.5, .06); near(track.sample(5000)!.head.p[0], 2);
  track.push(5100, null); assert.equal(track.sample(5200), null);
});

test('a blink through the house or return from a hidden session cuts the TV to the new pose', () => {
  const track = new PoseTrack(100);
  const old = { ...restPose('vr'), worn: true }, next = { ...old, head: { ...old.head, p: [4, 1.6, 0] as [number, number, number] } };
  track.push(1000, old); track.push(1100, next);
  near(track.sample(1150)!.head.p[0], 4);
  track.push(1200, { ...next, worn: false });
  assert.equal(track.sample(1225)?.worn, false);
  track.push(1300, { ...old, head: { ...old.head, p: [4.6, 1.6, 0] } });
  near(track.sample(1375)!.head.p[0], 4.6);
  track.push(1400, { ...old, head: { ...old.head, p: [4.8, 1.6, 0] } });
  const drift = track.sample(1450)!.head.p[0]; assert.ok(drift > 4.6 && drift < 4.8);
});

test('pose history answers where the head was, interpolated, and distrusts a wrong clock', () => {
  const history = new PoseHistory(1000, 300), at = (x: number): XrPose => ({ ...restPose('ar'), worn: true, head: { p: [x, 1.6, 0], q: [0, 0, 0, 1] } });
  assert.equal(history.at(0), null); assert.equal(history.latestMs, null);
  history.push(1000, at(0), 1040); history.push(1100, at(1), 1150); history.push(1200, at(2), 1230);
  near(history.at(1050)!.head.p[0], .5); near(history.at(1175)!.head.p[0], 1.75); near(history.at(900)!.head.p[0], 0); near(history.at(9999)!.head.p[0], 2); assert.equal(history.latestMs, 1200);
  history.push(100, at(9), 1300); assert.equal(history.latestMs, 1200, 'a stamp older than the last sample is ignored');
  history.push(999999, at(3), 1400); assert.equal(history.latestMs, 1400, 'a stamp from the future is clamped to now');
  history.push(1500, at(4), 3000); assert.equal(history.latestMs, 2700, 'a stale stamp is clamped to the trust window'); near(history.at(0)!.head.p[0], 4, 1e-9);
  history.push(3100, null, 3100); assert.equal(history.at(3100), null);
});
test('flinch: a calm head scores nothing, a jump scores high, and a head that was already whipping earns less', () => {
  const run = (before: number, after: number) => {
    const motion = new HeadMotion(), meter = new FlinchMeter(); let yaw = 0, flinch = null as ReturnType<FlinchMeter['open']> | null;
    for (let t = 0; t <= 3000; t += 11) {
      const speed = t < 1000 ? before : t < 1250 ? after : 15; yaw += speed * 11 / 1000 * Math.PI / 180;
      const jolt = motion.sample(t, [0, 1.6, 0], quatFromYawPitch(yaw, 0));
      if (t % 33 === 0) { meter.feed(t, jolt, flinch ? [flinch] : []); if (!flinch && t >= 1000) flinch = meter.open(t); }
    }
    return flinchScore(flinch!);
  };
  assert.equal(run(15, 15), 0); assert(run(15, 320) >= 75, `jump ${run(15, 320)}`); assert(run(15, 90) > 15 && run(15, 90) < 50, `twitch ${run(15, 90)}`);
  assert(run(250, 320) < run(15, 320) - 30, 'a busy baseline is discounted');
  assert.equal(flinchScore({ base: { turn: 10, move: .02 }, peak: { turn: 20, move: .6 } }) > 30, true, 'recoil alone counts');
});
test('head motion holds a peak for a quarter second, ignores tracking gaps and resets after a teleport', () => {
  const motion = new HeadMotion(); let t = 0;
  for (; t < 200; t += 10) motion.sample(t, [0, 1.6, 0], quatFromYawPitch(t / 1000 * 4, 0));
  const peak = motion.jolt.turn; assert(peak > 180 && peak < 240, String(peak));
  for (; t < 400; t += 10) motion.sample(t, [0, 1.6, 0], quatFromYawPitch(.8, 0));
  assert(motion.jolt.turn > 100, 'still held'); for (; t < 800; t += 10) motion.sample(t, [0, 1.6, 0], quatFromYawPitch(.8, 0)); assert(motion.jolt.turn < 5);
  motion.sample(2000, [5, 1.6, 0], quatFromYawPitch(2, 0)); assert.equal(motion.jolt.turn < 5 && motion.jolt.move < .1, true, 'a gap is not a jolt');
  const slow = new HeadMotion(); slow.sample(0, [0, 1.6, 0], quatFromYawPitch(0, 0)); slow.sample(330, [0, 1.6, 0], quatFromYawPitch(.8, 0)); assert(slow.jolt.turn > 100, 'three frames a second still measures a turn');
  motion.sample(2010, [5.02, 1.6, 0], quatFromYawPitch(2, 0)); assert(motion.jolt.move > .3); motion.reset(); assert.deepEqual(motion.jolt, { turn: 0, move: 0 });
});

test('lobby instructions follow a reserved, missing or disconnected headset even in a full room', () => {
  const phones = Array.from({ length: MAX_ROOM_PLAYERS }, (_, i) => ({ id: String(i), name: 'Phone ' + i, connected: true, ready: true }));
  assert.match(headsetWait(phones), /joined device/);
  phones.pop();
  assert.match(headsetWait(phones), /Join on the glasses/);
  const seat = { id: 'g', name: 'Goggles', connected: false, ready: false, lobbyChoice: { xr: 'headset' } };
  const full = [...phones, seat];
  assert.match(headsetWait(full), /Reconnect Goggles/);
  seat.connected = true;
  assert.match(headsetWait(full), /Ready on Goggles/);
  seat.ready = true;
  assert.equal(headsetWait(full), '');
});

test('headset-seat rules: one device seat, people are the phones, bad choices are rejected', () => {
  assert.deepEqual(parseXrSeat(undefined), { xr: 'phone' }); assert.deepEqual(parseXrSeat({ xr: 'headset' }), { xr: 'headset', standIn: false }); assert.deepEqual(parseXrSeat({ xr: 'headset', standIn: true }), { xr: 'headset', standIn: true });
  for (const bad of ['headset', [], { xr: 'tv' }, { xr: 'phone', standIn: true }, { xr: 'headset', standIn: 1 }, { xr: 'headset', extra: 1 }]) assert.throws(() => parseXrSeat(bad));
  const players = [{ id: 'a' }, { id: 'g', lobbyChoice: { xr: 'headset', standIn: true } }, { id: 'b', lobbyChoice: { xr: 'phone' } }, { id: 'c', lobbyChoice: 'garbage' }];
  const { headset, people } = splitXrSeats(players); assert.equal(headset?.id, 'g'); assert.deepEqual(people.map(player => player.id), ['a', 'b', 'c']);
  assert.equal(isHeadsetSeat(players[1]), true); assert.equal(isStandInSeat(players[1]), true); assert.equal(isStandInSeat(players[0]), false);
  assert.throws(() => validateXrStart([{ id: 'a' }]), /No glasses yet/); assert.throws(() => validateXrStart([...players, { id: 'h', lobbyChoice: { xr: 'headset' } }]), /Two devices/);
  assert.throws(() => validateXrStart([players[1]], { minPeople: 1 }), /at least 1 person/); assert.throws(() => validateXrStart(players, { maxPeople: 2 }), /seats 2/);
  validateXrStart(players); validateXrStart([players[1]]);
  assert.equal(roundXrSeats(players).headset.id, 'g'); assert.deepEqual(roundXrSeats(players).people.map(player => player.id), ['a', 'b', 'c']);
  assert.equal(roundXrSeats([{ id: 'x' }, { id: 'y' }]).headset.id, 'x', 'bare players: the first seat is the device'); assert.deepEqual(roundXrSeats([{ id: 'x' }, { id: 'y' }]).people, [{ id: 'y' }]); assert.throws(() => roundXrSeats([]));
  assert.equal(computerFill(0, 2), 2); assert.equal(computerFill(3, 2), 0); assert.deepEqual(computerPlayers(2).map(bot => bot.id), ['bot-1', 'bot-2']); assert(computerPlayers(9).length <= 6);
});

test('turn rotation: everyone wears once in a seeded order, laps repeat it, solo is one wearer', () => {
  const people = ['ann', 'bo', 'cy', 'di'], order = xrTurnOrder(people, 7);
  assert.deepEqual([...order].sort(), people); assert.deepEqual(xrTurnOrder(people, 7), order); assert.notDeepEqual(xrTurnOrder(people, 8), order);
  assert.deepEqual(xrTurnOrder(people, 7, 2), [...order, ...order]); assert.deepEqual(xrTurnOrder(['glasses'], 1), ['glasses']); assert.throws(() => createXrTurns([], 0));
});
test('turn director: waits for a worn headset, starts on select, pauses on a drop, recaps, rotates and finishes', () => {
  const config = { ...XR_TURN_DEFAULTS, turnMs: 60000, recapMs: 5000, finaleMs: 8000, readyMs: 0 }, turns = createXrTurns(['ann', 'bo'], 0);
  let now = 0, selects = 0; const log: XrTurnEvent[] = [];
  const run = (ms: number, worn: boolean | null) => { for (const end = now + ms; now < end; now += 100) log.push(...stepXrTurns(turns, now, worn === null ? null : { worn, selects }, config)); };
  run(3000, null); assert.equal(turns.phase, 'handoff'); assert.equal(xrWearer(turns), 'ann'); assert.equal(xrRemainingMs(turns, now, config), 60000);
  run(500, true); assert.equal(turns.phase, 'handoff', 'not settled yet'); run(500, true); assert.equal(turns.phase, 'ready');
  run(40000, true); assert.equal(turns.phase, 'ready', 'readyMs 0 waits for the wearer');
  selects = 1; run(100, true); assert.equal(turns.phase, 'live'); assert.deepEqual(log, ['ready', 'start']);
  run(10000, true); const before = xrRemainingMs(turns, now, config); assert(before <= 50000 && before > 49000);
  run(1500, false); assert.equal(turns.phase, 'live', 'a short blip is tolerated'); run(1000, true); run(3000, null); assert.equal(turns.phase, 'paused');
  const frozen = turns.remainingMs; run(20000, false); assert.equal(xrRemainingMs(turns, now, config), frozen); assert(frozen > 44000, 'the clock is credited back to the drop');
  run(1000, true); assert.equal(turns.phase, 'live'); near(xrRemainingMs(turns, now, config), frozen, 250);
  assert.equal(finishXrTurn(turns, now), true); assert.equal(turns.phase, 'recap'); assert.equal(finishXrTurn(turns, now), false);
  run(5100, true); assert.equal(turns.phase, 'handoff'); assert.equal(xrWearer(turns), 'bo'); assert.equal(turns.turn, 2);
  run(1000, true); assert.equal(turns.phase, 'ready'); run(2100, null); assert.equal(turns.phase, 'handoff', 'a headset that leaves before the start returns to handoff');
  run(1000, true); assert.equal(startXrTurn(turns, now, config), true, 'the wearer’s phone can start the turn'); assert.equal(startXrTurn(turns, now, config), false);
  run(60100, true); assert.equal(turns.phase, 'recap'); run(5100, true); assert.equal(turns.phase, 'finale'); assert.equal(xrWearer(turns), null);
  run(8100, true); assert.equal(turns.phase, 'done'); assert.deepEqual(log, ['ready', 'start', 'pause', 'resume', 'next', 'ready', 'ready', 'timeout', 'finale', 'done']);
  restartXrTurns(turns, ['bo', 'ann'], now); assert.equal(turns.phase, 'handoff'); assert.equal(turns.turn, 3); assert.equal(xrWearer(turns), 'bo');
});
test('turn director: a person who passes is skipped from handoff or ready, without a recap', () => {
  const turns = createXrTurns(['ann', 'bo'], 0); let now = 0;
  assert.equal(skipXrTurn(turns, now), 'next'); assert.equal(xrWearer(turns), 'bo'); assert.equal(turns.turn, 2); assert.equal(turns.phase, 'handoff');
  for (; now < 1000; now += 100) stepXrTurns(turns, now, { worn: true, selects: 0 }); assert.equal(turns.phase, 'ready');
  stepXrTurns(turns, now, { worn: true, selects: 1 }); assert.equal(turns.phase, 'live'); assert.equal(skipXrTurn(turns, now), null, 'a running turn is finished, not skipped');
  const last = createXrTurns(['ann'], 0); assert.equal(skipXrTurn(last, 0), 'finale'); assert.equal(last.phase, 'finale');
});
test('a pass goes to the next connected wearer in one step and leaves room to reconnect', () => {
  const turns = createXrTurns(['ann', 'bo', 'cy', 'dee', 'elle', 'fred'], 100);
  assert.equal(xrNextWearer(turns, id => id === 'dee'), 'dee');
  assert.equal(xrWearer(turns), 'ann');
  assert.equal(skipXrTurn(turns, 300, id => id === 'dee'), 'next');
  assert.equal(xrWearer(turns), 'dee'); assert.equal(turns.turn, 2);
  assert.equal(xrNextWearer(turns, () => false), 'elle');
  assert.equal(skipXrTurn(turns, 400, () => false), 'next');
  assert.equal(xrWearer(turns), 'elle'); assert.equal(turns.turn, 3);
  assert.equal(skipXrTurn(turns, 500, () => true), 'next');
  assert.equal(xrWearer(turns), 'fred');
  assert.equal(xrNextWearer(turns), null);
  assert.equal(skipXrTurn(turns, 600, () => false), 'finale');
});
test('turn director: auto-starts after readyMs, forfeits an abandoned turn and skips people whose phones are gone', () => {
  const config = { ...XR_TURN_DEFAULTS, turnMs: 30000, recapMs: 1000, readyMs: 5000, abandonMs: 10000 }, turns = createXrTurns(['ann', 'bo', 'cy'], 0), log: XrTurnEvent[] = [];
  let now = 0; const run = (ms: number, worn: boolean) => { for (const end = now + ms; now < end; now += 100) log.push(...stepXrTurns(turns, now, { worn, selects: 0 }, config, id => id !== 'bo')); };
  run(900, true); run(5000, true); assert.equal(turns.phase, 'live'); run(3000, false); assert.equal(turns.phase, 'paused'); run(9100, false); assert.equal(turns.phase, 'recap');
  run(1100, false); assert.equal(xrWearer(turns), 'cy', 'bo is away and is skipped'); assert.deepEqual(log, ['ready', 'start', 'pause', 'abandon', 'next']);
});
