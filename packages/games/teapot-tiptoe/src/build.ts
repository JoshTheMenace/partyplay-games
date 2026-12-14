/**
 * The houses' looks, built in code: walls, furniture, gadgets, floors, the twenty props and the mouse, as coloured boxes,
 * cylinders and spheres to be merged into a few meshes (house.ts draws them). No files. Collision and sight use the plain
 * boxes in houses.ts; nothing here changes the rules. Bright, saturated colours only: dark ones vanish on see-through glasses.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import { roomAt, type House } from './houses';
import { CRUMB, DOOR, HX, HZ, THICK, WALL } from './model';

export const CREAM = '#fff6e5', CORAL = '#ff5748', LIME = '#78d955', SKY = '#28c6e7', SUN = '#ffd24a', GRAPE = '#b58aff', INK = '#0b1030', STEEL = '#c9d6e8', STONE = '#efe6d2', GLASS = '#7fdcf5', WOOD = '#ffa24a', LEAF = '#3fbf5a';
const BRIGHT = [CORAL, SUN, LIME, SKY, GRAPE, CREAM], PX = 360;
export const paint = (geometry: BufferGeometry, color: string) => { const c = new Color(color), data = new Float32Array(geometry.attributes.position.count * 3); for (let i = 0; i < data.length; i += 3) data.set([c.r, c.g, c.b], i); return geometry.setAttribute('color', new BufferAttribute(data, 3)); };
export function slab(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: string) {
  const shape = paint(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color);
  // Soft occlusion along the foot of the furniture, in vertex colours so it costs no extra pass.
  const p = shape.attributes.position, c = shape.attributes.color;
  const shade = Math.min(.38, (y1 - y0) * 2.8);
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) c.setXYZ(i, c.getX(i) * (1 - shade), c.getY(i) * (1 - shade), c.getZ(i) * (1 - shade * .56));
  return shape.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
const ball = (radius: number, x: number, y: number, z: number, color: string, sx = 1, sy = 1, sz = 1) => paint(new SphereGeometry(radius, radius <= .01 ? 6 : radius <= .021 ? 8 : 10, radius <= .01 ? 4 : radius <= .021 ? 5 : 8).scale(sx, sy, sz).translate(x, y, z), color);
const post = (top: number, bottom: number, height: number, x: number, y: number, z: number, color: string, sides = 12) => paint(new CylinderGeometry(top, bottom, height, sides).translate(x, y + height / 2, z), color);
/** A wheel or a dial: a disc standing on edge, facing along z. */
const disc = (radius: number, thick: number, x: number, y: number, z: number, color: string, sides = 14) => paint(new CylinderGeometry(radius, radius, thick, sides).rotateX(Math.PI / 2).translate(x, y, z), color);
const cone = (radius: number, height: number, x: number, y: number, z: number, color: string, sides = 8) => paint(new ConeGeometry(radius, height, sides).translate(x, y + height / 2, z), color);
export function merge(scope: ResourceScope, parts: BufferGeometry[]) { const merged = scope.own(mergeGeometries(parts)); for (const part of parts) part.dispose(); return merged; }
export const lighter = (color: string, by = .35) => `#${new Color(color).lerp(new Color('#ffffff'), by).getHexString()}`;

