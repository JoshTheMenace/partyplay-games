/**
 * The three.js houses, shared by the glasses, the TV and the phones' cameras. Each house is built once, the first time a
 * turn is played in it, and kept: what stands still (`build.ts`, `dressing.ts`) and its machines. Everything else that moves
 * (gremlins, cogs, traps, the wearer) is one set of instanced models that goes wherever the turn is. Nothing here decides
 * anything: it is a picture of server state. Target per eye is under sixty calls and a hundred thousand triangles.
 */
import { AmbientLight, Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, Object3D, Vector3, type BufferGeometry, type Material } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { XR_LAYERS } from '../../../party-xr/src/client';
import * as actors from './actors';
import { KINDS, Mesher, buildCutaway, buildShell, houseMaterials, rgb } from './build';
import { BOILER, CLOCK, Kit, ORRERY, dress, glassRoof, haloCount } from './dressing';
import { Glow, Sprites, glowMaterial, type FxUniforms } from './fx';
import { gardenGlass } from './garden';
import { crawlAt, wallSpot, type House, type P3 } from './house';
import { HOUSES, houseOf } from './houses/index';
import { TUNING, type BooKind, type View } from './model';

type Rgb = readonly [number, number, number];
type Built = { lit: { geometry: BufferGeometry; material: Material }[]; glow: BufferGeometry | null };
/** Many copies of one model: a lit mesh that may be tinted per copy, and its unlit face or eyes. */
class Flock {
  readonly meshes: InstancedMesh[] = [];
  constructor(parent: Group, built: Built, glowing: Material, capacity: number, tinted = false) {
    for (const part of built.lit) this.meshes.push(new InstancedMesh(part.geometry, part.material, capacity)); if (built.glow) this.meshes.push(new InstancedMesh(built.glow, glowing, capacity));
    for (const mesh of this.meshes) { mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false; parent.add(mesh); }
    if (tinted) this.meshes[0].setColorAt(0, WHITE);
  }
  put(index: number, object: Object3D, tint?: Color) { object.updateMatrix(); for (const mesh of this.meshes) mesh.setMatrixAt(index, object.matrix); if (tint) this.meshes[0].setColorAt(index, tint); }
  commit(count: number) { for (const mesh of this.meshes) { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; } }
}
/** Who is looking, for the things that depend on it. Vectors are in world space and only read. */
export type Who = {
  /** The wearer's head and heading, or null before any pose has arrived. */
  head: Vector3 | null; yaw: number;
  /** Where the glove rests and which way it points; null hides it. */
  hand: Vector3 | null; aim: Vector3 | null; leftGlove?: boolean;
  /** The hand the lantern hangs from, when it is tracked. */
  lamp: Vector3 | null;
  /** The hop spot being aimed at, or -1. */
  target: number;
  /** Show what the lantern would reveal everywhere: phones, and the TV when it is allowed to know. */
  reveal: boolean;
};
const WHITE = new Color(1, 1, 1), FAKE = new Color(.22, 1.25, .28), CYAN = new Color(.6, 1, 1.1), GOLD = new Color(1.3, 1, .4), UP = new Vector3(0, 1, 0);
const S_LAMP: Rgb = [1, .72, .38], S_GOLD: Rgb = [1, .78, .3], S_FAKE: Rgb = [.12, 1, .22], S_CYAN: Rgb = [.4, .9, 1], S_EYE: Rgb = [1, .95, .4], S_STAR: Rgb = [1, .92, .5], S_FLASH: Rgb = [1, .97, .85], S_EMBER: Rgb = [1, .3, .15], S_STEAM: Rgb = [.8, .78, .74], S_MOTE: Rgb = [.4, 1, .55], S_DUST: Rgb = [1, .9, .7], S_PURPLE: Rgb = [.8, .5, 1], S_STRAW = new Color(1.1, .95, .6);
/** How close the lantern must be to a fake or a trap to show it up: the owner's number, half as far again with the long wick. */
export const lanternReach = (view: Pick<View, 'tuning' | 'turn'>) => view.tuning.lamp * (view.turn.charm === 'wick' ? 1.5 : 1);
const SPRITES = 160, ease = (t: number) => t * t * (3 - 2 * t);

type Idle = (time: number, spark: (x: number, y: number, z: number, size: number, color: Rgb, gain?: number, flicker?: number) => void) => void;
type Stage = { house: House; group: Group; triangles: number; leaves: Group[]; out: House['portals'][number]['a']; outYaw: number; move(view: View, now: number): void; idle: Idle };

