/**
 * The things in the cabinet, modelled in code: each is a handful of primitives merged into one vertex-coloured geometry, so
 * a thing is one draw call and all of them share one material. Made for this game; nothing is downloaded.
 *
 * A recipe is written in rough metres with +Y up and its front toward +Z (the wearer). `M` is the look's paint, `D` and `L`
 * a darker and lighter shade of it, `A` a companion colour that goes with it. `fit` then stands the result on y = 0,
 * centres it, and scales it to the height the model says the thing has.
 */
import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Euler, LatheGeometry, Matrix4, Quaternion, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, THINGS } from '../model';

export type V3 = [number, number, number];
/** A primitive and its colour: a hex, or a tone name (`M`, `D`, `L`, `A`) the caller resolves. */
export type Part = [BufferGeometry, string];
const PI = Math.PI, M4 = new Matrix4(), E = new Euler(), Q = new Quaternion(), V = new Vector3(), S = new Vector3();
/** Scale, then turn, then move a primitive. */
export function at<G extends BufferGeometry>(geometry: G, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: number | V3 = 1): G {
  geometry.applyMatrix4(M4.compose(V.set(...p), Q.setFromEuler(E.set(...r)), typeof s === 'number' ? S.setScalar(s) : S.set(...s))); return geometry;
}
export const box = (w: number, h = w, d = w) => new BoxGeometry(w, h, d), cyl = (top: number, bottom: number, h: number, seg = 14) => new CylinderGeometry(top, bottom, h, seg);
export const ball = (r: number, seg = 12) => new SphereGeometry(r, seg, Math.max(6, Math.round(seg * .7))), dome = (r: number, seg = 14) => new SphereGeometry(r, seg, 7, 0, PI * 2, 0, PI / 2);
export const cone = (r: number, h: number, seg = 12) => new ConeGeometry(r, h, seg), ring = (R: number, r: number, arc = PI * 2) => new TorusGeometry(R, r, 8, Math.max(8, Math.round(18 * arc / (PI * 2))), arc);
export const lathe = (points: [number, number][], seg = 16) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), seg);
export const tri = (a: [number, number], b: [number, number], c: [number, number]) => new ShapeGeometry(new Shape().moveTo(...a).lineTo(...b).lineTo(...c).closePath());

export const GOLD = '#f2b53a', WOOD = '#a56a38', BARK = '#6b4226', INK = '#221c38', WHITE = '#fff6e5', LEAF = '#4fae4a', STEEL = '#c9d2de', RED = '#e2483d', ORANGE = '#ff9a3c', SKIN = '#f2c79b', PAPER = '#f4e4c1';
const around = (count: number, make: (angle: number, index: number) => Part): Part[] => Array.from({ length: count }, (_, index) => make(index / count * PI * 2, index));

