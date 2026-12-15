import assert from 'node:assert/strict';
import test from 'node:test';
import { COGS, HOP_REACH, crawlAt, inPoly, onSegment, type House, type Machines } from '../src/house';
import { HOUSES } from '../src/houses/index';

/** Every position the machines of a house can be in. */
const settings = (house: House): number[][] => house.machines.reduce<number[][]>((all, machine) => all.flatMap(states => Array.from({ length: machine.states }, (_, state) => [...states, state])), [[]]);
/** Every choice of three cog spots. */
const triples = (house: House) => house.cogSpots.flatMap((a, i) => house.cogSpots.slice(i + 1).flatMap((b, j) => house.cogSpots.slice(i + j + 2).map(c => [a, b, c].sort((p, q) => p - q))));
const dealt = (house: House, machines: Machines) => machines.every((state, at) => house.machines[at].deal[state] > 0);
const each = (name: string, check: (house: House) => void) => { for (const house of HOUSES) test(`${house.name}: ${name}`, () => check(house)); };

each('tapping any room label chooses its own vent and each dot remains directly selectable', house => {
  for (const room of house.rooms) {
    const nodes = house.nodes.filter(n => n.room === room.id);
    const x = nodes.reduce((sum, n) => sum + n.x, 0) / nodes.length, z = nodes.reduce((sum, n) => sum + n.z, 0) / nodes.length;
    assert.equal(house.vents[house.ventNear(x, z)]?.room, room.id, room.name);
  }
  house.vents.forEach((v, i) => assert.equal(house.ventNear(v.x - v.nx * .25, v.z - v.nz * .25), i));
  assert.equal(house.ventNear(house.plan.x0 - 4, house.plan.z1 + 4), -1);
});

