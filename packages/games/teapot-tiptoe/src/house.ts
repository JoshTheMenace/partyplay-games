/**
 * The dollhouse in 3D, built in code and shared by the glasses, the TV mirror and the phones' third-person view. Budget:
 * the building is three draw calls (floor, walls, furniture); props, mice, crumbs, dust, doors and confetti are instanced;
 * one spotlight is the gaze. No shadows, no files. Collision and sight use the plain boxes in model.ts.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, RingGeometry, SphereGeometry, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import { forward } from '../../../party-xr/src/pose';
import { CRUMB, DOOR, DOORS, FURNITURE, GADGETS, GAZE, HOLES, HX, HZ, ROOMS, THICK, WALL, WALLS, gazeSpot, roomAt, type Fx, type Head, type MouseView, type PropView, type Suspect } from './model';

export const CREAM = '#fff6e5', CORAL = '#ff5748', LIME = '#78d955', SKY = '#28c6e7', SUN = '#ffd24a', GRAPE = '#b58aff', INK = '#0b1030';
/** Mice and props are drawn larger than life so they read at arm's length, in the TV mirror and on a phone. */
const MOUSE = 1.6, PROP = 1.3, PX = 250;
const paint = (geometry: BufferGeometry, color: string) => { const c = new Color(color), data = new Float32Array(geometry.attributes.position.count * 3); for (let i = 0; i < data.length; i += 3) data.set([c.r, c.g, c.b], i); return geometry.setAttribute('color', new BufferAttribute(data, 3)); };
const slab = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: string) => paint(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color);
const ball = (radius: number, x: number, y: number, z: number, color: string, sx = 1, sy = 1, sz = 1) => paint(new SphereGeometry(radius, 10, 8).scale(sx, sy, sz).translate(x, y, z), color);
const post = (top: number, bottom: number, height: number, x: number, y: number, z: number, color: string, sides = 12) => paint(new CylinderGeometry(top, bottom, height, sides).translate(x, y + height / 2, z), color);
function merge(scope: ResourceScope, parts: BufferGeometry[]) { const merged = scope.own(mergeGeometries(parts)); for (const part of parts) part.dispose(); return merged; }
const lighter = (color: string, by = .35) => `#${new Color(color).lerp(new Color('#ffffff'), by).getHexString()}`;