/** Every piece of furniture, and the gadgets that are not furniture themselves, in one geometry. */
export function furniture(h: House): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const b of h.furniture) {
    const tone = b.tone, pale = lighter(tone), w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, long = w >= d;
    const box = (y0 = 0, y1 = b.y1, color = tone, inset = 0) => slab(b.x0 + inset, b.z0 + inset, b.x1 - inset, b.z1 - inset, y0, y1, color);
    // Legs up to mouse height: mice fit under, and the seeker has to get low (or rattle it) to find them.
    const legs = (color = pale) => { for (const x of [b.x0 + .012, b.x1 - .024]) for (const z of [b.z0 + .012, b.z1 - .024]) parts.push(slab(x, z, x + .012, z + .012, 0, b.y0, color)); };
    /** A point `along` the long side (0 to 1) and `across` the short one (−1 to 1). */
    const on = (along: number, across = 0): [number, number] => long ? [b.x0 + w * along, cz + d / 2 * across] : [cx + w / 2 * across, b.z0 + d * along];
    switch (b.kind) {
      case 'desk': {
        parts.push(box(0, .023, SUN), box(.023, b.y1 - .022, tone, .006), box(b.y1 - .022, b.y1 - .013, SUN), box(b.y1 - .013, b.y1, CREAM));
        const n = Math.round(Math.max(w, d) * 21);
        for (let i = 1; i < n; i++) for (const edge of [-1, 1]) {
          const [x, z] = on(i / n, edge);
          parts.push(post(.005, .005, b.y1 - .045, x, .023, z, pale, 5));
        }
        break;
      }
      case 'luggage': {
        // A rolling brass luggage trolley with a domed handle and two strapped suitcases.
        parts.push(box(.029, .046, '#773047'));
        for (const sign of [-1, 1]) {
          const x = cx + sign * .085;
          for (const z of [cz - .08, cz + .08]) parts.push(disc(.016, .014, x, .016, z, INK, 8));
          parts.push(post(.007, .007, .148, x, .046, cz + .08, SUN, 6));
        }
        parts.push(paint(new TorusGeometry(.085, .007, 6, 12, Math.PI).translate(cx, .194, cz + .08), SUN));
        for (const k of [0, 1]) {
          const y = .046 + k * .068, r = .083 - k * .018;
          parts.push(slab(cx - r, cz - .07, cx + r, cz + .058, y, y + .068, k ? '#ac4758' : tone));
          for (const x of [cx - r * .64, cx + r * .64]) parts.push(slab(x - .006, cz - .072, x + .006, cz + .06, y, y + .07, SUN));
          parts.push(slab(cx - .018, cz - .075, cx + .018, cz - .068, y + .027, y + .04, CREAM));
        }
        break;
      }
      case 'table': case 'bench': legs(); parts.push(box(b.y1 - .014, b.y1, pale), box(b.y0, b.y1 - .014, tone, .008)); break;
      case 'bed': legs(); parts.push(box(b.y0, b.y1 - .03, CREAM), box(b.y1 - .03, b.y1, tone, .004), slab(b.x1 - .03, b.z0, b.x1, b.z1, b.y0, b.y1 + .09, pale), slab(b.x1 - .2, b.z0 + .06, b.x1 - .05, b.z1 - .06, b.y1, b.y1 + .022, CREAM)); break;
      case 'cot': legs(tone); parts.push(box(b.y0, b.y0 + .03, CREAM), box(b.y0 + .03, b.y0 + .045, SKY, .02)); for (const [x0, z0, x1, z1] of [[b.x0, b.z0, b.x1, b.z0 + .012], [b.x0, b.z1 - .012, b.x1, b.z1], [b.x0, b.z0, b.x0 + .012, b.z1], [b.x1 - .012, b.z0, b.x1, b.z1]]) parts.push(slab(x0, z0, x1, z1, b.y0, b.y1, tone)); break;
      case 'tent': legs(CREAM); parts.push(paint(new ConeGeometry(Math.hypot(w, d) / 2, b.y1 - b.y0, 4, 1, true).rotateY(Math.PI / 4).translate(cx, (b.y0 + b.y1) / 2, cz), tone), ball(.02, cx, b.y1 + .01, cz, SUN)); break;
      case 'trunk': parts.push(post(.04, .055, b.y1, cx, 0, cz, tone, 8)); break;
      case 'leaves': parts.push(ball(.2, cx, .34, cz, tone, 1.25, .5, 1.1), ball(.14, cx - .1, .4, cz + .05, lighter(tone, .2), 1, .7, 1), ball(.13, cx + .12, .385, cz - .06, '#63d67a', 1, .7, 1), ball(.018, cx + .1, .31, cz + .12, CORAL), ball(.018, cx - .16, .33, cz - .05, CORAL)); break;
      case 'sofa':
        parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, .075, tone), slab(b.x0, b.z0, b.x1, b.z0 + .05, .075, b.y1, tone), slab(b.x0, b.z0, b.x0 + .04, b.z1, .075, .12, tone), slab(b.x1 - .04, b.z0, b.x1, b.z1, .075, .12, tone));
        for (const side of [0, 1]) parts.push(slab(b.x0 + .05 + side * (w - .1) / 2, b.z0 + .055, b.x0 + .05 + (side + 1) * (w - .1) / 2 - .008, b.z1 - .008, .075, .095, pale)); break;
      case 'armchair': parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, .07, tone), slab(b.x1 - .05, b.z0, b.x1, b.z1, .07, b.y1, tone), slab(b.x0, b.z0, b.x1, b.z0 + .035, .07, .11, tone), slab(b.x0, b.z1 - .035, b.x1, b.z1, .07, .11, tone), slab(b.x0 + .01, b.z0 + .04, b.x1 - .055, b.z1 - .04, .07, .088, pale)); break;
      case 'bookcase': parts.push(box());
        // Shelves of bright spines on the face that looks into the room.
        for (let shelf = 0; shelf < 3; shelf++) for (let book = 0; book < 9; book++) { const z = b.z0 + .02 + book * (d - .04) / 9, tall = .055 + (book * 7 + shelf * 3) % 4 * .006, face = cx > 0 ? b.x0 - .006 : b.x1 - .004; parts.push(slab(face, z, face + .01, z + (d - .04) / 9 - .006, .03 + shelf * .09, .03 + shelf * .09 + tall, [CORAL, SUN, LIME, SKY, CREAM][(book + shelf * 2) % 5])); } break;
      case 'piano':
        parts.push(slab(b.x0, b.z0 + .07, b.x1, b.z1, 0, b.y1, tone), slab(b.x0, b.z0, b.x1, b.z0 + .07, .085, .105, tone), slab(b.x0 + .01, b.z0 + .004, b.x1 - .01, b.z0 + .05, .105, .112, CREAM));
        for (let key = 0; key < 9; key++) parts.push(slab(b.x0 + .028 + key * .034, b.z0 + .02, b.x0 + .04 + key * .034, b.z0 + .05, .112, .117, INK)); break;
      case 'counter': parts.push(box(0, b.y1 - .012), box(b.y1 - .012, b.y1, CREAM), post(.032, .032, .004, b.x0 + .09, b.y1, cz, INK), post(.032, .032, .004, b.x0 + .19, b.y1, cz, INK), slab(b.x0 + .3, b.z0 + .03, b.x0 + .46, b.z1 - .03, b.y1, b.y1 + .003, '#bfeef6')); break;
      case 'fridge': parts.push(box(), slab(b.x1, b.z0 + .01, b.x1 + .004, b.z1 - .01, .135, .142, SKY), slab(b.x1, b.z1 - .04, b.x1 + .012, b.z1 - .03, .16, .28, SKY), slab(b.x1, b.z1 - .04, b.x1 + .012, b.z1 - .03, .04, .12, SKY)); break;
      case 'chair': parts.push(box(0, .06), slab(b.x0, b.z0, b.x0 + .02, b.z1, .06, b.y1, tone), box(.06, .068, pale, .008)); break;
      case 'side': case 'sink': case 'chest': case 'crate': parts.push(box(0, b.y1 - .016), slab(b.x0 - .004, b.z0 - .004, b.x1 + .004, b.z1 + .004, b.y1 - .016, b.y1, pale)); if (b.kind === 'sink') parts.push(box(b.y1, b.y1 + .003, '#bfeef6', .03)); if (b.kind === 'chest') parts.push(slab(cx - .015, b.z0 - .006, cx + .015, b.z0, b.y1 - .05, b.y1 - .02, SUN)); break;
      case 'wardrobe': parts.push(box(), slab(b.x1, cz - .003, b.x1 + .003, cz + .003, .02, b.y1 - .02, pale), ball(.009, b.x1 + .006, .17, cz - .02, CREAM), ball(.009, b.x1 + .006, .17, cz + .02, CREAM)); break;
      case 'dresser': parts.push(box()); for (const row of [0, 1]) parts.push(slab(b.x0 + .02, b.z0 - .004, b.x1 - .02, b.z0, .025 + row * .055, .065 + row * .055, pale)); break;
      case 'basket': parts.push(post(w / 2 - .004, w / 2 - .02, b.y1, cx, 0, cz, tone, 12), post(w / 2, w / 2, .012, cx, b.y1 - .012, cz, pale, 12)); break;
      case 'clock': parts.push(box(), disc(.04, .006, cx, b.y1 - .07, b.z1 + .003, CREAM, 16), slab(cx - .004, b.z1 + .006, cx + .004, b.z1 + .008, b.y1 - .07, b.y1 - .04, INK), paint(new ConeGeometry(.095, .06, 4).rotateY(Math.PI / 4).translate(cx, b.y1 + .03, cz), CORAL)); break;
      case 'planter': parts.push(box(0, b.y1), ball(.07, cx, b.y1 + .04, cz, LEAF, 1, .9, 1), ball(.026, cx + .03, b.y1 + .1, cz + .01, CORAL), ball(.022, cx - .035, b.y1 + .085, cz - .02, SUN)); break;
      case 'stand': parts.push(post(.04, .046, .012, cx, 0, cz, tone), post(.008, .008, b.y1 + .17, cx, 0, cz, tone, 6), ball(.034, cx + .03, b.y1 + .12, cz, CORAL, 1, .7, 1), ball(.028, cx - .03, b.y1 + .07, cz, SUN, 1, .7, 1)); break;
      case 'bath': parts.push(box(), slab(b.x0 + .03, b.z0 + .03, b.x1 - .03, b.z1 - .03, b.y1 - .02, b.y1 + .002, GLASS), post(.008, .008, .05, b.x0 + .05, b.y1, cz, STEEL, 6)); break;
      case 'toilet': parts.push(slab(b.x0, b.z0 + .02, b.x0 + .06, b.z1 - .02, 0, b.y1 + .06, tone), post(.065, .05, b.y1 - .02, cx + .025, 0, cz, tone, 12), post(.07, .07, .012, cx + .025, b.y1 - .02, cz, SKY, 12)); break;
      case 'shelf': parts.push(box()); for (const [i, color] of [CORAL, SUN, SKY].entries()) parts.push(slab(b.x0 + .02, b.z0 + .05 + i * .1, b.x1 - .02, b.z0 + .11 + i * .1, b.y1, b.y1 + .05, color)); break;
      case 'jack': parts.push(box(), post(.008, .008, .05, cx, b.y1, cz, CREAM, 6), ball(.032, cx, b.y1 + .075, cz, SUN), cone(.024, .05, cx, b.y1 + .1, cz, CORAL)); break;
      case 'hedge': parts.push(box(0, b.y1 - .04, tone, .01)); for (let i = 0; i < 4; i++) parts.push(ball(.085, cx, b.y1 - .05, b.z0 + .08 + i * (d - .16) / 3, i % 2 ? '#63d67a' : tone, .85, .75, 1)); break;
      case 'birdbath': parts.push(post(.03, .045, b.y1 - .02, cx, 0, cz, tone, 10), post(.07, .04, .02, cx, b.y1 - .02, cz, tone, 14), post(.058, .058, .003, cx, b.y1, cz, GLASS, 14)); break;
      // The castle.
      case 'hearth': parts.push(box(0, b.y1 - .02, STONE), box(b.y1 - .02, b.y1, tone, -.006), slab(cx - .13, b.z1 - .004, cx + .13, b.z1 + .006, 0, .1, SUN), slab(b.x0, b.z0, b.x0 + .09, b.z0 + .1, b.y1, WALL + .06, STONE)); for (const [i, x] of [-.08, 0, .08].entries()) parts.push(ball(.03, cx + x, .05 + i % 2 * .02, b.z1 + .012, i % 2 ? SUN : CORAL, .8, 1.6, .4)); break;
      case 'barrel': parts.push(post(w / 2 - .012, w / 2 - .018, b.y1, cx, 0, cz, tone, 12), post(w / 2 - .006, w / 2 - .006, b.y1 * .5, cx, b.y1 * .25, cz, tone, 12), post(w / 2 - .003, w / 2 - .003, .012, cx, b.y1 * .28, cz, STEEL, 12), post(w / 2 - .003, w / 2 - .003, .012, cx, b.y1 * .66, cz, STEEL, 12), post(w / 2 - .02, w / 2 - .02, .004, cx, b.y1, cz, pale, 12)); break;
      case 'throne': parts.push(slab(b.x0, b.z0, b.x1, b.z0 + .05, 0, b.y1, tone), slab(b.x0, b.z0 + .05, b.x1, b.z1, 0, .09, tone), slab(b.x0 + .03, b.z0 + .05, b.x1 - .03, b.z1 - .01, .09, .105, SUN), slab(b.x0, b.z0 + .05, b.x0 + .03, b.z1, .09, .15, tone), slab(b.x1 - .03, b.z0 + .05, b.x1, b.z1, .09, .15, tone), ball(.022, b.x0 + .02, b.y1 + .012, b.z0 + .025, SUN), ball(.022, b.x1 - .02, b.y1 + .012, b.z0 + .025, SUN), cone(.03, .05, cx, b.y1, b.z0 + .025, SUN, 5)); break;
      case 'pillar': parts.push(box(0, .03, STONE), post(w / 2 - .016, w / 2 - .012, b.y1 - .06, cx, .03, cz, tone, 10), box(b.y1 - .03, b.y1, STONE)); break;
      case 'gong': parts.push(post(.008, .008, b.y1, b.x0 + .008, 0, cz, CORAL, 6), post(.008, .008, b.y1, b.x1 - .008, 0, cz, CORAL, 6), slab(b.x0 - .01, cz - .008, b.x1 + .01, cz + .008, b.y1 - .016, b.y1, CORAL), disc(.062, .008, cx, b.y1 - .095, cz, tone, 20), disc(.02, .012, cx, b.y1 - .095, cz, lighter(tone, .6), 12)); break;
      case 'statue': parts.push(box(0, .035, STONE), post(.034, .046, .1, cx, .035, cz, tone, 10), slab(cx - .05, cz - .014, cx + .05, cz + .014, .11, .135, tone), ball(.03, cx, .17, cz, tone, 1, 1.1, 1), slab(cx - .02, cz + .022, cx + .02, cz + .032, .16, .172, INK), ball(.013, cx, .215, cz, CORAL, 1, 1.9, 1), disc(.03, .008, cx - .04, .09, cz + .03, SKY, 6), post(.004, .004, b.y1, cx + .052, 0, cz + .02, SUN, 5), cone(.01, .03, cx + .052, b.y1, cz + .02, STEEL, 4)); break;
      case 'rack': {
        const back = cz < 0 ? b.z0 : b.z1 - .02; parts.push(slab(b.x0, back, b.x1, back + .02, 0, b.y1, tone), box(.03, .045, pale), box(b.y1 - .05, b.y1 - .035, pale));
        for (let i = 0; i < 5; i++) { const x = b.x0 + .06 + i * (w - .12) / 4, color = [STEEL, SUN, STEEL, CORAL, STEEL][i]; parts.push(post(.005, .005, b.y1 - .03, x, .045, cz, color, 5), i % 2 ? disc(.022, .008, x, b.y1 - .03, cz, color, 6) : cone(.012, .04, x, b.y1 + .015, cz, color, 4)); } break;
      }
      case 'anvil': parts.push(slab(cx - .05, cz - .04, cx + .05, cz + .04, 0, .03, STONE), slab(cx - .03, cz - .025, cx + .03, cz + .025, .03, .06, tone), slab(b.x0 + .02, b.z0 + .01, b.x1, b.z1 - .01, .06, b.y1, lighter(tone, .2)), paint(new ConeGeometry(.028, .06, 8).rotateZ(Math.PI / 2).translate(b.x0, .08, cz), lighter(tone, .2)), slab(cx - .01, cz - .05, cx + .06, cz - .03, b.y1, b.y1 + .012, WOOD), slab(cx + .04, cz - .06, cx + .075, cz - .02, b.y1 + .012, b.y1 + .035, STEEL)); break;
      case 'altar': parts.push(box(0, b.y1 - .014, tone), slab(b.x0 - .004, b.z0 + .03, b.x1 + .004, b.z1 - .03, b.y1 - .05, b.y1 + .002, CORAL), box(b.y1 - .014, b.y1, CREAM, -.004)); for (const z of [b.z0 + .05, b.z1 - .05]) parts.push(post(.01, .014, .06, cx, b.y1, z, SUN, 8), ball(.009, cx, b.y1 + .072, z, '#ff8a3c', 1, 1.7, 1)); break;
      case 'well': parts.push(post(w / 2, w / 2, b.y1, cx, 0, cz, tone, 14), post(w / 2 - .025, w / 2 - .025, .004, cx, b.y1, cz, GLASS, 14), post(.009, .009, .26, b.x0 + .012, 0, cz, WOOD, 6), post(.009, .009, .26, b.x1 - .012, 0, cz, WOOD, 6), slab(b.x0 - .02, cz - .05, b.x1 + .02, cz + .05, .26, .275, CORAL), slab(b.x0, cz - .008, b.x1, cz + .008, .22, .236, WOOD), post(.002, .002, .07, cx, .15, cz, CREAM, 4), post(.024, .018, .036, cx, .115, cz, WOOD, 8)); break;
      case 'cart': legs(); parts.push(box(b.y0, b.y0 + .016, tone), slab(b.x0, b.z0, b.x1, b.z0 + .012, b.y0, b.y1, tone), slab(b.x0, b.z1 - .012, b.x1, b.z1, b.y0, b.y1, tone), slab(b.x0, b.z0, b.x0 + .012, b.z1, b.y0, b.y1, tone), ball(.09, cx, b.y1 - .01, cz, SUN, 1.5, .5, .9), slab(b.x1, cz - .008, b.x1 + .12, cz + .008, b.y0, b.y0 + .012, pale));
        for (const x of [b.x0 + .07, b.x1 - .07]) for (const z of [b.z0 - .008, b.z1 + .008]) parts.push(disc(.05, .012, x, .05, z, CORAL, 12), disc(.016, .016, x, .05, z, SUN, 8)); break;
      case 'harp': parts.push(slab(b.x0, b.z0, b.x1, b.z1, 0, .02, tone), post(.008, .008, b.y1 - .02, b.x0 + .012, .02, cz, tone, 6), paint(new BoxGeometry(.016, .016, Math.hypot(w - .02, b.y1 - .05)).rotateY(Math.PI / 2).rotateZ(Math.atan2(b.y1 - .07, w - .02)).translate(cx, b.y1 / 2 + .02, cz), tone), slab(b.x0 + .005, cz - .01, b.x1, cz + .01, b.y1 - .012, b.y1 + .006, lighter(tone, .5))); for (let i = 1; i < 5; i++) parts.push(post(.0016, .0016, (b.y1 - .05) * i / 5, b.x0 + .012 + (w - .03) * i / 5, .02 + (b.y1 - .07) * (1 - i / 5), cz, CREAM, 3)); break;
      case 'winch': parts.push(slab(b.x0, b.z0, b.x0 + .02, b.z1, 0, b.y1, tone), slab(b.x1 - .02, b.z0, b.x1, b.z1, 0, b.y1, tone), paint(new CylinderGeometry(.035, .035, w - .03, 12).rotateZ(Math.PI / 2).translate(cx, b.y1 - .04, cz), pale), paint(new TorusGeometry(.036, .006, 5, 12).rotateY(Math.PI / 2).translate(cx - .03, b.y1 - .04, cz), STEEL), paint(new TorusGeometry(.036, .006, 5, 12).rotateY(Math.PI / 2).translate(cx + .02, b.y1 - .04, cz), STEEL), slab(b.x1, cz - .006, b.x1 + .012, cz + .006, b.y1 - .09, b.y1 - .03, CORAL), slab(b.x1 + .012, cz - .006, b.x1 + .05, cz + .006, b.y1 - .09, b.y1 - .078, CORAL)); break;
      case 'coins': parts.push(ball(w / 2, cx, 0, cz, tone, 1, .55, 1), ball(.05, cx - .04, .045, cz + .03, lighter(tone, .3), 1, .5, 1)); for (let i = 0; i < 9; i++) parts.push(post(.016, .016, .006, cx + Math.cos(i * 2.4) * (.03 + i * .009), .012 + (i * 7) % 5 * .012, cz + Math.sin(i * 2.4) * (.03 + i * .009), i % 4 ? SUN : CREAM, 8)); parts.push(ball(.014, cx + .02, b.y1 + .012, cz - .02, CORAL), ball(.012, cx - .05, .06, cz - .04, SKY), ball(.012, cx + .05, .05, cz + .05, LIME)); break;
      // The toy shop.
      case 'pallet': legs(WOOD); for (let i = 0; i < 4; i++) parts.push(slab(b.x0 + i * (w - .1) / 3, b.z0, b.x0 + i * (w - .1) / 3 + .1, b.z1, b.y0, b.y0 + .014, tone)); parts.push(slab(b.x0 + .04, b.z0 + .03, b.x0 + .22, b.z1 - .03, b.y0 + .014, b.y1 + .08, SKY), slab(b.x0 + .26, b.z0 + .02, b.x0 + .42, b.z1 - .04, b.y0 + .014, b.y1 + .04, CORAL), slab(b.x0 + .44, b.z0 + .04, b.x1 - .03, b.z1 - .02, b.y0 + .014, b.y1 + .06, LIME), slab(b.x0 + .04, cz - .008, b.x0 + .22, cz + .008, b.y1 + .08, b.y1 + .084, CREAM)); break;
      case 'shelves': {
        // An open rack of toys, seen from both sides.
        const ends = [on(0), on(1)]; for (const [x, z] of ends) parts.push(long ? slab(x - (x > cx ? .012 : 0), b.z0, x + (x > cx ? 0 : .012), b.z1, 0, b.y1, tone) : slab(b.x0, z - (z > cz ? .012 : 0), b.x1, z + (z > cz ? 0 : .012), 0, b.y1, tone));
        for (const [level, y] of [.015, .105, .195].entries()) { parts.push(box(y, y + .012, pale)); const count = Math.max(3, Math.round((long ? w : d) / .11)); for (let i = 0; i < count; i++) { const [x, z] = on((i + .5) / count), color = BRIGHT[(i * 2 + level * 3 + Math.round(cx * 7)) % 5]; parts.push((i + level) % 3 === 0 ? ball(.028, x, y + .04, z, color) : (i + level) % 3 === 1 ? slab(x - .028, z - .028, x + .028, z + .028, y + .012, y + .066, color) : post(.02, .026, .06, x, y + .012, z, color, 8)); } }
        parts.push(box(b.y1 - .01, b.y1, tone)); break;
      }
      case 'robot': parts.push(slab(cx - .05, cz - .03, cx - .012, cz + .03, 0, .07, pale), slab(cx + .012, cz - .03, cx + .05, cz + .03, 0, .07, pale), slab(cx - .06, cz - .04, cx + .06, cz + .04, .07, .17, tone), slab(cx - .03, cz + .04, cx + .03, cz + .046, .1, .14, SUN), slab(cx - .042, cz - .034, cx + .042, cz + .034, .175, b.y1, pale), ball(.011, cx - .018, .21, cz + .036, CORAL), ball(.011, cx + .018, .21, cz + .036, CORAL), post(.003, .003, .035, cx, b.y1, cz, STEEL, 4), ball(.011, cx, b.y1 + .04, cz, CORAL), slab(cx - .085, cz - .014, cx - .06, cz + .014, .08, .16, pale), slab(cx + .06, cz - .014, cx + .085, cz + .014, .08, .16, pale)); break;
      case 'safe': parts.push(box(), slab(b.x0 + .014, b.z1, b.x1 - .014, b.z1 + .006, .02, b.y1 - .02, pale), disc(.026, .01, cx - .01, b.y1 * .55, b.z1 + .01, SUN, 12), slab(cx + .04, b.z1 + .006, cx + .05, b.z1 + .016, b.y1 * .4, b.y1 * .7, CORAL)); break;
      case 'bear': parts.push(ball(.085, cx, .085, cz, tone, 1, 1.05, .9), ball(.062, cx, .205, cz, tone), ball(.024, cx - .045, .262, cz, tone), ball(.024, cx + .045, .262, cz, tone), ball(.028, cx, .192, cz - .05, CREAM, 1, .8, .8), ball(.008, cx, .198, cz - .074, INK), ball(.007, cx - .022, .225, cz - .052, INK), ball(.007, cx + .022, .225, cz - .052, INK), ball(.034, cx - .085, .12, cz - .02, tone, .8, 1.4, .8), ball(.034, cx + .085, .12, cz - .02, tone, .8, 1.4, .8), ball(.04, cx - .05, .03, cz - .08, tone, .9, .7, 1.4), ball(.04, cx + .05, .03, cz - .08, tone, .9, .7, 1.4), ball(.045, cx, .1, cz - .07, CREAM, 1, 1.1, .4)); break;
      case 'dollhouse': parts.push(box(0, b.y1 - .08, CREAM), paint(new CylinderGeometry(.001, d / 2 + .02, .09, 4, 1).rotateY(Math.PI / 4).scale(w / d * 1.02, 1, 1.02).translate(cx, b.y1 - .035, cz), tone), slab(cx - .03, b.z0 - .004, cx + .03, b.z0, 0, .08, SKY)); for (const x of [b.x0 + .05, b.x1 - .09]) for (const y of [.04, .11]) parts.push(slab(x, b.z0 - .004, x + .04, b.z0, y, y + .04, y > .1 || Math.abs(x - cx) > .1 ? GLASS : SKY)); break;
      case 'ballpit': parts.push(box(0, b.y1, tone), box(b.y1 - .012, b.y1 + .002, pale, .02)); for (let i = 0; i < 40; i++) parts.push(ball(.026, b.x0 + .05 + (i * .618 % 1) * (w - .1), b.y1 + .008 + i % 3 * .008, b.z0 + .05 + (i * .414 % 1) * (d - .1), BRIGHT[i % 5])); break;
      case 'horse': parts.push(slab(b.x0, b.z0 + .02, b.x1, b.z0 + .036, 0, .02, CORAL), slab(b.x0, b.z1 - .036, b.x1, b.z1 - .02, 0, .02, CORAL)); for (const x of [b.x0 + .09, b.x1 - .11]) for (const z of [b.z0 + .022, b.z1 - .034]) parts.push(slab(x, z, x + .014, z + .012, .02, .1, tone));
        parts.push(ball(.07, cx, .13, cz, tone, 1.8, .75, .8), ball(.04, b.x0 + .06, .19, cz, tone, .9, 1.5, .8), ball(.04, b.x0 + .02, .225, cz, tone, 1.5, .75, .7), ball(.012, b.x0 + .05, .255, cz - .016, CREAM, .6, 1.4, .6), ball(.012, b.x0 + .05, .255, cz + .016, CREAM, .6, 1.4, .6), ball(.03, b.x1 - .03, .15, cz, CREAM, .6, 1.6, .5), slab(cx - .05, cz - .058, cx + .04, cz + .058, .155, .17, CORAL)); break;
      case 'drum': parts.push(post(w / 2, w / 2, b.y1, cx, 0, cz, tone, 14), post(w / 2 + .004, w / 2 + .004, .012, cx, 0, cz, SUN, 14), post(w / 2 + .004, w / 2 + .004, .012, cx, b.y1 - .012, cz, SUN, 14), post(w / 2 - .008, w / 2 - .008, .003, cx, b.y1, cz, CREAM, 14), paint(new CylinderGeometry(.005, .005, .1, 5).rotateZ(1.2).translate(cx - .02, b.y1 + .022, cz - .02), WOOD), paint(new CylinderGeometry(.005, .005, .1, 5).rotateZ(-1.2).translate(cx + .02, b.y1 + .022, cz + .025), WOOD)); break;
      case 'till': parts.push(box(0, b.y1 - .012, tone), box(b.y1 - .012, b.y1, CREAM, -.006), slab(b.x0 + .04, b.z0 + .03, b.x0 + .2, b.z1 - .03, b.y1, b.y1 + .012, SKY), ball(.03, b.x0 + .3, b.y1 + .03, cz, CORAL), ball(.03, b.x0 + .37, b.y1 + .03, cz + .02, SUN)); break;
      default: parts.push(box());
    }
  }
  // The gadgets that are not furniture themselves, each where its `at` says.
  for (const { name, at: [x, y, z] } of h.gadgets) switch (name) {
    case 'kettle': parts.push(ball(.036, x, y + .03, z, CORAL, 1, .85, 1), ball(.01, x, y + .066, z, CREAM), paint(new CylinderGeometry(.006, .01, .045, 8).rotateZ(-.9).translate(x + .042, y + .04, z), CORAL)); break;
    case 'gramophone': parts.push(slab(x - .045, z - .04, x + .045, z + .04, y, y + .025, GRAPE), post(.03, .03, .004, x, y + .025, z, INK), paint(new ConeGeometry(.055, .09, 12, 1, true).rotateX(-2.1).translate(x, y + .1, z + .03), SUN)); break;
    case 'alarm clock': parts.push(disc(.032, .02, x, y + .036, z, CREAM), paint(new TorusGeometry(.032, .006, 6, 14).translate(x, y + .036, z), CORAL), ball(.013, x - .022, y + .074, z, SUN), ball(.013, x + .022, y + .074, z, SUN)); break;
    case 'tap': parts.push(post(.008, .008, .05, x, y, z, STEEL, 6), slab(x - .05, z - .007, x + .006, z + .007, y + .045, y + .058, STEEL)); break;
    case 'cauldron': parts.push(post(.058, .04, .06, x, y, z, GRAPE, 12), post(.062, .062, .01, x, y + .06, z, lighter(GRAPE), 12), post(.05, .05, .004, x, y + .07, z, LIME, 12), ball(.014, x - .02, y + .08, z, LIME), ball(.01, x + .02, y + .085, z + .01, '#a5ef6b'), ball(.008, x, y + .1, z - .015, '#a5ef6b')); break;
    case 'bell': parts.push(slab(x - .03, z - .01, x + .1, z + .01, y + .045, y + .06, WOOD), paint(new CylinderGeometry(.016, .045, .06, 12, 1, true).translate(x + .07, y + .01, z), SUN), ball(.016, x + .07, y + .04, z, SUN), ball(.011, x + .07, y - .024, z, CORAL), post(.0025, .0025, .16, x + .07, y - .19, z + .03, CREAM, 4)); break;
    case 'chains': for (const dz of [-.08, .08]) { parts.push(slab(x, z + dz - .014, x + .01, z + dz + .014, y + .01, y + .04, STEEL)); for (let i = 0; i < 5; i++) parts.push(paint(new TorusGeometry(.011, .0035, 4, 8).rotateY(i % 2 ? Math.PI / 2 : 0).translate(x + .014, y - i * .02, z + dz), STEEL)); parts.push(paint(new TorusGeometry(.018, .005, 5, 10).rotateX(Math.PI / 2).translate(x + .02, y - .105, z + dz), STEEL)); } break;
    case 'portcullis': for (let i = 0; i < 5; i++) parts.push(post(.006, .006, .22, -.12 + i * .06, 0, HZ - THICK / 2 - .012, STEEL, 5), cone(.008, .02, -.12 + i * .06, -.004, HZ - THICK / 2 - .012, STEEL, 4)); for (const bar of [.05, .12, .19]) parts.push(slab(-.14, HZ - THICK / 2 - .017, .14, HZ - THICK / 2 - .007, bar, bar + .01, STEEL)); break;
    case 'telephone': parts.push(slab(x - .04, z - .03, x + .04, z + .03, y, y + .025, CORAL), post(.018, .018, .006, x, y + .025, z, CREAM, 10), slab(x - .05, z - .012, x + .05, z + .012, y + .04, y + .055, CORAL), ball(.016, x - .048, y + .042, z, CORAL), ball(.016, x + .048, y + .042, z, CORAL)); break;
    case 'music box': parts.push(slab(x - .04, z - .03, x + .04, z + .03, y, y + .035, GRAPE), slab(x - .044, z - .034, x + .044, z + .034, y + .035, y + .042, SUN), cone(.016, .04, x, y + .042, z, CREAM, 8), ball(.008, x, y + .09, z, '#ffd2dc'), paint(new CylinderGeometry(.003, .003, .03, 4).rotateZ(Math.PI / 2).translate(x + .055, y + .02, z), STEEL), ball(.007, x + .07, y + .02, z, CORAL)); break;
    case 'train': parts.push(paint(new TorusGeometry(.17, .008, 4, 28).rotateX(Math.PI / 2).scale(1.6, 1, 1).translate(x, y + .006, z), WOOD), slab(x - .06, z + .14, x + .03, z + .2, y + .012, y + .05, CORAL), slab(x - .06, z + .14, x - .02, z + .2, y + .05, y + .08, CORAL), post(.012, .009, .03, x + .012, y + .05, z + .17, SUN, 8), slab(x + .045, z + .145, x + .12, z + .195, y + .012, y + .045, SKY), slab(x + .135, z + .145, x + .21, z + .195, y + .012, y + .045, LIME)); for (const wx of [-.04, .01, .065, .1, .155, .19]) parts.push(disc(.012, .064, x + wx, y + .014, z + .17, INK, 8)); break;
    case 'till': parts.push(slab(x - .06, z - .05, x + .06, z + .05, y, y + .05, GRAPE), slab(x - .06, z - .05, x + .06, z - .01, y + .05, y + .09, GRAPE), slab(x - .045, z - .008, x + .045, z + .04, y + .05, y + .056, CREAM), slab(x - .05, z - .046, x + .05, z - .04, y + .06, y + .084, LIME), slab(x - .055, z + .05, x + .055, z + .09, y + .008, y + .02, SUN)); break;
  }
  return parts;
}

