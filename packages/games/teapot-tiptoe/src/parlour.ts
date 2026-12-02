/**
 * The 3D parlour, built in code and shared by the glasses and the TV mirror. Stereo budget: the room is three draw calls
 * (floor, walls, furniture), props, mice, crumbs and confetti are instanced, one spotlight is the gaze. No shadows.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import { forward, type Vec3 } from '../../../party-xr/src/pose';
import { CRUMB, FLOOR, FURNITURE, GAZE, HALF, HOLES, RUG, TALL, TONES, WALL, aimAt, readCrumbs, readMice, readProps, type Fx, type Head, type Suspect, type View } from './model';

const CREAM = '#fff6e5', CORAL = '#ff5748', LIME = '#78d955', SKY = '#28c6e7', INK = '#0b1030';
/** Mice and props are drawn larger than life so they read at arm's length and in the TV mirror. */
const MOUSE = 1.6, PROP = 1.3;
const paint = (geometry: BufferGeometry, color: string) => { const c = new Color(color), data = new Float32Array(geometry.attributes.position.count * 3); for (let i = 0; i < data.length; i += 3) data.set([c.r, c.g, c.b], i); return geometry.setAttribute('color', new BufferAttribute(data, 3)); };
const slab = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: string) => paint(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color);
const ball = (radius: number, x: number, y: number, z: number, color: string, sx = 1, sy = 1, sz = 1) => paint(new SphereGeometry(radius, 10, 8).scale(sx, sy, sz).translate(x, y, z), color);
const post = (top: number, bottom: number, height: number, x: number, y: number, z: number, color: string, sides = 12) => paint(new CylinderGeometry(top, bottom, height, sides).translate(x, y + height / 2, z), color);
function merge(scope: ResourceScope, parts: BufferGeometry[]) { const merged = scope.own(mergeGeometries(parts)); for (const part of parts) part.dispose(); return merged; }
const lighter = (color: string, by = .35) => `#${new Color(color).lerp(new Color('#ffffff'), by).getHexString()}`;

