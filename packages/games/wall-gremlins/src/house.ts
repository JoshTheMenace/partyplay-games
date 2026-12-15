/**
 * What a house is, for every house Wall Gremlins is played in. Pure data and geometry shared by the server (rules, computer
 * gremlins), the 3D world and the phones' plan. Plan coordinates are metres, x east and z south; y is up. Nothing here is
 * secret: every seat downloads it. The houses themselves are in `houses/`.
 *
 * A house is rooms on a few floor levels joined by doorways. The wearer blinks between hop spots (`nodes`) along `edges`;
 * machines open and close some of those edges. Gremlins live in the heating ducts and look into the rooms through `vents`.
 */
export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];
export type Room = {
  id: string; name: string; poly: readonly P2[];
  /** Floor height and ceiling height above it. */
  y: number; h: number;
  /** Floor pieces where the floor is not the whole polygon (a trapdoor, a chasm). */
  floors?: readonly (readonly P2[])[];
  /** Every hop spot can see every other: two-step hops need no straight line. */
  open?: boolean;
  /** The room's colour on the plan and in its wallpaper. */
  tone: string;
};
/** How a machine moves, which is all the renderer needs to know about it. */
export type MachineKind = 'iris' | 'swing' | 'rise' | 'bridge' | 'hatch' | 'drum' | 'turntable' | 'sluice';
export type Machine = {
  id: string; name: string; verb: string; kind: MachineKind;
  /** A lever can be pulled from any vent in one of these rooms. */
  rooms: readonly string[]; at: P2;
  /** How many positions it has, and how likely each is at the start of a turn. */
  states: number; deal: readonly number[];
  /** The doorway a `swing` or `rise` covers; the pit a `hatch` or `sluice` covers; the two banks a `bridge` joins; a `drum` or `turntable`'s radius and the heading (degrees, 0 east, 90 south) of each state. */
  door?: number; pit?: number; from?: P2; to?: P2; r?: number; angles?: readonly number[];
  /** It sweeps the floor of its rooms as it moves, so it cannot be worked while the wearer stands in one of them. */
  clear?: boolean;
};
/** The machine positions of a house, one number per machine. */
export type Machines = readonly number[];
/** An edge or doorway that a machine shuts: `'bridge=0'` is shut while the bridge is in position 0, `'drum=2'` while the drum is in 2. */
export type Gate = { m: number; shut: readonly number[] };
export type Door = { a: string; b: string; at: P2; w: number; h: number; gate?: Gate };
export type Node = { id: string; room: string; x: number; z: number; y: number };
export type Edge = { a: number; b: number; length: number; gate?: Gate; door?: number };
/** A hole in a floor: the room it is in, its corners, how deep, and the colour that glows at the bottom. */
export type Pit = { room: string; poly: readonly P2[]; depth: number; glow?: string; water?: boolean };
/** A lamp that exists only at build time: its light is baked into the vertices of its own room. `glow` draws a halo there. */
export type Lamp = { room: string; at: P3; color: string; power: number; reach: number; glow?: number };
/** How a room is papered: wall and dado material and tint, the height of the rail, the floor, the ceiling, shelves of books up to a height. */
export type Look = { wall: string; wallTint: string; dado: string; dadoTint: string; rail: number; floor: string; floorTint: string; ceiling: string; books?: number; ambient: string };
/** A vent: a grille high on a wall that a gremlin peeks through. `node` is the hop spot it looks down on. */
export type Vent = { room: string; x: number; z: number; nx: number; nz: number; y: number; node: number; duct: number };
export type WallSpot = { edge: number; x: number; z: number; ux: number; uz: number; nx: number; nz: number; along: number; length: number };