const pair = (make: (side: number) => Part[]): Part[] => [...make(-1), ...make(1)];
const eyes = (x: number, y: number, z: number, r: number) => pair(side => [
  [at(ball(r, 10), [side * x, y, z]), WHITE],
  [at(ball(r * .56, 8), [side * x + r * .19, y - r * .13, z + r * .75]), INK],
  [at(ball(r * .16, 6), [side * x + r * .32, y + r * .11, z + r * 1.21]), '#ffffff'],
]);
const foot = (): Part[] => [[cyl(.048, .063, .02), BARK], [at(cyl(.055, .055, .006), [0, .012, 0]), GOLD], [at(cyl(.01, .018, .06), [0, .04, 0]), GOLD]];
const velvet = '#c01947', mint = '#84ffe1';
const RECIPES: Record<string, () => Part[]> = {
  fox: () => [
    [at(ball(.057), [0, .056, 0], [0, 0, 0], [.88, 1.16, 1]), 'M'], [at(ball(.034), [0, .054, .041], [0, 0, 0], [1, 1.28, .5]), WHITE],
    [at(ball(.072), [0, .134, .004], [0, 0, 0], [1.1, .77, .87]), 'M'],
    ...pair(d => [[at(cone(.036, .081, 4), [.049 * d, .181, 0], [0, .8, -.23 * d]), 'M'],
      [at(cone(.018, .042, 4), [.048 * d, .183, .016], [0, .8, -.23 * d]), '#ffafaa'],
      [at(ball(.034, 9), [.031 * d, .112, .039], [0, 0, .46 * d], [1.2, .53, .78]), WHITE],
      [at(ball(.018, 8), [.028 * d, .015, .034], [0, 0, 0], [1, .7, 1.3]), INK]]),
    ...eyes(.03, .14, .059, .011), [at(ball(.012, 8), [0, .113, .068]), INK],
    [at(ball(.033, 10), [.068, .059, -.031], [0, 0, -.83], [1, 2.2, 1]), 'D'], [at(cone(.021, .055), [.119, .108, -.031], [0, 0, -.75]), WHITE],
  ],
  acorn: () => [
    [lathe([[0, 0], [.04, .018], [.072, .065], [.08, .123], [0, .13]]), 'M'],
    [at(dome(.088), [0, .117, 0], [0, 0, 0], [1, .63, 1]), BARK],
    [at(ring(.081, .009), [0, .119, 0], [PI / 2, 0, 0]), WOOD],
    [at(cyl(.008, .015, .039), [.008, .188, 0], [0, 0, -.38]), BARK],
    [at(ball(.021), [.041, .182, 0], [0, 0, .51], [2, .57, 1]), LEAF],
    [at(ball(.011, 8), [-.039, .071, .059], [0, 0, -.35], [.7, 2, .68]), 'L'],
  ],
  flower: () => [
    [at(cyl(.049, .032, .062), [0, .031, 0]), '#c56751'], [at(cyl(.055, .055, .014), [0, .06, 0]), GOLD],
    [at(cyl(.008, .008, .125), [0, .115, 0]), LEAF],
    ...pair(d => [[at(ball(.022, 8), [.031 * d, .111, 0], [0, 0, d * .6], [1.9, .64, .75]), LEAF]]),
    ...around(10, a => [at(ball(.018, 9), [.051 * Math.sin(a), .195 + .051 * Math.cos(a), 0], [0, 0, -a], [1, 1.74, .6]), 'M']),
    [at(ball(.039), [0, .195, .008], [0, 0, 0], [1, 1, .46]), BARK],
    ...around(8, a => [at(ball(.004, 6), [.025 * Math.sin(a), .195 + .025 * Math.cos(a), .022]), GOLD]),
  ],
  snail: () => [
    [at(ball(.037), [0, .028, 0], [0, 0, 0], [2.77, .71, 1]), '#ffb971'],
    [at(ball(.072, 14), [-.027, .093, 0], [0, 0, 0], [1, 1, .86]), 'M'], [at(ring(.042, .01, PI * 1.77), [-.027, .093, .05]), 'L'],
    [at(ball(.017, 8), [-.027, .093, .058]), 'D'], [at(ball(.031), [.063, .067, .009], [0, 0, -.27], [1, 1.72, .9]), '#ffb971'],
    ...pair(d => [[at(cyl(.004, .006, .045, 7), [.074 + .014 * d, .12, .02], [0, 0, -.2 * d]), '#ffb971']]),
    ...eyes(.018, .144, .02, .014).map(([g, c]): Part => [g.translate(.074, 0, 0), c]),
  ],
  whale: () => [
    [at(ball(.081, 16), [-.017, .085, 0], [0, 0, 0], [1.22, .89, .93]), 'M'],
    [at(ball(.06), [-.017, .047, .026], [0, 0, 0], [1.41, .5, .82]), WHITE],
    ...eyes(.038, .09, .064, .013).map(([g, c]): Part => [g.translate(-.017, 0, 0), c]),
    [at(ball(.032), [.081, .092, -.024], [0, 0, -.63], [1, 1.8, .75]), 'M'],
    ...pair(d => [[at(ball(.028, 9), [.109 + d * .024, .142, -.028], [0, 0, d * .57], [1.3, .56, .64]), 'D']]),
    ...pair(d => [[at(ball(.011, 8), [-.018 + .015 * d, .17, -.014], [0, 0, -d * .55], [.67, 1.86, .67]), mint]]),
  ],
  lighthouse: () => [
    [at(cyl(.035, .064, .166), [0, .083, 0]), WHITE],
    [at(cyl(.054, .065, .053), [0, .026, 0]), 'M'], [at(cyl(.037, .046, .05), [0, .133, 0]), 'M'],
    [at(cyl(.056, .056, .012), [0, .163, 0]), INK], [at(cyl(.031, .031, .051), [0, .19, 0]), '#ffeb75'],
    ...around(6, a => [at(cyl(.003, .003, .048, 5), [.032 * Math.sin(a), .19, .032 * Math.cos(a)]), BARK]),
    [at(cone(.057, .045), [0, .23, 0]), 'M'], [at(ball(.008), [0, .256, 0]), GOLD], [at(box(.02, .04, .009), [0, .022, .06]), INK],
  ],
  pearl: () => [
    [at(ball(.092), [0, .025, 0], [0, 0, 0], [1, .24, .81]), 'D'],
    ...Array.from({ length: 7 }, (_, i): Part => {
      const a = (i - 3) * .3;
      return [at(ball(.03, 10), [.075 * Math.sin(a), .033 + .075 * Math.cos(a), -.042], [0, 0, -a], [1, 2.42, .65]), i % 2 ? 'L' : 'M'];
    }),
    [at(ball(.05, 14), [0, .077, .033]), '#fff2de'], [at(ball(.012), [-.018, .1, .072]), '#ffffff'],
  ],
  buoy: () => [
    [at(box(.11, .018, .048), [0, .009, 0]), BARK],
    [at(ring(.076, .025), [0, .1, 0]), 'M'], ...around(4, a => [at(ring(.076, .027, .47), [0, .1, 0], [0, 0, a - .235]), WHITE]),
    [at(ring(.108, .004), [0, .1, 0]), GOLD],
  ],
  planet: () => [
    ...foot(), [at(ball(.069, 16), [0, .13, 0]), 'M'], [at(cyl(.07, .069, .019), [0, .127, 0]), 'D'],
    [at(ring(.096, .009), [0, .13, 0], [1.12, -.46, 0]), GOLD], [at(ring(.11, .004), [0, .13, 0], [1.12, -.46, 0]), '#fff2b0'],
    [at(ball(.014, 8), [-.09, .2, 0]), 'A'],
  ],
  telescope: () => [
    ...pair(d => [[at(cyl(.009, .012, .15), [.035 * d, .067, 0], [0, 0, .48 * d]), WOOD]]),
    [at(cyl(.009, .012, .143), [0, .067, -.012], [.24, 0, 0]), BARK], [at(ball(.025), [0, .14, 0]), GOLD],
    [at(cyl(.041, .023, .16), [0, .173, .01], [.15, 0, -1.02]), 'M'],
    [at(cyl(.049, .049, .021), [.068, .215, .017], [.15, 0, -1.02]), GOLD],
    [at(cyl(.022, .022, .018), [-.066, .133, .003], [.15, 0, -1.02]), GOLD],
    [at(cyl(.014, .014, .029), [-.086, .12, 0], [.15, 0, -1.02]), INK],
  ],
  alien: () => [
    [at(ball(.052), [0, .064, 0]), 'D'], [at(ball(.085), [0, .149, 0], [0, 0, 0], [1, .74, .83]), 'M'],
    ...pair(d => [[at(ball(.023, 9), [.031 * d, .017, .014], [0, 0, 0], [1, .8, 1.52]), 'M'],
      [at(ball(.014, 9), [.069 * d, .063, 0], [0, 0, d * .4], [2, 1, 1]), 'M'],
      [at(cyl(.004, .006, .043, 6), [d * .044, .211, 0], [0, 0, -d * .4]), 'D'], [at(ball(.012, 8), [d * .052, .23, 0]), GOLD]]),
    ...eyes(.037, .151, .058, .026), [at(ball(.012, 8), [0, .119, .062], [0, 0, 0], [1, .6, .48]), INK],
    [at(ring(.05, .008), [0, .089, 0], [PI / 2, 0, 0]), GOLD],
  ],
  ufo: () => [
    ...around(3, a => [at(cyl(.008, .016, .05, 7), [.056 * Math.sin(a), .025, .056 * Math.cos(a)], [.45 * Math.cos(a), 0, -.45 * Math.sin(a)]), BARK]),
    [at(ball(.11, 16), [0, .076, 0], [0, 0, 0], [1, .34, 1]), 'M'], [at(ring(.104, .009), [0, .072, 0], [PI / 2, 0, 0]), 'D'],
    [at(dome(.057), [0, .098, 0]), mint], [at(ball(.011, 8), [-.021, .133, .037]), WHITE],
    ...around(10, a => [at(ball(.008, 7), [.111 * Math.sin(a), .075, .111 * Math.cos(a)]), '#ffdf6e']),
  ],
  tent: () => [
    [at(cyl(.09, .088, .116, 16), [0, .058, 0]), 'M'],
    ...around(8, a => [at(box(.029, .116, .005), [.087 * Math.sin(a), .058, .087 * Math.cos(a)], [0, a, 0]), WHITE]),
    [at(tri([-.046, .003], [.046, .003], [0, .108]), [0, 0, .092]), velvet],
    [at(cone(.11, .098, 16), [0, .162, 0]), 'M'], [at(cyl(.111, .111, .012, 16), [0, .112, 0]), GOLD],
    [at(cyl(.004, .004, .043, 6), [0, .22, 0]), GOLD], [at(tri([0, .244], [0, .213], [.06, .23])), '#ffce32'],
  ],
  popcorn: () => [
    [at(cyl(.084, .054, .15, 16), [0, .075, 0]), 'M'],
    ...around(8, a => [at(box(.021, .151, .005), [.069 * Math.sin(a), .075, .069 * Math.cos(a)], [.2 * Math.cos(a), a, 0]), WHITE]),
    [at(cyl(.086, .085, .015, 16), [0, .15, 0]), 'D'], [at(ball(.07), [0, .156, 0], [0, 0, 0], [1, .75, 1]), PAPER],
    ...around(10, (a, i) => [at(ball(.023, 8), [.061 * Math.sin(a), .171 + i % 3 * .008, .061 * Math.cos(a)]), i % 2 ? '#ffdf7b' : '#fff1be']),
    ...around(5, (a, i) => [at(ball(.025, 8), [.034 * Math.sin(a), .198 + i % 2 * .013, .034 * Math.cos(a)]), i % 2 ? '#ffdf7b' : WHITE]),
  ],
  bunny: () => [
    [at(ball(.058), [0, .069, 0]), 'M'], [at(ball(.067), [0, .139, .009], [0, 0, 0], [1, .88, .92]), 'M'],
    ...pair(d => [[at(ball(.023, 9), [.033 * d, .222, .005], [0, 0, -.21 * d], [1, 2.85, .86]), 'M'],
      [at(ball(.013, 8), [.033 * d, .225, .018], [0, 0, -.21 * d], [1, 3.78, .68]), '#ff7890'],
      [at(ball(.02, 8), [d * .028, .015, .034], [0, 0, 0], [1, .76, 1.72]), 'L'],
      [at(cone(.021, .031, 6), [.02 * d, .085, .055], [0, 0, PI / 2 * d]), velvet]]),
    ...eyes(.029, .145, .062, .012), [at(ball(.009, 8), [0, .127, .072]), '#ff8291'], [at(ball(.011, 8), [0, .085, .057]), GOLD],
  ],
  balloon: () => [
    [at(cyl(.033, .027, .046, 8), [0, .023, 0]), WOOD], [at(cyl(.037, .037, .009, 8), [0, .046, 0]), BARK],
    ...pair(d => [[at(cyl(.003, .003, .057, 6), [.022 * d, .067, 0], [0, 0, -.11 * d]), GOLD]]),
    ...around(8, (a, i) => [at(ball(.036, 10), [.044 * Math.sin(a), .174, .044 * Math.cos(a)], [.17 * Math.cos(a), 0, -.17 * Math.sin(a)], [1, 2.36, 1]), i % 2 ? 'M' : 'L']),
    [at(cyl(.072, .072, .013, 16), [0, .149, 0]), GOLD], [at(ball(.018), [0, .246, 0]), GOLD],
  ],
  teapot: () => [[lathe([[0, 0], [.07, 0], [.1, .05], [.105, .09], [.085, .135], [.045, .15], [0, .15]]), 'M'], [at(dome(.05), [0, .145, 0], [0, 0, 0], [1, .5, 1]), 'D'], [at(ball(.018), [0, .185, 0]), GOLD],
    [at(cyl(.013, .024, .13), [.125, .095, 0], [0, 0, -.95]), 'M'], [at(ring(.048, .012, PI), [-.098, .085, 0], [0, 0, PI / 2]), 'D'], [at(cyl(.103, .103, .012), [0, .075, 0]), 'A']],
  globe: () => [[cyl(.05, .062, .016), GOLD], [at(cyl(.008, .008, .05), [0, .03, 0]), GOLD], [at(ball(.078, 16), [0, .135, 0]), 'M'], [at(ring(.09, .006, PI * 1.1), [0, .135, 0], [0, PI / 2, -.75]), GOLD],
    [at(ball(.04), [-.02, .16, .055], [0, 0, 0], [1, .9, .45]), LEAF], [at(ball(.03), [.035, .11, .058], [0, 0, 0], [1, 1.2, .4]), LEAF], [at(ball(.025), [.02, .19, .03], [0, 0, 0], [1.3, .5, .8]), LEAF]],
  cactus: () => [[at(cyl(.062, .046, .07), [0, .035, 0]), 'M'], [at(cyl(.068, .068, .016), [0, .072, 0]), 'D'], [at(cyl(.036, .036, .12), [0, .14, 0]), LEAF], [at(ball(.036), [0, .2, 0]), LEAF],
    [at(cyl(.016, .016, .05), [-.05, .135, 0], [0, 0, PI / 2]), LEAF], [at(cyl(.016, .016, .05), [-.075, .16, 0]), LEAF], [at(ball(.016), [-.075, .185, 0]), LEAF], [at(ball(.016), [-.075, .135, 0]), LEAF],
    [at(cyl(.015, .015, .04), [.048, .165, 0], [0, 0, PI / 2]), LEAF], [at(cyl(.015, .015, .04), [.068, .185, 0]), LEAF], [at(ball(.015), [.068, .205, 0]), LEAF], [at(ball(.015), [.068, .165, 0]), LEAF], [at(ball(.016), [.012, .232, .01]), '#ff7eb6']],
  duck: () => [
    [at(ball(.07, 16), [0, .06, -.01], [0, 0, 0], [1.2, .85, 1.1]), 'M'],
    [at(ball(.056, 14), [0, .135, .028]), 'M'], ...eyes(.023, .142, .073, .021),
    [at(ball(.024, 10), [0, .114, .087], [0, 0, 0], [1.55, .4, 1]), ORANGE],
    [at(ball(.018, 9), [0, .102, .086], [0, 0, 0], [1.69, .36, 1]), '#e16224'],
    ...pair(d => [[at(ball(.04, 10), [d * .072, .062, -.019], [0, 0, 0], [.43, .72, 1.13]), 'D']]),
    [at(cyl(.052, .047, .019), [-.008, .185, .022], [0, 0, .21]), GOLD],
    [at(ball(.05, 12), [-.012, .201, .021], [0, 0, .21], [1, .55, 1]), velvet],
    ...around(6, a => [at(ball(.007, 6), [-.012 + .051 * Math.sin(a), .215 + .01 * Math.sin(a), .021 + .051 * Math.cos(a)]), '#ffe485']),
    [at(ball(.012, 8), [-.017, .231, .022]), GOLD],
  ],
  tophat: () => [[at(cyl(.105, .105, .012, 20), [0, .006, 0]), 'M'], [at(cyl(.066, .06, .14, 18), [0, .08, 0]), 'M'], [at(cyl(.064, .064, .032, 18), [0, .03, 0]), 'A']],
  candle: () => [[lathe([[0, 0], [.07, 0], [.076, .012], [.03, .022], [.02, .05], [.046, .062], [.046, .072], [0, .072]]), GOLD], [at(cyl(.023, .023, .12), [0, .13, 0]), 'M'], [at(ring(.023, .007), [0, .185, 0], [PI / 2, 0, 0]), 'L'],
    [at(ball(.009), [.022, .16, .008], [0, 0, 0], [1, 1.8, 1]), 'L'], [at(cone(.014, .042), [0, .218, 0]), ORANGE], [at(ball(.011), [0, .203, 0]), '#ffd24a']],
  books: () => [[at(box(.18, .042, .125), [0, .021, 0], [0, .08, 0]), 'M'], [at(box(.172, .03, .12), [0, .021, .006], [0, .08, 0]), PAPER], [at(box(.16, .036, .115), [.006, .06, 0], [0, -.16, 0]), BARK], [at(box(.152, .024, .11), [.006, .06, .006], [0, -.16, 0]), PAPER],
    [at(box(.145, .04, .105), [-.004, .098, 0], [0, .22, 0]), 'D'], [at(box(.137, .028, .1), [-.004, .098, .006], [0, .22, 0]), PAPER], [at(box(.03, .043, .127), [-.05, .021, 0], [0, .08, 0]), 'A']],
  clock: () => [[at(cyl(.078, .078, .05, 20), [0, .105, 0], [PI / 2, 0, 0]), 'M'], [at(cyl(.064, .064, .054, 20), [0, .105, 0], [PI / 2, 0, 0]), WHITE], [at(box(.008, .045, .004), [0, .122, .029]), INK], [at(box(.036, .008, .004), [.016, .105, .029]), INK], [at(ball(.008), [0, .105, .029]), RED],
    [at(dome(.034), [-.046, .168, 0], [0, 0, .5]), GOLD], [at(dome(.034), [.046, .168, 0], [0, 0, -.5]), GOLD], [at(cyl(.006, .006, .03), [0, .195, 0]), INK], [at(ball(.012), [0, .212, 0]), INK],
    [at(cyl(.009, .012, .045), [-.045, .02, 0], [0, 0, -.45]), GOLD], [at(cyl(.009, .012, .045), [.045, .02, 0], [0, 0, .45]), GOLD]],
  toadstool: () => [[lathe([[0, 0], [.04, 0], [.032, .05], [.027, .105], [0, .105]]), WHITE], [lathe([[0, .2], [.05, .19], [.092, .15], [.108, .105], [.09, .095], [0, .1]], 18), 'M'],
    [at(ball(.02), [0, .196, 0], [0, 0, 0], [1, .4, 1]), WHITE], [at(ball(.018), [.055, .165, .045], [.5, 0, -.5], [1, .4, 1]), WHITE], [at(ball(.016), [-.06, .16, .035], [.4, 0, .6], [1, .4, 1]), WHITE], [at(ball(.015), [-.01, .158, .078], [.9, 0, 0], [1, .4, 1]), WHITE], [at(ball(.014), [.07, .14, -.04], [-.4, 0, -.7], [1, .4, 1]), WHITE]],
  trophy: () => [[at(box(.1, .034, .1), [0, .017, 0]), BARK], [at(box(.06, .012, .004), [0, .018, .051]), GOLD], [lathe([[0, .034], [.034, .034], [.012, .06], [.012, .092], [0, .092]]), 'M'],
    [lathe([[0, .1], [.02, .092], [.06, .13], [.078, .21], [.07, .21], [.052, .14], [0, .115]], 18), 'M'], [at(ring(.034, .008, PI), [-.078, .165, 0], [0, 0, PI / 2]), 'D'], [at(ring(.034, .008, PI), [.078, .165, 0], [0, 0, -PI / 2]), 'D']],
  robot: () => [[at(box(.034, .05, .04), [-.03, .025, 0]), INK], [at(box(.034, .05, .04), [.03, .025, 0]), INK], [at(box(.115, .092, .075), [0, .096, 0]), 'M'], [at(box(.085, .064, .066), [0, .178, 0]), 'L'],
    [at(ball(.013), [-.02, .185, .034]), WHITE], [at(ball(.013), [.02, .185, .034]), WHITE], [at(ball(.006), [-.02, .185, .045]), INK], [at(ball(.006), [.02, .185, .045]), INK], [at(box(.034, .008, .004), [0, .16, .034]), INK],
    [at(cyl(.004, .004, .03), [0, .225, 0]), STEEL], [at(ball(.012), [0, .245, 0]), RED], [at(box(.024, .075, .032), [-.072, .098, 0]), STEEL], [at(box(.024, .075, .032), [.072, .098, 0]), STEEL],
    [at(box(.05, .034, .004), [0, .1, .039]), '#ffd24a'], [at(ball(.007), [-.012, .1, .042]), RED], [at(ball(.007), [.012, .1, .042]), LEAF]],
  crystal: () => [[lathe([[0, 0], [.062, 0], [.068, .016], [.042, .03], [.048, .046], [0, .046]]), GOLD], [at(ball(.078, 18), [0, .118, 0]), 'M'], [at(ball(.022), [-.03, .15, .058], [0, 0, 0], [1, 1.3, .35]), WHITE], [at(ball(.03), [.012, .1, .03]), 'L']],
  potion: () => [[lathe([[0, 0], [.046, 0], [.076, .03], [.082, .07], [.062, .112], [.026, .136], [.022, .172], [.031, .178], [0, .178]], 18), 'M'], [at(cyl(.02, .025, .032), [0, .192, 0]), BARK],
    [at(box(.07, .046, .004), [0, .062, .08]), PAPER], [at(ball(.012), [0, .062, .083], [0, 0, 0], [1, 1, .4]), INK], [at(ball(.014), [-.04, .1, .058]), 'L']],
  hourglass: () => [[at(cyl(.068, .068, .016, 16), [0, .008, 0]), 'M'], [at(cyl(.068, .068, .016, 16), [0, .212, 0]), 'M'], [at(cone(.052, .096), [0, .064, 0]), '#f0d79a'], [at(cone(.052, .096), [0, .156, 0], [PI, 0, 0]), '#d6eef5'],
    ...around(3, angle => [at(cyl(.007, .007, .19), [Math.sin(angle) * .056, .11, Math.cos(angle) * .056]), 'D'] as Part)],
  birdhouse: () => [[at(box(.15, .012, .13), [0, .006, 0]), WOOD], [at(box(.125, .13, .105), [0, .077, 0]), 'M'], [at(cone(.118, .075, 4), [0, .18, 0], [0, PI / 4, 0], [1, 1, .9]), 'A'],
    [at(cyl(.024, .024, .006, 14), [0, .095, .054], [PI / 2, 0, 0]), INK], [at(cyl(.006, .006, .04), [0, .05, .07], [PI / 2, 0, 0]), WOOD]],
  cupcake: () => [[at(cyl(.068, .046, .07, 16), [0, .035, 0]), '#e9c9a0'], ...around(8, angle => [at(box(.006, .066, .004), [Math.sin(angle) * .058, .035, Math.cos(angle) * .058], [0, angle, 0]), '#c89e6a'] as Part),
    [at(ball(.074, 14), [0, .09, 0], [0, 0, 0], [1, .5, 1]), 'M'], [at(ball(.056, 14), [0, .125, 0], [0, 0, 0], [1, .5, 1]), 'L'], [at(ball(.036), [0, .154, 0], [0, 0, 0], [1, .6, 1]), 'M'], [at(ball(.017), [0, .184, 0]), '#c2185b']],
  rocket: () => [[at(cyl(.032, .038, .03), [0, .015, 0]), INK], [lathe([[0, .03], [.04, .03], [.056, .08], [.056, .165], [0, .165]], 16), 'M'], [at(cone(.056, .09, 16), [0, .21, 0]), 'A'],
    ...around(3, angle => [at(box(.012, .075, .055), [Math.sin(angle + .5) * .066, .05, Math.cos(angle + .5) * .066], [0, angle + .5 + PI / 2, 0]), 'A'] as Part),
    [at(cyl(.024, .024, .008, 14), [0, .125, .055], [PI / 2, 0, 0]), GOLD], [at(cyl(.017, .017, .012, 14), [0, .125, .055], [PI / 2, 0, 0]), '#28c6e7']],
  lamp: () => [[lathe([[0, 0], [.056, 0], [.062, .016], [.022, .032], [.016, .11], [0, .11]]), GOLD], [at(cyl(.046, .09, .095, 18), [0, .165, 0]), 'M'], [at(cyl(.092, .092, .008, 18), [0, .118, 0]), 'D'], [at(ball(.012), [0, .22, 0]), GOLD]],
  boot: () => [[at(box(.16, .016, .08), [.025, .008, 0]), INK], [at(ball(.042, 14), [.04, .048, 0], [0, 0, 0], [1.9, .9, .95]), 'M'], [at(cyl(.042, .044, .14, 16), [-.02, .115, 0]), 'M'], [at(cyl(.048, .048, .016, 16), [-.02, .188, 0]), 'A']],
  pineapple: () => [[at(ball(.072, 14), [0, .09, 0], [0, 0, 0], [1, 1.25, 1]), 'M'], ...around(7, (angle, index) => [at(ball(.012), [Math.sin(angle) * .068, .06 + index % 3 * .03, Math.cos(angle) * .068]), 'D'] as Part),
    [at(cone(.02, .1), [0, .225, 0]), LEAF], ...around(5, angle => [at(cone(.017, .085), [Math.sin(angle) * .028, .2, Math.cos(angle) * .028], [Math.cos(angle) * .55, 0, -Math.sin(angle) * .55]), LEAF] as Part)],
  bell: () => [[lathe([[.09, 0], [.082, .012], [.06, .045], [.046, .1], [.03, .126], [0, .132]], 18), 'M'], [at(ball(.022), [0, .012, 0]), GOLD], [at(cyl(.086, .086, .008, 18), [0, .008, 0]), 'D'], [at(cyl(.013, .015, .08), [0, .17, 0]), BARK], [at(ball(.02), [0, .215, 0]), BARK]],
  king: () => [[lathe([[0, 0], [.058, 0], [.062, .022], [.036, .036], [.026, .12], [.046, .14], [.03, .156], [.05, .186], [.036, .2], [0, .2]], 18), 'M'], [at(box(.014, .055, .014), [0, .226, 0]), 'A'], [at(box(.042, .014, .014), [0, .232, 0]), 'A'], [at(cyl(.047, .047, .008, 18), [0, .14, 0]), 'A']],
  boat: () => [[at(box(.09, .02, .06), [0, .01, 0]), BARK], [at(new SphereGeometry(.105, 16, 8, 0, PI * 2, PI / 2, PI / 2), [0, .075, 0], [0, 0, 0], [1, .5, .42]), 'M'], [at(cyl(.104, .104, .006, 16), [0, .075, 0], [0, 0, 0], [1, 1, .42]), PAPER],
    [at(cyl(.005, .005, .175), [0, .165, 0]), WOOD], [at(tri([.012, .095], [.012, .245], [.1, .095]), [0, 0, 0]), WHITE], [at(tri([-.012, .095], [-.012, .2], [-.075, .095]), [0, 0, 0]), 'L'], [at(tri([0, .252], [0, .228], [.04, .24]), [0, 0, 0]), RED]],
  vase: () => [[lathe([[0, 0], [.04, 0], [.066, .05], [.06, .1], [.03, .142], [.042, .165], [.034, .165], [0, .15]], 18), 'M'], [at(cyl(.062, .062, .01, 18), [0, .075, 0]), 'A'],
    [at(cyl(.004, .004, .1), [0, .21, 0]), LEAF], [at(ball(.024), [0, .265, 0]), RED], [at(ball(.01), [0, .265, .022]), '#ffd24a'],
    [at(cyl(.004, .004, .09), [-.032, .2, 0], [0, 0, .4]), LEAF], [at(ball(.021), [-.05, .245, 0]), '#ffd24a'], [at(ball(.009), [-.05, .245, .019]), ORANGE],
    [at(cyl(.004, .004, .085), [.03, .195, 0], [0, 0, -.42]), LEAF], [at(ball(.02), [.048, .236, 0]), '#ff7eb6'], [at(ball(.009), [.048, .236, .018]), WHITE]],
  dice: () => {
    const pips = (face: V3, spots: [number, number][], size: number, turn: number, lift: V3): Part[] => spots.map(([u, v]) => [at(at(ball(size * .1), [u * size, v * size, 0], [0, 0, 0], [1, 1, .35]), face, [0, 0, 0]).applyMatrix4(M4.makeRotationY(turn)).translate(...lift), WHITE] as Part);
    return [[at(box(.085), [-.04, .0425, 0], [0, .35, 0]), 'M'], [at(box(.068), [.052, .034, .025], [0, -.4, 0]), 'L'],
      ...pips([0, 0, .0435], [[-.25, .25], [0, 0], [.25, -.25]], .085, .35, [-.04, .0425, 0]), ...pips([0, 0, .035], [[-.25, .25], [.25, .25], [-.25, -.25], [.25, -.25], [0, 0]], .068, -.4, [.052, .034, .025]),
      [at(ball(.009), [-.04, .086, 0], [0, 0, 0], [1, .35, 1]), WHITE], [at(ball(.007), [.04, .069, .035], [0, 0, 0], [1, .35, 1]), WHITE], [at(ball(.007), [.064, .069, .015], [0, 0, 0], [1, .35, 1]), WHITE]];
  },
  drum: () => [[at(cyl(.082, .082, .09, 20), [0, .06, 0]), 'M'], [at(cyl(.088, .088, .016, 20), [0, .017, 0]), GOLD], [at(cyl(.088, .088, .016, 20), [0, .103, 0]), GOLD], [at(cyl(.08, .08, .004, 20), [0, .113, 0]), PAPER],
    ...around(10, (angle, index) => [at(box(.006, .078, .004), [Math.sin(angle) * .084, .06, Math.cos(angle) * .084], [0, angle, index % 2 ? .38 : -.38]), WHITE] as Part),
    [at(cyl(.005, .005, .15), [-.01, .126, .01], [0, .5, PI / 2 - .12]), WOOD], [at(cyl(.005, .005, .15), [.01, .132, -.01], [0, -.6, PI / 2 + .12]), WOOD], [at(ball(.011), [.062, .135, -.026]), WOOD], [at(ball(.011), [-.07, .14, .03]), WOOD]],
  crown: () => [[at(ball(.07, 14), [0, .045, 0], [0, 0, 0], [1, .55, 1]), '#b03060'], [at(cyl(.078, .078, .042, 20), [0, .021, 0]), 'M'], ...around(5, angle => [at(cone(.024, .06, 8), [Math.sin(angle) * .07, .07, Math.cos(angle) * .07]), 'M'] as Part),
    ...around(5, angle => [at(ball(.011), [Math.sin(angle) * .07, .104, Math.cos(angle) * .07]), WHITE] as Part), ...around(5, (angle, index) => [at(ball(.012), [Math.sin(angle + .63) * .079, .022, Math.cos(angle + .63) * .079]), index % 2 ? '#28c6e7' : RED] as Part)],
  pumpkin: () => [...around(7, angle => [at(ball(.052, 10), [Math.sin(angle) * .04, .062, Math.cos(angle) * .04], [0, 0, 0], [1, 1.15, 1]), 'M'] as Part), [at(ball(.05), [0, .066, 0], [0, 0, 0], [1, 1.2, 1]), 'D'],
    [at(cyl(.011, .016, .045), [.004, .138, 0], [0, 0, -.25]), BARK], [at(ball(.022), [.03, .128, .012], [0, 0, 0], [1.4, .25, .8]), LEAF]],
  can: () => [[at(cyl(.062, .066, .11, 16), [0, .055, 0]), 'M'], [at(cyl(.066, .066, .012, 16), [0, .11, 0]), 'D'], [at(cyl(.011, .017, .15), [.112, .095, 0], [0, 0, -.9]), 'M'], [at(cyl(.03, .02, .016), [.172, .143, 0], [0, 0, -.9]), 'A'],
    [at(ring(.05, .009, PI), [-.068, .07, 0], [0, 0, PI / 2]), 'D'], [at(ring(.046, .008, PI), [0, .112, 0]), 'D']],
  magnet: () => [[at(ring(.056, .024, PI), [0, .105, 0]), 'M'], [at(cyl(.024, .024, .07), [-.056, .07, 0]), 'M'], [at(cyl(.024, .024, .07), [.056, .07, 0]), 'M'], [at(cyl(.0245, .0245, .036), [-.056, .018, 0]), STEEL], [at(cyl(.0245, .0245, .036), [.056, .018, 0]), STEEL]],
  teacup: () => [[lathe([[0, 0], [.04, 0], [.088, .016], [.088, .022], [.04, .012], [0, .012]], 18), 'A'], [lathe([[0, .012], [.03, .012], [.056, .05], [.064, .092], [.057, .092], [.048, .05], [0, .03]], 18), 'M'],
    [at(cyl(.055, .055, .003, 18), [0, .082, 0]), '#8a5a33'], [at(ring(.023, .007, PI), [.068, .056, 0], [0, 0, -PI / 2]), 'M']],
  owl: () => [[at(ball(.072, 14), [0, .095, 0], [0, 0, 0], [1, 1.3, .85]), 'M'], [at(ball(.05), [0, .078, .042], [0, 0, 0], [1, 1.2, .5]), 'L'], [at(cone(.02, .04, 8), [-.042, .19, 0], [0, 0, .25]), 'M'], [at(cone(.02, .04, 8), [.042, .19, 0], [0, 0, -.25]), 'M'],
    [at(cyl(.028, .028, .01, 14), [-.029, .138, .054], [PI / 2, 0, 0]), WHITE], [at(cyl(.028, .028, .01, 14), [.029, .138, .054], [PI / 2, 0, 0]), WHITE], [at(ball(.012), [-.027, .136, .06]), INK], [at(ball(.012), [.027, .136, .06]), INK],
    [at(cone(.012, .028, 8), [0, .116, .066], [PI / 2 + .5, 0, 0]), ORANGE], [at(ball(.04), [-.07, .09, 0], [0, 0, 0], [.3, 1.2, .8]), 'D'], [at(ball(.04), [.07, .09, 0], [0, 0, 0], [.3, 1.2, .8]), 'D'],
    [at(ball(.014), [-.025, .006, .03], [0, 0, 0], [1, .5, 1.4]), ORANGE], [at(ball(.014), [.025, .006, .03], [0, 0, 0], [1, .5, 1.4]), ORANGE]],
  gnome: () => [[lathe([[0, 0], [.06, 0], [.066, .03], [.05, .1], [0, .112]]), '#3a6df0'], [at(ball(.042), [0, .128, 0]), SKIN], [at(cone(.048, .08), [0, .092, .03], [PI - .25, 0, 0], [1, 1, .6]), WHITE],
    [at(cone(.05, .13), [0, .215, 0]), 'M'], [at(ball(.013), [0, .128, .042]), '#ff9a8a'], [at(ball(.006), [-.016, .14, .037]), INK], [at(ball(.006), [.016, .14, .037]), INK], [at(box(.1, .012, .004), [0, .05, .058]), INK], [at(box(.02, .018, .006), [0, .05, .06]), GOLD],
    [at(ball(.018), [-.03, .008, .035], [0, 0, 0], [1, .6, 1.5]), BARK], [at(ball(.018), [.03, .008, .035], [0, 0, 0], [1, .6, 1.5]), BARK]],
  cone: () => [[at(box(.17, .016, .17), [0, .008, 0]), INK], [lathe([[.068, .016], [.014, .23], [0, .23]], 16), ORANGE], [lathe([[.054, .075], [.0445, .115]], 16).scale(1.04, 1, 1.04), WHITE], [lathe([[.036, .15], [.028, .18]], 16).scale(1.06, 1, 1.06), WHITE]],
  chicken: () => [[at(ball(.046, 14), [0, .125, 0], [0, 0, 0], [1, 1.75, .85]), 'M'], [at(cyl(.02, .03, .06), [0, .205, 0]), 'M'], [at(ball(.032), [0, .245, .005]), 'M'], [at(cone(.013, .035, 8), [0, .24, .045], [PI / 2, 0, 0]), ORANGE],
    [at(ball(.012), [0, .28, .012]), RED], [at(ball(.012), [0, .283, -.006]), RED], [at(ball(.01), [0, .276, -.022]), RED], [at(ball(.011), [0, .22, .032], [0, 0, 0], [1, 1.5, 1]), RED], [at(ball(.006), [-.016, .252, .03]), INK], [at(ball(.006), [.016, .252, .03]), INK],
    [at(cyl(.007, .007, .06), [-.02, .035, 0]), ORANGE], [at(cyl(.007, .007, .06), [.02, .035, 0]), ORANGE], [at(ball(.016), [-.02, .006, .012], [0, 0, 0], [1, .4, 1.6]), ORANGE], [at(ball(.016), [.02, .006, .012], [0, 0, 0], [1, .4, 1.6]), ORANGE],
    [at(ball(.03), [-.046, .13, 0], [0, 0, .2], [.3, 1.3, .8]), '#f0c040'], [at(ball(.03), [.046, .13, 0], [0, 0, -.2], [.3, 1.3, .8]), '#f0c040']],
  plunger: () => [[lathe([[.08, 0], [.076, .03], [.045, .062], [.016, .072], [0, .072]], 18), 'M'], [at(cyl(.011, .011, .19), [0, .165, 0]), WOOD], [at(ball(.014), [0, .262, 0]), WOOD], [at(cyl(.078, .078, .008, 18), [0, .006, 0]), '#b53228']],
  banana: () => [[at(ring(.1, .024, 1.9), [0, .125, 0], [0, 0, -PI / 2 - .95]), 'M'], [at(ball(.016), [-.082, .067, 0]), BARK], [at(cyl(.008, .012, .03), [.09, .078, 0], [0, 0, -.9]), BARK]],
};

