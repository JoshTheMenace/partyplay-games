/** The painted ground (streets, pavements, the loading bays and the ray's delivery ring, in one texture) and the sky the island floats in. */
import { BackSide, BoxGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, SphereGeometry, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { showOnlyTo } from '../../../../party-xr/src/layers';
import { D, DISTRICTS, HALF, PLANS, RAY, SHOP, TOWN, W, node, type District } from '../model';
import { Flock, place, type Kit } from './kit';

/** Canvas pixels per metre. */
const S = 1000, TAU = Math.PI * 2, CREAM = '#fff6e5';
const SKIES = [
  { top: '#329ffb', horizon: '#ffedac', low: '#62baf3', road: '#565e90', grass: '#8fda63' },
  { top: '#006ad9', horizon: '#a3faff', low: '#3394e0', road: '#375e88', grass: '#46dabb' },
  { top: '#321971', horizon: '#ff94ad', low: '#603cae', road: '#423c75', grass: '#bc93fd' },
] as const;
export const SKY = SKIES[0];

function paint(district: District) {
  const plan = PLANS[district], { road, grass } = SKIES[district];
  const canvas = document.createElement('canvas'); canvas.width = Math.round(W * S); canvas.height = Math.round(D * S);
  const c = canvas.getContext('2d')!, px = (x: number) => (x + W / 2) * S, pz = (z: number) => (z + D / 2) * S, m = (metres: number) => metres * S;
  const box = (x: number, z: number, half: number, radius: number) => { c.beginPath(); c.roundRect(px(x - half), pz(z - half), m(half * 2), m(half * 2), m(radius)); };
  const bolt = (x: number, z: number, size: number) => { c.beginPath(); for (const [index, [bx, bz]] of [[.12, -.5], [-.3, .08], [-.04, .08], [-.14, .5], [.3, -.12], [.04, -.12]].entries()) c[index ? 'lineTo' : 'moveTo'](px(x) + bx * m(size), pz(z) + bz * m(size)); c.closePath(); };
  c.fillStyle = road; c.fillRect(0, 0, canvas.width, canvas.height);
  // Dashed centre lines, wiped where streets cross.
  c.strokeStyle = 'rgba(255,246,229,.62)'; c.lineWidth = m(.0045); c.setLineDash([m(.016), m(.013)]);
  for (let i = 0; i <= TOWN.cols; i++) { const x = px(node(i, 0)[0]); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, canvas.height); c.stroke(); }
  for (let j = 0; j <= TOWN.rows; j++) { const z = pz(node(0, j)[1]); c.beginPath(); c.moveTo(0, z); c.lineTo(canvas.width, z); c.stroke(); }
  c.setLineDash([]); c.fillStyle = road;
  for (let i = 0; i <= TOWN.cols; i++) for (let j = 0; j <= TOWN.rows; j++) { const [x, z] = node(i, j); c.fillRect(px(x - TOWN.street / 2), pz(z - TOWN.street / 2), m(TOWN.street), m(TOWN.street)); }
  // Zebra crossings and a striped safety kerb.
  c.fillStyle = '#ffffff88';
  for (const i of [1, 4]) for (const j of [1, 2]) {
    const [x, z] = node(i, j);
    for (let k = -2; k <= 2; k++) c.fillRect(px(x + k * .011 - .003), pz(z - .012), m(.006), m(.024));
  }
  c.strokeStyle = CREAM; c.lineWidth = m(.008); c.strokeRect(m(.004), m(.004), canvas.width - m(.008), canvas.height - m(.008));
  c.strokeStyle = ['#fa6755', '#2bc7ce', '#b690ff'][district]; c.setLineDash([m(.03), m(.03)]);
  c.strokeRect(m(.004), m(.004), canvas.width - m(.008), canvas.height - m(.008)); c.setLineDash([]);
  // Where a vehicle stops to load a battery, and where it brings it.
  for (const lot of plan) if (lot.kind === 'shop') {
    c.fillStyle = 'rgba(255,210,74,.5)'; box(lot.x, lot.z, HALF + SHOP.reach, .03); c.fill();
    c.strokeStyle = '#ffd24a'; c.lineWidth = m(.004); c.setLineDash([m(.012), m(.008)]); c.stroke(); c.setLineDash([]);
  }
  c.fillStyle = 'rgba(40,198,231,.6)'; c.beginPath(); c.arc(px(RAY.x), pz(RAY.z), m(RAY.reach + .012), 0, TAU); c.fill();
  c.strokeStyle = CREAM; c.lineWidth = m(.005); c.setLineDash([m(.014), m(.009)]); c.stroke(); c.setLineDash([]);
  for (const lot of plan) {
    if (lot.kind === 'park') {
      c.save(); c.translate(px(lot.x), pz(lot.z)); c.scale(S, S);
      c.fillStyle = DISTRICTS[district].ink; c.strokeStyle = CREAM; c.lineWidth = .005;
      c.beginPath(); c.roundRect(-.055, -.055, .11, .11, .018); c.fill(); c.stroke();
      c.lineJoin = c.lineCap = 'round'; c.lineWidth = .009; c.strokeStyle = ['#973652', '#106671', '#4b276f'][district];
      if (district === 0) {
        c.rotate(lot.x > 0 ? Math.PI : 0);
        for (const x of [-.02, .009]) {
          c.beginPath(); c.moveTo(x, -.028); c.lineTo(x + .018, 0); c.lineTo(x, .028); c.stroke();
        }
      } else if (district === 1) {
        c.beginPath(); c.moveTo(0, .036); c.bezierCurveTo(-.031, .022, -.031, .003, -.031, -.02);
        c.lineTo(0, -.034); c.lineTo(.031, -.02); c.bezierCurveTo(.031, .003, .031, .022, 0, .036); c.stroke();
      } else {
        c.beginPath();
        for (let i = 0; i < 80; i++) c.lineTo(.00051 * i * Math.cos(i * .164), .00051 * i * Math.sin(i * .164));
        c.stroke();
      }
      c.restore(); continue;
    }
    c.save(); c.shadowColor = 'rgba(22,20,72,.5)'; c.shadowBlur = m(.012); c.shadowOffsetX = m(.004); c.shadowOffsetY = m(.007);
    c.fillStyle = '#f7ecd6'; box(lot.x, lot.z, HALF, .016); c.fill(); c.restore();
    c.fillStyle = { plaza: '#fff6e5', cottage: grass, house: grass, shop: '#ffe7a0', tower: '#dcd8f4' }[lot.kind]; box(lot.x, lot.z, HALF - .009, .011); c.fill();
    if (lot.kind === 'shop') { c.fillStyle = '#ffb21f'; for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { bolt(lot.x + dx * (HALF + .017), lot.z + dz * (HALF + .017), .026); c.fill(); } }
    if (lot.kind === 'tower') { c.strokeStyle = 'rgba(104,112,180,.28)'; c.lineWidth = m(.002); for (let line = -2; line <= 2; line++) { c.beginPath(); c.moveTo(px(lot.x + line * .02), pz(lot.z - HALF + .01)); c.lineTo(px(lot.x + line * .02), pz(lot.z + HALF - .01)); c.moveTo(px(lot.x - HALF + .01), pz(lot.z + line * .02)); c.lineTo(px(lot.x + HALF - .01), pz(lot.z + line * .02)); c.stroke(); } }
  }
  // The plaza: a target around the ray.
  for (const [radius, color] of [[.054, '#28c6e7'], [.046, CREAM], [.036, '#ffd24a'], [.029, CREAM]] as const) { c.fillStyle = color; c.beginPath(); c.arc(px(RAY.x), pz(RAY.z), m(radius), 0, TAU); c.fill(); }
  return canvas;
}

