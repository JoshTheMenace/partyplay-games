/**
 * Crookback House: the one place Wall Gremlins is played in. Pure data and geometry shared by the server (rules, computer
 * gremlins), the 3D world and the phones' plan. Plan coordinates are metres, x east and z south; y is up. Nothing here is
 * secret: every seat downloads it.
 *
 * The house is eight rooms on three floor levels joined by ten doorways. The wearer blinks between hop spots (`NODES`)
 * along `EDGES`; four machines open and close some of those edges. Gremlins live in the heating ducts (`DUCTS`) and look
 * into the rooms through vents (`VENTS`).
 */
export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];
export type RoomId = 'foyer' | 'gallery' | 'library' | 'passage' | 'rotunda' | 'boiler' | 'gap' | 'attic';
export type Room = {
  id: RoomId; name: string; poly: readonly P2[];
  /** Floor height and ceiling height above it. */
  y: number; h: number;
  /** Floor pieces where the floor is not the whole polygon (a trapdoor, a chasm). */
  floors?: readonly (readonly P2[])[];
  /** Every hop spot can see every other: two-step hops need no straight line. */
  open?: boolean;
  /** The room's colour on the plan and in its wallpaper. */
  tone: string;
};
const ROTUNDA: P2 = [14.2, 6], ROTUNDA_R = 3.1, ring = (degrees: number, r = ROTUNDA_R): P2 => [ROTUNDA[0] + Math.cos(degrees * Math.PI / 180) * r, ROTUNDA[1] + Math.sin(degrees * Math.PI / 180) * r];
/** The chasm in the Gap and the trapdoor in the Gallery, as x ranges across their rooms. */
export const CHASM = { x0: 21, x1: 23.2, z: 15.6, depth: 6 } as const, TRAPDOOR = { x0: 7.3, x1: 8.7, z0: 5, z1: 7.4, depth: 3 } as const;
export const ROOMS: readonly Room[] = [
  { id: 'foyer', name: 'Foyer', y: 0, h: 3.5, open: true, tone: '#8a5a9e', poly: [[1, 11.6], [6.6, 11.2], [8, 13.2], [7.6, 17.6], [2.2, 18.2], [.8, 15.2]] },
  { id: 'gallery', name: 'Long Gallery', y: 0, h: 2.8, tone: '#a8475a', poly: [[2.6, 10.3], [2.6, 6.3], [3.8, 5], [10.4, 5], [10.4, 7.4], [5.9, 7.4], [5, 8.3], [5, 10.3]],
    floors: [[[2.6, 10.3], [2.6, 6.3], [3.8, 5], [TRAPDOOR.x0, 5], [TRAPDOOR.x0, 7.4], [5.9, 7.4], [5, 8.3], [5, 10.3]], [[TRAPDOOR.x1, 5], [10.4, 5], [10.4, 7.4], [TRAPDOOR.x1, 7.4]]] },
  { id: 'library', name: 'Library', y: 0, h: 3.7, open: true, tone: '#3f7d62', poly: [[1, .9], [9, .7], [9.5, 4.1], [1.3, 4.2]] },
  { id: 'passage', name: 'Secret Passage', y: 0, h: 2.2, tone: '#6d5a52', poly: [[10.3, .8], [15.3, .6], [15.3, 2], [10.3, 2]] },
  // Sixteen sides: four flat door walls on the compass points with three short walls between each pair, so it reads as round.
  { id: 'rotunda', name: 'Rotunda', y: 0, h: 4.4, tone: '#2f7f8f', poly: [-15, 15, 35, 55, 75, 105, 125, 145, 165, 195, 215, 235, 255, 285, 305, 325].map(angle => ring(angle)) },
  { id: 'boiler', name: 'Boiler Room', y: -.9, h: 3.8, open: true, tone: '#9a6a3c', poly: [[9.3, 10.9], [17.4, 10.7], [18, 13.6], [17, 17.7], [9.1, 17.9]] },
  { id: 'gap', name: 'Gap', y: 0, h: 3.6, tone: '#5a6690', poly: [[19.4, 10.2], [25.2, 10], [25.4, 17.9], [19, 17.6]],
    floors: [[[19.4, 10.2], [CHASM.x0, 10.145], [CHASM.x0, 17.694], [19, 17.6]], [[CHASM.x1, 10.069], [25.2, 10], [25.4, 17.9], [CHASM.x1, 17.797]]] },
  { id: 'attic', name: 'Observatory', y: 1.2, h: 3, open: true, tone: '#4a5fa8', poly: [[19.6, 1], [25.2, .8], [25.4, 8], [19.4, 8.2]] },
];
export const ROOM = Object.fromEntries(ROOMS.map(room => [room.id, room])) as Record<RoomId, Room>;
export const PLAN = { x0: -.4, z0: -.4, x1: 26.8, z1: 19.2 } as const;
export const ROTUNDA_CENTRE = ROTUNDA;

