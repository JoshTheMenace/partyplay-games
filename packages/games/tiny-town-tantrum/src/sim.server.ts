/**
 * One turn of Tiny Town Tantrum on the server: the vehicles, the shops and the ray, and everything the giant's hands do
 * to them. The hands come from stamped poses (see DESIGN.md, "Judging the hands"); nothing here trusts a screen.
 */
import { forward, type Vec3, type XrPose } from '../../../party-xr/src/pose';
import { driveBot, newMind, type BotMind } from './bot';
import { segmentDistance, stepHand, type Gesture, type HandTrack } from './gesture';
import { BUILDING, CAR, CHAIN, CHAIN_MS, CHUTE, D, DISTRICTS, DIZZY, DRIVE, FLAT, FLY, GRAVITY, HALF, HAND, HELD, LOTS, MEGA, PAT_POINTS, PINCH_DELAY, PINCH_RESET, PLANS, RAY, SHOP, SHOPS, SPAWNS, STARE, STAR_MS, W, aimSpot, flattens, keepOnStreet, lotDistance, node, shopDelay, zapNeed, type CarWire, type District, type EventKind, type Happening, type View } from './model';

export type Car = {
  id: string; mind: BotMind | null; guide: BotMind | null; away: boolean;
  /** Index in the roster, for points. */
  seat: number;
  x: number; z: number; y: number; h: number; vx: number; vy: number; vz: number;
  state: number; until: number; cargo: boolean; pumping: boolean; spooked: boolean;
  presses: number; boostUntil: number; boostAt: number;
  star: boolean; shieldUntil: number; shieldAt: number; padAt: number;
  /** Which hand holds it (0 left, 1 right), when that hand was last lost, and until when nothing may hit it again. */
  hand: number; lostAt: number; safeUntil: number;
};
export type Steer = { x: number; z: number; b: number; route?: boolean };
export type Sim = {
  cars: Car[];
  /** Per lot, milliseconds until it pops back; per shop, milliseconds until the next battery. */
  flat: number[]; stock: number[]; nextBuyer: number[];
  charge: number; need: number; zaps: number;
  district: District; star: number; starAt: number;
  selects: number; pinchAt: number; mark: { x: number; z: number; hand: number; at: number } | null;
  chain: number; chainUntil: number;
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
  tally: View['tally'];
  won: 'town' | 'giant' | null;
};

export function createSim(drivers: readonly { id: string; seat: number; bot: boolean; away?: boolean }[], giant: number, seats: number, random: () => number, seconds = 60, district: District = 0, extraCharge = false): Sim {
  const cars = drivers.map((driver, index): Car => {
    const [i, j] = SPAWNS[index], [x, z] = node(i, j);
    // Face along an open street. The extra curb spawns are between crossings.
    const h = !Number.isInteger(i) || Math.abs(x) > Math.abs(z) ? Math.sign(x) * Math.PI / 2 : z > 0 ? 0 : Math.PI;
    return { id: driver.id, mind: driver.bot ? newMind(random) : null, guide: null, away: !!driver.away, seat: driver.seat, x, z, y: 0, h, vx: 0, vy: 0, vz: 0,
      state: DRIVE, until: 0, cargo: false, star: false, pumping: false, spooked: false, presses: 0, boostUntil: 0, boostAt: 0, shieldUntil: 0, shieldAt: 0, padAt: 0, hand: -1, lostAt: 0, safeUntil: 0 };
  });
  return { cars, district, star: Math.floor(random() * SHOPS.length), starAt: 0, chain: 0, chainUntil: 0, mark: null, selects: 0, pinchAt: 0,
    flat: LOTS.map(() => 0), stock: SHOPS.map(() => 0), nextBuyer: SHOPS.map(() => 0), charge: 0, need: zapNeed(cars.length, seconds, extraCharge), zaps: 0, limp: [0, 0], hands: [null, null], stamp: 0, gaze: null,
    events: [], n: 0, gains: Array.from({ length: seats }, () => 0), giant, tally: { squashed: 0, swatted: 0, tossed: 0, flattened: 0, delivered: 0, blocked: 0, stars: 0 }, won: null };
}

