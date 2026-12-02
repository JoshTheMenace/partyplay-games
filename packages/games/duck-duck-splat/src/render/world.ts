/**
 * The scene both screens draw: ring, booths, flights, splats. The glasses and the TV build the same world and call `update`
 * every frame with the public view and the server-clock instant they are presenting.
 *
 * Stereo budget: every booth is one merged vertex-coloured mesh plus a name sign; a flight is one mesh plus its approach
 * ring; bursts are one Points object. Lambert and basic materials only, no shadows, no render targets.
 */
import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, PlaneGeometry, Points, PointsMaterial, Quaternion, RepeatWrapping, RingGeometry, SRGBColorSpace, SphereGeometry, TorusGeometry, Vector3, type Camera, type Object3D, type Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { XR_LAYERS, showOnlyTo } from '../../../../party-xr/src/layers';
import type { XrSfx } from '../../../../party-xr/src/sfx';
import { neutralStage } from '../../../../party-xr/src/stage';
import type { Vec3 } from '../../../../party-xr/src/pose';
import { verdictSound } from '../audio';
import { shotAt } from '../flight';
import { AMMO, ARENA, KINDS, aimPoint, booth, boothAngles, type Booth, type Kind, type Result, type Shot, type View } from '../model';

/** Drawn only by a first-person camera (the glasses, the TV's main view): visor splats and approach rings. Free in party-xr's layer table. */
export const VISOR_LAYER = 7;
const CREAM = '#fff6e5', CORAL = '#ff5748', SUN = '#ffd24a', SKY = '#28c6e7', LIME = '#78d955', INK = '#05071a', WOOD = '#e0a35c';
const SPLAT_TINT: Record<Kind, string> = { pie: CREAM, tomato: CORAL, chicken: SUN, balloon: '#7fe3ff', gold: SUN };
const tint = new Color(), UP = new Vector3(0, 1, 0), AHEAD = new Vector3(0, 0, 1), a = new Vector3(), b = new Vector3(), q = new Quaternion(), stageTurn = new Quaternion();

/** One coloured piece of a merged model. */
function part(geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const piece = geometry.index ? geometry.toNonIndexed() : geometry; if (piece !== geometry) geometry.dispose();
  piece.scale(sx, sy, sz); piece.translate(x, y, z); piece.deleteAttribute('uv'); tint.set(color);
  const count = piece.attributes.position.count, colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { colors[i * 3] = tint.r; colors[i * 3 + 1] = tint.g; colors[i * 3 + 2] = tint.b; }
  piece.setAttribute('color', new BufferAttribute(colors, 3)); return piece;
}
function merged(scope: ResourceScope, parts: BufferGeometry[]) { const geometry = mergeGeometries(parts)!; for (const piece of parts) piece.dispose(); return scope.own(geometry); }