/** The four machines. `drum` is the rotunda door its shutter covers: 0 east, 1 south, 2 west, 3 north. */
export type Machines = { bookcase: 0 | 1; bridge: 0 | 1; drum: 0 | 1 | 2 | 3; trap: 0 | 1 };
export type MachineId = keyof Machines;
export const MACHINES: Record<MachineId, { name: string; verb: string; rooms: readonly RoomId[]; at: P2 }> = {
  bookcase: { name: 'Bookcase', verb: 'Slide the bookcase', rooms: ['library', 'passage'], at: [9.6, 1.4] },
  bridge: { name: 'Drawbridge', verb: 'Work the drawbridge', rooms: ['gap'], at: [22.1, CHASM.z] },
  drum: { name: 'Shutter', verb: 'Turn the shutter', rooms: ['rotunda'], at: ROTUNDA },
  trap: { name: 'Trapdoor', verb: 'Drop the floor', rooms: ['gallery'], at: [8, 6.2] },
};
export const MACHINE_IDS = Object.keys(MACHINES) as MachineId[];
type Gate = 'bookcase' | 'bridge' | 'trap' | 'drum0' | 'drum1' | 'drum2' | 'drum3';

export type Door = { a: RoomId; b: RoomId | 'out'; at: P2; w: number; h: number; gate?: Gate };
export const DOORS: readonly Door[] = [
  { a: 'foyer', b: 'gallery', at: [3.8, 10.85], w: 1.5, h: 2.2 },
  { a: 'gallery', b: 'library', at: [6.4, 4.6], w: 1.5, h: 2.2 },
  { a: 'gallery', b: 'rotunda', at: [10.8, 6], w: 1.5, h: 2.3, gate: 'drum2' },
  { a: 'library', b: 'passage', at: [9.7, 1.4], w: 1.3, h: 2 , gate: 'bookcase' },
  { a: 'passage', b: 'rotunda', at: [14.2, 2.5], w: 1.5, h: 2.1, gate: 'drum3' },
  { a: 'rotunda', b: 'attic', at: [18.3, 6], w: 1.5, h: 2.3, gate: 'drum0' },
  { a: 'rotunda', b: 'boiler', at: [14.2, 9.9], w: 1.5, h: 2.3, gate: 'drum1' },
  { a: 'foyer', b: 'boiler', at: [8.5, 15.2], w: 1.5, h: 2.2 },
  { a: 'boiler', b: 'gap', at: [18.3, 15.6], w: 1.5, h: 2.2 },
  { a: 'attic', b: 'gap', at: [24, 9.05], w: 1.5, h: 2.2 },
  { a: 'gap', b: 'out', at: [25.34, 15.6], w: 2.3, h: 2.9 },
];
export const GREAT_DOOR = 10;

