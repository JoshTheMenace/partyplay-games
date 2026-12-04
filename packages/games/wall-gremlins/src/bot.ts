/** Computer gremlins: enough mischief that one person can play alone, through exactly the plays a phone has. Server only. */
import { EXIT, MACHINE_IDS, NODES, VENTS, headingTo, machineAt, nextGoal, nextTo, pulled, route, solvable, type MachineId, type Machines } from './house';
import { PLAYS, TUNING, type Bug, type Trap, type TrapKind } from './model';

export type Idea = { k: 'go'; vent: number } | { k: 'play'; kind: TrapKind; node: number } | { k: 'play'; kind: 'lever' | 'dark' | 'bug' | 'pounce' } | null;
export type Mind = {
  vent: number; energy: number; wearer: number; cogs: readonly number[]; machines: Machines; traps: readonly Trap[]; own: number; scares: boolean;
  darkReady: boolean; leverReady(id: MachineId): boolean; bugReady: boolean; pounceReady: boolean; random(): number;
};
/** One thought: look at the wearer's shortest way to what they need next, and get in it. */
export function think(mind: Mind): Idea {
  const { vent, energy, wearer, machines, random } = mind, here = VENTS[vent], ahead = (route(wearer, nextGoal(wearer, mind.cogs, machines).node, machines) ?? [wearer]).slice(1);
  const close = here.node === wearer || nextTo(here.node, machines).includes(wearer);
  // Right under the vent: jump out at them.
  if (close && mind.scares && mind.pounceReady && energy >= PLAYS.pounce.cost && random() < .75) return { k: 'play', kind: 'pounce' };
  // A lever that sends them the long way round comes first: it is the biggest thing a gremlin can do.
  const detour = (id: MachineId) => { const next = pulled(machines, id); return mind.leverReady(id) && solvable(wearer, mind.cogs, next) ? nextGoal(wearer, mind.cogs, next).metres - nextGoal(wearer, mind.cogs, machines).metres : -1; };
  const machine = machineAt(vent), worth = MACHINE_IDS.filter(id => detour(id) > 3);
  if (machine && worth.includes(machine) && energy >= PLAYS.lever.cost && random() < .8) return { k: 'play', kind: 'lever' };
  const spots = ahead.filter(node => NODES[node].room === here.room && node !== EXIT && !mind.traps.some(trap => trap.node === node));
  if (spots.length && mind.own < TUNING.maxOwn) {
    const node = spots[Math.floor(random() * spots.length)], roll = random();
    if (mind.scares && energy >= PLAYS.boo.cost && roll < .5) return { k: 'play', kind: 'boo', node };
    if (energy >= PLAYS.decoy.cost && roll > .8 && !mind.cogs.includes(node) && mind.traps.filter(trap => trap.kind === 'decoy').length < TUNING.maxDecoys) return { k: 'play', kind: 'decoy', node };
    if (energy >= PLAYS.goo.cost) return { k: 'play', kind: 'goo', node };
  }
  if (mind.scares && mind.darkReady && energy >= PLAYS.dark.cost + 2 && mind.traps.some(trap => trap.kind === 'boo' && ahead.slice(0, 3).includes(trap.node)) && random() < .5) return { k: 'play', kind: 'dark' };
  if (mind.bugReady && energy >= PLAYS.bug.cost + 2 && !close && ahead.length > 1 && random() < .3) return { k: 'play', kind: 'bug' };
  // Otherwise run: to a machine worth working, or to a vent that looks onto their route a few hops ahead of them.
  const levers = VENTS.map((_, index) => index).filter(index => index !== vent && worth.includes(machineAt(index)!));
  if (levers.length && energy >= PLAYS.lever.cost - 1 && random() < .5) return { k: 'go', vent: levers[Math.floor(random() * levers.length)] };
  const wanted = ahead.slice(1, 5).map(node => NODES[node].room), vents = VENTS.map((item, index) => ({ item, index })).filter(({ item, index }) => index !== vent && wanted.includes(item.room));
  return vents.length && (!spots.length || random() < .4) ? { k: 'go', vent: vents[Math.floor(random() * vents.length)].index } : null;
}
/** The stick a computer holds for its clatterbug: along the hop lanes toward the wearer. */
export function steerBug(bug: Pick<Bug, 'x' | 'y' | 'z' | 'yaw'>, wearer: number, machines: Machines) {
  let nearest = 0; NODES.forEach((node, index) => { if (Math.hypot(node.x - bug.x, node.z - bug.z, (node.y - bug.y) * 3) < Math.hypot(NODES[nearest].x - bug.x, NODES[nearest].z - bug.z, (NODES[nearest].y - bug.y) * 3)) nearest = index; });
  const path = route(nearest, wearer, machines) ?? [nearest], target = NODES[path.length > 1 && Math.hypot(NODES[nearest].x - bug.x, NODES[nearest].z - bug.z) < 1 ? path[1] : path[0]];
  const want = headingTo(bug.x, bug.z, target.x, target.z) - bug.yaw, turn = Math.atan2(Math.sin(want), Math.cos(want));
  return { sx: Math.max(-1, Math.min(1, -turn * 2)), sy: Math.abs(turn) < .9 ? 1 : .15 };
}
