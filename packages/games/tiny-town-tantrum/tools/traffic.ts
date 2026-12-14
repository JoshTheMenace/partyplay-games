/** Full-fleet sensitivity probe. Every decision uses a public view. Only the normal input/action paths affect play.
 * Example: nice -n 10 node --import tsx packages/games/tiny-town-tantrum/tools/traffic.ts --seeds 6 > traffic.csv
 * Optional --seconds 45,60,90,120 --giants casual,aware,focused,select --groups route,mixed,all --extra-charge */
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { packPose, quatFromYawPitch, restPose, unpackPose, type Vec3 } from '../../../party-xr/src/pose';
import { Autopilot } from '../src/hands';
import { CHAIN, D, DRIVE, HAND, HELD, LOTS, MEGA, PROTECTED, RAY, SHOPS, W, threatened, type View } from '../src/model';
import { rules, type Input } from '../src/server';

const STEP = 1000 / 30;
// Number who boost, number who shield, reaction time range in ms. Add 100 ms of display and input latency.
const GROUPS = {
  route: [0, 0, 0, 0],
  learning: [8, 5, 400, 850],
  mixed: [16, 10, 230, 650],
  regular: [24, 21, 200, 520],
  boost: [31, 0, 230, 650],
  shield: [0, 31, 230, 650],
  late: [31, 31, 480, 850],
  all: [31, 31, 230, 650],
  practiced: [31, 31, 110, 290],
} as const;
const GIANTS = ['casual', 'aware', 'focused', 'select'] as const;
type Giant = typeof GIANTS[number];
type Group = keyof typeof GROUPS;
const rng = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));

/** Lead a busy corner using two imperfect observations 200 ms apart. Prefer star cargo and shop queues.
 * Choose a mark from afar for the far side of the board. The select-only comparison marks every time. */
function target(seen: View, before: View, random: () => number, limited: boolean) {
  const size = HAND.squash * (seen.chain === CHAIN ? MEGA : 1);
  const cars = seen.cars.flatMap(([x, z, , , state, flags], index) => {
    if (state !== DRIVE || flags & PROTECTED) return [];
    const old = before.cars[index];
    const aim = (value: number, was: number, limit: number) => clamp((value + clamp((value - was) * 3.35, 101)) / 1000, limit);
    return [{ x: aim(x, old[0], W / 2), z: aim(z, old[1], D / 2), value: flags & 32 ? 3 : flags & 1 ? 2 : 1, index }];
  });
  let best = 0, pick: typeof cars[number] | undefined;
  const choices = limited && cars.length > 5 ? Array.from({ length: 5 }, () => cars[Math.floor(random() * cars.length)]) : cars;
  for (const candidate of choices) {
    const { x, z } = candidate;
    if (Math.hypot(x, z) < RAY.keepOut + .04) continue;
    let score = random() * 1.5;
    for (const other of cars) if (Math.hypot(x - other.x, z - other.z) < size) score += other.value;
    for (const lot of SHOPS) if (!seen.flat[lot] && Math.hypot(x - LOTS[lot].x, z - LOTS[lot].z) < .1) score += .8;
    if (score > best) { best = score; pick = candidate; }
  }
  const width = limited ? .09 : .052;
  return pick && { ...pick, x: pick.x + (random() - .5) * width, z: pick.z + (random() - .5) * width };
}