export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function inPoly(poly: readonly P2[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if (zi > z !== zj > z && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside; }
  return inside;
}
/** The nearest point to (x, z) on segment a–b: its parameter, position and distance. */
export function onSegment(x: number, z: number, a: P2, b: P2) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), px = a[0] + dx * t, pz = a[1] + dz * t;
  return { t, x: px, z: pz, d: Math.hypot(x - px, z - pz) };
}
/** A place on a room's wall: the edge it is on, its centre, the edge's direction and the normal pointing into the room. */
export type WallSpot = { edge: number; x: number; z: number; ux: number; uz: number; nx: number; nz: number; along: number; length: number };
export function wallSpot(room: Room, at: P2): WallSpot {
  let best: WallSpot | null = null, bestD = Infinity;
  room.poly.forEach((a, edge) => {
    const b = room.poly[(edge + 1) % room.poly.length], hit = onSegment(at[0], at[1], a, b); if (hit.d >= bestD) return;
    const length = dist(a, b), ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, inward = inPoly(room.poly, hit.x - uz * .05, hit.z + ux * .05) ? 1 : -1;
    bestD = hit.d; best = { edge, x: hit.x, z: hit.z, ux, uz, nx: -uz * inward, nz: ux * inward, along: hit.t * length, length };
  });
  return best!;
}
/** Wall `edge` of a room: where it starts, its direction, its length and the normal pointing into the room. */
export function wallFrame(room: Room, edge: number) {
  const a = room.poly[edge], b = room.poly[(edge + 1) % room.poly.length], length = dist(a, b), ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, inward = inPoly(room.poly, (a[0] + b[0]) / 2 - uz * .05, (a[1] + b[1]) / 2 + ux * .05) ? 1 : -1;
  return { x: a[0], z: a[1], ux, uz, nx: -uz * inward, nz: ux * inward, length };
}
/** Each doorway's opening on both of its rooms. The far side of the Great Door is a porch one and a half metres out. */
export const PORTALS: readonly { a: WallSpot; b: WallSpot; ya: number; yb: number }[] = DOORS.map(door => {
  const a = wallSpot(ROOM[door.a], door.at);
  if (door.b === 'out') return { a, b: { ...a, x: a.x - a.nx * 1.5, z: a.z - a.nz * 1.5, nx: -a.nx, nz: -a.nz, ux: -a.ux, uz: -a.uz }, ya: ROOM[door.a].y, yb: ROOM[door.a].y };
  return { a, b: wallSpot(ROOM[door.b], door.at), ya: ROOM[door.a].y, yb: ROOM[door.b].y };
});

export type Node = { id: string; room: RoomId; x: number; z: number; y: number };
const spot = (id: string, room: RoomId, x: number, z: number): Node => ({ id, room, x, z, y: ROOM[room].y });
export const NODES: readonly Node[] = [
  spot('f0', 'foyer', 3.3, 16.4), spot('f1', 'foyer', 3.8, 12.9), spot('f2', 'foyer', 6.3, 15.2),
  spot('g0', 'gallery', 3.8, 9.1), spot('g1', 'gallery', 3.9, 6.4), spot('g2', 'gallery', 6.4, 6.2), spot('g3', 'gallery', 9.6, 6.2),
  spot('l0', 'library', 6.4, 3.3), spot('l1', 'library', 2.8, 2.5), spot('l2', 'library', 8.1, 1.6),
  spot('p0', 'passage', 11.6, 1.4), spot('p1', 'passage', 14.2, 1.35),
  spot('rw', 'rotunda', 12.3, 6), spot('rn', 'rotunda', 14.2, 4.1), spot('re', 'rotunda', 16.1, 6), spot('rs', 'rotunda', 14.2, 7.9),
  spot('a0', 'attic', 20.7, 6), spot('a1', 'attic', 22.2, 2.9), spot('a2', 'attic', 24, 6.7),
  spot('b0', 'boiler', 14.2, 12.1), spot('b1', 'boiler', 10.7, 15.1), spot('b2', 'boiler', 16.2, 15.4), spot('b3', 'boiler', 10.9, 12.4),
  spot('w0', 'gap', 20, 15.6), spot('w1', 'gap', 20.1, 11.8), spot('x0', 'gap', 24.2, 15.6), spot('x1', 'gap', 24, 11.3),
];
export const nodeIndex = (id: string) => { const index = NODES.findIndex(node => node.id === id); if (index < 0) throw new Error(`No hop spot ${id}.`); return index; };
export const START = nodeIndex('f0'), EXIT = nodeIndex('x0');
/** Where a cog can lie: three of these are chosen each turn. */
export const COG_SPOTS: readonly number[] = ['l1', 'p0', 'b3', 'a1', 'w1'].map(nodeIndex);

