/**
 * Computer mice, so one person with glasses and a TV can play. Server only. A bot knows what a phone shows its player:
 * the room, the crumbs, and how closely it is being watched. It carries crumbs, disguises in sight, runs in the shadows,
 * freezes when the gaze comes near, and is sometimes too greedy to stop.
 */
import { HALF, HOLES, MOUSE, standable, underTable, inSight, TALL } from './model';
import type { Vec3 } from '../../../party-xr/src/pose';

export type Mind = { nerve: number; path: [number, number][]; goal: 'crumb' | 'hole' | 'lurk'; planAt: number; seenAt: number; stopAt: number; goAt: number; danger: boolean; squeakAt: number };
export type BotSelf = { x: number; z: number; kind: number; carry: boolean; exposed: boolean; watch: 0 | 1 | 2 | 3; squeakReady: boolean };
export type BotWorld = { now: number; hunt: boolean; hideLeft: number; eye: Vec3 | null; crumbs: readonly { x: number; z: number }[]; random(): number };
export type BotMove = { x: number; y: number; disguise: boolean; squeak: boolean };
export const newMind = (random: () => number): Mind => ({ nerve: random(), path: [], goal: 'lurk', planAt: 0, seenAt: -1e9, stopAt: 0, goAt: 0, danger: false, squeakAt: 4000 + random() * 8000 });

const CELL = .04, N = Math.round(HALF * 2 / CELL), centre = (i: number) => -HALF + (i + .5) * CELL, cell = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));
const OPEN = Array.from({ length: N * N }, (_, i) => standable(centre(i % N), centre(Math.floor(i / N)), false, MOUSE + .004));
/** The open cell nearest a point. */
function nearestOpen(x: number, z: number) {
  let best = -1, least = Infinity;
  OPEN.forEach((open, i) => { const d = Math.hypot(centre(i % N) - x, centre(Math.floor(i / N)) - z); if (open && d < least) { best = i; least = d; } });
  return best;
}
/** Breadth-first route across the floor grid, as waypoints ending at the exact target. Diagonals never cut a corner. */
export function route(fromX: number, fromZ: number, toX: number, toZ: number): [number, number][] {
  const start = OPEN[cell(fromX) + cell(fromZ) * N] ? cell(fromX) + cell(fromZ) * N : nearestOpen(fromX, fromZ), goal = nearestOpen(toX, toZ);
  const from = new Int32Array(N * N).fill(-1), queue = [start]; from[start] = start;
  for (let head = 0; head < queue.length && from[goal] < 0; head++) {
    const at = queue[head], cx = at % N, cz = Math.floor(at / N);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, z = cz + dz, next = x + z * N;
      if (!dx && !dz || x < 0 || z < 0 || x >= N || z >= N || !OPEN[next] || from[next] >= 0 || dx && dz && (!OPEN[cx + dx + cz * N] || !OPEN[cx + z * N])) continue;
      from[next] = at; queue.push(next);
    }
  }
  const path: [number, number][] = [[toX, toZ]];
  if (from[goal] >= 0) for (let at = goal; at !== start; at = from[at]) path.unshift([centre(at % N), centre(Math.floor(at / N))]);
  return path;
}
const length = (path: readonly [number, number][], x: number, z: number) => path.reduce((sum, point, i) => sum + Math.hypot(point[0] - (i ? path[i - 1][0] : x), point[1] - (i ? path[i - 1][1] : z)), 0);

function plan(mind: Mind, self: BotSelf, world: BotWorld) {
  const { random } = world; mind.planAt = world.now + 1800 + random() * 1400;
  if (self.exposed && world.eye) {
    // Bolt for the nearest floor the eye cannot see.
    const cover = OPEN.map((open, i) => [centre(i % N), centre(Math.floor(i / N)), open] as const).filter(([x, z, open]) => open && !inSight(world.eye!, x, z, TALL.mouse)).sort((a, b) => Math.hypot(a[0] - self.x, a[1] - self.z) - Math.hypot(b[0] - self.x, b[1] - self.z))[0];
    if (cover) { mind.goal = 'lurk'; mind.path = route(self.x, self.z, cover[0], cover[1]); return; }
  }
  if (self.carry) { mind.goal = 'hole'; mind.path = HOLES.map(hole => route(self.x, self.z, hole.x, hole.z)).sort((a, b) => length(a, self.x, self.z) - length(b, self.x, self.z))[0]; return; }
  // The nearest crumb, or now and then the second nearest so bots spread out.
  const crumbs = [...world.crumbs].sort((a, b) => Math.hypot(a.x - self.x, a.z - self.z) - Math.hypot(b.x - self.x, b.z - self.z)), crumb = crumbs[crumbs.length > 1 && random() < .35 ? 1 : 0];
  if (crumb) { mind.goal = 'crumb'; mind.path = route(self.x, self.z, crumb.x, crumb.z); return; }
  mind.goal = 'lurk'; const spot = nearestOpen((random() * 2 - 1) * HALF, (random() * 2 - 1) * HALF); mind.path = route(self.x, self.z, centre(spot % N), centre(Math.floor(spot / N)));
}

/** One decision for one bot: where to push the stick, whether to wear a disguise, whether to squeak. */
export function think(mind: Mind, self: BotSelf, world: BotWorld): BotMove {
  const { now, random } = world, target = mind.path.at(-1);
  const stale = mind.goal === 'crumb' ? !target || !world.crumbs.some(crumb => Math.hypot(crumb.x - target[0], crumb.z - target[1]) < .01) || self.carry : mind.goal === 'hole' && !self.carry;
  if (!mind.path.length || stale || now >= mind.planAt) plan(mind, self, world);
  while (mind.path.length > 1 && Math.hypot(mind.path[0][0] - self.x, mind.path[0][1] - self.z) < .03) mind.path.shift();
  const [wx, wz] = mind.path[0] ?? [self.x, self.z], dx = wx - self.x, dz = wz - self.z, far = Math.hypot(dx, dz);
  if (self.watch) mind.seenAt = now;
  // Danger is the gaze near or on the bot. It lets go of the stick after a human delay, and a greedy one keeps sliding a while.
  const danger = world.hunt && self.watch >= 2;
  if (danger && !mind.danger) mind.stopAt = now + (random() < .1 + mind.nerve * .2 ? 900 + random() * 500 : 140 + random() * 280);
  if (!danger && mind.danger) mind.goAt = now + 300 + random() * 500;
  mind.danger = danger;
  const still = !self.exposed && (danger ? now >= mind.stopAt : now < mind.goAt) || far < .012;
  const tables = underTable(self.x, self.z) || underTable(wx, wz);
  const disguise = !self.exposed && !tables && (world.hunt ? now - mind.seenAt < 1200 : world.hideLeft < 900);
  const squeak = world.hunt && self.squeakReady && now >= mind.squeakAt && self.watch < 2 && random() < (self.watch ? .15 * mind.nerve : .5);
  if (squeak || now >= mind.squeakAt) mind.squeakAt = now + 5000 + random() * 9000;
  return { x: still ? 0 : dx / far, y: still ? 0 : dz / far, disguise, squeak };
}