const players = [{ id: 'specs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } },
  ...Array.from({ length: 32 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#ffb500' }))];

export function probe(seed: number, seconds: number, giant: Giant, group: Group, extraCharge = false) {
  const settings = rules.validateSettings({ seconds, format: 'sprint', bots: 'off', extraCharge });
  const state = rules.create({ roomId: 'traffic', roundId: 'r1', players, seed, nowMs: 0 }, settings);
  const inputs = new Map<string, Input>(), pilot = new Autopilot(), random = rng(seed), history: View[] = [];
  const [boosters, defenders, min, max] = GROUPS[group];
  const drivers = Array.from({ length: 31 }, (_, i) => {
    const rand = rng(Math.imul(i + 31, 2654435761) ^ seed);
    // Rotate the chosen seats through the 31 starts. Boosting and shielding overlap only in some seats.
    const rank = (i * 11 + seed) % 31, boost = rank < boosters, shield = (rank * 7 + 4) % 31 < defenders;
    const reaction = rand() * .7, delay = () => 100 + min + (reaction + rand() * .3) * (max - min);
    return { boost, shield, delay, start: 300 + rand() * 950, offset: Math.floor(rand() * 3), pause: rand() * 8400,
      on: false, presses: 0, shieldAt: 0, boostAt: 0, wriggleAt: 0 };
  });
  let started = 0, next = 0, selecting = false, selects = 0, shields = 0, boosts = 0, remote = 0, mega = 0, last = 0;
  pilot.auto = giant === 'casual';
  for (let frame = 0; frame < (seconds + 4) * 30; frame++) {
    const now = frame * STEP, view = rules.publicView(state, { nowMs: now, phase: 'playing' });
    if (view.phase === 'ready') {
      rules.applyAction(state, 'specs', { kind: 'start', turn: view.turn }, now);
      started = now; next = now + 1100;
    }
    for (const event of view.events) if (event.n > last) {
      last = event.n;
      if (event.k === 'warning') remote++;
      if (event.k === 'mega') mega++;
    }
    if (view.phase === 'recap') {
      const points = view.roster.flatMap((p, i) => p.id === view.wearer ? [] : [view.scores[i]]).sort((a, b) => a - b);
      const { squashed, swatted, tossed, delivered, blocked, stars, flattened } = view.tally;
      return { seed, district: view.district, seconds, giant, group, boosters, defenders, min, max, won: view.won, at: Math.round((now - started) / 100) / 10,
        zaps: view.zaps, charge: view.charge, need: view.need, delivered, stars, boosts, shields, blocked, hits: squashed + swatted + tossed, swatted, tossed, flattened, remote, mega,
        giantPoints: view.scores[view.roster.findIndex(seat => seat.id === view.wearer)], medianDriver: points[15], topDriver: points[30], extraCharge };
    }

    // Sample the driver's actual danger cue at 10 Hz. A late press can miss the opportunity or waste a cooldown.
    if (view.phase === 'live' && view.remainingMs > 0) {
      const palms = view.pose ? unpackPose(view.pose).palms : undefined;
      drivers.forEach((d, i) => {
        const car = view.cars[i], id = view.drivers[i], elapsed = now - started;
        const on = elapsed >= d.start && (group !== 'learning' || (elapsed + d.pause) % 8400 > 1150);
        const drive = car[4] === DRIVE, canShield = drive && !car[7] && !(car[5] & PROTECTED);
        if (on && frame % 3 === d.offset) {
          if (d.shield && canShield && !d.shieldAt && threatened(view, car, palms)) d.shieldAt = now + d.delay();
          if (d.boost && drive && car[5] & 1 && !car[6] && !d.boostAt) d.boostAt = now + d.delay();
          if (group !== 'route' && car[4] === HELD && !d.wriggleAt) d.wriggleAt = now + d.delay();
        }
        let press = false;
        if (d.shieldAt && now >= d.shieldAt) {
          if (on && canShield) { rules.applyAction(state, id, { kind: 'shield', turn: view.turn }, now); shields++; }
          d.shieldAt = 0;
        }
        if (d.boostAt && now >= d.boostAt) {
          if (on && drive && !car[6]) { press = true; boosts++; }
          d.boostAt = 0;
        }
        if (d.wriggleAt && now >= d.wriggleAt) {
          if (on && car[4] === HELD) { press = true; d.wriggleAt = now + 230; } else d.wriggleAt = 0;
        }
        if (press) d.presses = d.presses + 1 & 255;
        if (press || d.on !== on) { d.on = on; inputs.set(id, rules.parseInput({ k: 'd', x: 0, z: 0, b: d.presses, route: on })); }
      });
    }

    // The wearer sees traffic four ticks late. One gesture at a time, with the same articulated hands as the demo.
    history.push(view);
    if (history.length > 11) history.shift();
    const seen = history[Math.max(0, history.length - 5)];
    let mark: Vec3 | null = null;
    if (giant !== 'casual' && seen.phase === 'live' && !seen.limp && !pilot.busy && now >= next) {
      const pick = target(seen, history[0], random, giant === 'aware');
      if (pick) {
        const { x, z } = pick, roll = random();
        if (giant === 'select' || z < -.12 || Math.abs(x) > .385) mark = [x, 0, z];
        else if (roll < .24 && seen.chain < CHAIN && Math.abs(z) > .09) {
          const half = Math.sign(x || 1) * .121;
          pilot.play([{ kind: 'swat', ax: x - half, az: z, bx: x + half, bz: z }]);
        } else if (roll > .92 && pick.value > 1 && seen.chain < CHAIN) pilot.play([{ kind: 'grab', car: pick.index }]);
        else pilot.play([{ kind: 'slam', x, z }]);
        next = now + (giant === 'aware' ? 1750 + random() * 660 : 1370 + random() * 470);
      }
    }
    const out = pilot.step(seen, seen.cars, now / 1000, STEP / 1000), [left, right] = out.hands;
    const pinch = mark || right?.pinch ? 'right' : left?.pinch ? 'left' : undefined;
    if (pinch && !selecting) selects = selects + 1 & 255;
    selecting = !!pinch;
    const look = mark ?? out.look, d: Vec3 = [look[0] - out.head[0], look[1] - out.head[1], look[2] - out.head[2]];
    const p = packPose({ ...restPose(), worn: true, head: { p: out.head, q: quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))) },
      ray: { o: out.head, d }, select: !!pinch, selects, selectHand: pinch,
      ...(giant === 'select' ? {} : { hands: { left: left!.tip, right: right!.tip }, palms: { left: left!.palm, right: right!.palm }, open: { left: left!.open, right: right!.open } }) });
    inputs.set('specs', rules.parseInput({ k: 'h', t: Math.round(now), p }));
    rules.tick(state, inputs, STEP / 1000, now);
  }
  throw Error('Traffic probe timed out');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const { values } = parseArgs({ options: {
    seeds: { type: 'string', default: '6' }, seconds: { type: 'string', default: '45,60,90,120' }, 'extra-charge': { type: 'boolean', default: false },
    giants: { type: 'string', default: GIANTS.join(',') }, groups: { type: 'string', default: Object.keys(GROUPS).join(',') },
  } });
  if (!Number.isSafeInteger(Number(values.seeds)) || Number(values.seeds) < 1) throw Error('Choose a positive seed count');
  let printed = false;
  for (const seconds of values.seconds.split(',').map(Number))
    for (const giant of values.giants.split(',') as Giant[])
      for (const group of values.groups.split(',') as Group[]) {
        if (!GIANTS.includes(giant) || !Object.hasOwn(GROUPS, group)) throw Error('Unknown giant or traffic profile');
        for (let i = 1; i <= Number(values.seeds); i++) {
          const row = probe(i * 7919, seconds, giant, group, values['extra-charge']);
          if (!printed) { console.log(Object.keys(row).join(',')); printed = true; }
          console.log(Object.values(row).join(','));
        }
      }
}