export type Edge = { a: number; b: number; length: number; gate?: Gate; door?: number };
const link = (a: string, b: string, door?: number, gate?: Gate): Edge => { const from = nodeIndex(a), to = nodeIndex(b), g = gate ?? (door === undefined ? undefined : DOORS[door].gate); return { a: from, b: to, length: Math.hypot(NODES[from].x - NODES[to].x, NODES[from].z - NODES[to].z, NODES[from].y - NODES[to].y), ...(g ? { gate: g } : {}), ...(door === undefined ? {} : { door }) }; };
export const EDGES: readonly Edge[] = [
  link('f0', 'f1'), link('f0', 'f2'), link('f1', 'f2'),
  link('f1', 'g0', 0), link('g0', 'g1'), link('g1', 'g2'), link('g2', 'g3', undefined, 'trap'), link('g2', 'l0', 1), link('g3', 'rw', 2),
  link('l0', 'l1'), link('l0', 'l2'), link('l1', 'l2'), link('l2', 'p0', 3), link('p0', 'p1'), link('p1', 'rn', 4),
  link('rw', 'rn'), link('rn', 're'), link('re', 'rs'), link('rs', 'rw'), link('re', 'a0', 5), link('rs', 'b0', 6),
  link('a0', 'a1'), link('a1', 'a2'), link('a0', 'a2'), link('a2', 'x1', 9),
  link('f2', 'b1', 7), link('b0', 'b1'), link('b0', 'b2'), link('b0', 'b3'), link('b1', 'b3'), link('b1', 'b2'), link('b2', 'w0', 8),
  link('w0', 'w1'), link('w0', 'x0', undefined, 'bridge'), link('x0', 'x1'),
];
/** Where a trap's furniture stands beside each hop spot: an arm's length off, on solid floor, clear of walls, doorways and the hop lanes. */
export const PROP_SPOTS: readonly P2[] = NODES.map((node, index) => {
  const room = ROOM[node.room]; let best: P2 = [node.x, node.z], bestScore = -Infinity, found = -1;
  // A full step away if the room allows it, half a step in a narrow one.
  for (const [reach, clear] of [[.95, .55], [.7, .38]]) for (let i = 0; i < 16 && (reach > .9 || found < 0 || found === reach); i++) {
    const at: P2 = [node.x + Math.cos(i * Math.PI / 8) * reach, node.z + Math.sin(i * Math.PI / 8) * reach];
    const floor = (room.floors ?? [room.poly]).find(piece => inPoly(piece, at[0], at[1])); if (!floor) continue;
    const wall = Math.min(...floor.map((a, edge) => onSegment(at[0], at[1], a, floor[(edge + 1) % floor.length]).d)); if (wall < clear) continue;
    const doors = Math.min(...DOORS.filter(door => door.a === room.id || door.b === room.id).map(door => dist(door.at, at))), others = Math.min(...NODES.filter((_, other) => other !== index).map(other => dist([other.x, other.z], at)));
    const lanes = Math.min(...EDGES.filter(edge => edge.a === index || edge.b === index).map(edge => onSegment(at[0], at[1], [NODES[edge.a].x, NODES[edge.a].z], [NODES[edge.b].x, NODES[edge.b].z]).d));
    const score = Math.min(doors, 2) + Math.min(others, 1.5) + Math.min(lanes, .8) * 1.5 - wall * .4;
    if (score > bestScore) { bestScore = score; best = at; found = reach; }
  }
  return best;
});
const ADJACENT: readonly { to: number; edge: number }[][] = NODES.map((_, node) => EDGES.flatMap((edge, index) => edge.a === node ? [{ to: edge.b, edge: index }] : edge.b === node ? [{ to: edge.a, edge: index }] : []));
export const gateOpen = (gate: Gate | undefined, m: Machines) => !gate || (gate === 'bookcase' ? m.bookcase === 1 : gate === 'bridge' ? m.bridge === 1 : gate === 'trap' ? m.trap === 0 : m.drum !== Number(gate[4]));
export const edgeOpen = (edge: number, m: Machines) => gateOpen(EDGES[edge].gate, m);
export const doorOpen = (door: number, m: Machines) => gateOpen(DOORS[door].gate, m);
/** The spots one open edge away. */
export const nextTo = (node: number, m: Machines) => ADJACENT[node].filter(step => edgeOpen(step.edge, m)).map(step => step.to);
export const HOP_REACH = 8.2;
/**
 * Where the wearer may blink to from `node`: every spot one open edge away, and two edges away when the second step keeps
 * going the same way (so the target is in sight, not round a corner) or the whole hop stays inside one open room.
 * `range` 1 is a wearer stuck in goo.
 */