test('there is more than one house, each with its own rooms and its own machines', () => {
  assert(HOUSES.length >= 2); assert.equal(new Set(HOUSES.map(house => house.id)).size, HOUSES.length); assert.deepEqual(HOUSES.map(house => house.index), HOUSES.map((_, at) => at));
  const kinds = HOUSES.map(house => house.machines.map(machine => machine.kind).sort().join()); assert.equal(new Set(kinds).size, HOUSES.length, 'no two houses have the same set of machines');
  for (const house of HOUSES) assert(house.machines.some(machine => !HOUSES.filter(other => other !== house).some(other => other.machines.some(theirs => theirs.kind === machine.kind))), `${house.name} has a machine no other house has`);
});
each('the plan: rooms of different heights, every hop spot on solid floor inside its room', house => {
  const { rooms, room, nodes, plan } = house;
  assert(rooms.length >= 7); assert(new Set(rooms.map(item => item.h)).size >= 4, 'ceilings differ'); assert(new Set(rooms.map(item => item.y)).size >= 3, 'floors differ');
  for (const node of nodes) {
    const home = room[node.room]; assert(inPoly(home.poly, node.x, node.z), `${node.id} is inside the ${home.name}`); assert.equal(node.y, home.y);
    if (home.floors) assert(home.floors.some(floor => inPoly(floor, node.x, node.z)), `${node.id} stands on a floor piece, not over a pit`);
    assert(node.x > plan.x0 && node.x < plan.x1 && node.z > plan.z0 && node.z < plan.z1);
    for (const pit of house.pits) assert(!inPoly(pit.poly, node.x, node.z), `${node.id} is not over a pit`);
  }
  for (const [at, spot] of house.propSpots.entries()) { const home = room[nodes[at].room]; assert((home.floors ?? [home.poly]).some(floor => inPoly(floor, spot[0], spot[1])), `the furniture for ${nodes[at].id} stands on its room's floor`); }
  assert.equal(new Set(nodes.map(node => node.id)).size, nodes.length);
  // Five places a cog can be, in five rooms, none of them where the wearer starts or leaves.
  assert(house.cogSpots.length >= 5 && !house.cogSpots.includes(house.start) && !house.cogSpots.includes(house.exit)); assert.equal(new Set(house.cogSpots.map(spot => nodes[spot].room)).size, house.cogSpots.length);
  // A doorway is on a wall of both of its rooms, and its two sides face each other.
  for (const [at, door] of house.doors.entries()) { const portal = house.portals[at]; assert(Math.hypot(portal.a.x - door.at[0], portal.a.z - door.at[1]) < 1.3 && Math.hypot(portal.b.x - door.at[0], portal.b.z - door.at[1]) < 1.6, `door ${at} is on its walls`); assert(portal.a.nx * portal.b.nx + portal.a.nz * portal.b.nz < -.9, `door ${at}'s sides face each other`); assert(portal.a.along > door.w / 2 && portal.a.along < portal.a.length - door.w / 2, `door ${at} fits in its wall`); }
  assert(house.greatDoor >= 0 && house.doors.filter(door => door.b === 'out').length === 1 && house.doors[house.greatDoor].a === nodes[house.exit].room);
});
each('the graph: edges are mutual, doors join the rooms they say, every spot can be reached, and some settings cut the house in two', house => {
  const { nodes, edges, doors } = house, every = settings(house);
  for (const machines of every) for (const [at] of nodes.entries()) for (const to of house.nextTo(at, machines)) assert(house.nextTo(to, machines).includes(at));
  for (const edge of edges) { const a = nodes[edge.a], b = nodes[edge.b]; assert(edge.length < HOP_REACH, `${a.id}–${b.id} is one hop`); if (edge.door !== undefined) assert.deepEqual([doors[edge.door].a, doors[edge.door].b].sort(), [a.room, b.room].sort()); else assert.equal(a.room, b.room); }
  for (const [at, node] of nodes.entries()) assert(every.some(machines => house.distances(house.start, machines).metres[at] < Infinity), `${node.id} can be reached`);
  assert.deepEqual(house.route(house.start, house.start, every[0]), [house.start]);
  const fair = every.filter(machines => house.solvable(house.start, house.cogSpots, machines)).length; assert(fair >= 4 && fair < every.length, `${fair} of ${every.length} settings leave everything reachable: the guard on the levers matters`);
  // Every machine shuts something, and every machine can be worked from a vent.
  for (const [at, machine] of house.machines.entries()) { assert(edges.some(edge => edge.gate?.m === at), `${machine.name} gates an edge`); assert(house.vents.some((_, vent) => house.machineAt(vent) === at), `${machine.name} has a vent`); assert.equal(machine.deal.length, machine.states); }
});
each('blinks: one or two spots, never round a corner out of sight, never further than the reach', house => {
  for (const machines of settings(house)) for (const [at, node] of house.nodes.entries()) {
    const one = house.hops(at, machines, 1), two = house.hops(at, machines);
    assert.deepEqual([...one].sort(), [...house.nextTo(at, machines)].sort()); assert(one.every(to => two.includes(to))); assert(!two.includes(at));
    for (const to of two) { if (!one.includes(to)) assert(Math.hypot(house.nodes[to].x - node.x, house.nodes[to].z - node.z) <= HOP_REACH); assert(house.sees(at, to, machines)); }
    assert(house.hops(at, machines, 2, 4).length <= two.length, 'a shorter reach never adds a hop');
  }
});
each('every arrangement it can deal is fair: three cogs and the Great Door within reach, a walk of sensible length, and plenty of variety', house => {
  const possible = new Set<string>(), lengths: number[] = [];
  // Exhaustively: every choice of cogs with every machine setting the dealer can produce.
  for (const cogs of triples(house)) for (const machines of settings(house)) {
    if (!dealt(house, machines) || !house.solvable(house.start, cogs, machines)) continue;
    possible.add(JSON.stringify([cogs, machines]));
    // The shortest round of the three cogs and out, in metres.
    let best = Infinity;
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) { let at = house.start, total = 0; for (const next of [...order.map(i => cogs[i]), house.exit]) { total += house.distances(at, machines).metres[next]; at = next; } best = Math.min(best, total); }
    assert(best > 30 && best < 130, `${JSON.stringify([cogs, machines])}: a round of ${best.toFixed(0)} m`); lengths.push(best);
  }
  assert(possible.size >= 40, `${possible.size} arrangements`);
  const seen = new Set<string>();
  for (let seed = 1; seed <= 400; seed++) {
    const { cogs, machines } = house.arrange(seed), key = JSON.stringify([cogs, machines]); seen.add(key);
    assert(possible.has(key), `seed ${seed} dealt a fair arrangement`); assert.equal(new Set(cogs.map(node => house.nodes[node].room)).size, COGS); assert.deepEqual(house.arrange(seed), { cogs, machines }, 'the same seed is the same house');
  }
  assert(seen.size > 30, `${seen.size} different arrangements in 400 seeds`);
  for (const [at, machine] of house.machines.entries()) { const start = house.machines.map(() => 0), once = house.pulled(start, at); assert.notDeepEqual(once, start); let turned: number[] = start; for (let i = 0; i < machine.states; i++) turned = house.pulled(turned, at); assert.deepEqual(turned, start); }
});
each('nothing a gremlin can do seals the wearer in: every state the game can reach still has a way to every cog and out', house => {
  // The whole game as a graph: where the wearer stands, which cog spots hold a cog, how many they carry, how the machines stand.
  const spots = house.cogSpots, key = (node: number, held: number, cogs: number, machines: Machines) => `${node}|${held}|${cogs}|${machines.join('')}`, seen = new Set<string>(), queue: [number, number, number, number[]][] = [];
  const push = (node: number, held: number, cogs: number, machines: number[]) => { const id = key(node, held, cogs, machines); if (!seen.has(id)) { seen.add(id); queue.push([node, held, cogs, machines]); } };
  for (const cogs of triples(house)) for (const machines of settings(house)) if (dealt(house, machines) && house.solvable(house.start, cogs, machines)) push(house.start, 0, cogs.reduce((mask, spot) => mask | 1 << spots.indexOf(spot), 0), machines);
  let levers = 0, refused = 0, snatches = 0;
  while (queue.length) {
    const [node, held, mask, machines] = queue.pop()!, cogs = spots.filter((_, at) => mask & 1 << at), { metres } = house.distances(node, machines);
    assert(house.solvable(node, cogs, machines), `sealed in at ${house.nodes[node].id} with machines ${machines}`); assert(house.hops(node, machines, 1).length > 0, 'somewhere to blink to, even in goo');
    // The wearer hops, picking up a cog where there is one.
    for (const to of house.hops(node, machines)) { const at = spots.indexOf(to), found = at >= 0 && mask & 1 << at; push(to, held + (found ? 1 : 0), found ? mask & ~(1 << at) : mask, machines); }
    // A gremlin pulls any lever the rules allow.
    for (const [at, machine] of house.machines.entries()) {
      const next = house.pulled(machines, at);
      if (machine.clear && machine.rooms.includes(house.nodes[node].room) || !house.solvable(node, cogs, next)) { refused++; continue; }
      levers++; push(node, held, mask, next);
    }
    // A gremlin picks a pocket: the cog goes back to any free spot the wearer can still walk to.
    if (held) for (const [at, spot] of spots.entries()) if (!(mask & 1 << at) && spot !== node && metres[spot] < Infinity) { snatches++; push(node, held - 1, mask | 1 << at, machines); }
  }
  assert(seen.size > 5000 && levers > 1000 && refused > 100 && snatches > 100, `${seen.size} states, ${levers} pulls, ${refused} refused, ${snatches} snatches`);
});
each('vents and ducts: every room has a vent, a gremlin can crawl from any vent to any other, and a vent never looks out over a pit', house => {
  const { vents, nodes, room } = house;
  for (const item of house.rooms) assert(vents.some(vent => vent.room === item.id), `${item.name} has a vent`);
  assert(vents.length >= 12 && vents.length <= 20);
  for (const [at, vent] of vents.entries()) {
    assert.equal(nodes[vent.node].room, vent.room); assert(inPoly(room[vent.room].poly, vent.x + vent.nx * .3, vent.z + vent.nz * .3), 'a vent faces into its room');
    for (const [other, far] of vents.entries()) if (other !== at) assert(Math.hypot(far.x - vent.x, far.z - vent.z) > 1.5, `vents ${at} and ${other} are apart`);
    for (const [door, portal] of house.portals.entries()) for (const side of [portal.a, portal.b]) assert(Math.hypot(side.x - vent.x, side.z - vent.z) > house.doors[door].w / 2 + .5 || vent.y > Math.max(portal.ya, portal.yb) + house.doors[door].h + .3, `vent ${at} is clear of door ${door}`);
  }
  const at = { x: 0, y: 0, z: 0, yaw: 0 };
  for (const [from] of vents.entries()) for (const [to, vent] of vents.entries()) {
    if (from === to) continue; const path = house.crawl(from, to); assert(path.total > 0 && path.total < 110, `${from} to ${to}: ${path.total} m`);
    crawlAt(path, 1, at); assert(Math.hypot(at.x - vent.x, at.z - vent.z) < .6, 'the crawl ends behind its grille'); crawlAt(path, 0, at); assert(Math.hypot(at.x - vents[from].x, at.z - vents[from].z) < .6);
  }
  // Ducts run inside the walls: no junction-to-junction pipe crosses the inside of a room.
  for (const [n, duct] of house.ducts.slice(0, house.ducts.length - vents.length).entries()) for (let t = 0; t <= 1; t += .05) { const x = duct.a[0] + (duct.b[0] - duct.a[0]) * t, z = duct.a[2] + (duct.b[2] - duct.a[2]) * t, inside = house.rooms.find(item => inPoly(item.poly, x, z) && Math.min(...item.poly.map((a, edge) => onSegment(x, z, a, item.poly[(edge + 1) % item.poly.length]).d)) > .45); assert(!inside, `pipe ${n} runs through the ${inside?.name}`); }
  assert.equal(house.ventNear(vents[3].x, vents[3].z), 3);
});
each('a clatterbug is kept to the lanes between hop spots, and off a shut edge', house => {
  const out = { x: 0, y: 0, z: 0 }, open = settings(house).find(machines => house.edges.every((_, at) => house.edgeOpen(at, machines))) ?? settings(house)[0];
  for (const node of house.nodes) { house.onLane(node.x, node.z, open, out); assert(Math.hypot(out.x - node.x, out.z - node.z) < .01); assert.equal(out.y, node.y); }
  house.onLane(-5, -5, open, out); assert(house.nodes.some(node => Math.hypot(node.x - out.x, node.z - out.z) < 7), 'a point off the plan is pulled back onto a lane');
  const gated = house.edges.findIndex(edge => edge.gate && edge.door === undefined), edge = house.edges[gated], a = house.nodes[edge.a], b = house.nodes[edge.b], shut = settings(house).find(machines => !house.edgeOpen(gated, machines))!, free = settings(house).find(machines => house.edgeOpen(gated, machines))!;
  house.onLane((a.x + b.x) / 2, (a.z + b.z) / 2, free, out); assert(Math.hypot(out.x - (a.x + b.x) / 2, out.z - (a.z + b.z) / 2) < .1, 'with the way open it may cross');
  house.onLane((a.x + b.x) / 2, (a.z + b.z) / 2, shut, out); assert(Math.hypot(out.x - (a.x + b.x) / 2, out.z - (a.z + b.z) / 2) > .5, 'with it shut it is put back on a lane'); assert(!house.nextTo(edge.a, shut).includes(edge.b));
});