/** Every piece of furniture as boxes, cylinders and spheres in one geometry. */
function furniture(): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const b of FURNITURE) {
    const tone = b.tone, pale = lighter(tone), w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const box = (y0 = 0, y1 = b.y1, color = tone, inset = 0) => slab(b.x0 + inset, b.z0 + inset, b.x1 - inset, b.z1 - inset, y0, y1, color);
    // Legs up to mouse height: mice fit under, and the seeker has to get low (or rattle it) to find them.
    const legs = (color = pale) => { for (const x of [b.x0 + .012, b.x1 - .024]) for (const z of [b.z0 + .012, b.z1 - .024]) parts.push(slab(x, z, x + .012, z + .012, 0, b.y0, color)); };
    switch (b.kind) {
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
        for (let shelf = 0; shelf < 3; shelf++) for (let book = 0; book < 9; book++) { const z = b.z0 + .02 + book * (d - .04) / 9, tall = .055 + (book * 7 + shelf * 3) % 4 * .006; parts.push(slab(b.x1 - .004, z, b.x1 + .006, z + (d - .04) / 9 - .006, .03 + shelf * .09, .03 + shelf * .09 + tall, [CORAL, SUN, LIME, SKY, CREAM][(book + shelf * 2) % 5])); } break;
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
      case 'clock': parts.push(box(), paint(new CylinderGeometry(.04, .04, .006, 16).rotateX(Math.PI / 2).translate(cx, b.y1 - .07, b.z1 + .003), CREAM), slab(cx - .004, b.z1 + .006, cx + .004, b.z1 + .008, b.y1 - .07, b.y1 - .04, INK), paint(new ConeGeometry(.095, .06, 4).rotateY(Math.PI / 4).translate(cx, b.y1 + .03, cz), CORAL)); break;
      case 'planter': parts.push(box(0, b.y1), ball(.07, cx, b.y1 + .04, cz, '#3fbf5a', 1, .9, 1), ball(.026, cx + .03, b.y1 + .1, cz + .01, CORAL), ball(.022, cx - .035, b.y1 + .085, cz - .02, SUN)); break;
      case 'stand': parts.push(post(.04, .046, .012, cx, 0, cz, tone), post(.008, .008, b.y1 + .17, cx, 0, cz, tone, 6), ball(.034, cx + .03, b.y1 + .12, cz, CORAL, 1, .7, 1), ball(.028, cx - .03, b.y1 + .07, cz, SUN, 1, .7, 1)); break;
      case 'bath': parts.push(box(), slab(b.x0 + .03, b.z0 + .03, b.x1 - .03, b.z1 - .03, b.y1 - .02, b.y1 + .002, '#7fdcf5'), post(.008, .008, .05, b.x0 + .05, b.y1, cz, '#c9d6e8', 6)); break;
      case 'toilet': parts.push(slab(b.x0, b.z0 + .02, b.x0 + .06, b.z1 - .02, 0, b.y1 + .06, tone), post(.065, .05, b.y1 - .02, cx + .025, 0, cz, tone, 12), post(.07, .07, .012, cx + .025, b.y1 - .02, cz, SKY, 12)); break;
      case 'shelf': parts.push(box()); for (const [i, color] of [CORAL, SUN, SKY].entries()) parts.push(slab(b.x0 + .02, b.z0 + .05 + i * .1, b.x1 - .02, b.z0 + .11 + i * .1, b.y1, b.y1 + .05, color)); break;
      case 'jack': parts.push(box(), post(.008, .008, .05, cx, b.y1, cz, CREAM, 6), ball(.032, cx, b.y1 + .075, cz, SUN), paint(new ConeGeometry(.024, .05, 8).translate(cx, b.y1 + .125, cz), CORAL)); break;
      case 'hedge': parts.push(box(0, b.y1 - .04, tone, .01)); for (let i = 0; i < 4; i++) parts.push(ball(.085, cx, b.y1 - .05, b.z0 + .08 + i * (d - .16) / 3, i % 2 ? '#63d67a' : tone, .85, .75, 1)); break;
      case 'birdbath': parts.push(post(.03, .045, b.y1 - .02, cx, 0, cz, tone, 10), post(.07, .04, .02, cx, b.y1 - .02, cz, tone, 14), post(.058, .058, .003, cx, b.y1, cz, '#7fdcf5', 14)); break;
      default: parts.push(box());
    }
  }
  // The gadgets that are not furniture themselves: kettle, gramophone, alarm clock, tap.
  const [kettle, horn, alarm, , tap] = GADGETS.map(gadget => gadget.at);
  parts.push(ball(.036, kettle[0], kettle[1] + .03, kettle[2], CORAL, 1, .85, 1), ball(.01, kettle[0], kettle[1] + .066, kettle[2], CREAM), paint(new CylinderGeometry(.006, .01, .045, 8).rotateZ(-.9).translate(kettle[0] + .042, kettle[1] + .04, kettle[2]), CORAL));
  parts.push(slab(horn[0] - .045, horn[2] - .04, horn[0] + .045, horn[2] + .04, horn[1], horn[1] + .025, GRAPE), post(.03, .03, .004, horn[0], horn[1] + .025, horn[2], INK), paint(new ConeGeometry(.055, .09, 12, 1, true).rotateX(-2.1).translate(horn[0], horn[1] + .1, horn[2] + .03), SUN));
  parts.push(paint(new CylinderGeometry(.032, .032, .02, 14).rotateX(Math.PI / 2).translate(alarm[0], alarm[1] + .036, alarm[2]), CREAM), paint(new TorusGeometry(.032, .006, 6, 14).translate(alarm[0], alarm[1] + .036, alarm[2]), CORAL), ball(.013, alarm[0] - .022, alarm[1] + .074, alarm[2], SUN), ball(.013, alarm[0] + .022, alarm[1] + .074, alarm[2], SUN));
  parts.push(post(.008, .008, .05, tap[0], tap[1], tap[2], '#c9d6e8', 6), slab(tap[0] - .05, tap[2] - .007, tap[0] + .006, tap[2] + .007, tap[1] + .045, tap[1] + .058, '#c9d6e8'));
  return parts;
}
/** Walls in short lengths, each face in the colour of the room it looks into, with a cream cap; the garden gets a picket fence. */
function walls(): BufferGeometry[] {
  const parts: BufferGeometry[] = [slab(-HX - .06, -HZ - .06, HX + .06, HZ + .06, -.04, -.002, SUN)], half = THICK / 2;
  for (const b of WALLS) {
    const alongX = b.x1 - b.x0 > b.z1 - b.z0, from = alongX ? b.x0 : b.z0, to = alongX ? b.x1 : b.z1, at = alongX ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2, pieces = Math.max(1, Math.round((to - from) / .21)), fence = b.kind === 'fence';
    const span = (a: number, c: number, lo: number, hi: number, y0: number, y1: number, color: string) => alongX ? slab(a, lo, c, hi, y0, y1, color) : slab(lo, a, hi, c, y0, y1, color);
    for (let i = 0; i < pieces; i++) {
      const a = from + (to - from) * i / pieces, c = from + (to - from) * (i + 1) / pieces, mid = (a + c) / 2, rooms = [-1, 1].map(side => alongX ? roomAt(mid, at + side * .06) : roomAt(at + side * .06, mid));
      if (fence) { parts.push(span(a + .012, c - .012, at - .008, at + .008, .025, .04, CREAM), span(a + .012, c - .012, at - .008, at + .008, .06, .075, CREAM), span(a, a + .024, at - .012, at + .012, 0, b.y1 + .012, CREAM)); continue; }
      rooms.forEach((room, side) => parts.push(span(a, c, at + (side ? 0 : -half), at + (side ? half : 0), 0, b.y1 - .012, room < 0 ? '#ffb86b' : ROOMS[room].wall)));
      parts.push(span(a, c, at - half - .005, at + half + .005, b.y1 - .012, b.y1, CREAM));
      // A window in every third length of an outside wall.
      if (rooms.includes(-1) && i % 3 === 1) parts.push(span(a + .03, c - .03, at - half - .004, at + half + .004, .1, .2, '#7fdcf5'), span(mid - .004, mid + .004, at - half - .006, at + half + .006, .1, .2, CREAM));
    }
  }
  // An arch around each mouse hole, on the room's side of its wall.
  for (const hole of HOLES) for (const [geometry, color, out] of [[new SphereGeometry(.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, .05), INK, half + .003], [new TorusGeometry(.053, .01, 6, 14, Math.PI), CRUMB, half + .005]] as const) parts.push(paint(geometry.rotateY(Math.atan2(hole.nx, hole.nz)).translate(hole.x + hole.nx * out, 0, hole.z + hole.nz * out), color));
  return parts;
}
const PROPS: (() => BufferGeometry[])[] = [
  // Teapot.
  () => [ball(.03, 0, .028, 0, CREAM, 1, .82, 1), post(.031, .031, .007, 0, .024, 0, CORAL, 14), post(.017, .02, .008, 0, .05, 0, CORAL), ball(.007, 0, .063, 0, CORAL), paint(new CylinderGeometry(.005, .009, .04, 8).rotateZ(-.9).translate(.038, .036, 0), CREAM), paint(new TorusGeometry(.015, .0045, 6, 10, Math.PI).rotateZ(Math.PI / 2).translate(-.028, .03, 0), CREAM)],
  // A stack of books.
  () => [[.072, .052, LIME, .1], [.064, .046, SKY, -.22], [.056, .042, CORAL, .3], [.046, .034, GRAPE, -.1]].flatMap(([w, d, tone, turn], i) => [paint(new BoxGeometry(w as number, .014, d as number).rotateY(turn as number).translate(0, .007 + i * .015, 0), tone as string), paint(new BoxGeometry(w as number - .008, .009, d as number + .002).rotateY(turn as number).translate(.003, .007 + i * .015, 0), CREAM)]),
  // A plant.
  () => [post(.026, .018, .036, 0, 0, 0, '#ffa24a', 10), post(.028, .028, .006, 0, .034, 0, CREAM, 10), ...Array.from({ length: 6 }, (_, leaf) => paint(new SphereGeometry(.014, 6, 5).scale(.75, 2.3, .3).rotateX(leaf ? .6 : 0).translate(0, leaf ? .058 : .07, leaf ? .016 : 0).rotateY(leaf * Math.PI * .4), leaf % 2 ? LIME : '#a5ef6b'))],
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
];
/** A mouse facing +Z. White takes the player's colour through the instance colour. */
const mouse = () => [ball(.02, 0, .019, -.004, '#ffffff', 1, .9, 1.45), ball(.014, 0, .022, .027, '#ffffff'), ball(.0045, 0, .019, .041, '#ff9ab0'), ball(.01, .012, .036, .022, '#ffd2dc', 1, 1, .35), ball(.01, -.012, .036, .022, '#ffd2dc', 1, 1, .35),
  ball(.0036, .0065, .027, .037, '#101010'), ball(.0036, -.0065, .027, .037, '#101010'), paint(new CylinderGeometry(.0018, .003, .04, 5).rotateX(1.1).translate(0, .016, -.046), '#ffd2dc')];