/** Every piece of furniture as boxes, cylinders and spheres in one geometry. Collision and sight use the plain boxes in model.ts. */
function furniture(): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const b of FURNITURE) {
    const tone = TONES[b.kind], pale = lighter(tone), w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (b.kind === 'sofa') {
      parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, .075, tone), slab(b.x0, b.z0, b.x1, b.z0 + .05, .075, b.y1, tone), slab(b.x0, b.z0, b.x0 + .04, b.z1, .075, .12, tone), slab(b.x1 - .04, b.z0, b.x1, b.z1, .075, .12, tone));
      for (const side of [0, 1]) parts.push(slab(b.x0 + .05 + side * (w - .1) / 2, b.z0 + .055, b.x0 + .05 + (side + 1) * (w - .1) / 2 - .008, b.z1 - .008, .075, .095, pale));
    } else if (b.kind === 'armchair') {
      parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, .07, tone), slab(b.x1 - .05, b.z0, b.x1, b.z1, .07, b.y1, tone), slab(b.x0, b.z0, b.x1, b.z0 + .035, .07, .11, tone), slab(b.x0, b.z1 - .035, b.x1, b.z1, .07, .11, tone), slab(b.x0 + .01, b.z0 + .04, b.x1 - .055, b.z1 - .04, .07, .088, pale));
    } else if (b.kind === 'bookcase') {
      parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, b.y1, tone));
      // Shelves of bright spines on the face that looks into the room.
      for (let shelf = 0; shelf < 3; shelf++) for (let book = 0; book < 9; book++) { const z = b.z0 + .02 + book * (d - .04) / 9, tall = .055 + (book * 7 + shelf * 3) % 4 * .006; parts.push(slab(b.x1 - .004, z, b.x1 + .006, z + (d - .04) / 9 - .006, .03 + shelf * .09, .03 + shelf * .09 + tall, [CORAL, '#ffd24a', LIME, SKY, CREAM][(book + shelf * 2) % 5])); }
    } else if (b.kind === 'table' || b.kind === 'desk') {
      // A top, an apron hanging to mouse height, four legs: mice fit under, the seeker has to crouch to see them.
      parts.push(slab(b.x0, b.z0, b.x1, b.z1, b.y1 - .014, b.y1, pale), slab(b.x0 + .008, b.z0 + .008, b.x1 - .008, b.z1 - .008, b.y0, b.y1 - .014, tone));
      for (const x of [b.x0 + .012, b.x1 - .024]) for (const z of [b.z0 + .012, b.z1 - .024]) parts.push(slab(x, z, x + .012, z + .012, 0, b.y0, pale));
      if (b.kind === 'desk') parts.push(slab(cx - .05, cz - .03, cx + .05, cz + .03, b.y1, b.y1 + .006, CREAM), post(.012, .016, .03, b.x1 - .05, b.y1, cz, CORAL));
    } else if (b.kind === 'ottoman') parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, .06, tone), slab(b.x0 + .006, b.z0 + .006, b.x1 - .006, b.z1 - .006, .06, b.y1, pale));
    else if (b.kind === 'piano') {
      parts.push(slab(b.x0, b.z0 + .07, b.x1, b.z1, 0, b.y1, tone), slab(b.x0, b.z0, b.x1, b.z0 + .07, .085, .105, tone), slab(b.x0 + .01, b.z0 + .004, b.x1 - .01, b.z0 + .05, .105, .112, CREAM));
      for (const x of [b.x0, b.x1 - .02]) parts.push(slab(x, b.z0 + .01, x + .02, b.z0 + .07, 0, .085, tone));
      for (let key = 0; key < 9; key++) parts.push(slab(b.x0 + .028 + key * .025, b.z0 + .02, b.x0 + .04 + key * .025, b.z0 + .05, .112, .117, INK));
    } else if (b.kind === 'pedestal') parts.push(post(w / 2, w / 2 + .004, b.y1 - .01, cx, 0, cz, tone, 16), post(w / 2 + .008, w / 2 + .008, .01, cx, b.y1 - .01, cz, CREAM, 16), post(.02, .02, .03, cx, b.y1, cz, SKY, 10), ball(.022, cx, b.y1 + .045, cz, CORAL));
  }
  // A floor lamp in the corner, and a frame around each mouse hole.
  parts.push(post(.03, .034, .012, .54, 0, .54, CREAM), post(.005, .005, .3, .54, .012, .54, CREAM, 6), paint(new ConeGeometry(.05, .07, 14, 1, true).translate(.54, .34, .54), '#ffd24a'));
  for (const hole of HOLES) { const inward = hole.z < 0 ? 1 : -1; parts.push(paint(new TorusGeometry(.045, .009, 6, 14, Math.PI).translate(hole.x, 0, hole.z + inward * .004), CRUMB), paint(new SphereGeometry(.042, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1, .04).translate(hole.x, 0, hole.z + inward * .002), INK)); }
  return parts;
}
const PROPS: (() => BufferGeometry[])[] = [
  // Teapot.
  () => [ball(.03, 0, .028, 0, CREAM, 1, .82, 1), post(.031, .031, .007, 0, .024, 0, CORAL, 14), post(.017, .02, .008, 0, .05, 0, CORAL), ball(.007, 0, .063, 0, CORAL),
    paint(new CylinderGeometry(.005, .009, .04, 8).rotateZ(-.9).translate(.038, .036, 0), CREAM), paint(new TorusGeometry(.015, .0045, 6, 10, Math.PI).rotateZ(Math.PI / 2).translate(-.028, .03, 0), CREAM)],
  // A stack of books.
  () => [[.072, .052, LIME, .1], [.064, .046, SKY, -.22], [.056, .042, CORAL, .3], [.046, .034, '#b58aff', -.1]].flatMap(([w, d, tone, turn], i) => [paint(new BoxGeometry(w as number, .014, d as number).rotateY(turn as number).translate(0, .007 + i * .015, 0), tone as string), paint(new BoxGeometry(w as number - .008, .009, d as number + .002).rotateY(turn as number).translate(.003, .007 + i * .015, 0), CREAM)]),
  // A plant.
  () => [post(.026, .018, .036, 0, 0, 0, '#ffa24a', 10), post(.028, .028, .006, 0, .034, 0, CREAM, 10), ...Array.from({ length: 6 }, (_, leaf) => paint(new SphereGeometry(.014, 6, 5).scale(.75, 2.3, .3).rotateX(leaf ? .6 : 0).translate(0, leaf ? .058 : .07, leaf ? .016 : 0).rotateY(leaf * Math.PI * .4), leaf % 2 ? LIME : '#a5ef6b'))],
];
/** A mouse facing +Z. White takes the player's colour through the instance colour. */
const mouse = () => [ball(.02, 0, .019, -.004, '#ffffff', 1, .9, 1.45), ball(.014, 0, .022, .027, '#ffffff'), ball(.0045, 0, .019, .041, '#ff9ab0'), ball(.01, .012, .036, .022, '#ffd2dc', 1, 1, .35), ball(.01, -.012, .036, .022, '#ffd2dc', 1, 1, .35),
  ball(.0036, .0065, .027, .037, '#101010'), ball(.0036, -.0065, .027, .037, '#101010'), paint(new CylinderGeometry(.0018, .003, .04, 5).rotateX(1.1).translate(0, .016, -.046), '#ffd2dc')];