/** Keep the gilt rim under the board visible even when the phone cuts through the front wall. */
export function plinth(h: House) {
  const rim = (edge: number, bottom: number, top: number, color: string) => slab(-HX - edge, -HZ - edge, HX + edge, HZ + edge, bottom, top, color);
  return [rim(.054, -.04, -.019, '#5e324f'), rim(.063, -.023, -.015, SUN), rim(.058, -.015, -.002, h.ground)];
}

/** Walls in short lengths, each face in the colour of the room it looks into. The dollhouse has a cream cap, windows and a picket fence; the keep has battlements, low sills and corner towers; the shop has a striped cap and a window frame for a front. */
export function walls(h: House, base = true): BufferGeometry[] {
  const keep = h.id === 'castle', shop = h.id === 'toyshop', hotel = h.id === 'hotel', outer = keep ? STONE : shop ? '#ff8f7d' : hotel ? '#b84454' : '#ffb86b', cap = keep ? STONE : hotel ? '#ffda72' : CREAM, half = THICK / 2;
  const parts: BufferGeometry[] = base ? plinth(h) : [];
  for (const b of h.walls) {
    const alongX = b.x1 - b.x0 > b.z1 - b.z0, from = alongX ? b.x0 : b.z0, to = alongX ? b.x1 : b.z1, at = alongX ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2, pieces = Math.max(1, Math.round((to - from) / .21));
    const span = (a: number, c: number, lo: number, hi: number, y0: number, y1: number, color: string) => alongX ? slab(a, lo, c, hi, y0, y1, color) : slab(lo, a, hi, c, y0, y1, color);
    if (b.kind === 'wall') {
      // Continuous skirting and dado rails, proud of the wallpaper on both sides.
      const rail = (out: number, y: number, top: number, color: string) => span(from, to, at - half - out, at + half + out, y, top, color);
      parts.push(rail(.003, 0, .068, keep ? '#9686a7' : shop ? '#156f8f' : hotel ? '#245362' : '#bb6b65'), rail(.008, .06, .074, cap),
        rail(.007, 0, .015, cap), rail(.002, b.y1 - .026, b.y1 - .014, keep ? '#ad94af' : '#ffcc75'));
    }
    for (let i = 0; i < pieces; i++) {
      const a = from + (to - from) * i / pieces, c = from + (to - from) * (i + 1) / pieces, mid = (a + c) / 2, rooms = [-1, 1].map(side => alongX ? roomAt(h, mid, at + side * .06) : roomAt(h, at + side * .06, mid)), outside = rooms.includes(-1);
      if (b.kind === 'fence' && !shop) { parts.push(span(a + .012, c - .012, at - .008, at + .008, .025, .04, CREAM), span(a + .012, c - .012, at - .008, at + .008, .06, .075, CREAM), span(a, a + .024, at - .012, at + .012, 0, b.y1 + .012, CREAM)); continue; }
      // The shop's front: a low sill under a window frame you can see straight through.
      if (b.kind === 'fence') { parts.push(span(a, c, at - half, at + half, 0, b.y1, CREAM), span(a, a + .016, at - .01, at + .01, b.y1, WALL, CORAL), span(a, c, at - .01, at + .01, WALL - .016, WALL, CORAL)); if (i === pieces - 1) parts.push(span(c - .016, c, at - .01, at + .01, b.y1, WALL, CORAL)); continue; }
      rooms.forEach((room, side) => parts.push(span(a, c, at + (side ? 0 : -half), at + (side ? half : 0), 0, b.y1 - .012, room < 0 ? outer : h.rooms[room].wall)));
      parts.push(span(a, c, at - half - .005, at + half + .005, b.y1 - .012, b.y1, shop && i % 2 ? CORAL : cap));
      if (b.kind === 'sill') { if (i % 2 === 0) parts.push(span(a + .02, c - .02, at - half - .005, at + half + .005, b.y1, b.y1 + .018, cap)); continue; }
      if (c - a > .09) {
        parts.push(span(a + .009, c - .009, at - half - .004, at + half + .004, .022, .054, keep ? '#bcb1cf' : shop ? '#419db7' : hotel ? '#377487' : '#dc8d7f'));
        if (hotel && !outside && i % 3 === 0) {
          // A stepped brass sconce on both sides of the partition.
          for (const [w, lo, hi, r, color] of [[.013, .106, .203, .031, '#7b4237'], [.035, .138, .154, .045, SUN],
            [.026, .15, .188, .039, CREAM], [.018, .188, .199, .036, '#fff3a7']] as const)
            parts.push(span(mid - w, mid + w, at - r, at + r, lo, hi, color));
        }
        if (!outside && i % 3 === 1) {
          // A framed print of a little sunrise, or a shield in the castle.
          const face = (width: number, lo: number, hi: number, out: number, color: string) => span(mid - width, mid + width, at - half - out, at + half + out, lo, hi, color);
          parts.push(face(.058, .104, .202, .004, '#a35b52'), face(.054, .11, .198, .005, SUN), face(.048, .116, .192, .006, keep ? GRAPE : '#66b6dd'),
            face(.048, .116, .141, .007, keep ? CORAL : '#369990'), face(.012, .15, .175, .008, CREAM));
        }
      }
      // Battlements along the top of the keep's outer walls.
      if (keep && outside) parts.push(span(a, mid - .01, at - half - .005, at + half + .005, b.y1, b.y1 + .035, cap));
      // A window in every third length of an outside wall: panes for the dollhouse and the shop, an arrow slit for the keep.
      if (outside && i % 3 === 1) parts.push(keep ? span(mid - .012, mid + .012, at - half - .004, at + half + .004, .08, .2, SKY) : span(a + .03, c - .03, at - half - .004, at + half + .004, .1, .2, GLASS), ...(keep ? [] : [span(mid - .004, mid + .004, at - half - .006, at + half + .006, .1, .2, CREAM)]));
      if (outside && !keep && i % 3 === 1) {
        for (const y of [.093, .146, .197]) parts.push(span(a + .016, c - .016, at - half - .01, at + half + .01, y, y + .009, CREAM));
        for (const edge of [a + .024, c - .035]) parts.push(span(edge, edge + .011, at - half - .008, at + half + .008, .097, .202, CREAM));
      }
    }
  }
  if (keep) for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(post(.1, .11, WALL + .09, x * (HX + .06), -.002, z * (HZ + .06), STONE, 10), cone(.125, .12, x * (HX + .06), WALL + .088, z * (HZ + .06), CORAL, 10), ball(.012, x * (HX + .06), WALL + .215, z * (HZ + .06), SUN));
  if (shop) parts.push(slab(-.6, HZ + .02, .9, HZ + .05, WALL, WALL + .07, CORAL), ...[0, 1, 2, 3, 4, 5, 6].map(i => slab(-.56 + i * .21, HZ + .05, -.46 + i * .21, HZ + .056, WALL + .012, WALL + .058, i % 2 ? SUN : CREAM)));
  if (hotel) {
    // Striped awnings and a crown of three luminous macarons on the facade.
    for (let i = 0; i < 17; i++) {
      const x = (i - 8.5) * .064;
      parts.push(slab(x, HZ + .019, x + .064, HZ + .121, .18, .213, i % 2 ? CREAM : '#e14158'));
    }
    for (const n of [-1, 0, 1]) {
      const y = .292 - .029 * Math.abs(n), x = n * .117, color = [SKY, '#ff6a8f', LIME][n + 1];
      parts.push(post(.013, .013, y - .23, x, .23, HZ, SUN), post(.052, .052, .024, x, y, HZ, CREAM));
      for (const offset of [-.004, .028]) parts.push(ball(.059, x, y + offset, HZ, color, 1, .34, 1));
    }
  }
  // An arch around each mouse hole, on the room's side of its wall.
  for (const hole of h.holes) for (const [geometry, color, out] of [[new SphereGeometry(.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, .05), INK, half + .003], [new TorusGeometry(.053, .01, 6, 14, Math.PI), CRUMB, half + .005]] as const) parts.push(paint(geometry.rotateY(Math.atan2(hole.nx, hole.nz)).translate(hole.x + hole.nx * out, 0, hole.z + hole.nz * out), color));
  return parts;
}