export function createWorld(scope: ResourceScope) {
  const { shared, materials } = houseMaterials(scope), fx: FxUniforms = { time: { value: 0 }, lamps: { value: 1 } }, glowing = glowMaterial(scope, fx), group = new Group(), lanternBase = shared.lanternColor.value.clone();
  // Only the shared avatar on the TV is a lit material; everything of ours carries its own light.
  group.add(new AmbientLight('#ffffff', 2.4));
  const kit = (draw: (k: Kit) => void, house = HOUSES[0]): Built => {
    const mesher = new Mesher(house), glow = new Glow(); draw(new Kit(mesher, glow, house));
    return { lit: KINDS.flatMap(kind => { const geometry = mesher.geometry(kind); return geometry ? [{ geometry: scope.own(geometry), material: materials[kind] }] : []; }), glow: glow.empty ? null : scope.own(glow.geometry()) };
  };
  const solid = (built: Built, parent = group) => { const model = new Group(); for (const part of built.lit) model.add(new Mesh(part.geometry, part.material)); if (built.glow) model.add(new Mesh(built.glow, glowing)); model.rotation.order = 'YXZ'; parent.add(model); return model; };
  const flock = (draw: (k: Kit) => void, capacity: number, tinted = false) => new Flock(group, kit(draw), glowing, capacity, tinted);
  /** Hang a model built in place from a pivot, so turning the pivot swings it. */
  const hinge = (model: Object3D, x: number, y: number, z: number, parent: Group) => { const pivot = new Group(); pivot.position.set(x, y, z); model.position.set(-x, -y, -z); pivot.add(model); parent.add(pivot); return pivot; };

  /** One house: its shell and furniture, the TV's cutaway, its machines and the Great Door. */
  function build(house: House): Stage {
    const set = new Group(), mesher = new Mesher(house), glow = new Glow(), halos = new Sprites(scope, haloCount(house), fx);
    buildShell(mesher, house); dress(mesher, glow, halos, house);
    for (const kind of KINDS) { const geometry = mesher.geometry(kind); if (geometry) set.add(new Mesh(scope.own(geometry), materials[kind])); }
    set.add(new Mesh(scope.own(glow.geometry()), glowing), halos.mesh);
    // The cutaway's block, wall tops and ducts: one more mesh, drawn only by the TV's outside camera.
    const outside = new Mesher(house); buildCutaway(outside, house);
    const cutaway = new Mesh(scope.own(outside.geometry('plain')!), materials.plain); cutaway.layers.set(XR_LAYERS.outside); set.add(cutaway);
    const made = (draw: (k: Kit) => void) => solid(kit(draw, house), set), pin = (model: Object3D, x: number, y: number, z: number) => hinge(model, x, y, z, set);
    if (house.id === 'moonwick') {
      set.add(gardenGlass(scope, house));
      const roof = made(k => glassRoof(k, house));
      roof.traverse(item => { item.layers.set(XR_LAYERS.wearer); item.layers.enable(XR_LAYERS.backdrop); });
    }
    const out = house.portals[house.greatDoor].a, outYaw = Math.atan2(out.nx, out.nz), porch = house.doors[house.greatDoor].a;
    const leaves = [-1, 1].map(side => pin(made(k => actors.doorLeaf(k.at(porch, out.x, out.z, outYaw), side)), out.x + Math.cos(outYaw) * side * 1.15, house.room[porch].y, out.z - Math.sin(outYaw) * side * 1.15));
    // Each machine is drawn in place by its kind, and moved between the positions that shut its way and the ones that open it.
    const movers = house.machines.map((machine, at): (from: number, to: number, p: number) => void => {
      const gate = machine.door !== undefined ? house.doors[machine.door].gate : house.edges.find(edge => edge.gate?.m === at)?.gate, shut = (state: number) => gate?.shut.includes(state) ? 1 : 0, mix = (from: number, to: number, p: number) => shut(from) + (shut(to) - shut(from)) * p;
      if (machine.kind === 'iris') {
        const gates = house.doors.flatMap((door, index) => {
          if (door.gate?.m !== at) return [];
          const { nx, nz } = house.portals[index].a, yaw = Math.atan2(nx, nz), blocked = door.gate.shut;
          const parts = [-1, 1].map(side => made(k => actors.petal(k.at(door.a, door.at[0], door.at[1], yaw), side, door.w, door.h)));
          return [(from: number, to: number, p: number) => {
            const gap = (blocked.includes(from) ? 0 : 1 - p) + (blocked.includes(to) ? 0 : p);
            parts.forEach((part, i) => {
              const slide = (i ? 1 : -1) * gap * door.w * .51;
              part.position.set(nz * slide, 0, -nx * slide);
            });
          }];
        });
        return (from, to, p) => { for (const move of gates) move(from, to, p); };
      }
      if (machine.kind === 'swing') {
        const side = house.portals[machine.door!].a, room = house.doors[machine.door!].a, yaw = Math.atan2(side.nx, side.nz), hand = -Math.sin(yaw) < 0 ? 1 : -1;
        const pivot = pin(made(k => actors.bookcase(k.at(room, side.x, side.z, yaw))), side.x + Math.cos(yaw) * hand * .81, house.room[room].y, side.z - Math.sin(yaw) * hand * .81);
        return (from, to, p) => { pivot.rotation.y = (1 - mix(from, to, p)) * hand * 1.5; };
      }
      if (machine.kind === 'rise') {
        // A shutter that rolls up into its box over the doorway.
        const door = house.doors[machine.door!], side = house.portals[machine.door!].a, yaw = Math.atan2(side.nx, side.nz), pivot = pin(made(k => actors.curtain(k.at(door.a, side.x, side.z, yaw), door.w, door.h)), side.x, house.room[door.a].y + door.h + .12, side.z);
        return (from, to, p) => { pivot.scale.y = Math.max(.04, mix(from, to, p)); };
      }
      if (machine.kind === 'bridge') {
        const [x0, z0] = machine.from!, [x1, z1] = machine.to!, length = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / length, dz = (z1 - z0) / length, room = house.pits[machine.pit!].room, axis = new Vector3(-dz, 0, dx);
        const pivot = pin(made(k => actors.bridge(k.at(room, (x0 + x1) / 2, (z0 + z1) / 2, Math.atan2(-dz, dx)), length + .16)), x0 - dx * .08, house.room[room].y, z0 - dz * .08);
        return (from, to, p) => { pivot.quaternion.setFromAxisAngle(axis, mix(from, to, p) * 1.32); };
      }
      if (machine.kind === 'hatch') {
        const hole = house.pits[machine.pit!], xs = hole.poly.map(corner => corner[0]), zs = hole.poly.map(corner => corner[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), half = (x1 - x0) / 2, mid = (z0 + z1) / 2;
        const flaps = [-1, 1].map(side => pin(made(k => actors.hatch(k.at(hole.room, side < 0 ? x0 + half / 2 : x1 - half / 2, mid), half - .01, z1 - z0 - .03)), side < 0 ? x0 : x1, house.room[hole.room].y, mid));
        return (from, to, p) => { const drop = mix(from, to, p) * 1.45; flaps[0].rotation.z = -drop; flaps[1].rotation.z = drop; };
      }
      if (machine.kind === 'drum' || machine.kind === 'turntable') {
        const [cx, cz] = machine.at, r = machine.r!, angles = machine.angles!, room = machine.rooms[0], y = house.room[room].y, drum = machine.kind === 'drum'; let model: Object3D;
        if (drum) {
          // A curved shutter on a rail that runs right round the room.
          const curved = new Mesher(house), teal = rgb('#4a7a84'), brass = rgb('#d0a850');
          for (let i = 0; i < 8; i++) for (const [radius, facing] of [[r - .03, -1], [r + .03, 1]]) {
            const a0 = (-19 + i * 4.75) * Math.PI / 180, a1 = a0 + 4.75 * Math.PI / 180, mid = (a0 + a1) / 2, n: P3 = [Math.cos(mid) * facing, 0, Math.sin(mid) * facing], spot = (a: number, h: number, d = radius): P3 => [cx + Math.cos(a) * d, y + h, cz + Math.sin(a) * d];
            curved.quad('wood', [spot(a0, .06), spot(a1, .06), spot(a1, 2.52), spot(a0, 2.52)], n, [[i / 2, 0], [(i + 1) / 2, 0], [(i + 1) / 2, 2.6], [i / 2, 2.6]], teal, [room]);
            for (const h of [.4, 2.1]) curved.quad('plain', [spot(a0, h, radius + facing * .012), spot(a1, h, radius + facing * .012), spot(a1, h + .12, radius + facing * .012), spot(a0, h + .12, radius + facing * .012)], n, [[0, 0], [0, 0], [0, 0], [0, 0]], brass, [room]);
          }
          model = new Group(); model.add(new Mesh(scope.own(curved.geometry('wood')!), materials.wood), new Mesh(scope.own(curved.geometry('plain')!), materials.plain)); set.add(model);
        } else model = made(k => actors.revolve(k.at(room, cx, cz), r));
        const pivot = pin(model, cx, y, cz);
        // The drum goes round one way; the revolve swings back and forth.
        return (from, to, p) => { const turn = drum ? ((angles[to] - angles[from]) % 360 + 360) % 360 : angles[to] - angles[from]; pivot.rotation.y = -(angles[from] + turn * p) * Math.PI / 180; };
      }
      return () => {};
    });
    const move = (view: View, now: number) => movers.forEach((mover, at) => { const moved = view.moved[at]; mover(moved ? view.movedFrom[at] : view.machines[at], view.machines[at], moved ? ease(Math.min(1, Math.max(0, (now - moved) / TUNING.machineMs))) : 1); });
    // Things that move whether or not anyone is playing.
    let idle: Idle = () => {};
    if (house.id === 'crookback') {
      const clock = wallSpot(house.room.foyer, CLOCK.at), pendulum = made(actors.pendulum), orrery = made(actors.orrery);
      pendulum.position.set(clock.x + clock.nx * .47, 1.26, clock.z + clock.nz * .47); orrery.position.set(ORRERY[0], ORRERY[1], ORRERY[2]);
      idle = (time, spark) => {
        pendulum.rotation.set(0, Math.atan2(clock.nx, clock.nz), Math.sin(time * 3.1) * .3); orrery.rotation.y = time * .25;
        for (let puff = 0; puff < 6; puff++) { const p = (time * .45 + puff / 3) % 1, pipe = puff % 2; spark((pipe ? 15.6 : BOILER[0] - .62) + Math.sin(puff + time) * .05 * p, (pipe ? 2.35 : 2) + p * .9, pipe ? 11 : BOILER[1] - .72, .18 + p * .55, S_STEAM, (1 - p) * .16); }
        for (let mote = 0; mote < 6; mote++) { const p = (time * .12 + mote / 6) % 1; spark(21.3 + (mote * 37 % 17) / 10, -4 + p * 4.6, 10.8 + (mote * 53 % 64) / 10, .12, S_MOTE, Math.sin(p * Math.PI) * .7); }
      };
    } else if (house.id === 'playhouse') idle = (time, spark) => {
      // Embers up from the loading slot, something purple under the star trap, dust in the stage lights.
      for (let mote = 0; mote < 6; mote++) { const p = (time * .15 + mote / 6) % 1; spark(23.8 + (mote * 37 % 32) / 10, -3.5 + p * 4.2, 5.5 + (mote * 53 % 16) / 10, .1, S_EMBER, Math.sin(p * Math.PI) * .7, .4); }
      for (let mote = 0; mote < 4; mote++) { const p = (time * .1 + mote / 4) % 1; spark(9.4 + (mote * 29 % 10) / 10, -2.4 + p * 2.6, 1.5 + (mote * 41 % 26) / 10, .1, S_PURPLE, Math.sin(p * Math.PI) * .7); }
      for (let mote = 0; mote < 8; mote++) { const p = (time * .05 + mote / 8) % 1; spark(16.6 + (mote * 37 % 38) / 10 + Math.sin(time * .4 + mote) * .2, 4.4 - p * 3, 7.4 + (mote * 53 % 42) / 10, .05, S_DUST, Math.sin(p * Math.PI) * .5); }
    };
    if (house.id === 'moonwick') idle = (time, spark) => {
      for (let i = 0; i < 18; i++) {
        const a = i * 2.41 + time * .48, pulse = .5 + Math.sin(i + time * 1.6) * .38;
        spark((i < 9 ? 4 : 20) + Math.cos(a) * 2, 1.18 + Math.sin(a * 2.5) * .7, 12 + Math.sin(a) * 1.7, .11, i < 9 ? S_STAR : S_PURPLE, pulse);
      }
      for (let i = 0; i < 7; i++) {
        const t = (time * .17 + i / 7) % 1;
        spark(12 + .5 * Math.sin(i * 5 + t * 3), -1 + t * 4, 1.5 + i * .81, .1 + .55 * t, S_CYAN, Math.sin(Math.PI * t) * .28);
      }
    };
    return { house, group: set, triangles: mesher.triangles, leaves, out, outYaw, move, idle };
  }
  const stages = new Map<number, Stage>();
  /** The house a turn is played in: built on first use, and the only one shown. */
  function stageOf(index: number) {
    let stage = stages.get(index); if (!stage) { stages.set(index, stage = build(houseOf(index))); group.add(stage.group); }
    for (const [other, item] of stages) item.group.visible = other === index;
    return stage;
  }

  const most = (count: (house: House) => number) => Math.max(...HOUSES.map(count));
  const gremlins = flock(actors.gremlin, 10, true), arms = flock(actors.arm, 2, true), flaps = flock(actors.flap, most(house => house.vents.length)), cogs = flock(actors.cog, 24, true), fakes = flock(actors.fake, 4, true), wisps = flock(k => k.lit([.55, 1.05, 1.2], 0, 0, 0, .085), most(house => house.nodes.length), true);
  const goos = flock(actors.goo, 26), crates = flock(actors.crate, 9), lumps = flock(actors.lump, 9), webs = flock(actors.web, 9), bugs = flock(actors.bug, 9);
  const puppet = solid(kit(actors.puppet)), ghost = solid(kit(actors.ghost)), spider = solid(kit(actors.spider)), glove = solid(kit(actors.glove)), spring = solid(kit(actors.spring)), lantern = solid(kit(actors.lantern));
  // The wearer, for everyone who is not behind their eyes: the TV's cutaway and the phones' cameras.
  const figure = [solid(kit(actors.wearerHead)), solid(kit(actors.wearerBody))]; for (const part of figure) part.traverse(item => item.layers.set(XR_LAYERS.outside));
  glove.rotation.order = spring.rotation.order = 'XYZ';
  const sprites = new Sprites(scope, SPRITES, fx), beacons = new Sprites(scope, 12, fx); beacons.mesh.layers.set(XR_LAYERS.outside); group.add(sprites.mesh, beacons.mesh);

  const dummy = new Object3D(), at = { x: 0, y: 0, z: 0, yaw: 0 }, lamp = new Vector3(), target = new Vector3(), tones = new Map<string, { color: Color; rgb: Rgb }>(), flapOpen: number[] = [], flapWant: number[] = [];
  const tone = (hex: string) => { let found = tones.get(hex); if (!found) { const color = new Color(hex); tones.set(hex, found = { color, rgb: [color.r, color.g, color.b] }); } return found; };
  dummy.rotation.order = 'YXZ';
  let dark = 0, reachKey = '', reach: number[] = [], way = new Set<number>(), sprite = 0, lamplit = false, reveal = false, lampReach = 4.6, stage = stageOf(0);
  /** The lantern shows up what is on this hop spot: a fake cog's true shape, the eyes inside a boo trap. */
  const lit = (node: number) => { const spot = stage.house.nodes[node]; return reveal || lamplit && !!spot && Math.hypot(spot.x - lamp.x, spot.z - lamp.z) < lampReach; };
  const spark = (x: number, y: number, z: number, size: number, color: Rgb, gain = 1, flicker = 0) => { if (sprite < SPRITES) sprites.set(sprite++, x, y, z, size, color, gain, flicker); };

  function update(view: View, now: number, dt: number, who: Who) {
    if (stage.house.index !== view.turn.house) { stage = stageOf(view.turn.house); flapOpen.length = 0; }
    const house = stage.house, NODES = house.nodes, VENTS = house.vents, ROOM = house.room, { out, outYaw } = stage;
    const time = (now % 3600000) / 1000, head = who.head, sprung = view.sprung, since = sprung ? now - sprung.at : Infinity, machines = view.machines, live = view.turn.phase === 'live' || view.turn.phase === 'paused'; sprite = 0; let beacon = 0, n = 0;
    // Mood: lights out, the stutter when something springs, and the red pulse once the house is awake.
    dark += ((now < view.darkUntil ? 1 : 0) - dark) * Math.min(1, dt * 5);
    const stutter = since < 550 && Math.sin(since * .07) < 0 ? .4 : 1, alarm = view.awake ? .5 + .5 * Math.sin(time * 3.2) : 0;
    fx.time.value = time; shared.house.value = (1 - dark * .9) * stutter; fx.lamps.value = (1 - dark * .96) * stutter; shared.mood.value.setRGB(1 + alarm * .22, 1 - alarm * .3, 1 - alarm * .34);
    lampReach = lanternReach(view); shared.lanternColor.value.copy(lanternBase).multiplyScalar(view.turn.charm === 'wick' ? 1.3 : 1);
    for (const part of figure) { part.visible = !!head; if (head) { part.position.copy(head); part.rotation.y = who.yaw; } }
    if (head) {
      figure[1].scale.y = Math.max(.5, Math.min(1.25, (head.y - NODES[view.wearer.node].y) / 1.6));
      if (who.lamp) lamp.copy(who.lamp); else lamp.set(-.3, -.32, -.5).applyAxisAngle(UP, who.yaw).add(head);
      shared.lantern.value.set(lamp.x, lamp.y - .2, lamp.z); lantern.visible = true; lantern.position.copy(lamp); lantern.rotation.z = Math.sin(time * 2.1) * .06; spark(lamp.x, lamp.y - .21, lamp.z, .41, S_LAMP, .23, .2);
    } else { shared.lantern.value.set(0, -80, 0); lantern.visible = false; }
    // Reveal the practice fake from either landing spot, regardless of lantern tuning or hand position.
    lamplit = !!head; reveal = who.reveal || view.lesson?.step === 2;

    // Machines move over `machineMs` from the moment the server says they did; the Great Door opens once.
    stage.move(view, now);
    const open = view.openAt ? ease(Math.min(1, (now - view.openAt) / TUNING.openMs)) : 0; stage.leaves[0].rotation.y = open * 1.7; stage.leaves[1].rotation.y = -open * 1.7;

    // Cogs: the real ones, the fakes (a bitten, lopsided thing once the lantern is on it), and the ones already in the Great Door.
    let fakeCount = 0;
    const cogAt = (x: number, y: number, z: number, turn: number) => { dummy.position.set(x, y + Math.sin(time * 2 + turn) * .05, z); dummy.rotation.set(0, time * 1.5 + turn, 0); dummy.scale.setScalar(1); cogs.put(n++, dummy, WHITE); spark(x, y, z, .7, S_GOLD, .3); };
    for (const node of view.cogs) cogAt(NODES[node].x, NODES[node].y + 1.25, NODES[node].z, node);
    for (const trap of view.traps) if (trap.kind === 'decoy') {
      const spot = NODES[trap.node];
      if (!lit(trap.node)) cogAt(spot.x, spot.y + 1.25, spot.z, trap.node + 2);
      else { dummy.position.set(spot.x, spot.y + 1.2 + Math.sin(time * 2 + trap.node) * .05, spot.z); dummy.rotation.set(0, time * 1.5 + trap.node, Math.sin(time * 9) * .35); dummy.scale.setScalar(1); fakes.put(fakeCount++, dummy, FAKE); spark(spot.x, spot.y + 1.2, spot.z, .85, S_FAKE, .5); }
    }
    for (let i = 0; i < Math.min(3, view.wearer.cogs); i++) { const along = (i - 1) * .6; dummy.position.set(out.x + Math.cos(outYaw) * along + out.nx * .46, ROOM[house.doors[house.greatDoor].a].y + 3.34, out.z - Math.sin(outYaw) * along + out.nz * .46); dummy.rotation.set(0, outYaw, time * (i % 2 ? -1 : 1)); dummy.scale.setScalar(.85); cogs.put(n++, dummy, WHITE); }
    cogs.commit(n); fakes.commit(fakeCount);

    // Wisps: where the wearer may blink to. Before the clock starts, only round the room they stand in; with every cog in hand, the way out is gold.
    const sticky = now < view.wearer.gooUntil, phase = view.turn.phase, learning = phase === 'ready' && view.lesson?.step === 0, key = phase === 'live' || learning ? `${house.index}/${phase}/${view.wearer.node}/${machines.join('')}/${sticky}/${view.awake}/${view.tuning.reach}` : '';
    if (key !== reachKey) {
      reachKey = key; reach = key ? house.hops(view.wearer.node, machines, sticky ? 1 : 2, view.tuning.reach) : [];
      // The lesson stays in the room it starts in; with the lesson done there is nothing to blink to until the clock starts.
      if (learning) reach = reach.filter(node => NODES[node].room === NODES[house.start].room);
      way = new Set(view.awake && key ? house.route(view.wearer.node, house.exit, machines) ?? [] : []);
    }
    n = 0; const big = view.tuning.wisp / 100;
    for (const node of reach) {
      const spot = NODES[node], on = node === who.target, leave = way.has(node), y = spot.y + 1.05 + Math.sin(time * 2.4 + node) * .04;
      dummy.position.set(spot.x, y, spot.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar((on ? 1.7 : 1) * big); wisps.put(n++, dummy, leave ? GOLD : on ? WHITE : CYAN); spark(spot.x, y, spot.z, (on ? .8 : .5) * big, leave ? S_GOLD : S_CYAN, on ? .7 : .4, .15);
    }
    wisps.commit(n);

    // Traps as they wait, and the one that has just sprung.
    let gooCount = 0, crateCount = 0, lumpCount = 0, webCount = 0;
    const prop = (kind: BooKind, node: number, shake: number) => { const spot = house.propSpots[node], room = ROOM[NODES[node].room]; dummy.position.set(spot[0], kind === 'spider' ? room.y + room.h : room.y, spot[1]); dummy.rotation.set(0, node * 1.3, shake); dummy.scale.setScalar(1); if (kind === 'crate') crates.put(crateCount++, dummy); else if (kind === 'sheet') lumps.put(lumpCount++, dummy); else webs.put(webCount++, dummy); };
    for (const trap of view.traps) {
      const spot = NODES[trap.node];
      if (trap.kind === 'goo') { dummy.position.set(spot.x, spot.y, spot.z); dummy.rotation.set(0, trap.id, 0); dummy.scale.set(1, 1 + Math.sin(time * 3 + trap.id) * .25, 1); goos.put(gooCount++, dummy); }
      else if (trap.kind === 'boo' && trap.boo) {
        const close = !!head && Math.hypot(spot.x - head.x, spot.z - head.z) < 3.4, room = ROOM[spot.room], place = house.propSpots[trap.node];
        prop(trap.boo, trap.node, close && Math.sin(time * 1.9 + trap.id) > .72 ? Math.sin(time * 31) * .035 : 0);
        // In lantern light, something inside looks back.
        if (lit(trap.node)) { const y = trap.boo === 'spider' ? room.y + room.h - .24 : room.y + (trap.boo === 'crate' ? .61 : .5); spark(place[0] - .06, y, place[1], .09, S_EYE, 1, .9); spark(place[0] + .06, y, place[1], .09, S_EYE, 1, .9); }
      }
    }
    puppet.visible = ghost.visible = spider.visible = false;
    if (sprung && since < TUNING.scareShowMs && (sprung.kind === 'crate' || sprung.kind === 'sheet' || sprung.kind === 'spider')) {
      // A quarter second of rattle, then out it comes, facing the wearer; near the end it sinks back.
      prop(sprung.kind, sprung.node, since < 250 ? Math.sin(since * .09) * .09 : 0);
      const t = (since - 250) / 1000, life = (TUNING.scareShowMs - 250) / 1000;
      if (t > 0) {
        const place = house.propSpots[sprung.node], node = NODES[sprung.node], room = ROOM[node.room], up = (1 - Math.exp(-t * 9) * Math.cos(t * 20)) * Math.min(1, (life - t) / .35), face = Math.atan2((head ? head.x : node.x) - place[0], (head ? head.z : node.z) - place[1]), wobble = Math.sin(t * 13) * .14 * Math.exp(-t * 1.2);
        const actor = sprung.kind === 'crate' ? puppet : sprung.kind === 'sheet' ? ghost : spider; actor.visible = true; actor.scale.setScalar(1);
        if (sprung.kind === 'crate') { actor.position.set(place[0], room.y + .3 - (1 - up) * 1.35, place[1]); actor.rotation.set(.28 * up, face, wobble); }
        else if (sprung.kind === 'sheet') { const drift = Math.min(1, t) * .4; actor.position.set(place[0] + Math.sin(face) * drift, room.y, place[1] + Math.cos(face) * drift); actor.rotation.set(.12 * up, face, wobble * 1.4); actor.scale.set(1 + wobble * .3, Math.max(.02, up) * 1.18, 1 + wobble * .3); }
        else { const top = room.y + room.h, low = room.y + 1.5; actor.position.set(node.x + (place[0] - node.x) * .6 + Math.sin(t * 3) * .06, top - (top - low) * up, node.z + (place[1] - node.z) * .6); actor.rotation.set(0, face + wobble, wobble); }
        if (t < .3) spark(actor.position.x, room.y + 1.3, actor.position.z, 3 * (1 - t / .3), S_FLASH, .8);
      }
    }
    goos.commit(gooCount); crates.commit(crateCount); lumps.commit(lumpCount); webs.commit(webCount);

    // Gremlins: running the ducts, lurking behind a grille, hanging out of it, pouncing, picking a pocket, or seeing stars.
    n = 0; let armCount = 0; for (let i = 0; i < VENTS.length; i++) { flapWant[i] = 0; flapOpen[i] ??= 0; }
    const grab = view.grab;
    for (const gremlin of live ? view.gremlins : []) {
      const colour = tone(gremlin.color), vent = VENTS[gremlin.vent], order = n; if (!vent) continue;
      if (now < gremlin.arriveAt) {
        crawlAt(house.crawl(gremlin.from, gremlin.vent), (now - gremlin.leftAt) / Math.max(1, gremlin.arriveAt - gremlin.leftAt), at);
        dummy.position.set(at.x, at.y + Math.abs(Math.sin(time * 16 + order)) * .06, at.z); dummy.rotation.set(0, at.yaw, Math.sin(time * 18) * .12); dummy.scale.setScalar(1.5);
        // The grille rattles just before it arrives.
        if (gremlin.arriveAt - now < 350) flapWant[gremlin.vent] = Math.max(flapWant[gremlin.vent], .12 + Math.sin(time * 40) * .1);
      } else {
        const dazed = now < gremlin.dazedUntil, thief = grab?.by === gremlin.id, peek = thief || now < gremlin.peekUntil, rattle = now < gremlin.rattleUntil, pounce = sprung && sprung.kind === 'pounce' && sprung.by === gremlin.id && since < 1500 ? since / 1000 : -1;
        const lunge = pounce < 0 ? 0 : pounce < .12 ? pounce / .12 : pounce < .8 ? 1 : Math.max(0, 1 - (pounce - .8) / .5), forth = pounce >= 0 ? .15 + lunge : dazed ? .3 : thief ? .42 : peek ? .2 + Math.sin(time * 5 + order) * .03 : -.4;
        // A pounce goes for the wearer's face, not straight out of the wall, and pulls up short of it.
        let dx = vent.nx, dz = vent.nz, reachOut = forth, drop = lunge * .15 + (thief ? .12 : 0);
        if (lunge > 0 && head) {
          const hx = head.x - vent.x, hz = head.z - vent.z, d = Math.hypot(hx, hz) || 1, k = lunge * .85, mx = vent.nx * (1 - k) + hx / d * k, mz = vent.nz * (1 - k) + hz / d * k, m = Math.hypot(mx, mz) || 1;
          dx = mx / m; dz = mz / m; reachOut = .15 + lunge * Math.min(1.7, Math.max(.7, d - .85)); drop = lunge * Math.max(.15, (vent.y - head.y + .12) * .7);
        }
        // Never back into the wall it came out of.
        const clear = Math.max(0, Math.min(reachOut, .42) - (dx * vent.nx + dz * vent.nz) * reachOut);
        dummy.position.set(vent.x + dx * reachOut + vent.nx * clear, vent.y - (dazed ? .14 : 0) + (peek ? Math.sin(time * 7 + order) * .02 : 0) - drop, vent.z + dz * reachOut + vent.nz * clear);
        dummy.rotation.set(dazed ? .5 : thief ? .7 : lunge * -.2, Math.atan2(dx, dz), dazed ? Math.sin(time * 3 + order) * .5 : peek ? Math.sin(time * 6 + order) * .15 : pounce > .12 ? Math.sin(pounce * 30) * .12 * lunge : 0); const grow = 1 + lunge * .9, squash = dazed ? .25 : .055 * Math.sin(time * 5 + order) - .17 * Math.sin(lunge * Math.PI);
        dummy.scale.set(grow * (1 + squash * .5), grow * (1 - squash), grow);
        if (dazed || peek || pounce >= 0) flapWant[gremlin.vent] = 1;
        else {
          if (rattle) { flapWant[gremlin.vent] = .3 + Math.sin(time * 46) * .25; spark(vent.x + vent.nx * .2, vent.y, vent.z + vent.nz * .2, .5 + Math.sin(time * 40) * .2, colour.rgb, .5); }
          // Otherwise all that shows is a pair of eyes between the slats, blinking now and then.
          if (Math.sin(time * .9 + order * 2.1) > -.93) for (const side of [-.07, .07]) spark(vent.x + vent.nx * .09 + vent.nz * side, vent.y + .03, vent.z + vent.nz * .09 - vent.nx * side, .08, S_EYE, 1);
        }
        if (dazed) for (let star = 0; star < 3; star++) spark(dummy.position.x + Math.cos(time * 5 + star * 2.1) * .3, vent.y + .28, dummy.position.z + Math.sin(time * 5 + star * 2.1) * .3, .16, S_STAR, 1);
        // A thief's arm stretches down to the wearer's pocket, further the longer nobody looks.
        if (thief && grab && armCount < 2) {
          const spot = NODES[view.wearer.node], p = Math.min(1, (now - grab.at) / Math.max(1, grab.until - grab.at)), sx = dummy.position.x, sy = dummy.position.y - .1, sz = dummy.position.z, tx = head ? head.x : spot.x, ty = spot.y + .95, tz = head ? head.z : spot.z;
          target.set(sx + (tx - sx) * p, sy + (ty - sy) * p, sz + (tz - sz) * p); const length = Math.hypot(target.x - sx, target.y - sy, target.z - sz);
          spark(target.x, target.y, target.z, .45 + Math.sin(time * 20) * .1, S_GOLD, .7, .5); const body = dummy.position.clone(), turn = dummy.rotation.clone(), size = dummy.scale.x;
          dummy.position.set(sx, sy, sz); dummy.lookAt(target); dummy.rotateY(Math.PI); dummy.scale.set(1, 1, Math.max(.05, length)); arms.put(armCount++, dummy, colour.color);
          dummy.position.copy(body); dummy.rotation.copy(turn); dummy.scale.setScalar(size);
        }
      }
      gremlins.put(n++, dummy, colour.color);
      if (beacon < 11) beacons.set(beacon++, dummy.position.x, dummy.position.y + .1, dummy.position.z, 1.7, colour.rgb, .4);
    }
    // The lesson's gremlin: a straw one that hangs out of its vent until it is bonked.
    const lesson = view.turn.phase === 'ready' ? view.lesson : null, straw = lesson && VENTS[lesson.vent];
    if (lesson && straw && lesson.step < 2) {
      const forth = lesson.step === 1 ? .24 + Math.sin(time * 5) * .04 : -.4; flapWant[lesson.vent] = lesson.step === 1 ? 1 : 0;
      dummy.position.set(straw.x + straw.nx * forth, straw.y + Math.sin(time * 7) * .02, straw.z + straw.nz * forth); dummy.rotation.set(0, Math.atan2(straw.nx, straw.nz), Math.sin(time * 6) * .2); dummy.scale.setScalar(1.15); gremlins.put(n++, dummy, S_STRAW);
      if (lesson.step === 0) for (const side of [-.07, .07]) spark(straw.x + straw.nx * .09 + straw.nz * side, straw.y + .03, straw.z + straw.nz * .09 - straw.nx * side, .08, S_EYE, 1);
    }
    gremlins.commit(n); arms.commit(armCount);
    for (let i = 0; i < VENTS.length; i++) {
      const vent = VENTS[i]; flapOpen[i] += (flapWant[i] - flapOpen[i]) * Math.min(1, dt * 16);
      dummy.position.set(vent.x + vent.nx * .05, vent.y + .25, vent.z + vent.nz * .05); dummy.rotation.set(-flapOpen[i] * 1.9, Math.atan2(vent.nx, vent.nz), 0); dummy.scale.setScalar(1); flaps.put(i, dummy);
    }
    flaps.commit(VENTS.length);

    n = 0;
    for (const bug of view.bugs) {
      const flipped = bug.flippedAt > 0, caught = !!sprung && sprung.kind === 'bug' && sprung.by === bug.by && since < 1200;
      dummy.position.set(bug.x, bug.y + (flipped ? .38 : Math.abs(Math.sin(time * 22)) * .03) + (caught ? .25 : 0), bug.z); dummy.rotation.set(caught ? -.9 : 0, bug.yaw, flipped ? Math.PI + Math.sin(time * 20) * .15 : Math.sin(time * 22) * .06); dummy.scale.setScalar(1); bugs.put(n++, dummy);
      spark(bug.x, bug.y + .3, bug.z, .5, S_EMBER, .25, .5);
    }
    bugs.commit(n);

    // The glove: at rest in the hand, or out on its spring and back.
    const bonk = view.bonk, punch = bonk ? now - bonk.at : Infinity;
    if (who.hand && who.aim) {
      glove.visible = true; glove.scale.setScalar(.57);
      if (bonk && punch >= 0 && punch < 460) {
        const p = punch / 460, far = p < .3 ? ease(p / .3) : 1 - ease((p - .3) / .7);
        glove.scale.setScalar(.57 + .39 * far);
        target.set(bonk.x, bonk.y, bonk.z); glove.position.lerpVectors(who.hand, target, far * .92); glove.lookAt(target);
        spring.visible = true; spring.position.copy(who.hand); spring.lookAt(glove.position); spring.scale.set(1, 1, Math.max(.05, who.hand.distanceTo(glove.position)));
      } else { glove.position.copy(who.hand); glove.lookAt(target.copy(who.hand).add(who.aim)); spring.visible = false; }
      if (who.leftGlove) glove.scale.x *= -1;
      glove.rotateZ((who.leftGlove ? -1 : 1) * (.24 + Math.sin(time * 2.45) * .055 + (punch < 460 ? Math.sin(punch / 460 * Math.PI) * .54 : 0)));
    } else glove.visible = spring.visible = false;
    if (bonk && bonk.hit !== 'nothing' && punch > 130 && punch < 560) {
      const p = (punch - 130) / 430; spark(bonk.x, bonk.y, bonk.z, 1.2 * (1 - p), S_FLASH, .7 * (1 - p));
      for (let star = 0; star < 6; star++) spark(bonk.x + Math.cos(star * 1.047 + bonk.id) * p * .55, bonk.y + Math.sin(star * 1.047 + bonk.id) * p * .55, bonk.z, .22 * (1 - p) + .05, S_STAR, 1 - p);
    }

    stage.idle(time, spark);
    if (head) beacons.set(beacon++, head.x, head.y + .15, head.z, 2.6, S_LAMP, .5);
    sprites.commit(sprite); beacons.commit(beacon);
  }
  return {
    group, shared, fx, update, lit,
    /** The house on show, and how many triangles its shell and furniture come to. */
    get house() { return stage.house; }, get triangles() { return stage.triangles; },
    /** How dark it is, 0 to 1, for a caller that wants to pull the fog in. */
    get dark() { return dark; },
    /** The hop spots drawn as wisps this frame. */
    get reach(): readonly number[] { return reach; },
  };
}
export type World = ReturnType<typeof createWorld>;
