/**
 * Everything in Crookback House that never moves: door frames, vent grilles, furniture, lamps, pipes, the boiler, the
 * statue. It all goes into the same few meshes as the walls (see `build.ts`), so a furnished house costs no more draw calls
 * than an empty one. Places that the moving parts in `world.ts` hang from are exported at the bottom.
 */
import { BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { LAMPS, PASSAGES, rgb, type Kind, type Mesher } from './build';
import type { Glow, Sprites } from './fx';
import { CHASM, DOORS, GREAT_DOOR, PORTALS, ROOM, TRAPDOOR, VENTS, VENT_HEIGHT, wallSpot, type P2, type RoomId } from './house';

type Rgb = readonly [number, number, number];
const gain = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];
const BRASS = rgb('#d0a850'), IRON = rgb('#4a5060'), STEEL = rgb('#9aa4ba'), DARK = rgb('#15111a'), WOOD = rgb('#8a5c3c'), WOOD_D = rgb('#4e3224'), CREAM = rgb('#efe3c4'), GOLD = rgb('#e0b85c'), STONE = rgb('#9a9aa8'), RUST = rgb('#9a5234');
const FLAME = gain(rgb('#ffb54a'), 1.7), EYES = gain(rgb('#fff27a'), 1.4), FIRE = gain(rgb('#ff6a1e'), 1.9), GREEN = gain(rgb('#63ff9a'), 1.1);
const local = new Matrix4(), world = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(), t = new Vector3();

/** Places primitives in a movable local frame: a spot on the floor, or a spot on a wall with +z pointing into the room. */
export class Kit {
  private base = new Matrix4(); private rooms: RoomId[] | null = null;
  constructor(private m: Mesher, private glow: Glow) {}
  at(room: RoomId, x: number, z: number, yaw = 0, y = 0) { this.rooms = [room]; this.base.compose(t.set(x, ROOM[room].y + y, z), q.setFromEuler(e.set(0, yaw, 0)), s.set(1, 1, 1)); return this; }
  /** No room: for a part that moves. It is lit as if in good light, and by the lantern. */
  free(x = 0, y = 0, z = 0, yaw = 0) { this.rooms = null; this.base.compose(t.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), s.set(1, 1, 1)); return this; }
  wall(room: RoomId, at: P2, y = 0) { const spot = wallSpot(ROOM[room], at); return this.at(room, spot.x, spot.z, Math.atan2(spot.nx, spot.nz), y); }
  private put(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) { return world.multiplyMatrices(this.base, local.compose(t.set(x, y, z), q.setFromEuler(e.set(pitch, yaw, roll, 'YXZ')), s.set(sx, sy, sz))); }
  private solid(kind: Kind, tint: Rgb, geometry: BufferGeometry, matrix: Matrix4) { this.m.add(kind, geometry, matrix, tint, this.rooms); return this; }
  box(kind: Kind, tint: Rgb, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, pitch = 0, roll = 0) { return this.solid(kind, tint, new BoxGeometry(sx, sy, sz), this.put(x, y, z, yaw, pitch, roll)); }
  /** A cylinder standing on its axis (y); `pitch` lays it along z, `roll` along x. */
  tube(kind: Kind, tint: Rgb, x: number, y: number, z: number, top: number, bottom: number, h: number, sides = 10, pitch = 0, roll = 0, yaw = 0) { return this.solid(kind, tint, new CylinderGeometry(top, bottom, h, sides, 1), this.put(x, y, z, yaw, pitch, roll)); }
  ball(kind: Kind, tint: Rgb, x: number, y: number, z: number, r: number, sy = 1, sx = 1, sz = 1, pitch = 0, roll = 0) { return this.solid(kind, tint, new SphereGeometry(r, 10, 7), this.put(x, y, z, 0, pitch, roll, sx, sy, sz)); }
  cone(kind: Kind, tint: Rgb, x: number, y: number, z: number, r: number, h: number, sides = 10, pitch = 0, roll = 0) { return this.solid(kind, tint, new ConeGeometry(r, h, sides), this.put(x, y, z, 0, pitch, roll)); }
  /** A ring lying flat by default; `pitch` 0 stands it against a wall. */
  ring(kind: Kind, tint: Rgb, x: number, y: number, z: number, r: number, thick: number, pitch = Math.PI / 2, sides = 18, roll = 0) { return this.solid(kind, tint, new TorusGeometry(r, thick, 6, sides), this.put(x, y, z, 0, pitch, roll)); }
  /** A flat disc facing up by default; `pitch` 0 faces into the room from a wall, π/2 faces down. */
  disc(kind: Kind, tint: Rgb, x: number, y: number, z: number, r: number, sides = 18, pitch = -Math.PI / 2, sx = 1, sy = 1) { return this.solid(kind, tint, new CircleGeometry(r, sides), this.put(x, y, z, 0, pitch, 0, sx, sy, 1)); }
  lit(color: Rgb, x: number, y: number, z: number, r: number, flicker = 0, lamp = 0, sy = 1) { this.glow.add(new SphereGeometry(r, 8, 6), this.put(x, y, z, 0, 0, 0, 1, sy, 1), color, flicker, lamp); return this; }
  /** An unlit box or cylinder, for parts of something that glows. */
  slab(color: Rgb, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, pitch = 0, roll = 0) { this.glow.add(new BoxGeometry(sx, sy, sz), this.put(x, y, z, yaw, pitch, roll), color); return this; }
  rod(color: Rgb, x: number, y: number, z: number, r: number, h: number, sides = 10, pitch = 0, roll = 0) { this.glow.add(new CylinderGeometry(r, r, h, sides), this.put(x, y, z, 0, pitch, roll), color); return this; }
  pane(color: Rgb, x: number, y: number, z: number, w: number, h: number, flicker = 0, lamp = 0, pitch = 0, yaw = 0) { this.glow.add(new BoxGeometry(w, h, .02), this.put(x, y, z, yaw, pitch), color, flicker, lamp); return this; }
  round(color: Rgb, x: number, y: number, z: number, r: number, pitch = 0, flicker = 0, lamp = 0) { this.glow.add(new CircleGeometry(r, 20), this.put(x, y, z, 0, pitch), color, flicker, lamp); return this; }
}