/** The five things that fly. Pie and balloon point +Y along their flight; the chicken's long axis is +Z; the doughnut faces +Z. */
function ammoGeometry(scope: ResourceScope): Record<Kind, BufferGeometry> {
  return {
    pie: merged(scope, [part(new CylinderGeometry(.14, .1, .05, 16), '#dfe6ff'), part(new SphereGeometry(.125, 14, 8), CREAM, 0, .03, 0, 1, .55, 1), part(new SphereGeometry(.032, 8, 6), CORAL, 0, .105, 0)]),
    tomato: merged(scope, [part(new SphereGeometry(.08, 14, 10), CORAL, 0, 0, 0, 1, .92, 1), part(new ConeGeometry(.05, .025, 5), LIME, 0, .075, 0)]),
    chicken: merged(scope, [part(new SphereGeometry(.09, 12, 8), SUN, 0, 0, 0, 1, .85, 1.7), part(new SphereGeometry(.06, 10, 8), SUN, 0, .075, .15), part(new BoxGeometry(.02, .05, .06), CORAL, 0, .14, .15), part(new ConeGeometry(.025, .07, 6).rotateX(Math.PI / 2), '#ff9a3c', 0, .07, .23), part(new CylinderGeometry(.012, .012, .13, 5).rotateX(Math.PI / 2), '#ff9a3c', -.03, -.03, -.2), part(new CylinderGeometry(.012, .012, .13, 5).rotateX(Math.PI / 2), '#ff9a3c', .03, -.03, -.2)]),
    balloon: merged(scope, [part(new SphereGeometry(.12, 14, 10), SKY, 0, 0, 0, 1, 1.15, 1), part(new ConeGeometry(.03, .05, 6), SKY, 0, -.155, 0), part(new SphereGeometry(.035, 8, 6), '#c8f4ff', -.05, .06, .085, 1, 1.4, .5)]),
    gold: merged(scope, [part(new TorusGeometry(.11, .052, 10, 22), SUN), ...[0, 1, 2, 3, 4, 5].map(i => part(new BoxGeometry(.03, .012, .012), [CORAL, SKY, LIME][i % 3], Math.cos(i * 1.05) * .11, Math.sin(i * 1.05) * .11, .05))]),
  };
}
function boothGeometry(scope: ResourceScope, color: string) {
  return merged(scope, [
    part(new BoxGeometry(.74, .9, .4), color, 0, .45, .2), part(new BoxGeometry(.78, .07, .44), CREAM, 0, .9, .2),
    part(new BoxGeometry(.05, 2, .05), CREAM, -.38, 1, -.08), part(new BoxGeometry(.05, 2, .05), CREAM, .38, 1, -.08),
    ...[0, 1, 2, 3, 4].map(i => part(new BoxGeometry(.172, .12, .6), i % 2 ? CREAM : CORAL, (i - 2) * .172, 2.03, .1)),
    // The thrower: a blob with eyes, so the wearer can tell who is looking at them.
    part(new SphereGeometry(.2, 14, 10), color, 0, 1.1, -.18, 1, 1.15, 1), part(new SphereGeometry(.17, 14, 10), CREAM, 0, 1.47, -.18),
    part(new SphereGeometry(.05, 8, 6), '#ffffff', -.065, 1.5, -.035), part(new SphereGeometry(.05, 8, 6), '#ffffff', .065, 1.5, -.035), part(new SphereGeometry(.024, 6, 5), INK, -.065, 1.5, .01), part(new SphereGeometry(.024, 6, 5), INK, .065, 1.5, .01),
    // The slingshot fork on the counter; its prongs end at the pouch height.
    part(new BoxGeometry(.035, .2, .035), WOOD, 0, 1.03, .35), part(new BoxGeometry(.175, .035, .035), WOOD, 0, 1.12, .35), part(new BoxGeometry(.035, .19, .035), WOOD, -.07, 1.21, .35), part(new BoxGeometry(.035, .19, .035), WOOD, .07, 1.21, .35),
  ]);
}
function signTexture(scope: ResourceScope, name: string, color: string) {
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 96; const c = canvas.getContext('2d')!;
  c.fillStyle = color; c.beginPath(); c.roundRect(3, 3, 378, 90, 26); c.fill(); c.lineWidth = 6; c.strokeStyle = CREAM; c.stroke();
  c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let size = 60; size > 20; size -= 4) { c.font = `${size}px "Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif`; if (c.measureText(name).width < 340) break; }
  c.fillText(name, 192, 52);
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}
/** A blob with drips, drawn white so each splat's material tints it. */
function splatTexture(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256; const c = canvas.getContext('2d')!; let seed = 7;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  c.fillStyle = '#ffffff'; c.beginPath();
  for (let i = 0; i <= 28; i++) { const angle = i / 28 * Math.PI * 2, r = 62 + rand() * 34 * (i % 2 ? 1 : .35); c.lineTo(128 + Math.cos(angle) * r, 112 + Math.sin(angle) * r * .9); }
  c.closePath(); c.fill();
  for (let i = 0; i < 9; i++) { const angle = rand() * Math.PI * 2, r = 92 + rand() * 26; c.beginPath(); c.arc(128 + Math.cos(angle) * r, 112 + Math.sin(angle) * r * .9, 4 + rand() * 9, 0, Math.PI * 2); c.fill(); }
  for (const x of [84, 120, 158]) { const length = 50 + rand() * 60; c.beginPath(); c.roundRect(x - 9, 130, 18, length, 9); c.fill(); c.beginPath(); c.arc(x, 130 + length, 12, 0, Math.PI * 2); c.fill(); }
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}
function dotTexture(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32; const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(16, 16, 14, 0, Math.PI * 2); c.fill();
  return scope.own(new CanvasTexture(canvas));
}
/** A pool of round particles: `burst` throws some out from a point, `step` moves them. One draw call. */
function spray(scope: ResourceScope, map: CanvasTexture, size = 120) {
  const places = new Float32Array(size * 3).fill(-99), shades = new Float32Array(size * 3), speeds = new Float32Array(size * 3), lives = new Float32Array(size), geometry = scope.own(new BufferGeometry()); let cursor = 0;
  geometry.setAttribute('position', new BufferAttribute(places, 3)); geometry.setAttribute('color', new BufferAttribute(shades, 3));
  const points = new Points(geometry, scope.own(new PointsMaterial({ size: .05, map, alphaTest: .5, vertexColors: true, sizeAttenuation: true, toneMapped: false }))); points.frustumCulled = false;
  return {
    points,
    burst(at: Vec3, color: string, count: number, speed: number) {
      tint.set(color);
      for (let n = 0; n < count; n++) { const i = cursor = (cursor + 1) % size, theta = Math.random() * Math.PI * 2, up = Math.random() * 2 - .6, s = speed * (.4 + Math.random() * .6); places.set(at, i * 3); shades.set([tint.r, tint.g, tint.b], i * 3); speeds.set([Math.cos(theta) * s, up * s, Math.sin(theta) * s], i * 3); lives[i] = .5 + Math.random() * .4; }
    },
    step(dt: number) {
      for (let i = 0; i < size; i++) { if (lives[i] <= 0) continue; lives[i] -= dt; speeds[i * 3 + 1] -= 3.2 * dt; for (let k = 0; k < 3; k++) places[i * 3 + k] += speeds[i * 3 + k] * dt; if (lives[i] <= 0) places[i * 3 + 1] = -99; }
      geometry.attributes.position.needsUpdate = true; geometry.attributes.color.needsUpdate = true;
    },
  };
}
function tentTexture(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256; const c = canvas.getContext('2d')!;
  for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#1c2a78' : '#141d58'; c.fillRect(i * 64, 0, 64, 256); }
  c.fillStyle = CORAL; c.fillRect(0, 0, 256, 16); c.fillStyle = SUN; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(i * 64 + 32, 16, 26, 0, Math.PI); c.fill(); }
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; texture.wrapS = RepeatWrapping; texture.repeat.set(9, 1); return texture;
}

