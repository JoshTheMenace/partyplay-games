/**
 * The town as every screen draws it: the island, buildings that squash and pop back, the battery shops, the Tickle Ray,
 * the vehicles and the townsfolk. Everything here is driven by the public view; nothing is simulated except bounce.
 */
import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, SphereGeometry, Vector3, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { segmentDistance } from '../gesture';
import { CHUTE, DIZZY, DRIVE, FLAT, FLY, HALF, HEIGHT, HELD, LOTS, PLAZA, RAY, SHOPS, type CarWire, type View } from '../model';
import { buildGround } from './ground';
import { Flock, modelOf, place, spring, type Kit, type Spring } from './kit';

const WALLS = ['#fff1d0', '#ffd4bd', '#d2ecff', '#e2d9ff', '#d4f6c2'], SHIRTS = ['#ff5748', '#28c6e7', '#ffd24a', '#b58aff', '#78d955', '#ff9f43', '#f368e0', '#fff6e5'].map(value => new Color(value));
const MODELS = ['car', 'van', 'truck'] as const, ROOF = [.021, .023, .013], MAX_CARS = 12, ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
/** A point on the edge of the unit square, `s` running 0 to 4 round it. */
const edge = (s: number): [number, number] => { const k = ((s % 4) + 4) % 4, side = Math.floor(k), t = (k - side) * 2 - 1; return side === 0 ? [t, -1] : side === 1 ? [1, t] : side === 2 ? [-t, 1] : [-1, -t]; };

