/** Everything drawable that is not built per turn: the Blender kit (arena, chef, wearer's head), the things that fly, and the canvas textures. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, SRGBColorSpace, SphereGeometry, TorusGeometry, type Material, type Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import type { Kind } from '../model';

export const INK = '#05071a', NAVY = '#0b1030', CREAM = '#fff6e5', CORAL = '#ff5748', SUN = '#ffd24a', SKY = '#28c6e7', LIME = '#78d955', PINK = '#ff8ac0', CRUST = '#e0a35c', DOUGH = '#f7deb6';
/** What a splat of each kind looks like, on a visor, a face or the floor. */
export const SPLAT_TINT: Record<Kind, string> = { pie: CREAM, tomato: CORAL, pizza: '#ffb43c', baguette: CRUST, balloon: '#7fe3ff', can: CREAM, cake: PINK };
const tint = new Color();

/** One coloured piece of a merged model. */
export function part(geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const piece = geometry.index ? geometry.toNonIndexed() : geometry; if (piece !== geometry) geometry.dispose();
  piece.scale(sx, sy, sz); piece.translate(x, y, z); piece.deleteAttribute('uv'); tint.set(color);
  const count = piece.attributes.position.count, colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { colors[i * 3] = tint.r; colors[i * 3 + 1] = tint.g; colors[i * 3 + 2] = tint.b; }
  piece.setAttribute('color', new BufferAttribute(colors, 3)); return piece;
}
export function merged(scope: ResourceScope, parts: BufferGeometry[]) { const geometry = mergeGeometries(parts)!; for (const piece of parts) piece.dispose(); return scope.own(geometry); }
/** A copy of a kit model with its cloth (vertices the kit marked with alpha 0) dyed `color`. */
export function dyed(scope: ResourceScope, source: BufferGeometry, color: string) {
  const geometry = source.clone(), from = source.attributes.color, colors = new Float32Array(from.count * 3); tint.set(color);
  for (let i = 0; i < from.count; i++) { const cloth = from.itemSize === 4 && from.getW(i) < .5; colors[i * 3] = from.getX(i) * (cloth ? tint.r : 1); colors[i * 3 + 1] = from.getY(i) * (cloth ? tint.g : 1); colors[i * 3 + 2] = from.getZ(i) * (cloth ? tint.b : 1); }
  geometry.setAttribute('color', new BufferAttribute(colors, 3)); return scope.own(geometry);
}

