/**
 * One turn of Tiny Town Tantrum on the server: the vehicles, the shops and the ray, and everything the giant's hands do
 * to them. The hands come from stamped poses (see DESIGN.md, "Judging the hands"); nothing here trusts a screen.
 */
import { forward, type Vec3, type XrPose } from '../../../party-xr/src/pose';
import { driveBot, newMind, type BotMind } from './bot';
import { segmentDistance, stepHand, type Gesture, type HandTrack } from './gesture';
import { BUILDING, CAR, CHUTE, D, DIZZY, DRIVE, FLAT, FLY, GRAVITY, HALF, HAND, HELD, LOTS, RAY, SHOP, SHOPS, SPAWNS, STARE, W, flattens, keepOnStreet, lotDistance, node, zapNeed, type CarWire, type EventKind, type Happening } from './model';

export type Car = {
  id: string; mind: BotMind | null;
  /** Index in the roster, for points. */
  seat: number;
  x: number; z: number; y: number; h: number; vx: number; vy: number; vz: number;
  state: number; until: number; cargo: boolean; pumping: boolean; spooked: boolean;
  presses: number; boostUntil: number; boostAt: number;
  /** Which hand holds it (0 left, 1 right), when that hand was last lost, and until when nothing may hit it again. */
  hand: number; lostAt: number; safeUntil: number;
};
export type Steer = { x: number; z: number; b: number };
export type Sim = {
  cars: Car[];
  /** Per lot, milliseconds until it pops back; per shop, milliseconds until the next battery. */
  flat: number[]; stock: number[];
  charge: number; need: number; zaps: number;
  /** Until when each hand is tickled. */
  limp: [number, number];
  hands: [HandTrack | null, HandTrack | null];
  /** Stamp of the newest pose judged. */
  stamp: number;
  /** Where the head's forward ray meets the ground, and whether the head is close enough to that spot to stare. */
  gaze: [x: number, z: number, staring: boolean] | null;
  events: Happening[]; n: number;
  /** Points won this turn by roster index, and the giant's index there. */
  gains: number[]; giant: number;
  tally: { squashed: number; swatted: number; tossed: number; flattened: number; delivered: number };
  won: 'town' | 'giant' | null;
};

export function createSim(drivers: readonly { id: string; seat: number; bot: boolean }[], giant: number, seats: number, random: () => number, seconds = 90): Sim {
  const cars = drivers.map((driver, index): Car => {
    const [x, z] = node(...SPAWNS[index % SPAWNS.length]);
    return { id: driver.id, mind: driver.bot ? newMind(random) : null, seat: driver.seat, x, z, y: 0, h: Math.atan2(x, z), vx: 0, vy: 0, vz: 0, state: DRIVE, until: 0, cargo: false, pumping: false, spooked: false, presses: -1, boostUntil: 0, boostAt: 0, hand: -1, lostAt: 0, safeUntil: 0 };
  });
  return { cars, flat: LOTS.map(() => 0), stock: SHOPS.map(() => 0), charge: 0, need: zapNeed(cars.length, seconds), zaps: 0, limp: [0, 0], hands: [null, null], stamp: 0, gaze: null, events: [], n: 0, gains: Array.from({ length: seats }, () => 0), giant, tally: { squashed: 0, swatted: 0, tossed: 0, flattened: 0, delivered: 0 }, won: null };
}

const SIDES = ['left', 'right'] as const;
const hittable = (car: Car, nowMs: number) => (car.state === DRIVE || car.state === DIZZY) && nowMs >= car.safeUntil;