export function buildGround(scope: ResourceScope, parent: Object3D) {
  let district: District = 0;
  const texture = scope.own(new CanvasTexture(paint(0))); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
  const ground = new Mesh(scope.own(new PlaneGeometry(W, D)), scope.own(new MeshLambertMaterial({ map: texture })));
  ground.rotation.x = -Math.PI / 2; ground.position.y = .0006; parent.add(ground);
  return (next: District) => {
    if (next === district) return;
    district = next; texture.image = paint(next); texture.needsUpdate = true;
  };
}
/** Sun and sky light. Lights reach every layer. */
export function buildLights(parent: Object3D) {
  const sun = new DirectionalLight('#fff1cd', 2.46); sun.position.set(-.56, 1.2, .41);
  parent.add(new HemisphereLight('#f0f9ff', '#7598ed', 1.86), sun, sun.target);
}
/**
 * A blue sky, a deck of cloud at `floorY` and clouds drifting round the island, all on the backdrop layer: see-through
 * glasses show the real room instead. Returns a per-frame update.
 */
export function buildSky(scope: ResourceScope, kit: Kit, parent: Object3D, floorY: number) {
  const group = new Group(), drift = new Group(), top = new Color(SKY.top), horizon = new Color(SKY.horizon), low = new Color(SKY.low), mixed = new Color();
  const shade = (geometry: SphereGeometry | CircleGeometry, pick: (x: number, y: number) => Color) => {
    const at = geometry.attributes.position, rgb = geometry.attributes.color ?? new Float32BufferAttribute(new Float32Array(at.count * 3), 3);
    for (let i = 0; i < at.count; i++) { const color = pick(at.getX(i), at.getY(i)); rgb.setXYZ(i, color.r, color.g, color.b); }
    geometry.setAttribute('color', rgb); rgb.needsUpdate = true;
  };
  const dome = new Mesh(scope.own(new SphereGeometry(40, 52, 30)), scope.own(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false })));
  const deck = new Mesh(scope.own(new CircleGeometry(9, 40)), scope.own(new MeshBasicMaterial({ vertexColors: true, fog: false })));
  deck.rotation.x = -Math.PI / 2; deck.position.y = floorY - .01;
  const clouds = new Flock(scope, kit, 'cloud', 30, drift);
  for (let i = 0; i < 16; i++) { const angle = i * 2.4, reach = 1.5 + (i * 7 % 10) * .34, size = 1 + (i * 5 % 7) * .42; clouds.put(i, place(Math.sin(angle) * reach, floorY + .08 + (i * 11 % 9) * .2 * (i % 3 ? 1 : .3), Math.cos(angle) * reach, angle, size)); }
  // A low cloud bank catches the silhouette of the floating city.
  for (let i = 0; i < 14; i++) {
    const a = i * TAU / 14, reach = 1.15 + i % 3 * .41;
    clouds.put(16 + i, place(Math.sin(a) * reach, floorY + .13 * (i % 3), Math.cos(a) * reach, a, 2.9 + i % 4 * .37, 1.8, 3.2), mixed.set('#cce8ff'));
  }
  const balloons = new Flock(scope, kit, 'balloon', 6, group), paint = ['#fb5f5b', '#44dbb5', '#ffd24a'].map(c => new Color(c));
  const towers = new InstancedMesh(scope.own(new BoxGeometry()), scope.own(new MeshBasicMaterial()), 68 * 2);
  for (let i = 0; i < 68; i++) {
    const a = i * 2.4, r = 3.75 + (i % 4) * .76, h = .29 + (i * 13 % 15) * .072, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const width = .31 + .064 * (i % 5), spire = i % 3 ? .074 : .19;
    towers.setMatrixAt(i * 2, place(x, floorY + h / 2, z, a, width, h, .39));
    towers.setMatrixAt(i * 2 + 1, place(x, floorY + h + spire / 2, z, a, width * .48, spire, .25));
  }
  scope.defer(() => towers.dispose());
  clouds.show(30); group.add(dome, deck, drift, towers); parent.add(group); showOnlyTo(group, 'backdrop');
  scope.defer(() => group.removeFromParent());
  let district = -1;
  return { group, update(seconds: number, next: District) {
    if (next !== district) {
      district = next; const sky = SKIES[district];
      top.set(sky.top); horizon.set(sky.horizon); low.set(sky.low);
      const light = new Color(next === 2 ? '#f5e1ff' : '#fff3bb');
      shade(dome.geometry, (x, y) => mixed.copy(horizon).lerp(y >= 0 ? top : low, Math.min(1, Math.abs(y) / 14))
        .lerp(light, .78 * Math.exp(-((x + 22) ** 2 + (y - 5) ** 2) / 116)));
      shade(deck.geometry, (x, y) => mixed.copy(low).lerp(horizon, Math.min(1, Math.hypot(x, y) / 9)));
      for (let i = 0; i < towers.count; i++) towers.setColorAt(i, mixed.copy(low).lerp(horizon, .16 + (Math.floor(i / 2) % 4) * .147));
      if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
    }
    drift.rotation.y = seconds * .012;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + .64 + Math.sin(seconds * .08) * .23;
      balloons.put(i, place(Math.sin(a) * 2.45, floorY + .89 + (i * .27 % .74) + .08 * Math.sin(seconds * .54 + i), Math.cos(a) * 2.45, a + .2, 1 + .26 * (i % 2)), paint[i % 3]);
    }
    balloons.show(6);
  } };
}
