/** Three brass-trimmed cases. Only the cases are present in passthrough. */
import { BackSide, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, SphereGeometry, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { showOnlyTo } from '../../../../party-xr/src/layers';
import { BAYS, CABINET, COLLECTIONS } from '../model';
import { GOLD, at, ball, box, cyl, merge, ring, type Part } from './things';

const PI = Math.PI, WOOD = '#146158', DARK = '#0a3439', LIGHT = '#3e9885', BRASS = '#ba692a', RIM = '#ffdb78';
const TOP = CABINET.top, FLOOR = .7;
const star = () => { const shape = new Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .052 : .125, a = i / 10 * PI * 2 + PI / 2; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new ShapeGeometry(shape.closePath() as Shape); };
const moon = () => { const shape = new Shape(); shape.absarc(0, 0, .12, PI * .32, PI * 1.68, false); shape.absarc(.075, 0, .098, PI * 1.36, PI * .64, true); return new ShapeGeometry(shape, 16); };
const sun = (): BufferGeometry[] => [new CircleGeometry(.075, 20), ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * PI * 2, c = Math.cos(a), s = Math.sin(a), shape = new Shape(); shape.moveTo(c * .092 - s * .026, s * .092 + c * .026).lineTo(c * .15, s * .15).lineTo(c * .092 + s * .026, s * .092 - c * .026); return new ShapeGeometry(shape.closePath() as Shape); })];


function caseParts(bay: number): Part[] {
  const emblem = bay === 0 ? [star()] : bay === 1 ? [moon()] : sun();
  const parts: Part[] = [
    [at(box(1.055, TOP - FLOOR + .05, .02), [0, (TOP + FLOOR) / 2, -.21]), DARK],
    [at(box(1.065, FLOOR, .34), [0, FLOOR / 2, -.04]), DARK],
    [at(box(1.1, .07, .37), [0, .04, -.04]), WOOD],
    [at(box(1.1, .02, .38), [0, .075, -.04]), BRASS],
    [at(box(1.09, .04, .37), [0, FLOOR - .01, -.04]), WOOD],
    [at(box(1.1, .025, .375), [0, FLOOR, -.04]), GOLD],
    // The enamel crest reads above each case even in the overhead shot.
    [at(new CircleGeometry(.256, 32), [0, TOP + .1, -.13]), WOOD],
    [at(ring(.243, .016), [0, TOP + .1, -.118]), BRASS],
    [at(ring(.213, .006), [0, TOP + .1, -.117]), RIM],
    ...emblem.map((shape): Part => [at(shape, [0, TOP + .126, -.105], [0, 0, 0], .92), RIM]),
    [at(box(1.065, .065, .15), [0, TOP + .018, -.147]), WOOD],
    [at(box(1.08, .015, .16), [0, TOP + .048, -.142]), GOLD],
  ];
  for (const side of [-1, 1]) {
    const x = side * .511, door = side * .256;
    parts.push(
      [at(box(.038, TOP - FLOOR + .035, .3), [x, (TOP + FLOOR) / 2, -.05]), DARK],
      [at(cyl(.033, .031, 1.385, 10), [x, 1.413, .103]), WOOD],
      [at(box(.009, 1.36, .012), [x, 1.405, .134]), RIM],
      [at(ball(.043, 9), [x, TOP + .047, .105]), GOLD],
      [at(ball(.022, 8), [x, TOP + .093, .105]), RIM],
      [at(box(.44, .515, .018), [door, .38, .132]), WOOD],
      [at(box(.372, .441, .009), [door, .38, .144]), BRASS],
      [at(box(.354, .425, .011), [door, .38, .146]), DARK],
      [at(box(.31, .383, .009), [door, .38, .151]), WOOD],
      [at(box(.108, .108, .011), [door, .38, .155], [0, 0, PI / 4]), DARK],
      [at(box(.085, .085, .012), [door, .38, .157], [0, 0, PI / 4]), BRASS],
      [at(ball(.021, 8), [door, .38, .181]), GOLD],
    );
    for (const y of [...CABINET.shelfY, TOP]) {
      parts.push([at(cyl(.04, .04, .05, 10), [x, y - .014, .1]), BRASS], [at(cyl(.042, .042, .015, 10), [x, y, .1]), RIM]);
    }
  }
  for (const y of CABINET.shelfY) {
    parts.push(
      [at(box(1, .034, .307), [0, y - .017, -.05]), WOOD],
      [at(box(1, .023, .012), [0, y - .017, .103]), BRASS],
      [at(box(1, .009, .013), [0, y - .003, .104]), RIM],
      [at(box(1, .008, .016), [0, y - .033, .099]), LIGHT],
    );
    for (const x of [-.3, 0, .3]) {
      parts.push([at(cyl(.105, .11, .012, 18), [x, y - .004, -.003]), GOLD]);
    }
  }
  return parts;
}

