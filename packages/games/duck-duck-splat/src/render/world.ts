/**
 * The scene every screen draws: the kitchen, the chefs and their staff, what is in the air, the big one, the gadget in the
 * wearer's hand and the mess. The glasses, the TV and each phone build the same world and call `update` every frame with the
 * public view, the server instant they are presenting and the wearer's pose as they have it; only the camera differs.
 *
 * Stereo budget for the glasses: the kitchen is one unlit draw, a chef at the counter is four and a name, the whole of the
 * kitchen staff is two, a flight is one plus its approach ring, bursts are one Points object. Lambert and basic materials
 * only, projected contact shadows, no render targets, cut-outs instead of blending.
 */
import { BufferAttribute, BufferGeometry, CircleGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, Points, PointsMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3, type CanvasTexture, type Object3D, type Scene } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { XR_LAYERS, showOnlyTo } from '../../../../party-xr/src/layers';
import { yawOf, type Vec3, type XrPose } from '../../../../party-xr/src/pose';
import type { XrSfx } from '../../../../party-xr/src/sfx';
import { OWN, verdictSound, earOf } from '../audio';
import { extents, shotAt } from '../flight';
import { AMMO, ARENA, CAKE, FLAG, GADGET, KINDS, WEARER, type Kind, type KitchenId, type Result, type Shot, type View } from '../model';
import type { Blob } from '../visor';
import { buildAvatar } from './avatar';
import { buildChefs } from './chefs';
import { VISOR_LAYER, buildEyes } from './eyes';
import { BIG_TINT, CREAM, GOLD, LIME, SPLAT_TINT, STEEL, SUN, merged, part, type Kit } from './kit';

const UP = new Vector3(0, 1, 0), a = new Vector3(), b = new Vector3(), q = new Quaternion(), inverse = new Quaternion();
/** A pool of round particles: `burst` throws some out from a point, `jet` sends one along a line, `step` moves them. One draw call. */
function spray(scope: ResourceScope, map: CanvasTexture, size: number, grain = .055) {
  const places = new Float32Array(size * 3).fill(-99), shades = new Float32Array(size * 3), speeds = new Float32Array(size * 3), lives = new Float32Array(size), geometry = scope.own(new BufferGeometry()), tint = new MeshBasicMaterial().color; let cursor = 0;
  geometry.setAttribute('position', new BufferAttribute(places, 3)); geometry.setAttribute('color', new BufferAttribute(shades, 3));
  const points = new Points(geometry, scope.own(new PointsMaterial({ size: grain, map, alphaTest: .5, vertexColors: true, sizeAttenuation: true, toneMapped: false }))); points.frustumCulled = false;
  const one = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) => { const i = cursor = (cursor + 1) % size; places.set([x, y, z], i * 3); shades.set([tint.r, tint.g, tint.b], i * 3); speeds.set([vx, vy, vz], i * 3); lives[i] = life; };
  return {
    points,
    clear() { places.fill(-99); lives.fill(0); geometry.attributes.position.needsUpdate = true; },
    burst(at: ArrayLike<number>, color: string, count: number, speed: number) { tint.set(color); for (let n = 0; n < count; n++) { const theta = Math.random() * Math.PI * 2, s = speed * (.4 + Math.random() * .6); one(at[0], at[1], at[2], Math.cos(theta) * s, (Math.random() * 2 - .6) * s, Math.sin(theta) * s, .5 + Math.random() * .4); } },
    jet(at: ArrayLike<number>, along: ArrayLike<number>, color: string, speed: number) { tint.set(color); const j = () => (Math.random() - .5) * .8; one(at[0], at[1], at[2], along[0] * speed + j(), along[1] * speed + j() + .6, along[2] * speed + j(), .42); },
    step(dt: number) {
      for (let i = 0; i < size; i++) { if (lives[i] <= 0) continue; lives[i] -= dt; speeds[i * 3 + 1] -= 3.2 * dt; for (let k = 0; k < 3; k++) places[i * 3 + k] += speeds[i * 3 + k] * dt; if (lives[i] <= 0 || places[i * 3 + 1] < 0) { lives[i] = 0; places[i * 3 + 1] = -99; } }
      geometry.attributes.position.needsUpdate = true; geometry.attributes.color.needsUpdate = true;
    },
  };
}