/** The origin is the hinge. The panels and brass pull read from either side. */
export function doorLeaf() {
  const width = DOOR - .02;
  return [slab(0, -.006, width, .006, .005, .195, '#dbebff'),
    ...[.024, .106].flatMap(y => [slab(.021, -.009, width - .021, .009, y, y + .068, '#8d90ad'), slab(.03, -.01, width - .03, .01, y + .008, y + .06, '#ebf6ff')]),
    ...[-1, 1].map(side => ball(.011, width - .014, .099, side * .011, '#fff3a4'))];
}

/** Fluted porcelain, hand-painted stripes between two raised bands and a gilded spout. */
export function teapot() {
  const band = (r: number, y: number) => paint(new TorusGeometry(r, .0021, 4, 16).rotateX(Math.PI / 2).translate(0, y, 0), SUN);
  return [ball(.032, 0, .029, 0, CREAM, 1, .82, 1),
    ...Array.from({ length: 10 }, (_, i) => paint(new SphereGeometry(.0325, 3, 5, i * Math.PI / 5, .23, .62, 1.94).scale(1, .82, 1).translate(0, .029, 0), CORAL)),
    post(.018, .022, .006, 0, .001, 0, CORAL), band(.02, .008), band(.02, .05),
    post(.012, .024, .008, 0, .052, 0, CORAL), ball(.0065, 0, .064, 0, SUN),
    paint(new CylinderGeometry(.005, .011, .036, 8).rotateZ(-.91).translate(.037, .034, 0), CREAM),
    paint(new CylinderGeometry(.008, .005, .014, 8).rotateZ(-.47).translate(.052, .05, 0), CORAL),
    paint(new TorusGeometry(.016, .0045, 5, 10, Math.PI).rotateZ(Math.PI / 2).translate(-.026, .03, 0), CORAL)];
}