/** Advance one tick of a live turn. `pose` and `stamp` are the newest stamped pose (null while the glasses are silent). */
export function stepSim(sim: Sim, pose: XrPose | null, stamp: number, steer: (id: string) => Steer | null, dt: number, nowMs: number, random: () => number) {
  const emit = (k: EventKind, x: number, z: number, a?: number, by?: string) => { sim.events.push({ n: ++sim.n, t: Math.round(nowMs), k, x: Math.round(x * 1000), z: Math.round(z * 1000), ...(a === undefined ? {} : { a }), ...(by ? { by } : {}) }); };
  const score = (seat: number, points: number) => { if (seat >= 0) sim.gains[seat] += points; };
  const held = (hand: number) => sim.cars.find(car => car.state === HELD && car.hand === hand);
  const launch = (car: Car, vel: Vec3) => { const speed = Math.hypot(...vel), scale = speed > 2.2 ? 2.2 / speed : 1; car.vx = vel[0] * scale; car.vy = vel[1] * scale; car.vz = vel[2] * scale; car.state = FLY; car.hand = -1; car.lostAt = 0; };
  const sting = (hand: number, x: number, z: number) => { sim.limp[hand] = Math.max(sim.limp[hand], nowMs + RAY.stingMs); const car = held(hand); if (car) launch(car, [0, 0, 0]); emit('sting', x, z, hand); };

  const act = (hand: number, gesture: Gesture) => {
    const limp = nowMs < sim.limp[hand];
    if (gesture.kind === 'release') { const car = held(hand); if (car) { launch(car, gesture.vel); emit('toss', car.x, car.z, sim.cars.indexOf(car), car.id); } return; }
    if (gesture.kind === 'pinch') {
      const car = held(hand), [x, y, z] = gesture.at;
      // The hand was lost for a moment and is back, still pinching.
      if (car) { car.lostAt = 0; return; }
      if (limp || y > HAND.grabHeight) return;
      if (Math.hypot(x - RAY.x, z - RAY.z) < RAY.keepOut) return sting(hand, x, z);
      const near = sim.cars.filter(item => hittable(item, nowMs) && Math.hypot(item.x - x, item.z - z) <= HAND.grab).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (!near) return;
      near.state = HELD; near.hand = hand; near.until = nowMs + HAND.holdMs; near.cargo = false; near.lostAt = 0; near.vx = near.vz = 0;
      emit('grab', near.x, near.z, sim.cars.indexOf(near), near.id); score(sim.giant, 15); sim.tally.tossed++; return;
    }
    if (limp) return;
    if (gesture.kind === 'slam') {
      const { x, z } = gesture;
      // Beside the island there is nothing to hit.
      if (Math.abs(x) > W / 2 + .08 || Math.abs(z) > D / 2 + .08) return;
      if (Math.hypot(x - RAY.x, z - RAY.z) < RAY.keepOut) return sting(hand, x, z);
      emit('slam', x, z, Math.round(Math.min(3, gesture.power) * 100));
      LOTS.forEach((lot, index) => {
        if (!flattens(lot.kind) || sim.flat[index] || Math.abs(x - lot.x) > HALF + HAND.lot || Math.abs(z - lot.z) > HALF + HAND.lot) return;
        sim.flat[index] = lot.kind === 'shop' ? SHOP.flatMs : BUILDING.flatMs; emit('flat', lot.x, lot.z, index); score(sim.giant, lot.kind === 'shop' ? 10 : 2); sim.tally.flattened++;
      });
      sim.cars.forEach((car, index) => {
        const gap = Math.hypot(car.x - x, car.z - z); if (!hittable(car, nowMs) || gap > HAND.bump) return;
        if (gap > HAND.squash) { if (car.state === DRIVE) { car.state = DIZZY; car.until = nowMs + CAR.hopMs; car.vx = car.vz = 0; emit('bump', car.x, car.z, index, car.id); } return; }
        car.state = FLAT; car.until = nowMs + CAR.flatMs; car.cargo = false; car.vx = car.vz = 0;
        emit('squash', car.x, car.z, index, car.id); score(sim.giant, 15); sim.tally.squashed++;
      });
      return;
    }
    const { ax, az, bx, bz } = gesture, speed = Math.hypot(gesture.vx, gesture.vz) || 1;
    if (segmentDistance(RAY.x, RAY.z, ax, az, bx, bz) < RAY.keepOut - .01) return sting(hand, bx, bz);
    sim.cars.forEach((car, index) => {
      if (!hittable(car, nowMs) || segmentDistance(car.x, car.z, ax, az, bx, bz) > HAND.swat) return;
      const fling = Math.max(.45, Math.min(1.2, speed * .5));
      car.cargo = false; car.y = .012; launch(car, [gesture.vx / speed * fling, .85, gesture.vz / speed * fling]);
      emit('swat', car.x, car.z, index, car.id); score(sim.giant, 15); sim.tally.swatted++;
    });
  };

  // The hands. A pose is judged once, by its own stamp; a silent or stale headset has no hands.
  const fresh = !!pose && stamp > sim.stamp;
  if (fresh) {
    sim.stamp = stamp;
    SIDES.forEach((side, hand) => {
      const palm = pose!.palms?.[side] ?? pose!.hands?.[side], tip = pose!.hands?.[side];
      if (!palm || !tip) { sim.hands[hand] = null; return; }
      const step = stepHand(sim.hands[hand], { t: stamp, palm, tip, open: pose!.open?.[side] ?? true, pinch: pose!.select && pose!.selectHand === side });
      sim.hands[hand] = step.track; for (const gesture of step.gestures) act(hand, gesture);
    });
  } else if (!pose || nowMs - sim.stamp > 400) sim.hands = [null, null];

  sim.gaze = null;
  if (pose) {
    const d = forward(pose.head.q), [x, y, z] = pose.head.p, reach = d[1] < -.05 ? -y / d[1] : 0, gx = x + d[0] * reach, gz = z + d[2] * reach;
    if (reach > 0 && Math.abs(gx) < W / 2 + .1 && Math.abs(gz) < D / 2 + .1) sim.gaze = [gx, gz, reach <= STARE.reach];
  }

  // The vehicles.
  const palms = sim.hands.map((track, hand) => track && nowMs >= sim.limp[hand] ? track.palm : null), minds = sim.cars.flatMap(car => car.mind ? [car.mind] : []);
  sim.cars.forEach((car, index) => {
    const input = car.mind ? null : steer(car.id), bot = car.mind ? driveBot(car.mind, car, { flat: sim.flat, stock: sim.stock, palms, others: minds }, nowMs, random) : null;
    const pressed = bot ? bot.boost : !!input && car.presses >= 0 && input.b !== car.presses; if (input) car.presses = input.b;
    car.pumping = false; car.spooked = car.state === DRIVE && !!sim.gaze?.[2] && nowMs >= car.safeUntil && Math.hypot(car.x - sim.gaze[0], car.z - sim.gaze[1]) <= STARE.radius;
    switch (car.state) {
      case DRIVE: {
        if (pressed && nowMs >= car.boostAt) { car.boostUntil = nowMs + CAR.boostMs; car.boostAt = nowMs + CAR.boostEveryMs; }
        const wx = bot ? bot.x : input?.x ?? 0, wz = bot ? bot.z : input?.z ?? 0, top = nowMs < car.boostUntil ? CAR.boost : CAR.speed * (car.spooked ? STARE.slow : 1) * (car.cargo ? CAR.loaded : 1), k = Math.min(1, CAR.accel * dt);
        car.vx += (wx * top - car.vx) * k; car.vz += (wz * top - car.vz) * k;
        [car.x, car.z] = keepOnStreet(car.x + car.vx * dt, car.z + car.vz * dt);
        if (Math.hypot(car.vx, car.vz) > .02) { const want = Math.atan2(-car.vx, -car.vz), turn = Math.atan2(Math.sin(want - car.h), Math.cos(want - car.h)); car.h += Math.max(-14 * dt, Math.min(14 * dt, turn)); }
        break;
      }
      case FLAT: case DIZZY: case CHUTE:
        if (car.state === CHUTE) car.y = .42 * Math.max(0, car.until - nowMs) / CAR.chuteMs;
        if (nowMs >= car.until) { if (car.state !== DIZZY) emit('back', car.x, car.z, index, car.id); car.state = DRIVE; car.y = 0; car.safeUntil = nowMs + 1100; }
        break;
      case FLY: {
        car.vy -= GRAVITY * dt; car.x += car.vx * dt; car.y += car.vy * dt; car.z += car.vz * dt; car.h += 9 * dt;
        const outside = Math.abs(car.x) > W / 2 || Math.abs(car.z) > D / 2;
        if (!outside && car.y <= 0 && car.vy < 0) { [car.x, car.z] = keepOnStreet(car.x, car.z); car.y = car.vx = car.vy = car.vz = 0; car.state = DIZZY; car.until = nowMs + CAR.dizzyMs; emit('land', car.x, car.z, index, car.id); }
        // Over the edge: it floats back down on a parachute at the nearest kerb.
        else if (outside && car.y <= -.25) { emit('over', car.x, car.z, index, car.id); [car.x, car.z] = keepOnStreet(car.x, car.z); car.vx = car.vy = car.vz = 0; car.y = .42; car.state = CHUTE; car.until = nowMs + CAR.chuteMs; }
        break;
      }
      case HELD: {
        const track = sim.hands[car.hand];
        if (pressed) car.until -= HAND.wriggleMs;
        if (track?.pinch) { car.x = track.tip[0]; car.y = Math.max(0, track.tip[1] - .02); car.z = track.tip[2]; car.lostAt = 0; }
        // A hand the cameras lost keeps its grip for a moment; one that comes back open has let go.
        else if (track) launch(car, [0, 0, 0]);
        else if (!car.lostAt) car.lostAt = nowMs;
        else if (nowMs - car.lostAt > HAND.lostMs) launch(car, [0, 0, 0]);
        if (car.state === HELD && nowMs >= car.until) { launch(car, [0, .5, 0]); emit('free', car.x, car.z, index, car.id); }
        break;
      }
    }
  });
  // Vehicles nudge each other apart rather than stack.
  for (let i = 0; i < sim.cars.length; i++) for (let j = i + 1; j < sim.cars.length; j++) {
    const a = sim.cars[i], b = sim.cars[j]; if (a.state !== DRIVE || b.state !== DRIVE) continue;
    const dx = b.x - a.x, dz = b.z - a.z, gap = Math.hypot(dx, dz), push = (CAR.radius * 1.7 - gap) / 2; if (push <= 0) continue;
    const ux = gap > 1e-6 ? dx / gap : 1, uz = gap > 1e-6 ? dz / gap : 0;
    [a.x, a.z] = keepOnStreet(a.x - ux * push, a.z - uz * push); [b.x, b.z] = keepOnStreet(b.x + ux * push, b.z + uz * push);
  }

  // Shops, batteries and the ray.
  SHOPS.forEach((lotIndex, shop) => {
    const lot = LOTS[lotIndex], beside = sim.cars.filter(car => car.state === DRIVE && lotDistance(lot, car.x, car.z) <= SHOP.pumpReach);
    if (sim.flat[lotIndex]) { for (const car of beside) car.pumping = true; return; }
    sim.stock[shop] = Math.max(0, sim.stock[shop] - dt * 1000);
    const taker = sim.stock[shop] ? undefined : beside.find(car => !car.cargo && lotDistance(lot, car.x, car.z) <= SHOP.reach);
    if (taker) { taker.cargo = true; sim.stock[shop] = SHOP.restockMs; emit('pickup', taker.x, taker.z, sim.cars.indexOf(taker), taker.id); }
  });
  LOTS.forEach((lot, index) => {
    if (!sim.flat[index]) return;
    // Every vehicle beside a flattened shop pumps it up three times faster.
    const pumps = lot.kind === 'shop' ? sim.cars.filter(car => car.pumping && lotDistance(lot, car.x, car.z) <= SHOP.pumpReach) : [];
    sim.flat[index] = Math.max(0, sim.flat[index] - dt * 1000 * (1 + pumps.length * 3));
    if (!sim.flat[index]) { emit('pop', lot.x, lot.z, index); for (const car of pumps) score(car.seat, 10); }
  });
  for (const car of sim.cars) {
    if (car.state !== DRIVE || !car.cargo || Math.hypot(car.x - RAY.x, car.z - RAY.z) > RAY.reach) continue;
    car.cargo = false; sim.charge++; sim.tally.delivered++; score(car.seat, 20); emit('deliver', car.x, car.z, sim.cars.indexOf(car), car.id);
    if (sim.charge < sim.need) continue;
    // Zap: the giant is tickled. Both hands go limp and drop what they hold.
    sim.charge = 0; sim.zaps++; sim.limp = [nowMs + RAY.tickleMs, nowMs + RAY.tickleMs]; emit('zap', RAY.x, RAY.z, sim.zaps);
    for (const other of sim.cars) { if (other.state === HELD) launch(other, [0, 0, 0]); if (!other.mind) score(other.seat, 10); }
    if (sim.zaps >= RAY.zaps) { sim.won = 'town'; for (const other of sim.cars) if (!other.mind) score(other.seat, 40); }
  }
  while (sim.events.length > 24 || sim.events.length && nowMs - sim.events[0].t > 2500) sim.events.shift();
}
/** The clock ran out with the ray short of its third zap: the tantrum wins. A giant who walked off hands the town the turn, with no bonus for anyone. */
export function endTurn(sim: Sim, abandoned = false) { if (sim.won) return; sim.won = abandoned ? 'town' : 'giant'; if (!abandoned && sim.giant >= 0) sim.gains[sim.giant] += 100 + 20 * (RAY.zaps - sim.zaps); }
export const carWire = (car: Car, nowMs: number): CarWire => [Math.round(car.x * 1000), Math.round(car.z * 1000), Math.round(car.y * 1000), ((Math.round(car.h * 180 / Math.PI) % 360) + 360) % 360, car.state, (car.cargo ? 1 : 0) | (nowMs < car.boostUntil ? 2 : 0) | (car.pumping ? 4 : 0) | (car.spooked ? 8 : 0)];
