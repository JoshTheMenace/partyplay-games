/** Everything drawable that is not built per turn: the Blender kit (chef, wearer's head), the three kitchens, the things that fly, and the canvas textures. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, SRGBColorSpace, SphereGeometry, TorusGeometry, type Material, type Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { AMMO, RING, type Kind, type KitchenId } from '../model';

export const INK = '#05071a', NAVY = '#0b1030', CREAM = '#fff6e5', CORAL = '#ff5748', SUN = '#ffd24a', SKY = '#28c6e7', LIME = '#78d955', PINK = '#ff8ac0', GRAPE = '#b58aff', CRUST = '#e0a35c', DOUGH = '#f7deb6', STEEL = '#c9d3e6', GOLD = '#ffe27a';
/** What a splat of each kind looks like, on a visor, a face or the floor. */
export const SPLAT_TINT: Record<Kind, string> = {
  pie: CREAM, tomato: CORAL, pizza: '#ffb43c', baguette: CRUST, balloon: '#7fe3ff', bao: '#fff1d6', chili: '#ff3b2e', plate: '#ffd98a', leek: '#9fe07a', prawn: '#ff9a7a',
  scoop: '#ffc1dd', cherry: '#e8203f', waffle: '#f2b65a', sprinkles: GRAPE, jelly: LIME, can: CREAM, wok: STEEL, bell: SUN, cake: PINK,
};
/** The big one of each kitchen: what it bursts into. */
export const BIG_TINT: Record<KitchenId, [string, string]> = { bakery: [PINK, CREAM], noodle: ['#fff1d6', CRUST], parlour: ['#ffc1dd', '#a8ead8'] };
/** The room behind the picture while a kitchen loads, and behind the glasses in VR. */
export const KITCHEN_SKY: Record<KitchenId, string> = { bakery: '#0b1030', noodle: '#07091c', parlour: '#5fb7cf' };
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
/**
 * A kitchen hand, in two pieces a few hundred triangles together: the cloth (white, so each instance's colour dyes it) and
 * everything else. A crowd of them is two instanced draws. The same build as the kit's chef, facing +Z, feet on y = 0.
 */
function staff(scope: ResourceScope): [BufferGeometry, BufferGeometry] {
  return [
    merged(scope, [part(new CylinderGeometry(.17, .29, .8, 10), '#ffffff', 0, .44, 0), part(new CylinderGeometry(.175, .175, .1, 10), '#ffffff', 0, 1.24, 0), ...[-1, 1].map(side => part(new CylinderGeometry(.055, .06, .34, 6).rotateZ(side * .22), '#ffffff', side * .29, .6, .02))]),
    merged(scope, [part(new SphereGeometry(.2, 12, 8), DOUGH, 0, 1.05, 0, 1.07, .97, 1.02), part(new SphereGeometry(.2, 10, 6), CREAM, 0, 1.42, 0, 1.05, .75, 1.05), part(new SphereGeometry(.17, 8, 6), CREAM, 0, .36, .2, 1, 1.3, .5),
      ...[-1, 1].flatMap(side => [part(new SphereGeometry(.03, 6, 4), INK, side * .078, 1.085, .185), part(new SphereGeometry(.07, 6, 5), CREAM, side * .33, .42, .05), part(new BoxGeometry(.13, .07, .22), INK, side * .11, .035, .06)])]),
  ];
}

/**
 * The things that fly, each drawn the size and shape the rules judge it: a round thing is a ball, what must be ducked lies
 * flat, what must be leaned around stands up, and the ring of sprinkles faces the way it is going (+Z of its own).
 */