const SIDES = ['left', 'right'] as const;
const hittable = (car: Car, nowMs: number) => !car.away && (car.state === DRIVE || car.state === DIZZY) && nowMs >= car.safeUntil;
export function shield(sim: Sim, id: string, now: number) {
  const car = sim.cars.find(item => item.id === id);
  if (!car || car.away || car.mind || car.state !== DRIVE) throw new Error('You can shield when you’re back on the road.');
  if (now < car.shieldAt || now < car.shieldUntil) throw new Error('Your bubble is still recharging.');
  if (now < car.safeUntil) throw new Error('You’re still safe.');
  car.shieldUntil = now + CAR.shieldMs; car.shieldAt = now + CAR.shieldEveryMs;
  sim.events.push({ n: ++sim.n, t: Math.round(now), k: 'shield', a: sim.cars.indexOf(car), x: Math.round(car.x * 1000), z: Math.round(car.z * 1000), by: car.id });
}

/** Advance one tick of a live turn. `pose` and `stamp` are the newest stamped pose (null while the glasses are silent). */
export function stepSim(sim: Sim, pose: XrPose | null, stamp: number, steer: (id: string, seat: number) => Steer | null, dt: number, nowMs: number, random: () => number) {
  const emit = (k: EventKind, x: number, z: number, a?: number, by?: string) => { sim.events.push({ n: ++sim.n, t: Math.round(nowMs), k, x: Math.round(x * 1000), z: Math.round(z * 1000), ...(a === undefined ? {} : { a }), ...(by ? { by } : {}) }); };
  const score = (seat: number, points: number) => { if (seat >= 0) sim.gains[seat] += points; };
  const lots = PLANS[sim.district];
  if (!sim.starAt) sim.starAt = nowMs + STAR_MS;
  if (nowMs >= sim.starAt) { sim.star = (sim.star + 1 + Math.floor(random() * 3)) % SHOPS.length; sim.starAt = nowMs + STAR_MS; }
  if (sim.chain < CHAIN && nowMs > sim.chainUntil) sim.chain = 0;
  const chargePat = () => { sim.chain = Math.min(CHAIN, sim.chain + 1); sim.chainUntil = nowMs + CHAIN_MS; };
  const block = (car: Car) => {
    if (nowMs >= car.shieldUntil) return false;
    car.shieldUntil = 0; car.safeUntil = nowMs + 800; sim.tally.blocked++; score(car.seat, 8);
    // Popping a bubble saves the cargo, but still charges the giant's next big pat.
    chargePat(); score(sim.giant, 1);
    emit('block', car.x, car.z, sim.cars.indexOf(car), car.id); return true;
  };
  const hit = (car: Car) => {
    // At rush hour one pat can flatten half the fleet. Let a precision grab in a quiet town still compete.
    const hits = sim.tally.squashed + sim.tally.swatted + sim.tally.tossed;
    const scale = hits < 6 ? 1 : Math.min(1, Math.sqrt(4 / sim.cars.length));
    const points = Math.round((car.cargo ? 6 : 3) * scale);
    score(sim.giant, Math.max(1, points) + (car.star ? 2 : 0));
    car.cargo = car.star = false;
    chargePat();
  };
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
      if (!near || block(near)) return;
      hit(near); near.state = HELD; near.hand = hand; near.until = nowMs + HAND.holdMs; near.lostAt = 0; near.vx = near.vz = 0;
      emit('grab', near.x, near.z, sim.cars.indexOf(near), near.id); sim.tally.tossed++; return;
    }
    if (limp) return;
    if (gesture.kind === 'slam') {
      const { x, z } = gesture;
      // Beside the island there is nothing to hit.
      if (Math.abs(x) > W / 2 + .08 || Math.abs(z) > D / 2 + .08) return;
      if (Math.hypot(x - RAY.x, z - RAY.z) < RAY.keepOut) return sting(hand, x, z);
      const mega = sim.chain === CHAIN, range = mega ? MEGA : 1;
      const ceiling = sim.gains[sim.giant] + PAT_POINTS;
      emit(mega ? 'mega' : 'slam', x, z, Math.round(Math.min(3, gesture.power) * 100));
      lots.forEach((lot, index) => {
        if (!flattens(lot.kind) || sim.flat[index] || Math.abs(x - lot.x) > (HALF + HAND.lot) * range || Math.abs(z - lot.z) > (HALF + HAND.lot) * range) return;
        sim.flat[index] = lot.kind === 'shop' ? SHOP.flatMs : BUILDING.flatMs; emit('flat', lot.x, lot.z, index); score(sim.giant, lot.kind === 'shop' ? 3 : 1); sim.tally.flattened++;
      });
      sim.cars.forEach((car, index) => {
        const gap = Math.hypot(car.x - x, car.z - z) / range; if (!hittable(car, nowMs) || gap > HAND.bump || block(car)) return;
        if (gap > HAND.squash) { if (car.state === DRIVE) { car.state = DIZZY; car.until = nowMs + CAR.hopMs; car.vx = car.vz = 0; emit('bump', car.x, car.z, index, car.id); } return; }
        hit(car); car.state = FLAT; car.until = nowMs + CAR.flatMs; car.vx = car.vz = 0;
        emit('squash', car.x, car.z, index, car.id); sim.tally.squashed++;
      });
      // Resolve the whole splash before spending the chain. Crowded shop queues cannot recharge the same mega pat.
      if (mega) sim.chain = 0;
      if (sim.giant >= 0) sim.gains[sim.giant] = Math.min(ceiling, sim.gains[sim.giant]);
      return;
    }
    const { ax, az, bx, bz } = gesture, speed = Math.hypot(gesture.vx, gesture.vz) || 1;
    if (segmentDistance(RAY.x, RAY.z, ax, az, bx, bz) < RAY.keepOut - .01) return sting(hand, bx, bz);
    sim.cars.forEach((car, index) => {
      if (!hittable(car, nowMs) || segmentDistance(car.x, car.z, ax, az, bx, bz) > HAND.swat || block(car)) return;
      const fling = Math.max(.45, Math.min(1.2, speed * .5));
      hit(car); car.y = .012; launch(car, [gesture.vx / speed * fling, .85, gesture.vz / speed * fling]);
      emit('swat', car.x, car.z, index, car.id); sim.tally.swatted++;
    });
  };

  // The hands. A pose is judged once, by its own stamp; a silent or stale headset has no hands.
  const fresh = !!pose && stamp > sim.stamp;
  if (fresh) {
    sim.stamp = stamp;
    // At fingertip height the pinch is a grab. Higher up or with no joints, it marks a delayed pat.
    if (pose.selects !== sim.selects && nowMs >= sim.pinchAt) {
      const side = pose.selectHand ?? 'right', hand = side === 'left' ? 0 : 1, tip = pose.hands?.[side], aim = aimSpot(pose.ray);
      if ((!tip || tip[1] > HAND.grabHeight) && !held(hand) && nowMs >= sim.limp[hand] && aim) {
        sim.mark = { ...aim, at: nowMs + PINCH_DELAY, hand }; sim.pinchAt = nowMs + PINCH_RESET; emit('warning', aim.x, aim.z);
      }
    }
    sim.selects = pose.selects;
    SIDES.forEach((side, hand) => {
      const palm = pose!.palms?.[side] ?? pose!.hands?.[side], tip = pose!.hands?.[side];
      if (!palm || !tip) { sim.hands[hand] = null; return; }
      const step = stepHand(sim.hands[hand], { t: stamp, palm, tip, open: pose!.open?.[side] ?? true, pinch: pose!.select && pose!.selectHand === side });
      sim.hands[hand] = step.track; for (const gesture of step.gestures) act(hand, gesture);
    });
  } else if (!pose || nowMs - sim.stamp > 400) sim.hands = [null, null];
  if (sim.mark && nowMs >= sim.mark.at) {
    const { hand, x, z } = sim.mark; sim.mark = null;
    if (pose) act(hand, { kind: 'slam', x, z, power: 1.5 });
  }

  sim.gaze = null;
  if (pose) {
    const d = forward(pose.head.q), [x, y, z] = pose.head.p, reach = d[1] < -.05 ? -y / d[1] : 0, gx = x + d[0] * reach, gz = z + d[2] * reach;
    if (reach > 0 && Math.abs(gx) < W / 2 + .1 && Math.abs(gz) < D / 2 + .1) sim.gaze = [gx, gz, reach <= STARE.reach];
  }

  // The vehicles.
  const palms = sim.hands.map((track, hand) => track && nowMs >= sim.limp[hand] ? track.palm : null), minds = sim.cars.flatMap(car => car.mind ?? car.guide ?? []);
  sim.cars.forEach((car, index) => {
    const input = car.mind ? null : steer(car.id, car.seat);
    // Holding Route follows ordinary streets. Shortcuts, boosts and shields stay with the driver.
    if (input?.route && !input.x && !input.z) car.guide ??= newMind(random); else car.guide = null;
    const mind = car.mind ?? car.guide;
    const bot = mind ? driveBot(mind, car, { flat: sim.flat, stock: sim.stock, palms: car.mind ? palms : [], others: minds }, nowMs, random) : null;
    const pressed = car.mind ? bot?.boost : !!input && input.b !== car.presses; if (input) car.presses = input.b;
    car.pumping = false; car.spooked = car.state === DRIVE && !!sim.gaze?.[2] && nowMs >= Math.max(car.safeUntil, car.shieldUntil) && Math.hypot(car.x - sim.gaze[0], car.z - sim.gaze[1]) <= STARE.radius;
    switch (car.state) {
      case DRIVE: {
        if (pressed && nowMs >= car.boostAt) { car.boostUntil = nowMs + CAR.boostMs; car.boostAt = nowMs + CAR.boostEveryMs; emit('boost', car.x, car.z, index, car.id); }
        const wx = bot ? bot.x : input?.x ?? 0, wz = bot ? bot.z : input?.z ?? 0;
        const guided = car.guide ? Math.max(.8, 1 - sim.cars.length * .02) : 1;
        const top = nowMs < car.boostUntil ? CAR.boost : CAR.speed * guided * (car.spooked ? STARE.slow : 1) * (car.cargo ? CAR.loaded : 1), k = Math.min(1, CAR.accel * dt);
        car.vx += (wx * top - car.vx) * k; car.vz += (wz * top - car.vz) * k;
        [car.x, car.z] = keepOnStreet(car.x + car.vx * dt, car.z + car.vz * dt, sim.district);
        if (!car.away && nowMs >= car.padAt && DISTRICTS[sim.district].pads.some(address => Math.hypot(car.x - lots[address].x, car.z - lots[address].z) <= .052)) {
          if (sim.district === 0) { car.padAt = nowMs + CAR.padEveryMs; car.boostUntil = nowMs + 950; emit('boost', car.x, car.z, index, car.id); }
          else if (sim.district === 1) { car.padAt = nowMs + CAR.padEveryMs; car.shieldUntil = nowMs + 2000; emit('shield', car.x, car.z, index, car.id); }
          else if (car.cargo) {
            car.padAt = nowMs + CAR.padEveryMs; car.guide = null; emit('warp', car.x, car.z, index, car.id);
            car.x = Math.sign(car.x) * .046; car.z = Math.sign(car.z) * .046;
          }
        }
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
        if (!outside && car.y <= 0 && car.vy < 0) { [car.x, car.z] = keepOnStreet(car.x, car.z, sim.district); car.y = car.vx = car.vy = car.vz = 0; car.state = DIZZY; car.until = nowMs + CAR.dizzyMs; emit('land', car.x, car.z, index, car.id); }
        // Over the edge: it floats back down on a parachute at the nearest kerb.
        else if (outside && car.y <= -.25) { emit('over', car.x, car.z, index, car.id); [car.x, car.z] = keepOnStreet(car.x, car.z, sim.district); car.vx = car.vy = car.vz = 0; car.y = .42; car.state = CHUTE; car.until = nowMs + CAR.chuteMs; }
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
    const a = sim.cars[i], b = sim.cars[j]; if (a.state !== DRIVE || b.state !== DRIVE || a.away || b.away) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    if (Math.abs(dx) > .028 || Math.abs(dz) > .028) continue;
    const gap = Math.hypot(dx, dz), push = (CAR.radius * 1.7 - gap) * (sim.cars.length > 8 ? .12 : .5); if (push <= 0) continue;
    const ux = gap > 1e-6 ? dx / gap : 1, uz = gap > 1e-6 ? dz / gap : 0;
    [a.x, a.z] = keepOnStreet(a.x - ux * push, a.z - uz * push, sim.district); [b.x, b.z] = keepOnStreet(b.x + ux * push, b.z + uz * push, sim.district);
  }

  // Shops, batteries and the ray.
  SHOPS.forEach((lotIndex, shop) => {
    const lot = LOTS[lotIndex];
    if (sim.flat[lotIndex]) {
      for (const car of sim.cars) if (!car.away && car.state === DRIVE && lotDistance(lot, car.x, car.z) <= SHOP.pumpReach) car.pumping = true;
      return;
    }
    sim.stock[shop] = Math.max(0, sim.stock[shop] - dt * 1000);
    // Rotate first dibs independently at each counter. A queue of drivers should not favour low seat numbers.
    if (!sim.stock[shop]) for (let i = 0; i < sim.cars.length; i++) {
      const index = (sim.nextBuyer[shop] + i) % sim.cars.length, taker = sim.cars[index];
      if (taker.cargo || taker.away || taker.state !== DRIVE || lotDistance(lot, taker.x, taker.z) > SHOP.reach) continue;
      taker.cargo = true; taker.star = shop === sim.star; sim.stock[shop] = shopDelay(sim.cars.length);
      sim.nextBuyer[shop] = (index + 1) % sim.cars.length;
      emit(taker.star ? 'star' : 'pickup', taker.x, taker.z, index, taker.id); break;
    }
  });
  lots.forEach((lot, index) => {
    if (!sim.flat[index]) return;
    // Every vehicle beside a flattened shop pumps it up three times faster.
    const pumps = lot.kind === 'shop' ? sim.cars.filter(car => car.pumping && lotDistance(lot, car.x, car.z) <= SHOP.pumpReach) : [];
    sim.flat[index] = Math.max(0, sim.flat[index] - dt * 1000 * (1 + pumps.length * 3));
    if (!sim.flat[index]) { emit('pop', lot.x, lot.z, index); for (const car of pumps) score(car.seat, 10); }
  });
  for (const car of sim.cars) {
    if (car.away || car.state !== DRIVE || !car.cargo || Math.hypot(car.x - RAY.x, car.z - RAY.z) > RAY.reach) continue;
    sim.charge += car.star ? 2 : 1; sim.tally.delivered++; if (car.star) sim.tally.stars++;
    score(car.seat, car.star ? 30 : 20); emit(car.star ? 'double' : 'deliver', car.x, car.z, sim.cars.indexOf(car), car.id);
    car.cargo = car.star = false;
    if (sim.charge < sim.need) continue;
    // Zap: the giant is tickled. Both hands go limp and drop what they hold.
    sim.charge = Math.min(sim.need - 1, sim.charge - sim.need); sim.zaps++; sim.mark = null;
    sim.limp = [nowMs + RAY.tickleMs, nowMs + RAY.tickleMs]; emit('zap', RAY.x, RAY.z, sim.zaps);
    if (sim.zaps < RAY.zaps) sim.chain = CHAIN;
    for (const other of sim.cars) { if (other.state === HELD) launch(other, [0, 0, 0]); if (!other.mind && !other.away) score(other.seat, 5); }
    if (sim.zaps >= RAY.zaps) { sim.won = 'town'; for (const other of sim.cars) if (!other.mind && !other.away) score(other.seat, 40); break; }
  }
  while (sim.events.length > 24 || sim.events.length && nowMs - sim.events[0].t > 2500) sim.events.shift();
}
/** The clock ran out with the ray short of its third zap: the tantrum wins. A giant who walked off hands the town the turn, with no bonus for anyone. */
export function endTurn(sim: Sim, abandoned = false) {
  if (sim.won) return;
  sim.won = abandoned ? 'town' : 'giant'; sim.mark = null;
  if (!abandoned && sim.giant >= 0) sim.gains[sim.giant] += 40 + 5 * (RAY.zaps - sim.zaps);
}
export const carWire = (car: Car, nowMs: number): CarWire => [
  Math.round(car.x * 1000), Math.round(car.z * 1000), Math.round(car.y * 1000), ((Math.round(car.h * 180 / Math.PI) % 360) + 360) % 360, car.state,
  (car.cargo ? 1 : 0) | (nowMs < car.boostUntil ? 2 : 0) | (car.pumping ? 4 : 0) | (car.spooked ? 8 : 0) | (nowMs < car.shieldUntil ? 16 : 0) | (car.star ? 32 : 0) | (nowMs < car.safeUntil ? 64 : 0),
  Math.max(0, Math.ceil((car.boostAt - nowMs) / 100)), Math.max(0, Math.ceil((car.shieldAt - nowMs) / 100)),
];
