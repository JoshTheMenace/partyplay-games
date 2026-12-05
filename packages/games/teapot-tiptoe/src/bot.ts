/**
 * Computer mice, so one person with glasses and a TV can play. Server only. A bot knows what a phone shows its player:
 * the house, the crumbs, and how closely it is being watched. It is company, not competition: it fetches a crumb or two and
 * perhaps sets off a gadget, resting in between, then lurks in disguise. It runs out of sight, tiptoes in it, freezes when
 * the gaze comes near, and is sometimes too greedy to stop.
 */
import { GADGETS, HOLES, HX, HZ, MOUSE, ROOMS, SPEED, TALL, inSight, standable, underTable } from './model';
import type { Vec3 } from '../../../party-xr/src/pose';

export type Mind = { nerve: number; appetite: number; path: [number, number][]; goal: 'crumb' | 'hole' | 'gadget' | 'lurk'; gadget: number; planAt: number; restUntil: number; seenAt: number; stopAt: number; goAt: number; danger: boolean; carried: boolean; squeakAt: number };
export type BotSelf = { x: number; z: number; kind: number; carry: boolean; exposed: boolean; watch: 0 | 1 | 2 | 3; squeakReady: boolean; done: number };
export type BotWorld = { now: number; hunt: boolean; hideLeft: number; eye: Vec3 | null; crumbs: readonly { x: number; z: number }[]; random(): number };
export type BotMove = { x: number; y: number; disguise: boolean; squeak: boolean };
export const newMind = (random: () => number): Mind => ({ nerve: random(), appetite: 1 + Math.floor(random() * 2), path: [], goal: 'lurk', gadget: -1, planAt: 0, restUntil: 0, seenAt: -1e9, stopAt: 0, goAt: 0, danger: false, carried: false, squeakAt: 9000 + random() * 14000 });

const CELL = .04, NX = Math.round(HX * 2 / CELL), NZ = Math.round(HZ * 2 / CELL), cx = (i: number) => -HX + (i % NX + .5) * CELL, cz = (i: number) => -HZ + (Math.floor(i / NX) + .5) * CELL;
const cell = (x: number, z: number) => Math.max(0, Math.min(NX - 1, Math.floor((x + HX) / CELL))) + Math.max(0, Math.min(NZ - 1, Math.floor((z + HZ) / CELL))) * NX;
const OPEN = Array.from({ length: NX * NZ }, (_, i) => standable(cx(i), cz(i), false, MOUSE + .004));
/** The open cell nearest a point. */
function nearestOpen(x: number, z: number) {
  let best = -1, least = Infinity;
  OPEN.forEach((open, i) => { const d = Math.hypot(cx(i) - x, cz(i) - z); if (open && d < least) { best = i; least = d; } });
  return best;
}
/** Breadth-first route across the floor grid, through the doorways, as waypoints ending at the exact target. Diagonals never cut a corner. */
export function route(fromX: number, fromZ: number, toX: number, toZ: number): [number, number][] {
  const start = OPEN[cell(fromX, fromZ)] ? cell(fromX, fromZ) : nearestOpen(fromX, fromZ), goal = nearestOpen(toX, toZ);
  const from = new Int32Array(NX * NZ).fill(-1), queue = [start]; from[start] = start;
  for (let head = 0; head < queue.length && from[goal] < 0; head++) {
    const at = queue[head], ax = at % NX, az = Math.floor(at / NX);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = ax + dx, z = az + dz, next = x + z * NX;
      if (!dx && !dz || x < 0 || z < 0 || x >= NX || z >= NZ || !OPEN[next] || from[next] >= 0 || dx && dz && (!OPEN[ax + dx + az * NX] || !OPEN[ax + z * NX])) continue;
      from[next] = at; queue.push(next);
    }
  }
  const path: [number, number][] = [[toX, toZ]];
  if (from[goal] >= 0) for (let at = goal; at !== start; at = from[at]) path.unshift([cx(at), cz(at)]);
  return path;
}
const length = (path: readonly [number, number][], x: number, z: number) => path.reduce((sum, point, i) => sum + Math.hypot(point[0] - (i ? path[i - 1][0] : x), point[1] - (i ? path[i - 1][1] : z)), 0);
const nearest = <T extends { x: number; z: number }>(items: readonly T[], self: { x: number; z: number }) => [...items].sort((a, b) => Math.hypot(a.x - self.x, a.z - self.z) - Math.hypot(b.x - self.x, b.z - self.z));