/** The twenty props, in the order of KINDS: each about 9 cm tall, standing on the origin. */
export const PROPS: (() => BufferGeometry[])[] = [
  // Teapot.
  teapot,
  // A stack of books.
  () => [[.072, .052, LIME, .1], [.064, .046, SKY, -.22], [.056, .042, CORAL, .3], [.046, .034, GRAPE, -.1]].flatMap(([w, d, tone, turn], i) => [paint(new BoxGeometry(w as number, .014, d as number).rotateY(turn as number).translate(0, .007 + i * .015, 0), tone as string), paint(new BoxGeometry(w as number - .008, .009, d as number + .002).rotateY(turn as number).translate(.003, .007 + i * .015, 0), CREAM)]),
  // A plant.
  () => [post(.026, .018, .036, 0, 0, 0, WOOD, 10), post(.028, .028, .006, 0, .034, 0, CREAM, 10), ...Array.from({ length: 6 }, (_, leaf) => paint(new SphereGeometry(.014, 6, 5).scale(.75, 2.3, .3).rotateX(leaf ? .6 : 0).translate(0, leaf ? .058 : .07, leaf ? .016 : 0).rotateY(leaf * Math.PI * .4), leaf % 2 ? LIME : '#a5ef6b'))],
  // A cooking pot.
  () => [post(.032, .028, .04, 0, 0, 0, SKY, 14), post(.034, .034, .006, 0, .04, 0, CREAM, 14), ball(.008, 0, .052, 0, CORAL), slab(-.046, -.006, -.03, .006, .026, .034, CREAM), slab(.03, -.006, .046, .006, .026, .034, CREAM)],
  // A rubber duck.
  () => [ball(.028, 0, .024, 0, SUN, 1, .8, 1.25), ball(.017, 0, .052, .016, SUN), paint(new ConeGeometry(.007, .016, 6).rotateX(Math.PI / 2).translate(0, .05, .037), '#ff8a3c'), ball(.003, .008, .057, .028, INK), ball(.003, -.008, .057, .028, INK), ball(.012, 0, .034, -.03, SUN, .6, .8, 1)],
  // Toy blocks.
  () => [paint(new BoxGeometry(.036, .036, .036).translate(-.019, .018, 0), CORAL), paint(new BoxGeometry(.036, .036, .036).rotateY(.3).translate(.021, .018, .004), SKY), paint(new BoxGeometry(.034, .034, .034).rotateY(-.4).translate(0, .053, .002), LIME)],
  // A boot.
  () => [slab(-.018, -.022, .018, .04, 0, .026, CORAL), post(.019, .019, .05, 0, .02, -.008, CORAL, 10), post(.021, .021, .008, 0, .066, -.008, CREAM, 10), slab(-.019, -.023, .019, .041, 0, .006, INK)],
  // A watering can.
  () => [post(.027, .027, .05, 0, 0, 0, LIME, 12), paint(new CylinderGeometry(.004, .007, .06, 8).rotateZ(-1).translate(.045, .04, 0), LIME), paint(new CylinderGeometry(.013, .004, .008, 8).rotateZ(-1).translate(.071, .057, 0), CREAM), paint(new TorusGeometry(.02, .004, 6, 10, Math.PI).rotateZ(Math.PI / 2).translate(-.026, .03, 0), CREAM)],
  // A lamp.
  () => [post(.022, .026, .008, 0, 0, 0, GRAPE, 12), post(.005, .005, .04, 0, .008, 0, CREAM, 6), paint(new CylinderGeometry(.016, .032, .034, 12, 1, true).translate(0, .062, 0), SUN), ball(.01, 0, .052, 0, CREAM)],
  // A stack of loo rolls.
  () => [post(.018, .018, .03, -.019, 0, 0, '#ffffff', 12), post(.018, .018, .03, .019, 0, 0, '#ffffff', 12), post(.018, .018, .03, 0, .03, 0, '#ffffff', 12), post(.007, .007, .0605, 0, 0, 0, '#d9c7b0', 8), post(.007, .007, .031, -.019, 0, 0, '#d9c7b0', 8), post(.007, .007, .031, .019, 0, 0, '#d9c7b0', 8)],
  // A goblet.
  () => [post(.02, .024, .006, 0, 0, 0, SUN, 12), post(.005, .006, .034, 0, .006, 0, SUN, 8), paint(new CylinderGeometry(.027, .012, .036, 12).translate(0, .058, 0), SUN), post(.028, .028, .005, 0, .076, 0, CREAM, 12), ball(.007, 0, .05, .022, CORAL), ball(.007, .02, .05, -.011, SKY), ball(.007, -.02, .05, -.011, LIME)],
  // A helmet.
  () => [ball(.031, 0, .03, 0, STEEL, 1, 1.15, 1), post(.034, .034, .006, 0, .012, 0, SUN, 12), slab(-.022, .022, .022, .033, .028, .04, INK), slab(-.003, .024, .003, .034, .012, .05, STEEL), ball(.012, 0, .076, -.006, CORAL, .7, 1.5, 1.6)],
  // A candle.
  () => [post(.026, .03, .008, 0, 0, 0, SUN, 12), post(.013, .013, .056, 0, .008, 0, CREAM, 10), ball(.009, .009, .05, .008, CREAM, 1, 1.6, 1), post(.0015, .0015, .008, 0, .064, 0, INK, 4), ball(.009, 0, .082, 0, '#ff8a3c', 1, 1.7, 1), ball(.005, 0, .08, 0, SUN, 1, 1.6, 1), paint(new TorusGeometry(.012, .003, 5, 8).translate(.036, .012, 0), SUN)],
  // A keg on its stand.
  () => [paint(new CylinderGeometry(.03, .03, .064, 12).rotateZ(Math.PI / 2).translate(0, .042, 0), WOOD), paint(new CylinderGeometry(.033, .033, .03, 12).rotateZ(Math.PI / 2).translate(0, .042, 0), WOOD), paint(new CylinderGeometry(.034, .034, .007, 12).rotateZ(Math.PI / 2).translate(-.02, .042, 0), STEEL), paint(new CylinderGeometry(.034, .034, .007, 12).rotateZ(Math.PI / 2).translate(.02, .042, 0), STEEL), slab(-.026, -.03, -.016, .03, 0, .016, CREAM), slab(.016, -.03, .026, .03, 0, .016, CREAM), post(.004, .004, .016, .034, .028, 0, CORAL, 5)],
  // A crown on a cushion.
  () => [slab(-.034, -.034, .034, .034, 0, .018, GRAPE), paint(new CylinderGeometry(.028, .025, .03, 10, 1, true).translate(0, .033, 0), SUN), post(.027, .027, .006, 0, .018, 0, CORAL, 10), ...Array.from({ length: 5 }, (_, i) => cone(.009, .024, Math.cos(i * 1.257) * .026, .046, Math.sin(i * 1.257) * .026, SUN, 4)), ...Array.from({ length: 5 }, (_, i) => ball(.005, Math.cos(i * 1.257) * .026, .074, Math.sin(i * 1.257) * .026, i % 2 ? SKY : CORAL))],
  // A toy robot.
  () => [slab(-.022, -.014, -.006, .014, 0, .022, STEEL), slab(.006, -.014, .022, .014, 0, .022, STEEL), slab(-.026, -.018, .026, .018, .022, .058, SKY), slab(-.012, .018, .012, .021, .032, .048, SUN), slab(-.02, -.016, .02, .016, .06, .084, STEEL), ball(.005, -.009, .074, .017, CORAL), ball(.005, .009, .074, .017, CORAL), post(.0018, .0018, .014, 0, .084, 0, STEEL, 4), ball(.005, 0, .1, 0, CORAL), slab(-.038, -.007, -.026, .007, .026, .054, STEEL), slab(.026, -.007, .038, .007, .026, .054, STEEL)],
  // A beach ball.
  () => [ball(.038, 0, .038, 0, CREAM), paint(new SphereGeometry(.0385, 10, 8, 0, 1.05).translate(0, .038, 0), CORAL), paint(new SphereGeometry(.0385, 10, 8, 2.1, 1.05).translate(0, .038, 0), SKY), paint(new SphereGeometry(.0385, 10, 8, 4.2, 1.05).translate(0, .038, 0), SUN), ball(.008, 0, .074, 0, LIME, 1, .5, 1)],
  // A toy drum.
  () => [post(.033, .033, .044, 0, .004, 0, CORAL, 14), post(.036, .036, .008, 0, 0, 0, SUN, 14), post(.036, .036, .008, 0, .044, 0, SUN, 14), post(.03, .03, .003, 0, .052, 0, CREAM, 14), ...Array.from({ length: 6 }, (_, i) => paint(new BoxGeometry(.004, .036, .004).rotateZ(i % 2 ? .45 : -.45).translate(Math.cos(i * 1.047) * .0335, .026, Math.sin(i * 1.047) * .0335), CREAM)), paint(new CylinderGeometry(.003, .003, .06, 5).rotateZ(1.25).translate(-.008, .064, -.01), WOOD), paint(new CylinderGeometry(.003, .003, .06, 5).rotateZ(-1.25).translate(.008, .068, .012), WOOD)],
  // A teddy bear.
  () => [ball(.028, 0, .03, 0, WOOD, 1, 1.05, .9), ball(.021, 0, .07, 0, WOOD), ball(.008, -.016, .088, 0, WOOD), ball(.008, .016, .088, 0, WOOD), ball(.01, 0, .066, .017, CREAM, 1, .8, .8), ball(.003, 0, .068, .026, INK), ball(.0028, -.008, .076, .018, INK), ball(.0028, .008, .076, .018, INK), ball(.011, -.03, .04, .006, WOOD, .8, 1.4, .8), ball(.011, .03, .04, .006, WOOD, .8, 1.4, .8), ball(.013, -.017, .01, .026, WOOD, .9, .7, 1.4), ball(.013, .017, .01, .026, WOOD, .9, .7, 1.4), ball(.015, 0, .034, .022, CREAM, 1, 1.1, .4)],
  // A toy rocket.
  () => [post(.017, .02, .05, 0, .018, 0, CREAM, 12), cone(.017, .03, 0, .068, 0, CORAL, 12), post(.012, .016, .01, 0, .008, 0, STEEL, 10), ball(.007, 0, .05, .017, SKY), ...Array.from({ length: 3 }, (_, i) => paint(new BoxGeometry(.004, .034, .022).translate(0, .017, .026).rotateY(i * 2.094 + .5), LIME)), cone(.009, .014, 0, -.006, 0, SUN, 6).rotateX(Math.PI).translate(0, .016, 0)],
];
/** A dust bunny, the warm-up target that sits on the dust sheet: a ball of fluff with ears and a startled face, facing +Z. */
export const bunny = () => [
  ball(.04, 0, .04, 0, CREAM, 1, .95, 1), ball(.022, -.028, .03, -.014, '#ffe9c2'),
  ball(.022, .03, .034, -.01, '#ffe9c2'), ball(.02, 0, .07, -.012, '#ffe9c2'),
  ...[-1, 1].flatMap(s => [
    bead(s * .016, .086, 0, CREAM, .009, .028, .009),
    bead(s * .016, .09, .006, PINK, .004, .017, .004),
    bead(s * .014, .048, .034, INK, .008), bead(s * .014, .051, .041, WHITE, .0028),
    bead(s * .027, .034, .029, PINK, .006, .004, .003),
    bead(s * .019, .008, .016, CREAM, .014, .008, .021),
  ]),
  ball(.005, 0, .036, .039, CORAL),
];
/** The coat and the face share a pose. Tint the coat, leave the eyes, feet and scarf bright on every player. */
const bead = (x: number, y: number, z: number, color: string, w: number, h = w, d = w) =>
  paint(new SphereGeometry(1, w >= .02 ? 8 : w > .01 ? 7 : 6, w >= .02 ? 6 : w > .01 ? 4 : 3).scale(w, h, d).translate(x, y, z), color);
