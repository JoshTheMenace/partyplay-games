/**
 * The houses: four floor plans on the same 4.2 m by 3 m footprint, each compiled into the walls, doorways and boxes the
 * rules test sight and movement against. Pure, shared by the server, every screen and the tests. Bright, saturated tones:
 * dark colours vanish on see-through glasses.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { DOOR, FENCE, HX, HZ, MOUSE, RATTLE, SILL, THICK, WALL, low, standable, type Box, type HouseId, type Solid, type Suspect } from './model';

/** `kinds` are the props that belong in a room: a teapot in the bathroom is a clue. `pattern` is how its floor is drawn. */
export type Room = { name: string; x0: number; z0: number; x1: number; z1: number; kinds: readonly number[]; floor: string; wall: string; pattern: string };
export type Doorway = { along: 'x' | 'z'; at: number; c: number; x: number; z: number };
/** A mouse hole in an outside wall, with the way into the room. Crumbs go here; mice come out of them. */
export type Hole = { x: number; z: number; nx: number; nz: number };
/** One gadget a room: a mouse that steps on `x, z` sets it off (noisily). `at` is where the gadget itself sits. */
export type Gadget = { name: string; says: string; x: number; z: number; at: Vec3 };
/** Walls as lines: `[runs along, at, from, to, height, ...door centres]`. */
type Line = readonly ['x' | 'z', number, number, number, number, ...number[]];
type Plan = { id: HouseId; name: string; blurb: string; ground: string; rooms: readonly Room[]; lines: readonly Line[]; furniture: readonly Box[]; holes: readonly Hole[]; gadgets: readonly Gadget[] };
export type House = Plan & Solid & { index: number; doors: readonly Doorway[]; walls: readonly Box[]; rattles: readonly Suspect[] };

const room = (name: string, x0: number, z0: number, x1: number, z1: number, kinds: number[], floor: string, wall: string, pattern: string): Room => ({ name, x0, z0, x1, z1, kinds, floor, wall, pattern });
const box = (kind: string, tone: string, x0: number, z0: number, x1: number, z1: number, y1: number, y0 = 0): Box => ({ kind, tone, x0, x1, z0, z1, y0, y1 });
const hole = (x: number, z: number): Hole => ({ x, z, nx: x === -HX ? 1 : x === HX ? -1 : 0, nz: z === -HZ ? 1 : z === HZ ? -1 : 0 });
const gadget = (name: string, says: string, x: number, z: number, at: Vec3): Gadget => ({ name, says, x, z, at });
const SHELL: Line[] = [['x', -HZ, -HX, HX, WALL], ['x', HZ, -HX, HX, WALL], ['z', -HX, -HZ, HZ, WALL], ['z', HX, -HZ, HZ, WALL]];