function floorTexture(scope: ResourceScope) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), c = canvas.getContext('2d')!;
  c.fillStyle = FLOOR; c.fillRect(0, 0, 512, 512); c.strokeStyle = 'rgba(160,90,20,.28)'; c.lineWidth = 3;
  for (let row = 0; row < 12; row++) { c.beginPath(); c.moveTo(0, row * 43); c.lineTo(512, row * 43); c.stroke(); for (let x = row % 2 * 90 + 40; x < 512; x += 180) { c.beginPath(); c.moveTo(x, row * 43); c.lineTo(x, row * 43 + 43); c.stroke(); } }
  c.translate(256 + .04 / (HALF * 2) * 512, 256 + .1 / (HALF * 2) * 512); c.fillStyle = RUG; c.beginPath(); c.ellipse(0, 0, 128, 85, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = CREAM; c.lineWidth = 7; c.beginPath(); c.ellipse(0, 0, 110, 68, 0, 0, Math.PI * 2); c.stroke(); c.strokeStyle = '#ffd24a'; c.lineWidth = 4; c.beginPath(); c.ellipse(0, 0, 84, 44, 0, 0, Math.PI * 2); c.stroke();
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}
function wallTexture(scope: ResourceScope) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 128 }), c = canvas.getContext('2d')!;
  c.fillStyle = '#bfeef6'; c.fillRect(0, 0, 512, 128); c.fillStyle = '#dff8fb'; for (let x = 0; x < 512; x += 32) c.fillRect(x, 0, 14, 128);
  c.fillStyle = CREAM; c.fillRect(0, 96, 512, 32); c.fillStyle = '#ffd24a'; c.fillRect(0, 92, 512, 6);
  // A window and a picture on every wall.
  c.fillStyle = CREAM; c.fillRect(300, 14, 110, 62); c.fillStyle = '#7fdcf5'; c.fillRect(308, 22, 44, 46); c.fillRect(358, 22, 44, 46);
  c.fillStyle = '#ffd24a'; c.fillRect(96, 20, 78, 54); c.fillStyle = '#ff8f7d'; c.fillRect(104, 28, 62, 38); c.fillStyle = CREAM; c.beginPath(); c.arc(135, 47, 12, 0, Math.PI * 2); c.fill();
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}