/** Each room's floor on one canvas: tiles, planks and rugs, a runner, a play mat, grass. North is the top edge. */
function floorTexture(scope: ResourceScope) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(HX * 2 * PX), height: Math.round(HZ * 2 * PX) }), c = canvas.getContext('2d')!, px = (x: number) => (x + HX) * PX, pz = (z: number) => (z + HZ) * PX;
  let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, oval = (x: number, z: number, rx: number, rz: number, fill: string, ring = CREAM) => { c.fillStyle = fill; c.beginPath(); c.ellipse(px(x), pz(z), rx * PX, rz * PX, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = ring; c.lineWidth = 6; c.beginPath(); c.ellipse(px(x), pz(z), rx * PX * .82, rz * PX * .78, 0, 0, Math.PI * 2); c.stroke(); };
  ROOMS.forEach((room, index) => {
    const x = px(room.x0), z = pz(room.z0), w = (room.x1 - room.x0) * PX, d = (room.z1 - room.z0) * PX;
    c.save(); c.beginPath(); c.rect(x, z, w, d); c.clip(); c.fillStyle = room.floor; c.fillRect(x, z, w, d); c.lineWidth = 3;
    if (index === 0 || index === 4) { const tile = index ? 26 : 40; c.fillStyle = index ? 'rgba(255,255,255,.55)' : 'rgba(255,170,60,.3)'; for (let i = 0; i * tile < w; i++) for (let j = 0; j * tile < d; j++) if ((i + j) % 2) c.fillRect(x + i * tile, z + j * tile, tile, tile); }
    else if (index === 6) { c.strokeStyle = 'rgba(40,140,60,.5)'; for (let i = 0; i < 260; i++) { const gx = x + random() * w, gz = z + random() * d; c.beginPath(); c.moveTo(gx, gz); c.lineTo(gx + 3, gz - 9); c.stroke(); } c.fillStyle = '#e8dcc0'; for (const [sx, sz] of [[1.3, .36], [1.45, .56], [1.5, .78], [1.44, 1], [1.5, 1.22], [1.5, 1.4]]) { c.beginPath(); c.ellipse(px(sx), pz(sz), 22, 16, .4, 0, Math.PI * 2); c.fill(); } }
    else if (index === 5) { for (let i = 0; i < 70; i++) { c.fillStyle = [CORAL, SKY, LIME, GRAPE][i % 4]; c.globalAlpha = .35; c.beginPath(); c.arc(x + random() * w, z + random() * d, 7, 0, Math.PI * 2); c.fill(); } c.globalAlpha = 1; oval(-.25, .95, .34, .2, '#7fdcf5'); }
    else { c.strokeStyle = 'rgba(150,80,20,.25)'; for (let row = 0; row * 40 < d; row++) { c.beginPath(); c.moveTo(x, z + row * 40); c.lineTo(x + w, z + row * 40); c.stroke(); for (let at = row % 2 * 90 + 40; at < w; at += 180) { c.beginPath(); c.moveTo(x + at, z + row * 40); c.lineTo(x + at, z + row * 40 + 40); c.stroke(); } }
      if (index === 1) oval(-.1, -.9, .46, .3, '#ff8f7d'); if (index === 2) oval(1.42, -.62, .3, .2, GRAPE);
      if (index === 3) { c.fillStyle = CORAL; c.fillRect(x + 30, z + 38, w - 60, d - 76); c.strokeStyle = SUN; c.lineWidth = 5; c.strokeRect(x + 40, z + 47, w - 80, d - 94); } }
    c.restore();
  });
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4; return texture;
}