const PLANS: readonly Plan[] = [
  {
    id: 'dollhouse', name: 'The Dollhouse', blurb: 'Seven snug rooms and a garden.', ground: '#ffd24a',
    rooms: [
      room('Kitchen', -HX, -HZ, -.7, -.25, [0, 3], '#fff0c9', '#ffd98a', 'tiles'), room('Parlour', -.7, -HZ, .8, -.25, [0, 1, 2], '#f6c887', '#bfeef6', 'planks'), room('Bedroom', .8, -HZ, HX, -.25, [8, 1], '#d9c7ff', '#ffc9dd', 'planks'),
      room('Hallway', -HX, -.25, HX, .25, [6, 2], '#e9a765', '#fff6e5', 'runner'), room('Bathroom', -HX, .25, -1, HZ, [4, 9], '#c5f3ea', '#a8e4f7', 'smalltiles'), room('Nursery', -1, .25, .5, HZ, [5, 4], '#ffe2a8', '#c9f2b6', 'dots'), room('Garden', .5, .25, HX, HZ, [7, 2, 6], '#9be07a', '#fff6e5', 'grass'),
    ],
    // The garden's outer sides are a low fence.
    lines: [
      ['x', -HZ, -HX, HX, WALL], ['x', HZ, -HX, .5, WALL], ['x', HZ, .5, HX, FENCE], ['z', -HX, -HZ, HZ, WALL], ['z', HX, -HZ, .25, WALL], ['z', HX, .25, HZ, FENCE],
      ['x', -.25, -HX, HX, WALL, -1.4, .05, 1.45], ['x', .25, -HX, HX, WALL, -1.55, -.25, 1.3], ['z', -.7, -HZ, -.25, WALL, -.75], ['z', .8, -HZ, -.25, WALL, -1], ['z', -1, .25, HZ, WALL, 1], ['z', .5, .25, HZ, WALL, .75],
    ],
    furniture: [
      // Kitchen.
      box('counter', '#28c6e7', -1.5, -1.48, -.74, -1.3, .17), box('fridge', '#e8fbff', -2.08, -1.1, -1.88, -.86, .34), box('table', '#ffd24a', -1.62, -.98, -1.18, -.62, .1, .05),
      box('chair', '#ff5748', -1.78, -.86, -1.68, -.76, .11), box('chair', '#ff5748', -1.12, -.86, -1.02, -.76, .11), box('crate', '#ffa24a', -.9, -.46, -.74, -.3, .12),
      // Parlour.
      box('bookcase', '#b58aff', -.68, -1.46, -.56, -1, .3), box('sofa', '#28c6e7', -.4, -1.47, .2, -1.27, .16), box('side', '#ff7eb6', .6, -1.46, .76, -1.3, .12), box('table', '#ffd24a', -.3, -1.02, .1, -.8, .09, .05),
      box('armchair', '#78d955', .5, -.62, .7, -.42, .15), box('piano', '#5b8cff', -.64, -.45, -.3, -.29, .2),
      // Bedroom.
      box('bed', '#ff7eb6', 1.3, -1.47, 1.95, -.98, .13, .05), box('side', '#ffd24a', 1.12, -1.46, 1.26, -1.32, .12), box('wardrobe', '#ffa24a', .82, -.72, .98, -.34, .34), box('dresser', '#b58aff', 1.72, -.42, 2.08, -.29, .14), box('basket', '#78d955', .86, -1.46, .98, -1.34, .12),
      // Hallway.
      box('table', '#ff5748', -.95, .1, -.6, .23, .1, .05), box('clock', '#ffa24a', .64, -.23, .76, -.12, .34), box('bench', '#28c6e7', 1.72, .1, 2.06, .23, .09, .045), box('planter', '#ff7eb6', -2.07, -.23, -1.93, -.1, .13), box('stand', '#5b8cff', -.52, -.23, -.42, -.14, .13),
      // Bathroom.
      box('bath', '#ffffff', -2.07, 1.22, -1.5, 1.47, .13), box('toilet', '#ffffff', -2.07, .3, -1.92, .48, .12), box('sink', '#ff7eb6', -1.18, .34, -1.02, .62, .14), box('basket', '#ffd24a', -1.16, 1.34, -1.03, 1.47, .13), box('bench', '#b58aff', -1.7, .9, -1.38, 1.08, .09, .05),
      // Nursery.
      box('cot', '#ff7eb6', -.92, 1.16, -.46, 1.46, .15, .05), box('shelf', '#78d955', -.98, .3, -.87, .68, .2), box('tent', '#ff5748', -.3, .62, .06, .98, .22, .05), box('chest', '#5b8cff', .22, 1.3, .46, 1.46, .13), box('jack', '#b58aff', .3, .3, .42, .42, .1),
      // Garden. The tree's leaves are a canopy high enough for anything to stand under.
      box('table', '#fff6e5', 1.02, .72, 1.4, 1.04, .1, .05), box('hedge', '#3fbf5a', 1.92, .34, 2.07, .9, .2), box('trunk', '#c98a4b', 1.78, 1.24, 1.88, 1.34, .3), box('leaves', '#3fbf5a', 1.58, 1.04, 2.08, 1.48, .42, .24),
      box('birdbath', '#e8fbff', .6, 1.28, .74, 1.42, .12), box('bench', '#ffa24a', .56, .29, .9, .41, .1, .05),
    ],
    holes: [hole(-1.8, -HZ), hole(.42, -HZ), hole(HX, -.75), hole(-HX, .8), hole(1.5, HZ)],
    gadgets: [
      gadget('kettle', 'The kettle whistles!', -.95, -1.2, [-.95, .17, -1.39]), gadget('gramophone', 'The gramophone crackles!', .68, -1.2, [.68, .12, -1.38]), gadget('alarm clock', 'The alarm clock rings!', 1.19, -1.22, [1.19, .12, -1.39]),
      gadget('cuckoo clock', 'Cuckoo!', .7, -.02, [.7, .34, -.175]), gadget('tap', 'The tap gushes!', -1.3, .48, [-1.1, .14, .48]), gadget('jack-in-the-box', 'The jack-in-the-box pops!', .36, .54, [.36, .1, .36]), gadget('birdbath', 'Splash in the birdbath!', .86, 1.3, [.67, .12, 1.35]),
    ],
  },
  {
    id: 'castle', name: 'Cheddar Keep', blurb: 'Eight chambers round an open courtyard.', ground: '#9be07a',
    rooms: [
      room('Scullery', -HX, -HZ, -.9, -.5, [3, 13, 0], '#ffe2a8', '#ffd0a0', 'flags'), room('Great Hall', -.9, -HZ, .9, -.5, [10, 12, 14], '#ffc9a0', '#ffe7b8', 'check'), room('Armoury', .9, -HZ, HX, -.5, [11, 6, 13], '#c9d6ff', '#dfe8f5', 'flags'),
      room('Chapel', -HX, -.5, -.9, .6, [12, 1, 10], '#e3d4ff', '#f1e6ff', 'check'), room('Courtyard', -.9, -.5, .9, .6, [2, 7, 13], '#9be07a', '#f1ead8', 'grass'), room('Bedchamber', .9, -.5, HX, .6, [8, 14, 1], '#ffc9dd', '#ffe1ec', 'planks'),
      room('Dungeon', -HX, .6, -.9, HZ, [13, 6, 3], '#b8e6ee', '#d4f1f5', 'flags'), room('Gatehouse', -.9, .6, .9, HZ, [11, 12, 6], '#f6d9a0', '#ffe7b8', 'cobbles'), room('Treasury', .9, .6, HX, HZ, [14, 10, 12], '#ffe98a', '#fff3b8', 'check'),
    ],
    // The courtyard is ringed by low stone sills on three sides: easy to see into, so the risky way across.
    lines: [
      ...SHELL, ['x', -.5, -HX, HX, WALL, -1.5, 0, 1.5], ['x', .6, -HX, -.9, WALL, -1.5], ['x', .6, -.9, .9, SILL, 0], ['x', .6, .9, HX, WALL, 1.5],
      ['z', -.9, -HZ, -.5, WALL, -1], ['z', .9, -HZ, -.5, WALL, -1], ['z', -.9, -.5, .6, SILL, .05], ['z', .9, -.5, .6, SILL, .05], ['z', -.9, .6, HZ, WALL, 1.05], ['z', .9, .6, HZ, WALL, 1.05],
    ],
    furniture: [
      // Scullery.
      box('hearth', '#ff8a5c', -1.9, -1.48, -1.4, -1.3, .22), box('table', '#ffd24a', -1.6, -1, -1.2, -.72, .1, .05), box('barrel', '#ffa24a', -1.08, -1.46, -.94, -1.32, .15), box('barrel', '#78d955', -1.08, -1.31, -.94, -1.18, .13), box('crate', '#ffd24a', -2.07, -.72, -1.9, -.56, .12),
      // Great Hall.
      box('throne', '#ff5748', -.12, -1.47, .12, -1.3, .3), box('table', '#ffd24a', -.55, -1.05, .55, -.8, .1, .05), box('pillar', '#fff6e5', -.6, -1.46, -.48, -1.34, .32), box('pillar', '#fff6e5', .48, -1.46, .6, -1.34, .32),
      box('gong', '#ffd24a', .26, -1.46, .42, -1.39, .24), box('statue', '#c9d6e8', .7, -.68, .84, -.54, .26), box('dresser', '#b58aff', -.84, -.69, -.5, -.56, .14),
      // Armoury.
      box('rack', '#ffa24a', 1.2, -1.47, 1.8, -1.37, .24), box('statue', '#c9d6e8', 1.92, -1.46, 2.06, -1.32, .26), box('anvil', '#9fb4d0', 1.42, -1, 1.62, -.88, .1), box('table', '#ff7eb6', 1, -.74, 1.32, -.56, .1, .05),
      box('barrel', '#ffa24a', 1.9, -.68, 2.04, -.54, .15), box('crate', '#78d955', .94, -1.46, 1.1, -1.3, .12),
      // Chapel.
      box('altar', '#fff6e5', -2.07, -.1, -1.9, .2, .14), box('bench', '#b58aff', -1.7, -.3, -1.2, -.2, .09, .05), box('bench', '#b58aff', -1.7, .02, -1.2, .12, .09, .05), box('bench', '#b58aff', -1.7, .3, -1.2, .4, .09, .05), box('birdbath', '#e8fbff', -1.12, -.44, -.98, -.3, .12),
      // Courtyard.
      box('well', '#c9d6e8', -.12, -.08, .12, .16, .13), box('trunk', '#c98a4b', .5, .2, .6, .3, .3), box('leaves', '#3fbf5a', .3, 0, .8, .5, .42, .24), box('cart', '#ffa24a', -.75, -.42, -.4, -.22, .12, .05), box('crate', '#ffd24a', .55, -.44, .75, -.28, .12), box('planter', '#ff7eb6', -.84, .42, -.7, .56, .13),
      // Bedchamber.
      box('bed', '#b58aff', 1.4, -.22, 2.05, .28, .13, .05), box('chest', '#ffd24a', 1.1, .38, 1.34, .54, .13), box('wardrobe', '#ffa24a', .94, -.47, 1.1, -.14, .34), box('harp', '#ffd24a', 1.86, -.46, 2, -.36, .26), box('side', '#ff7eb6', 1.22, -.2, 1.36, -.06, .12),
      // Dungeon.
      box('bench', '#ffa24a', -2.06, 1.3, -1.62, 1.46, .09, .05), box('barrel', '#ffa24a', -1.1, .66, -.96, .8, .15), box('barrel', '#78d955', -1.26, .66, -1.12, .8, .13), box('crate', '#b58aff', -2.06, .64, -1.9, .8, .12), box('rack', '#ff5748', -1.38, 1.38, -.96, 1.47, .22),
      // Gatehouse.
      box('winch', '#ffa24a', .5, 1.32, .72, 1.46, .14), box('table', '#ff5748', -.6, .9, -.25, 1.12, .1, .05), box('chair', '#28c6e7', -.72, .96, -.63, 1.06, .11), box('statue', '#c9d6e8', -.3, 1.33, -.16, 1.47, .26), box('statue', '#c9d6e8', .16, 1.33, .3, 1.47, .26), box('barrel', '#78d955', .7, .66, .84, .8, .15),
      // Treasury.
      box('chest', '#ffd24a', 1.7, 1.3, 1.94, 1.46, .13), box('chest', '#ff7eb6', 1.4, 1.32, 1.62, 1.46, .12), box('coins', '#ffd24a', 1.86, .7, 2.06, .9, .07), box('table', '#28c6e7', 1.2, .86, 1.56, 1.08, .1, .05), box('statue', '#c9d6e8', .96, .64, 1.1, .78, .26),
    ],
    holes: [hole(-HX, -.95), hole(-.3, -HZ), hole(HX, -.85), hole(HX, .45), hole(-1.5, HZ), hole(.4, HZ)],
    gadgets: [
      gadget('cauldron', 'The cauldron bubbles over!', -1.65, -1.2, [-1.65, .1, -1.39]), gadget('gong', 'The gong booms!', .34, -1.28, [.34, .15, -1.42]), gadget('anvil', 'Clang goes the anvil!', 1.52, -.78, [1.52, .1, -.94]),
      gadget('bell', 'The chapel bell tolls!', -1.96, -.36, [-2.03, .2, -.42]), gadget('well', 'The well bucket crashes down!', -.24, .04, [0, .13, .04]), gadget('harp', 'The harp twangs!', 1.75, -.34, [1.93, .14, -.41]),
      gadget('chains', 'The chains rattle!', -1.95, .96, [-2.06, .17, .96]), gadget('portcullis', 'The portcullis clanks!', .61, 1.22, [.61, .14, 1.39]), gadget('treasure', 'Coins spill everywhere!', 1.74, .8, [1.96, .07, .8]),
    ],
  },
  {
    id: 'toyshop', name: 'Tick-Tock Toys', blurb: 'An open shop floor: aisles, a window and a back room.', ground: '#ff8f7d',
    rooms: [
      room('Stockroom', -HX, -HZ, -.6, -.6, [5, 9, 16], '#e9d9b8', '#fff6e5', 'planks'), room('Workshop', -.6, -HZ, .9, -.6, [15, 7, 5], '#ffe2a8', '#bfeef6', 'tiles'), room('Office', .9, -HZ, HX, -.4, [1, 8, 2], '#d9c7ff', '#ffc9dd', 'planks'),
      room('Tearoom', .9, -.4, HX, HZ, [0, 18, 10], '#ffd6e6', '#c9f2b6', 'dots'), room('Toy Aisle', -HX, -.6, -.6, HZ, [18, 16, 4], '#bfeef6', '#ffd98a', 'check'), room('Game Aisle', -.6, -.6, .9, .6, [17, 15, 19], '#fff0c9', '#ffd98a', 'check'), room('Window', -.6, .6, .9, HZ, [19, 4, 17], '#ffc9a0', '#fff6e5', 'runner'),
    ],
    // The shop window is a low sill, and the shop floor has no walls of its own: the shelves make the aisles.
    lines: [
      ['x', -HZ, -HX, HX, WALL], ['x', HZ, -HX, -.6, WALL], ['x', HZ, -.6, .9, FENCE], ['x', HZ, .9, HX, WALL], ['z', -HX, -HZ, HZ, WALL], ['z', HX, -HZ, HZ, WALL],
      ['x', -.6, -HX, .9, WALL, -1.35, .15], ['z', -.6, -HZ, -.6, WALL, -1.05], ['z', .9, -HZ, HZ, WALL, -1.05, .1, 1.05], ['x', -.4, .9, HX, WALL, 1.5],
    ],
    furniture: [
      // Stockroom.
      box('pallet', '#ffa24a', -1.9, -1.46, -1.3, -1.24, .11, .05), box('crate', '#ffd24a', -2.07, -1, -1.9, -.84, .12), box('crate', '#ff7eb6', -2.07, -.82, -1.92, -.67, .1), box('shelves', '#28c6e7', -1.1, -1.46, -.66, -1.32, .3),
      box('crate', '#78d955', -.82, -.8, -.66, -.64, .14), box('jack', '#b58aff', -1.7, -.86, -1.58, -.74, .1),
      // Workshop.
      box('table', '#ffd24a', -.3, -1.46, .5, -1.24, .11, .05), box('robot', '#9fb4d0', .62, -1.46, .8, -1.3, .24), box('chair', '#ff5748', 0, -1.14, .1, -1.04, .11), box('crate', '#ff7eb6', -.56, -.78, -.4, -.64, .12), box('dresser', '#b58aff', .46, -.77, .84, -.64, .14),
      // Office.
      box('table', '#ffa24a', 1.3, -1.2, 1.8, -.95, .1, .05), box('armchair', '#78d955', 1.45, -1.46, 1.65, -1.28, .15), box('safe', '#9fb4d0', 1.9, -1.46, 2.07, -1.28, .2), box('side', '#ff7eb6', .94, -.6, 1.1, -.44, .12),
      box('bookcase', '#b58aff', 1.96, -.92, 2.08, -.46, .3), box('planter', '#ff7eb6', .94, -1.46, 1.08, -1.33, .13),
      // Tearoom: the dolls' tea party.
      box('table', '#ff7eb6', 1.3, .3, 1.7, .7, .1, .05), box('chair', '#28c6e7', 1.16, .45, 1.26, .55, .11), box('chair', '#ffd24a', 1.42, .74, 1.52, .84, .11), box('bear', '#ffa24a', 1.84, 1.2, 2.06, 1.44, .3),
      box('dollhouse', '#ff5748', .96, 1.24, 1.3, 1.46, .26), box('basket', '#78d955', 1.9, -.3, 2.04, -.16, .12), box('shelf', '#78d955', 1.97, -.05, 2.08, .33, .2),
      // Toy Aisle.
      box('shelves', '#ff5748', -1.6, -.2, -1.46, .7, .3), box('shelves', '#ffd24a', -1.05, -.2, -.91, .7, .3), box('ballpit', '#28c6e7', -2.06, 1, -1.6, 1.46, .08), box('horse', '#ffa24a', -1.3, 1, -.9, 1.2, .2, .07),
      box('table', '#b58aff', -2.06, -.5, -1.75, -.2, .1, .05), box('drum', '#ff5748', -2.04, .3, -1.88, .46, .12),
      // Game Aisle.
      box('table', '#78d955', -.2, -.25, .5, .25, .1, .05), box('shelves', '#b58aff', .45, -.56, .86, -.44, .3), box('basket', '#ff7eb6', -.5, -.5, -.36, -.36, .12),
      // Window.
      box('till', '#ffa24a', .1, .86, .8, 1.02, .16), box('side', '#ffd24a', -.4, 1.28, -.24, 1.44, .12), box('side', '#28c6e7', 0, 1.28, .16, 1.44, .12), box('side', '#ff7eb6', .4, 1.28, .56, 1.44, .12), box('tent', '#ff5748', -.5, .7, -.14, 1.06, .22, .05),
    ],
    holes: [hole(-HX, -1.2), hole(-.45, -HZ), hole(1.2, -HZ), hole(HX, .9), hole(-HX, .75), hole(-1.4, HZ)],
    gadgets: [
      gadget('jack-in-the-box', 'The jack-in-the-box pops!', -1.48, -.8, [-1.64, .1, -.8]), gadget('robot', 'The robot wakes up!', .71, -1.18, [.71, .24, -1.38]), gadget('telephone', 'The telephone rings!', 1.22, -.52, [1.02, .12, -.52]),
      gadget('music box', 'The music box tinkles!', 1.5, .18, [1.5, .1, .5]), gadget('drum', 'Rat-a-tat on the drum!', -1.76, .38, [-1.96, .12, .38]), gadget('train', 'The toy train toots!', .15, .37, [.15, .1, 0]), gadget('till', 'Ker-ching goes the till!', .62, 1.13, [.62, .16, .94]),
    ],
  },
  {
    id: 'hotel', name: 'Grand Macaron', blurb: 'Eleven rooms and a bell desk. Sneak through the suites or cross the open lobby.', ground: '#f69c67',
    rooms: [
      room('Bakehouse', -HX, -HZ, -1, -.5, [3, 0, 12], '#ffe9bb', '#bae9cf', 'smalltiles'),
      room('Honeymoon suite', -1, -HZ, 0, -.5, [0, 12, 8], '#efb4c6', '#ffd6bd', 'diamonds'),
      room('Nursery', 0, -HZ, 1, -.5, [5, 16, 18], '#aad9f2', '#ffd9a8', 'dots'),
      room('Spa', 1, -HZ, HX, -.5, [4, 9, 2], '#87ddcd', '#fdf6cf', 'check'),
      room('Parcel office', -HX, -.5, -.93, .5, [1, 6, 8], '#eda984', '#c2dfa8', 'planks'),
      room('Grand lobby', -.93, -.5, .93, .5, [8, 2, 6, 1], '#ebc88e', '#e4f2dc', 'diamonds'),
      room('Reading room', .93, -.5, HX, .5, [1, 2, 12], '#e5cc93', '#9dceb6', 'planks'),
      room('Palm court', -HX, .5, -1, HZ, [0, 7, 2], '#a3d8b7', '#ffedb9', 'tiles'),
      room('Tea lounge', -1, .5, 0, HZ, [0, 10, 8], '#ffd1af', '#d2eaaf', 'diamonds'),
      room('Music hall', 0, .5, 1, HZ, [17, 10, 14], '#f6c391', '#efbad6', 'planks'),
      room('Ballroom', 1, .5, HX, HZ, [14, 12, 10], '#f9e3bc', '#efbc92', 'diamonds'),
    ],
    // Two parallel corridors linked by cross doors. No dead ends.
    lines: [
      ...SHELL, ['x', -.5, -HX, HX, WALL, -1.65, -.58, .54, 1.49], ['x', .5, -HX, HX, WALL, -1.41, -.43, .48, 1.75],
      ['z', -1, -HZ, -.5, WALL, -.93], ['z', 0, -HZ, -.5, WALL, -.8], ['z', 1, -HZ, -.5, WALL, -1.12],
      ['z', -.93, -.5, .5, WALL, .11], ['z', .93, -.5, .5, WALL, -.06],
      ['z', -1, .5, HZ, WALL, .87], ['z', 0, .5, HZ, WALL, 1.14], ['z', 1, .5, HZ, WALL, .92],
    ],
    furniture: [
      box('counter', '#ed7e74', -2.05, -1.45, -1.54, -1.28, .17), box('table', '#e6b866', -1.49, -1.18, -1.19, -.94, .11, .05),
      box('bed', '#ee7685', -.69, -1.43, -.15, -1.09, .13, .05), box('side', '#8e547d', -.89, -1.44, -.72, -1.27, .12),
      box('cot', '#f48262', .08, -1.45, .48, -1.2, .14, .05), box('side', '#4b89ad', .53, -1.44, .68, -1.29, .12), box('chest', '#fba82c', .79, -.76, .95, -.56, .12),
      box('bath', '#fff8d8', 1.35, -1.45, 1.88, -1.21, .14), box('sink', '#4bbdb7', 1.9, -.97, 2.05, -.74, .15), box('bench', '#a65466', 1.05, -.75, 1.28, -.55, .1, .05),
      box('desk', '#b55754', -2.05, -.43, -1.92, .04, .16), box('luggage', '#42a9b5', -1.24, -.36, -1.04, -.11, .28), box('table', '#ffba6c', -1.94, .18, -1.63, .42, .11, .055),
      box('desk', '#b1324f', -.29, -.44, .29, -.24, .16), box('bench', '#238279', -.87, -.43, -.76, -.11, .095, .05),
      box('luggage', '#cb6379', .66, .18, .86, .4, .28), box('bench', '#238279', -.78, .31, -.61, .44, .085, .05),
      box('bookcase', '#8f5643', 1.91, -.46, 2.05, -.03, .29), box('table', '#c07347', 1.21, .18, 1.55, .4, .11, .05), box('clock', '#c47c4d', 1.04, -.44, 1.15, -.31, .34),
      box('planter', '#e98666', -2.04, .59, -1.83, .78, .1), box('birdbath', '#e0edfe', -1.64, 1.11, -1.48, 1.27, .13),
      box('bench', '#63bfc1', -1.32, 1.23, -1.05, 1.43, .1, .05), box('planter', '#df7c69', -2.05, 1.24, -1.85, 1.44, .11),
      box('table', '#ef838d', -.71, .86, -.34, 1.15, .12, .05), box('side', '#4ba184', -.25, 1.29, -.08, 1.43, .13), box('chair', '#217f80', -.55, 1.18, -.43, 1.28, .12),
      box('harp', '#ecaa42', .66, 1.19, .9, 1.43, .25), box('piano', '#73436e', .05, .58, .32, .75, .21), box('bench', '#b34562', .09, .8, .28, .91, .095, .05),
      box('table', '#f28166', 1.17, 1.07, 1.47, 1.37, .1, .05), box('desk', '#aa4960', 1.8, 1.27, 2.05, 1.44, .14), box('planter', '#efa875', 1.13, .56, 1.3, .72, .12),
    ],
    holes: [hole(-HX, -.85), hole(.82, -HZ), hole(HX, -1.15), hole(-HX, 1.05), hole(-.78, HZ), hole(.36, HZ), hole(HX, .88)],
    gadgets: [
      gadget('kettle', 'Steam in the bakehouse!', -1.86, -1.16, [-1.86, .17, -1.37]),
      gadget('alarm clock', 'Wake-up call!', -.8, -1.16, [-.8, .12, -1.35]),
      gadget('music box', 'A lullaby in the nursery!', .6, -1.17, [.6, .12, -1.36]),
      gadget('tap', 'Water in the spa!', 1.78, -.86, [1.97, .15, -.86]),
      gadget('till', 'A parcel for the penthouse!', -1.78, -.18, [-1.98, .16, -.18]),
      gadget('bell', 'Someone rang for service!', 0, -.1, [0, .16, -.34]),
      gadget('cuckoo clock', 'Quiet in the reading room!', 1.25, -.33, [1.095, .34, -.375]),
      gadget('birdbath', 'A splash in Palm Court!', -1.73, 1.18, [-1.56, .13, 1.19]),
      gadget('telephone', 'The tea lounge is calling!', -.25, 1.21, [-.16, .13, 1.36]),
      gadget('harp', 'Listen to the harp!', .61, 1.1, [.78, .25, 1.31]),
      gadget('gramophone', 'Strike up the band!', 1.79, 1.13, [1.93, .14, 1.36]),
    ],
  },
];