type Flying = { shot: Shot; mesh: Mesh; ring: Mesh; result: Result | null };
type Stall = { index: number; from: Booth; group: Group; pouch: Mesh; bands: [Mesh, Mesh]; kind: Kind | null };
type Splat = { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; born: number; life: number; size: number; y: number };
export type WorldOptions = {
  sfx: XrSfx;
  /** Called when a flight is decided on this screen (the TV waits until its delayed view reaches that instant). */
  onResult?(result: Result): void;
};
export type World = {
  /** Everything in the stage frame: parent it to the wearer's stage, or leave it at the TV's origin. */
  readonly stage: Group;
  /** Give the world its first-person camera once it exists: visor splats are glued to it and approach rings face it. */
  wear(eye: Camera): void;
  /** `clockMs` is the server instant this screen is presenting; `listener` is the head it is heard from (stage frame). */
  update(view: View | null, clockMs: number, dtSeconds: number, listener: { p: Vec3; yaw: number } | null): void;
};

export function buildWorld(scope: ResourceScope, scene: Scene, options: WorldOptions): World {
  const stage = new Group(), visor = new Group(), { sfx } = options; let eye: Camera | null = null;
  scene.add(new HemisphereLight('#ffffff', '#8d9be0', 2.6)); const sun = new DirectionalLight('#fff3d6', 1.6); sun.position.set(1.5, 4, 3); scene.add(sun);
  // Built inside the scene so its shaders compile with everything else, then moved onto the camera by `wear`.
  stage.add(visor);
  const lit = scope.own(new MeshLambertMaterial({ vertexColors: true })), flat = scope.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false })), ammo = ammoGeometry(scope);

  // The spot: a bright ring with footprints. Its outer edge is the limit of the wearer's feet.
  const ring = new Mesh(merged(scope, [part(new RingGeometry(ARENA.ring - .05, ARENA.ring, 56), SUN), ...Array.from({ length: 12 }, (_, i) => part(new RingGeometry(ARENA.ring + .03, ARENA.ring + .09, 4, 1, i * Math.PI / 6, .2), CREAM)), part(new CircleGeometry(.07, 14), CREAM, -.11, .03, 0, 1, 1.9, 1), part(new CircleGeometry(.07, 14), CREAM, .11, .03, 0, 1, 1.9, 1)]), flat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = .004; stage.add(ring);
  // Where there is no real room to see (the TV, a stand-in, VR): a floor, a striped tent behind the booths and a coral keep-inside line.
  const floor = neutralStage(scope, 6.5, SKY).floor, tent = new Mesh(scope.own(new CylinderGeometry(6.2, 6.2, 3.6, 48, 1, true, Math.PI * .28, Math.PI * 1.44)), scope.own(new MeshBasicMaterial({ map: tentTexture(scope), side: BackSide, fog: false })));
  tent.position.y = 1.8; const edge = new Mesh(scope.own(new RingGeometry(1, 1.04, 64)), scope.own(new MeshBasicMaterial({ color: CORAL, fog: false }))); edge.rotation.x = -Math.PI / 2; edge.position.y = .002;
  // A disc's centre vertex exactly under a level camera has clip w = 0, which the software rasterizer on the dev box draws as
  // a sheet over half the view. A wearer standing on the spot looking straight ahead is exactly that, so the centre sits just off it.
  floor.position.set(.013, floor.position.y, .017);
  stage.add(floor, showOnlyTo(tent, 'backdrop'), showOnlyTo(edge, 'backdrop'));
  // The house: a golden star above the middle booth that throws the doughnuts.
  const star = new Mesh(scope.own(new OctahedronGeometry(.16)), scope.own(new MeshBasicMaterial({ color: SUN, toneMapped: false }))); star.position.set(...ARENA.house); stage.add(star);

  // Bursts: one Points object for splashes, swats and sparkles out in the world, and one that only the TV's outside view
  // draws, for a pie bursting on the wearer's face (through their own eyes that is the visor splat).
  const dot = dotTexture(scope), world = spray(scope, dot), face = spray(scope, dot); face.points.layers.set(XR_LAYERS.outside); stage.add(world.points, face.points);
  // Visor splats, glued to the first-person camera.
  const splatMap = splatTexture(scope), splatShape = scope.own(new PlaneGeometry(1, 1)), VISOR_AT = .7;
  const splats: Splat[] = Array.from({ length: 5 }, () => { const mesh = new Mesh(splatShape, scope.own(new MeshBasicMaterial({ map: splatMap, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }))); mesh.layers.set(VISOR_LAYER); mesh.renderOrder = 800; mesh.visible = false; visor.add(mesh); return { mesh, born: 0, life: 0, size: 0, y: 0 }; });
  scope.defer(() => { visor.removeFromParent(); stage.removeFromParent(); });
  let splatAt = 0;
  const splatter = (result: Result, nowMs: number) => {
    const direct = result.verdict === 'hit', splat = splats[splatAt = (splatAt + 1) % splats.length], depth = Math.max(.12, -result.p[2]);
    // Where it struck, as the wearer saw it, pulled toward the middle so it is always in view.
    const x = Math.max(-.22, Math.min(.22, result.p[0] / depth * VISOR_AT * .6)), y = Math.max(-.14, Math.min(.16, result.p[1] / depth * VISOR_AT * .6));
    splat.mesh.material.color.set(SPLAT_TINT[result.kind]); splat.mesh.position.set(x, y, -VISOR_AT); splat.mesh.rotation.z = (result.id % 7 - 3) * .22; splat.mesh.visible = true;
    Object.assign(splat, { born: nowMs, life: direct ? 4200 : 1800, size: direct ? .54 : .28, y });
  };

  const ringShape = scope.own(new RingGeometry(1, 1.14, 36)), ringPaint = Object.fromEntries(KINDS.map(kind => [kind, scope.own(new MeshBasicMaterial({ color: kind === 'pie' ? CREAM : AMMO[kind].color, transparent: true, opacity: .9, depthTest: false, depthWrite: false, fog: false, toneMapped: false }))])) as Record<Kind, MeshBasicMaterial>;
  const bandShape = scope.own(new BoxGeometry(.014, .014, 1).translate(0, 0, .5)), bandPaint = scope.own(new MeshBasicMaterial({ color: SUN, toneMapped: false }));
  const signShape = scope.own(new PlaneGeometry(.9, .225)), flying = new Map<number, Flying>(), stalls: Stall[] = [], stallScope: { dispose(): void }[] = [];
  let rev = -1, phase = '', heard = 0, tickAt = 0; const settled = new Set<number>();
  const pan = (at: Vec3, listener: { p: Vec3; yaw: number } | null) => { if (!listener) return 0; const dx = at[0] - listener.p[0], dz = at[2] - listener.p[2], length = Math.hypot(dx, dz) || 1; return (dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw)) / length; };

  /** A flight has been decided on this screen: splat, burst and sound. `at` is where it was, when this screen was drawing it. */
  function land(result: Result, wall: number, listener: { p: Vec3; yaw: number } | null, at?: Vec3) {
    const color = SPLAT_TINT[result.kind], hit = result.verdict === 'hit' || result.verdict === 'splash';
    if (hit) splatter(result, wall);
    if (at) { if (hit) face.burst(at, color, result.verdict === 'hit' ? 26 : 14, 1.6); else if (result.verdict === 'swat') world.burst(at, color, 22, 2.6); else if (result.verdict === 'gold') world.burst(at, SUN, 34, 2.2); else if (at[1] < .25 && result.verdict !== 'void') world.burst([at[0], .05, at[2]], color, 10, 1); }
    for (const name of verdictSound(result)) sfx.play(name, { pan: at ? pan(at, listener) : 0 });
    options.onResult?.(result);
  }
  function seat(view: View) {
    for (const stall of stalls) { stall.group.removeFromParent(); stall.pouch.removeFromParent(); for (const band of stall.bands) band.removeFromParent(); }
    for (const owned of stallScope.splice(0)) owned.dispose();
    stalls.length = 0;
    const angles = boothAngles(view.base.throwers.length);
    view.base.throwers.forEach((index, slot) => {
      const person = view.base.roster[index], from = booth(angles[slot]), group = new Group(), geometry = boothGeometry(scope, person.color), texture = signTexture(scope, person.name, person.color), paint = new MeshBasicMaterial({ map: texture, fog: false, toneMapped: false });
      stallScope.push(geometry, texture, paint);
      const sign = new Mesh(signShape, paint); sign.position.set(0, 2.26, .12);
      group.add(new Mesh(geometry, lit), sign); group.position.set(...from.at); group.rotation.y = -angles[slot] * Math.PI / 180;
      const pouch = new Mesh(ammo.pie, lit); pouch.scale.setScalar(.8); const bands: [Mesh, Mesh] = [new Mesh(bandShape, bandPaint), new Mesh(bandShape, bandPaint)];
      stage.add(group, pouch, ...bands); stalls.push({ index, from, group, pouch, bands, kind: null });
    });
  }
  scope.defer(() => { for (const owned of stallScope.splice(0)) owned.dispose(); });

  return {
    stage,
    wear(camera) { eye = camera; camera.add(visor); camera.layers.enable(VISOR_LAYER); },
    update(view, clockMs, dt, listener) {
      const wall = performance.now();
      // Bursts and splats run on this screen's own clock.
      world.step(dt); face.step(dt);
      for (const splat of splats) {
        if (!splat.mesh.visible) continue; const age = (wall - splat.born) / splat.life;
        if (age >= 1) { splat.mesh.visible = false; continue; }
        // Lands with a slap, then runs down the visor and thins out.
        const slap = Math.min(1, (wall - splat.born) / 90), run = Math.max(0, age - .15);
        splat.mesh.scale.set(splat.size * (.6 + .4 * slap), splat.size * (.6 + .4 * slap) * (1 + run * .5), 1); splat.mesh.position.y = splat.y - run * .09; splat.mesh.material.opacity = Math.min(.94, (1 - age) * 2.2);
      }
      star.rotation.y += dt * 1.4;
      if (!view) return;
      if (view.rev !== rev) { rev = view.rev; seat(view); for (const item of flying.values()) { item.mesh.removeFromParent(); item.ring.removeFromParent(); } flying.clear(); }
      if (view.phase !== phase) { if (view.phase === 'live' && phase !== 'paused') sfx.play('start'); else if (view.phase === 'recap') sfx.play('end'); phase = view.phase; }
      const seconds = Math.ceil(view.left / 1000); if (view.phase === 'live' && seconds <= 5 && seconds !== tickAt) { tickAt = seconds; sfx.play('tick'); }
      star.scale.setScalar(view.goldAt && view.goldAt - clockMs < 2500 ? 1.3 + .4 * Math.sin(wall / 90) : 1);

      // Booths: the loaded item sits in the pouch; a pull stretches the band away from where it is aimed.
      const live = view.phase === 'live';
      for (const stall of stalls) {
        const hand = view.hands[stall.index], kind = KINDS[hand[1]], at = view.pulls.indexOf(stall.index), pulling = live && at >= 0 && at % 3 === 0, loaded = live && clockMs >= hand[0];
        if (kind !== stall.kind) { stall.kind = kind; stall.pouch.geometry = ammo[kind]; }
        const [lx, ly, lz] = stall.from.launch; a.set(lx, ly, lz);
        if (pulling) { const target = aimPoint(stall.from, view.pulls[at + 1] / 1000, view.pulls[at + 2] / 1000); b.set(target[0] - lx, target[1] - ly + 1.2, target[2] - lz).normalize(); a.addScaledVector(b, -.3); }
        stall.pouch.visible = loaded; stall.pouch.position.copy(a); stall.pouch.rotation.set(kind === 'pie' ? Math.PI / 2 : 0, wall / 900 + stall.index, 0);
        stall.bands.forEach((band, side) => {
          band.visible = pulling; if (!pulling) return;
          band.position.set(lx + stall.from.right[0] * (side ? .07 : -.07), ly + .05, lz + stall.from.right[2] * (side ? .07 : -.07)); band.lookAt(stage.localToWorld(b.copy(a))); band.scale.z = band.position.distanceTo(a);
        });
      }

      // Flights: follow each launch record until this screen's clock reaches its verdict.
      for (const shot of view.shots) {
        if (flying.has(shot.id)) continue;
        const mesh = new Mesh(ammo[shot.kind], lit), halo = new Mesh(ringShape, ringPaint[shot.kind]); halo.layers.set(VISOR_LAYER); halo.renderOrder = 700; stage.add(mesh, halo);
        flying.set(shot.id, { shot, mesh, ring: halo, result: null });
        if (shot.id > heard) { heard = shot.id; const side = pan(shot.from, listener); if (shot.by >= 0) sfx.play('twang', { pan: side, gain: .7 }); sfx.play(`fly-${shot.kind}`, { pan: side }); }
      }
      for (const result of view.results) {
        const item = flying.get(result.id); if (item) { item.result ??= result; continue; }
        // A verdict for a flight this screen never saw in the air (it joined late, or stalled): still land the splat if it is fresh.
        if (!settled.has(result.id) && clockMs - result.at < 1500) land(result, wall, listener);
        settled.add(result.id);
      }
      for (const id of settled) if (!view.results.some(result => result.id === id)) settled.delete(id);
      stage.getWorldQuaternion(stageTurn).invert(); if (eye) eye.getWorldQuaternion(q).premultiply(stageTurn);
      for (const [id, item] of flying) {
        const { shot, mesh, ring: halo, result } = item, { flight, radius } = AMMO[shot.kind];
        if (result ? clockMs >= result.at : !view.shots.some(other => other.id === id) && clockMs > shot.t0 + flight * 1000 + 2500) {
          mesh.removeFromParent(); halo.removeFromParent(); flying.delete(id);
          if (result) { settled.add(id); land(result, wall, listener, shotAt(shot, result.at)); }
          continue;
        }
        const at = shotAt(shot, clockMs), ahead = shotAt(shot, clockMs + 30), progress = Math.max(0, Math.min(1, (clockMs - shot.t0) / (flight * 1000)));
        mesh.position.set(at[0], at[1], at[2]); a.set(ahead[0] - at[0], ahead[1] - at[1], ahead[2] - at[2]); if (a.lengthSq() > 1e-9) a.normalize(); else a.set(0, 0, 1);
        if (shot.kind === 'pie' || shot.kind === 'balloon') { mesh.quaternion.setFromUnitVectors(UP, a); if (shot.kind === 'balloon') mesh.scale.set(1 + .08 * Math.sin(wall / 70), 1 - .08 * Math.sin(wall / 70), 1 + .08 * Math.sin(wall / 70)); }
        else if (shot.kind === 'chicken') { mesh.quaternion.setFromUnitVectors(AHEAD, a); mesh.rotateX(wall / 85); }
        else if (shot.kind === 'gold') mesh.rotation.set(0, wall / 240, 0);
        else mesh.rotation.set(wall / 130, wall / 170, 0);
        // The approach ring closes on the item as it arrives: how long you have, at a glance.
        halo.visible = progress < 1; halo.position.copy(mesh.position); halo.quaternion.copy(q); halo.scale.setScalar(radius * (1.15 + 2.8 * (1 - progress)));
      }
    },
  };
}
/** A splat on the avatar's face for the TV's outside view. */
export function faceSplat(scope: ResourceScope, head: Object3D) {
  const mesh = new Mesh(scope.own(new SphereGeometry(.11, 12, 8)), scope.own(new MeshBasicMaterial({ color: CREAM, toneMapped: false }))); mesh.scale.set(1, .9, .4); mesh.position.set(0, -.01, -.13); mesh.visible = false; mesh.layers.set(XR_LAYERS.outside); head.add(mesh);
  let until = 0;
  return { show(kind: Kind, nowMs: number) { mesh.material.color.set(SPLAT_TINT[kind]); mesh.visible = true; until = nowMs + 3800; }, update(nowMs: number) { if (mesh.visible && nowMs > until) mesh.visible = false; } };
}
