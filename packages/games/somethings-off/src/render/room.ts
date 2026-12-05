/**
 * The place: three tall display cases in an arc (the Star, Moon and Sun cases), their roller blinds, and round them a
 * little curiosity shop at night. The cases are the game and are drawn everywhere; the shop is backdrop, hidden in
 * see-through glasses where the wearer's own room is the shop.
 */
import { CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, SphereGeometry, BackSide, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { showOnlyTo } from '../../../../party-xr/src/layers';
import { BAYS, CABINET } from '../model';
import { GOLD, at, ball, box, merge, type Part } from './things';

/** The wearer's avatar is drawn by third-person cameras only (the TV's wide shot, the phones). */
export const THIRD_LAYER = 7;
const PI = Math.PI, WOOD = '#b0703a', DARK = '#7b4a26', LIGHT = '#d19a5c', BACKS = ['#d6e6f7', '#e7dcf7', '#fbecc4'];
const EMBLEM_Y = 2.36, TOP = CABINET.top, FLOOR = .7;
const star = () => { const shape = new Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .052 : .125, a = i / 10 * PI * 2 + PI / 2; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new ShapeGeometry(shape.closePath() as Shape); };
const moon = () => { const shape = new Shape(); shape.absarc(0, 0, .12, PI * .32, PI * 1.68, false); shape.absarc(.075, 0, .098, PI * 1.36, PI * .64, true); return new ShapeGeometry(shape, 16); };
const sun = (): BufferGeometry[] => [new CircleGeometry(.075, 20), ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * PI * 2, c = Math.cos(a), s = Math.sin(a), shape = new Shape(); shape.moveTo(c * .092 - s * .026, s * .092 + c * .026).lineTo(c * .15, s * .15).lineTo(c * .092 + s * .026, s * .092 - c * .026); return new ShapeGeometry(shape.closePath() as Shape); })];