export type HouseDef = {
  id: string; name: string; blurb: string;
  rooms: readonly Room[]; looks: Record<string, Look>; lamps: readonly Lamp[];
  machines: readonly Machine[]; pits: readonly Pit[];
  /** `[a, b, x, z, width, height, gate?]`; `b` is `'out'` for the Great Door. */
  doors: readonly (readonly [string, string, number, number, number, number, string?])[];
  /** `[id, room, x, z]`. */
  nodes: readonly (readonly [string, string, number, number])[];
  start: string; exit: string; cogSpots: readonly string[];
  /** `[a, b, door?, gate?]`: an edge through a doorway takes the doorway's gate. */
  edges: readonly (readonly [string, string, number?, string?])[];
  /** Duct junctions, the pipes between them, and the vents as `[room, x, z, junction?]` (the nearest junction when left out). */
  junctions: readonly P3[]; pipes: readonly P2[]; vents: readonly (readonly [string, number, number, number?])[];
};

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
export function random(seed: number) { let state = seed >>> 0 || 1; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
export const HOP_REACH = 8.2, VENT_HEIGHT = 1.85, COGS = 3;
/** How far from the line between two hop spots a wind-up bug may stray. */
export const BUG_LANE = .75;
/** Heading in radians (0 looks north, down −z; positive turns left, to the west) from one plan point to another. */
export const headingTo = (fromX: number, fromZ: number, toX: number, toZ: number) => Math.atan2(-(toX - fromX), -(toZ - fromZ));
type Crawl = { points: P3[]; lengths: number[]; total: number };
/** Where a gremlin is `t` (0–1) of the way along a crawl, and the way it is heading. */
export function crawlAt(path: Crawl, t: number, out: { x: number; y: number; z: number; yaw: number }) {
  const want = Math.max(0, Math.min(1, t)) * path.total; let i = 1; while (i < path.points.length - 1 && path.lengths[i] < want) i++;
  const a = path.points[Math.max(0, i - 1)], b = path.points[Math.min(path.points.length - 1, i)], span = path.lengths[i] - path.lengths[i - 1] || 1, k = path.points.length > 1 ? (want - path.lengths[i - 1]) / span : 0;
  out.x = a[0] + (b[0] - a[0]) * k; out.y = a[1] + (b[1] - a[1]) * k; out.z = a[2] + (b[2] - a[2]) * k; out.yaw = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])); return out;
}