/** The things that fly. A pie leads with its cream (+Y along its flight); a pizza lies flat and a baguette stands up, as the rules judge them. */
function ammo(scope: ResourceScope): Record<Exclude<Kind, 'cake'>, BufferGeometry> {
  const pepperoni = [0, 1, 2, 3, 4, 5, 6].map(i => part(new CylinderGeometry(.055, .055, .012, 8), '#d8402e', i ? Math.cos(i * 1.05) * .23 : 0, .024, i ? Math.sin(i * 1.05) * .23 : 0));
  return {
    pie: merged(scope, [part(new CylinderGeometry(.15, .11, .05, 16), '#c9d3e6'), part(new SphereGeometry(.135, 14, 8), CREAM, 0, .03, 0, 1, .6, 1), part(new SphereGeometry(.07, 10, 6), '#ffffff', 0, .09, 0, 1, .6, 1), part(new SphereGeometry(.034, 8, 6), CORAL, 0, .135, 0)]),
    tomato: merged(scope, [part(new SphereGeometry(.085, 14, 10), CORAL, 0, 0, 0, 1, .92, 1), part(new ConeGeometry(.05, .03, 5), LIME, 0, .08, 0), part(new SphereGeometry(.025, 6, 5), '#ff9d92', -.035, .03, .06)]),
    pizza: merged(scope, [part(new CylinderGeometry(.4, .4, .03, 28), '#ffc24a'), part(new TorusGeometry(.385, .028, 6, 28).rotateX(Math.PI / 2), CRUST, 0, .008, 0), ...pepperoni, ...[0, 1, 2, 3].map(i => part(new BoxGeometry(.06, .012, .02), LIME, Math.cos(i * 1.7 + .6) * .14, .024, Math.sin(i * 1.7 + .6) * .14))]),
    baguette: merged(scope, [part(new SphereGeometry(.06, 10, 12), CRUST, 0, 0, 0, 1, 7, 1), ...[-2, -1, 0, 1, 2].map(i => part(new BoxGeometry(.075, .018, .03), '#f6d59a', 0, i * .14, .048))]),
    balloon: merged(scope, [part(new SphereGeometry(.13, 14, 10), SKY, 0, 0, 0, 1, 1.15, 1), part(new ConeGeometry(.03, .05, 6), SKY, 0, -.165, 0), part(new SphereGeometry(.035, 8, 6), '#c8f4ff', -.055, .065, .09, 1, 1.4, .5)]),
    can: merged(scope, [part(new CylinderGeometry(.06, .06, .2, 14), SUN), part(new CylinderGeometry(.062, .062, .05, 14), CORAL, 0, -.04, 0), part(new CylinderGeometry(.035, .05, .04, 12), CREAM, 0, .12, 0), part(new CylinderGeometry(.018, .018, .035, 8), CORAL, 0, .155, 0), part(new BoxGeometry(.03, .014, .03), CORAL, 0, .165, .02)]),
  };
}
/** The big cake, a tier at a time, each standing on y = 0 of its own: the game stacks as many as the room charged. Tier 0 has the face. */
function tiers(scope: ResourceScope): BufferGeometry[] {
  return [0, 1, 2, 3].map(i => {
    const r = .56 - i * .12, h = .3, sponge = ['#ff8ac0', '#fff6e5', '#b58aff', '#ffd24a'][i];
    return merged(scope, [
      part(new CylinderGeometry(r, r, h, 24), sponge, 0, h / 2, 0), part(new CylinderGeometry(r + .02, r + .02, .05, 24), CREAM, 0, h, 0),
      ...Array.from({ length: 10 }, (_, k) => part(new SphereGeometry(.05, 8, 6), CREAM, Math.cos(k * .628) * (r + .01), h - .04 - (k % 2) * .05, Math.sin(k * .628) * (r + .01), 1, 1.3 + (k % 3) * .4, 1)),
      ...(i === 3 ? [part(new SphereGeometry(.09, 10, 8), CORAL, 0, h + .1, 0)] : []),
      // Eyes and a frown on the bottom tier, facing +Z: it is coming for you.
      ...(i === 0 ? [part(new SphereGeometry(.07, 10, 8), '#ffffff', -.17, .19, r - .02), part(new SphereGeometry(.07, 10, 8), '#ffffff', .17, .19, r - .02), part(new SphereGeometry(.036, 8, 6), INK, -.17, .185, r + .035), part(new SphereGeometry(.036, 8, 6), INK, .17, .185, r + .035),
        part(new BoxGeometry(.13, .03, .03), INK, -.17, .275, r + .02), part(new BoxGeometry(.13, .03, .03), INK, .17, .275, r + .02), part(new BoxGeometry(.2, .035, .03), INK, 0, .07, r + .01)] : []),
    ]);
  });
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
  // A shadowed lower edge gives the flat blob some body.
  c.globalCompositeOperation = 'source-atop'; const shade = c.createLinearGradient(0, 40, 0, 250); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(60,40,90,.28)'); c.fillStyle = shade; c.fillRect(0, 0, 256, 256);
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}
function dotTexture(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32; const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(16, 16, 14, 0, Math.PI * 2); c.fill();
  return scope.own(new CanvasTexture(canvas));
}
/** A thrower's name on a rounded plate in their colour. */
export function nameTag(scope: ResourceScope, name: string, color: string) {
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 96; const c = canvas.getContext('2d')!;
  c.fillStyle = color; c.beginPath(); c.roundRect(3, 3, 378, 90, 30); c.fill(); c.lineWidth = 6; c.strokeStyle = INK; c.stroke();
  c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let size = 60; size > 20; size -= 4) { c.font = `${size}px "Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif`; if (c.measureText(name).width < 340) break; }
  c.fillText(name, 192, 52);
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}

export type Kit = {
  /** The bakery, lit in its vertex colours: draw it unlit. */
  arena: BufferGeometry;
  /** A thrower and their throwing arm (hung from the shoulder, pointing up), facing +Z, cloth undyed. */
  chef: BufferGeometry; arm: BufferGeometry;
  /** The wearer's head, facing −Z, hair undyed. */
  head: BufferGeometry;
  ammo: Record<Exclude<Kind, 'cake'>, BufferGeometry>; tiers: BufferGeometry[];
  splat: CanvasTexture; dot: CanvasTexture; triangle: BufferGeometry;
};
/** Fetch the kit and build the rest. Rejects if the models cannot be had: there is no game to draw without them. */
export async function loadKit(scope: ResourceScope, base = '/games/duck-duck-splat/'): Promise<Kit> {
  const response = await fetch(`${base}models/kit.glb`, { signal: scope.signal });
  if (!response.ok) throw new Error(`Duck Duck Splat could not load its models (${response.status}).`);
  const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), ''), found = new Map<string, BufferGeometry>();
  gltf.scene.traverse(node => { const mesh = node as Mesh; if (!mesh.isMesh) return; found.set(mesh.name, scope.own(mesh.geometry)); (mesh.material as Material).dispose(); });
  const model = (name: string) => { const geometry = found.get(name); if (!geometry) throw new Error(`Duck Duck Splat's models are missing "${name}".`); return geometry; };
  return { arena: dyed(scope, model('arena'), '#ffffff'), chef: model('chef'), arm: model('arm'), head: model('head'), ammo: ammo(scope), tiers: tiers(scope), splat: splatTexture(scope), dot: dotTexture(scope), triangle: scope.own(new CircleGeometry(1, 3)) };
}