/** One case in its own space: x across, +z toward the wearer, things standing on z = 0. */
function caseParts(bay: number): Part[] {
  const emblem = bay === 0 ? [star()] : bay === 1 ? [moon()] : sun(), arch = new Shape(); arch.absarc(0, 0, .3, 0, PI, false);
  return [
    [at(box(1.06, TOP - FLOOR + .04, .02), [0, (TOP + FLOOR) / 2, -.2]), BACKS[bay]], [at(box(.036, TOP - FLOOR + .04, .32), [-.512, (TOP + FLOOR) / 2, -.045]), WOOD], [at(box(.036, TOP - FLOOR + .04, .32), [.512, (TOP + FLOOR) / 2, -.045]), WOOD],
    ...CABINET.shelfY.flatMap((y): Part[] => [[at(box(1, .03, .3), [0, y - .015, -.055]), LIGHT], [at(box(1, .016, .012), [0, y - .008, .1]), GOLD]]),
    [at(box(1.1, .04, .1), [0, TOP + .02, -.16]), DARK], [at(new ShapeGeometry(arch, 18), [0, TOP + .04, -.19]), WOOD], ...emblem.map((geometry): Part => [at(geometry, [0, EMBLEM_Y - .08, -.18]), GOLD]),
    [at(box(1.07, FLOOR, .34), [0, FLOOR / 2, -.04]), DARK], [at(box(1.1, .06, .37), [0, .03, -.04]), '#5c3519'], [at(box(1.1, .03, .37), [0, FLOOR - .005, -.04]), WOOD],
    [at(box(.45, .48, .012), [-.255, .37, .132]), WOOD], [at(box(.45, .48, .012), [.255, .37, .132]), WOOD], [at(ball(.02), [-.045, .39, .15]), GOLD], [at(ball(.02), [.045, .39, .15]), GOLD],
  ];
}
function stripes(): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256; const g = canvas.getContext('2d')!;
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ff7a66' : '#fff3da'; g.fillRect(i * 32, 0, 32, 256); }
  g.fillStyle = 'rgba(120,60,40,.14)'; for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 3);
  g.fillStyle = '#ffd24a'; g.fillRect(0, 236, 256, 20); g.fillStyle = '#c9892a'; for (let x = 8; x < 256; x += 32) { g.beginPath(); g.arc(x + 8, 246, 5, 0, PI * 2); g.fill(); }
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; return texture;
}
function wallpaper(): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 512; const g = canvas.getContext('2d')!;
  g.fillStyle = '#5a3f78'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#644786' : '#553b72'; g.fillRect(i * 64, 0, 64, 372); }
  g.fillStyle = 'rgba(255,210,74,.5)'; for (let y = 40; y < 360; y += 80) for (let x = 0; x < 4; x++) { const cx = x * 64 + 32, cy = y + (x % 2) * 40; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 6, cy); g.lineTo(cx, cy + 9); g.lineTo(cx - 6, cy); g.fill(); }
  g.fillStyle = '#ffd24a'; g.fillRect(0, 368, 256, 6); g.fillStyle = '#3f2a55'; g.fillRect(0, 374, 256, 138); g.fillStyle = '#4b3366'; for (let x = 12; x < 256; x += 64) g.fillRect(x, 392, 40, 100);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.wrapS = RepeatWrapping; texture.repeat.set(14, 1); return texture;
}
function boards(): CanvasTexture {
  const size = 1024, canvas = document.createElement('canvas'); canvas.width = canvas.height = size; const g = canvas.getContext('2d')!, tones = ['#8a5a3a', '#7d5033', '#946240', '#855638'];
  for (let row = 0; row < 16; row++) for (let x = -(row % 2) * 160; x < size; x += 320) { g.fillStyle = tones[(row * 7 + Math.floor(x / 320 + 9)) % 4]; g.fillRect(x, row * 64, 318, 62); }
  // The rug the wearer stands on: 1.2 m across the middle of a 6.8 m floor.
  const rings: [number, string][] = [[.18, '#a3324a'], [.165, '#ffd24a'], [.155, '#c2415b'], [.1, '#7b2a52'], [.09, '#ffd24a'], [.08, '#c2415b']];
  for (const [r, color] of rings) { g.fillStyle = color; g.beginPath(); g.arc(size / 2, size / 2, r * size, 0, PI * 2); g.fill(); }
  g.fillStyle = '#ffd24a'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = (i % 2 ? .022 : .052) * size, a = i / 10 * PI * 2 - PI / 2; g[i ? 'lineTo' : 'moveTo'](size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r); } g.fill();
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; return texture;
}
function nightWindow(): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 256; const g = canvas.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#0d1440'); sky.addColorStop(1, '#3a3f8f'); g.fillStyle = '#e8c98a'; g.fillRect(0, 0, 128, 256);
  g.fillStyle = sky; g.beginPath(); g.moveTo(10, 246); g.lineTo(10, 70); g.arc(64, 70, 54, PI, 0); g.lineTo(118, 246); g.fill();
  g.fillStyle = '#fff6e5'; for (let i = 0; i < 26; i++) g.fillRect(16 + (i * 53) % 96, 30 + (i * 97) % 200, 2, 2);
  g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(80, 84, 20, 0, PI * 2); g.fill(); g.fillStyle = '#16205a'; g.beginPath(); g.arc(89, 78, 17, 0, PI * 2); g.fill();
  g.fillStyle = '#e8c98a'; g.fillRect(60, 16, 8, 232); g.fillRect(10, 150, 108, 8);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; return texture;
}

