/**
 * Everything in a house that never moves: door frames, vent grilles, furniture, lamps, and each house's own set dressing.
 * It all goes into the same few meshes as the walls (see `build.ts`), so a furnished house costs no more draw calls than an
 * empty one. Places that the moving parts in `world.ts` hang from are exported at the bottom.
 */
import { BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, Euler, Matrix4, OctahedronGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { passagesOf, rgb, type Kind, type Mesher } from './build';
import type { Glow, Sprites } from './fx';
import { SILL, WINDOW_H, WINDOW_W, WINDOWS } from './garden';
import { VENT_HEIGHT, wallSpot, type House, type P2 } from './house';

type RoomId = string;

type Rgb = readonly [number, number, number];
const gain = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];
const BRASS = rgb('#d0a850'), IRON = rgb('#4a5060'), STEEL = rgb('#9aa4ba'), DARK = rgb('#15111a'), WOOD = rgb('#8a5c3c'), WOOD_D = rgb('#4e3224'), CREAM = rgb('#efe3c4'), GOLD = rgb('#e0b85c'), STONE = rgb('#9a9aa8'), RUST = rgb('#9a5234');
const FLAME = gain(rgb('#ffb54a'), 1.7), EYES = gain(rgb('#fff27a'), 1.4), FIRE = gain(rgb('#ff6a1e'), 1.9), GREEN = gain(rgb('#63ff9a'), 1.1);
const local = new Matrix4(), world = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(), t = new Vector3();

/** Places primitives in a movable local frame: a spot on the floor, or a spot on a wall with +z pointing into the room. */
export class Kit {
  private base = new Matrix4(); private rooms: RoomId[] | null = null;
  constructor(private m: Mesher, private glow: Glow, private house: House) {}
  at(room: RoomId, x: number, z: number, yaw = 0, y = 0) { this.rooms = [room]; this.base.compose(t.set(x, this.house.room[room].y + y, z), q.setFromEuler(e.set(0, yaw, 0)), s.set(1, 1, 1)); return this; }
  /** No room: for a part that moves. It is lit as if in good light, and by the lantern. */
  free(x = 0, y = 0, z = 0, yaw = 0) { this.rooms = null; this.base.compose(t.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), s.set(1, 1, 1)); return this; }
  wall(room: RoomId, at: P2, y = 0) { const spot = wallSpot(this.house.room[room], at); return this.at(room, spot.x, spot.z, Math.atan2(spot.nx, spot.nz), y); }
  private put(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) { return world.multiplyMatrices(this.base, local.compose(t.set(x, y, z), q.setFromEuler(e.set(pitch, yaw, roll, 'YXZ')), s.set(sx, sy, sz))); }
  private solid(kind: Kind, tint: Rgb, geometry: BufferGeometry, matrix: Matrix4) { this.m.add(kind, geometry, matrix, tint, this.rooms); return this; }
  box(kind: Kind, tint: Rgb, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, pitch = 0, roll = 0) { return this.solid(kind, tint, new BoxGeometry(sx, sy, sz), this.put(x, y, z, yaw, pitch, roll)); }
  /** A cylinder standing on its axis (y); `pitch` lays it along z, `roll` along x. */
  tube(kind: Kind, tint: Rgb, x: number, y: number, z: number, top: number, bottom: number, h: number, sides = 10, pitch = 0, roll = 0, yaw = 0) { return this.solid(kind, tint, new CylinderGeometry(top, bottom, h, sides, 1), this.put(x, y, z, yaw, pitch, roll)); }
  ball(kind: Kind, tint: Rgb, x: number, y: number, z: number, r: number, sy = 1, sx = 1, sz = 1, pitch = 0, roll = 0) { return this.solid(kind, tint, new SphereGeometry(r, 10, 7), this.put(x, y, z, 0, pitch, roll, sx, sy, sz)); }
  leaf(tint: Rgb, x: number, y: number, z: number, size: number, pitch: number, roll: number) {
    return this.solid('plain', tint, new OctahedronGeometry(1), this.put(x, y, z, 0, pitch, roll, size * .5, size, size * .26));
  }
  cone(kind: Kind, tint: Rgb, x: number, y: number, z: number, r: number, h: number, sides = 10, pitch = 0, roll = 0, deep = 1) { return this.solid(kind, tint, new ConeGeometry(r, h, sides), this.put(x, y, z, 0, pitch, roll, 1, 1, deep)); }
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
/** Omit hanging lights and opaque roof panes from the cutaway and phone cameras. */
export function glassRoof(k: Kit, house: House) {
  // Ribbed glass roof lights, hanging brass cages and a lantern in each bay.
  for (const room of house.rooms) {
    const x = room.poly.reduce((sum, p) => sum + p[0], 0) / room.poly.length, z = room.poly.reduce((sum, p) => sum + p[1], 0) / room.poly.length;
    const light = house.lamps.find(lamp => lamp.room === room.id && lamp.at[1] > 2)!;
    const y = light.at[1] - room.y;
    k.at(room.id, x, z).pane(rgb('#46569a'), 0, room.h - .018, 0, 3.8, 3.8, 0, 0, Math.PI / 2);
    for (const i of [-1.9, -.95, 0, .95, 1.9]) {
      k.box('plain', BRASS, i, room.h - .05, 0, .067, .117, 3.87).box('plain', BRASS, 0, room.h - .053, i, 3.87, .119, .062);
    }
    k.tube('plain', BRASS, 0, (room.h + y) / 2, 0, .03, .03, room.h - y, 7)
      .ring('plain', BRASS, 0, y, 0, .35, .036).ring('plain', BRASS, 0, y, 0, .35, .037, 0)
      .lit(rgb(light.color), 0, y, 0, .217, .12, 1, 1.27);
  }
}

