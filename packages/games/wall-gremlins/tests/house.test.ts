import assert from 'node:assert/strict';
import test from 'node:test';
import { COG_SPOTS, DOORS, EDGES, EXIT, HOP_REACH, MACHINE_IDS, NODES, PLAN, PROP_SPOTS, ROOM, ROOMS, START, VENTS, arrange, crawl, crawlAt, distances, hops, inPoly, machineAt, nextTo, onLane, pulled, route, sees, solvable, type Machines } from '../src/house';

const every: Machines[] = [];
for (const bookcase of [0, 1] as const) for (const bridge of [0, 1] as const) for (const drum of [0, 1, 2, 3] as const) for (const trap of [0, 1] as const) every.push({ bookcase, bridge, drum, trap });
const open: Machines = { bookcase: 1, bridge: 1, drum: 0, trap: 0 };

test('the plan: eight rooms of different shapes and heights, every hop spot on solid floor inside its room', () => {
  assert.equal(ROOMS.length, 8); assert(new Set(ROOMS.map(room => room.h)).size >= 6, 'ceilings differ'); assert(new Set(ROOMS.map(room => room.y)).size >= 3, 'floors differ');
  assert(ROOMS.some(room => room.poly.length >= 12), 'a round room'); assert(ROOMS.some(room => room.poly.length === 8), 'an L-shaped room');
  for (const node of NODES) {
    const room = ROOM[node.room]; assert(inPoly(room.poly, node.x, node.z), `${node.id} is inside the ${room.name}`); assert.equal(node.y, room.y);
    if (room.floors) assert(room.floors.some(floor => inPoly(floor, node.x, node.z)), `${node.id} stands on a floor piece, not over a pit`);
    assert(node.x > PLAN.x0 && node.x < PLAN.x1 && node.z > PLAN.z0 && node.z < PLAN.z1);
  }
  for (const [index, spot] of PROP_SPOTS.entries()) assert(inPoly(ROOM[NODES[index].room].poly, spot[0], spot[1]), `the furniture for ${NODES[index].id} is in its room`);
  assert.equal(new Set(NODES.map(node => node.id)).size, NODES.length); assert(COG_SPOTS.length >= 4 && !COG_SPOTS.includes(START) && !COG_SPOTS.includes(EXIT));
});
test('the graph: edges are mutual, doors join the rooms they say, and every spot is reachable with the machines open', () => {
  for (const [index] of NODES.entries()) for (const to of nextTo(index, open)) assert(nextTo(to, open).includes(index));
  for (const edge of EDGES) { const a = NODES[edge.a], b = NODES[edge.b]; assert(Math.abs(edge.length - Math.hypot(a.x - b.x, a.z - b.z)) < 3, 'an edge is about as long as the walk'); if (edge.door !== undefined) assert.deepEqual([DOORS[edge.door].a, DOORS[edge.door].b].sort(), [a.room, b.room].sort()); else assert.equal(a.room, b.room); }
  const { metres } = distances(START, open); assert(metres.every(value => value < Infinity)); assert.deepEqual(route(START, START, open), [START]); assert.equal(route(START, EXIT, open)![0], START);
  // There is a choice of routes: closing any one machine still leaves the Great Door reachable some other way, or by that machine's other setting.
  assert(every.filter(machines => solvable(START, COG_SPOTS.slice(0, 3), machines)).length >= 8); assert(every.some(machines => !solvable(START, [], machines)), 'some settings do cut the house in two: the server guard matters');
});
test('blinks: one or two spots, never round a corner out of sight, never further than the reach', () => {
  for (const machines of every) for (const [index, node] of NODES.entries()) {
    const one = hops(index, machines, 1), two = hops(index, machines);
    assert.deepEqual([...one].sort(), [...nextTo(index, machines)].sort()); assert(one.every(to => two.includes(to))); assert(!two.includes(index));
    for (const to of two) { assert(Math.hypot(NODES[to].x - node.x, NODES[to].z - node.z) <= HOP_REACH); assert(sees(index, to, machines)); }
  }
});
test('every arrangement is fair: three cogs away from the start, all reachable, and never the same house twice running', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 300; seed++) {
    const { cogs, machines } = arrange(seed); seen.add(JSON.stringify([cogs, machines]));
    assert.equal(new Set(cogs).size, 3); assert(cogs.every(node => COG_SPOTS.includes(node))); assert(solvable(START, cogs, machines), `seed ${seed}`);
    assert.deepEqual(arrange(seed), { cogs, machines }, 'the same seed is the same house');
  }
  assert(seen.size > 40, `${seen.size} different houses in 300 seeds`);
  for (const id of MACHINE_IDS) { const once = pulled(open, id); assert.notDeepEqual(once, open); let turned = open; for (let i = 0; i < 4; i++) turned = pulled(turned, id); assert.deepEqual(turned, open); }
});
test('vents and ducts: every room has a vent, a gremlin can crawl from any vent to any other, and four rooms hold a machine', () => {
  for (const room of ROOMS) assert(VENTS.some(vent => vent.room === room.id), `${room.name} has a vent`);
  for (const vent of VENTS) { assert.equal(NODES[vent.node].room, vent.room); assert(inPoly(ROOM[vent.room].poly, vent.x + vent.nx * .3, vent.z + vent.nz * .3), 'a vent faces into its room'); }
  const at = { x: 0, y: 0, z: 0, yaw: 0 };
  for (const [from] of VENTS.entries()) for (const [to, vent] of VENTS.entries()) {
    if (from === to) continue; const path = crawl(from, to); assert(path.total > 0 && path.total < 90, `${from} to ${to}: ${path.total} m`);
    crawlAt(path, 1, at); assert(Math.hypot(at.x - vent.x, at.z - vent.z) < .6, 'the crawl ends behind its grille'); crawlAt(path, 0, at); assert(Math.hypot(at.x - VENTS[from].x, at.z - VENTS[from].z) < .6);
  }
  assert.deepEqual([...new Set(VENTS.map((_, index) => machineAt(index)).filter(Boolean))].sort(), [...MACHINE_IDS].sort());
});
test('a clatterbug is kept to the lanes between hop spots, and off a raised drawbridge', () => {
  const out = { x: 0, y: 0, z: 0 };
  for (const node of NODES) { onLane(node.x, node.z, open, out); assert(Math.hypot(out.x - node.x, out.z - node.z) < .01); assert.equal(out.y, node.y); }
  onLane(-5, -5, open, out); assert(NODES.some(node => Math.hypot(node.x - out.x, node.z - out.z) < 6), 'a point off the plan is pulled back onto a lane');
  const west = NODES.findIndex(node => node.id === 'w0'), east = NODES.findIndex(node => node.id === 'x0'), up: Machines = { ...open, bridge: 0 };
  onLane((NODES[west].x + NODES[east].x) / 2, NODES[west].z, open, out); const across = out.x; onLane((NODES[west].x + NODES[east].x) / 2, NODES[west].z, up, out);
  assert(Math.abs(across - (NODES[west].x + NODES[east].x) / 2) < .1, 'with the bridge down it may cross'); assert(!nextTo(west, up).includes(east));
});