export const HOUSES: readonly House[] = PLANS.map((plan, index) => {
  const walls = plan.lines.flatMap(([along, at, from, to, tall, ...doors]) => {
    const cuts = [from - THICK / 2, ...doors.flatMap(c => [c - DOOR / 2, c + DOOR / 2]), to + THICK / 2], kind = tall === WALL ? 'wall' : tall === SILL ? 'sill' : 'fence';
    return Array.from({ length: cuts.length / 2 }, (_, i) => along === 'x' ? box(kind, '', cuts[i * 2], at - THICK / 2, cuts[i * 2 + 1], at + THICK / 2, tall) : box(kind, '', at - THICK / 2, cuts[i * 2], at + THICK / 2, cuts[i * 2 + 1], tall));
  }), blocks = [...walls, ...plan.furniture];
  return {
    ...plan, index, walls, blocks, solid: blocks.filter(b => b.y0 < .15),
    doors: plan.lines.flatMap(([along, at, , , , ...doors]) => doors.map(c => ({ along, at, c, x: along === 'x' ? c : at, z: along === 'x' ? at : c }))),
    rattles: plan.furniture.flatMap((b, i) => low(b) ? [{ id: RATTLE + i, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, tall: b.y1 * 2, r: Math.min(b.x1 - b.x0, b.z1 - b.z0) / 2 }] : []),
  };
});
export const houseOf = (id: HouseId) => HOUSES.find(house => house.id === id)!;
/** The house a turn is played in: the chosen one, or on a tour the next one each turn. */
export const houseFor = (choice: 'tour' | HouseId, turn: number, seed: number) => choice === 'tour' ? HOUSES[(turn + seed) % HOUSES.length] : houseOf(choice);
export const roomAt = (h: House, x: number, z: number) => h.rooms.findIndex(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
/** The doorway a step from `a` to `b` goes through, or −1. */
export const doorCrossed = (h: House, ax: number, az: number, bx: number, bz: number) => h.doors.findIndex(d => d.along === 'x' ? (az - d.at) * (bz - d.at) < 0 && Math.abs(bx - d.c) < DOOR / 2 : (ax - d.at) * (bx - d.at) < 0 && Math.abs(bz - d.c) < DOOR / 2);
/** Where a mouse steps out of a hole. */
export const doorstep = (o: Hole, out = .07): [number, number] => [o.x + o.nx * out, o.z + o.nz * out];

/* The floor as a grid of 4 cm cells: where a mouse can walk, and where it can get to from the first hole. Built on first use. */
const CELL = .04, NX = Math.round(HX * 2 / CELL), NZ = Math.round(HZ * 2 / CELL);
export const cellX = (i: number) => -HX + (i % NX + .5) * CELL, cellZ = (i: number) => -HZ + (Math.floor(i / NX) + .5) * CELL;
const cell = (x: number, z: number) => Math.max(0, Math.min(NX - 1, Math.floor((x + HX) / CELL))) + Math.max(0, Math.min(NZ - 1, Math.floor((z + HZ) / CELL))) * NX;
type Floor = { open: boolean[]; reach: boolean[]; starts: [number, number][][]; props: [number, number, number][]; crumbs: [number, number][] };
const FLOORS = new Map<House, Floor>();
function spread(open: readonly boolean[], start: number | number[], visit: (next: number, from: number) => boolean) {
  const queue = typeof start === 'number' ? [start] : [...start];
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head], ax = at % NX, az = Math.floor(at / NX);
    // Diagonals never cut a corner.
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = ax + dx, z = az + dz, next = x + z * NX;
      if (!dx && !dz || x < 0 || z < 0 || x >= NX || z >= NZ || !open[next] || dx && dz && (!open[ax + dx + az * NX] || !open[ax + z * NX])) continue;
      if (visit(next, at)) queue.push(next);
    }
  }
}
const nearestOpen = (open: readonly boolean[], x: number, z: number) => { let best = -1, least = Infinity; open.forEach((ok, i) => { const d = Math.hypot(cellX(i) - x, cellZ(i) - z); if (ok && d < least) { best = i; least = d; } }); return best; };
export function floorOf(h: House): Floor {
  let floor = FLOORS.get(h); if (floor) return floor;
  const open = Array.from({ length: NX * NZ }, (_, i) => standable(h, cellX(i), cellZ(i), false, MOUSE + .004)), reach = open.map(() => false), start = nearestOpen(open, ...doorstep(h.holes[0]));
  reach[start] = true; spread(open, start, next => !reach[next] && (reach[next] = true));
  let seed = 4099 + h.index * 977; const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const cells = reach.flatMap((ok, i) => ok ? [i] : []); for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const clear = (list: readonly (readonly number[])[], x: number, z: number, gap: number) => list.every(p => Math.abs(p[0] - x) >= gap || Math.abs(p[1] - z) >= gap || Math.hypot(p[0] - x, p[1] - z) >= gap);
  const holes = h.holes.map(o => [o.x, o.z]), gadgets = h.gadgets.map(g => [g.x, g.z]);
  const pads = [...gadgets, ...h.holes.map(o => doorstep(o)), ...h.doors.map(d => [d.x, d.z])], props: Floor['props'] = [], crumbs: Floor['crumbs'] = [];
  // A prop stands where a disguise could: clear of furniture, not in a doorway, and by choice against a wall or a piece of furniture. Rooms short of them get some in the open.
  for (const beside of [true, false]) for (const i of cells) {
    const x = cellX(i), z = cellZ(i), at = roomAt(h, x, z);
    if (at < 0 || !standable(h, x, z, true, .055) || standable(h, x, z, true, .12) === beside || !clear(pads, x, z, .17) || !clear(props, x, z, .2) || !beside && props.filter(p => p[2] === at).length >= 7) continue;
    props.push([x, z, at]);
  }
  // Crumbs lie anywhere a mouse can get to, under tables too, but never on a hole's doorstep.
  for (const i of cells) { const x = cellX(i), z = cellZ(i); if (clear(holes, x, z, .45) && clear(gadgets, x, z, .12) && clear(crumbs, x, z, .26)) crumbs.push([x, z]); }
  // Fan out from each hole. Even the last mouse in a crowd can see its own coat
  // and try a disguise without starting under a table or inside a teapot.
  const starts = h.holes.map(hole => {
    const [a, b] = doorstep(hole), room = roomAt(h, a, b), queue: [number, number][] = [];
    const distance = (i: number) => (cellX(i) - a) ** 2 + (cellZ(i) - b) ** 2;
    const near = cells.filter(i => distance(i) < .85 ** 2 && roomAt(h, cellX(i), cellZ(i)) === room);
    for (const i of near.sort((p, q) => distance(p) - distance(q) || p - q)) {
      const x = cellX(i), z = cellZ(i);
      if (standable(h, x, z, true, .054) && clear(gadgets, x, z, .11) && clear(props, x, z, .108) && clear(queue, x, z, .15)) queue.push([x, z]);
    }
    return queue;
  });
  FLOORS.set(h, floor = { open, reach, props, crumbs, starts }); return floor;
}
/** Look along the first stretch of yellow dots. Stop before a bend that would put a wall in front of the mouse. */
export function guideHeading(h: House, x: number, z: number, path: [number, number][]) {
  const aim = path.slice(0, 8).reverse().find(([a, b]) => {
    const steps = Math.ceil(Math.hypot(a - x, b - z) / (CELL / 2));
    // Allow a few millimetres for rounding the angle to degrees on the wire.
    for (let i = 1; i <= steps; i++) if (!standable(h, x + (a - x) * i / steps, z + (b - z) * i / steps, false, MOUSE + .003)) return false;
    return true;
  }) ?? path[0];
  return aim ? Math.atan2(aim[0] - x, aim[1] - z) : 0;
}
export const openingHeading = (h: House, x: number, z: number) => guideHeading(h, x, z, guideTo(h, x, z, 0));
/** A phone draws the shortest walk through open doors to a practice pad, or home with a crumb.
 * Flood from all goals together, once per house and objective. Each subsequent step is a lookup. */