/** How far up a thing its stuck-on face sits, as a fraction of its height. Default .58. */
const FACE_AT: Record<string, number> = { teapot: .5, globe: .62, cactus: .68, tophat: .62, candle: .62, books: .5, clock: .52, toadstool: .32, trophy: .72, crystal: .62, potion: .58, birdhouse: .34, cupcake: .58, rocket: .62, lamp: .7, boot: .3, pineapple: .38, bell: .32, king: .42, boat: .28, vase: .34, dice: .5, drum: .5, crown: .3, pumpkin: .45, can: .5, magnet: .72, teacup: .55, cone: .3, plunger: .14, banana: .25, hourglass: .5 };
/** One geometry from many primitives, each painted its colour. The primitives are used up. */
export function merge(parts: Part[], tones: Record<string, Color> = {}): BufferGeometry {
  const plain = parts.map(([geometry, paint]) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry, tone = tones[paint] ?? new Color(paint), count = flat.attributes.position.count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tone.toArray(colors, i * 3);
    flat.deleteAttribute('uv'); flat.setAttribute('color', new BufferAttribute(colors, 3)); if (flat !== geometry) geometry.dispose();
    return flat;
  });
  const merged = mergeGeometries(plain)!; for (const part of plain) part.dispose(); return merged;
}
const shade = (hex: string, k: number) => { const color = new Color(hex); return k < 0 ? color.multiplyScalar(1 + k) : color.lerp(new Color('#ffffff'), k); };
/** The colour that goes with each paint (bands, saucers, fins): always far enough from it to read. */
const COMPANION = [6, 7, 6, 6, 1, 6, 0, 1];