function ammo(scope: ResourceScope): Record<Exclude<Kind, 'cake'>, BufferGeometry> {
  const round = (n: number, r: number, y: number, make: (i: number, x: number, z: number) => BufferGeometry) => Array.from({ length: n }, (_, i) => make(i, Math.cos(i * 6.283 / n) * r, Math.sin(i * 6.283 / n) * r)), pellets = [CORAL, SUN, SKY, LIME, PINK, GRAPE, CREAM], hole = AMMO.sprinkles.rx - RING.pellet;
  return {
    pie: merged(scope, [
      // The counter sees the bottom of the tin. A rolled pastry edge and a bullseye keep it readable from both sides.
      part(new CylinderGeometry(.145, .106, .052, 16), '#64779e'),
      part(new CylinderGeometry(.094, .094, .006, 14), STEEL, 0, -.027, 0), part(new CylinderGeometry(.056, .056, .008, 12), CORAL, 0, -.03, 0),
      part(new CylinderGeometry(.026, .026, .01, 10), CREAM, 0, -.034, 0),
      part(new TorusGeometry(.134, .017, 5, 16).rotateX(Math.PI / 2), CRUST, 0, .025, 0),
      part(new SphereGeometry(.128, 12, 6), CREAM, 0, .03, 0, 1, .61, 1),
      ...round(8, .093, 0, (_, x, z) => part(new SphereGeometry(.036, 6, 4), '#ffffff', x, .065, z)),
      part(new SphereGeometry(.035, 8, 5), '#ed1936', 0, .122, 0),
    ]),
    tomato: merged(scope, [part(new SphereGeometry(.1, 14, 10), CORAL, 0, 0, 0, 1, .92, 1), part(new ConeGeometry(.055, .035, 5), LIME, 0, .095, 0), part(new SphereGeometry(.03, 6, 5), '#ff9d92', -.04, .035, .07)]),
    pizza: merged(scope, [part(new CylinderGeometry(.4, .4, .03, 28), '#ffc24a'), part(new TorusGeometry(.385, .028, 6, 28).rotateX(Math.PI / 2), CRUST, 0, .008, 0), ...round(6, .23, 0, (_, x, z) => part(new CylinderGeometry(.055, .055, .012, 8), '#d8402e', x, .024, z)), part(new CylinderGeometry(.055, .055, .012, 8), '#d8402e', 0, .024, 0), ...[0, 1, 2, 3].map(i => part(new BoxGeometry(.06, .012, .02), LIME, Math.cos(i * 1.7 + .6) * .14, .024, Math.sin(i * 1.7 + .6) * .14))]),
    baguette: merged(scope, [part(new SphereGeometry(.06, 10, 12), CRUST, 0, 0, 0, 1, 7, 1), ...[-2, -1, 0, 1, 2].map(i => part(new BoxGeometry(.075, .018, .03), '#f6d59a', 0, i * .14, .048))]),
    balloon: merged(scope, [part(new SphereGeometry(.13, 14, 10), SKY, 0, 0, 0, 1, 1.15, 1), part(new ConeGeometry(.03, .05, 6), SKY, 0, -.165, 0), part(new SphereGeometry(.035, 8, 6), '#c8f4ff', -.055, .065, .09, 1, 1.4, .5)]),
    bao: merged(scope, [part(new SphereGeometry(.13, 14, 10), '#fff6e5', 0, 0, 0, 1, .82, 1), ...round(7, .045, 0, (_, x, z) => part(new SphereGeometry(.03, 6, 5), '#f2e3c4', x, .095, z, 1, .7, 1)), part(new SphereGeometry(.022, 6, 5), '#e9d6b0', 0, .112, 0), part(new CylinderGeometry(.1, .1, .012, 12), CRUST, 0, -.105, 0)]),
    chili: merged(scope, [part(new SphereGeometry(.05, 10, 8), '#ff3b2e', 0, .02, 0, 1, 1.5, 1), part(new ConeGeometry(.046, .12, 10).rotateX(Math.PI), '#e8201a', .012, -.085, 0), part(new CylinderGeometry(.012, .016, .05, 6), LIME, -.01, .115, 0), part(new SphereGeometry(.014, 6, 5), '#ffd0c8', -.022, .05, .04)]),
    plate: merged(scope, [part(new CylinderGeometry(.38, .26, .035, 24), '#7fe3ff'), part(new CylinderGeometry(.33, .33, .012, 24), '#f4fbff', 0, .016, 0), ...round(8, .13, 0, (i, x, z) => part(new TorusGeometry(.09, .022, 5, 10).rotateX(Math.PI / 2 + (i % 2) * .5), '#ffd98a', x, .045 + (i % 3) * .012, z)), part(new SphereGeometry(.05, 8, 6), LIME, .06, .085, -.03, 1, .5, 1), part(new SphereGeometry(.045, 8, 6), CORAL, -.07, .08, .05, 1, .5, 1)]),
    leek: merged(scope, [part(new CylinderGeometry(.045, .05, .46, 10), '#f4fbe8', 0, -.19, 0), part(new SphereGeometry(.052, 8, 6), '#f4fbe8', 0, -.42 + .05, 0), ...[-1, 0, 1].map(i => part(new ConeGeometry(.05, .44, 6), i ? '#6fc14e' : '#9fe07a', i * .03, .22, i ? .012 : 0).rotateZ(-i * .12))]),
    prawn: merged(scope, [part(new TorusGeometry(.075, .04, 8, 12, 4.2).rotateZ(.5), '#ff9a7a'), ...[0, 1, 2, 3].map(i => part(new TorusGeometry(.04, .012, 4, 8).rotateY(Math.PI / 2).rotateZ(.9 + i * .95), '#ffd0b8', Math.cos(.9 + i * .95) * .075, Math.sin(.9 + i * .95) * .075, 0)), part(new ConeGeometry(.05, .07, 5).rotateZ(-2.2), '#ff6f4a', -.03, -.1, 0, 1, 1, .3), part(new SphereGeometry(.014, 6, 4), INK, .1, .045, .03)]),
    scoop: merged(scope, [part(new SphereGeometry(.13, 14, 10), '#ffc1dd'), part(new TorusGeometry(.115, .03, 6, 14).rotateX(Math.PI / 2), '#ffa8cf', 0, -.07, 0), part(new SphereGeometry(.03, 6, 5), '#ffffff', -.05, .08, .07), ...round(5, .07, 0, (i, x, z) => part(new BoxGeometry(.03, .01, .012), [SUN, SKY, LIME, CREAM, GRAPE][i], x, .105, z))]),
    cherry: merged(scope, [part(new SphereGeometry(.09, 14, 10), '#e8203f'), part(new CylinderGeometry(.008, .008, .11, 5).rotateZ(-.35), '#6fc14e', .02, .13, 0), part(new SphereGeometry(.026, 6, 5), '#ff9db0', -.035, .035, .065)]),
    waffle: merged(scope, [part(new CylinderGeometry(.38, .38, .035, 22), '#f2b65a'), ...[-2, -1, 0, 1, 2].flatMap(i => [part(new BoxGeometry(.66 - Math.abs(i) * .1, .016, .03), '#d99438', 0, .024, i * .13), part(new BoxGeometry(.03, .016, .66 - Math.abs(i) * .1), '#d99438', i * .13, .024, 0)]), part(new BoxGeometry(.1, .04, .1), '#fff3b0', .03, .05, -.02), part(new TorusGeometry(.36, .024, 5, 22).rotateX(Math.PI / 2), '#d99438')]),
    sprinkles: merged(scope, round(16, hole, 0, (i, x, y) => part(new SphereGeometry(RING.pellet * .9, 6, 5), pellets[i % pellets.length], x, y, 0, 1.5, .8, .8))),
    jelly: merged(scope, [part(new SphereGeometry(.19, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), LIME, 0, -.08, 0, 1, 1.15, 1), part(new CylinderGeometry(.19, .21, .05, 16), '#5fc13e', 0, -.1, 0), part(new CylinderGeometry(.24, .24, .014, 16), '#f4fbff', 0, -.132, 0), part(new SphereGeometry(.04, 8, 6), '#c8f7b0', -.07, .06, .1, 1, 1.3, .5), part(new SphereGeometry(.035, 8, 6), CORAL, 0, .15, 0)]),
    can: merged(scope, [part(new CylinderGeometry(.06, .06, .2, 14), SUN), part(new CylinderGeometry(.062, .062, .05, 14), CORAL, 0, -.04, 0), part(new CylinderGeometry(.035, .05, .04, 12), CREAM, 0, .12, 0), part(new CylinderGeometry(.018, .018, .035, 8), CORAL, 0, .155, 0), part(new BoxGeometry(.03, .014, .03), CORAL, 0, .165, .02)]),
    // The lid's dome looks along +Y, like the can: held, it faces where the hand points.
    wok: merged(scope, [part(new SphereGeometry(.3, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), STEEL, 0, -.08, 0, 1, .42, 1), part(new TorusGeometry(.275, .02, 5, 20).rotateX(Math.PI / 2), '#8f9bb8', 0, -.05, 0), part(new CylinderGeometry(.03, .04, .05, 8), INK, 0, .05, 0), part(new SphereGeometry(.04, 8, 6), CORAL, 0, .09, 0)]),
    bell: merged(scope, [part(new CylinderGeometry(.11, .12, .03, 16), INK, 0, -.05, 0), part(new SphereGeometry(.095, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), SUN, 0, -.035, 0), part(new CylinderGeometry(.014, .014, .04, 6), STEEL, 0, .07, 0), part(new SphereGeometry(.024, 8, 6), CORAL, 0, .1, 0), part(new SphereGeometry(.022, 6, 5), '#fff6c8', -.035, .03, .05)]),
  };
}
/** The big one, a tier at a time, each standing on y = 0 of its own: the game stacks as many as the room charged. Tier 0 has the face. */
function tiers(scope: ResourceScope, kitchen: KitchenId): BufferGeometry[] {
  // Eyes and a frown on the bottom tier, facing +Z: it is coming for you.
  const face = (r: number) => [
    ...[-1, 1].flatMap(s => [
      part(new SphereGeometry(.078, 10, 7), '#ffffff', s * .16, .166, r - .01),
      part(new SphereGeometry(.041, 8, 5), INK, s * .141, .159, r + .042),
      part(new SphereGeometry(.014, 5, 4), '#ffffff', s * .141 - .009, .177, r + .075),
      part(new BoxGeometry(.153, .031, .03).rotateZ(s * .32), INK, s * .155, .242, r + .034),
    ]),
    part(new TorusGeometry(.081, .016, 5, 8, Math.PI).scale(1, .71, 1), INK, 0, .041, r + .033),
  ];
  return [0, 1, 2, 3].map(i => {
    const r = .56 - i * .12, h = .3, drips = (color: string, n = 10) => Array.from({ length: n }, (_, k) => part(new SphereGeometry(.05, 7, 4), color, Math.cos(k * 6.283 / n) * (r + .01), h - .04 - (k % 2) * .05, Math.sin(k * 6.283 / n) * (r + .01), 1, 1.3 + (k % 3) * .4, 1));
    if (kitchen === 'noodle') return merged(scope, [
      // A stack of bamboo steamers: bands top and bottom, a lid and a puff of steam on the last.
      part(new CylinderGeometry(r, r, h, 24), '#e9c98a', 0, h / 2, 0), part(new CylinderGeometry(r + .025, r + .025, .06, 24), '#b9722f', 0, .04, 0), part(new CylinderGeometry(r + .025, r + .025, .06, 24), '#b9722f', 0, h - .04, 0),
      ...Array.from({ length: 12 }, (_, k) => part(new BoxGeometry(.02, h - .12, .02), '#d9b56a', Math.cos(k * .5236) * (r + .005), h / 2, Math.sin(k * .5236) * (r + .005))),
      ...(i === 3 ? [part(new SphereGeometry(r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d9b56a', 0, h, 0, 1, .4, 1), part(new SphereGeometry(.05, 8, 6), '#b9722f', 0, h + r * .4 + .02, 0), ...[0, 1, 2].map(k => part(new SphereGeometry(.07 + k * .02, 8, 6), '#ffffff', (k - 1) * .09, h + r * .4 + .14 + k * .08, 0))] : []),
      ...(i === 0 ? face(r) : []),
    ]);
    if (kitchen === 'parlour') return merged(scope, [
      // A sundae: a glass dish, then scoop on scoop, sauce and a cherry.
      ...(i === 0 ? [part(new CylinderGeometry(r + .04, r - .16, h, 24), '#c8f4ff', 0, h / 2, 0), part(new TorusGeometry(r + .04, .03, 6, 24).rotateX(Math.PI / 2), '#f4fbff', 0, h, 0), ...face(r - .05)]
        : [part(new SphereGeometry(r, 18, 10), ['', '#ffc1dd', '#a8ead8', '#fff6e5'][i], 0, h / 2 + .02, 0, 1, .62, 1), ...drips(['', '#ff8ac0', '#7fd9bf', '#8a5a3c'][i], 8)]),
      ...(i === 3 ? [part(new SphereGeometry(.09, 10, 8), '#e8203f', 0, h + .14, 0), part(new CylinderGeometry(.01, .01, .14, 5).rotateZ(-.4), LIME, .03, h + .26, 0), part(new CylinderGeometry(.05, .05, .5, 8).rotateZ(.5), CRUST, -.2, h + .12, -.05)] : []),
    ]);
    // Each layer has a sugar rim, a stripe of filling and a different pattern of fizzy sprinkles.
    const jam = ['#d5457d', '#a8603b', '#644ca9', '#ec7530'][i], count = 18 - i * 3;
    return merged(scope, [
      part(new CylinderGeometry(r, r, h, 24), [PINK, '#ffd79c', GRAPE, SUN][i], 0, h / 2, 0),
      part(new CylinderGeometry(r + .005, r + .005, .029, 24), jam, 0, .075, 0),
      part(new CylinderGeometry(r + .02, r + .02, .04, 24), CREAM, 0, h, 0),
      part(new TorusGeometry(r, .037, 5, 24).rotateX(Math.PI / 2), CREAM, 0, h, 0), ...drips(CREAM),
      ...Array.from({ length: count }, (_, n) => {
        const a = (n + i * .7) * Math.PI * 2 / count;
        return part(new BoxGeometry(.057, .018, .022).rotateZ(n % 2 ? .6 : -.42).rotateY(a), [CORAL, SKY, LIME, SUN][n % 4],
          Math.sin(a) * (r + .012), .13 + .033 * (n % 3), Math.cos(a) * (r + .012));
      }),
      ...(i === 3 ? [part(new SphereGeometry(.09, 10, 8), CORAL, 0, h + .1, 0), part(new CylinderGeometry(.012, .012, .12, 5).rotateZ(.47), LIME, -.028, h + .22, 0)] : []),
      ...(i === 0 ? face(r) : []),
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
  // A name too long for the plate at its smallest is cut short rather than squeezed off the ends.
  let text = name; while (text.length > 4 && c.measureText(text).width > 340) text = `${text.slice(0, -2).trimEnd()}…`;
  c.fillText(text, 192, 52);
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; return texture;
}

export type Kit = {
  /** A thrower and their throwing arm (hung from the shoulder, pointing up), facing +Z, cloth undyed. */
  chefs: BufferGeometry[]; arm: BufferGeometry;
  /** A kitchen hand in two: cloth and the rest. The kitchen's crowd is these, instanced. */
  staff: [BufferGeometry, BufferGeometry];
  /** The wearer's head, facing −Z, headband undyed. */
  head: BufferGeometry;
  ammo: Record<Exclude<Kind, 'cake'>, BufferGeometry>; tiers: Record<KitchenId, BufferGeometry[]>;
  splat: CanvasTexture; dot: CanvasTexture; triangle: BufferGeometry;
  /** A kitchen, lit in its vertex colours (draw it unlit): null while it loads. */
  arena(kitchen: KitchenId): BufferGeometry | null;
};
/** Fetch the kit and build the rest. Rejects if the models cannot be had: there is no game to draw without them. */
export async function loadKit(scope: ResourceScope, first: KitchenId = 'bakery', base = '/games/duck-duck-splat/'): Promise<Kit> {
  const load = async (name: string) => {
    const response = await fetch(`${base}models/${name}.glb`, { signal: scope.signal });
    if (!response.ok) throw new Error(`Duck Duck Splat could not load its models (${response.status}).`);
    const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), ''), found = new Map<string, BufferGeometry>();
    gltf.scene.traverse(node => { const mesh = node as Mesh; if (!mesh.isMesh) return; found.set(mesh.name, scope.own(mesh.geometry)); (mesh.material as Material).dispose(); });
    return (part: string) => { const geometry = found.get(part); if (!geometry) throw new Error(`Duck Duck Splat's models are missing "${part}".`); return geometry; };
  };
  const arenas = new Map<KitchenId, BufferGeometry | Promise<void>>();
  const fetchArena = (kitchen: KitchenId) => { const loading = load(kitchen).then(model => { arenas.set(kitchen, dyed(scope, model(kitchen), '#ffffff')); }); arenas.set(kitchen, loading); return loading; };
  const [model] = await Promise.all([load('kit'), fetchArena(first)]);
  return {
    chefs: ['chef', 'sugar', 'ginger'].map(model), arm: model('arm'), staff: staff(scope), head: model('head'), ammo: ammo(scope), tiers: { bakery: tiers(scope, 'bakery'), noodle: tiers(scope, 'noodle'), parlour: tiers(scope, 'parlour') }, splat: splatTexture(scope), dot: dotTexture(scope), triangle: scope.own(new CircleGeometry(1, 3)),
    arena(kitchen) {
      const have = arenas.get(kitchen); if (have instanceof BufferGeometry) return have;
      // A kitchen that cannot be had is not the end of the game: the chefs throw in the dark.
      if (!have) void fetchArena(kitchen).catch(() => {}); return null;
    },
  };
}
