/** The painted ground (streets, pavements, the loading bays and the ray's delivery ring, in one texture) and the sky the island floats in. */
import { BackSide, CanvasTexture, CircleGeometry, Color, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, SphereGeometry, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { showOnlyTo } from '../../../../party-xr/src/layers';
import { D, HALF, LOTS, RAY, SHOP, TOWN, W, node } from '../model';
import { Flock, place, type Kit } from './kit';

/** Canvas pixels per metre. */
const S = 1500, TAU = Math.PI * 2, ASPHALT = '#6870b4', CREAM = '#fff6e5';
export const SKY = { top: '#2a86ff', horizon: '#c4edff', low: '#8ad4ff' } as const;

function paint() {
  const canvas = document.createElement('canvas'); canvas.width = Math.round(W * S); canvas.height = Math.round(D * S);
  const c = canvas.getContext('2d')!, px = (x: number) => (x + W / 2) * S, pz = (z: number) => (z + D / 2) * S, m = (metres: number) => metres * S;
  const box = (x: number, z: number, half: number, radius: number) => { c.beginPath(); c.roundRect(px(x - half), pz(z - half), m(half * 2), m(half * 2), m(radius)); };
  const bolt = (x: number, z: number, size: number) => { c.beginPath(); for (const [index, [bx, bz]] of [[.12, -.5], [-.3, .08], [-.04, .08], [-.14, .5], [.3, -.12], [.04, -.12]].entries()) c[index ? 'lineTo' : 'moveTo'](px(x) + bx * m(size), pz(z) + bz * m(size)); c.closePath(); };
  c.fillStyle = ASPHALT; c.fillRect(0, 0, canvas.width, canvas.height);
  // Dashed centre lines, wiped where streets cross.
  c.strokeStyle = 'rgba(255,246,229,.62)'; c.lineWidth = m(.0045); c.setLineDash([m(.016), m(.013)]);
  for (let i = 0; i <= TOWN.cols; i++) { const x = px(node(i, 0)[0]); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, canvas.height); c.stroke(); }
  for (let j = 0; j <= TOWN.rows; j++) { const z = pz(node(0, j)[1]); c.beginPath(); c.moveTo(0, z); c.lineTo(canvas.width, z); c.stroke(); }
  c.setLineDash([]); c.fillStyle = ASPHALT;
  for (let i = 0; i <= TOWN.cols; i++) for (let j = 0; j <= TOWN.rows; j++) { const [x, z] = node(i, j); c.fillRect(px(x - TOWN.street / 2), pz(z - TOWN.street / 2), m(TOWN.street), m(TOWN.street)); }
  // The kerb around the island.
  c.strokeStyle = CREAM; c.lineWidth = m(.008); c.strokeRect(m(.004), m(.004), canvas.width - m(.008), canvas.height - m(.008));
  // Where a vehicle stops to load a battery, and where it brings it.
  for (const lot of LOTS) if (lot.kind === 'shop') {
    c.fillStyle = 'rgba(255,210,74,.5)'; box(lot.x, lot.z, HALF + SHOP.reach, .03); c.fill();
    c.strokeStyle = '#ffd24a'; c.lineWidth = m(.004); c.setLineDash([m(.012), m(.008)]); c.stroke(); c.setLineDash([]);
  }
  c.fillStyle = 'rgba(40,198,231,.6)'; c.beginPath(); c.arc(px(RAY.x), pz(RAY.z), m(RAY.reach + .012), 0, TAU); c.fill();
  c.strokeStyle = CREAM; c.lineWidth = m(.005); c.setLineDash([m(.014), m(.009)]); c.stroke(); c.setLineDash([]);
  for (const lot of LOTS) {
    c.save(); c.shadowColor = 'rgba(22,20,72,.5)'; c.shadowBlur = m(.012); c.shadowOffsetX = m(.004); c.shadowOffsetY = m(.007);
    c.fillStyle = '#f7ecd6'; box(lot.x, lot.z, HALF, .016); c.fill(); c.restore();
    c.fillStyle = { plaza: '#fff6e5', park: '#86dc66', cottage: '#8fe070', house: '#8fe070', shop: '#ffe7a0', tower: '#dcd8f4' }[lot.kind]; box(lot.x, lot.z, HALF - .009, .011); c.fill();
    if (lot.kind === 'shop') { c.fillStyle = '#ffb21f'; for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { bolt(lot.x + dx * (HALF + .017), lot.z + dz * (HALF + .017), .026); c.fill(); } }
    if (lot.kind === 'tower') { c.strokeStyle = 'rgba(104,112,180,.28)'; c.lineWidth = m(.002); for (let line = -2; line <= 2; line++) { c.beginPath(); c.moveTo(px(lot.x + line * .02), pz(lot.z - HALF + .01)); c.lineTo(px(lot.x + line * .02), pz(lot.z + HALF - .01)); c.moveTo(px(lot.x - HALF + .01), pz(lot.z + line * .02)); c.lineTo(px(lot.x + HALF - .01), pz(lot.z + line * .02)); c.stroke(); } }
  }
  // The plaza: a target around the ray.
  for (const [radius, color] of [[.054, '#28c6e7'], [.046, CREAM], [.036, '#ffd24a'], [.029, CREAM]] as const) { c.fillStyle = color; c.beginPath(); c.arc(px(RAY.x), pz(RAY.z), m(radius), 0, TAU); c.fill(); }
  return canvas;
}

