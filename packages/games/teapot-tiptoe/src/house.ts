/**
 * The houses in 3D, shared by the glasses, the TV mirror and the phones' third-person view. The geometry is made in
 * build.ts; this file draws it. Budget: a house is three draw calls (floor, walls, furniture) and is built the first time it
 * is shown; props, mice, ghosts, crumbs, dust, doors and confetti are instanced; one spotlight is the gaze. Contact shadows are baked or instanced.
 */
import { BoxGeometry, type BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, RingGeometry, SphereGeometry, SpotLight, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import { scopedSprite } from '../../../party-3d/src/index';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import { forward } from '../../../party-xr/src/pose';
import { CORAL, CREAM, GRAPE, INK, LIME, PROPS, SKY, SUN, bunny, details, doorLeaf, floorTexture, furniture, lighter, merge, mouse, paint, plinth, slab, walls } from './build';
import { HOUSES } from './houses';
import { CRUMB, DOOR, GAZE, GOLD, HX, HZ, RULES, TALL, WALL, gazeSpot, type Fx, type Gaze, type Head, type MouseView, type PropView, type Suspect } from './model';

export { CORAL, CREAM, GRAPE, INK, LIME, SKY, SUN } from './build';
/** Mice and props are drawn larger than life so they read at arm's length, in the TV mirror and on a phone. */
const MOUSE = 1.6, PROP = 1.3, BUNNY = 1.5, TICKS = 36;
export type Draw = {
  props: readonly PropView[]; mice: readonly MouseView[]; crumbs: readonly { x: number; z: number; gold?: boolean }[]; dust: readonly { x: number; z: number; age: number }[];
  /** Player colours by slot. `me`: the slot of this phone's own mouse. `rings`: a coloured ring under every mouse, so a hider knows a friend's disguise. */
  colors: readonly string[]; me?: number; rings?: boolean;
  /** The warm-up target on the dust sheet, `[id, x, z]` in millimetres, and the milliseconds until a Shake lands (0: none coming). */
  drill?: readonly number[]; quake?: number;
  /** A phone's own: the gadgets this mouse has set off (a bit each; the rest get a pad on the floor), and whether it carries a crumb (the holes light up). */
  done?: number; carrying?: boolean; path?: [number, number][];
};
export type HouseView = ReturnType<typeof buildHouse>;
export function buildHouse(scope: ResourceScope, options: { cut?: boolean; toasts?: boolean } = {}) {
  const group = new Group(), body = new Group(), life = new Group(), cut = { at: { value: new Vector3(0, 0, -1) }, r: { value: 0 } };
  // The cut runs through the mouse for tables and walls. Keep enough depth for its own disguise.
  const lit = (more = {}, clearance = .048, level = 0) => {
    const material = scope.own(new MeshLambertMaterial({ vertexColors: true, ...more }));
    if (options.cut) material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { cutAt: cut.at, cutR: cut.r, clearance: { value: clearance }, level: { value: level } });
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
        uniform vec3 cutAt;
        uniform float cutR, clearance, level;
        void main() {
          // Clip walls vertically to keep the wallpaper, windows and skirting together.
          float height = cameraPosition.y - dot(vViewPosition, viewMatrix[1].xyz);
          float depth = vViewPosition.z + level * viewMatrix[1].z * (height - .042);
          float fade = fract(dot(floor(gl_FragCoord.xy), vec2(.5, .25)));
          float fringe = clearance > 0.0 ? .032 * fade : 0.0;
          if (depth < cutAt.z + clearance + fringe && distance(gl_FragCoord.xy, cutAt.xy) < cutR * (1.0 - .16 * fade)) discard;
      `);
    };
    return material;
  };
  const solid = lit({}, .048, 1), open = lit({ side: DoubleSide }, .12, .5), china = options.cut ? lit({ side: DoubleSide }, -.111) : open;
  const tinted = scope.own(new MeshLambertMaterial({ vertexColors: true })), ghostly = scope.own(new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .62, depthWrite: false }));
  // Each house is built the first time it is shown and kept: a tour comes back to it.
  const plane = scope.own(new PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2)), built = new Map<number, { all: Group; floor: Mesh }>();
  let h = HOUSES[0], shown = -1, swings: number[] = [], torch = false, placing = false;
  const pool = <T extends BufferGeometry>(geometry: T, count: number, material: MeshLambertMaterial | MeshBasicMaterial = tinted, parent: Object3D = life) => { const mesh = new InstancedMesh(geometry, material, count); mesh.count = 0; mesh.frustumCulled = false; parent.add(mesh); scope.defer(() => mesh.dispose()); return mesh; };
  const flat = (color: string, more = {}) => scope.own(new MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, ...more })), ringShape = scope.own(new RingGeometry(.78, 1, 32).rotateX(-Math.PI / 2));
  const accents = scope.own(new MeshLambertMaterial({ vertexColors: true }));
  accents.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float joint; attribute vec3 motion;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      if (abs(joint) == 1.0) {
        transformed.z += joint * motion.x;
        transformed.y += max(0.0, joint * motion.x) * .55;
      } else if (joint == 2.0) transformed.y = .034 + (position.y - .034) * motion.y;
      else if (joint == 3.0) transformed.x += motion.z * smoothstep(.015, .062, -position.z);
    `);
  };
  const props = PROPS.map(build => pool(merge(scope, build()), 88, china)), mouseShape = merge(scope, mouse()), mice = pool(mouseShape, 40), faces = pool(merge(scope, details()), 40, accents), ghosts = pool(mouseShape, 40, ghostly);
  const gait = new InstancedBufferAttribute(new Float32Array(faces.instanceMatrix.count * 3), 3);
  faces.geometry.setAttribute('motion', gait);
  const stamp = Object.assign(document.createElement('canvas'), { width: 48, height: 48 }), pen = stamp.getContext('2d')!;
  const fade = pen.createRadialGradient(24, 24, 3, 24, 24, 24);
  fade.addColorStop(0, '#ffffffaa'); fade.addColorStop(.58, '#ffffff63'); fade.addColorStop(1, '#ffffff00');
  pen.fillStyle = fade; pen.fillRect(0, 0, 48, 48);
  const shadows = pool(scope.own(new PlaneGeometry(.13, .116).rotateX(-Math.PI / 2)), 88, flat('#362145', { map: scope.own(new CanvasTexture(stamp)) }));
  const crumbShape = (color: string) => scope.own(paint(new CylinderGeometry(.016, .016, .014, 3), color)), crumbs = pool(crumbShape(CRUMB), 128), golds = pool(crumbShape(GOLD), 8);
  const dust = pool(scope.own(paint(new SphereGeometry(.02, 7, 5), '#efe3cc')), 192), confetti = pool(scope.own(paint(new BoxGeometry(.012, .012, .003), '#ffffff')), 96), rings = pool(ringShape, 64, flat('#ffffff', { opacity: .9 }));
  // Marks a phone alone is shown: a pad where a gadget is set off, and the holes while its mouse carries a crumb.
  const pads = pool(scope.own(new RingGeometry(.45, 1, 5).rotateX(-Math.PI / 2)), 24, flat('#ffffff', { opacity: .85 }));
  const path = pool(scope.own(new SphereGeometry(1, 8, 6)), 20, flat('#fff77a'));
  // A door in every doorway, hinged on one jamb and standing open; a mouse that runs through sets it swinging.
  const doors = pool(merge(scope, doorLeaf()), Math.max(...HOUSES.map(house => house.doors.length)), options.cut ? open : solid), pools = [...props, mice, faces, ghosts, shadows, crumbs, golds, dust, rings, pads, path, doors];
  // The dust sheet over the house while the mice hide: the countdown and what to do with these seconds, written on top of it where the wearer is
  // looking anyway. The writing is a label of its own, turned by quarter turns to read the right way up from wherever the wearer sits.
  const canvasOf = (width: number, height: number) => { const canvas = Object.assign(document.createElement('canvas'), { width, height }), texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return { c: canvas.getContext('2d')!, texture }; };
  const spots = canvasOf(768, 548), words = canvasOf(512, 366), cloth = spots.c;
  // A gingham tea cloth with a stitched hem. It only needs uploading once.
  cloth.fillStyle = '#ffcb62'; cloth.fillRect(0, 0, 768, 548);
  cloth.fillStyle = 'rgba(255,249,217,.3)';
  for (let i = 0; i < 14; i++) { cloth.fillRect(i * 56, 0, 28, 548); cloth.fillRect(0, i * 56, 768, 28); }
  cloth.lineWidth = 12; cloth.strokeStyle = '#e67546'; cloth.strokeRect(10, 10, 748, 528);
  cloth.setLineDash([6, 6]); cloth.lineWidth = 2; cloth.strokeStyle = CREAM; cloth.strokeRect(10, 10, 748, 528);
  cloth.setLineDash([]); cloth.fillStyle = '#fff4cb';
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16; cloth.beginPath(); cloth.arc(384 + Math.cos(a) * 145, 274 + Math.sin(a) * 145, 17, 0, 2 * Math.PI); cloth.fill();
  }
  cloth.beginPath(); cloth.ellipse(384, 274, 147, 147, 0, 0, 2 * Math.PI); cloth.fill();
  cloth.lineWidth = 4; cloth.strokeStyle = '#ee9057'; cloth.stroke();
  const sheetSide = scope.own(new MeshLambertMaterial({ color: SUN, transparent: true })), sheetTop = scope.own(new MeshLambertMaterial({ map: spots.texture, transparent: true })), sheetWords = flat('#ffffff', { map: words.texture });
  const cover = new Mesh(scope.own(new BoxGeometry(HX * 2 + .12, TALL.sheet, HZ * 2 + .12).translate(0, TALL.sheet / 2, 0)), [sheetSide, sheetSide, sheetTop, sheetSide, sheetSide, sheetSide]), target = new Mesh(merge(scope, bunny()), tinted);
  const label = new Mesh(scope.own(new PlaneGeometry(HZ * 2, HZ * 2 * 366 / 512).rotateX(-Math.PI / 2).translate(0, TALL.sheet + .003, 0)), sheetWords);
  const trail = new Mesh(ringShape, flat(GRAPE)), shadow = new Mesh(scope.own(new RingGeometry(0, 1, 24).rotateX(-Math.PI / 2)), flat(INK, { opacity: .23 }));
  trail.renderOrder = 5; shadow.renderOrder = 4;
  let sheetShows = '', liftAt = 0, facing = 0; cover.visible = target.visible = false; cover.add(label, trail, shadow);
  const drawSheet = (count: string, hint: string, popped: number) => {
    const stars = RULES.drill[1], filled = Math.min(popped, stars);
    if (count + hint + filled === sheetShows) return; sheetShows = count + hint + filled; const c = words.c;
    c.clearRect(0, 0, 512, 366); c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 142px "Lilita One", system-ui, sans-serif'; c.fillText(count, 256, 143);
    for (let i = 1; i <= stars; i++) {
      const x = 256 + (i - 4) * 30, bonus = RULES.drill.some(p => p === i);
      c.fillStyle = filled >= i ? GRAPE : '#e8a24e'; c.beginPath(); c.arc(x, 226, bonus ? 12 : 8, 0, Math.PI * 2); c.fill();
      if (bonus) { c.font = '900 17px Nunito, system-ui, sans-serif'; c.fillStyle = CREAM; c.fillText('+', x, 226); }
    }
    c.fillStyle = INK;
    if (hint) { c.font = '900 34px Nunito, system-ui, sans-serif'; hint.split('\n').forEach((line, i) => c.fillText(line, 256, 282 + i * 42, 504)); }
    words.texture.needsUpdate = true;
  };
  // Light: an even wash so nothing is dark on see-through glasses, and the gaze as a spotlight from the seeker's head.
  const wash = new HemisphereLight('#fff8f1', '#e4cffd', 1.5), sun = new DirectionalLight('#fff1d2', 1.23), beam = new SpotLight('#fff3c4', 0, 0, GAZE.near, .35, 0); sun.position.set(.5, 1.2, .7);
  // Markers: the ring under the aimed suspect, the hand on the floor, the pool of the gaze with the turn's clock ticking away around it, ripples, and "!" and "♪" over mice and gadgets.
  const over = { depthTest: false }, aimRing = new Mesh(ringShape, flat(LIME, over)), aimHalo = new Mesh(scope.own(new RingGeometry(.6, 1.18, 32).rotateX(-Math.PI / 2)), flat(LIME, { ...over, opacity: 0 })), grab = new Mesh(scope.own(new RingGeometry(.25, 1, 4, 1).rotateX(-Math.PI / 2)), flat(SKY, over));
  const eye = new Group(), poolRing = new Mesh(scope.own(new RingGeometry(.93, 1, 48).rotateX(-Math.PI / 2)), flat(SUN, { opacity: .8 })), poolHalo = new Mesh(scope.own(new RingGeometry(.84, 1.06, 48).rotateX(-Math.PI / 2)), flat(SUN, { opacity: 0 })), arcTone = flat(CREAM, over), arc = pool(scope.own(new BoxGeometry(.055, .004, .13)), TICKS, arcTone, eye), torchRing = new Mesh(scope.own(new RingGeometry(.975, 1, 64).rotateX(-Math.PI / 2)), flat(CREAM, { opacity: .55 }));
  const ripples = Array.from({ length: 10 }, () => { const mesh = new Mesh(ringShape, flat(CREAM, over)); mesh.renderOrder = 19; mesh.visible = false; return { mesh, from: 0, to: 0, born: -1e9, ms: 1 }; });
  const badge = (text: string, fill: string) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), c = canvas.getContext('2d')!;
    c.fillStyle = fill; c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill(); c.fillStyle = fill === SUN ? INK : CREAM; c.font = '900 46px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 32, 35);
    const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; const material = scope.own(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, toneMapped: false }));
    return Array.from({ length: 6 }, () => { const sprite = scopedSprite(scope, material); sprite.renderOrder = 21; sprite.visible = false; return sprite; });
  };
  const bangs = badge('!', CORAL), notes = badge('♪', SUN).slice(0, 4).map(sprite => ({ sprite, born: -1e9 }));
  // A few words where something just happened, for the screens that look through the seeker's eyes: the wearer reads them without looking away.
  const toasts = Array.from({ length: options.toasts ? 4 : 0 }, () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 448, height: 96 }), texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace;
    const sprite = scopedSprite(scope, scope.own(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, toneMapped: false }))); sprite.renderOrder = 22; sprite.visible = false; return { canvas, texture, sprite, born: -1e9 };
  });
  for (let i = 0; i < TICKS; i++) { const turn = Math.PI - i / TICKS * Math.PI * 2, tick = new Object3D(); tick.position.set(Math.sin(turn) * 1.24, .004, Math.cos(turn) * 1.24); tick.rotation.y = turn; tick.updateMatrix(); arc.setMatrixAt(i, tick.matrix); }
  for (const mesh of [aimRing, aimHalo, grab, eye, torchRing]) { mesh.renderOrder = 20; mesh.visible = false; }
  eye.add(poolRing, poolHalo); arc.renderOrder = 20;
  // Where the house would stand while the wearer chooses a spot, with a disc that fills as a steady look puts it down.
  const outline = new Mesh(merge(scope, [slab(-HX, -HZ, HX, -HZ + .05, 0, .012, LIME), slab(-HX, HZ - .05, HX, HZ, 0, .012, LIME), slab(-HX, -HZ, -HX + .05, HZ, 0, .012, LIME), slab(HX - .05, -HZ, HX, HZ, 0, .012, LIME), paint(new ConeGeometry(.2, .4, 3).rotateX(-Math.PI / 2).translate(0, .006, -.4).scale(1, .08, 1), CREAM)]), scope.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))), filling = new Mesh(scope.own(new RingGeometry(.86, 1, 40).rotateX(-Math.PI / 2)), flat(SUN, over));
  outline.visible = filling.visible = false;
  body.add(life, cover, target, aimRing, aimHalo, grab, eye, torchRing, ...ripples.map(ripple => ripple.mesh), ...bangs, ...notes.map(note => note.sprite), ...toasts.map(toast => toast.sprite));
  group.add(body, wash, sun, beam, beam.target, outline, filling); scope.defer(() => group.removeFromParent());

  const dummy = new Object3D(), tint = new Color(), smooth = new Map<number, { x: number; z: number; turn: number; pace: number; seen: number }>(), bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; tone: string; spin: number }[] = [];
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
  let localSlot = -1, localKind = -1, changedAt = -1e9;
  let lastFx = -1, frameNo = 0, bold = 1, joltAt = -1e9;
  const put = (mesh: InstancedMesh, x: number, y: number, z: number, turn: number, scale: number, color?: string, tall = scale, tilt = 0) => {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z); dummy.rotation.set(tilt, turn, 0, 'YXZ'); dummy.scale.set(scale, tall, scale); dummy.updateMatrix(); mesh.setMatrixAt(mesh.count, dummy.matrix); if (color) mesh.setColorAt(mesh.count, tint.set(color)); mesh.count++;
  };
  /** Slide towards the newest position (and heading) instead of jumping from snapshot to snapshot. */
  const glide = (key: number, x: number, z: number, turn: number, dt: number) => {
    const at = smooth.get(key), k = 1 - Math.exp(-dt / .07);
    if (!at || Math.hypot(at.x - x, at.z - z) > .3) { const fresh = { x, z, turn, pace: 0, seen: frameNo }; smooth.set(key, fresh); return fresh; }
    const dx = (x - at.x) * k, dz = (z - at.z) * k; at.pace += (Math.hypot(x - at.x, z - at.z) / .07 - at.pace) * k; at.x += dx; at.z += dz; at.turn += Math.atan2(Math.sin(turn - at.turn), Math.cos(turn - at.turn)) * k; at.seen = frameNo; return at;
  };
  const ripple = (x: number, z: number, from: number, to: number, ms: number, color: string, now: number, y = .012) => { const free = ripples.reduce((a, b) => a.born < b.born ? a : b); Object.assign(free, { from, to, born: now, ms }); free.mesh.position.set(x, y, z); (free.mesh.material as MeshBasicMaterial).color.set(color); };
  const burst = (x: number, z: number, tones: string[], count: number, now: number, y = .05) => { for (let i = 0; i < count; i++) { const turn = Math.random() * Math.PI * 2, out = .15 + Math.random() * .5; bits.push({ x, y, z, vx: Math.cos(turn) * out, vy: .7 + Math.random() * .8, vz: Math.sin(turn) * out, born: now, tone: tones[i % tones.length], spin: Math.random() * 6 }); } if (bits.length > 96) bits.splice(0, bits.length - 96); };
  const say = (x: number, z: number, text: string, tone: string, now: number) => {
    if (!toasts.length) return; const toast = toasts.reduce((a, b) => a.born < b.born ? a : b), c = toast.canvas.getContext('2d')!; toast.born = now;
    c.clearRect(0, 0, 448, 96); c.font = '400 46px "Lilita One", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const wide = Math.min(440, c.measureText(text).width + 48);
    c.fillStyle = 'rgba(11,16,48,.86)'; c.beginPath(); c.roundRect(224 - wide / 2, 12, wide, 72, 36); c.fill(); c.lineWidth = 5; c.strokeStyle = tone; c.stroke(); c.fillStyle = tone; c.fillText(text, 224, 51, 400); toast.texture.needsUpdate = true;
    toast.sprite.position.set(Math.max(-HX + .3, Math.min(HX - .3, x)), .3, z);
  };

  return {
    group, cut,
    /** Which house stands here (an index into HOUSES). A new one starts clean: nothing glides in from where the last house's things stood. */
    show(index: number) {
      if (index === shown || !HOUSES[index]) return; shown = index; h = HOUSES[index]; swings = h.doors.map(() => -1e9); smooth.clear(); bits.length = 0; localSlot = -1;
      if (!built.has(index)) {
        const all = new Group(), floor = new Mesh(plane, scope.own(new MeshLambertMaterial({ map: floorTexture(scope, h) })));
        all.add(floor, new Mesh(merge(scope, walls(h, !options.cut)), solid), new Mesh(merge(scope, furniture(h)), open));
        if (options.cut) all.add(new Mesh(merge(scope, plinth(h)), tinted));
        body.add(all); built.set(index, { all, floor });
      }
      for (const [key, made] of built) { made.all.visible = key === index; made.floor.visible = !placing; }
    },
    /** How the house is lit. See-through glasses add light to the real room, so the wash stays up there; `glow` is the wearer's own brightness; lights out (`dark`) leaves a dim house and the torch. A phone keeps its lights on and is shown the torch's reach (`torch`). */
    light({ additive = false, glow = 1, dark = false, ring = 1, torch: lit = dark }: { additive?: boolean; glow?: number; dark?: boolean; ring?: number; torch?: boolean }) { torch = lit; bold = ring; wash.intensity = (additive ? 2.1 : 1.5) * glow * (dark ? additive ? .5 : .3 : 1); sun.intensity = 1.23 * glow * (dark ? .25 : 1); },
    /** Choosing where the house goes: its outline on the floor, and how far a steady look has got towards putting it down (0 to 1). */
    placing(on: boolean, progress = 0) {
      placing = on; outline.visible = on; life.visible = !on;
      const made = built.get(shown);
      if (on) { cover.visible = false; liftAt = 0; if (made) made.all.visible = true; }
      if (made) made.floor.visible = !on;
      filling.visible = on && progress > 0;
      if (filling.visible) { filling.position.y = .014; filling.scale.setScalar(.15 + progress * .75); }
    },
    /** Where a mouse is drawn right now (smoothed), for a camera to follow. */
    where: (slot: number) => smooth.get(8000 + slot) ?? null,
    /** The dust sheet with the hide's countdown and a hint (read from `from`, the wearer's head in the house's frame), or null for the house: the sheet is whisked up and away as the hunt begins. */
    sheet(text: { count: string; hint: string; popped: number } | null, nowMs: number, from?: readonly number[]) {
      // Tall scenery can pierce the dust sheet. Bring the house back as the sheet lifts.
      const made = built.get(shown); if (made) made.all.visible = !text;
      if (text) {
        cover.visible = true; life.visible = false; liftAt = 0; cover.position.y = 0; sheetSide.opacity = sheetTop.opacity = sheetWords.opacity = 1; drawSheet(text.count, text.hint, text.popped);
        // A wearer on a diagonal does not flip it back and forth: it turns only once they are well round the corner.
        facing = from ? Math.atan2(from[0], from[2]) : label.rotation.y;
        const side = facing; if (Math.abs(Math.atan2(Math.sin(side - label.rotation.y), Math.cos(side - label.rotation.y))) > 1) label.rotation.y = Math.round(side / (Math.PI / 2)) * Math.PI / 2;
        return;
      }
      if (!cover.visible) return; if (!liftAt) { liftAt = nowMs; life.visible = !placing; burst(0, 0, ['#efe3cc', CREAM, SUN], 40, nowMs, WALL); }
      const t = (nowMs - liftAt) / 650; cover.position.y = t * t * .7; sheetSide.opacity = sheetTop.opacity = sheetWords.opacity = Math.max(0, 1 - t); if (t >= 1) cover.visible = false;
    },
    draw(d: Draw, nowMs: number, dt: number) {
      frameNo++; for (const mesh of pools) mesh.count = 0; let bang = 0;
      // A Shake coming: the whole house trembles harder until it lands with a jolt.
      const warn = d.quake ? 1 - Math.min(1, d.quake / RULES.quakeMs) : 0, jolt = Math.max(0, 1 - (nowMs - joltAt) / 450), shake = .004 + warn * .012 + jolt * .03;
      if ((d.quake || jolt) && !(reduced && reduced.matches)) { body.position.set(Math.sin(nowMs / 23) * shake, 0, Math.cos(nowMs / 31) * shake); body.rotation.z = Math.sin(nowMs / 17) * shake * .5; } else { body.position.set(0, 0, 0); body.rotation.z = 0; }
      for (const prop of d.props) {
        // A prop on the move rocks as it goes, a real one in a ghost's grip and a pretend one alike.
        const at = prop.id ? glide(prop.id, prop.x, prop.z, prop.turn, dt) : { ...prop, pace: prop.haunted ? .12 : 0 };
        put(shadows, at.x - .006, .002, at.z - .01, 0, 1);
        put(props[prop.kind] ?? props[0], at.x, 0, at.z, prop.turn, PROP, undefined, PROP, Math.sin(nowMs / 60 + prop.x * 40) * Math.min(.07, at.pace * .5));
        if (prop.haunted) put(rings, at.x, .007, at.z, 0, .085 + Math.sin(nowMs / 120) * .01, GRAPE, 1);
      }
      for (const item of d.mice) {
        const at = glide(8000 + item.slot, item.x, item.z, item.heading, dt), color = d.colors[item.slot] ?? '#ffffff', mine = item.slot === d.me, hop = Math.abs(Math.sin(nowMs / 70 + item.slot)) * Math.min(.012, at.pace * .05);
        // A little puff on your own phone confirms the swap. Nobody else can use it to spot you.
        let pop = 0;
        if (mine && !item.caught) {
          if (localSlot === item.slot && localKind !== item.kind && !(reduced && reduced.matches)) {
            changedAt = nowMs; burst(at.x, at.z, [color, CREAM, SUN], 14, nowMs);
          }
          localSlot = item.slot; localKind = item.kind;
          const t = Math.min(1, (nowMs - changedAt) / 370);
          pop = Math.sin(t * Math.PI * 2) * (1 - t) * .28;
        }
        // A caught mouse is a ghost: pale, see-through and afloat. Otherwise its disguise, or the mouse.
        if (!item.caught) put(shadows, at.x - .006, .002, at.z - .01, 0, item.kind >= 0 ? 1 : .98 - hop * 9);
        if (item.caught) put(ghosts, at.x, .05 + Math.sin(nowMs / 380 + item.slot) * .014, at.z, at.turn, MOUSE * 1.1, lighter(color, .5), MOUSE * 1.1, Math.sin(nowMs / 520 + item.slot) * .16);
        else if (item.kind >= 0) put(props[item.kind] ?? props[0], at.x, 0, at.z, at.turn, PROP * (mine ? 1 + Math.sin(nowMs / 160) * .03 - pop * .5 : 1), undefined, PROP * (1 + pop), Math.sin(nowMs / 60 + item.slot) * Math.min(.07, at.pace * .5));
        else {
          const cycle = nowMs / 70 + item.slot, run = Math.min(1, at.pace * 3);
          const height = MOUSE * (1 + .027 * Math.sin(cycle / 5) + hop * 6 - .038 * run + pop);
          const turn = at.turn + Math.sin(cycle) * run * .095, tilt = -.04 + .1 * run * Math.cos(cycle * 2);
          put(mice, at.x, hop, at.z, turn, MOUSE, color, height, tilt);
          const blink = Math.min(1, Math.abs((nowMs + item.slot * 1279) % 3720 - 75) / 75);
          gait.setXYZ(faces.count, Math.cos(cycle) * run * .013, Math.max(.08, blink), .008 * Math.sin(cycle / 5) + .019 * run * Math.sin(cycle));
          put(faces, at.x, hop, at.z, turn, MOUSE, undefined, height, tilt);
        }
        if (item.carry && !item.caught) put(item.carry === 2 ? golds : crumbs, at.x, .116 + hop, at.z, nowMs / 300, item.carry === 2 ? 1.6 : 1.2);
        if (d.rings && mine) {
          // A dark edge and white keyline keep your own ring distinct on a busy floor.
          put(rings, at.x, .006, at.z, 0, .089, INK, 1);
          put(rings, at.x, .006, at.z, 0, .082, CREAM, 1);
        }
        if (d.rings && (mine || !item.caught)) put(rings, at.x, .006, at.z, 0, mine ? .075 : .052, color, 1);
        if (item.exposed && !item.caught && bang < bangs.length) { const sprite = bangs[bang++]; sprite.visible = true; sprite.position.set(at.x, .2, at.z); sprite.scale.setScalar(.085 + Math.sin(nowMs / 60) * .012); }
      }
      if (faces.count) gait.needsUpdate = true;
      for (; bang < bangs.length; bang++) bangs[bang].visible = false;
      for (const [key, at] of smooth) if (at.seen !== frameNo) smooth.delete(key);
      for (const crumb of d.crumbs) {
        put(crumb.gold ? golds : crumbs, crumb.x, .012 + Math.sin(nowMs / 400 + crumb.x * 9) * .004 + (crumb.gold ? .02 : 0), crumb.z, nowMs / (crumb.gold ? 260 : 700) + crumb.z * 5, crumb.gold ? 2.1 : 1.25);
        if (crumb.gold) put(rings, crumb.x, .006, crumb.z, 0, .05 + nowMs % 900 / 900 * .09, GOLD, 1);
      }
      // A puff swells, drifts up and thins out over its four and a half seconds.
      for (const puff of d.dust) put(dust, puff.x, .014 + puff.age * .012, puff.z, puff.x * 40, (.7 + puff.age * .35) * Math.max(.15, 1 - puff.age / 4.6));
      if (d.done !== undefined) h.gadgets.forEach((gadget, i) => { if (!(d.done! >> i & 1)) put(pads, gadget.x, .005, gadget.z, nowMs / 900, .05 + Math.sin(nowMs / 300 + i) * .006, GRAPE, 1); });
      if (d.carrying) for (const hole of h.holes) put(pads, hole.x + hole.nx * .07, .005, hole.z + hole.nz * .07, -nowMs / 500, .07 + Math.sin(nowMs / 150) * .012, CRUMB, 1);
      // A trail of light on the phone only. Lift the last bead clear of the mouse on short walks.
      if (d.path?.length) for (let i = Math.min(2, d.path.length - 1); i < Math.min(42, d.path.length); i += 2) {
        const [x, z] = d.path[i];
        const near = (p: { x: number; z: number }) => (p.x - x) ** 2 + (p.z - z) ** 2 < .1 ** 2;
        const blocked = i <= 2 && (d.props.some(near) || d.mice.some(mouse => mouse.slot !== d.me && near(mouse)));
        put(path, x, blocked ? .135 : d.path.length <= 4 ? .055 : .041, z, 0, .015 + .002 * Math.cos(i * .6 - nowMs / 155));
      }
      h.doors.forEach((door, i) => {
        const since = (nowMs - swings[i]) / 1000, swing = since < 2.4 ? Math.exp(-since / .6) * Math.sin(since * 9) * .9 : 0, hinge = door.c - DOOR / 2 + .01;
        put(doors, door.along === 'x' ? hinge : door.at, 0, door.along === 'x' ? door.at : hinge, (door.along === 'x' ? 0 : -Math.PI / 2) + 1.2 + swing, 1, [CORAL, SKY, SUN, LIME, GRAPE][i % 5]);
      });
      // The warm-up target hops about on the sheet, looking the wearer's way.
      const [, bx, bz] = d.drill ?? []; target.visible = bx !== undefined && cover.visible && !liftAt;
      trail.visible = shadow.visible = target.visible;
      if (target.visible) {
        const jump = Math.abs(Math.sin(nowMs / 190)), stretch = .93 + .14 * jump;
        target.position.set(bx / 1000, TALL.sheet + jump * .035, bz / 1000);
        target.rotation.y = facing + Math.sin(nowMs / 700) * .28;
        target.scale.set(BUNNY / Math.sqrt(stretch), BUNNY * stretch, BUNNY);
        trail.position.set(target.position.x, TALL.sheet + .009, target.position.z);
        shadow.position.copy(trail.position); shadow.scale.setScalar(.095 - jump * .021);
        trail.scale.setScalar(.125 + jump * .018);
      }
      const live = bits.filter(bit => nowMs - bit.born < 1400); bits.length = 0; bits.push(...live); confetti.count = 0;
      for (const bit of bits) { const t = (nowMs - bit.born) / 1000; put(confetti, bit.x + bit.vx * t, Math.max(.008, bit.y + bit.vy * t - 2.2 * t * t), bit.z + bit.vz * t, bit.spin + t * 9, 1.5, bit.tone, 1.5, t * 7); }
      for (const mesh of [...pools, confetti]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
      for (const item of ripples) { const t = (nowMs - item.born) / item.ms; item.mesh.visible = t >= 0 && t < 1; if (item.mesh.visible) { item.mesh.scale.setScalar(item.from + (item.to - item.from) * (1 - (1 - t) ** 2)); (item.mesh.material as MeshBasicMaterial).opacity = 1 - t; } }
      for (const note of notes) { const t = (nowMs - note.born) / 1500; note.sprite.visible = t >= 0 && t < 1; if (note.sprite.visible) { note.sprite.position.y += dt * .12; note.sprite.scale.setScalar(.1 * (1 - t * .4)); note.sprite.material.opacity = 1; } }
      for (const toast of toasts) { const t = (nowMs - toast.born) / 2000; toast.sprite.visible = t >= 0 && t < 1; if (toast.sprite.visible) { const pop = Math.min(1, t * 9); toast.sprite.position.y = .3 + t * .16; toast.sprite.scale.set(.75 * pop, .16 * pop, 1); toast.sprite.material.opacity = Math.min(1, (1 - t) * 4); } }
    },
    /** Play each event once: ripples, confetti, a swinging door, a gadget going off. `heard` gets the ones worth a sound; `label` gives the words to float over it (none: nothing). */
    effects(fx: readonly Fx[], colors: readonly string[], nowMs: number, heard?: (item: Fx) => void, label?: (item: Fx) => string) {
      if (lastFx < 0) { lastFx = fx.at(-1)?.n ?? 0; return; }
      for (const item of fx) {
        if (item.n <= lastFx) continue; lastFx = item.n; heard?.(item);
        const words = label?.(item); if (words) say(item.x, item.z, words, item.t === 'catch' || item.t === 'pop' ? LIME : item.t === 'miss' || item.t === 'fool' || item.t === 'rattle' && !item.tier ? CORAL : SUN, nowMs);
        if (item.t === 'squeak') { ripple(item.x, item.z, .04, .24 + (item.tier ?? 0) * .07, 1000, CREAM, nowMs); ripple(item.x, item.z, .02, .14, 700, SUN, nowMs); }
        else if (item.t === 'spot') ripple(item.x, item.z, .05, .3, 700, CORAL, nowMs);
        else if (item.t === 'catch') { burst(item.x, item.z, [colors[item.slot ?? 0] ?? CREAM, SUN, CREAM, LIME], 44, nowMs); ripple(item.x, item.z, .05, .4, 900, LIME, nowMs); }
        else if (item.t === 'miss') { burst(item.x, item.z, ['#c9c2b4', '#efe3cc'], 12, nowMs); ripple(item.x, item.z, .2, .05, 500, CORAL, nowMs); }
        else if (item.t === 'fool') { burst(item.x, item.z, [GRAPE, CREAM, colors[item.slot ?? 0] ?? CREAM], 30, nowMs); ripple(item.x, item.z, .3, .04, 700, GRAPE, nowMs); }
        else if (item.t === 'rattle') { burst(item.x, item.z, ['#efe3cc', CREAM], 18, nowMs); ripple(item.x, item.z, .1, .34, 600, item.tier ? LIME : CREAM, nowMs); }
        else if (item.t === 'door') { if (item.kind !== undefined) swings[item.kind] = nowMs; ripple(item.x, item.z, .04, .2, 700, CREAM, nowMs); }
        else if (item.t === 'home') { ripple(item.x, item.z, .03, .16, 700, CRUMB, nowMs); if (item.tier === 2) burst(item.x, item.z, [GOLD, SUN, CREAM], 30, nowMs); }
        else if (item.t === 'yelp') { ripple(item.x, item.z, .03, .26, 600, CORAL, nowMs); ripple(item.x, item.z, .02, .14, 400, CREAM, nowMs); }
        else if (item.t === 'gold') { ripple(item.x, item.z, .1, .7, 1400, GOLD, nowMs); ripple(item.x, item.z, .05, .4, 900, SUN, nowMs); }
        else if (item.t === 'pop') { burst(item.x, item.z, [CREAM, '#ffe9c2', SUN], 26, nowMs, TALL.sheet + .05); ripple(item.x, item.z, .05, .3, 500, LIME, nowMs, TALL.sheet + .004); }
        // A Shake landing: a jolt, and dust shaken out of every room.
        else if (item.t === 'quake' && item.tier) { joltAt = nowMs; for (const room of h.rooms) burst((room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2, ['#efe3cc', CREAM], 8, nowMs, .02); }
        else if (item.t === 'prank') { const gadget = h.gadgets[item.kind ?? 0], note = notes.reduce((a, b) => a.born < b.born ? a : b); if (!gadget) continue; note.born = nowMs; note.sprite.position.set(gadget.at[0], gadget.at[1] + .1, gadget.at[2]); ripple(gadget.x, gadget.z, .04, .3, 900, SUN, nowMs); ripple(gadget.at[0], gadget.at[2], .03, .2, 600, CORAL, nowMs); }
      }
    },
    /**
     * The gaze: a spotlight from the head, the rim of its pool on the floor, and around that the turn's clock (`left`: 0 to 1
     * of the hunt still to go; `low`: the last seconds). With the lights out the spotlight is the torch, with its own wider ring.
     */
    gaze(head: Head | null, spec: Gaze = GAZE, bright = 1, left = -1, low = false) {
      const spot = head && gazeSpot(head); beam.intensity = spot ? (torch ? 5 : 2.4) * bright : 0; eye.visible = !!spot; torchRing.visible = !!spot && torch; if (!head || !spot) return;
      const f = forward(head.q), far = Math.hypot(spot[0] - head.p[0], head.p[1], spot[1] - head.p[2]), wide = Math.min(spec.watch, Math.atan(spec.pool / far)), across = far * Math.tan(wide);
      beam.position.set(...head.p); beam.target.position.set(spot[0], 0, spot[1]); beam.angle = torch ? Math.atan(RULES.torch * 1.12 / far) : Math.min(spec.near, Math.atan(spec.rim / far));
      // The pool is the cone cut by the floor: as wide as the cone across the gaze, longer along it the flatter the gaze.
      eye.position.set(spot[0], .008, spot[1]); eye.rotation.y = Math.atan2(f[0], f[2]); eye.scale.set(across, 1, Math.min(across * 3, across / Math.max(.2, -f[1])));
      torchRing.position.set(spot[0], .009, spot[1]); torchRing.scale.setScalar(RULES.torch);
      (poolRing.material as MeshBasicMaterial).opacity = Math.min(1, .8 * bold); (poolHalo.material as MeshBasicMaterial).opacity = Math.max(0, Math.min(.6, (bold - 1) * .5));
      arc.count = left < 0 ? 0 : Math.max(1, Math.ceil(left * TICKS)); arcTone.color.set(low ? CORAL : CREAM); arcTone.opacity = low ? .65 + .35 * Math.sin(performance.now() / 90) : Math.min(1, .75 * bold);
    },
    /** The ring under what a pinch would poke (`armed`: the pinch is down on it), and the hand on the floor a pinch would grab the house by. */
    aim(suspect: Suspect | null, armed = false) {
      aimRing.visible = !!suspect; aimHalo.visible = !!suspect && bold > 1; if (!suspect) return;
      const y = (suspect.y ?? 0) + (suspect.r ? suspect.tall / 2 + .004 : .01), size = (suspect.r ? suspect.r + .05 : suspect.y ? .1 : .07) * (armed ? .8 : 1) * Math.min(1.5, Math.max(1, bold));
      for (const ring of [aimRing, aimHalo]) { ring.position.set(suspect.x, y, suspect.z); ring.scale.setScalar(size); (ring.material as MeshBasicMaterial).color.set(armed ? SUN : LIME); }
      (aimHalo.material as MeshBasicMaterial).opacity = Math.min(.6, (bold - 1) * .5);
    },
    hand(at: readonly [number, number] | null, held = false) { grab.visible = !!at; if (at) { grab.position.set(at[0], .011, at[1]); grab.rotation.y = Math.PI / 4; grab.scale.setScalar((held ? .075 : .055) * Math.min(1.5, Math.max(1, bold))); (grab.material as MeshBasicMaterial).color.set(held ? SUN : SKY); (grab.material as MeshBasicMaterial).opacity = held ? .95 : Math.min(1, .6 * bold); } },
  };
}