const guides = new Map<House, Map<number, Int16Array>>();
export function guideTo(h: House, x: number, z: number, visited: number | null): [number, number][] {
  const key = visited ?? -1, { reach } = floorOf(h);
  let maps = guides.get(h); if (!maps) guides.set(h, maps = new Map());
  let next = maps.get(key);
  if (!next) {
    const goals = visited === null ? h.holes.map(hole => nearestOpen(reach, ...doorstep(hole)))
      : h.gadgets.flatMap((g, i) => visited >> i & 1 ? [] : [nearestOpen(reach, g.x, g.z)]);
    const steps = new Int16Array(reach.length).fill(-1);
    for (const goal of goals) steps[goal] = goal;
    spread(reach, goals, (i, from) => steps[i] === -1 && (steps[i] = from, true));
    maps.set(key, next = steps);
  }
  const path: [number, number][] = [];
  let at = cell(x, z); if (!reach[at]) at = nearestOpen(reach, x, z);
  while (next[at] >= 0 && next[at] !== at) { at = next[at]; path.push([cellX(at), cellZ(at)]); }
  return path;
}

/** Breadth-first route across the floor, through the doorways, as waypoints ending at the exact target. */
export function route(h: House, fromX: number, fromZ: number, toX: number, toZ: number): [number, number][] {
  const { open } = floorOf(h), start = open[cell(fromX, fromZ)] ? cell(fromX, fromZ) : nearestOpen(open, fromX, fromZ), goal = nearestOpen(open, toX, toZ), from = new Int32Array(NX * NZ).fill(-1);
  from[start] = start; spread(open, start, (next, at) => from[goal] < 0 && from[next] < 0 && (from[next] = at, true));
  const path: [number, number][] = [[toX, toZ]];
  if (from[goal] >= 0) for (let at = goal; at !== start; at = from[at]) path.unshift([cellX(at), cellZ(at)]);
  return path;
}
/** The nearest floor a mouse can stand on that `ok` allows, within `reach`; null if there is none. */
export function nearestFloor(h: House, x: number, z: number, reach: number, ok: (x: number, z: number) => boolean): [number, number] | null {
  const { open } = floorOf(h); let best = -1, least = reach;
  for (let i = 0; i < open.length; i += 2) { const d = Math.hypot(cellX(i) - x, cellZ(i) - z); if (open[i] && d < least && ok(cellX(i), cellZ(i))) { best = i; least = d; } }
  return best < 0 ? null : [cellX(best), cellZ(best)];
}
