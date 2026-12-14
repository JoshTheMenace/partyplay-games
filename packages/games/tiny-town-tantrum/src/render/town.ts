/**
 * The town as every screen draws it: the island, buildings that squash and pop back, the battery shops, the Tickle Ray,
 * the vehicles and the townsfolk. Everything here is driven by the public view; nothing is simulated except bounce.
 */
import { AdditiveBlending, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, OctahedronGeometry, PlaneGeometry, RingGeometry, SphereGeometry, Vector3, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { segmentDistance } from '../gesture';
import { CAR, CHAIN, CHUTE, D, DIZZY, DRIVE, FLAT, FLY, HALF, HAND, HEIGHT, HELD, LOTS, MEGA, PINCH_DELAY, PLANS, PLAZA, RAY, SHOPS, SPAWNS, W, waypoint, type CarWire, type View } from '../model';
import { buildGround } from './ground';
import { Flock, fadeMaterial, modelOf, paintedGeometry, place, spring, type Kit, type Spring } from './kit';

const WALLS = ['#ffe7a2', '#ff9f85', '#91e1ff', '#c4aeff', '#b9f385'], SHIRTS = ['#ff5748', '#28c6e7', '#ffd24a', '#b58aff', '#78d955', '#ff9f43', '#f368e0', '#fff6e5'].map(value => new Color(value));
const MODELS = ['car', 'van', 'truck'] as const, ROOF = [.021, .023, .013], MAX_CARS = SPAWNS.length, ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const LANDMARKS = [
  { lot: 1, base: 'wheel_stand', moving: 'wheel', height: .097 },
  { lot: 3, base: 'lighthouse', moving: 'beacon', height: .12 },
  { lot: 9, base: 'observatory', moving: 'planet', height: .132 },
];
/** A single instanced shadow pass for the entire town. The roofs cast farther than car wheels. */
function shadowMap() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.shadowBlur = 7; c.shadowColor = c.fillStyle = '#fff';
  c.beginPath(); c.roundRect(7, 7, 50, 50, 14); c.fill(); return new CanvasTexture(canvas);
}
/** A point on the edge of the unit square, `s` running 0 to 4 round it. */
const edge = (s: number): [number, number] => { const k = ((s % 4) + 4) % 4, side = Math.floor(k), t = (k - side) * 2 - 1; return side === 0 ? [t, -1] : side === 1 ? [1, t] : side === 2 ? [-t, 1] : [-1, -t]; };