const WHITE = '#ffffff', PINK = '#ff849c';
export const mouse = () => [
  bead(0, .02, -.009, WHITE, .021, .02, .026), bead(0, .029, .018, WHITE, .023, .022, .022),
  ...[-1, 1].map(s => bead(s * .02, .044, .014, WHITE, .0135, .0145, .006)),
];
/** All the feet, eyes and tails in the house share a single instanced draw. */
export function details() {
  const part = (shape: BufferGeometry, joint = 0) => shape.setAttribute('joint', new BufferAttribute(new Float32Array(shape.attributes.position.count).fill(joint), 1));
  return [
    part(bead(0, .023, .036, CREAM, .016, .009, .011)), part(bead(0, .027, .046, '#643149', .0052, .004, .004)),
    part(bead(0, .023, -.001, CORAL, .0225, .018, .006)), part(bead(-.014, .03, -.02, CORAL, .006, .005, .017), 3),
    part(paint(new TorusGeometry(.023, .0022, 4, 9, 2.45).rotateZ(-2.72).rotateX(Math.PI / 2).translate(.019, .009, -.039), PINK), 3),
    ...[-1, 1].flatMap(s => [
      part(bead(.02 * s, .045, .014, PINK, .009, .0105, .007)),
      part(bead(.01 * s, .034, .036, INK, .004, .0058, .0032), 2),
      part(bead(.01 * s + .0007, .036, .039, WHITE, .0014), 2),
      part(bead(.014 * s, .005, -.014, PINK, .008, .005, .011), s),
      part(bead(.013 * s, .006, .017, PINK, .007, .005, .009), -s),
    ]),
  ];
}