/** Turn a house's definition into everything the rules and the renderer ask of it. */
export function buildHouse(def: HouseDef, index: number) {
  const rooms = def.rooms, room = Object.fromEntries(rooms.map(item => [item.id, item])) as Record<string, Room>, machines = def.machines;
  const gate = (text?: string): Gate | undefined => { if (!text) return undefined; const [id, states] = text.split('='), m = machines.findIndex(machine => machine.id === id); if (m < 0) throw new Error(`${def.id}: no machine ${id}.`); return { m, shut: states.split(',').map(Number) }; };
  const doors: Door[] = def.doors.map(([a, b, x, z, w, h, g]) => ({ a, b, at: [x, z], w, h, ...(g ? { gate: gate(g) } : {}) })), greatDoor = doors.findIndex(door => door.b === 'out');
  /** Each doorway's opening on both of its rooms. The far side of the Great Door is a porch one and a half metres out. */
  const portals = doors.map(door => {
    const a = wallSpot(room[door.a], door.at);
    if (door.b === 'out') return { a, b: { ...a, x: a.x - a.nx * 1.5, z: a.z - a.nz * 1.5, nx: -a.nx, nz: -a.nz, ux: -a.ux, uz: -a.uz }, ya: room[door.a].y, yb: room[door.a].y };
    return { a, b: wallSpot(room[door.b], door.at), ya: room[door.a].y, yb: room[door.b].y };
  });
  const nodes: Node[] = def.nodes.map(([id, at, x, z]) => ({ id, room: at, x, z, y: room[at].y }));
  const nodeIndex = (id: string) => { const found = nodes.findIndex(node => node.id === id); if (found < 0) throw new Error(`${def.id}: no hop spot ${id}.`); return found; };
  const start = nodeIndex(def.start), exit = nodeIndex(def.exit), cogSpots = def.cogSpots.map(nodeIndex);
  const edges: Edge[] = def.edges.map(([a, b, door, g]) => { const from = nodeIndex(a), to = nodeIndex(b), shut = gate(g) ?? (door === undefined ? undefined : doors[door].gate); return { a: from, b: to, length: Math.hypot(nodes[from].x - nodes[to].x, nodes[from].z - nodes[to].z, nodes[from].y - nodes[to].y), ...(shut ? { gate: shut } : {}), ...(door === undefined ? {} : { door }) }; });
  const adjacent = nodes.map((_, node) => edges.flatMap((edge, at) => edge.a === node ? [{ to: edge.b, edge: at }] : edge.b === node ? [{ to: edge.a, edge: at }] : []));
  /** Where a trap's furniture stands beside each hop spot: an arm's length off, on solid floor, clear of walls, doorways and the hop lanes. */
  const propSpots: P2[] = nodes.map((node, at) => {
    const home = room[node.room]; let best: P2 = [node.x, node.z], bestScore = -Infinity, found = -1;
    // A full step away if the room allows it, half a step in a narrow one.
    for (const [reach, clear] of [[.95, .55], [.7, .38]]) for (let i = 0; i < 16 && (reach > .9 || found < 0 || found === reach); i++) {
      const spot: P2 = [node.x + Math.cos(i * Math.PI / 8) * reach, node.z + Math.sin(i * Math.PI / 8) * reach];
      const floor = (home.floors ?? [home.poly]).find(piece => inPoly(piece, spot[0], spot[1])); if (!floor) continue;
      const wall = Math.min(...floor.map((a, edge) => onSegment(spot[0], spot[1], a, floor[(edge + 1) % floor.length]).d)); if (wall < clear) continue;
      const doorways = Math.min(...doors.filter(door => door.a === home.id || door.b === home.id).map(door => dist(door.at, spot))), others = Math.min(...nodes.filter((_, other) => other !== at).map(other => dist([other.x, other.z], spot)));
      const lanes = Math.min(...edges.filter(edge => edge.a === at || edge.b === at).map(edge => onSegment(spot[0], spot[1], [nodes[edge.a].x, nodes[edge.a].z], [nodes[edge.b].x, nodes[edge.b].z]).d));
      const score = Math.min(doorways, 2) + Math.min(others, 1.5) + Math.min(lanes, .8) * 1.5 - wall * .4;
      if (score > bestScore) { bestScore = score; best = spot; found = reach; }
    }
    return best;
  });
  const gateOpen = (shut: Gate | undefined, m: Machines) => !shut || !shut.shut.includes(m[shut.m]);
  const edgeOpen = (edge: number, m: Machines) => gateOpen(edges[edge].gate, m), doorOpen = (door: number, m: Machines) => gateOpen(doors[door].gate, m);
  /** The spots one open edge away. */
  const nextTo = (node: number, m: Machines) => adjacent[node].filter(step => edgeOpen(step.edge, m)).map(step => step.to);
  /**
   * Where the wearer may blink to from `node`: every spot one open edge away, and two edges away when the second step keeps
   * going the same way (so the target is in sight, not round a corner) or the whole hop stays inside one open room.
   * `range` 1 is a wearer stuck in goo.
   */
  function hops(node: number, m: Machines, range = 2, reach = HOP_REACH): number[] {
    const first = nextTo(node, m), out = new Set(first), from = nodes[node];
    if (range > 1) for (const mid of first) for (const to of nextTo(mid, m)) {
      if (to === node || out.has(to)) continue;
      const via = nodes[mid], target = nodes[to], ax = via.x - from.x, az = via.z - from.z, bx = target.x - via.x, bz = target.z - via.z, straight = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz)) > .82;
      if ((straight || from.room === via.room && via.room === target.room && room[from.room].open) && Math.hypot(target.x - from.x, target.z - from.z) <= reach) out.add(to);
    }
    return [...out];
  }
  /** Walking distance in metres from `from` to every spot (Infinity where the machines cut it off), and the step before each. */
  function distances(from: number, m: Machines) {
    const metres = nodes.map(() => Infinity), before = nodes.map(() => -1), done = nodes.map(() => false); metres[from] = 0;
    for (;;) {
      let at = -1; for (let i = 0; i < metres.length; i++) if (!done[i] && metres[i] < Infinity && (at < 0 || metres[i] < metres[at])) at = i;
      if (at < 0) return { metres, before };
      done[at] = true;
      for (const step of adjacent[at]) if (edgeOpen(step.edge, m) && metres[at] + edges[step.edge].length < metres[step.to]) { metres[step.to] = metres[at] + edges[step.edge].length; before[step.to] = at; }
    }
  }
  /** The shortest walk between two spots, both ends included, or null. */
  function route(from: number, to: number, m: Machines): number[] | null {
    const { metres, before } = distances(from, m); if (metres[to] === Infinity) return null;
    const path = [to]; while (path[0] !== from) path.unshift(before[path[0]]); return path;
  }
  /** Can somebody standing on `from` see a thing at `at`? Same room, or within two open edges. Used for bonks. */
  const sees = (from: number, at: number, m: Machines) => nodes[from].room === nodes[at].room || nextTo(from, m).some(mid => mid === at || nextTo(mid, m).includes(at));
  /** What the wearer still has to reach from `from`: every cog left and the Great Door. A layout is fair when this holds. */
  const solvable = (from: number, cogs: readonly number[], m: Machines) => { const { metres } = distances(from, m); return metres[exit] < Infinity && cogs.every(node => metres[node] < Infinity); };
  /** Metres from `from` to the nearest thing the wearer needs next: a cog while any are left, then the Great Door. */
  function nextGoal(from: number, cogs: readonly number[], m: Machines): { node: number; metres: number } {
    const { metres } = distances(from, m), goals = cogs.length ? cogs : [exit];
    return goals.reduce((best, node) => metres[node] < best.metres ? { node, metres: metres[node] } : best, { node: goals[0], metres: Infinity });
  }
  /** A turn's starting house: three cogs in three different rooms and the machines in a seeded, fair arrangement. */
  function arrange(seed: number): { cogs: number[]; machines: number[] } {
    const next = random(seed ^ 0x9e3779b9), spots = [...cogSpots];
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const cogs = spots.slice(0, COGS).sort((a, b) => a - b);
    for (;;) {
      const dealt = machines.map(machine => { let roll = next() * machine.deal.reduce((sum, weight) => sum + weight, 0), state = 0; while (state < machine.states - 1 && (roll -= machine.deal[state]) >= 0) state++; return state; });
      if (solvable(start, cogs, dealt)) return { cogs, machines: dealt };
    }
  }
  /** The machines after one pull of a lever. */
  const pulled = (m: Machines, machine: number): number[] => m.map((state, at) => at === machine ? (state + 1) % machines[machine].states : state);

  const J = def.junctions, mouth = (v: Vent): P3 => [v.x - v.nx * .3, v.y, v.z - v.nz * .3];
  const vents: Vent[] = def.vents.map(([at, x, z, duct]) => {
    const wall = wallSpot(room[at], [x, z]), own = nodes.map((node, i) => ({ i, d: node.room === at ? Math.hypot(node.x - wall.x, node.z - wall.z) : Infinity })).sort((a, b) => a.d - b.d)[0].i, y = room[at].y + VENT_HEIGHT;
    const nearest = J.reduce((best, point, i) => Math.hypot(point[0] - wall.x + wall.nx * .4, point[2] - wall.z + wall.nz * .4) < Math.hypot(J[best][0] - wall.x + wall.nx * .4, J[best][2] - wall.z + wall.nz * .4) ? i : best, 0);
    return { room: at, x: wall.x, z: wall.z, nx: wall.nx, nz: wall.nz, y, node: own, duct: duct ?? nearest };
  });
  /** Every duct segment, for drawing: junction to junction, and each vent's drop from its junction. */
  const ducts: { a: P3; b: P3 }[] = [...def.pipes.map(([a, b]) => ({ a: J[a], b: J[b] })), ...vents.map(v => ({ a: J[v.duct], b: mouth(v) }))];
  const ductLength = (a: number, b: number) => Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]), crawls = new Map<number, Crawl>();
  /** The way through the ducts from one vent to another, as a polyline with its running lengths. */
  function crawl(from: number, to: number): Crawl {
    const key = from * 64 + to, known = crawls.get(key); if (known) return known;
    const first = vents[from].duct, goal = vents[to].duct, metres = J.map(() => Infinity), before = J.map(() => -1), done = J.map(() => false); metres[first] = 0;
    for (;;) {
      let at = -1; for (let i = 0; i < J.length; i++) if (!done[i] && metres[i] < Infinity && (at < 0 || metres[i] < metres[at])) at = i;
      if (at < 0 || at === goal) break;
      done[at] = true;
      for (const [a, b] of def.pipes) { const next = a === at ? b : b === at ? a : -1; if (next >= 0 && metres[at] + ductLength(at, next) < metres[next]) { metres[next] = metres[at] + ductLength(at, next); before[next] = at; } }
    }
    if (metres[goal] === Infinity) throw new Error(`${def.id}: no duct from vent ${from} to vent ${to}.`);
    const through = [goal]; while (through[0] !== first) through.unshift(before[through[0]]);
    const points = from === to ? [mouth(vents[from])] : [mouth(vents[from]), ...through.map(at => J[at]), mouth(vents[to])], lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]));
    const made = { points, lengths, total: lengths[lengths.length - 1] }; crawls.set(key, made); return made;
  }
  /** A direct hit wins. Otherwise snap to a vent in the tapped room, even on a large room's label. */
  const ventNear = (x: number, z: number) => {
    const home = rooms.find(item => inPoly(item.poly, x, z));
    let nearest = -1, distance = 2.6, local = -1, localDistance = Infinity;
    vents.forEach((v, i) => {
      const d = Math.hypot(v.x - v.nx * .25 - x, v.z - v.nz * .25 - z);
      if (d < distance) { nearest = i; distance = d; }
      if (v.room === home?.id && d < localDistance) { local = i; localDistance = d; }
    });
    return distance <= .55 || local < 0 ? nearest : local;
  };
  /** The machine whose lever can be pulled from this vent, or -1. */
  const machineAt = (vent: number) => machines.findIndex(machine => machine.rooms.includes(vents[vent].room));
  /**
   * Keep a point on the floor a bug can drive on: within `BUG_LANE` of an open edge. Returns the point pulled back into the
   * lane, with the floor height there. A bug that is nowhere near a lane (its edge just closed) is put on the nearest one.
   */
  function onLane(x: number, z: number, m: Machines, out: { x: number; y: number; z: number }) {
    let bestD = Infinity, bx = x, bz = z, by = 0;
    for (let at = 0; at < edges.length; at++) {
      if (!edgeOpen(at, m)) continue;
      const a = nodes[edges[at].a], b = nodes[edges[at].b], hit = onSegment(x, z, [a.x, a.z], [b.x, b.z]);
      if (hit.d < bestD) { bestD = hit.d; bx = hit.x; bz = hit.z; by = a.y + (b.y - a.y) * Math.max(0, Math.min(1, (hit.t - .3) / .4)); }
    }
    const pull = bestD > BUG_LANE ? BUG_LANE / bestD : 1; out.x = bx + (x - bx) * pull; out.z = bz + (z - bz) * pull; out.y = by; return out;
  }
  const xs = rooms.flatMap(item => item.poly.map(p => p[0])), zs = rooms.flatMap(item => item.poly.map(p => p[1]));
  const plan = { x0: Math.min(...xs) - 1.4, z0: Math.min(...zs) - 1.3, x1: Math.max(...xs) + 1.4, z1: Math.max(...zs) + 1.1 };
  return {
    index, id: def.id, name: def.name, blurb: def.blurb, rooms, room, looks: def.looks, lamps: def.lamps, machines, pits: def.pits, doors, greatDoor, portals, nodes, nodeIndex, start, exit, cogSpots, edges, propSpots, plan,
    vents, ducts, gateOpen, edgeOpen, doorOpen, nextTo, hops, distances, route, sees, solvable, nextGoal, arrange, pulled, crawl, ventNear, machineAt, onLane,
  };
}
export type House = ReturnType<typeof buildHouse>;