export type CarLook = { at: Vector3; heading: number; state: number; flags: number; color: Color; human: boolean };
export function buildTown(scope: ResourceScope, kit: Kit, parent: Object3D, options: { fades: boolean; markers: 'all' | 'mine' | 'none' }) {
  const root = new Group(); parent.add(root); scope.defer(() => root.removeFromParent());
  root.add(...modelOf(kit, 'island'));
  const ground = buildGround(scope, root);
  const houses = ['shop', 'tower', 'cottage', 'house'].map(name => ({
    name, flock: options.fades ? null : new Flock(scope, kit, name, LOTS.length, root), used: 0,
  }));
  const buildings = LOTS.map(lot => {
    if (lot.kind === 'plaza') return null;
    const group = new Group(), walls = new Color(lot.kind === 'shop' ? '#ffffff' : WALLS[lot.tint]);
    const house = houses.find(item => item.name === lot.kind)!, trim = options.fades ? scope.own(kit.paint.clone()) : kit.paint;
    if (options.fades) { group.add(new Mesh(paintedGeometry(scope, kit.part(lot.kind), walls), trim)); root.add(group); }
    group.position.set(lot.x, 0, lot.z); group.rotation.y = lot.turn * Math.PI / 2;
    return { group, house, walls, trim, squash: { x: 0, v: 0 } as Spring, fade: 1 };
  });
  const landmarks = LANDMARKS.map(item => {
    const group = new Group(), moving = new Group(), block = buildings[item.lot]!;
    group.add(...modelOf(kit, item.base, undefined, block.trim), moving);
    moving.add(...modelOf(kit, item.moving, undefined, block.trim)); moving.position.y = item.height;
    group.position.copy(block.group.position); group.rotation.y = -.29; root.add(group);
    return { group, moving, block };
  });
  // The Tickle Ray shows one ring per zap. For larger targets, twelve dots show proportional progress.
  const ray = new Group(), dish = new Group(), ringLit = new Color('#ffd24a'), ringOff = new Color('#474c86');
  const rayPaint = options.fades ? scope.own(kit.paint.clone()) : kit.paint;
  ray.position.set(RAY.x, 0, RAY.z); dish.position.y = .15; dish.add(...modelOf(kit, 'ray_dish', undefined, rayPaint)); ray.add(dish, ...modelOf(kit, 'ray_base', undefined, rayPaint)); root.add(ray);
  const rings = new InstancedMesh(kit.part('ray_ring').tint!, scope.own(new MeshBasicMaterial()), RAY.zaps);
  const pulses = Array.from({ length: RAY.zaps }, () => ({ x: 1, v: 0 })), litColor = new Color();
  rings.frustumCulled = false; ray.add(rings); scope.defer(() => rings.dispose());
  const pips = new InstancedMesh(scope.own(new SphereGeometry(.0058, 8, 5)), scope.own(new MeshBasicMaterial({ color: '#ffffff' })), 12), pipOn = new Color('#ffe14a'), pipOff = new Color('#3d4380');
  pips.frustumCulled = false; root.add(pips); scope.defer(() => pips.dispose());
  // Light pillars: over a shop with a battery on the counter, and over the ray for whoever carries one.
  const pillarShape = new CylinderGeometry(.02, .012, .34, 16, 1, true).translate(0, .17, 0), heights = pillarShape.attributes.position, glow = new Float32Array(heights.count * 3);
  for (let i = 0; i < heights.count; i++) glow.fill(Math.max(0, 1 - heights.getY(i) / .34) ** 1.6 * .3, i * 3, i * 3 + 3);
  pillarShape.setAttribute('color', new Float32BufferAttribute(glow, 3));
  const pillars = new InstancedMesh(scope.own(pillarShape), scope.own(new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide, fog: false })), 5), pillarShop = new Color('#ffd24a'), pillarRay = new Color('#5fe1ff');
  pillars.material.forceSinglePass = true; pillars.frustumCulled = false; pillars.renderOrder = 5; root.add(pillars); scope.defer(() => pillars.dispose());

  const flocks = MODELS.map(name => new Flock(scope, kit, name, MAX_CARS, root)), batteries = new Flock(scope, kit, 'battery', MAX_CARS + 4, root), chutes = new Flock(scope, kit, 'chute', MAX_CARS, root), people = new Flock(scope, kit, 'citizen', 42, root);
  const stars = new Flock(scope, kit, 'star', MAX_CARS + 1, root);
  const bubbles = new InstancedMesh(scope.own(new SphereGeometry(.031, 12, 8)), scope.own(new MeshBasicMaterial({ color: '#44ffeb', transparent: true, opacity: .31, depthWrite: false })), MAX_CARS);
  const loops = new InstancedMesh(scope.own(new RingGeometry(.026, .03, 20).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#c4ffff', side: DoubleSide })), MAX_CARS);
  const shadows = new InstancedMesh(scope.own(new PlaneGeometry().rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ map: scope.own(shadowMap()), color: '#161247', transparent: true, opacity: .44, depthWrite: false })), MAX_CARS + LOTS.length);
  shadows.renderOrder = -1;
  const trails = new InstancedMesh(scope.own(new OctahedronGeometry(.006)), scope.own(new MeshBasicMaterial({ color: '#ffe662' })), MAX_CARS * 2);
  const warning = new Mesh(scope.own(new RingGeometry(.86, 1, 36).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#eb2149' })));
  const impact = new Mesh(scope.own(new CircleGeometry(1, 36).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#ff2641', transparent: true, opacity: .44, depthWrite: false })));
  root.add(warning, impact);
  for (const mesh of [bubbles, loops, shadows, trails]) {
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(DynamicDrawUsage); root.add(mesh); scope.defer(() => mesh.dispose());
  }
  const mine = options.markers === 'mine';
  const marker = mine ? new ConeGeometry(.01, .013, 6).rotateZ(Math.PI) : new OctahedronGeometry(.0065);
  const markers = new InstancedMesh(scope.own(marker), scope.own(new MeshBasicMaterial({ color: '#ffffff', fog: false, depthTest: !mine, depthWrite: !mine, transparent: mine })), MAX_CARS);
  markers.renderOrder = mine ? 14 : 0;
  const halo = mine ? new Mesh(scope.own(new RingGeometry(.028, .031, 24).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#fff6e5', transparent: true, opacity: .85, depthWrite: false }))) : null;
  const arrow = mine ? new Mesh(scope.own(new ConeGeometry(.009, .021, 4).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ depthWrite: false, depthTest: false, transparent: true }))) : null;
  if (halo && arrow) { arrow.renderOrder = 13; halo.add(arrow); root.add(halo); }
  markers.frustumCulled = false; markers.instanceMatrix.setUsage(DynamicDrawUsage); markers.count = 0; root.add(markers); scope.defer(() => markers.dispose());
  const looks: (CarLook & { squash: Spring; size: Spring })[] = Array.from({ length: MAX_CARS }, () => ({ at: new Vector3(), heading: 0, state: DRIVE, flags: 0, color: new Color(), human: false, squash: { x: 0, v: 0 }, size: { x: 1, v: 0 } }));
  // Townsfolk: three to a block, standing on its pavement until something frightens them.
  const folk = LOTS.flatMap((lot, index) => lot.kind === 'plaza' ? [] : [0, 1, 2].map(k => ({ lot: index, home: (index * 1.37 + k * 1.31) % 4, shirt: SHIRTS[(index * 3 + k * 5) % SHIRTS.length], fear: 0, run: 0, phase: index * 2.1 + k * 4.4 })));
  const charged = { x: 1, v: 0 } as Spring;
  let count = 0, turn = -1;

  return {
    root, looks, get cars() { return count; },
    /** Add a vehicle's scale bounce (it just came back, picked something up). */
    kick(index: number, speed = 6) { if (looks[index]) looks[index].size.v += speed; },
    kickRing(index: number) { if (pulses[index]) pulses[index].v += 9; }, kickRay() { charged.v += 7; },
    /**
     * Draw one frame. `wires` are the vehicles (already interpolated); `palms` are the giant's hands in town space, which
     * frighten the townsfolk; `me` is this screen's own vehicle, or −1.
     */
    update(view: View, wires: readonly CarWire[], palms: readonly (readonly [number, number, number] | null)[], head: readonly [number, number, number] | null, me: number, seconds: number, dt: number) {
      const serverFlat = view.flat, plan = PLANS[view.district];
      if (turn !== view.turn) {
        turn = view.turn; ground(view.district);
        for (const building of buildings) if (building) building.squash.x = building.squash.v = 0;
        for (const look of looks) { look.squash.x = look.squash.v = look.size.v = 0; look.size.x = 1; }
      }
      for (const house of houses) house.used = 0;
      shadows.count = 0;
      shadows.setMatrixAt(shadows.count++, place(RAY.x + .028, .0014, RAY.z - .018, -.78, .074, 1, .14));
      buildings.forEach((building, index) => {
        if (!building) return;
        building.group.visible = plan[index].kind !== 'park' && LANDMARKS[view.district].lot !== index;
        const left = serverFlat[index] ?? 0, f = spring(building.squash, left ? 1 : 0, dt), flat = Math.max(0, Math.min(1.1, f));
        // Nearly back: it swells and trembles before it pops.
        const swell = left && left < 1600 ? (1 - left / 1600) * (.12 + Math.sin(seconds * 34) * .05) : 0;
        const wide = 1 + flat * .2 + Math.min(0, f) * .15; building.group.scale.set(wide, Math.max(.05, 1 - f * .95 + swell), wide);
        const lot = plan[index], depth = HEIGHT[lot.kind] * building.group.scale.y;
        if (lot.kind !== 'park') shadows.setMatrixAt(shadows.count++, place(lot.x + depth * .215, .0014, lot.z - depth * .153, 0, .118 + depth * .48, 1, .11 + depth * .34));
        if (building.house.flock && building.group.visible) {
          building.group.updateMatrix(); building.house.flock.put(building.house.used++, building.group.matrix, building.walls);
        }
      });
      for (const house of houses) house.flock?.show(house.used);
      landmarks.forEach(({ group, moving, block }, i) => {
        group.visible = view.district === i; if (!group.visible) return;
        group.scale.copy(block.group.scale);
        if (i === 0) moving.rotation.z = seconds * .68;
        else moving.rotation.y = seconds * (i === 1 ? 2.4 : 1.3);
      });
      dish.rotation.y = head ? Math.atan2(head[0] - RAY.x, head[2] - RAY.z) : Math.sin(seconds * .6) * .5;
      const full = spring(charged, 1, dt); ray.scale.set(1 + (full - 1) * .5, full, 1 + (full - 1) * .5);
      pulses.forEach((pulse, index) => {
        rings.setMatrixAt(index, place(0, .052 + index * .03, 0, seconds * (index % 2 ? -1.4 : 1.4), spring(pulse, 1, dt)));
        rings.setColorAt(index, index < view.zaps ? litColor.copy(ringLit).multiplyScalar(.85 + Math.sin(seconds * 6 + index) * .15) : ringOff);
      });
      rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      pips.count = Math.min(12, view.need);
      for (let pip = 0; pip < pips.count; pip++) { const angle = pip / pips.count * Math.PI * 2 + seconds * .5, lit = (pip + 1) * view.need <= view.charge * pips.count; pips.setMatrixAt(pip, place(RAY.x + Math.sin(angle) * .041, .012 + (lit ? Math.abs(Math.sin(seconds * 5 + pip)) * .006 : 0), RAY.z + Math.cos(angle) * .041, 0, lit ? 1.25 : .8)); pips.setColorAt(pip, lit ? pipOn : pipOff); }
      pips.instanceMatrix.needsUpdate = true; if (pips.instanceColor) pips.instanceColor.needsUpdate = true;

      warning.visible = impact.visible = !!view.mark && view.phase === 'live';
      if (view.mark) {
        const [x, z, ms] = view.mark, radius = HAND.squash * (view.chain >= CHAIN ? MEGA : 1);
        warning.position.set(x / 1000, .005, z / 1000); impact.position.copy(warning.position);
        warning.scale.setScalar(radius); impact.scale.setScalar(radius * Math.max(.05, 1 - ms / PINCH_DELAY));
      }

      // Vehicles.
      const used = [0, 0, 0]; let cargo = 0, floating = 0, marked = 0, gold = 0; count = Math.min(wires.length, MAX_CARS);
      loops.count = bubbles.count = trails.count = 0;
      if (halo) halo.visible = false;
      for (let index = 0; index < count; index++) {
        const [x, z, y, heading, state, flags] = wires[index], look = looks[index], seat = view.roster.findIndex(person => person.id === view.drivers[index]), kind = Math.max(0, seat) % 3;
        look.at.set(x / 1000, y / 1000, z / 1000); look.heading = heading * Math.PI / 180; look.state = state; look.flags = flags; look.color.set(view.roster[seat]?.color ?? '#ffffff'); look.human = !view.roster[seat]?.bot;
        const squash = Math.max(0, spring(look.squash, state === FLAT ? 1 : 0, dt)), size = Math.max(.2, spring(look.size, 1, dt)), tumble = state === FLY ? seconds * 11 : 0, wiggle = state === HELD ? Math.sin(seconds * 26) * .35 : state === DIZZY ? Math.sin(seconds * 15) * .16 : 0;
        // Stared at: it shivers. Boosting: it rears up a little.
        const shiver = flags & 8 ? Math.sin(seconds * 70 + index) * .0012 : 0, hop = state === DIZZY ? Math.abs(Math.sin(seconds * 9)) * .006 : 0, rear = flags & 2 && state === DRIVE ? -.16 : 0;
        const matrix = place(look.at.x + shiver, look.at.y + hop + (state === HELD ? -.004 : 0), look.at.z, look.heading + (state === DIZZY ? Math.sin(seconds * 5) * .5 : 0), size * (1 + squash * .55), size * Math.max(.1, 1 - squash * .9), size * (1 + squash * .55), tumble + rear, wiggle + tumble * .7);
        if (view.away.includes(view.drivers[index])) { look.human = false; look.color.set('#73798e'); }
        flocks[kind].put(used[kind]++, matrix, look.color);
        if (Math.abs(look.at.x) < W / 2 && Math.abs(look.at.z) < D / 2) shadows.setMatrixAt(shadows.count++, place(look.at.x + .003, .002, look.at.z - .002, look.heading, .046, 1, .061));
        if (halo && arrow && index === me && state === DRIVE) {
          halo.visible = true; halo.position.copy(look.at); halo.position.y += .003;
          const goal = waypoint(view, look.at.x, look.at.z, !!(flags & 1));
          halo.rotation.y = Math.atan2(look.at.x - goal.x, look.at.z - goal.z);
          arrow.position.set(0, .003, -.043 + .003 * Math.sin(seconds * 6));
          arrow.material.color.set(flags & 1 ? '#38faff' : '#ffde20');
        }
        if (flags & 16 && state === DRIVE) {
          bubbles.setMatrixAt(bubbles.count++, place(look.at.x, .012, look.at.z));
          loops.setMatrixAt(loops.count++, place(look.at.x, .012, look.at.z, seconds * 3, 1, 1, 1, .32));
        }
        if (flags & 2 && state === DRIVE) for (const side of [-1, 1]) {
          const reach = .027 + .005 * Math.sin(seconds * 21 + side);
          trails.setMatrixAt(trails.count++, place(look.at.x + Math.sin(look.heading) * reach + Math.cos(look.heading) * side * .006, .007, look.at.z + Math.cos(look.heading) * reach - Math.sin(look.heading) * side * .006, look.heading, .6, .6, 2.6));
        }
        if (flags & 1 && state === DRIVE) {
          const roof = ROOF[kind] * size + Math.abs(Math.sin(seconds * 7 + index)) * .003;
          if (flags & 32) stars.put(gold++, place(look.at.x, roof + .012, look.at.z, seconds * 3, .56));
          else batteries.put(cargo++, place(look.at.x, roof, look.at.z, seconds * 3 + index, 1.15));
        }
        if (state === CHUTE) chutes.put(floating++, place(look.at.x, look.at.y + .012, look.at.z, look.heading, 1.1, 1.1, 1.1, Math.sin(seconds * 3 + index) * .12, Math.cos(seconds * 2.3 + index) * .12));
        if (options.markers === 'all' ? look.human : options.markers === 'mine' && index === me) { markers.setMatrixAt(marked, place(look.at.x, look.at.y + .046 + Math.sin(seconds * 5 + index) * .004, look.at.z, seconds * 3, 1, 1.5, 1)); markers.setColorAt(marked++, look.color); }
      }
      flocks.forEach((flock, kind) => flock.show(used[kind])); chutes.show(floating);
      for (const mesh of [bubbles, loops, shadows, trails]) mesh.instanceMatrix.needsUpdate = true;
      markers.count = marked; markers.instanceMatrix.needsUpdate = true; if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
      // Shops: a big battery turns over the roof while one is on the counter.
      let lit = 0; const carrying = me >= 0 && !!(looks[me].flags & 1);
      SHOPS.forEach((lotIndex, shop) => {
        const lot = LOTS[lotIndex]; if (!view.stock[shop] || serverFlat[lotIndex]) return;
        const height = HEIGHT.shop + .05 + Math.sin(seconds * 2.4 + shop) * .008;
        if (view.star === shop) stars.put(gold++, place(lot.x, height + .014, lot.z, seconds * 1.8 + shop, 1.54));
        else batteries.put(cargo++, place(lot.x, height, lot.z, seconds * 1.8 + shop, 2.6));
        if (!carrying) { pillars.setMatrixAt(lit, place(lot.x, HEIGHT.shop + .02, lot.z, 0, 1, .8 + Math.sin(seconds * 3 + shop) * .08, 1)); pillars.setColorAt(lit++, pillarShop); }
      });
      if (carrying) { pillars.setMatrixAt(lit, place(RAY.x, .16, RAY.z, 0, 1.5, 1 + Math.sin(seconds * 4) * .1, 1.5)); pillars.setColorAt(lit++, pillarRay); }
      stars.show(gold); batteries.show(cargo); pillars.count = lit; pillars.instanceMatrix.needsUpdate = true; if (pillars.instanceColor) pillars.instanceColor.needsUpdate = true;

      // Townsfolk: calm on their pavement; a hand overhead or a flattened home sends them running round the block with their arms up.
      let drawn = 0;
      folk.forEach((person, index) => {
        if (plan[person.lot].kind === 'park') return;
        const lot = LOTS[person.lot], flat = !!serverFlat[person.lot];
        let scare = flat ? 1 : 0; for (const palm of palms) if (palm && palm[1] < .34) scare = Math.max(scare, 1 - Math.hypot(palm[0] - lot.x, palm[2] - lot.z) / .2);
        person.fear += ((scare > .15 ? Math.max(.5, scare) : 0) - person.fear) * ease(dt, scare > person.fear ? .08 : .7); person.run += dt * person.fear * (5.5 + (index % 3));
        const [ex, ez] = edge(person.home + person.run), reach = HALF - .0065 + (flat ? .012 + Math.sin(person.run * 3 + person.phase) * .008 : 0), jump = person.fear > .1 ? Math.abs(Math.sin(person.run * 6 + person.phase)) * .007 * person.fear : Math.max(0, Math.sin(seconds * 2 + person.phase)) * .0008;
        people.put(drawn++, place(lot.x + ex * reach, jump, lot.z + ez * reach, person.fear > .1 ? Math.atan2(-ex, -ez) + Math.PI / 2 + Math.sin(person.run * 9) * .5 : person.phase + Math.sin(seconds * .7 + person.phase) * .6, 1, 1 + (person.fear > .1 ? Math.sin(person.run * 12) * .12 : 0), 1), person.shirt);
      });
      people.show(drawn);
    },
    /** Fade obstructions on the sight line to the driver. Restore the whole skyline in the overview. */
    fade(eye: Vector3, target: Vector3 | null, dt: number) {
      if (!options.fades) return;
      const behind = (x: number, z: number, radius: number, height: number) => {
        if (!target || height <= .03) return false;
        const rise = eye.y - target.y, k = rise > 0 ? Math.min(1, Math.max(0, (height + .03 - target.y) / rise)) : 0;
        return segmentDistance(x, z, target.x, target.z, target.x + (eye.x - target.x) * k, target.z + (eye.z - target.z) * k) < radius;
      };
      const fade = (value: number, hides: boolean) => target ? value + ((hides ? .14 : 1) - value) * ease(dt, hides ? .055 : .13) : 1;
      const rayFade = fade(rayPaint.opacity, behind(RAY.x, RAY.z, RAY.radius + CAR.radius, .2));
      fadeMaterial(rayPaint, rayFade); fadeMaterial(rings.material, rayFade);
      buildings.forEach((building, index) => {
        if (!building) return;
        const lot = LOTS[index];
        building.fade = fade(building.fade, behind(lot.x, lot.z, HALF * 1.17, HEIGHT[lot.kind] * building.group.scale.y));
        fadeMaterial(building.trim, building.fade);
      });
    },
    plaza: LOTS[PLAZA],
  };
}
export type Town = ReturnType<typeof buildTown>;