/** Rugs and paths painted over the floors, by house: `[shape, x, z, half width, half depth, fill]`. */
const RUGS: Record<string, readonly (readonly ['oval' | 'rect' | 'stone', number, number, number, number, string])[]> = {
  hotel: [['rect', 0, .07, .894, .157, '#c03953'], ['oval', 0, .065, .285, .26, '#9d2243'],
    ['rect', -.47, -.98, .36, .12, '#a54665'], ['oval', .56, -.94, .215, .21, '#cd717d'],
    ['oval', 1.53, -.93, .23, .16, '#178b87'], ['oval', -1.52, 1.16, .33, .29, '#57a380'],
    ['oval', -.52, .996, .36, .34, '#ce6956'], ['oval', .5, 1.04, .265, .22, '#904273'],
    ['oval', 1.57, .96, .346, .315, '#dc824e']],
  dollhouse: [['oval', -.1, -.9, .46, .3, '#ff8f7d'], ['oval', 1.42, -.62, .3, .2, GRAPE], ['rect', 0, 0, 1.96, .1, CORAL], ['oval', -.25, .95, .34, .2, GLASS], ...[[1.3, .36], [1.45, .56], [1.5, .78], [1.44, 1], [1.5, 1.22], [1.5, 1.4]].map(([x, z]) => ['stone', x, z, .088, .064, '#e8dcc0'] as const)],
  castle: [['rect', 0, -1, .1, .44, CORAL], ['rect', 0, 1.05, .12, .4, '#e8dcc0'], ['oval', 0, .04, .3, .26, '#e8dcc0'], ['oval', 1.5, .78, .26, .14, CORAL], ['rect', -1.5, .05, .08, .5, GRAPE], ...[[-.5, .3], [-.3, -.2], [.25, -.3], [.4, .4]].map(([x, z]) => ['stone', x, z, .07, .05, '#e8dcc0'] as const)],
  toyshop: [['rect', .15, 1.05, .5, .16, CORAL], ['oval', 1.5, .5, .42, .42, '#ffb7d3'], ['oval', -1.28, 1.25, .28, .14, SUN], ['rect', -1.28, .25, .12, .5, SUN], ['oval', .15, 0, .52, .4, '#a5ef6b']],
};
/** Each room's floor on one canvas, by its pattern, with the house's rugs over them. North is the top edge. */
export function floorTexture(scope: ResourceScope, h: House) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(HX * 2 * PX), height: Math.round(HZ * 2 * PX) }), c = canvas.getContext('2d')!, px = (x: number) => (x + HX) * PX, pz = (z: number) => (z + HZ) * PX;
  let seed = 7 + h.index; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const room of h.rooms) {
    const x = px(room.x0), z = pz(room.z0), w = (room.x1 - room.x0) * PX, d = (room.z1 - room.z0) * PX;
    c.save(); c.beginPath(); c.rect(x, z, w, d); c.clip(); c.fillStyle = room.floor; c.fillRect(x, z, w, d); c.lineWidth = 3;
    if (room.pattern === 'tiles' || room.pattern === 'smalltiles' || room.pattern === 'check') { const tile = room.pattern === 'tiles' ? 40 : room.pattern === 'check' ? 52 : 26; c.fillStyle = room.pattern === 'tiles' ? 'rgba(255,170,60,.3)' : room.pattern === 'check' ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.55)'; for (let i = 0; i * tile < w; i++) for (let j = 0; j * tile < d; j++) if ((i + j) % 2) c.fillRect(x + i * tile, z + j * tile, tile, tile); }
    else if (room.pattern === 'grass') { c.strokeStyle = 'rgba(40,140,60,.5)'; for (let i = 0; i < w * d / 420; i++) { const gx = x + random() * w, gz = z + random() * d; c.beginPath(); c.moveTo(gx, gz); c.lineTo(gx + 3, gz - 9); c.stroke(); } }
    else if (room.pattern === 'dots') { for (let i = 0; i < w * d / 1500; i++) { c.fillStyle = [CORAL, SKY, LIME, GRAPE][i % 4]; c.globalAlpha = .35; c.beginPath(); c.arc(x + random() * w, z + random() * d, 7, 0, Math.PI * 2); c.fill(); } c.globalAlpha = 1; }
    else if (room.pattern === 'flags' || room.pattern === 'cobbles') {
      // Stone: big flags in broken courses, or a scatter of round cobbles.
      c.strokeStyle = 'rgba(120,100,70,.3)'; c.fillStyle = 'rgba(255,255,255,.3)';
      if (room.pattern === 'cobbles') for (let i = 0; i < w * d / 900; i++) { c.beginPath(); c.ellipse(x + random() * w, z + random() * d, 13, 10, random() * 3, 0, Math.PI * 2); c.fill(); c.stroke(); }
      else for (let row = 0; row * 46 < d; row++) for (let at = -random() * 60; at < w; ) { const wide = 50 + random() * 50; c.strokeRect(x + at, z + row * 46, wide, 46); if (random() < .3) c.fillRect(x + at, z + row * 46, wide, 46); at += wide; }
    }
    else if (room.pattern === 'diamonds') {
      const tile = 35;
      c.fillStyle = '#fff6db90';
      for (let xx = 0; xx <= w + tile; xx += 2 * tile) for (let zz = 0; zz <= d + tile; zz += 2 * tile) {
        c.save(); c.translate(x + xx, z + zz); c.rotate(Math.PI / 4);
        c.fillRect(-24, -24, 48, 48);
        c.fillStyle = '#8d4a3f77'; c.fillRect(-4, -4, 8, 8); c.restore();
      }
    }
    // Planks, and a runner's boards.
    else { c.strokeStyle = 'rgba(150,80,20,.25)'; for (let row = 0; row * 40 < d; row++) { c.beginPath(); c.moveTo(x, z + row * 40); c.lineTo(x + w, z + row * 40); c.stroke(); for (let at = row % 2 * 90 + 40; at < w; at += 180) { c.beginPath(); c.moveTo(x + at, z + row * 40); c.lineTo(x + at, z + row * 40 + 40); c.stroke(); } } }
    const daylight = c.createLinearGradient(x, z, x + w, z + d);
    daylight.addColorStop(0, '#fff0bd47'); daylight.addColorStop(.52, '#fffbe800'); daylight.addColorStop(1, '#59406648');
    c.fillStyle = daylight; c.fillRect(x, z, w, d); c.restore();
  }
  for (const [shape, x, z, rx, rz, fill] of RUGS[h.id] ?? []) {
    c.fillStyle = fill; c.strokeStyle = shape === 'rect' ? SUN : CREAM; c.lineWidth = shape === 'stone' ? 0 : 6; c.beginPath();
    if (shape === 'rect') { c.rect(px(x - rx), pz(z - rz), rx * 2 * PX, rz * 2 * PX); c.fill(); c.strokeRect(px(x - rx) + 10, pz(z - rz) + 10, rx * 2 * PX - 20, rz * 2 * PX - 20); }
    else { c.ellipse(px(x), pz(z), rx * PX, rz * PX, shape === 'stone' ? .4 : 0, 0, Math.PI * 2); c.fill(); if (shape === 'oval') { c.beginPath(); c.ellipse(px(x), pz(z), rx * PX * .82, rz * PX * .78, 0, 0, Math.PI * 2); c.stroke(); } }
    if (shape !== 'stone') {
      c.save(); c.translate(px(x), pz(z)); c.scale(rx * PX, rz * PX);
      c.fillStyle = '#fff3cd99';
      for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.beginPath(); c.ellipse(.32, 0, .21, .078, 0, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
  }
  // Bake contact and cast shadows into the floor once. Only static architecture belongs here.
  for (const b of [...h.walls, ...h.furniture]) {
    const x = px(b.x0), z = pz(b.z0), w = (b.x1 - b.x0) * PX, d = (b.z1 - b.z0) * PX;
    c.save(); c.fillStyle = b.y0 ? '#3d25472b' : '#39204552'; c.shadowColor = '#361434ad'; c.shadowBlur = b.y0 ? 23 : 12;
    c.shadowOffsetX = -b.y1 * 35; c.shadowOffsetY = -b.y1 * 46;
    c.beginPath(); c.roundRect(x, z, w, d, 4); c.fill(); c.restore();
  }
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4; return texture;
}