function plan(mind: Mind, self: BotSelf, world: BotWorld) {
  const { random, now } = world, go = (goal: Mind['goal'], x: number, z: number) => { mind.goal = goal; mind.path = route(self.x, self.z, x, z); };
  mind.planAt = now + 2200 + random() * 1800; mind.gadget = -1;
  if (self.exposed && world.eye) {
    // Bolt for the nearest floor the eye cannot see: round a wall, usually.
    let best = -1, least = 1.3;
    for (let i = 0; i < OPEN.length; i += 2) { const d = Math.hypot(cx(i) - self.x, cz(i) - self.z); if (OPEN[i] && d < least && !inSight(world.eye, cx(i), cz(i), TALL.mouse)) { best = i; least = d; } }
    if (best >= 0) return go('lurk', cx(best), cz(best));
  }
  if (self.carry) { mind.goal = 'hole'; mind.path = nearest(HOLES, self).slice(0, 2).map(hole => route(self.x, self.z, hole.x, hole.z)).sort((a, b) => length(a, self.x, self.z) - length(b, self.x, self.z))[0]; return; }
  if (now < mind.restUntil) { mind.goal = 'lurk'; mind.path = []; return; }
  if (mind.appetite > 0) {
    const gadget = world.hunt && random() < .3 ? nearest(GADGETS.filter((_, i) => !(self.done >> i & 1)), self)[0] : null;
    if (gadget) { mind.gadget = GADGETS.indexOf(gadget); return go('gadget', gadget.x, gadget.z); }
    // The nearest crumb, or now and then the second nearest so bots spread out.
    const crumbs = nearest(world.crumbs, self), crumb = crumbs[crumbs.length > 1 && random() < .35 ? 1 : 0];
    if (crumb) return go('crumb', crumb.x, crumb.z);
  }
  // Had enough: find a corner of some room and sit there a good while.
  const room = ROOMS[Math.floor(random() * ROOMS.length)], spot = nearestOpen(room.x0 + random() * (room.x1 - room.x0), room.z0 + random() * (room.z1 - room.z0));
  go('lurk', cx(spot), cz(spot)); mind.restUntil = now + length(mind.path, self.x, self.z) / SPEED.run * 1000 + 7000 + random() * 9000; mind.planAt = mind.restUntil;
}

/** One decision for one bot: where to push the stick (and how hard), whether to wear a disguise, whether to squeak. */
export function think(mind: Mind, self: BotSelf, world: BotWorld): BotMove {
  const { now, random } = world, target = mind.path.at(-1);
  // A job done (a crumb home, a gadget set off) earns a rest.
  const finished = mind.carried && !self.carry && !self.exposed || mind.goal === 'gadget' && !!(self.done >> mind.gadget & 1);
  if (finished) { mind.appetite--; mind.restUntil = now + 5000 + random() * 6000; }
  mind.carried = self.carry;
  const stale = mind.goal === 'crumb' ? !target || !world.crumbs.some(crumb => Math.hypot(crumb.x - target[0], crumb.z - target[1]) < .01) || self.carry : mind.goal === 'hole' ? !self.carry : self.carry;
  if (finished || stale || now >= mind.planAt || self.exposed && mind.goal !== 'lurk') plan(mind, self, world);
  while (mind.path.length > 1 && Math.hypot(mind.path[0][0] - self.x, mind.path[0][1] - self.z) < .03) mind.path.shift();
  const [wx, wz] = mind.path[0] ?? [self.x, self.z], dx = wx - self.x, dz = wz - self.z, far = Math.hypot(dx, dz);
  if (self.watch) mind.seenAt = now;
  // Danger is the gaze near or on the bot. It lets go of the stick after a human delay, and a greedy one keeps going a while.
  const danger = world.hunt && self.watch >= 2;
  if (danger && !mind.danger) mind.stopAt = now + (random() < .1 + mind.nerve * .2 ? 900 + random() * 500 : 140 + random() * 280);
  if (!danger && mind.danger) mind.goAt = now + 300 + random() * 500;
  mind.danger = danger;
  const still = !self.exposed && (danger ? now >= mind.stopAt : now < mind.goAt) || far < .012;
  const tables = underTable(self.x, self.z) || underTable(wx, wz);
  // In disguise when lately seen, and whenever it sits about in the open.
  const disguise = !self.exposed && !tables && (world.hunt ? now - mind.seenAt < 1500 || far < .012 : world.hideLeft < 900);
  const squeak = world.hunt && self.squeakReady && now >= mind.squeakAt && self.watch < 2 && random() < (self.watch ? .15 * mind.nerve : .5);
  if (squeak || now >= mind.squeakAt) mind.squeakAt = now + 12000 + random() * 14000;
  // Flat out where nobody is looking (and leaving dust); a tiptoe in sight.
  const pace = still ? 0 : (self.watch ? .66 : 1) / far;
  return { x: dx * pace, y: dz * pace, disguise, squeak };
}