export type Parlour = ReturnType<typeof buildParlour>;
export function buildParlour(scope: ResourceScope) {
  const group = new Group(), room = new Group(), life = new Group(), lit = (options = {}) => scope.own(new MeshLambertMaterial({ vertexColors: true, ...options })), tinted = lit();
  // The room: floor, four walls drawn from the inside only (so the seeker can look in from any side), furniture.
  const floor = new Mesh(scope.own(new PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2)), scope.own(new MeshLambertMaterial({ map: floorTexture(scope) })));
  const walls = new Mesh(merge(scope, [0, 1, 2, 3].map(side => new PlaneGeometry(HALF * 2, WALL).translate(0, WALL / 2, -HALF).rotateY(side * Math.PI / 2))), scope.own(new MeshLambertMaterial({ map: wallTexture(scope) })));
  const plinth = new Mesh(scope.own(slab(-HALF - .02, -HALF - .02, HALF + .02, HALF + .02, -.03, -.001, '#ffd24a')), tinted);
  room.add(floor, walls, plinth, new Mesh(merge(scope, furniture()), tinted));
  const pool = <T extends BufferGeometry>(geometry: T, count: number, material = tinted) => { const mesh = new InstancedMesh(geometry, material, count); mesh.count = 0; mesh.frustumCulled = false; life.add(mesh); scope.defer(() => mesh.dispose()); return mesh; };
  const props = PROPS.map(build => pool(merge(scope, build()), 24)), mice = pool(merge(scope, mouse()), 14), crumbs = pool(scope.own(paint(new CylinderGeometry(.016, .016, .014, 3), CRUMB)), 20), confetti = pool(scope.own(paint(new BoxGeometry(.012, .012, .003), '#ffffff')), 72);
  // The dust sheet over the room while the mice hide, with the countdown on it.
  const sheetCanvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), sheetTexture = scope.own(new CanvasTexture(sheetCanvas)); sheetTexture.colorSpace = SRGBColorSpace;
  const sheet = new Mesh(scope.own(new BoxGeometry(HALF * 2 + .05, .3, HALF * 2 + .05).translate(0, .15, 0)), scope.own(new MeshLambertMaterial({ map: sheetTexture }))); let sheetShows = '';
  const drawSheet = (text: string) => {
    if (text === sheetShows) return; sheetShows = text; const c = sheetCanvas.getContext('2d')!;
    c.fillStyle = '#ffd24a'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#ffe89a'; for (let i = 0; i < 16; i++) { c.beginPath(); c.arc(32 + i % 4 * 64, 32 + Math.floor(i / 4) * 64, 14, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = INK; c.font = '900 150px "Lilita One", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 128, 136); sheetTexture.needsUpdate = true;
  };
  // Light: an even wash so nothing is dark on see-through glasses, and the gaze as a spotlight from the seeker's head.
  const wash = new HemisphereLight('#ffffff', '#ffe2c4', 1.7), sun = new DirectionalLight('#ffffff', .9), gaze = new SpotLight('#fff3c4', 0, 0, GAZE.near, .4, 0); sun.position.set(.5, 1.2, .7);
  group.add(room, life, sheet, wash, sun, gaze, gaze.target);
  // Markers drawn over everything: the ring under the aimed suspect, ripples, and a "!" over a spotted mouse.
  const flat = (color: string) => scope.own(new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })), ringShape = scope.own(new RingGeometry(.78, 1, 32).rotateX(-Math.PI / 2));
  const aimRing = new Mesh(ringShape, flat(LIME)); aimRing.renderOrder = 20; aimRing.visible = false;
  const ripples = Array.from({ length: 6 }, () => { const mesh = new Mesh(ringShape, flat(CREAM)); mesh.renderOrder = 19; mesh.visible = false; return { mesh, from: 0, to: 0, born: -1e9, ms: 1 }; });
  const bangCanvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), bc = bangCanvas.getContext('2d')!;
  bc.fillStyle = CORAL; bc.beginPath(); bc.arc(32, 32, 30, 0, Math.PI * 2); bc.fill(); bc.fillStyle = CREAM; bc.font = '900 52px system-ui, sans-serif'; bc.textAlign = 'center'; bc.textBaseline = 'middle'; bc.fillText('!', 32, 35);
  const bangTexture = scope.own(new CanvasTexture(bangCanvas)); bangTexture.colorSpace = SRGBColorSpace;
  const bangMaterial = scope.own(new SpriteMaterial({ map: bangTexture, depthTest: false, depthWrite: false, toneMapped: false })), bangs = Array.from({ length: 4 }, () => { const sprite = new Sprite(bangMaterial); sprite.scale.setScalar(.06); sprite.renderOrder = 21; sprite.visible = false; return sprite; });
  group.add(aimRing, ...ripples.map(ripple => ripple.mesh), ...bangs);
  // Where the parlour would stand, while the wearer is choosing a spot.
  const outline = new Mesh(merge(scope, [slab(-HALF, -HALF, HALF, -HALF + .03, 0, .012, LIME), slab(-HALF, HALF - .03, HALF, HALF, 0, .012, LIME), slab(-HALF, -HALF, -HALF + .03, HALF, 0, .012, LIME), slab(HALF - .03, -HALF, HALF, HALF, 0, .012, LIME), paint(new ConeGeometry(.09, .18, 3).rotateX(-Math.PI / 2).translate(0, .006, -.2).scale(1, .08, 1), CREAM)]), scope.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))); outline.visible = false; group.add(outline);
  scope.defer(() => group.removeFromParent());

  const dummy = new Object3D(), tint = new Color(), matrix = new Matrix4(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), size = new Vector3(), at = new Vector3();
  const smooth = new Map<number, { x: number; z: number; seen: number }>(), bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; tone: string; spin: number }[] = [];
  const wobble = new Map<string, number>(), leaps: { x: number; z: number; tone: string; born: number }[] = [];
  let lastFx = -1, frameNo = 0;
  /** Glide an id toward where the latest snapshot put it. */
  const glide = (id: number, x: number, z: number, k: number) => { const old = smooth.get(id), next = old ? { x: old.x + (x - old.x) * k, z: old.z + (z - old.z) * k, seen: frameNo } : { x, z, seen: frameNo }; smooth.set(id, next); return next; };
  const ripple = (x: number, z: number, from: number, to: number, ms: number, color: string, nowMs: number) => { const free = [...ripples].sort((a, b) => a.born - b.born)[0]; Object.assign(free, { from, to, ms, born: nowMs }); free.mesh.position.set(x, .004, z); free.mesh.material.color.set(color); };
  const burst = (x: number, z: number, tone: string, nowMs: number) => { for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, speed = .25 + (i * 37 % 10) * .03; bits.push({ x, y: .05, z, vx: Math.cos(a) * speed, vy: .7 + (i * 53 % 10) * .06, vz: Math.sin(a) * speed, born: nowMs, tone: i % 3 ? tone : i % 2 ? CREAM : '#ffd24a', spin: i }); } if (bits.length > 72) bits.splice(0, bits.length - 72); };
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;

  return {
    group,
    /** The display is additive see-through glass: keep every surface bright. */
    additive: false,
    /** Show only the outline while the wearer picks a spot. */
    placing(on: boolean) { outline.visible = on; room.visible = life.visible = !on; if (on) sheet.visible = false; },
    /**
     * Draw one frame from the latest view. `head` and `ray` are the seeker's, in the parlour's frame; `nowMs` is the server
     * clock. Returns the suspect under the ray, and reports each new event once (for sound).
     */
    update(view: View | null, head: Head | null, ray: { o: Vec3; d: Vec3 } | null, nowMs: number, dt: number, onFx?: (fx: Fx, view: View) => void): Suspect | null {
      frameNo++;
      const hide = view?.sub === 'hide', hunt = view?.sub === 'hunt', k = 1 - Math.exp(-dt / .07), colors: string[] = [];
      for (const person of view?.cast ?? []) if (person.slot >= 0) colors[person.slot] = person.color;
      if (outline.visible) return null;
      sheet.visible = hide; room.visible = life.visible = !hide; if (hide) drawSheet(String(Math.ceil(view!.hide / 1000)));
      // The gaze lights the room only during the hunt, with the wash turned down around it. See-through optics cannot show dim, so there the wash stays up.
      gaze.intensity = hunt && head ? 2.8 : 0; wash.intensity = hunt && !this.additive ? 1.3 : 1.9;
      if (head) { const f = forward(head.q); gaze.position.set(...head.p); gaze.target.position.set(head.p[0] + f[0], head.p[1] + f[1], head.p[2] + f[2]); }
      for (const item of view?.fx ?? []) {
        if (item.n <= lastFx) continue; lastFx = item.n; if (nowMs - item.at > 1500) continue;
        if (item.t === 'catch') { burst(item.x, item.z, colors[item.slot!] ?? CREAM, nowMs); leaps.push({ x: item.x, z: item.z, tone: colors[item.slot!] ?? CREAM, born: nowMs }); ripple(item.x, item.z, .03, .2, 600, LIME, nowMs); }
        else if (item.t === 'miss') { wobble.set(key(item.x, item.z), nowMs); ripple(item.x, item.z, .03, .12, 450, CORAL, nowMs); }
        else if (item.t === 'spot') ripple(item.x, item.z, .16, .04, 500, CORAL, nowMs);
        else if (item.t === 'squeak') { ripple(item.x, item.z, .02, .14, 900, CREAM, nowMs); ripple(item.x, item.z, .02, .1, 1200, '#b58aff', nowMs); }
        onFx?.(item, view!);
      }
      // Props, real and pretend alike.
      const counts = [0, 0, 0], suspects: Suspect[] = [];
      for (const item of view && !hide ? readProps(view.props) : []) {
        const p = glide(item.id, item.x, item.z, k), since = nowMs - (wobble.get(key(item.x, item.z)) ?? -1e9), squash = since < 600 ? 1 + Math.sin(since / 600 * Math.PI * 4) * .25 * (1 - since / 600) : 1;
        dummy.position.set(p.x, 0, p.z); dummy.rotation.set(0, item.turn, 0); dummy.scale.set((2 - squash) * PROP, squash * PROP, (2 - squash) * PROP); dummy.updateMatrix(); props[item.kind].setMatrixAt(counts[item.kind]++, dummy.matrix);
        if (hunt) suspects.push({ id: item.id, x: p.x, z: p.z, tall: TALL.prop });
      }
      // After the turn, each survivor's disguise floats off it.
      for (const item of view?.sub === 'over' ? readMice(view.mice) : []) if (item.kind >= 0 && !item.caught) { dummy.position.set(item.x, .09 + Math.sin(nowMs / 300 + item.slot) * .012, item.z); dummy.rotation.set(0, nowMs / 700, 0); dummy.scale.setScalar(PROP); dummy.updateMatrix(); props[item.kind].setMatrixAt(counts[item.kind]++, dummy.matrix); }
      props.forEach((mesh, kind) => { mesh.count = counts[kind]; mesh.instanceMatrix.needsUpdate = true; });
      // Mice: a scurrying bob, a "!" over a spotted one, and the leap of one just caught.
      let shown = 0, bang = 0;
      for (const item of view && !hide ? readMice(view.mice) : []) {
        if (item.caught) continue;
        const p = glide(item.id || 5000 + item.slot, item.x, item.z, k), moving = Math.hypot(item.x - p.x, item.z - p.z) > .002;
        dummy.position.set(p.x, moving ? Math.abs(Math.sin(nowMs / 55 + item.slot)) * .008 : 0, p.z); dummy.rotation.set(0, item.heading, 0); dummy.scale.setScalar(item.exposed ? MOUSE * 1.2 : MOUSE); dummy.updateMatrix();
        mice.setMatrixAt(shown, dummy.matrix); mice.setColorAt(shown++, tint.set(item.exposed && Math.floor(nowMs / 120) % 2 ? '#ffffff' : colors[item.slot] ?? CREAM));
        if (item.exposed && bang < bangs.length) { bangs[bang].position.set(p.x, .13, p.z); bangs[bang++].visible = true; }
        if (hunt) suspects.push({ id: item.id, x: p.x, z: p.z, tall: TALL.mouse });
      }
      for (let i = bang; i < bangs.length; i++) bangs[i].visible = false;
      for (let i = leaps.length - 1; i >= 0; i--) {
        const age = (nowMs - leaps[i].born) / 1100; if (age >= 1 || age < 0) { leaps.splice(i, 1); continue; }
        dummy.position.set(leaps[i].x, Math.sin(age * Math.PI) * .16, leaps[i].z); dummy.rotation.set(0, age * 14, 0); dummy.scale.setScalar(MOUSE * 1.4 * (1 - age * age)); dummy.updateMatrix(); mice.setMatrixAt(shown, dummy.matrix); mice.setColorAt(shown++, tint.set(leaps[i].tone));
      }
      mice.count = shown; mice.instanceMatrix.needsUpdate = true; if (mice.instanceColor) mice.instanceColor.needsUpdate = true;
      // Crumbs on the floor, and one riding on each mouse that carries.
      let crumb = 0;
      const cheese = (x: number, y: number, z: number, spin: number) => { dummy.position.set(x, y, z); dummy.rotation.set(0, spin, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); crumbs.setMatrixAt(crumb++, dummy.matrix); };
      for (const [i, item] of (view && !hide ? readCrumbs(view.crumbs) : []).entries()) cheese(item.x, .014 + Math.sin(nowMs / 400 + i) * .004, item.z, nowMs / 900 + i);
      for (const item of view && !hide ? readMice(view.mice) : []) if (item.carry && !item.caught) { const p = smooth.get(item.id || 5000 + item.slot); if (p) cheese(p.x, .075, p.z, item.heading); }
      crumbs.count = crumb; crumbs.instanceMatrix.needsUpdate = true;
      // Confetti falls under gravity for a second and a half.
      let bit = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i], age = (nowMs - b.born) / 1000; if (age > 1.5 || age < 0) { bits.splice(i, 1); continue; }
        at.set(b.x + b.vx * age, Math.max(.004, b.y + b.vy * age - 2.2 * age * age), b.z + b.vz * age); turn.setFromAxisAngle(UP, age * 9 + b.spin); matrix.compose(at, turn, size.setScalar(1));
        confetti.setMatrixAt(bit, matrix); confetti.setColorAt(bit++, tint.set(b.tone));
      }
      confetti.count = bit; confetti.instanceMatrix.needsUpdate = true; if (confetti.instanceColor) confetti.instanceColor.needsUpdate = true;
      for (const item of ripples) { const age = (nowMs - item.born) / item.ms; item.mesh.visible = age >= 0 && age < 1; if (item.mesh.visible) { item.mesh.scale.setScalar(item.from + (item.to - item.from) * age); item.mesh.material.opacity = 1 - age; } }
      if (frameNo % 120 === 0) for (const [id, value] of smooth) if (frameNo - value.seen > 120) smooth.delete(id);
      // Forgiving aim: ring the suspect nearest the ray.
      const aimed = hunt && ray ? aimAt(ray, suspects) : null;
      aimRing.visible = !!aimed; if (aimed) { aimRing.position.set(aimed.x, .005, aimed.z); aimRing.scale.setScalar(.06 + Math.sin(nowMs / 130) * .004); }
      return aimed;
    },
  };
}