export function buildGround(scope: ResourceScope, parent: Object3D) {
  const texture = scope.own(new CanvasTexture(paint())); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  const ground = new Mesh(scope.own(new PlaneGeometry(W, D)), scope.own(new MeshLambertMaterial({ map: texture })));
  ground.rotation.x = -Math.PI / 2; ground.position.y = .0006; parent.add(ground);
  return ground;
}
/** Sun and sky light. Lights reach every layer. */
export function buildLights(parent: Object3D) {
  const sun = new DirectionalLight('#fff3d2', 1.9); sun.position.set(-.5, 1.2, .35);
  parent.add(new HemisphereLight('#ffffff', '#86a8ff', 2.1), sun, sun.target);
}
/**
 * A blue sky, a deck of cloud at `floorY` and clouds drifting round the island, all on the backdrop layer: see-through
 * glasses show the real room instead. Returns a per-frame update.
 */
export function buildSky(scope: ResourceScope, kit: Kit, parent: Object3D, floorY: number) {
  const group = new Group(), drift = new Group(), top = new Color(SKY.top), horizon = new Color(SKY.horizon), low = new Color(SKY.low), mixed = new Color();
  const shade = (geometry: SphereGeometry | CircleGeometry, pick: (x: number, y: number, z: number) => Color) => { const at = geometry.attributes.position, rgb = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) pick(at.getX(i), at.getY(i), at.getZ(i)).toArray(rgb, i * 3); geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3)); return geometry; };
  const dome = new Mesh(scope.own(shade(new SphereGeometry(40, 24, 14), (_x, y) => y >= 0 ? mixed.copy(horizon).lerp(top, Math.min(1, y / 26)) : mixed.copy(horizon).lerp(low, Math.min(1, -y / 12)))), scope.own(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false })));
  const deck = new Mesh(scope.own(shade(new CircleGeometry(9, 40), (x, y) => mixed.set('#ffffff').lerp(horizon, Math.min(1, Math.hypot(x, y) / 9)))), scope.own(new MeshBasicMaterial({ vertexColors: true, fog: false })));
  deck.rotation.x = -Math.PI / 2; deck.position.y = floorY - .01;
  const clouds = new Flock(scope, kit, 'cloud', 16, drift);
  for (let i = 0; i < 16; i++) { const angle = i * 2.4, reach = 1.5 + (i * 7 % 10) * .34, size = 1 + (i * 5 % 7) * .42; clouds.put(i, place(Math.sin(angle) * reach, floorY + .08 + (i * 11 % 9) * .2 * (i % 3 ? 1 : .3), Math.cos(angle) * reach, angle, size)); }
  clouds.show(16); group.add(dome, deck, drift); parent.add(group); showOnlyTo(group, 'backdrop');
  scope.defer(() => group.removeFromParent());
  return { group, update(seconds: number) { drift.rotation.y = seconds * .012; } };
}
