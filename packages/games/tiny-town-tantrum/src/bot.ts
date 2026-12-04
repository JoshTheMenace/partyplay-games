/**
 * Computer drivers, so one person with the glasses has a town to torment. Server only. A bot drives the same vehicle a
 * person does, through the same steering input: fetch a battery, run it to the ray, pump up a flattened shop when that
 * is the quickest way to a battery, and bolt when a hand hangs overhead, each with its own nerve and slow reactions.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { DRIVE, LOTS, RAY, SHOPS, nearestNode, node } from './model';

type Cross = [number, number];
export type BotMind = { goal: 'shop' | 'ray'; shop: number; end: Cross; at: Cross | null; arrived: boolean; thinkAt: number; spookAt: number; fleeUntil: number; nerve: number };
export const newMind = (random: () => number): BotMind => ({ goal: 'shop', shop: 0, end: [0, 0], at: null, arrived: false, thinkAt: 0, spookAt: 0, fleeUntil: 0, nerve: .25 + random() * .6 });
type Seen = { x: number; z: number; state: number; cargo: boolean };
/** The crossing at the town-side corner of each shop, and the four around the plaza. */
const shopCross = (shop: number): Cross => { const lot = LOTS[SHOPS[shop]]; return [lot.c || 1, lot.r || 1]; };
const PLAZA: Cross[] = [[2, 1], [3, 1], [2, 2], [3, 2]];
const steps = (a: Cross, b: Cross) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), same = (a: Cross, b: Cross) => a[0] === b[0] && a[1] === b[1];
const toward = (car: Seen, x: number, z: number, boost = false) => { const dx = x - car.x, dz = z - car.z, far = Math.hypot(dx, dz) || 1; return { x: dx / far, z: dz / far, boost }; };

/** Where this bot wants to go this tick: a direction in town axes and whether to hit boost. */
export function driveBot(mind: BotMind, car: Seen, world: { flat: readonly number[]; stock: readonly number[]; palms: readonly (Vec3 | null)[]; others: readonly BotMind[] }, nowMs: number, random: () => number): { x: number; z: number; boost: boolean } {
  if (car.state !== DRIVE) { mind.at = null; mind.arrived = false; mind.spookAt = 0; return { x: 0, z: 0, boost: false }; }
  // A hand overhead: the brave carry on a while, everyone notices late, then they run.
  const palm = world.palms.find(hand => hand && hand[1] < .3 && Math.hypot(hand[0] - car.x, hand[2] - car.z) < .11);
  if (!palm) mind.spookAt = 0;
  else if (!mind.spookAt) mind.spookAt = nowMs + 200 + random() * 350 + mind.nerve * 450;
  else if (nowMs >= mind.spookAt && nowMs >= mind.fleeUntil) { mind.fleeUntil = nowMs + 650; mind.at = null; mind.arrived = false; }
  if (palm && nowMs < mind.fleeUntil) return toward(car, car.x * 2 - palm[0], car.z * 2 - palm[2], true);
  const here = nearestNode(car.x, car.z);
  if (nowMs >= mind.thinkAt) {
    mind.thinkAt = nowMs + 500 + random() * 300; mind.goal = car.cargo ? 'ray' : 'shop';
    // The shop that can serve soonest: a flattened one costs the time to pump it, a busy one a queue.
    const cost = (shop: number) => steps(here, shopCross(shop)) + (world.flat[SHOPS[shop]] ? 3 : 0) + world.stock[shop] / 900 + world.others.filter(other => other !== mind && other.goal === 'shop' && other.shop === shop).length * 2;
    if (!car.cargo) mind.shop = SHOPS.map((_, shop) => shop).reduce((best, shop) => cost(shop) < cost(best) - .5 ? shop : best, mind.shop);
    const end = mind.goal === 'ray' ? PLAZA.reduce((best, item) => steps(here, item) < steps(here, best) ? item : best) : shopCross(mind.shop);
    if (!same(end, mind.end)) { mind.end = end; mind.arrived = false; }
  }
  // From the last crossing, straight at the thing itself: the kerb stops the car where it needs to be.
  if (mind.arrived) return mind.goal === 'ray' ? toward(car, RAY.x, RAY.z) : toward(car, LOTS[SHOPS[mind.shop]].x, LOTS[SHOPS[mind.shop]].z);
  // Otherwise crossing to crossing, lining up on the nearest one first and then taking either street that gets closer.
  mind.at ??= here;
  const [x, z] = node(...mind.at);
  if (Math.hypot(car.x - x, car.z - z) < .014) {
    if (same(mind.at, mind.end)) { mind.arrived = true; return { x: 0, z: 0, boost: false }; }
    const [i, j] = mind.at, options: Cross[] = []; if (mind.end[0] !== i) options.push([i + Math.sign(mind.end[0] - i), j]); if (mind.end[1] !== j) options.push([i, j + Math.sign(mind.end[1] - j)]);
    mind.at = options[Math.floor(random() * options.length)];
  }
  return toward(car, ...node(...mind.at), mind.goal === 'ray' && random() < .012);
}
