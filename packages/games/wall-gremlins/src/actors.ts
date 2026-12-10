/** The models of everything that moves, drawn with the same kit as the furniture. Each is built round its own origin. */
import { rgb } from './build';
import type { Kit } from './dressing';

type Rgb = readonly [number, number, number];
const BRASS = rgb('#d0a850'), STEEL = rgb('#9aa4ba'), DARK = rgb('#15111a'), WOOD = rgb('#8a5c3c'), WOOD_D = rgb('#4e3224'), CREAM = rgb('#efe3c4'), RED = rgb('#e0483e');
const WHITE: Rgb = [1.25, 1.25, 1.12], BLACK: Rgb = [.02, .02, .03], EMBER: Rgb = [1.7, .25, .15];

/** A gremlin, forty centimetres across the ears, facing +z. Pale, so each takes its player's colour; the face is unlit and shows in the dark. */
export function gremlin(k: Kit) {
  const skin: Rgb = [.95, .95, .95], paw: Rgb = [.6, .6, .6];
  k.ball('plain', skin, 0, 0, 0, .2, .92, 1.05, .95).cone('plain', skin, -.24, .13, 0, .075, .3, 6, 0, 1.15).cone('plain', skin, .24, .13, 0, .075, .3, 6, 0, -1.15).cone('plain', paw, 0, .22, -.02, .05, .14, 5)
    .tube('plain', paw, -.15, -.13, .12, .035, .04, .2, 5, 1.1).tube('plain', paw, .15, -.13, .12, .035, .04, .2, 5, 1.1).ball('plain', paw, -.15, -.16, .22, .05).ball('plain', paw, .15, -.16, .22, .05).ball('plain', paw, 0, -.01, .19, .035)
    .lit(WHITE, -.08, .06, .15, .062).lit(WHITE, .08, .06, .15, .062).lit(BLACK, -.075, .06, .197, .028).lit(BLACK, .075, .06, .197, .028).slab([.05, .02, .04], 0, -.085, .178, .17, .05, .03).slab(WHITE, -.04, -.07, .19, .035, .035, .02).slab(WHITE, .045, -.072, .19, .035, .035, .02);
}
/** A wind-up beetle on the floor, walking toward −z, with a key in its back. */
export function bug(k: Kit) {
  const shell = rgb('#4a6cc0');
  k.ball('plain', shell, 0, .2, 0, .24, .6, 1, 1.3).ball('plain', DARK, 0, .17, -.3, .13, .8).box('plain', DARK, 0, .335, .03, .015, .03, .5).tube('plain', BRASS, 0, .42, .12, .02, .02, .16, 5).ring('plain', BRASS, 0, .55, .12, .07, .018, 0, 8)
    .tube('plain', DARK, -.05, .3, -.42, .008, .008, .2, 3, -.7).tube('plain', DARK, .05, .3, -.42, .008, .008, .2, 3, -.7).lit(EMBER, -.06, .2, -.41, .04).lit(EMBER, .06, .2, -.41, .04);
  for (const side of [-1, 1]) for (const i of [-1, 0, 1]) k.tube('plain', DARK, side * .27, .1, i * .17, .018, .018, .26, 4, 0, side * .9);
}
/** A cog standing on its rim, axle along z. Unlit gold: it shows in the dark. */
export function cog(k: Kit) {
  k.rod([1.15, .82, .24], 0, 0, 0, .17, .06, 12, Math.PI / 2).rod([.22, .13, .03], 0, 0, 0, .06, .07, 8, Math.PI / 2);
  for (let i = 0; i < 8; i++) k.slab([.8, .52, .12], Math.cos(i * Math.PI / 4) * .2, Math.sin(i * Math.PI / 4) * .2, 0, .09, .09, .055, 0, 0, i * Math.PI / 4);
}
/** A vent's flap, hinged along its top edge at the origin. */
export function flap(k: Kit) { k.box('plain', rgb('#b8923f'), 0, -.25, .01, .7, .5, .025); for (let i = 0; i < 4; i++) k.box('plain', DARK, 0, -.09 - i * .105, .026, .58, .045, .012); }
/** What a boo trap looks like before it springs: a crate, a lump under a dust sheet, a bundle of web on the ceiling. */
export const crate = (k: Kit) => k.box('wood', WOOD, 0, .28, 0, .6, .56, .6).box('wood', WOOD_D, 0, .28, 0, .63, .08, .63).box('wood', WOOD_D, 0, .58, .02, .66, .06, .66, .15, 0, .07);
export const lump = (k: Kit) => k.ball('plain', CREAM, 0, .32, 0, .42, .85).cone('plain', CREAM, .05, .78, 0, .26, .45, 8).ball('plain', CREAM, -.2, .12, .3, .25, .5);
export const web = (k: Kit) => k.ball('plain', [.75, .75, .82], 0, -.2, 0, .24, .9).tube('plain', [.8, .8, .86], 0, -.02, 0, .012, .012, .1, 4).disc('plain', [.6, .6, .68], 0, -.006, 0, .5, 8, Math.PI / 2);
export const goo = (k: Kit) => k.ball('plain', [.3, 1, .42], 0, .015, 0, .62, .07).ball('plain', [.3, 1, .42], .38, .01, .26, .22, .12).ball('plain', [.3, 1, .42], -.3, .01, -.34, .18, .12).ball('plain', [.55, 1.1, .6], .1, .05, -.1, .09, .5);
/** The three things that jump out. Each stands on its origin facing +z. */
export function puppet(k: Kit) {
  for (let i = 0; i < 5; i++) k.ring('plain', STEEL, 0, .08 + i * .11, 0, .09, .018, Math.PI / 2, 10);
  k.tube('plain', RED, 0, .78, 0, .1, .12, .3, 8).tube('plain', CREAM, 0, .97, 0, .1, .1, .08, 8).ball('plain', RED, 0, 1.15, .04, .17, .9, 1, 1.15).ball('plain', rgb('#f08a9a'), 0, 1.05, .2, .07, .35, 1.2).cone('plain', rgb('#ffd24a'), 0, 1.38, 0, .07, .16, 6)
    .lit(WHITE, -.09, 1.27, .12, .075).lit(WHITE, .09, 1.27, .12, .075).lit(BLACK, -.085, 1.275, .185, .03).lit(BLACK, .1, 1.26, .185, .03);
}
export function ghost(k: Kit) {
  const sheet: Rgb = [.95, .95, 1];
  k.ball('plain', sheet, 0, 1.25, 0, .3, 1.05).tube('plain', sheet, 0, .68, 0, .3, .42, 1.15, 10).cone('plain', sheet, -.4, 1.05, .05, .11, .5, 6, 0, 1.9).cone('plain', sheet, .4, 1.05, .05, .11, .5, 6, 0, -1.9)
    .lit(BLACK, -.1, 1.3, .26, .055, 0, 0, 1.4).lit(BLACK, .1, 1.3, .26, .055, 0, 0, 1.4).lit(BLACK, 0, 1.12, .27, .06, 0, 0, 1.5);
}
/** Hangs from a thread three metres long; the origin is its body. */
export function spider(k: Kit) {
  const fur = rgb('#4a3860');
  k.ball('plain', fur, 0, 0, -.12, .2, .85).ball('plain', fur, 0, -.02, .1, .13).tube('plain', [.9, .9, .9], 0, 1.6, -.1, .006, .006, 3, 3).lit(EMBER, -.05, .03, .21, .035).lit(EMBER, .05, .03, .21, .035).lit(EMBER, -.1, .07, .17, .02).lit(EMBER, .1, .07, .17, .02);
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) k.tube('plain', DARK, side * .3, .1, (i - 1.5) * .1, .014, .014, .36, 4, (i - 1.5) * .22, -side).tube('plain', DARK, side * .47, -.02, (i - 1.5) * .16, .012, .012, .42, 4, 0, side * .3);
}
/** The wearer as the phones and the TV's cutaway see them: a sleepwalker in pyjamas and a nightcap, glasses aglow. Head and body are both built round the head, looking down −z; the body is stretched to reach the floor. */
export function wearerHead(k: Kit) {
  const skin = rgb('#f2c9a0'), cap = rgb('#d8504a');
  k.ball('plain', skin, 0, 0, 0, .14, 1.05).box('plain', DARK, 0, .02, -.115, .25, .08, .06).slab([.5, 1.5, 1.7], -.06, .02, -.148, .085, .05, .01).slab([.5, 1.5, 1.7], .06, .02, -.148, .085, .05, .01)
    .cone('plain', cap, .03, .2, .05, .135, .3, 8, .5, -.3).ball('plain', CREAM, .13, .3, .2, .05).ring('plain', CREAM, 0, .09, 0, .135, .03, Math.PI / 2, 10);
}
export function wearerBody(k: Kit) {
  const stripes = [rgb('#6f8fd8'), rgb('#e9e4f4')];
  for (let i = 0; i < 6; i++) k.tube('plain', stripes[i % 2], 0, -.26 - i * .16, 0, i ? .2 - i * .008 : .15, .2 - (i + 1) * .008, .16, 10);
  for (const side of [-1, 1]) k.tube('plain', stripes[0], side * .09, -1.36, 0, .075, .07, .34, 8).ball('plain', WOOD_D, side * .09, -1.56, -.04, .08, .5, 1, 1.5);
}
/** The wearer's boxing glove, punching toward +z, and one metre of the spring behind it (scaled to length). */
export const glove = (k: Kit) => k.ball('plain', RED, 0, 0, .14, .13, 1.05, 1, 1.2).ball('plain', RED, -.1, -.02, .1, .06, 1, 1, 1.3).tube('plain', CREAM, 0, 0, 0, .09, .09, .1, 10, Math.PI / 2);
export function spring(k: Kit) { k.tube('plain', STEEL, 0, 0, .5, .02, .02, 1, 5, Math.PI / 2); for (let i = 0; i < 6; i++) k.ring('plain', STEEL, 0, 0, .08 + i * .16, .055, .012, 0, 8); }
/** The lantern in the wearer's other hand, hanging from its handle at the origin. */
export function lantern(k: Kit) {
  k.ring('plain', BRASS, 0, -.03, 0, .035, .008, 0, 8).cone('plain', BRASS, 0, -.1, 0, .07, .06, 8).tube('plain', BRASS, 0, -.3, 0, .06, .07, .03, 8).lit([1.7, 1.25, .6], 0, -.21, 0, .04, .25, 0, 1.4);
  for (const x of [-.05, .05]) for (const z of [-.05, .05]) k.tube('plain', BRASS, x, -.21, z, .006, .006, .17, 4);
}
export const pendulum = (k: Kit) => k.tube('plain', BRASS, 0, -.3, 0, .008, .008, .6, 4).tube('plain', BRASS, 0, -.62, 0, .075, .075, .02, 12, Math.PI / 2);
export function orrery(k: Kit) {
  k.tube('plain', BRASS, 0, .32, 0, .012, .012, .64, 4).lit([1.5, 1.2, .5], 0, 0, 0, .13).ring('plain', BRASS, 0, 0, 0, .42, .008, Math.PI / 2, 20).ring('plain', BRASS, 0, 0, 0, .7, .008, Math.PI / 2, 24).ring('plain', BRASS, 0, 0, 0, .95, .008, Math.PI / 2, 28)
    .ball('plain', rgb('#5a8ad8'), .42, 0, 0, .055).ball('plain', rgb('#d8684a'), -.5, 0, .5, .075).ball('plain', rgb('#d8c070'), .3, 0, -.9, .1).ring('plain', CREAM, .3, 0, -.9, .15, .008, 1.2, 12);
}
/** The machines, drawn in place so they take the light of their rooms. Each is centred on its doorway or pit, +z into the room. */
export const bookcase = (k: Kit) => k.box('wood', WOOD_D, 0, 1.08, .17, 1.62, 2.16, .3).box('books', [1, 1, 1], 0, .58, .325, 1.46, .98, .02).box('books', [1, 1, 1], 0, 1.58, .325, 1.46, .98, .02).box('wood', WOOD, 0, 2.2, .18, 1.74, .1, .36);
export function doorLeaf(k: Kit, side: number) {
  const x = side * .575, oak = rgb('#3e6474');
  k.box('wood', oak, x, 1.45, -.07, 1.15, 2.9, .12); for (const y of [.5, 1.45, 2.4]) k.box('plain', DARK, x, y, -.005, 1.1, .12, .03);
  k.ring('plain', BRASS, side * .2, 1.3, .03, .1, .02, 0, 10);
}
export function bridge(k: Kit, length: number) { k.box('wood', WOOD, 0, -.05, 0, length, .1, 1.6); for (let i = 0; i < 5; i++) k.box('plain', DARK, (i - 2) * length / 5, .003, 0, .03, .01, 1.6); for (const z of [-.76, .76]) k.box('wood', WOOD_D, 0, .06, z, length, .12, .1); }
export const hatch = (k: Kit, width: number, depth: number) => k.box('wood', rgb('#a87860'), 0, -.03, 0, width, .06, depth).box('plain', DARK, 0, .003, -depth * .3, width, .008, .09).box('plain', DARK, 0, .003, depth * .3, width, .008, .09);
/** A fire curtain hanging from the top of its doorway: riveted iron, a warning band along the bottom. Built to be rolled up. */
export function curtain(k: Kit, width: number, height: number) {
  const iron = rgb('#7c8c84'), band = rgb('#d8b03c');
  k.box('plain', iron, 0, height / 2 + .06, .1, width + .16, height + .1, .07).box('plain', band, 0, .22, .14, width + .16, .3, .02).box('plain', rgb('#b0283e'), 0, height * .62, .14, width * .6, .34, .02).box('plain', CREAM, 0, height * .62, .15, width * .5, .06, .02).box('plain', STEEL, 0, height + .2, .1, width + .5, .26, .3);
  for (let i = 0; i < 5; i++) k.box('plain', DARK, -width / 2 + .1 + i * (width - .2) / 4, .22, .152, .12, .3, .01, 0, 0, .5);
  for (const x of [-width / 2 + .06, width / 2 - .06]) for (let i = 0; i < 6; i++) k.ball('plain', STEEL, x, .5 + i * (height - .6) / 5, .14, .03);
}
/** The revolve: a turntable let into the stage with a wall of scenery across it, a night forest on one side and a parlour on the other. Centred on the kit, wall along x. */
export function revolve(k: Kit, r: number) {
  const boards = rgb('#b08858'), night = rgb('#2c3a6a'), parlour = rgb('#c8785a'), span = r * 2 - .5;
  k.tube('wood', boards, 0, .02, 0, r, r, .04, 28).ring('plain', BRASS, 0, .045, 0, r - .04, .025, Math.PI / 2, 32).box('wood', WOOD_D, 0, 1.35, 0, span, 2.7, .1).box('plain', night, 0, 1.4, -.06, span - .1, 2.55, .02).box('plain', parlour, 0, 1.4, .06, span - .1, 2.55, .02)
    .box('wood', WOOD_D, -span / 2, 1.4, 0, .14, 2.8, .3).box('wood', WOOD_D, span / 2, 1.4, 0, .14, 2.8, .3).box('wood', WOOD, -span / 4, .5, -.4, .08, 1, .06, 0, -.6).box('wood', WOOD, span / 4, .5, .4, .08, 1, .06, 0, .6);
  // The forest side: a moon and three paper-flat trees (flat, or they would poke through into the parlour). The parlour side: a painted fireplace and a picture.
  k.round([1.3, 1.25, 1], span * .28, 2.1, -.075, .3, Math.PI);
  for (const [x, h] of [[-1.6, 1.9], [-.5, 2.3], [.7, 1.7]]) k.box('plain', rgb('#14203a'), x, h / 2 + .1, -.075, .16, h, .01).cone('plain', rgb('#1c3040'), x, h + .1, -.09, .5, 1.1, 3, 0, 0, .04).cone('plain', rgb('#17283a'), x, h - .45, -.085, .62, 1, 3, 0, 0, .04);
  k.box('plain', rgb('#5a3226'), -1, .75, .075, 1.4, 1.3, .02).box('plain', DARK, -1, .6, .08, .9, .9, .02).pane([1.6, .5, .15], -1, .42, .09, .6, .4, .5).box('plain', CREAM, -1, 1.45, .1, 1.6, .1, .12).box('wood', rgb('#e0b85c'), 1.2, 1.7, .075, .9, .7, .03).box('plain', rgb('#3c7a8c'), 1.2, 1.7, .09, .74, .54, .01);
}
/** A gremlin's arm, one metre long from the shoulder toward +z (scaled to length), with a grasping paw. Pale: it takes its owner's colour. */
export const arm = (k: Kit) => k.tube('plain', [.75, .75, .75], 0, 0, .5, .03, .04, 1, 6, Math.PI / 2).ball('plain', [.6, .6, .6], 0, 0, 1, .07, 1, 1, .5).ball('plain', [.6, .6, .6], .06, .02, 1.02, .03, 1, 1, .8).ball('plain', [.6, .6, .6], -.06, .02, 1.02, .03, 1, 1, .8);
/**
 * A fake cog once the lantern is on it: told by its shape, whatever colour it looks. A bite out of the rim, five fat teeth
 * at odd angles where a cog has eight, a square hole, and a luggage label on a string. Pale, tinted by the caller.
 */
export function fake(k: Kit) {
  k.rod([1, 1, 1], 0, 0, 0, .17, .06, 12, Math.PI / 2).slab([.05, .05, .05], 0, 0, 0, .1, .1, .07).slab([.05, .05, .05], .16, .1, 0, .13, .13, .075, 0, 0, .5);
  for (const angle of [.5, 1.9, 2.9, 4.1, 5.4]) k.slab([.75, .75, .75], Math.cos(angle) * .21, Math.sin(angle) * .21, 0, .13, .1, .055, 0, 0, angle + .3);
  k.rod([.9, .9, .9], -.08, -.27, 0, .004, .2, 3).slab([1.2, 1.2, 1], -.08, -.4, 0, .11, .07, .01, 0, 0, .2);
}