/** All the glow, pools of shadow and velvet folds are baked once at mount. */
function texture(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const surface = new CanvasTexture(canvas);
  surface.colorSpace = SRGBColorSpace;
  return surface;
}
function glint(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r); g.quadraticCurveTo(x + 1, y - 1, x + r * .64, y);
  g.quadraticCurveTo(x + 1, y + 1, x, y + r); g.quadraticCurveTo(x - 1, y + 1, x - r * .64, y);
  g.quadraticCurveTo(x - 1, y - 1, x, y - r); g.fill();
}

function velvet() {
  return texture(512, 768, g => {
    for (let x = 0; x < 512; x += 64) {
      const silk = g.createLinearGradient(x, 0, x + 64, 0);
      silk.addColorStop(0, '#400a25'); silk.addColorStop(.24, '#8a123b'); silk.addColorStop(.56, '#d42e55');
      silk.addColorStop(.75, '#9e1641'); silk.addColorStop(1, '#400a25');
      g.fillStyle = silk; g.fillRect(x, 0, 64, 768);
      g.fillStyle = '#ffcf7ab0';
      for (let y = 52; y < 730; y += 86) glint(g, x + 32, y + x / 64 % 2 * 40, 8);
    }
    const shade = g.createLinearGradient(0, 0, 0, 768);
    shade.addColorStop(0, '#17001eaa'); shade.addColorStop(.45, '#ec4b6600'); shade.addColorStop(1, '#21021fbb');
    g.fillStyle = shade; g.fillRect(0, 0, 512, 768);
    for (let x = -64; x < 512; x += 128) {
      g.strokeStyle = '#f6bf66'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x, 680); g.quadraticCurveTo(x + 64, 764, x + 128, 680); g.stroke();
      g.fillStyle = '#fff0bd'; glint(g, x + 64, 712, 20);
    }
    g.fillStyle = '#fadb8d'; g.fillRect(0, 743, 512, 4); g.fillRect(0, 753, 512, 9);
  });
}
function silk() {
  return texture(600, 840, g => {
    g.fillStyle = '#122231'; g.fillRect(0, 0, 600, 840);
    for (const y of [540, 288, 36]) for (const x of [120, 300, 480]) {
      const light = g.createRadialGradient(x, y + 161, 0, x, y + 161, 169);
      light.addColorStop(0, '#789d95'); light.addColorStop(.5, '#465676'); light.addColorStop(1, '#182039');
      g.beginPath(); g.arc(x, y + 94, 86, PI, 2 * PI); g.lineTo(x + 86, y + 252); g.lineTo(x - 86, y + 252); g.closePath();
      g.fillStyle = light; g.fill();
      g.strokeStyle = '#ad8e61'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#f4d18c'; glint(g, x, y + 27, 11);
      g.fillStyle = '#efd7a7a0'; glint(g, x + 67, y + 83, 6); glint(g, x - 67, y + 83, 6);
    }
    const vignette = g.createLinearGradient(0, 0, 600, 0);
    vignette.addColorStop(0, '#070c21ee'); vignette.addColorStop(.16, '#070c2100');
    vignette.addColorStop(.84, '#070c2100'); vignette.addColorStop(1, '#070c21ee');
    g.fillStyle = vignette; g.fillRect(0, 0, 600, 840);
  });
}
function plinth() {
  return texture(192, 192, g => {
    const shadow = g.createRadialGradient(96, 95, 4, 96, 96, 95);
    shadow.addColorStop(0, '#190d25'); shadow.addColorStop(.75, '#a02b50'); shadow.addColorStop(.94, '#d44669'); shadow.addColorStop(1, '#531631');
    g.fillStyle = shadow; g.fillRect(0, 0, 192, 192);
  });
}
function wallpaper(): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 512; const g = canvas.getContext('2d')!;
  g.fillStyle = '#17213a'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#183044' : '#17253a'; g.fillRect(i * 64, 0, 64, 372); }
  g.fillStyle = 'rgba(255,210,74,.5)'; for (let y = 40; y < 360; y += 80) for (let x = 0; x < 4; x++) { const cx = x * 64 + 32, cy = y + (x % 2) * 40; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 6, cy); g.lineTo(cx, cy + 9); g.lineTo(cx - 6, cy); g.fill(); }
  g.fillStyle = '#ffd24a'; g.fillRect(0, 368, 256, 6); g.fillStyle = '#101b2c'; g.fillRect(0, 374, 256, 138); g.fillStyle = '#183850'; for (let x = 12; x < 256; x += 64) g.fillRect(x, 392, 40, 100);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.wrapS = RepeatWrapping; texture.repeat.set(14, 1); return texture;
}
function boards(): CanvasTexture {
  const size = 1024, canvas = document.createElement('canvas'); canvas.width = canvas.height = size; const g = canvas.getContext('2d')!, tones = ['#673a36', '#532d34', '#693b37', '#603432'];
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



export function buildRoom(scope: ResourceScope, parent: Object3D, shared: MeshLambertMaterial) {
  const group = new Group(), backdrop = new Group(), dummy = new Object3D();
  const bays = Array.from({ length: BAYS }, (_, bay) => {
    const yaw = CABINET.yaw[bay], node = new Group();
    node.position.set(-Math.sin(yaw) * CABINET.radius, 0, -Math.cos(yaw) * CABINET.radius);
    node.rotation.y = yaw; node.updateMatrix();
    return node;
  });
  parent.add(group);
  scope.defer(() => group.removeFromParent());
  const cases = merge(bays.flatMap((node, bay) => caseParts(bay).map(([geometry, paint]): Part => [geometry.applyMatrix4(node.matrix), paint])));
  const silkMat = scope.own(new MeshLambertMaterial({ map: scope.own(silk()) }));
  const lining = scope.own(new InstancedMesh(scope.own(new PlaneGeometry(1, TOP - FLOOR).translate(0, (TOP + FLOOR) / 2, -.191)), silkMat, BAYS));
  const bases = scope.own(new InstancedMesh(scope.own(new CircleGeometry(.098, 18).rotateX(-PI / 2)), scope.own(new MeshLambertMaterial({ map: scope.own(plinth()) })), 27));
  bays.forEach((node, index) => {
    lining.setMatrixAt(index, node.matrix);
    CABINET.shelfY.forEach((y, row) => {
      for (let col = 0; col < 3; col++) {
        dummy.position.set((col - 1) * CABINET.gap, y + .0021, -.003); dummy.updateMatrix();
        bases.setMatrixAt(index * 9 + row * 3 + col, dummy.matrix.premultiply(node.matrix));
      }
    });
  });
  group.add(new Mesh(scope.own(cases), shared), lining, bases, ...bays);

  const cloth = scope.own(new MeshLambertMaterial({ map: scope.own(velvet()), side: DoubleSide }));
  const sheet = scope.own(new PlaneGeometry(1, 1).translate(0, -.5, 0)), drop = TOP - FLOOR + .02;
  const rail = scope.own(merge([
    [box(1.02, .033, .035), BRASS], [at(box(1, .013, .04), [0, .002, 0]), RIM],
    ...[-1, 1].map((side): Part => [at(ball(.027, 9), [side * .51, 0, 0]), GOLD]),
  ]));
  const blinds = bays.map(node => {
    const blind = new Mesh(sheet, cloth), bar = new Mesh(rail, shared);
    blind.position.set(0, TOP, .14); bar.position.set(0, TOP, .14);
    node.add(blind, bar);
    return { blind, bar, down: 1, shake: 0 };
  });

  // Beyond the cases. Window light, an inlaid rug and drifting flecks of gold in the rafters.
  const floor = new Mesh(scope.own(new CircleGeometry(3.4, 40).rotateX(-PI / 2)), scope.own(new MeshLambertMaterial({ map: scope.own(boards()) })));
  floor.position.set(.013, 0, .009);
  const wall = new Mesh(scope.own(new CylinderGeometry(3.3, 3.3, 3.75, 48, 1, true)), scope.own(new MeshLambertMaterial({ map: scope.own(wallpaper()), side: BackSide })));
  wall.position.y = 1.86;
  const glass = scope.own(new MeshBasicMaterial({ map: scope.own(nightWindow()) }));
  const windows = scope.own(new InstancedMesh(scope.own(new PlaneGeometry(.62, 1.24)), glass, 6));
  [-2.1, -1.32, -.385, .385, 1.32, 2.1].forEach((a, i) => {
    dummy.position.set(-Math.sin(a) * 3.2, 1.52, -Math.cos(a) * 3.2);
    dummy.rotation.y = a; dummy.updateMatrix();
    windows.setMatrixAt(i, dummy.matrix);
  });
  const glow = scope.own(new MeshBasicMaterial({ color: '#ffe08a' })), count = 88;
  const flecks = scope.own(new InstancedMesh(scope.own(new SphereGeometry(.018, 6, 4)), glow, count));
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996, distance = 1.95 + i % 13 * .074;
    dummy.position.set(-Math.sin(a) * distance, .55 + i * 2.173 % 2.6, -Math.cos(a) * distance);
    dummy.scale.set(.36 + i % 4 * .12, 1.55, .4);
    dummy.rotation.set(0, a, .25);
    dummy.updateMatrix(); flecks.setMatrixAt(i, dummy.matrix);
  }
  backdrop.add(floor, wall, windows, flecks);
  group.add(backdrop); showOnlyTo(backdrop, 'backdrop');

  const sky = new HemisphereLight('#fff1dc', '#76629a', 1.72), sun = new DirectionalLight('#fff7ea', 1.91);
  sun.position.set(.7, 3.2, 2.4); sun.target.position.set(0, 1.2, -1.2);
  group.add(sky, sun, sun.target);
  const warm = new Color('#fff1dc'), cold = new Color('#7f97ff'), lit = new Color('#ffe08a'), unlit = new Color('#3a2f52');
  const day = new Color('#10203b'), black = new Color('#04050c'), night = new Color('#0a1030'), white = new Color('white');
  let dark = 0, collection = -1;
  return {
    group, background: new Color().copy(day),
    update(down: number, lights: number, tv: boolean, seconds: number, dt: number, exhibit: number, still: boolean) {
      if (exhibit !== collection) {
        collection = exhibit;
        day.set(COLLECTIONS[collection].ink);
        silkMat.color.set(COLLECTIONS[collection].gem).lerp(white, .41);
      }
      dark += (lights - dark) * (1 - Math.exp(-dt / .3));
      const k = still ? 1 : 1 - Math.exp(-dt / .16);
      for (const item of blinds) {
        item.down += (down - item.down) * k; item.shake = Math.max(0, item.shake - dt);
        const wobble = item.shake > 0 ? Math.sin(seconds * 46) * .012 * item.shake : 0;
        item.blind.visible = item.down > .01;
        item.blind.scale.y = Math.max(.01, item.down * drop); item.blind.position.x = wobble;
        item.bar.position.set(wobble, TOP - item.down * drop, .14);
      }
      flecks.position.y = still ? 0 : Math.sin(seconds * .43) * .17;
      flecks.rotation.y = still ? 0 : seconds * .012;
      sky.intensity = 1.72 + ((tv ? .62 : .1) - 1.72) * dark;
      sun.intensity = 1.91 + ((tv ? .5 : .05) - 1.91) * dark;
      sky.color.copy(warm).lerp(cold, tv ? dark : 0);
      glow.color.copy(lit).lerp(unlit, dark);
      glass.color.setScalar(1 - dark * .6);
      this.background.copy(day).lerp(tv ? night : black, dark);
    },
    get covered() { return blinds[0].down > .985; },
    shudder() { for (const item of blinds) item.shake = .5; },
  };
}