export function hops(node: number, m: Machines, range = 2): number[] {
  const first = nextTo(node, m), out = new Set(first), from = NODES[node];
  if (range > 1) for (const mid of first) for (const to of nextTo(mid, m)) {
    if (to === node || out.has(to)) continue;
    const via = NODES[mid], target = NODES[to], ax = via.x - from.x, az = via.z - from.z, bx = target.x - via.x, bz = target.z - via.z, straight = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz)) > .82;
    if ((straight || from.room === via.room && via.room === target.room && ROOM[from.room].open) && Math.hypot(target.x - from.x, target.z - from.z) <= HOP_REACH) out.add(to);
  }
  return [...out];
}
/** Walking distance in metres from `from` to every spot (Infinity where the machines cut it off), and the step before each. */
export function distances(from: number, m: Machines) {
  const metres = NODES.map(() => Infinity), before = NODES.map(() => -1), done = NODES.map(() => false); metres[from] = 0;
  for (;;) {
    let at = -1; for (let i = 0; i < metres.length; i++) if (!done[i] && metres[i] < Infinity && (at < 0 || metres[i] < metres[at])) at = i;
    if (at < 0) return { metres, before };
    done[at] = true;
    for (const step of ADJACENT[at]) if (edgeOpen(step.edge, m) && metres[at] + EDGES[step.edge].length < metres[step.to]) { metres[step.to] = metres[at] + EDGES[step.edge].length; before[step.to] = at; }
  }
}
/** The shortest walk between two spots, both ends included, or null. */
export function route(from: number, to: number, m: Machines): number[] | null {
  const { metres, before } = distances(from, m); if (metres[to] === Infinity) return null;
  const path = [to]; while (path[0] !== from) path.unshift(before[path[0]]); return path;
}
/** Can somebody standing on `from` see a thing at `at`? Same room, or within two open edges. Used for bonks. */
export function sees(from: number, at: number, m: Machines) {
  return NODES[from].room === NODES[at].room || nextTo(from, m).some(mid => mid === at || nextTo(mid, m).includes(at));
}
/** What the wearer still has to reach from `from`: every cog left and the Great Door. A layout is fair when this holds. */
export const solvable = (from: number, cogs: readonly number[], m: Machines) => { const { metres } = distances(from, m); return metres[EXIT] < Infinity && cogs.every(node => metres[node] < Infinity); };
/** Metres from `from` to the nearest thing the wearer needs next: a cog while any are left, then the Great Door. */
export function nextGoal(from: number, cogs: readonly number[], m: Machines): { node: number; metres: number } {
  const { metres } = distances(from, m), goals = cogs.length ? cogs : [EXIT];
  return goals.reduce((best, node) => metres[node] < best.metres ? { node, metres: metres[node] } : best, { node: goals[0], metres: Infinity });
}
export function random(seed: number) { let state = seed >>> 0 || 1; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
/** A turn's starting house: three cogs in three different rooms and the machines in a seeded, fair arrangement. */
export function arrange(seed: number): { cogs: number[]; machines: Machines } {
  const next = random(seed ^ 0x9e3779b9), spots = [...COG_SPOTS];
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const cogs = spots.slice(0, 3).sort((a, b) => a - b);
  for (;;) { const machines: Machines = { bookcase: next() < .5 ? 1 : 0, bridge: next() < .6 ? 1 : 0, drum: Math.floor(next() * 4) as Machines['drum'], trap: 0 }; if (solvable(START, cogs, machines)) return { cogs, machines }; }
}
/** The machines after one pull of a lever. */
export function pulled(m: Machines, id: MachineId): Machines { return id === 'drum' ? { ...m, drum: ((m.drum + 1) % 4) as Machines['drum'] } : { ...m, [id]: m[id] ? 0 : 1 }; }

/** A vent: a grille high on a wall that a gremlin peeks through. `node` is the hop spot it looks down on. */
export type Vent = { room: RoomId; x: number; z: number; nx: number; nz: number; y: number; node: number; duct: number };
export const VENT_HEIGHT = 1.85;
/** Duct junctions inside the walls and over the doorways, with the height the pipe runs at. */
const J: readonly P3[] = [
  [.35, 2.6, 13.6], [.5, 2.6, 10.85], [1.7, 2.6, 8.2], [1.9, 2.6, 4.65], [4.2, 2.6, .3], [5, 2.6, 4.6], [9.9, 2.6, 4.55], [10, 2.6, 3.2], [9.9, 2.6, .3], [12.8, 2.6, .2],
  [16.2, 2.6, .25], [17, 3.4, 3.2], [18.4, 2.6, 3.4], [18.5, 4.45, .3], [22.6, 4.45, .3], [25.9, 4.45, .3], [25.9, 4.45, 4.4], [25.9, 3.8, 9], [25.9, 3.8, 12.4], [18.5, 2.6, 9.2],
  [18.6, 2.6, 12.6], [12.2, 2.6, 10.2], [11.5, 2.6, 8.5], [7.9, 2.6, 8], [6.2, 2.6, 10.75], [.5, 2.6, 18.5], [4.85, 2.6, 18.5], [18.2, 2.6, 18.4],
];
const PIPES: readonly P2[] = [[0, 1], [1, 2], [2, 3], [3, 5], [5, 6], [6, 7], [7, 8], [4, 8], [8, 9], [9, 10], [10, 11], [10, 13], [13, 14], [14, 15], [15, 16], [16, 17], [17, 18], [11, 12], [12, 19], [19, 20], [19, 21], [21, 22], [22, 23], [23, 24], [24, 1], [24, 21], [0, 25], [25, 26], [26, 27], [27, 20]];
const vent = (room: RoomId, at: P2, duct: number): Vent => {
  const wall = wallSpot(ROOM[room], at), own = NODES.map((node, index) => ({ index, d: node.room === room ? Math.hypot(node.x - wall.x, node.z - wall.z) : Infinity })).sort((a, b) => a.d - b.d)[0].index;
  return { room, x: wall.x, z: wall.z, nx: wall.nx, nz: wall.nz, y: ROOM[room].y + VENT_HEIGHT, node: own, duct };
};
export const VENTS: readonly Vent[] = [
  vent('foyer', [.9, 13.6], 0), vent('foyer', [4.8, 17.9], 26), vent('gallery', [2.6, 8.2], 2), vent('gallery', [7.9, 7.4], 23), vent('library', [4.2, .8], 4), vent('library', [9.3, 3.2], 7), vent('passage', [12.8, .7], 9),
  vent('rotunda', [16.4, 3.8], 11), vent('rotunda', [12, 8.2], 22), vent('boiler', [12.2, 10.85], 21), vent('boiler', [17.8, 12.4], 20), vent('gap', [19.25, 13], 20), vent('gap', [25.3, 12.4], 18), vent('attic', [22.6, .9], 14), vent('attic', [25.3, 4.4], 16),
];
/** Every duct segment, for drawing: junction to junction, and each vent's drop from its junction. */
export const DUCTS: readonly { a: P3; b: P3 }[] = [...PIPES.map(([a, b]) => ({ a: J[a], b: J[b] })), ...VENTS.map(v => ({ a: J[v.duct], b: [v.x - v.nx * .3, v.y, v.z - v.nz * .3] as P3 }))];
const ductLength = (a: number, b: number) => Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]);
const crawls = new Map<number, { points: P3[]; lengths: number[]; total: number }>();
/** The way through the ducts from one vent to another, as a polyline with its running lengths. */
export function crawl(from: number, to: number) {
  const key = from * 64 + to, known = crawls.get(key); if (known) return known;
  const start = VENTS[from].duct, goal = VENTS[to].duct, metres = J.map(() => Infinity), before = J.map(() => -1), done = J.map(() => false); metres[start] = 0;
  for (;;) {
    let at = -1; for (let i = 0; i < J.length; i++) if (!done[i] && metres[i] < Infinity && (at < 0 || metres[i] < metres[at])) at = i;
    if (at < 0 || at === goal) break;
    done[at] = true;
    for (const [a, b] of PIPES) { const next = a === at ? b : b === at ? a : -1; if (next >= 0 && metres[at] + ductLength(at, next) < metres[next]) { metres[next] = metres[at] + ductLength(at, next); before[next] = at; } }
  }
  const junctions = [goal]; while (junctions[0] !== start) junctions.unshift(before[junctions[0]]);
  const mouth = (v: Vent): P3 => [v.x - v.nx * .3, v.y, v.z - v.nz * .3], points = from === to ? [mouth(VENTS[from])] : [mouth(VENTS[from]), ...junctions.map(index => J[index]), mouth(VENTS[to])], lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]));
  const made = { points, lengths, total: lengths[lengths.length - 1] }; crawls.set(key, made); return made;
}
/** Where a gremlin is `t` (0–1) of the way along a crawl, and the way it is heading. */
export function crawlAt(path: ReturnType<typeof crawl>, t: number, out: { x: number; y: number; z: number; yaw: number }) {
  const want = Math.max(0, Math.min(1, t)) * path.total; let i = 1; while (i < path.points.length - 1 && path.lengths[i] < want) i++;
  const a = path.points[Math.max(0, i - 1)], b = path.points[Math.min(path.points.length - 1, i)], span = path.lengths[i] - path.lengths[i - 1] || 1, k = path.points.length > 1 ? (want - path.lengths[i - 1]) / span : 0;
  out.x = a[0] + (b[0] - a[0]) * k; out.y = a[1] + (b[1] - a[1]) * k; out.z = a[2] + (b[2] - a[2]) * k; out.yaw = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])); return out;
}
/** The vent nearest a point on the plan (a tap on the phone's map). */
export const ventNear = (x: number, z: number) => VENTS.reduce((best, v, index) => Math.hypot(v.x - x, v.z - z) < Math.hypot(VENTS[best].x - x, VENTS[best].z - z) ? index : best, 0);
/** A machine's lever can be pulled from any vent in one of its rooms. */
export const machineAt = (ventIndex: number): MachineId | null => MACHINE_IDS.find(id => MACHINES[id].rooms.includes(VENTS[ventIndex].room)) ?? null;

