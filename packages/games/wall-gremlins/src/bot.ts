/** Computer gremlins: enough mischief that one person can play alone, through exactly the plays a phone has. Server only. */
import { headingTo, type House, type Machines } from './house';
import { PLAYS, TUNING, type Bug, type Trap, type TrapKind } from './model';

export type Idea = { k: 'go'; vent: number } | { k: 'play'; kind: TrapKind; node: number } | { k: 'play'; kind: 'lever' | 'dark' | 'bug' | 'pounce' | 'snatch' | 'rattle' } | null;
export type Mind = {
  house: House; vent: number; energy: number; wearer: number; cogs: readonly number[]; machines: Machines; traps: readonly Trap[]; own: number; scares: boolean;
  darkReady: boolean; leverReady(machine: number): boolean; bugReady: boolean; pounceReady: boolean;
  /** The wearer has a cog to lose and is stuck (goo, laces) where this gremlin can reach. */
  snatchReady: boolean; stuck: boolean; random(): number;
};
/** One thought: look at the wearer's shortest way to what they need next, and get in it. */
export function think(mind: Mind): Idea {
  const { house, vent, energy, wearer, machines, random } = mind, here = house.vents[vent], ahead = (house.route(wearer, house.nextGoal(wearer, mind.cogs, machines).node, machines) ?? [wearer]).slice(1);
  const close = here.node === wearer || house.nextTo(here.node, machines).includes(wearer);
  // A stuck wearer with a cog in their pocket, right below: help yourself.
  if (close && mind.snatchReady && energy >= PLAYS.snatch.cost && random() < (mind.stuck ? .8 : .12)) return { k: 'play', kind: 'snatch' };
  // Right under the vent: jump out at them.
  if (close && mind.scares && mind.pounceReady && energy >= PLAYS.pounce.cost && random() < .75) return { k: 'play', kind: 'pounce' };
  // A lever that sends them the long way round comes first: it is the biggest thing a gremlin can do.
  const detour = (machine: number) => { const next = house.pulled(machines, machine); return mind.leverReady(machine) && !(house.machines[machine].clear && house.machines[machine].rooms.includes(house.nodes[wearer].room)) && house.solvable(wearer, mind.cogs, next) ? house.nextGoal(wearer, mind.cogs, next).metres - house.nextGoal(wearer, mind.cogs, machines).metres : -1; };
  const machine = house.machineAt(vent), worth = house.machines.map((_, at) => at).filter(at => detour(at) > 3);
  if (worth.includes(machine) && energy >= PLAYS.lever.cost && random() < .8) return { k: 'play', kind: 'lever' };
  const spots = ahead.filter(node => house.nodes[node].room === here.room && node !== house.exit && !mind.traps.some(trap => trap.node === node));
  if (spots.length && mind.own < TUNING.maxOwn) {
    const node = spots[Math.floor(random() * spots.length)], roll = random();
    if (mind.scares && energy >= PLAYS.boo.cost && roll < .5) return { k: 'play', kind: 'boo', node };
    if (energy >= PLAYS.decoy.cost && roll > .8 && !mind.cogs.includes(node) && mind.traps.filter(trap => trap.kind === 'decoy').length < TUNING.maxDecoys) return { k: 'play', kind: 'decoy', node };
    if (energy >= PLAYS.goo.cost) return { k: 'play', kind: 'goo', node };
  }
  if (mind.scares && mind.darkReady && energy >= PLAYS.dark.cost + 2 && mind.traps.some(trap => trap.kind === 'boo' && ahead.slice(0, 3).includes(trap.node)) && random() < .5) return { k: 'play', kind: 'dark' };
  if (mind.bugReady && energy >= PLAYS.bug.cost + 2 && !close && ahead.length > 1 && random() < .3) return { k: 'play', kind: 'bug' };
  // Otherwise run: to a machine worth working, or to a vent that looks onto their route a few hops ahead of them.
  const levers = house.vents.map((_, at) => at).filter(at => at !== vent && worth.includes(house.machineAt(at)));
  if (levers.length && energy >= PLAYS.lever.cost - 1 && random() < .5) return { k: 'go', vent: levers[Math.floor(random() * levers.length)] };
  const wanted = ahead.slice(1, 5).map(node => house.nodes[node].room), vents = house.vents.map((item, at) => ({ item, at })).filter(({ item, at }) => at !== vent && wanted.includes(item.room));
  if (vents.length && (!spots.length || random() < .4)) return { k: 'go', vent: vents[Math.floor(random() * vents.length)].at };
  // Nothing better to do and they are in the next room: rattle the grille to turn their head.
  return !close && house.nodes[wearer].room === here.room && random() < .25 ? { k: 'play', kind: 'rattle' } : null;
}
/** The stick a computer holds for its clatterbug: along the hop lanes toward the wearer. */
export function steerBug(house: House, bug: Pick<Bug, 'x' | 'y' | 'z' | 'yaw'>, wearer: number, machines: Machines) {
  const nodes = house.nodes; let nearest = 0; nodes.forEach((node, at) => { if (Math.hypot(node.x - bug.x, node.z - bug.z, (node.y - bug.y) * 3) < Math.hypot(nodes[nearest].x - bug.x, nodes[nearest].z - bug.z, (nodes[nearest].y - bug.y) * 3)) nearest = at; });
  // Head for the next spot once at this one or already on the lane toward it; a bug that turned back at one metre never arrived.
  const path = house.route(nearest, wearer, machines) ?? [nearest], here = nodes[nearest], next = nodes[path[1] ?? nearest], off = (node: { x: number; z: number }) => Math.hypot(node.x - bug.x, node.z - bug.z);
  const target = off(here) < 1 || off(next) < Math.hypot(next.x - here.x, next.z - here.z) ? next : here;
  const want = headingTo(bug.x, bug.z, target.x, target.z) - bug.yaw, turn = Math.atan2(Math.sin(want), Math.cos(want));
  return { sx: Math.max(-1, Math.min(1, -turn * 2)), sy: Math.abs(turn) < .9 ? 1 : .15 };
}