/** Fill the static meshes and the lamp halos. Returns how many halo sprites it used. */
export function dress(m: Mesher, glow: Glow, halos: Sprites) {
  const k = new Kit(m, glow);
  const sconce = (room: RoomId, at: P2, y: number) => k.wall(room, at, y).box('plain', BRASS, 0, -.08, .03, .14, .32, .05).box('plain', BRASS, 0, -.17, .13, .05, .05, .22).tube('plain', BRASS, 0, -.1, .23, .08, .04, .08, 8).tube('plain', CREAM, 0, .01, .23, .028, .028, .15, 6).lit(FLAME, 0, .14, .23, .05, .45, 1, 1.5);
  const torch = (room: RoomId, at: P2, y: number) => k.wall(room, at, y).box('plain', IRON, 0, -.2, .04, .1, .5, .06).tube('plain', IRON, 0, -.2, .18, .03, .03, .34, 6, 1.1).cone('plain', IRON, 0, -.1, .3, .12, .3, 8, Math.PI).lit(FLAME, 0, .1, .3, .11, .55, 1, 1.7);
  const portrait = (room: RoomId, at: P2, y: number, w = .7, h = .9, eyes: Rgb | null = null, coat = '#3c2c40') => {
    k.wall(room, at, y).box('wood', GOLD, 0, 0, .03, w + .16, h + .16, .06).box('plain', rgb('#1f1826'), 0, 0, .062, w, h, .02).ball('plain', rgb(coat), 0, -h * .34, .07, w * .36, .75, 1, .12).ball('plain', rgb('#c9b79a'), 0, h * .08, .075, w * .2, 1.25, 1, .14);
    if (eyes) k.lit(eyes, -w * .075, h * .12, .1, .02, .9).lit(eyes, w * .075, h * .12, .1, .02, .9);
  };
  /** A hole in the skirting with something looking out of it. */
  const mousehole = (room: RoomId, at: P2) => k.wall(room, at).disc('plain', DARK, 0, .0, .012, .16, 12, 0, 1, 1.3).lit(EYES, -.045, .1, .02, .016, 1).lit(EYES, .045, .1, .02, .016, 1);
  const crate = (x: number, y: number, z: number, size: number, yaw: number) => k.box('wood', WOOD, x, y + size / 2, z, size, size, size, yaw).box('wood', WOOD_D, x, y + size / 2, z, size * 1.04, size * .12, size * 1.04, yaw);
  const barrel = (x: number, z: number) => k.tube('wood', WOOD, x, .2, z, .3, .25, .4, 10).tube('wood', WOOD, x, .6, z, .25, .3, .4, 10).tube('plain', IRON, x, .4, z, .31, .31, .05, 10).tube('plain', IRON, x, .74, z, .27, .27, .04, 10);

  // Door frames: two posts and a lintel on each side of every doorway, a touch proud of the wall.
  PASSAGES.forEach(passage => {
    const door = DOORS[passage.door], portal = PORTALS[passage.door], sides: [RoomId, typeof portal.a][] = [[door.a, portal.a]]; if (door.b !== 'out') sides.push([door.b, portal.b]);
    for (const [room, side] of sides) {
      const h = passage.top - ROOM[room].y, half = door.w / 2 + .09, tint = passage.door === GREAT_DOOR ? STONE : WOOD_D, kind: Kind = passage.door === GREAT_DOOR ? 'stone' : 'wood';
      k.at(room, side.x, side.z, Math.atan2(side.nx, side.nz)).box(kind, tint, -half, h / 2, .05, .18, h, .14).box(kind, tint, half, h / 2, .05, .18, h, .14).box(kind, tint, 0, h + .1, .06, door.w + .5, .2, .18);
    }
  });
  // Vent grilles: a brass frame round a dark hole. The flap and whoever is behind it are in world.ts.
  for (const vent of VENTS) k.at(vent.room, vent.x, vent.z, Math.atan2(vent.nx, vent.nz), VENT_HEIGHT).box('plain', DARK, 0, 0, .012, .7, .5, .02).box('plain', BRASS, 0, .28, .03, .82, .07, .06).box('plain', BRASS, 0, -.28, .03, .82, .07, .06).box('plain', BRASS, -.38, 0, .03, .07, .56, .06).box('plain', BRASS, .38, 0, .03, .07, .56, .06);

  // Foyer: a clock that stopped at midnight, a front door someone boarded up from the inside, a chandelier.
  k.wall('foyer', CLOCK.at).box('wood', WOOD_D, 0, 1, .24, .6, 2, .42).box('wood', WOOD, 0, 2.14, .24, .74, .3, .52).box('wood', WOOD, 0, .09, .24, .7, .18, .5).box('plain', DARK, 0, .8, .455, .34, .95, .02).ring('plain', BRASS, 0, 1.7, .46, .2, .025, 0).round(gain(rgb('#f4e6b8'), .85), 0, 1.7, .462, .19);
  k.box('plain', DARK, 0, 1.76, .47, .02, .13, .01).box('plain', DARK, .005, 1.75, .47, .02, .1, .01, 0, 0, .12);
  k.wall('foyer', [6.2, 17.8]).box('wood', rgb('#5a3a56'), 0, 1.15, .05, 1.3, 2.3, .1).box('wood', WOOD, 0, 1.55, .13, 1.75, .2, .05, 0, 0, .3).box('wood', WOOD, 0, .85, .13, 1.75, .2, .05, 0, 0, -.26).box('wood', WOOD, 0, 2.05, .13, 1.6, .18, .05, 0, 0, -.06).box('wood', WOOD_D, 0, 2.42, .08, 1.62, .18, .18).ball('plain', BRASS, .48, 1.1, .14, .06);
  k.at('foyer', 4.4, 14.7).tube('plain', IRON, 0, 3.15, 0, .02, .02, .7, 5).ring('plain', BRASS, 0, 2.72, 0, .55, .04).ring('plain', BRASS, 0, 2.86, 0, .26, .03).ball('plain', BRASS, 0, 2.62, 0, .12);
  for (let i = 0; i < 6; i++) { const x = Math.cos(i * Math.PI / 3) * .55, z = Math.sin(i * Math.PI / 3) * .55; k.tube('plain', CREAM, x, 2.83, z, .03, .03, .18, 6).lit(FLAME, x, 2.98, z, .045, .45, 1, 1.6).box('plain', BRASS, x / 2, 2.74, z / 2, .56, .025, .025, -i * Math.PI / 3); }
  k.disc('plain', rgb('#6a2444'), 0, .012, 0, 1.75, 24).disc('plain', rgb('#c69a54'), 0, .016, 0, 1.52, 24).disc('plain', rgb('#7c2c50'), 0, .02, 0, 1.4, 24).disc('plain', rgb('#c69a54'), 0, .024, 0, .5, 8);
  sconce('foyer', [.85, 14.2], 1.7);
  k.at('foyer', 7.05, 12.55).tube('plain', WOOD_D, 0, .95, 0, .035, .035, 1.9, 6).tube('plain', WOOD_D, 0, .04, 0, .1, .26, .08, 8).ball('plain', WOOD_D, 0, 1.93, 0, .07);
  for (let i = 0; i < 4; i++) k.tube('plain', WOOD_D, Math.cos(i * 1.57) * .11, 1.72, Math.sin(i * 1.57) * .11, .018, .018, .3, 5, Math.sin(i * 1.57) * .8, -Math.cos(i * 1.57) * .8);
  k.cone('plain', rgb('#3a4a7a'), .13, 1.5, .08, .16, .55, 8, .12, .1).ball('plain', rgb('#2a2230'), -.1, 1.86, -.06, .15, .5);
  portrait('foyer', [5.6, 11.3], 1.75, .8, 1, EYES, '#4a3050'); portrait('foyer', [2.2, 11.5], 1.7, .55, .7, null, '#2c4a48');
  k.at('foyer', 1.75, 17.5, .5).tube('plain', rgb('#4a6a5a'), 0, .3, 0, .2, .16, .6, 10).tube('plain', DARK, .05, .75, 0, .012, .012, .8, 4, .1, .1).tube('plain', rgb('#8a3040'), -.06, .7, .04, .012, .012, .75, 4, -.12, -.08);
  mousehole('foyer', [7.75, 16.5]);

  // Long Gallery: portraits whose eyes glint, a suit of armour, and a strip of floor that is not to be trusted.
  sconce('gallery', [2.6, 8.9], 1.95); sconce('gallery', [5.1, 5], 1.95); sconce('gallery', [9.5, 7.4], 1.95);
  portrait('gallery', [2.6, 7.2], 1.7, .7, .9, EYES); portrait('gallery', [5, 9.3], 1.7, .65, .85, null, '#5a2c30'); portrait('gallery', [8.2, 5], 1.7, .9, 1.1, EYES, '#2c3a5a'); portrait('gallery', [9.55, 5], 1.65, .5, .65, null, '#4a4a2c'); portrait('gallery', [6.75, 7.4], 1.7, .7, .9, null, '#3a2c4a');
  k.at('gallery', 3.42, 5.9, -Math.PI / 4 * 3 + Math.PI).box('stone', STONE, 0, .09, 0, .6, .18, .6).tube('plain', STEEL, -.11, .55, 0, .07, .06, .74, 7).tube('plain', STEEL, .11, .55, 0, .07, .06, .74, 7).tube('plain', STEEL, 0, 1.2, 0, .22, .15, .6, 9).ball('plain', STEEL, -.27, 1.42, 0, .1).ball('plain', STEEL, .27, 1.42, 0, .1).tube('plain', STEEL, -.3, 1.12, .02, .05, .05, .55, 6).tube('plain', STEEL, .3, 1.15, .12, .05, .05, .5, 6, .5)
    .ball('plain', STEEL, 0, 1.68, 0, .15, 1.15).box('plain', DARK, 0, 1.7, .13, .2, .035, .06).cone('plain', rgb('#b0304a'), 0, 1.95, -.03, .05, .3, 6).tube('plain', WOOD_D, .36, 1.2, .3, .02, .02, 2.2, 5).cone('plain', STEEL, .36, 2.42, .3, .07, .28, 4);
  k.at('gallery', 3.8, 8.3).box('plain', rgb('#7a2238'), 0, .012, 0, 1.1, .01, 3.6).box('plain', rgb('#c69a54'), 0, .016, 0, .9, .01, 3.4).box('plain', rgb('#8a2a44'), 0, .02, 0, .78, .01, 3.28);
  k.at('gallery', 8, 6.2).pane(gain(GREEN, .45), 0, -TRAPDOOR.depth + .05, 0, TRAPDOOR.x1 - TRAPDOOR.x0 - .06, TRAPDOOR.z1 - TRAPDOOR.z0 - .06, .3, 0, -Math.PI / 2);
  mousehole('gallery', [5, 9.9]); mousehole('gallery', [9.9, 5]);

  // Library: books to the ceiling, a moonlit window, a desk somebody left in a hurry.
  k.wall('library', [5.4, .8], 2.3).box('wood', WOOD_D, 0, 0, .03, 1.4, 1.8, .08).pane(gain(rgb('#5f84d8'), .6), 0, 0, .075, 1.2, 1.6).round(gain(rgb('#fff6d0'), 1.3), .28, .42, .09, .2).box('plain', DARK, 0, 0, .09, .05, 1.6, .03).box('plain', DARK, 0, .2, .09, 1.2, .05, .03).box('wood', WOOD_D, 0, -.95, .12, 1.6, .08, .24);
  k.at('library', 2, 3.5, Math.PI).box('wood', WOOD, 0, .76, 0, 1.35, .07, .62).box('wood', WOOD_D, -.47, .37, 0, .36, .72, .56).box('wood', WOOD_D, .47, .37, 0, .36, .72, .56).tube('plain', BRASS, -.3, .9, .1, .02, .06, .26, 6).tube('plain', gain(GREEN, .1), -.3, 1.05, .1, .16, .19, .1, 8).lit(gain(GREEN, .9), -.3, 1.01, .1, .1, .1, 1, .5)
    .box('plain', CREAM, .25, .81, .02, .36, .02, .26, .2).box('plain', rgb('#7a3040'), .28, .84, -.16, .24, .05, .17, -.3).box('plain', rgb('#3e6a8c'), .29, .89, -.16, .2, .04, .15, .4);
  k.at('library', 1.85, 1.7, Math.PI / 2).box('plain', rgb('#7a3040'), 0, .3, 0, .72, .26, .7).box('plain', rgb('#8a3a4c'), 0, .78, -.3, .72, .86, .16, 0, -.12).box('plain', rgb('#6a2838'), -.38, .5, 0, .14, .5, .7).box('plain', rgb('#6a2838'), .38, .5, 0, .14, .5, .7).tube('plain', WOOD_D, 0, .08, 0, .3, .3, .16, 8);
  k.at('library', 4.6, 2.3).tube('wood', WOOD, 0, .72, 0, .52, .52, .06, 14).tube('wood', WOOD_D, 0, .36, 0, .06, .09, .7, 8).tube('wood', WOOD_D, 0, .03, 0, .3, .34, .06, 10).tube('plain', BRASS, 0, .8, 0, .09, .12, .09, 8).lit(gain(rgb('#c58cff'), 1.3), 0, 1.02, 0, .17, .35);
  k.at('library', 7.3, 1.15).box('wood', WOOD, -.24, 1.45, 0, .05, 3, .07, 0, .13).box('wood', WOOD, .24, 1.45, 0, .05, 3, .07, 0, .13); for (let i = 0; i < 8; i++) k.box('wood', WOOD, 0, .3 + i * .36, -.04 * i - .02 + .18, .5, .04, .05);
  k.at('library', 7.6, 2.6).tube('plain', IRON, 0, 3.4, 0, .015, .015, .6, 5).cone('plain', BRASS, 0, 3.02, 0, .3, .24, 10).lit(FLAME, 0, 2.92, 0, .09, .25, 1);
  k.at('library', 4.75, 3.72).tube('plain', WOOD_D, 0, .4, 0, .03, .14, .8, 7).ball('plain', rgb('#4a8a8c'), 0, 1.02, 0, .26).ring('plain', BRASS, 0, 1.02, 0, .3, .015, .4);
  [['#c0503e', .0, 0, .42], ['#4f8f6a', .09, .4, .36], ['#d9a441', .17, -.3, .3], ['#4a6fb0', .24, .2, .26]].forEach(([colour, y, yaw, size]) => k.at('library', 5.3, 1.25).box('plain', rgb(colour as string), 0, (y as number) + .045, 0, size as number, .08, (size as number) * .72, yaw as number));
  mousehole('library', [3, 4.2]);

  // Secret Passage: low, bricked, forgotten. Beams overhead, a pipe along the wall, barrels at the dead end.
  for (let i = 0; i < 4; i++) k.at('passage', 10.9 + i * 1.3, 1.35).box('wood', WOOD_D, 0, 2.12, 0, .16, .16, 1.42);
  k.at('passage', 12.8, .86).tube('plain', BRASS, 0, 1.4, 0, .07, .07, 5, 8, 0, Math.PI / 2).tube('plain', BRASS, 1.2, 1.4, 0, .1, .1, .08, 8, 0, Math.PI / 2).tube('plain', BRASS, -1.6, 1.4, 0, .1, .1, .08, 8, 0, Math.PI / 2);
  k.wall('passage', [11.4, 2], 1.7).box('plain', IRON, 0, .05, .04, .08, .3, .05).box('plain', IRON, 0, .2, .14, .04, .04, .2).tube('plain', IRON, 0, .1, .22, .07, .07, .03, 6).tube('plain', IRON, 0, -.16, .22, .08, .08, .03, 6).lit(gain(rgb('#ffe28a'), 1.4), 0, -.03, .22, .06, .35, 1, 1.5);
  k.at('passage', 14.95, 1.05); barrel(0, -.1); barrel(-.02, .52); k.at('passage', 10.75, 1.72, .4); crate(0, 0, 0, .45, 0);

  // Rotunda: the hub. A stone gremlin holds the lamp; the shutter (world.ts) runs round the wall behind the columns.
  const [rx, rz] = STATUE;
  for (const degrees of [15, 75, 105, 165, 195, 255, 285, 345]) { const x = Math.cos(degrees * Math.PI / 180) * 3, z = Math.sin(degrees * Math.PI / 180) * 3; k.at('rotunda', rx + x, rz + z).tube('stone', CREAM, 0, 2.2, 0, .15, .17, 4, 10).box('stone', CREAM, 0, .12, 0, .44, .24, .44, -degrees * Math.PI / 180).box('stone', CREAM, 0, 4.28, 0, .46, .24, .46, -degrees * Math.PI / 180); }
  k.at('rotunda', rx, rz).ring('plain', BRASS, 0, 4.36, 0, 1.15, .07, Math.PI / 2, 24).round(gain(rgb('#5f84d8'), .6), 0, 4.385, 0, 1.12, Math.PI / 2).ring('plain', BRASS, 0, 2.6, 0, 2.81, .03, Math.PI / 2, 32).box('plain', DARK, 0, 4.37, 0, 2.2, .03, .05).box('plain', DARK, 0, 4.37, 0, .05, .03, 2.2).tube('stone', STONE, 0, .09, 0, .85, .92, .18, 16);
  // The statue faces the gallery door: a squat gremlin on a plinth, one arm up with the lamp.
  const JADE = rgb('#5f8a7c');
  k.at('rotunda', rx, rz, -Math.PI / 2).tube('stone', STONE, 0, .55, 0, .5, .58, .74, 12).tube('stone', CREAM, 0, .95, 0, .6, .5, .08, 12).ball('plain', JADE, 0, 1.38, 0, .37, 1.05).ball('plain', JADE, 0, 1.92, .03, .3, .92).cone('plain', JADE, -.4, 2, 0, .1, .44, 6, 0, 1.25).cone('plain', JADE, .4, 2, 0, .1, .44, 6, 0, -1.25)
    .ball('plain', JADE, -.2, 1.02, .16, .13, .6, 1, 1.5).ball('plain', JADE, .2, 1.02, .16, .13, .6, 1, 1.5).tube('plain', JADE, .4, 1.85, 0, .06, .08, .8, 6, 0, -.35).tube('plain', JADE, -.36, 1.3, .1, .06, .07, .5, 6, .5, .5).ball('plain', JADE, 0, 1.8, .27, .1, .5, 1.6, .6)
    .tube('plain', BRASS, .48, 2.42, 0, .09, .09, .04, 8).tube('plain', BRASS, .48, 2.18, 0, .1, .1, .04, 8).tube('plain', BRASS, .48, 2.52, 0, .012, .012, .16, 4).lit(FLAME, .48, 2.3, 0, .075, .3, 1, 1.3).lit(EYES, -.11, 1.98, .27, .042, .5).lit(EYES, .11, 1.98, .27, .042, .5);

  // Boiler Room: sunk three feet, hot, and the only room with a fire in it.
  k.at('boiler', BOILER[0], BOILER[1]).tube('plain', RUST, 0, 1.45, 0, .95, .95, 2.3, 18).ball('plain', RUST, 0, 2.6, 0, .95, .45).tube('plain', IRON, 0, .9, 0, .975, .975, .09, 18).tube('plain', IRON, 0, 2, 0, .975, .975, .09, 18).tube('plain', IRON, 0, .15, 0, .8, .9, .3, 12)
    .box('plain', IRON, 0, .78, -.93, .92, .76, .14).pane(FIRE, 0, .78, -1.005, .66, .5, .55).box('plain', IRON, -.17, .78, -1.02, .04, .52, .03).box('plain', IRON, .17, .78, -1.02, .04, .52, .03).box('plain', IRON, 0, .78, -1.02, .04, .52, .03)
    .tube('plain', IRON, 0, 3.35, 0, .2, .2, .9, 10).ring('plain', BRASS, .5, 1.75, -.83, .11, .02, 0).round(gain(CREAM, .9), .5, 1.75, -.86, .1, Math.PI).tube('plain', BRASS, -.62, 2.1, -.72, .04, .04, 1.5, 6).ring('plain', rgb('#c0403a'), -.62, 1.6, -.8, .13, .025, 0, 10);
  k.at('boiler', 13.3, 11.0).tube('plain', RUST, 0, 3.25, 0, .1, .1, 7.6, 8, 0, Math.PI / 2).tube('plain', BRASS, 0, 2.95, .05, .06, .06, 7.6, 8, 0, Math.PI / 2).tube('plain', RUST, 2.3, 1.62, 0, .1, .1, 3.25, 8).ring('plain', rgb('#c0403a'), 2.3, 1.3, .14, .16, .03, 0, 10).tube('plain', IRON, -2.6, 3.25, 0, .14, .14, .1, 8, 0, Math.PI / 2).tube('plain', IRON, 1.1, 3.25, 0, .14, .14, .1, 8, 0, Math.PI / 2);
  k.at('boiler', 11.3, 17.05).ball('plain', rgb('#1c1a22'), 0, .1, 0, .7, .5).ball('plain', rgb('#24212b'), .5, .05, -.25, .45, .5).ball('plain', rgb('#1c1a22'), -.45, .05, -.3, .4, .45).lit(gain(FIRE, .7), .2, .22, -.5, .04, .8).lit(gain(FIRE, .7), -.3, .2, -.42, .03, .8);
  k.at('boiler', 16.55, 11.45, .25); crate(0, 0, 0, .7, 0); crate(.72, 0, .1, .6, .5); crate(.1, .7, .05, .5, .9);
  k.at('boiler', 11.6, 12.7).tube('plain', IRON, 0, 3.2, 0, .015, .015, 1.2, 5).cone('plain', IRON, 0, 2.52, 0, .28, .2, 10).lit(FLAME, 0, 2.42, 0, .08, .2, 1);
  k.wall('boiler', [17.2, 16.6], 2.2).box('plain', IRON, 0, 0, .05, .2, .28, .1).lit(gain(rgb('#ff4a3a'), 1.6), 0, 0, .14, .08, .85);
  k.at('boiler', 9.62, 12.9).box('wood', WOOD, 0, .85, 0, .62, .07, 1.7).box('wood', WOOD_D, 0, .42, -.75, .5, .84, .1).box('wood', WOOD_D, 0, .42, .75, .5, .84, .1).box('plain', IRON, .05, .97, .4, .2, .16, .3).tube('plain', BRASS, -.05, 1, -.4, .05, .07, .22, 7);
  mousehole('boiler', [15.4, 17.75]);

  // The Gap: a split in the cellar floor with a green glow far down, a drawbridge over it, and the way out beyond.
  const edge = (x: number, from: number, to: number) => { const posts = Math.max(2, Math.round((to - from) / 1.4) + 1); for (let i = 0; i < posts; i++) k.at('gap', x, from + (to - from) * i / (posts - 1)).box('wood', WOOD_D, 0, .5, 0, .1, 1, .1); k.at('gap', x, (from + to) / 2).box('wood', WOOD, 0, .92, 0, .07, .07, to - from).box('wood', WOOD, 0, .52, 0, .05, .05, to - from); };
  edge(CHASM.x0 - .12, 10.45, CHASM.z - 1); edge(CHASM.x0 - .12, CHASM.z + 1, 17.35); edge(CHASM.x1 + .12, 10.4, CHASM.z - 1); edge(CHASM.x1 + .12, CHASM.z + 1, 17.5);
  for (const z of [-.95, .95]) k.at('gap', CHASM.x0 - .14, CHASM.z + z).box('wood', WOOD_D, 0, .6, 0, .2, 1.2, .2).ball('plain', BRASS, 0, 1.27, 0, .09).ring('plain', IRON, 0, .95, 0, .13, .02, 0, 10, 0);
  k.at('gap', (CHASM.x0 + CHASM.x1) / 2, 13.9).pane(gain(GREEN, .3), 0, -CHASM.depth + .1, 0, CHASM.x1 - CHASM.x0 - .1, 7.5, .3, 0, -Math.PI / 2);
  for (const [x, z, h] of [[21.7, 12, 1.5], [22.5, 13.3, 2.1], [22.2, 17, 1.2], [21.5, 16.9, .8]]) k.at('gap', x, z).tube('plain', IRON, 0, 3.6 - h / 2, 0, .02, .02, h, 5).ring('plain', IRON, 0, 3.55 - h, 0, .06, .015, 0, 8);
  torch('gap', [25.3, 13.95], 2.05); torch('gap', [25.3, 17.25], 2.05); sconce('gap', [19.1, 17], 2.1);
  // The Great Door's surround, and the night beyond it for when it opens.
  const out = PORTALS[GREAT_DOOR];
  k.at('gap', out.a.x, out.a.z, Math.atan2(out.a.nx, out.a.nz)).box('stone', STONE, -1.52, 1.6, .16, .5, 3.2, .4).box('stone', STONE, 1.52, 1.6, .16, .5, 3.2, .4).box('stone', STONE, 0, 3.32, .16, 3.9, .5, .46).box('stone', CREAM, 0, 3.34, .34, 1.9, .42, .14).disc('plain', DARK, -.6, 3.34, .412, .17, 12, 0).disc('plain', DARK, 0, 3.34, .412, .17, 12, 0).disc('plain', DARK, .6, 3.34, .412, .17, 12, 0)
    // A paper-theatre night in four layers: sky, moon and stars, hills with a tree, and the garden gate with its two lamps.
    .pane(gain(rgb('#141c4a'), 1.1), 0, 2.55, -1.76, 2.9, 1.5).pane(gain(rgb('#22346e'), 1.1), 0, 1.4, -1.75, 2.9, 1.4).pane(gain(rgb('#3d5596'), 1.05), 0, .82, -1.74, 2.9, .34)
    .round(gain(rgb('#4f66b0'), 1), .5, 2.3, -1.73, .54).round(gain(rgb('#fff6d0'), 1.5), .5, 2.3, -1.72, .36)
    .round(rgb('#0c1226'), -.8, -.02, -1.68, 1.05).round(rgb('#101a30'), .85, -.3, -1.64, 1.3).rod(rgb('#0a0f1e'), -1.02, 1.12, -1.66, .035, .5, 5).lit(rgb('#0a0f1e'), -1.02, 1.56, -1.66, .3, 0, 0, 1.25)
    .slab(rgb('#0a0f1e'), 0, .14, -1.58, 2.9, .5, .04).slab(rgb('#0a0f1e'), -.46, .7, -1.5, .1, .9, .1).slab(rgb('#0a0f1e'), .46, .7, -1.5, .1, .9, .1).lit(FLAME, -.46, 1.22, -1.5, .055, .5).lit(FLAME, .46, 1.22, -1.5, .055, .5);
  for (const [x, y, r] of [[-1.15, 3, .02], [-.62, 2.62, .013], [-.2, 3.1, .017], [.08, 2.5, .011], [1.1, 3.05, .02], [1.22, 2.25, .013], [-1.2, 2.15, .015], [-.42, 1.95, .011], [.92, 1.72, .013]]) k.lit(gain(CREAM, 1.5), x, y, -1.735, r, .8);
  mousehole('gap', [19.15, 11.2]);

  // Observatory: up a flight of stairs, under the roof. A telescope, an orrery (world.ts turns it), things under dust sheets.
  k.wall('attic', [20.8, .95], 1.9).ring('wood', WOOD_D, 0, 0, .05, .78, .08, 0, 24).round(gain(rgb('#8fb0f0'), .85), 0, 0, .04, .75).round(gain(rgb('#fff6d0'), 1.3), -.2, .22, .05, .24).box('plain', DARK, 0, 0, .06, .045, 1.5, .03).box('plain', DARK, 0, 0, .06, 1.5, .045, .03);
  for (let i = 0; i < 5; i++) k.at('attic', 22.4, 1.6 + i * 1.45).box('wood', WOOD_D, 0, 2.9, 0, 5.9, .2, .16);
  k.at('attic', 21, 2.45, .35).tube('plain', WOOD_D, -.22, .55, .12, .025, .025, 1.2, 5, .2, -.24).tube('plain', WOOD_D, .22, .55, .12, .025, .025, 1.2, 5, .2, .24).tube('plain', WOOD_D, 0, .55, -.25, .025, .025, 1.2, 5, -.3).ball('plain', BRASS, 0, 1.12, 0, .08)
    .tube('plain', BRASS, 0, 1.38, -.42, .1, .075, 1.5, 10, -1.05).tube('plain', BRASS, 0, 1.03, .2, .05, .05, .25, 8, -1.05);
  k.at('attic', 24.65, 7.3, .3).box('wood', WOOD, 0, .26, 0, .95, .52, .56).box('wood', WOOD_D, 0, .55, 0, .99, .08, .6).box('plain', BRASS, 0, .36, .285, .12, .14, .02).tube('plain', BRASS, .1, .78, 0, .025, .07, .38, 6).cone('plain', gain(rgb('#ffcf8a'), .5), .1, 1.06, 0, .2, .26, 10).lit(FLAME, .1, 1, 0, .07, .2, 1);
  k.wall('attic', [25.35, 6.2], 1.75).box('wood', WOOD_D, 0, 0, .03, 1.3, 1, .06).box('plain', rgb('#16204a'), 0, 0, .062, 1.16, .86, .02).ring('plain', gain(BRASS, .8), 0, 0, .075, .3, .008, 0, 20);
  for (const [x, y] of [[-.4, .25], [-.2, -.2], [.1, .3], [.35, .05], [.45, -.28], [-.05, .02], [.25, -.12]]) k.lit(gain(CREAM, 1.2), x, y, .08, .016, .7);
  k.at('attic', 20.1, 1.9, .5).ball('plain', CREAM, 0, .5, 0, .55, .95, 1, .8).cone('plain', CREAM, 0, 1.15, -.1, .42, .7, 9).ball('plain', CREAM, .1, .2, .5, .3, .5, 1.2);
  k.at('attic', 24.5, 2.2, -.3).ball('plain', rgb('#d8cfb8'), 0, .42, 0, .6, .7, 1.1, .7).ball('plain', rgb('#d8cfb8'), 0, .8, 0, .34, .5);
  mousehole('attic', [22.2, 8.1]);

  let count = 0;
  for (const lamp of LAMPS) if (lamp.glow) halos.set(count++, lamp.at[0], lamp.at[1], lamp.at[2], lamp.glow * 1.5, rgb(lamp.color), .38, .3, 1);
  // Light that never goes out: moonlit windows, the furnace, the glow from below.
  for (const [x, y, z, size, colour, power] of [[5.4, 2.3, 1, 2.4, '#8fb4ff', .32], [20.8, 3.1, 1.3, 2.6, '#9fc0ff', .34], [14.2, 4.2, 6, 3.2, '#8fc8ff', .12], [BOILER[0], -.1, BOILER[1] - 1.1, 1.8, '#ff7a1e', .6], [22.1, -1.2, 13.9, 5.5, '#4dff86', .16], [8, -1, 6.2, 2.4, '#58ff8a', .22], [4.6, 1.02, 2.3, .9, '#c58cff', .5]] as const) halos.set(count++, x, y, z, size, rgb(colour), power, .15);
  halos.commit(count);
  return count;
}
export const HALOS = LAMPS.length + 8;
/** Where the moving parts hang: the clock's pendulum, the statue, the boiler, the orrery. */
export const CLOCK = { at: [.9, 12.5] as P2 }, STATUE: P2 = [14.2, 6], BOILER: P2 = [13.1, 16.75], ORRERY: readonly [number, number, number] = [22.5, 3.75, 5];