export type ThingShape = { geometry: BufferGeometry; /** Where a stuck-on face goes: height and how far forward, in metres as made. */ face: [number, number]; h: number };
const cache = new Map<string, ThingShape>();
/** The merged, coloured, fitted geometry of one thing in one paint. Reused until the scene is released. */
export function thingShape(item: number, color: number): ThingShape {
  const key = `${item}:${color}`, found = cache.get(key); if (found) return found;
  const thing = THINGS[item], main = PALETTE[color] ?? PALETTE[0], tones: Record<string, Color> = { M: new Color(main), D: shade(main, -.3), L: shade(main, .42), A: new Color(PALETTE[COMPANION[color] ?? 6]) };
  const geometry = merge(RECIPES[thing.id](), tones);
  geometry.computeBoundingBox(); const bounds = geometry.boundingBox!, tall = bounds.max.y - bounds.min.y, fit = Math.min(thing.h / tall, .2 / (bounds.max.x - bounds.min.x), .2 / (bounds.max.z - bounds.min.z));
  geometry.translate(-(bounds.max.x + bounds.min.x) / 2, -bounds.min.y, -(bounds.max.z + bounds.min.z) / 2).scale(fit, fit, fit); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  // The face sits on whatever surface is furthest forward around its height, near the middle.
  const h = tall * fit, y = h * (FACE_AT[thing.id] ?? .58), position = geometry.attributes.position; let front = 0;
  for (let i = 0; i < position.count; i++) if (Math.abs(position.getY(i) - y) < h * .16 && Math.abs(position.getX(i)) < .045) front = Math.max(front, position.getZ(i));
  const shape = { geometry, face: [y, front] as [number, number], h }; cache.set(key, shape); return shape;
}
/** Googly eyes and a smile, to stick on the front of anything. One small geometry, shared. */
let face: BufferGeometry | null = null;
export function faceShape(): BufferGeometry {
  if (face) return face;
  return face = merge([[at(ball(.023), [-.028, 0, 0], [0, 0, 0], [1, 1, .55]), WHITE], [at(ball(.023), [.028, 0, 0], [0, 0, 0], [1, 1, .55]), WHITE], [at(ball(.011), [-.024, -.005, .011]), INK], [at(ball(.011), [.03, -.007, .011]), INK], [at(ring(.026, .0055, PI), [0, -.03, .004], [0, 0, PI]), INK]]);
}
export const RECIPE_IDS = Object.keys(RECIPES);
export function releaseShapes() {
  for (const shape of cache.values()) shape.geometry.dispose();
  cache.clear();
  face?.dispose(); face = null;
}