export type CarLook = { at: Vector3; heading: number; state: number; flags: number; color: Color; human: boolean };
export function buildTown(scope: ResourceScope, kit: Kit, parent: Object3D, options: { fades: boolean; markers: 'all' | 'mine' | 'none' }) {
  const root = new Group(); parent.add(root); scope.defer(() => root.removeFromParent());
  root.add(...modelOf(kit, 'island')); buildGround(scope, root);
  const buildings = LOTS.map(lot => {
    if (lot.kind === 'plaza') return null;
    const group = new Group(), walls = scope.own(new MeshLambertMaterial({ color: lot.kind === 'shop' ? '#ffffff' : WALLS[lot.tint], transparent: options.fades })), trim = options.fades ? scope.own(kit.paint.clone()) : kit.paint;
    trim.transparent = options.fades; group.add(...modelOf(kit, lot.kind, walls, trim)); group.position.set(lot.x, 0, lot.z); group.rotation.y = lot.turn * Math.PI / 2; root.add(group);
    return { group, walls, trim, squash: { x: 0, v: 0 } as Spring, fade: 1 };
  });
  // The Tickle Ray: a mast with three rings (one lights per zap), a dish that follows the giant, and a pip for every battery it still needs.
  const ray = new Group(), dish = new Group(), ringLit = new Color('#ffd24a'), ringOff = new Color('#474c86');
  ray.position.set(RAY.x, 0, RAY.z); dish.position.y = .15; dish.add(...modelOf(kit, 'ray_dish')); ray.add(dish, ...modelOf(kit, 'ray_base')); root.add(ray);
  const rings = [0, 1, 2].map(index => { const material = scope.own(new MeshBasicMaterial({ color: ringOff })), mesh = new Mesh(kit.part('ray_ring').tint!, material); mesh.position.y = .052 + index * .03; ray.add(mesh); return { mesh, material, pulse: { x: 1, v: 0 } as Spring }; });
  const pips = new InstancedMesh(scope.own(new SphereGeometry(.0058, 10, 8)), scope.own(new MeshBasicMaterial({ color: '#ffffff' })), 10), pipOn = new Color('#ffe14a'), pipOff = new Color('#3d4380');
  pips.frustumCulled = false; root.add(pips); scope.defer(() => pips.dispose());
  // Light pillars: over a shop with a battery on the counter, and over the ray for whoever carries one.
  const pillarShape = new CylinderGeometry(.02, .012, .34, 16, 1, true).translate(0, .17, 0), heights = pillarShape.attributes.position, glow = new Float32Array(heights.count * 3);
  for (let i = 0; i < heights.count; i++) glow.fill(Math.max(0, 1 - heights.getY(i) / .34) ** 1.6 * .3, i * 3, i * 3 + 3);
  pillarShape.setAttribute('color', new Float32BufferAttribute(glow, 3));
  const pillars = new InstancedMesh(scope.own(pillarShape), scope.own(new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide, fog: false })), 5), pillarShop = new Color('#ffd24a'), pillarRay = new Color('#5fe1ff');
  pillars.frustumCulled = false; pillars.renderOrder = 5; root.add(pillars); scope.defer(() => pillars.dispose());

  const flocks = MODELS.map(name => new Flock(scope, kit, name, MAX_CARS, root)), batteries = new Flock(scope, kit, 'battery', MAX_CARS + 4, root), chutes = new Flock(scope, kit, 'chute', MAX_CARS, root), people = new Flock(scope, kit, 'citizen', 64, root);
  const markers = new InstancedMesh(scope.own(new OctahedronGeometry(.0065)), scope.own(new MeshBasicMaterial({ color: '#ffffff', fog: false })), MAX_CARS);
  markers.frustumCulled = false; markers.instanceMatrix.setUsage(DynamicDrawUsage); markers.count = 0; root.add(markers); scope.defer(() => markers.dispose());
  const looks: (CarLook & { squash: Spring; size: Spring })[] = Array.from({ length: MAX_CARS }, () => ({ at: new Vector3(), heading: 0, state: DRIVE, flags: 0, color: new Color(), human: false, squash: { x: 0, v: 0 }, size: { x: 1, v: 0 } }));
  // Townsfolk: three to a block, standing on its pavement until something frightens them.
  const folk = LOTS.flatMap((lot, index) => lot.kind === 'plaza' ? [] : [0, 1, 2].map(k => ({ lot: index, home: (index * 1.37 + k * 1.31) % 4, shirt: SHIRTS[(index * 3 + k * 5) % SHIRTS.length], fear: 0, run: 0, phase: index * 2.1 + k * 4.4 })));
  let count = 0, charged = { x: 1, v: 0 } as Spring;

  return {
    root, looks, get cars() { return count; },
    /** Add a vehicle's scale bounce (it just came back, picked something up). */
    kick(index: number, speed = 6) { if (looks[index]) looks[index].size.v += speed; },
    kickRing(index: number) { if (rings[index]) rings[index].pulse.v += 9; }, kickRay() { charged.v += 7; },
    /**
     * Draw one frame. `wires` are the vehicles (already interpolated); `palms` are the giant's hands in town space, which
     * frighten the townsfolk; `me` is this screen's own vehicle, or −1.
     */
    update(view: View, wires: readonly CarWire[], palms: readonly (readonly [number, number, number] | null)[], head: readonly [number, number, number] | null, me: number, seconds: number, dt: number) {
      const serverFlat = view.flat;
      buildings.forEach((building, index) => {
        if (!building) return;
        const left = serverFlat[index] ?? 0, f = spring(building.squash, left ? 1 : 0, dt), flat = Math.max(0, Math.min(1.1, f));
        // Nearly back: it swells and trembles before it pops.
        const swell = left && left < 1600 ? (1 - left / 1600) * (.12 + Math.sin(seconds * 34) * .05) : 0;
        const wide = 1 + flat * .2 + Math.min(0, f) * .15; building.group.scale.set(wide, Math.max(.05, 1 - f * .95 + swell), wide);
      });
      dish.rotation.y = head ? Math.atan2(head[0] - RAY.x, head[2] - RAY.z) : Math.sin(seconds * .6) * .5;
      const full = spring(charged, 1, dt); ray.scale.set(1 + (full - 1) * .5, full, 1 + (full - 1) * .5);
      rings.forEach((ring, index) => { const lit = index < view.zaps; ring.material.color.copy(lit ? ringLit : ringOff); if (lit) ring.material.color.multiplyScalar(.85 + Math.sin(seconds * 6 + index) * .15); ring.mesh.scale.setScalar(spring(ring.pulse, 1, dt)); ring.mesh.rotation.y = seconds * (index % 2 ? -1.4 : 1.4); });
      for (let pip = 0; pip < view.need; pip++) { const angle = pip / view.need * Math.PI * 2 + seconds * .5, lit = pip < view.charge; pips.setMatrixAt(pip, place(RAY.x + Math.sin(angle) * .041, .012 + (lit ? Math.abs(Math.sin(seconds * 5 + pip)) * .006 : 0), RAY.z + Math.cos(angle) * .041, 0, lit ? 1.25 : .8)); pips.setColorAt(pip, lit ? pipOn : pipOff); }
      pips.count = view.need; pips.instanceMatrix.needsUpdate = true; if (pips.instanceColor) pips.instanceColor.needsUpdate = true;

      // Vehicles.
      const used = [0, 0, 0]; let cargo = 0, floating = 0, marked = 0; count = Math.min(wires.length, MAX_CARS);
      for (let index = 0; index < count; index++) {
        const [x, z, y, heading, state, flags] = wires[index], look = looks[index], seat = view.roster.findIndex(person => person.id === view.drivers[index]), kind = Math.max(0, seat) % 3;
        look.at.set(x / 1000, y / 1000, z / 1000); look.heading = heading * Math.PI / 180; look.state = state; look.flags = flags; look.color.set(view.roster[seat]?.color ?? '#ffffff'); look.human = !view.roster[seat]?.bot;
        const squash = Math.max(0, spring(look.squash, state === FLAT ? 1 : 0, dt)), size = Math.max(.2, spring(look.size, 1, dt)), tumble = state === FLY ? seconds * 11 : 0, wiggle = state === HELD ? Math.sin(seconds * 26) * .35 : state === DIZZY ? Math.sin(seconds * 15) * .16 : 0;
        // Stared at: it shivers. Boosting: it rears up a little.
        const shiver = flags & 8 ? Math.sin(seconds * 70 + index) * .0012 : 0, hop = state === DIZZY ? Math.abs(Math.sin(seconds * 9)) * .006 : 0, rear = flags & 2 && state === DRIVE ? -.16 : 0;
        const matrix = place(look.at.x + shiver, look.at.y + hop + (state === HELD ? -.004 : 0), look.at.z, look.heading + (state === DIZZY ? Math.sin(seconds * 5) * .5 : 0), size * (1 + squash * .55), size * Math.max(.1, 1 - squash * .9), size * (1 + squash * .55), tumble + rear, wiggle + tumble * .7);
        flocks[kind].put(used[kind]++, matrix, look.color);
        if (flags & 1 && state === DRIVE) batteries.put(cargo++, place(look.at.x, ROOF[kind] * size + Math.abs(Math.sin(seconds * 7 + index)) * .003, look.at.z, seconds * 3 + index, 1.15));
        if (state === CHUTE) chutes.put(floating++, place(look.at.x, look.at.y + .012, look.at.z, look.heading, 1.1, 1.1, 1.1, Math.sin(seconds * 3 + index) * .12, Math.cos(seconds * 2.3 + index) * .12));
        if (options.markers === 'all' ? look.human : options.markers === 'mine' && index === me) { markers.setMatrixAt(marked, place(look.at.x, look.at.y + .046 + Math.sin(seconds * 5 + index) * .004, look.at.z, seconds * 3, 1, 1.5, 1)); markers.setColorAt(marked++, look.color); }
      }
      flocks.forEach((flock, kind) => flock.show(used[kind])); chutes.show(floating);
      markers.count = marked; markers.instanceMatrix.needsUpdate = true; if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
      // Shops: a big battery turns over the roof while one is on the counter.
      let lit = 0; const carrying = me >= 0 && !!(looks[me].flags & 1);
      SHOPS.forEach((lotIndex, shop) => {
        const lot = LOTS[lotIndex]; if (!view.stock[shop] || serverFlat[lotIndex]) return;
        batteries.put(cargo++, place(lot.x, HEIGHT.shop + .05 + Math.sin(seconds * 2.4 + shop) * .008, lot.z, seconds * 1.8 + shop, 2.6));
        if (!carrying) { pillars.setMatrixAt(lit, place(lot.x, HEIGHT.shop + .02, lot.z, 0, 1, .8 + Math.sin(seconds * 3 + shop) * .08, 1)); pillars.setColorAt(lit++, pillarShop); }
      });
      if (carrying) { pillars.setMatrixAt(lit, place(RAY.x, .16, RAY.z, 0, 1.5, 1 + Math.sin(seconds * 4) * .1, 1.5)); pillars.setColorAt(lit++, pillarRay); }
      batteries.show(cargo); pillars.count = lit; pillars.instanceMatrix.needsUpdate = true; if (pillars.instanceColor) pillars.instanceColor.needsUpdate = true;

      // Townsfolk: calm on their pavement; a hand overhead or a flattened home sends them running round the block with their arms up.
      folk.forEach((person, index) => {
        const lot = LOTS[person.lot], flat = !!serverFlat[person.lot];
        let scare = flat ? 1 : 0; for (const palm of palms) if (palm && palm[1] < .34) scare = Math.max(scare, 1 - Math.hypot(palm[0] - lot.x, palm[2] - lot.z) / .2);
        person.fear += ((scare > .15 ? Math.max(.5, scare) : 0) - person.fear) * ease(dt, scare > person.fear ? .08 : .7); person.run += dt * person.fear * (5.5 + (index % 3));
        const [ex, ez] = edge(person.home + person.run), reach = HALF - .0065 + (flat ? .012 + Math.sin(person.run * 3 + person.phase) * .008 : 0), jump = person.fear > .1 ? Math.abs(Math.sin(person.run * 6 + person.phase)) * .007 * person.fear : Math.max(0, Math.sin(seconds * 2 + person.phase)) * .0008;
        people.put(index, place(lot.x + ex * reach, jump, lot.z + ez * reach, person.fear > .1 ? Math.atan2(-ex, -ez) + Math.PI / 2 + Math.sin(person.run * 9) * .5 : person.phase + Math.sin(seconds * .7 + person.phase) * .6, 1, 1 + (person.fear > .1 ? Math.sin(person.run * 12) * .12 : 0), 1), person.shirt);
      });
      people.show(folk.length);
    },
    /** Phones: buildings standing between the camera and this screen's vehicle fade so the driver can always see it. */
    fade(eye: Vector3, target: Vector3, dt: number) {
      buildings.forEach((building, index) => {
        if (!building) return;
        const lot = LOTS[index], rise = eye.y - target.y, k = rise > 0 ? Math.min(1, Math.max(0, (HEIGHT[lot.kind] + .03 - target.y) / rise)) : 0;
        const hides = HEIGHT[lot.kind] * building.group.scale.y > .03 && segmentDistance(lot.x, lot.z, target.x, target.z, target.x + (eye.x - target.x) * k, target.z + (eye.z - target.z) * k) < HALF * .9;
        building.fade += ((hides ? .2 : 1) - building.fade) * ease(dt, .11); building.walls.opacity = building.trim.opacity = building.fade > .985 ? 1 : building.fade;
      });
    },
    plaza: LOTS[PLAZA],
  };
}
export type Town = ReturnType<typeof buildTown>;