/** How far from the line between two hop spots a wind-up bug may stray. */
export const BUG_LANE = .75;
/**
 * Keep a point on the floor a bug can drive on: within `BUG_LANE` of an open edge. Returns the point pulled back into the
 * lane, with the floor height there. A bug that is nowhere near a lane (its edge just closed) is put on the nearest one.
 */
export function onLane(x: number, z: number, m: Machines, out: { x: number; y: number; z: number }) {
  let bestD = Infinity, bx = x, bz = z, by = 0;
  for (let index = 0; index < EDGES.length; index++) {
    if (!edgeOpen(index, m)) continue;
    const a = NODES[EDGES[index].a], b = NODES[EDGES[index].b], hit = onSegment(x, z, [a.x, a.z], [b.x, b.z]);
    if (hit.d < bestD) { bestD = hit.d; bx = hit.x; bz = hit.z; by = a.y + (b.y - a.y) * Math.max(0, Math.min(1, (hit.t - .3) / .4)); }
  }
  const pull = bestD > BUG_LANE ? BUG_LANE / bestD : 1; out.x = bx + (x - bx) * pull; out.z = bz + (z - bz) * pull; out.y = by; return out;
}
/** Heading in radians (0 looks north, down −z; positive turns left, to the west) from one plan point to another. */
export const headingTo = (fromX: number, fromZ: number, toX: number, toZ: number) => Math.atan2(-(toX - fromX), -(toZ - fromZ));