export function dress(m: Mesher, glow: Glow, halos: Sprites, house: House) {
  const k = new Kit(m, glow, house), extras: (readonly [number, number, number, number, string, number])[] = [];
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
  passagesOf(house).forEach(passage => {
    const door = house.doors[passage.door], portal = house.portals[passage.door], GREAT_DOOR = house.greatDoor, ROOM = house.room, sides: [RoomId, typeof portal.a][] = [[door.a, portal.a]]; if (door.b !== 'out') sides.push([door.b, portal.b]);
    for (const [room, side] of sides) {
      const h = passage.top - ROOM[room].y, half = door.w / 2 + .09, tint = passage.door === GREAT_DOOR ? STONE : WOOD_D, kind: Kind = passage.door === GREAT_DOOR ? 'stone' : 'wood';
      k.at(room, side.x, side.z, Math.atan2(side.nx, side.nz)).box(kind, tint, -half, h / 2, .05, .18, h, .14).box(kind, tint, half, h / 2, .05, .18, h, .14).box(kind, tint, 0, h + .1, .06, door.w + .5, .2, .18);
      const sign = room === door.a ? door.b : door.a;
      for (const post of [-half, half]) {
        for (const y of [.14, h - .09]) k.box('plain', BRASS, post, y, .085, .235, .09, .19);
        k.box('plain', WOOD, post, h / 2, .129, .064, h - .4, .024);
      }
      if (sign !== 'out') {
        const colour = rgb(ROOM[sign].tone);
        k.box('plain', BRASS, 0, h + .1, .156, .72, .218, .035)
          .box('plain', colour, 0, h + .1, .181, .66, .163, .031)
          .slab(gain(colour, 1.9), 0, h + .1, .21, .12, .12, .03, 0, 0, Math.PI / 4);
      }
    }
  });
  // Vent grilles: a brass frame round a dark hole. The flap and whoever is behind it are in world.ts.
  for (const vent of house.vents) k.at(vent.room, vent.x, vent.z, Math.atan2(vent.nx, vent.nz), VENT_HEIGHT).box('plain', DARK, 0, 0, .012, .7, .5, .02).box('plain', BRASS, 0, .28, .03, .82, .07, .06).box('plain', BRASS, 0, -.28, .03, .82, .07, .06).box('plain', BRASS, -.38, 0, .03, .07, .56, .06).box('plain', BRASS, .38, 0, .03, .07, .56, .06);
  // Whatever glows at the bottom of each hole in the floor.
  for (const hole of house.pits) if (hole.glow) { const xs = hole.poly.map(p => p[0]).sort((a, b) => a - b), zs = hole.poly.map(p => p[1]).sort((a, b) => a - b), n = hole.poly.length; k.at(hole.room, (xs[0] + xs[n - 1]) / 2, (zs[0] + zs[n - 1]) / 2).pane(gain(rgb(hole.glow), .36), 0, -hole.depth + .08, 0, xs[n - 1] - xs[0] - .08, zs[n - 1] - zs[0] - .08, .3, 0, -Math.PI / 2); }
  // The Great Door's surround, and the night beyond it for when it opens.
  const out = house.portals[house.greatDoor];
  k.at(house.doors[house.greatDoor].a, out.a.x, out.a.z, Math.atan2(out.a.nx, out.a.nz)).box('stone', STONE, -1.52, 1.6, .16, .5, 3.2, .4).box('stone', STONE, 1.52, 1.6, .16, .5, 3.2, .4).box('stone', STONE, 0, 3.32, .16, 3.9, .5, .46).box('stone', CREAM, 0, 3.34, .34, 1.9, .42, .14).disc('plain', DARK, -.6, 3.34, .412, .17, 12, 0).disc('plain', DARK, 0, 3.34, .412, .17, 12, 0).disc('plain', DARK, .6, 3.34, .412, .17, 12, 0)
    // A paper-theatre night in four layers: sky, moon and stars, hills with a tree, and the garden gate with its two lamps.
    .pane(gain(rgb('#141c4a'), 1.1), 0, 2.55, -1.76, 2.9, 1.5).pane(gain(rgb('#22346e'), 1.1), 0, 1.4, -1.75, 2.9, 1.4).pane(gain(rgb('#3d5596'), 1.05), 0, .82, -1.74, 2.9, .34)
    .round(gain(rgb('#4f66b0'), 1), .5, 2.3, -1.73, .54).round(gain(rgb('#fff6d0'), 1.5), .5, 2.3, -1.72, .36)
    .round(rgb('#0c1226'), -.8, -.02, -1.68, 1.05).round(rgb('#101a30'), .85, -.3, -1.64, 1.3).rod(rgb('#0a0f1e'), -1.02, 1.12, -1.66, .035, .5, 5).lit(rgb('#0a0f1e'), -1.02, 1.56, -1.66, .3, 0, 0, 1.25)
    .slab(rgb('#0a0f1e'), 0, .14, -1.58, 2.9, .5, .04).slab(rgb('#0a0f1e'), -.46, .7, -1.5, .1, .9, .1).slab(rgb('#0a0f1e'), .46, .7, -1.5, .1, .9, .1).lit(FLAME, -.46, 1.22, -1.5, .055, .5).lit(FLAME, .46, 1.22, -1.5, .055, .5);
  for (const [x, y, r] of [[-1.15, 3, .02], [-.62, 2.62, .013], [-.2, 3.1, .017], [.08, 2.5, .011], [1.1, 3.05, .02], [1.22, 2.25, .013], [-1.2, 2.15, .015], [-.42, 1.95, .011], [.92, 1.72, .013]]) k.lit(gain(CREAM, 1.5), x, y, -1.735, r, .8);

  if (house.id === 'crookback') {
  const CHASM = { x0: 21, x1: 23.2, z: 15.6 };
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
  for (const [x, z, h] of [[21.7, 12, 1.5], [22.5, 13.3, 2.1], [22.2, 17, 1.2], [21.5, 16.9, .8]]) k.at('gap', x, z).tube('plain', IRON, 0, 3.6 - h / 2, 0, .02, .02, h, 5).ring('plain', IRON, 0, 3.55 - h, 0, .06, .015, 0, 8);
  torch('gap', [25.3, 13.95], 2.05); torch('gap', [25.3, 17.25], 2.05); sconce('gap', [19.1, 17], 2.1);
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

  extras.push([5.4, 2.3, 1, 2.4, '#8fb4ff', .32], [20.8, 3.1, 1.3, 2.6, '#9fc0ff', .34], [14.2, 4.2, 6, 3.2, '#8fc8ff', .12], [BOILER[0], -.1, BOILER[1] - 1.1, 1.8, '#ff7a1e', .6], [22.1, -1.2, 13.9, 5.5, '#4dff86', .16], [8, -1, 6.2, 2.4, '#58ff8a', .22], [4.6, 1.02, 2.3, .9, '#c58cff', .5]);
  } else if (house.id === 'playhouse') {
  const RED = rgb('#b0283e'), PLUM = rgb('#6a4a7c'), NIGHT = rgb('#22203a');
  const poster = (room: RoomId, at: P2, y: number, colour: string, w = .7, h = 1) => k.wall(room, at, y).box('wood', GOLD, 0, 0, .025, w + .12, h + .12, .05).box('plain', rgb(colour), 0, 0, .052, w, h, .02).box('plain', CREAM, 0, h * .3, .064, w * .7, h * .12, .01).ball('plain', rgb('#1f1826'), 0, -h * .08, .06, w * .26, 1.15, 1, .1).box('plain', CREAM, 0, -h * .38, .064, w * .5, h * .06, .01);
  const pendant = (room: RoomId, x: number, z: number, y: number, drop: number, shade: Rgb) => k.at(room, x, z).tube('plain', IRON, 0, y + drop / 2 + .18, 0, .012, .012, drop, 5).cone('plain', shade, 0, y + .08, 0, .3, .22, 12).lit(FLAME, 0, y - .02, 0, .08, .2, 1);
  /** A painted scenery flat leaning back against whatever is behind the frame. */
  const flat = (x: number, z: number, yaw: number, colour: string, w = 1.5, h = 2.6) => k.box('wood', WOOD, x, h / 2, z, w, h, .06, yaw, -.12).box('plain', rgb(colour), x, h / 2, z + .02, w - .14, h - .14, .06, yaw, -.12);

  // Box Office: a ticket booth with its lamp still on, tonight's bill on an easel, posters for shows nobody remembers.
  pendant('box', 3.5, 16, 2.6, .4, RED); sconce('box', [1, 14.2], 1.9);
  k.at('box', 5.25, 14.25).box('wood', WOOD_D, 0, .55, 0, 1.3, 1.1, 1.3).box('wood', WOOD, 0, 1.13, 0, 1.42, .07, 1.42).box('plain', RED, 0, 2.45, 0, 1.5, .24, 1.5).box('plain', CREAM, 0, 2.45, .76, 1.1, .13, .02).box('plain', BRASS, 0, 1.2, .68, .5, .05, .1).pane(gain(rgb('#ffd890'), .75), 0, 1.78, -.3, 1, 1.05, .1);
  for (const [x, z] of [[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]]) k.box('wood', WOOD_D, x, 1.75, z, .1, 1.2, .1); for (let i = 0; i < 5; i++) k.tube('plain', BRASS, -.36 + i * .18, 1.75, .6, .012, .012, 1.1, 4);
  k.at('box', 1.8, 14.05, .7).box('wood', WOOD_D, -.26, .75, 0, .05, 1.5, .05, 0, -.14).box('wood', WOOD_D, .26, .75, 0, .05, 1.5, .05, 0, -.14).box('wood', WOOD_D, 0, .72, -.34, .05, 1.45, .05, 0, .3).box('plain', CREAM, 0, 1.02, .06, .72, .92, .03, 0, -.14).box('plain', RED, 0, 1.26, .09, .52, .12, .02, 0, -.14).box('plain', DARK, 0, 1, .09, .44, .05, .02, 0, -.14).box('plain', DARK, 0, .86, .09, .36, .05, .02, 0, -.14);
  k.wall('box', [5.1, 18.5]).box('wood', rgb('#5a2e2e'), 0, 1.15, .05, 1.3, 2.3, .1).box('wood', WOOD, 0, 1.5, .13, 1.7, .2, .05, 0, 0, .28).box('wood', WOOD, 0, .9, .13, 1.7, .2, .05, 0, 0, -.24).box('wood', WOOD_D, 0, 2.42, .08, 1.62, .18, .18).ball('plain', BRASS, .48, 1.1, .14, .06);
  k.at('box', 3.6, 16.1).box('plain', rgb('#7a2238'), 0, .012, 0, 4.4, .01, 1.3).box('plain', rgb('#c69a54'), 0, .016, 0, 4.2, .01, 1.1).box('plain', RED, 0, .02, 0, 4.08, .01, .98);
  poster('box', [5.2, 13.5], 1.75, '#d8a03c'); poster('box', [2, 13.5], 1.7, '#3c7a8c', .6, .85); poster('box', [1, 17.3], 1.7, '#6a4a8c'); poster('box', [2, 18.5], 1.7, '#b0483c', .6, .85); mousehole('box', [4.3, 18.5]);

  // Green Room: a mirror ringed with bulbs, a sagging sofa, a rail of costumes for a show that closed.
  pendant('green', 3.5, 9.2, 2.5, .3, rgb('#3e6a4a'));
  k.wall('green', [6, 7.4]).box('wood', WOOD, 0, .78, .3, 1.5, .06, .55).box('wood', WOOD_D, -.65, .39, .3, .08, .78, .5).box('wood', WOOD_D, .65, .39, .3, .08, .78, .5).box('wood', GOLD, 0, 1.55, .04, 1.2, 1.2, .06).pane(gain(rgb('#bfe6ff'), .5), 0, 1.55, .075, 1.04, 1.04).box('plain', RED, -.4, .86, .3, .1, .1, .1).tube('plain', CREAM, .3, .87, .34, .04, .05, .12, 6).tube('plain', rgb('#3c7a8c'), .1, .9, .22, .03, .03, .18, 6);
  for (let i = 0; i < 11; i++) { const [x, y] = i < 4 ? [-.6, 1.1 + i * .3] : i < 8 ? [.6, 1.1 + (i - 4) * .3] : [(i - 9) * .4, 2.15]; k.lit(gain(rgb('#fff0c0'), 1.5), x, y, .1, .045, .15, 1); }
  k.at('green', 5.05, 7.45).tube('plain', PLUM, 0, .48, 0, .2, .2, .1, 10).tube('wood', WOOD_D, 0, .22, 0, .04, .12, .44, 6);
  k.at('green', 1.55, 10.4, Math.PI / 2).box('plain', PLUM, 0, .28, 0, 1.9, .3, .8).box('plain', rgb('#5a3c6c'), 0, .7, -.32, 1.9, .7, .2, 0, -.1).box('plain', rgb('#5a3c6c'), -.98, .45, 0, .2, .55, .8).box('plain', rgb('#5a3c6c'), .98, .45, 0, .2, .55, .8).ball('plain', rgb('#d8a03c'), -.5, .55, .05, .25, .5).ball('plain', rgb('#3c7a8c'), .45, .55, .05, .25, .5);
  k.at('green', 1.9, 6.95).tube('plain', IRON, -.62, .85, 0, .02, .02, 1.7, 6).tube('plain', IRON, .62, .85, 0, .02, .02, 1.7, 6).tube('plain', IRON, 0, 1.7, 0, .02, .02, 1.3, 6, 0, Math.PI / 2);
  ['#c0503e', '#d9a441', '#4f8f6a', '#4a6fb0', '#8d5aa8'].forEach((colour, i) => k.cone('plain', rgb(colour), -.48 + i * .24, 1.18, 0, .17, .95, 7).ball('plain', rgb(colour), -.48 + i * .24, 1.62, 0, .07));
  k.at('green', 5.45, 11.25, -.5).box('wood', WOOD, -.55, .85, .12, .6, 1.7, .04, .5).box('wood', WOOD, 0, .85, 0, .6, 1.7, .04, -.5).box('wood', WOOD, .55, .85, .12, .6, 1.7, .04, .5).box('plain', rgb('#c8a070'), -.55, .95, .13, .46, 1.3, .045, .5).box('plain', rgb('#c8a070'), 0, .95, .01, .46, 1.3, .045, -.5).box('plain', rgb('#c8a070'), .55, .95, .13, .46, 1.3, .045, .5);
  poster('green', [1, 7.6], 1.7, '#b0483c'); poster('green', [4.9, 12], 1.7, '#d8a03c', .6, .85); mousehole('green', [2, 12]);

  // Backstage: flats against the wall, sandbags on their ropes, a pin rail, and the ghost light left burning.
  pendant('backstage', 3.5, 2.8, 2.7, .25, rgb('#4a3a6a')); pendant('backstage', 14.4, 2.8, 2.7, .25, IRON);
  k.at('backstage', 6.7, 4.3, Math.PI); flat(0, 0, 0, '#3c7a8c'); flat(.55, .12, .06, '#d8a03c', 1.3, 2.3); flat(-.6, .22, -.05, '#6a8c4a', 1.2, 2);
  k.at('backstage', 12.5, 1.12).box('wood', WOOD_D, 0, 1.1, 0, 11, .1, .14); for (let i = 0; i < 12; i++) if (i !== 2 && i !== 3) k.tube('wood', WOOD, -5 + i * .9, 1.16, 0, .025, .025, .3, 5).tube('plain', CREAM, -5 + i * .9, 2.2, 0, .01, .01, 1.9, 4);
  for (const x of [8.2, 11.6, 16.4]) k.at('backstage', x, 1.5).tube('plain', CREAM, 0, 2.6, 0, .012, .012, 1.2, 4).ball('plain', rgb('#b09a70'), 0, 1.85, 0, .17, 1.4).ring('plain', IRON, 0, 2.1, 0, .05, .012, 0, 8);
  k.at('backstage', 16.3, 4.1).tube('plain', IRON, 0, .04, 0, .22, .26, .08, 10).tube('plain', IRON, 0, .85, 0, .02, .02, 1.6, 6).ring('plain', IRON, 0, 1.76, 0, .13, .01, 0, 10).lit(gain(rgb('#fff0c0'), 1.7), 0, 1.76, 0, .09, .25, 1);
  k.at('backstage', 15.3, 1.55).box('wood', WOOD, 0, .8, 0, 1.5, .06, .6).box('wood', WOOD_D, -.68, .4, 0, .06, .8, .5).box('wood', WOOD_D, .68, .4, 0, .06, .8, .5).ball('plain', rgb('#e8d8b8'), -.4, .97, 0, .14, 1.1).ring('plain', GOLD, .05, .9, 0, .13, .03).cone('plain', GOLD, .05, .98, 0, .13, .12, 5).tube('plain', rgb('#3c7a5a'), .45, .97, .05, .03, .06, .28, 6);
  k.at('backstage', 12.2, 4.35, Math.PI).box('wood', WOOD, -.24, 1.35, 0, .05, 2.8, .07, 0, .13).box('wood', WOOD, .24, 1.35, 0, .05, 2.8, .07, 0, .13); for (let i = 0; i < 7; i++) k.box('wood', WOOD, 0, .3 + i * .36, -.04 * i - .02 + .16, .5, .04, .05);
  k.at('backstage', 20.7, 4.1, -.2).box('wood', WOOD, 0, .26, 0, 1, .52, .56).box('wood', WOOD_D, 0, .55, 0, 1.04, .08, .6).box('plain', BRASS, 0, .36, .285, .12, .14, .02);
  k.wall('backstage', [21.2, 1], 2.2).box('wood', WOOD_D, 0, 0, .03, .9, 1.1, .06).pane(gain(rgb('#5f84d8'), .6), 0, 0, .065, .76, .96).box('plain', DARK, 0, 0, .08, .04, .96, .02);
  for (const x of [9.06, 10.74]) k.at('backstage', x, 2.8).box('plain', rgb('#d8b03c'), 0, .012, 0, .14, .01, 3.5); for (let i = 0; i < 7; i++) for (const x of [9.06, 10.74]) k.at('backstage', x, 1.3 + i * .5).box('plain', DARK, 0, .016, 0, .14, .01, .2, .5);
  poster('backstage', [1, 2], 1.7, '#6a4a8c'); mousehole('backstage', [14, 4.6]);

  // Stalls: three rows of tip-up seats, a chandelier, and the gilded arch the safety curtain comes down in.
  for (let row = 0; row < 3; row++) for (let seat = 0; seat < 8; seat++) k.at('stalls', 9.55 + row * .92, 10.75 + seat * .64, Math.PI / 2).box('plain', RED, 0, .42, .05, .5, .1, .46).box('plain', RED, 0, .78, -.2, .5, .7, .1, 0, -.12).box('wood', WOOD_D, -.28, .35, 0, .06, .7, .5).box('wood', WOOD_D, .28, .35, 0, .06, .7, .5);
  k.at('stalls', 10.5, 12.8).tube('plain', IRON, 0, 4.35, 0, .02, .02, .5, 5).ring('plain', BRASS, 0, 4, 0, .75, .045).ring('plain', BRASS, 0, 4.16, 0, .4, .035).ball('plain', BRASS, 0, 3.88, 0, .14);
  for (let i = 0; i < 8; i++) { const x = Math.cos(i * Math.PI / 4) * .75, z = Math.sin(i * Math.PI / 4) * .75; k.tube('plain', CREAM, x, 4.12, z, .03, .03, .18, 6).lit(FLAME, x, 4.27, z, .05, .45, 1, 1.6).box('plain', BRASS, x / 2, 4.02, z / 2, .76, .025, .025, -i * Math.PI / 4).ball('plain', gain(rgb('#bfe6ff'), .9), x * .8, 3.82, z * .8, .045, 1.7); }
  sconce('stalls', [7, 9], 2); sconce('stalls', [7, 16.6], 2);
  const arch = house.portals[4].a;
  k.at('stalls', arch.x, arch.z, Math.atan2(arch.nx, arch.nz)).box('plain', GOLD, -1.58, 1.6, .14, .4, 3.2, .3).box('plain', GOLD, 1.58, 1.6, .14, .4, 3.2, .3).box('plain', GOLD, 0, 3.12, .15, 3.9, .5, .34).ball('plain', GOLD, 0, 3.55, .2, .5, .7, 1.5, .4).box('plain', RED, -1.2, 2.72, .2, .55, .42, .12, 0, 0, .5).box('plain', RED, 1.2, 2.72, .2, .55, .42, .12, 0, 0, -.5).box('plain', RED, 0, 2.8, .2, 2.3, .16, .12)
    .ball('plain', gain(rgb('#fff2c0'), .5), -1.58, 1.12, .42, .13).ball('plain', gain(rgb('#fff2c0'), .5), 1.58, 1.12, .42, .13).lit(gain(rgb('#fff2c0'), 1.5), -1.58, 1.12, .42, .1, .15, 1).lit(gain(rgb('#fff2c0'), 1.5), 1.58, 1.12, .42, .1, .15, 1);
  k.wall('stalls', [7, 16], 2.55).box('plain', DARK, 0, 0, .03, .62, .26, .05).slab(gain(rgb('#3cff8a'), .9), 0, 0, .06, .5, .16, .02);
  poster('stalls', [10.5, 18.5], 1.9, '#d8a03c', .9, 1.2); poster('stalls', [7, 12.8], 1.9, '#3c7a8c', .8, 1.1); mousehole('stalls', [14, 13]);

  // Stage: footlights along the front, a batten of coloured spots, wing flats in the corners. The revolve is in world.ts.
  for (const z of [6.85, 7.4, 7.95, 11.05, 11.6, 12.15]) k.at('stage', 15.5, z, Math.PI / 2).ball('plain', BRASS, 0, .1, 0, .14, .8).lit(gain(rgb('#ffd27a'), 1.5), 0, .14, .07, .07, .2, 1);
  k.at('stage', 18.5, 9.5).tube('plain', IRON, 0, 3.95, 0, .03, .03, 5.6, 6, Math.PI / 2).tube('plain', IRON, 0, 4.12, -2.4, .012, .012, .34, 4).tube('plain', IRON, 0, 4.12, 2.4, .012, .012, .34, 4);
  ['#ff5a6a', '#ffd27a', '#7ab0ff', '#ffd27a', '#8dffa0'].forEach((colour, i) => k.tube('plain', NIGHT, 0, 3.74, -2 + i, .13, .17, .32, 9, 0, 0).lit(gain(rgb(colour), 1.5), 0, 3.56, -2 + i, .12, .1, 1, .35));
  for (const [x, z, yaw] of [[15.95, 6.75, .7], [21.05, 6.75, -.7], [21.05, 12.25, .7], [15.95, 12.25, -.7]]) k.at('stage', x, z, yaw).box('wood', WOOD_D, 0, 1.65, -.05, 1.2, 3.3, .05).box('plain', NIGHT, 0, 1.65, 0, 1.1, 3.2, .06);
  k.wall('stage', [21.8, 7.4], 3.2).round(gain(rgb('#fff6d0'), 1.1), 0, 0, .06, .34).round(gain(rgb('#4a4a7c'), .9), .13, .06, .07, .3);
  for (const [x, y, r] of [[-.9, .5, .02], [.7, .6, .016], [1.5, .1, .02], [2.6, .55, .014], [3.3, -.1, .02], [4.2, .45, .016], [-.6, -.3, .014], [2.1, -.4, .018]]) k.lit(gain(CREAM, 1.5), x, y, .05, r, .8);

  // Prop Cellar: under the stage. Shelves of heads and crowns, a paper moon, a throne nobody sits in.
  pendant('cellar', 18.5, 16.8, 2.4, .15, IRON); sconce('cellar', [15.4, 18], 1.4);
  k.wall('cellar', [18.3, 18.5]); for (const x of [-1.5, 0, 1.5]) k.box('wood', WOOD_D, x, 1.1, .2, .08, 2.2, .4); for (let i = 0; i < 3; i++) k.box('wood', WOOD, 0, .5 + i * .75, .2, 3.08, .06, .42);
  k.ball('plain', rgb('#e8d8b8'), -1.1, .74, .2, .19, 1.15).lit(EYES, -1.17, .78, .37, .025, .6).lit(EYES, -1.03, .78, .37, .025, .6).ball('plain', rgb('#7fb08a'), -.45, .72, .2, .17, 1.1).cone('plain', RED, -.45, .98, .2, .14, .3, 6).ring('plain', GOLD, .5, .6, .2, .15, .035).cone('plain', GOLD, .5, .7, .2, .15, .14, 6).tube('plain', rgb('#3c7a5a'), 1.1, .68, .2, .04, .08, .3, 6)
    .ball('plain', rgb('#c8a070'), .9, 1.5, .2, .2, 1.1).box('plain', rgb('#4a6fb0'), -.8, 1.38, .2, .5, .2, .3).box('plain', rgb('#c0503e'), -.75, 1.56, .2, .4, .16, .28, .3).tube('plain', BRASS, 0, 1.45, .2, .1, .14, .34, 8).ball('plain', rgb('#e8d8b8'), .3, 2.22, .2, .18, 1.1).tube('plain', DARK, -.9, 2.2, .2, .2, .2, .3, 10);
  k.wall('cellar', [21.6, 15.5], 1.5).ring('wood', WOOD_D, 0, 0, .04, .52, .04, 0, 20).round(gain(rgb('#fff6d0'), .9), 0, 0, .05, .5).round(gain(rgb('#d8cfa0'), .8), -.15, .12, .06, .1).round(gain(rgb('#d8cfa0'), .8), .18, -.1, .06, .14);
  k.at('cellar', 20.95, 18, Math.PI + .5).box('plain', RED, 0, .5, 0, .7, .14, .6).box('wood', GOLD, 0, .25, 0, .76, .44, .66).box('wood', GOLD, 0, 1.2, -.3, .76, 1.6, .1).box('plain', RED, 0, 1.15, -.24, .54, 1.1, .04).box('wood', GOLD, -.38, .72, 0, .1, .4, .6).box('wood', GOLD, .38, .72, 0, .1, .4, .6).ball('plain', GOLD, -.3, 2.06, -.3, .09).ball('plain', GOLD, .3, 2.06, -.3, .09);
  k.at('cellar', 16.1, 15.4, .3); crate(0, 0, 0, .7, 0); crate(.1, .7, .05, .5, .6); k.at('cellar', 17.2, 15.3); barrel(0, 0);
  mousehole('cellar', [20, 14.8]);

  // Scene Dock: the slot the scenery goes down, a catwalk across it, and the loading door to the street.
  const rail = (z: number, x0: number, x1: number) => k.at('dock', (x0 + x1) / 2, z).box('wood', WOOD_D, -(x1 - x0) / 2, .5, 0, .1, 1, .1).box('wood', WOOD_D, (x1 - x0) / 2, .5, 0, .1, 1, .1).box('wood', WOOD, 0, .92, 0, x1 - x0, .07, .07).box('wood', WOOD, 0, .52, 0, x1 - x0, .05, .05);
  for (const z of [5.08, 7.52]) { rail(z, 23.55, 24.35); rail(z, 26.45, 27.25); }
  for (const x of [-.95, .95]) k.at('dock', 25.4 + x, 5.04).box('wood', WOOD_D, 0, .6, 0, .2, 1.2, .2).ball('plain', BRASS, 0, 1.27, 0, .09).ring('plain', IRON, 0, .95, 0, .13, .02, 0, 10, 0);
  for (const [x, z, h] of [[24.2, 5.9, 1.6], [26.7, 6.6, 2.2], [24.6, 6.9, 1.2]]) k.at('dock', x, z).tube('plain', IRON, 0, 4 - h / 2, 0, .02, .02, h, 5).ring('plain', IRON, 0, 3.95 - h, 0, .06, .015, 0, 8);
  k.at('dock', 27.05, 8.7, -Math.PI / 2); flat(0, 0, 0, '#b0483c', 1.6, 3); flat(.45, .14, .05, '#3c7a8c', 1.4, 2.6);
  k.at('dock', 23.78, 11.7).tube('plain', CREAM, 0, .16, 0, .15, .15, 2.6, 10, Math.PI / 2).tube('plain', rgb('#8ea4d0'), .26, .15, .1, .14, .14, 2.4, 10, Math.PI / 2).tube('plain', rgb('#c0503e'), .12, .42, 0, .13, .13, 2.5, 10, Math.PI / 2);
  torch('dock', [27.4, 10.2], 2.1); torch('dock', [23.4, 13.4], 2.1);
  k.at('dock', 26.75, 12.95, .2); crate(0, 0, 0, .7, 0); crate(.05, .7, 0, .5, .5); k.at('dock', 24.1, 1.65, -.3); crate(0, 0, 0, .65, 0); crate(.7, 0, .1, .5, .4);
  ['#c0503e', '#d9a441', '#4a6fb0'].forEach((colour, i) => k.at('dock', 26.5 + i * .3, 13.95).tube('plain', STEEL, 0, .13, 0, .11, .11, .26, 8).disc('plain', rgb(colour), 0, .262, 0, .1, 8));
  k.at('dock', 25.4, 3).box('wood', WOOD_D, 0, 3.96, 0, 1.9, .06, 1.9).pane(gain(rgb('#5f84d8'), .55), 0, 3.92, 0, 1.6, 1.6, 0, 0, Math.PI / 2).box('plain', DARK, 0, 3.9, 0, .05, .03, 1.6).box('plain', DARK, 0, 3.9, 0, 1.6, .03, .05);
  k.at('dock', 24.15, 4.35).box('wood', WOOD_D, -.3, .35, 0, .08, .7, .5).box('wood', WOOD_D, .3, .35, 0, .08, .7, .5).tube('wood', WOOD, 0, .5, 0, .18, .18, .52, 10, 0, Math.PI / 2).tube('plain', IRON, .42, .5, 0, .02, .02, .3, 5, 0, Math.PI / 2).box('plain', IRON, .56, .62, 0, .03, .28, .03);
  mousehole('dock', [23.4, 8.2]);
  extras.push([21.2, 2.2, 1.2, 1.6, '#8fb4ff', .3], [25.4, 3.8, 3, 2.4, '#9fc0ff', .3], [25.4, -1.5, 6.3, 4.5, '#ff8a3a', .16], [9.9, -1, 2.8, 2.6, '#c58cff', .2], [21.4, .7, 15.5, 1.2, '#fff6d0', .3], [5.85, 1.55, 7.4, 1.6, '#fff0c0', .3], [18.5, 4.2, 9.5, 3.4, '#fff0c8', .12]);
  }

  if (house.id === 'moonwick') {
    const jade = rgb('#38b589'), mint = rgb('#98f7cb'), blossom = rgb('#ff72ae'), honey = rgb('#ffaa45');
    function plant(room: string, x: number, z: number, size: number, petal: Rgb) {
      k.at(room, x, z).disc('plain', DARK, 0, .012, 0, .49, 12)
        .tube('plain', RUST, 0, .27, 0, .41, .26, .52, 10)
        .tube('plain', BRASS, 0, .5, 0, .44, .44, .116, 10)
        .tube('plain', WOOD_D, 0, .54, 0, .41, .41, .066, 10)
        .tube('plain', jade, 0, .54 + size * .5, 0, .044, .079, size, 7);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        k.leaf(i % 2 ? mint : jade, Math.cos(a) * .237, .61 + size * i / 10, Math.sin(a) * .2, .34, Math.sin(a) * .92, -Math.cos(a) * .96);
      }
      for (let i = 0; i < 5; i++) k.ball('plain', petal, Math.cos(i * 1.257) * .205, size + .59 + Math.sin(i * 1.257) * .195, .028, .153, 1.17, 1, .54);
      k.lit(FLAME, 0, size + .59, .087, .108, .22);
    }
    plant('orchid', 1.66, 6.3, 1.45, blossom); plant('orchid', 6.38, 1.66, .94, blossom);
    plant('fern', 1.65, 14.35, 1.86, CREAM); plant('fern', 6.38, 9.65, 1.48, honey);
    plant('dawn', 17.76, 22.35, 1.66, honey); plant('dawn', 22.31, 17.61, .91, honey);
    plant('shed', 6.37, 22.3, 1.18, blossom); plant('shed', 1.65, 17.7, .76, honey);
    // Brass overhanging sills, mullions and corner brackets give the painted panes depth.
    for (const [id, at] of WINDOWS) {
      k.wall(id, at, SILL).box('wood', WOOD_D, 0, -.046, .105, WINDOW_W + .21, .11, .26)
        .box('plain', BRASS, 0, 0, .121, WINDOW_W + .19, .035, .26);
      for (const side of [-1, 1]) {
        k.box('plain', BRASS, side * WINDOW_W * .48, .64, .051, .043, 1.28, .076)
          .box('wood', WOOD_D, side * .43, -.17, .084, .092, .29, .094, 0, -.39);
      }
      k.box('plain', BRASS, 0, WINDOW_H - WINDOW_W * .5, .052, WINDOW_W, .048, .055);
    }
    // A potting bench with terracotta pots and seedlings in different stages of growth.
    function nursery(room: string, at: P2, y: number) {
      k.wall(room, at, y).box('wood', WOOD, 0, 0, .21, 1.58, .094, .42)
        .box('plain', BRASS, 0, .004, .425, 1.6, .039, .017);
      for (const x of [-.54, .54]) k.box('wood', WOOD_D, x, -.24, .159, .086, .55, .082, 0, .59);
      for (const i of [-1, 0, 1]) {
        const x = .48 * i, height = .29 - i * .064;
        k.tube('plain', i ? RUST : jade, x, .05 + height / 2, .219, .18, .119, height, 8)
          .tube('plain', i ? honey : mint, x, .05 + height, .219, .194, .194, .06, 8)
          .disc('plain', DARK, x, .081 + height, .219, .169, 10);
        for (let j = -1; j <= 1; j++) k.leaf(j ? jade : mint, x + .087 * j, .171 + height, .219, .245 - .041 * i, .23 + j * .35, -j * .645);
      }
    }
    nursery('shed', [1, 18.91], 1.07); nursery('shed', [7, 18], 1.12);
    nursery('fern', [5.82, 9], 1.24); nursery('orchid', [2.26, 1], 1.14);
    nursery('moth', [18.06, 15], 1.06);
    // Moth specimens, a comb of honey pots and the palm court's great celestial clock.
    k.wall('moth', [17, 13.61], 1.9).box('plain', BRASS, 0, 0, .044, 2.14, 1.87, .075).box('plain', DARK, 0, 0, .09, 2, 1.74, .03);
    for (const dx of [-.47, .47]) for (const dy of [-.4, .4]) {
      for (const side of [-1, 1]) k.ball('plain', (dx > 0) === (dy > 0) ? mint : blossom, dx + side * .167, dy, .16, .15, 1.86, 1, .34, 0, -.49 * side);
      k.lit(FLAME, dx, dy, .153, .045, 0, 0, 3);
    }
    k.wall('hive', [20, 7], 2.99);
    for (let i = 0; i < 9; i++) {
      const x = (i % 3 - 1) * .78 + (i >= 3 && i < 6 ? .39 : 0), y = Math.floor(i / 3) * .69 - .37;
      k.tube('plain', BRASS, x, y, .16, .438, .44, .249, 6, Math.PI / 2).tube('plain', honey, x, y, .296, .373, .37, .034, 6, Math.PI / 2);
    }
    k.wall('palm', [12, 15], 3.7).disc('plain', DARK, 0, 0, .06, 1.155, 32, 0).ring('plain', BRASS, 0, 0, .1, 1.16, .071, 0, 32)
      .ring('plain', BRASS, 0, 0, .134, .72, .034, 0, 24).lit(honey, 0, 0, .142, .19);
    for (let n = 0; n < 12; n++) k.lit(n % 3 ? mint : FLAME, Math.sin(n * Math.PI / 6) * .93, Math.cos(n * Math.PI / 6) * .93, .108, n % 3 ? .045 : .095);
    for (const x of [11.46, 12.57]) for (const z of [17.71, 18.57, 21.37, 22.35]) {
      k.at('pond', x, z).disc('plain', jade, 0, -.28, 0, .337, 10).lit(blossom, 0, -.25, 0, .104, .28);
    }
    k.at('shed', 2, 17.77); crate(.6, 0, .016, .57, .2); crate(.54, .57, 0, .43, -.31);
    mousehole('shed', [1, 18.67]); mousehole('palm', [13.36, 9]); portrait('orchid', [4.71, 7], 2.84, 1.12, .91, EYES);
    extras.push([12, .43, 4, 2, '#57d5f1', .21], [12, 4.25, 14.43, 2.4, '#a7e9f4', .23], [12, -.46, 20, 2.5, '#34b5f6', .32]);
  }

  let count = 0;
  for (const lamp of house.lamps) if (lamp.glow) halos.set(count++, lamp.at[0], lamp.at[1], lamp.at[2], lamp.glow * 1.5, rgb(lamp.color), .38, .3, 1);
  // Light that never goes out: moonlit windows, the furnace, the glow from below.
  for (const [x, y, z, size, colour, power] of extras) halos.set(count++, x, y, z, size, rgb(colour), power, .15);
  halos.commit(count);
  return count;
}
/** How many halo sprites a house may use. */
export const haloCount = (house: House) => house.lamps.length + 8;
/** Where the moving parts hang: the clock's pendulum, the statue, the boiler, the orrery. */
export const CLOCK = { at: [.9, 12.5] as P2 }, STATUE: P2 = [14.2, 6], BOILER: P2 = [13.1, 16.75], ORRERY: readonly [number, number, number] = [22.5, 3.75, 5];