export type Role = 'wearer' | 'tv' | 'phone';
export type WorldOptions = {
  role: Role; sfx: XrSfx; miniature?: number;
  /** A flight (or a gadget's doing) has been decided on this screen: the TV and phones wait until their delayed clock reaches it. */
  onResult?(result: Result): void;
};
export type WorldFrame = {
  view: View;
  /** The server instant this screen is presenting. */
  clock: number; dt: number;
  /** The wearer in the stage frame, as this screen has them. */
  pose: XrPose | null;
  /** Cream on the visor as this screen has it: the glasses wipe ahead of the server. */
  cream: readonly Blob[];
  /** A replay: flights still to launch (the chefs wind up for them), marks only up to `until` tenths of a second, and no turn sounds. */
  replay?: { tape: readonly Shot[]; coming: readonly Shot[]; until: number };
};
type Flying = { shot: Shot; mesh: Object3D; halo: Mesh; result: Result | null };
const bits = (n: number) => { let count = 0; for (; n; n >>= 1) count += n & 1; return count; };

export function buildWorld(scope: ResourceScope, scene: Scene, kit: Kit, options: WorldOptions) {
  const stage = new Group(), { sfx, role } = options;
  const sky = new HemisphereLight('#fff1dc', '#5560b0', 2.3), sun = new DirectionalLight('#ffe6c0', 1.5); sun.position.set(1.2, 4, 3); if (!options.miniature) scene.add(sky, sun, stage);
  scope.defer(() => { sky.removeFromParent(); sun.removeFromParent(); stage.removeFromParent(); });
  const lit = scope.own(new MeshLambertMaterial({ vertexColors: true })), gold = scope.own(new MeshLambertMaterial({ vertexColors: true, color: '#ffe08a', emissive: '#8a6200' })), flat = scope.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  // The kitchen is a backdrop: in see-through glasses the chefs stand in the wearer's own room instead.
  const arena = showOnlyTo(new Mesh(scope.own(new BufferGeometry()), flat), 'backdrop'); arena.visible = false; stage.add(arena);
  // The spot is for everyone: a bright ring whose outer edge is the limit of the wearer's feet.
  const spot = new Mesh(merged(scope, [part(new RingGeometry(ARENA.ring - .05, ARENA.ring, 48), SUN), ...Array.from({ length: 12 }, (_, i) => part(new RingGeometry(ARENA.ring + .03, ARENA.ring + .08, 4, 1, i * Math.PI / 6, .2), CREAM))]), flat);
  spot.rotation.x = -Math.PI / 2; spot.position.y = .012; stage.add(spot);
  const chefs = buildChefs(scope, kit, stage, lit, gold, role !== 'phone'), avatar = role === 'wearer' ? null : buildAvatar(scope, kit), eyes = buildEyes(scope, kit);
  if (avatar) stage.add(avatar.group);
  const air = spray(scope, kit.dot, 260, .055 * (options.miniature ?? 1)), mess = spray(scope, kit.dot, 160, .07); mess.points.layers.set(XR_LAYERS.outside); stage.add(air.points, mess.points);
  // The big one: as many tiers as the room has charged, on its stand and then in the air.
  const cake = new Group(), tiers = [0, 1, 2, 3].map(() => new Mesh(kit.tiers.bakery[0], lit)); cake.add(...tiers); cake.visible = false; stage.add(cake);
  // The gadget in the wearer's hand. Through their own eyes the wok lid is only its rim: a shield they can still see the food through.
  const tool = new Mesh(kit.ammo.can, lit), rim = new Mesh(scope.own(new RingGeometry(GADGET.shield - .03, GADGET.shield, 40)), scope.own(new MeshBasicMaterial({ color: STEEL, fog: false, toneMapped: false }))); tool.visible = rim.visible = false; rim.layers.set(XR_LAYERS.wearer); stage.add(tool, rim);
  // The wearer's own hands, for a view with no real hands in it (VR, a stand-in).
  const mitts = [0, 1].map(() => { const mesh = new Mesh(scope.own(new SphereGeometry(.07, 12, 8)), scope.own(new MeshLambertMaterial({ color: '#ffffff' }))); mesh.layers.set(XR_LAYERS.wearer); mesh.visible = false; stage.add(mesh); return mesh; });
  const ringShape = scope.own(new RingGeometry(1, 1.13, 40)), rings = new Map<Kind, MeshBasicMaterial>(), ring = (kind: Kind) => { let paint = rings.get(kind); if (!paint) rings.set(kind, paint = scope.own(new MeshBasicMaterial({ color: SPLAT_TINT[kind], depthTest: false, depthWrite: false, fog: false, toneMapped: false }))); return paint; };
  const shadowShape = scope.own(new CircleGeometry(1, 20).rotateX(-Math.PI / 2)), shadowPaint = scope.own(new MeshBasicMaterial({ color: '#05071a', transparent: true, opacity: .35, depthWrite: false })), cakeShadow = new Mesh(shadowShape, shadowPaint); cakeShadow.visible = false; stage.add(cakeShadow);
  const flying = new Map<number, Flying>(), settled = new Set<number>();
  /** The big one after a punch: where it was hit and when. It goes back over the counter by this screen's clock, so a replay shows it too. */
  let sent: { from: ArrayLike<number>; at: number } | null = null;
  let turn = -1, wearer = -2, kitchen: KitchenId = 'bakery', drawn: KitchenId | null = null, phase = '', stageName = '', heard = 0, tickAt = 0, volleyTick = 0, rolling = false, charge = 0, pumpAt = 0, sprayAt = 0, bounceAt = -1e9, shiftCalled = 0, fireWas = 0, learnt = 0, measured = 0, holding: Kind | null = null, listener: { p: Vec3; yaw: number } | null = null, handsOn = true;
  const pan = (at: ArrayLike<number>) => { if (!listener) return 0; const dx = at[0] - listener.p[0], dz = at[2] - listener.p[2], length = Math.hypot(dx, dz) || 1; return earOf((dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw)) / length); };
  // The TV is the room's speaker and plays everything. The glasses play what is coming at their wearer and what their own body did; a phone plays its own thumb.
  let reviewing = false;
  const play = (name: string, more?: { pan?: number; gain?: number }) => { if (role === 'tv' || role === 'wearer' && OWN.has(name)) sfx.play(name, more); };
  const clear = () => { for (const item of flying.values()) { if (item.mesh !== cake) item.mesh.removeFromParent(); item.halo.removeFromParent(); } flying.clear(); settled.clear(); air.clear(); mess.clear(); sent = null; cake.visible = cakeShadow.visible = false; };
  const stack = (count: number) => tiers.forEach((tier, index) => { tier.geometry = kit.tiers[kitchen][index]; tier.visible = index < count; tier.position.y = index * .3 - count * .15; });
  const palm = (pose: XrPose, side: 'left' | 'right') => pose.palms?.[side] ?? pose.hands?.[side] ?? null;

  /** A flight has been decided on this screen: burst, sound, and tell whoever is listening. `at` is where it was. */
  function land(result: Result, at: ArrayLike<number> | null) {
    // A punch this screen did not see coming (it stalled, or has only just opened) still sends the big one back, from in front of the spot.
    const tint = SPLAT_TINT[result.kind], big = BIG_TINT[kitchen], where = at ?? (result.on !== undefined && result.on >= 0 ? chefs.face(result.on, a)?.toArray() ?? null : result.verdict === 'punch' ? [0, 1.4, -.5] : result.verdict === 'burn' ? avatar?.head.toArray() ?? [0, 1.6, 0] : null);
    if (where) switch (result.verdict) {
      case 'hit': case 'soak': mess.burst(where, tint, result.verdict === 'hit' ? 28 : 16, 1.7); if (result.g) air.burst(where, GOLD, 24, 2.6); break;
      case 'land': mess.burst(where, big[0], 70, 3); mess.burst(where, big[1], 50, 2.2); air.burst(where, big[0], 40, 3.4); break;
      case 'punch': air.burst(where, big[1], 36, 3); sent = { from: where, at: result.at }; break;
      case 'back': air.burst(where, holding === 'wok' ? STEEL : tint, 16, 2.4); break;
      case 'pop': air.burst(where, SPLAT_TINT.balloon, 30, 3); break;
      case 'stuck': air.burst(where, LIME, 22, 1.6); break;
      case 'burn': mess.burst(where, '#ff5a1e', 18, 1.4); break;
      case 'caught': air.burst(where, SUN, 30, 2.2); break;
      case 'creamed': air.burst(where, CREAM, 30, 2); break;
      default: if (where[1] < .3 && result.verdict !== 'void') air.burst([where[0], .05, where[2]], tint, 10, 1);
    }
    // The bell creams the whole counter at once.
    if (result.kind === 'bell' && result.verdict === 'creamed') for (const chef of chefs.chefs) { const face = chefs.face(chef.index, a); if (face) air.burst(face.toArray(), CREAM, 16, 2.2); }
    if (result.kind === 'cake' && !sent) cake.visible = cakeShadow.visible = false;
    const side = where ? pan(where) : 0; for (const name of result.verdict === 'back' && holding === 'wok' ? ['clang'] : verdictSound(result)) play(name, { pan: side });
    if (result.o !== undefined) play('assist');
    if (!reviewing) options.onResult?.(result);
  }

  return {
    stage, arena, avatar, eyes, chefs,
    /** Draw the wearer's own hands (false in see-through glasses, where the real ones are in view). */
    set hands(on: boolean) { handsOn = on; },
    /** Forget every flight and verdict, so the same ones can be shown again (a replay) or dropped (a new turn). */
    reset: clear,
    update({ view, clock, dt, pose, cream, replay }: WorldFrame) {
      reviewing = !!replay && role === 'phone';
      const wall = reviewing ? clock : performance.now(), live = view.phase === 'live';
      air.step(dt); mess.step(dt);
      if (view.turn !== turn) { turn = view.turn; clear(); }
      if (view.base.wearer !== wearer) { wearer = view.base.wearer; const who = view.base.roster[wearer]; if (who) avatar?.dye(who.color); }
      kitchen = view.base.kitchen; if (!options.miniature && drawn !== kitchen) { const geometry = kit.arena(kitchen); arena.visible = !!geometry; if (geometry) { arena.geometry = geometry; drawn = kitchen; } }
      chefs.seat(view, wall);
      // The order card names the recipient. Nearby labels can cover the entire target on a phone.
      for (const chef of chefs.chefs) if (chef.tag) chef.tag.visible = view.phase !== 'finale' && view.phase !== 'done' && !replay;
      // Only the glasses hear in the wearer's left and right: the TV stands wherever it stands in the room, so it plays everything in the middle.
      listener = pose && role === 'wearer' ? { p: pose.head.p, yaw: yawOf(pose.head.q) } : null;
      // The turn's own sounds: each phase and stage, the last seconds, the volley's roll and count, a shift called, the pump of the big one, a lesson learnt.
      if (!replay) {
        if (view.phase !== phase) { if (view.phase === 'live' && phase !== 'paused') play('start'); else if (view.phase === 'recap') play('end'); else if (view.phase === 'paused') play('pause'); else if (view.phase === 'handoff' && phase) { play('next'); play(`kitchen-${kitchen}`); } else if (view.phase === 'finale') play('finale'); phase = view.phase; }
        if (live && view.stage !== stageName) { if (view.stage === 'frenzy') play('frenzy'); else if (view.stage === 'charge') play('alarm'); else if (view.stage === 'cake') play('launch'); }
        stageName = view.stage;
        const seconds = Math.ceil(view.left / 1000); if (live && seconds <= 5 && seconds !== tickAt && (view.stage === 'frenzy' || view.stage === 'charge')) { tickAt = seconds; play('tick'); }
        const count = view.volleyAt ? Math.ceil((view.volleyAt - clock) / 1000) : 0; if (count !== volleyTick) { if (count > 0) play('tick', { gain: 1.4 }); else if (volleyTick === 1) play('go'); volleyTick = count; }
        if (!!view.volleyAt !== rolling) { rolling = !!view.volleyAt; if (rolling) play('roll'); }
        if (view.shiftAt !== shiftCalled) { shiftCalled = view.shiftAt; if (shiftCalled) play('shift'); }
        if (view.cake[0] !== charge) { if (view.cake[0] > charge && wall - pumpAt > 90) { pumpAt = wall; play('pump', { gain: .5 + view.cake[0] / 100 }); } bounceAt = wall; charge = view.cake[0]; }
        if (fireWas && !view.fire && clock < fireWas - 150) play('fanned'); fireWas = view.fire;
        const passed = view.lesson ? bits(view.lesson[1]) : 0; if (passed > learnt) play('learnt'); learnt = passed;
        const got = view.calib?.[0] ?? 0; if (got > measured) play('measured'); measured = got;
      }
      const all = replay ? [...view.shots, ...replay.coming] : view.shots;
      chefs.update({ view, clock, wall, dt, shots: all, results: view.results, onWind: chef => play('wind', { pan: pan(chef.from.hand), gain: .7 }) });
      // A special in the hand sparkles, and so does anything golden: the wearer can see which chef to watch.
      for (const chef of chefs.chefs) if (dt > 0 && chef.flags && Math.random() < .35) air.burst([chef.from.hand[0], chef.from.hand[1] + .5, chef.from.hand[2]], chef.flags & FLAG.gold ? GOLD : SUN, 1, .9);
      avatar?.update(pose, replay ? 1 : dt, view.stand, view.marks, replay?.until, { stuck: [view.stuck[0] > clock, view.stuck[1] > clock], fire: view.fire > clock });

      // Flights: follow each launch record until this screen's clock reaches its verdict.
      for (const shot of view.shots) {
        if (flying.has(shot.id)) continue;
        const whole = shot.kind === 'cake', mesh = whole ? cake : new Mesh(kit.ammo[shot.kind as Exclude<Kind, 'cake'>], shot.g ? gold : lit), halo = new Mesh(ringShape, ring(shot.kind)); halo.layers.set(VISOR_LAYER); halo.renderOrder = 700; halo.visible = false;
        if (whole) stack(shot.tiers ?? 1); else mesh.rotation.order = 'YXZ'; stage.add(mesh, halo); flying.set(shot.id, { shot, mesh, halo, result: null });
        // One whistle for a special's three, and none again for a replay.
        if (shot.id > heard && !replay) { heard = shot.id; const side = pan(shot.from), first = !shot.s || shot.s === shot.id; if (shot.by >= 0 && first) play('throw', { pan: side, gain: .7 }); if (shot.by !== WEARER && first) play(`fly-${shot.kind}`, { pan: side }); if (shot.s === shot.id) play('special', { pan: side }); if (shot.g) play('gold', { pan: side }); }
      }
      for (const result of view.results) {
        const item = flying.get(result.id); if (item) { item.result ??= result; continue; }
        // A verdict with no flight on this screen (the cannon's spray, the bell, a burn, or a flight that came and went while this screen stalled).
        if (settled.has(result.id) || clock < result.at) continue;
        if (clock - result.at < 1500) {
          // A seek can land just after a punch. Rebuild the correct cake and its takeoff point from the clip.
          const source = replay?.tape.find(shot => shot.id === result.id);
          if (source?.kind === 'cake') stack(source.tiers ?? 1);
          land(result, source ? shotAt(source, result.at) : null);
        }
        settled.add(result.id);
      }
      for (const id of settled) if (!view.results.some(result => result.id === id)) settled.delete(id);
      if (pose) q.set(...pose.head.q);
      for (const [id, item] of flying) {
        const { shot, mesh, halo, result } = item;
        if (result ? clock >= result.at : !view.shots.some(other => other.id === id) && clock > shot.t0 + shot.ms + 2500) {
          if (mesh !== cake) mesh.removeFromParent(); halo.removeFromParent(); flying.delete(id);
          if (result) { settled.add(id); land(result, shotAt(shot, result.at)); }
          continue;
        }
        const at = shotAt(shot, clock), ahead = shotAt(shot, clock + 30), progress = Math.max(0, Math.min(1, (clock - shot.t0) / shot.ms)), [rx, ry] = extents(shot), ammo = AMMO[shot.kind], wobble = Math.sin(wall / 70);
        mesh.visible = clock >= shot.t0; mesh.position.set(at[0], at[1], at[2]); a.set(ahead[0] - at[0], ahead[1] - at[1], ahead[2] - at[2]); if (a.lengthSq() > 1e-9) a.normalize(); else a.set(0, 0, 1);
        if (shot.kind === 'cake') { mesh.rotation.set(Math.sin(wall / 210) * .07, 0, Math.sin(wall / 170) * .09); mesh.scale.setScalar(1 + Math.sin(wall / 90) * .03); cakeShadow.visible = true; cakeShadow.position.set(at[0], .02, at[2]); cakeShadow.scale.setScalar(rx * (1.5 - at[1] * .25)); }
        // Drawn as it is judged: flat things fly flat, tall things upright, the ring faces the way it is going, and what is thrown cream first arrives cream first.
        else if (ammo.shape === 'disc') mesh.rotation.set(0, wall / 70, 0);
        else if (ammo.shape === 'stick') mesh.rotation.set(0, wall / 160, 0);
        else if (ammo.shape === 'ring') mesh.rotation.set(0, Math.atan2(shot.to[0] - shot.from[0], shot.to[2] - shot.from[2]), wall / 260);
        else if (ammo.splash || ammo.sticky) { mesh.rotation.set(0, 0, Math.sin(wall / 150) * .2); mesh.scale.set(1 + .08 * wobble, 1 - .08 * wobble, 1 + .08 * wobble); }
        else if (shot.by === -1) mesh.rotation.set(Math.sin(wall / 300) * .3, wall / 240, 0);
        else if (!ammo.pay && !ammo.curve) mesh.quaternion.setFromUnitVectors(UP, a);
        else mesh.rotation.set(wall / 130, wall / 170, 0);
        if ((shot.by === -1 && shot.kind !== 'cake' || shot.g) && Math.random() < .5) air.burst(at, shot.g ? GOLD : SUN, 1, .5);
        if (ammo.fire && Math.random() < .4) air.burst(at, '#ff8a1e', 1, .4);
        // The approach ring closes on the thing as it arrives: how long you have, and how wide or tall it is, at a glance.
        halo.visible = !!pose && shot.by !== WEARER && mesh.visible && progress < 1; halo.position.copy(mesh.position); halo.quaternion.copy(q); const grow = .04 + .5 * (1 - progress); halo.scale.set(rx + grow, ry + grow, 1);
      }

      // The big one on its stand while the room charges it.
      if (live && view.stage === 'charge') { const bounce = Math.max(0, 1 - (wall - bounceAt) / 160); stack(view.cake[1]); cake.visible = true; cakeShadow.visible = false; cake.rotation.set(0, 0, 0); cake.scale.set(1 + bounce * .1, 1 - bounce * .12, 1 + bounce * .1); cake.position.set(ARENA.cakeFrom[0], 1 + view.cake[1] * .15, ARENA.cakeFrom[2]); }
      else if (sent) {
        // Punched: back where it came from, tumbling, and it bursts over the chefs as they are creamed.
        const k = (clock - sent.at) / CAKE.backMs, home = [0, 1.45, -ARENA.radius], big = BIG_TINT[kitchen];
        if (k >= 0 && k < 1) { cake.visible = true; cakeShadow.visible = false; cake.position.set(sent.from[0] * (1 - k), sent.from[1] + (home[1] - sent.from[1]) * k + Math.sin(k * Math.PI) * .6, sent.from[2] + (home[2] - sent.from[2]) * k); cake.rotation.set(-k * 5, 0, .3 * Math.sin(k * 9)); cake.scale.setScalar(1 - .2 * k); }
        else { if (k >= 1) { air.burst(home, big[0], 90, 4.4); air.burst(home, big[1], 70, 3.4); for (const chef of chefs.chefs) { const face = chefs.face(chef.index, a); if (face) air.burst(face.toArray(), big[1], 14, 2.2); } play('splat', { gain: 1.3 }); play('cheer'); } sent = null; cake.visible = false; }
      } else if (![...flying.values()].some(item => item.mesh === cake)) cake.visible = cakeShadow.visible = false;

      // The gadget in the wearer's hand: the cannon and its jet while they pinch, the wok lid held up, the bell waiting to be rung.
      const [gadget, until, , side] = view.gadget; holding = live && gadget >= 0 && until > clock && pose ? KINDS[gadget] : null;
      tool.visible = !!holding && !(role === 'wearer' && holding === 'wok'); rim.visible = holding === 'wok';
      if (holding && pose) {
        const { o, d } = pose.ray, eye = pose.head.p, hand = (side === 1 ? palm(pose, 'left') : side === 2 ? palm(pose, 'right') : null) ?? palm(pose, 'right') ?? palm(pose, 'left');
        tool.geometry = kit.ammo[holding as 'can' | 'wok' | 'bell']; b.set(0, 0, -1).applyQuaternion(q);
        if (holding === 'can') {
          // A ray from a hand carries the can. A ray from the eyes (gaze with no hand tracked, a stand-in's pointer) would put it
          // in the wearer's face, over whoever they are aiming at: then it is held low and to the right, still pointed where the ray goes.
          const own = Math.hypot(o[0] - eye[0], o[1] - eye[1], o[2] - eye[2]) < .06 ? 1 : 0;
          tool.position.set(o[0] + d[0] * .32 - own * d[2] * .17, o[1] + d[1] * .32 - own * .2, o[2] + d[2] * .32 + own * d[0] * .17);
          a.set(o[0] + d[0] * ARENA.radius - tool.position.x, o[1] + d[1] * ARENA.radius - tool.position.y, o[2] + d[2] * ARENA.radius - tool.position.z).normalize(); tool.quaternion.setFromUnitVectors(UP, a);
          if (pose.select) { for (let n = 0; n < 3; n++) air.jet([tool.position.x + a.x * .15, tool.position.y + a.y * .15, tool.position.z + a.z * .15], [a.x, a.y, a.z], CREAM, 8.5); if (wall - sprayAt > 160) { sprayAt = wall; play('spray', { gain: .7 }); } }
        } else if (holding === 'wok') {
          // Where the rules hold the shield: the hand that caught it, else the other, else out in front of the eyes.
          if (hand) tool.position.set(hand[0], hand[1], hand[2]); else tool.position.set(eye[0] + b.x * GADGET.ahead, eye[1] + b.y * GADGET.ahead, eye[2] + b.z * GADGET.ahead);
          tool.quaternion.setFromUnitVectors(UP, b); rim.position.copy(tool.position); rim.quaternion.copy(q);
        } else {
          if (hand) tool.position.set(hand[0], hand[1] + .06, hand[2]); else tool.position.set(eye[0] + b.x * .4, eye[1] - .28, eye[2] + b.z * .4);
          tool.rotation.set(0, wall / 600, Math.sin(wall / 120) * .08); if (Math.random() < .2) air.burst(tool.position.toArray(), SUN, 1, .5);
        }
      }
      if (role === 'wearer') mitts.forEach((mitt, index) => { const at = pose && palm(pose, index ? 'right' : 'left'), stuck = view.stuck[index] > clock; mitt.visible = (handsOn || stuck) && !!at; if (at) { mitt.position.set(at[0], at[1], at[2]); mitt.material.color.set(stuck ? LIME : '#ffffff'); mitt.scale.setScalar(stuck ? 1.5 : 1); } });

      // Through the wearer's eyes: cream, flames, and a warning for whatever is outside the view.
      if (role === 'phone') return;
      eyes.cream(cream); eyes.fire(live && view.fire > clock, wall); eyes.begin();
      if (pose && live) {
        inverse.copy(q).invert(); const [ex, ey, ez] = pose.head.p, seen = (x: number, y: number, z: number) => b.set(x - ex, y - ey, z - ez).applyQuaternion(inverse);
        for (const { shot, mesh } of flying.values()) if (shot.by !== WEARER && mesh.visible) eyes.cue(seen(mesh.position.x, mesh.position.y, mesh.position.z), shot.kind, 1 - (shot.t0 + shot.ms - clock) / 1500);
        if (view.stage === 'charge') eyes.cue(seen(ARENA.cakeFrom[0], ARENA.cakeFrom[1], ARENA.cakeFrom[2]), 'cake', .6);
        for (const chef of chefs.chefs) if (chef.winding) eyes.cue(seen(chef.from.at[0], 1.3, chef.from.at[2]), view.base.roster[chef.index]?.color ?? CREAM, .15);
      }
      eyes.end();
    },
  };
}
export type World = ReturnType<typeof buildWorld>;