/** What to draw this frame. The glasses and the TV pass what the seeker's view lists; a phone passes everything its player knows. */
export type Draw = {
  props: readonly PropView[]; mice: readonly MouseView[]; crumbs: readonly { x: number; z: number }[]; dust: readonly { x: number; z: number; age: number }[];
  /** Player colours by slot. `me`: the slot of this phone's own mouse. `rings`: a coloured ring under every mouse, so a hider knows a friend's disguise. */
  colors: readonly string[]; me?: number; rings?: boolean;
};
export type House = ReturnType<typeof buildHouse>;
export function buildHouse(scope: ResourceScope, options: { cut?: boolean } = {}) {
  const group = new Group(), life = new Group(), cut = { at: { value: new Vector3(0, 0, -1) }, r: { value: 0 } };
  // On a phone, whatever stands between the camera and the player's own mouse is cut away: a dithered hole around the mouse on screen, through anything nearer than it.
  const lit = (more = {}) => {
    const material = scope.own(new MeshLambertMaterial({ vertexColors: true, ...more }));
    if (options.cut) material.onBeforeCompile = shader => { shader.uniforms.cutAt = cut.at; shader.uniforms.cutR = cut.r; shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 cutAt; uniform float cutR;\nvoid main() {\n\tif (vViewPosition.z < cutAt.z && distance(gl_FragCoord.xy, cutAt.xy) < cutR * (.8 + .2 * fract(dot(floor(gl_FragCoord.xy), vec2(.5, .25))))) discard;'); };
    return material;
  };
  const solid = lit(), open = lit({ side: DoubleSide }), tinted = scope.own(new MeshLambertMaterial({ vertexColors: true }));
  const floor = new Mesh(scope.own(new PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2)), scope.own(new MeshLambertMaterial({ map: floorTexture(scope) })));
  group.add(floor, new Mesh(merge(scope, walls()), solid), new Mesh(merge(scope, furniture()), open), life);
  const pool = <T extends BufferGeometry>(geometry: T, count: number, material: MeshLambertMaterial | MeshBasicMaterial = tinted) => { const mesh = new InstancedMesh(geometry, material, count); mesh.count = 0; mesh.frustumCulled = false; life.add(mesh); scope.defer(() => mesh.dispose()); return mesh; };
  const flat = (color: string, more = {}) => scope.own(new MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, ...more })), ringShape = scope.own(new RingGeometry(.78, 1, 32).rotateX(-Math.PI / 2));
  const props = PROPS.map(build => pool(merge(scope, build()), 30, open)), mice = pool(merge(scope, mouse()), 14), crumbs = pool(scope.own(paint(new CylinderGeometry(.016, .016, .014, 3), CRUMB)), 24);
  const dust = pool(scope.own(paint(new SphereGeometry(.02, 7, 5), '#efe3cc')), 96), confetti = pool(scope.own(paint(new BoxGeometry(.012, .012, .003), '#ffffff')), 72), rings = pool(ringShape, 14, flat('#ffffff', { opacity: .9 }));
  // A door in every doorway, hinged on one jamb and standing open; a mouse that runs through sets it swinging.
  const doors = pool(scope.own(paint(new BoxGeometry(DOOR - .02, .19, .012).translate((DOOR - .02) / 2, .1, 0), '#ffffff')), DOORS.length), swings = DOORS.map(() => -1e9);
  // The dust sheet over the house while the mice hide, with the countdown on it.
  const sheetCanvas = Object.assign(document.createElement('canvas'), { width: 512, height: 366 }), sheetTexture = scope.own(new CanvasTexture(sheetCanvas)); sheetTexture.colorSpace = SRGBColorSpace;
  const sheet = new Mesh(scope.own(new BoxGeometry(HX * 2 + .12, WALL + .08, HZ * 2 + .12).translate(0, (WALL + .08) / 2, 0)), scope.own(new MeshLambertMaterial({ map: sheetTexture }))); let sheetShows = ''; sheet.visible = false;
  const drawSheet = (text: string) => {
    if (text === sheetShows) return; sheetShows = text; const c = sheetCanvas.getContext('2d')!;
    c.fillStyle = SUN; c.fillRect(0, 0, 512, 366); c.fillStyle = '#ffe89a'; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(32 + i % 8 * 64, 30 + Math.floor(i / 8) * 76, 14, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = INK; c.font = '900 210px "Lilita One", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 196); sheetTexture.needsUpdate = true;
  };
  // Light: an even wash so nothing is dark on see-through glasses, and the gaze as a spotlight from the seeker's head.
  const wash = new HemisphereLight('#ffffff', '#ffe2c4', 1.7), sun = new DirectionalLight('#ffffff', .9), gaze = new SpotLight('#fff3c4', 0, 0, GAZE.near, .35, 0); sun.position.set(.5, 1.2, .7);
  group.add(sheet, wash, sun, gaze, gaze.target);
  // Markers: the ring under the aimed suspect, the hand on the floor, the pool of the gaze, ripples, and "!" and "♪" over mice and gadgets.
  const over = { depthTest: false }, aimRing = new Mesh(ringShape, flat(LIME, over)), grab = new Mesh(scope.own(new RingGeometry(.25, 1, 4, 1).rotateX(-Math.PI / 2)), flat(SKY, over)), poolRing = new Mesh(scope.own(new RingGeometry(.93, 1, 48).rotateX(-Math.PI / 2)), flat(SUN, { opacity: .8 }));
  const ripples = Array.from({ length: 8 }, () => { const mesh = new Mesh(ringShape, flat(CREAM, over)); mesh.renderOrder = 19; mesh.visible = false; return { mesh, from: 0, to: 0, born: -1e9, ms: 1 }; });
  const badge = (text: string, fill: string) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), c = canvas.getContext('2d')!;
    c.fillStyle = fill; c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill(); c.fillStyle = fill === SUN ? INK : CREAM; c.font = '900 46px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 32, 35);
    const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace; const material = scope.own(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, toneMapped: false }));
    return Array.from({ length: 4 }, () => { const sprite = new Sprite(material); sprite.renderOrder = 21; sprite.visible = false; return sprite; });
  };
  const bangs = badge('!', CORAL), notes = badge('♪', SUN).map(sprite => ({ sprite, born: -1e9 }));
  for (const mesh of [aimRing, grab, poolRing]) { mesh.renderOrder = 20; mesh.visible = false; }
  group.add(aimRing, grab, poolRing, ...ripples.map(ripple => ripple.mesh), ...bangs, ...notes.map(note => note.sprite));
  // Where the house would stand, while the wearer is choosing a spot.
  const outline = new Mesh(merge(scope, [slab(-HX, -HZ, HX, -HZ + .05, 0, .012, LIME), slab(-HX, HZ - .05, HX, HZ, 0, .012, LIME), slab(-HX, -HZ, -HX + .05, HZ, 0, .012, LIME), slab(HX - .05, -HZ, HX, HZ, 0, .012, LIME), paint(new ConeGeometry(.2, .4, 3).rotateX(-Math.PI / 2).translate(0, .006, -.4).scale(1, .08, 1), CREAM)]), scope.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))); outline.visible = false; group.add(outline);
  scope.defer(() => group.removeFromParent());

  const dummy = new Object3D(), tint = new Color(), smooth = new Map<number, { x: number; z: number; turn: number; pace: number; seen: number }>(), bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; tone: string; spin: number }[] = [];
  let lastFx = -1, frameNo = 0;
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
  const ripple = (x: number, z: number, from: number, to: number, ms: number, color: string, now: number) => { const free = ripples.reduce((a, b) => a.born < b.born ? a : b); Object.assign(free, { from, to, born: now, ms }); free.mesh.position.set(x, .012, z); (free.mesh.material as MeshBasicMaterial).color.set(color); };
  const burst = (x: number, z: number, tones: string[], count: number, now: number) => { for (let i = 0; i < count; i++) { const turn = Math.random() * Math.PI * 2, out = .15 + Math.random() * .5; bits.push({ x, y: .05, z, vx: Math.cos(turn) * out, vy: .7 + Math.random() * .8, vz: Math.sin(turn) * out, born: now, tone: tones[i % tones.length], spin: Math.random() * 6 }); } if (bits.length > 72) bits.splice(0, bits.length - 72); };

  return {
    group, cut,
    /** See-through glasses add light to the real room: keep the wash up. */
    set additive(on: boolean) { wash.intensity = on ? 2.1 : 1.7; },
    placing(on: boolean) { outline.visible = on; floor.visible = life.visible = !on; },
    /** Where a mouse is drawn right now (smoothed), for a camera to follow. */
    where: (slot: number) => smooth.get(8000 + slot) ?? null,
    /** The dust sheet with the hide's countdown, or null for the house. */
    sheet(text: string | null) { sheet.visible = text !== null; life.visible = text === null; if (text !== null) drawSheet(text); },
    draw(d: Draw, nowMs: number, dt: number) {
      frameNo++; for (const mesh of [...props, mice, crumbs, dust, rings, doors]) mesh.count = 0; let bang = 0;
      for (const prop of d.props) { const at = prop.id ? glide(prop.id, prop.x, prop.z, prop.turn, dt) : prop; put(props[prop.kind] ?? props[0], at.x, 0, at.z, prop.turn, PROP); }
      for (const item of d.mice) {
        const at = glide(8000 + item.slot, item.x, item.z, item.heading, dt), color = d.colors[item.slot] ?? '#ffffff', mine = item.slot === d.me, hop = item.caught ? 0 : Math.abs(Math.sin(nowMs / 70 + item.slot)) * Math.min(.012, at.pace * .05);
        // Its disguise, or the mouse: flat on its back when caught.
        if (item.kind >= 0 && !item.caught) put(props[item.kind] ?? props[0], at.x, 0, at.z, at.turn, PROP * (mine ? 1 + Math.sin(nowMs / 160) * .03 : 1));
        else put(mice, at.x, item.caught ? .062 : hop, at.z, at.turn, MOUSE, item.caught ? lighter(color, .55) : color, MOUSE, item.caught ? Math.PI : 0);
        if (item.carry) put(crumbs, at.x, .085 + hop, at.z, nowMs / 300, 1.2);
        if (d.rings && !item.caught) put(rings, at.x, .006, at.z, 0, mine ? .075 : .052, color, 1);
        if (item.exposed && bang < bangs.length) { const sprite = bangs[bang++]; sprite.visible = true; sprite.position.set(at.x, .2, at.z); sprite.scale.setScalar(.085 + Math.sin(nowMs / 60) * .012); }
      }
      for (; bang < bangs.length; bang++) bangs[bang].visible = false;
      for (const [key, at] of smooth) if (at.seen !== frameNo) smooth.delete(key);
      for (const crumb of d.crumbs) put(crumbs, crumb.x, .012 + Math.sin(nowMs / 400 + crumb.x * 9) * .004, crumb.z, nowMs / 700 + crumb.z * 5, 1.25);
      // A puff swells, drifts up and thins out over its four and a half seconds.
      for (const puff of d.dust) put(dust, puff.x, .014 + puff.age * .012, puff.z, puff.x * 40, (.7 + puff.age * .35) * Math.max(.15, 1 - puff.age / 4.6));
      DOORS.forEach((door, i) => {
        const since = (nowMs - swings[i]) / 1000, swing = since < 2.4 ? Math.exp(-since / .6) * Math.sin(since * 9) * .9 : 0, hinge = door.c - DOOR / 2 + .01;
        put(doors, door.along === 'x' ? hinge : door.at, 0, door.along === 'x' ? door.at : hinge, (door.along === 'x' ? 0 : -Math.PI / 2) + 1.2 + swing, 1, [CORAL, SKY, SUN, LIME, GRAPE][i % 5]);
      });
      const live = bits.filter(bit => nowMs - bit.born < 1400); bits.length = 0; bits.push(...live); confetti.count = 0;
      for (const bit of bits) { const t = (nowMs - bit.born) / 1000; put(confetti, bit.x + bit.vx * t, Math.max(.008, bit.y + bit.vy * t - 2.2 * t * t), bit.z + bit.vz * t, bit.spin + t * 9, 1.5, bit.tone, 1.5, t * 7); }
      for (const mesh of [...props, mice, crumbs, dust, rings, doors, confetti]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
      for (const item of ripples) { const t = (nowMs - item.born) / item.ms; item.mesh.visible = t >= 0 && t < 1; if (item.mesh.visible) { item.mesh.scale.setScalar(item.from + (item.to - item.from) * (1 - (1 - t) ** 2)); (item.mesh.material as MeshBasicMaterial).opacity = 1 - t; } }
      for (const note of notes) { const t = (nowMs - note.born) / 1500; note.sprite.visible = t >= 0 && t < 1; if (note.sprite.visible) { note.sprite.position.y += dt * .12; note.sprite.scale.setScalar(.1 * (1 - t * .4)); note.sprite.material.opacity = 1; } }
    },
    /** Play each event once: ripples, confetti, a swinging door, a gadget going off. `heard` gets the ones worth a sound. */
    effects(fx: readonly Fx[], colors: readonly string[], nowMs: number, heard?: (item: Fx) => void) {
      if (lastFx < 0) { lastFx = fx.at(-1)?.n ?? 0; return; }
      for (const item of fx) {
        if (item.n <= lastFx) continue; lastFx = item.n; heard?.(item);
        if (item.t === 'squeak') { ripple(item.x, item.z, .04, .24 + (item.tier ?? 0) * .07, 1000, CREAM, nowMs); ripple(item.x, item.z, .02, .14, 700, SUN, nowMs); }
        else if (item.t === 'spot') ripple(item.x, item.z, .05, .3, 700, CORAL, nowMs);
        else if (item.t === 'catch') { burst(item.x, item.z, [colors[item.slot ?? 0] ?? CREAM, SUN, CREAM, LIME], 44, nowMs); ripple(item.x, item.z, .05, .4, 900, LIME, nowMs); }
        else if (item.t === 'miss') { burst(item.x, item.z, ['#c9c2b4', '#efe3cc'], 12, nowMs); ripple(item.x, item.z, .2, .05, 500, CORAL, nowMs); }
        else if (item.t === 'rattle') { burst(item.x, item.z, ['#efe3cc', CREAM], 18, nowMs); ripple(item.x, item.z, .1, .34, 600, item.tier ? LIME : CREAM, nowMs); }
        else if (item.t === 'door') { if (item.kind !== undefined) swings[item.kind] = nowMs; ripple(item.x, item.z, .04, .2, 700, CREAM, nowMs); }
        else if (item.t === 'home') ripple(item.x, item.z, .03, .16, 700, CRUMB, nowMs);
        else if (item.t === 'prank') { const gadget = GADGETS[item.kind ?? 0], note = notes.reduce((a, b) => a.born < b.born ? a : b); note.born = nowMs; note.sprite.position.set(gadget.at[0], gadget.at[1] + .1, gadget.at[2]); ripple(gadget.x, gadget.z, .04, .3, 900, SUN, nowMs); ripple(gadget.at[0], gadget.at[2], .03, .2, 600, CORAL, nowMs); }
      }
    },
    /** The gaze: a spotlight from the head, and the rim of its pool on the floor. */
    gaze(head: Head | null, bright = 1) {
      const spot = head && gazeSpot(head); gaze.intensity = spot ? 2.4 * bright : 0; poolRing.visible = !!spot; if (!head || !spot) return;
      const f = forward(head.q), far = Math.hypot(spot[0] - head.p[0], head.p[1], spot[1] - head.p[2]), wide = Math.min(GAZE.watch, Math.atan(GAZE.pool / far)), across = far * Math.tan(wide);
      gaze.position.set(...head.p); gaze.target.position.set(spot[0], 0, spot[1]); gaze.angle = Math.min(GAZE.near, Math.atan(GAZE.rim / far));
      // The pool is the cone cut by the floor: as wide as the cone across the gaze, longer along it the flatter the gaze.
      poolRing.position.set(spot[0], .008, spot[1]); poolRing.rotation.y = Math.atan2(f[0], f[2]); poolRing.scale.set(across, 1, Math.min(across * 3, across / Math.max(.2, -f[1])));
    },
    /** The ring under what a pinch would poke (`armed`: the pinch is down on it), and the hand on the floor a pinch would grab the house by. */
    aim(suspect: Suspect | null, armed = false) { aimRing.visible = !!suspect; if (suspect) { aimRing.position.set(suspect.x, suspect.r ? suspect.tall / 2 + .004 : .01, suspect.z); aimRing.scale.setScalar((suspect.r ? suspect.r + .05 : .07) * (armed ? .8 : 1)); (aimRing.material as MeshBasicMaterial).color.set(armed ? SUN : LIME); } },
    hand(at: readonly [number, number] | null, held = false) { grab.visible = !!at; if (at) { grab.position.set(at[0], .011, at[1]); grab.rotation.y = Math.PI / 4; grab.scale.setScalar(held ? .075 : .055); (grab.material as MeshBasicMaterial).color.set(held ? SUN : SKY); (grab.material as MeshBasicMaterial).opacity = held ? .95 : .6; } },
  };
}