export type Room = ReturnType<typeof buildRoom>;
/** `shared` is the vertex-coloured material the things use too. `quality` low leaves the string lights and windows out. */
export function buildRoom(scope: ResourceScope, parent: Object3D, shared: MeshLambertMaterial) {
  const group = new Group(), backdrop = new Group(), matrix = new Matrix4(), bays = Array.from({ length: BAYS }, (_, bay) => { const yaw = CABINET.yaw[bay], node = new Group(); node.position.set(-Math.sin(yaw) * CABINET.radius, 0, -Math.cos(yaw) * CABINET.radius); node.rotation.y = yaw; node.updateMatrix(); return node; });
  parent.add(group); scope.defer(() => group.removeFromParent());
  // All three cases are one mesh.
  const cases = merge(bays.flatMap((node, bay) => caseParts(bay).map(([geometry, paint]): Part => [geometry.applyMatrix4(matrix.copy(node.matrix)), paint])));
  group.add(new Mesh(scope.own(cases), shared), ...bays);
  // Blinds: one sheet a case, hung from the top and let down by scaling, and the bar along its bottom edge.
  const cloth = scope.own(new MeshLambertMaterial({ map: scope.own(stripes()), side: DoubleSide })), sheet = scope.own(new PlaneGeometry(1.01, 1).translate(0, -.5, 0)), rail = scope.own(merge([[box(1.05, .045, .045), DARK]])), drop = TOP - FLOOR + .02;
  const blinds = bays.map(node => { const blind = new Mesh(sheet, cloth), bar = new Mesh(rail, shared); blind.position.set(0, TOP, .128); bar.position.set(0, TOP, .13); node.add(blind, bar); return { blind, bar, down: 1, shake: 0 }; });

  // The shop: floorboards and a rug, a papered wall all the way round, two night windows between the cases, fairy lights.
  const floor = new Mesh(scope.own(new CircleGeometry(3.4, 40).rotateX(-PI / 2)), scope.own(new MeshLambertMaterial({ map: scope.own(boards()) })));
  // Software WebGL draws rubbish for a triangle with a corner exactly under a level camera: keep the fan's centre off the wearer's spot.
  floor.position.set(.013, 0, .009);
  const wall = new Mesh(scope.own(new CylinderGeometry(3.3, 3.3, 3.5, 48, 1, true)), scope.own(new MeshLambertMaterial({ map: scope.own(wallpaper()), side: BackSide }))); wall.position.y = 1.75;
  const glass = scope.own(new MeshBasicMaterial({ map: scope.own(nightWindow()) })), pane = scope.own(new PlaneGeometry(.62, 1.24)), windows = [-1, 1].map(side => { const mesh = new Mesh(pane, glass), a = side * .385; mesh.position.set(-Math.sin(a) * 3.2, 1.62, -Math.cos(a) * 3.2); mesh.rotation.y = a; return mesh; });
  const glow = scope.own(new MeshBasicMaterial({ color: '#ffe08a' })), count = 26, bulbs = new InstancedMesh(scope.own(new SphereGeometry(.03, 8, 6)), glow, count), dummy = new Object3D();
  for (let i = 0; i < count; i++) { const a = (i / (count - 1) - .5) * 2.5, sag = Math.abs(Math.sin(i / (count - 1) * PI * 3)) * .14; dummy.position.set(-Math.sin(a) * 2.05, 2.86 - sag, -Math.cos(a) * 2.05); dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix); }
  backdrop.add(floor, wall, ...windows, bulbs); group.add(backdrop); showOnlyTo(backdrop, 'backdrop');

  const sky = new HemisphereLight('#fff1dc', '#5a4070', 1.5), sun = new DirectionalLight('#fff7ea', 1.7); sun.position.set(.7, 3.2, 2.4); group.add(sky, sun, sun.target); sun.target.position.set(0, 1.2, -1.2);
  const warm = new Color('#fff1dc'), cold = new Color('#7f97ff'), lit = new Color('#ffe08a'), unlit = new Color('#3a2f52'), day = new Color('#241a3a'), black = new Color('#04050c'), night = new Color('#0a1030');
  let dark = 0;
  return {
    group, bays, background: new Color().copy(day),
    /**
     * Every frame. `down` is how far the blinds should be (0 up, 1 down); `lights` is how dark it should be (0 lit, 1 out) and
     * `night` whether the dark is the blue kind the room can still see in.
     */
    update(down: number, lights: number, night_: boolean, seconds: number, dt: number) {
      const k = 1 - Math.exp(-dt / .22); dark += (lights - dark) * (1 - Math.exp(-dt / .3));
      for (const item of blinds) {
        item.down += (down - item.down) * k; item.shake = Math.max(0, item.shake - dt);
        const wobble = item.shake > 0 ? Math.sin(seconds * 46) * .012 * item.shake : 0;
        item.blind.visible = item.down > .01; item.blind.scale.y = Math.max(.01, item.down * drop); item.blind.position.x = wobble; item.bar.position.set(wobble, TOP - item.down * drop, .13);
      }
      sky.intensity = 1.5 + ((night_ ? .62 : .07) - 1.5) * dark; sun.intensity = 1.7 + ((night_ ? .5 : 0) - 1.7) * dark; sky.color.copy(warm).lerp(cold, night_ ? dark : 0);
      glow.color.copy(lit).lerp(unlit, dark); glass.color.setScalar(1 - dark * .45); this.background.copy(day).lerp(night_ ? night : black, dark);
    },
    /** Something is going on behind the blinds. */
    shudder() { for (const item of blinds) item.shake = .5; },
    get dark() { return dark; },
  };
}
