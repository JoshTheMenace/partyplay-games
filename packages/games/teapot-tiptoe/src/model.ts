/**
 * Shared by the server rules, the phones, the 3D scenes and tests. Pure: the house, sight and aim maths and the view types.
 * Frame: metres, +Y up, −Z north, origin at the middle of the house floor (DESIGN.md). Everything a screen is sent, the
 * seeker's head included, is in this frame: sliding, turning or resizing the house in the glasses only changes where the head is in it.
 */
import { forward, normalize, quatFromYawPitch, sub, type Quat, type Vec3, type XrPose } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

export type Settings = { seconds: 45 | 90 | 120 | 150; hiders: number };
export type Stick = { x: number; y: number };
/** What a seat holds on the wire: a phone its stick, turned into the house's frame; the glasses their packed pose and how large they show the house. */
export type Held = Stick | number[] | { pose: number[]; scale: number };
/** A stick pushed on a screen whose camera is turned by `yaw`, as a push in the house's frame: up the screen is away from the camera. Kept inside the range the rules accept: a full push, rounded to thousandths and turned, can come to 1.0004. */
export const turnStick = (stick: Stick, yaw: number): Stick => { const cos = Math.cos(yaw), sin = Math.sin(yaw), clamp = (n: number) => Math.max(-1, Math.min(1, n)); return { x: clamp(stick.x * cos + stick.y * sin), y: clamp(-stick.x * sin + stick.y * cos) }; };
export type Action = { t: 'start'; turn: number } | { t: 'poke'; turn: number; id: number } | { t: 'disguise'; turn: number; on: boolean } | { t: 'squeak'; turn: number };

/** Half the house, wall height and thickness, fence height, a mouse's radius, the width of a doorway. */
export const HX = 2.1, HZ = 1.5, WALL = .26, THICK = .04, FENCE = .09, MOUSE = .028, DOOR = .28;
export const KINDS = ['teapot', 'books', 'plant', 'pot', 'duck', 'blocks', 'boot', 'can', 'lamp', 'rolls'] as const;
export const KIND_NAMES = ['teapot', 'stack of books', 'plant', 'cooking pot', 'rubber duck', 'toy blocks', 'boot', 'watering can', 'lamp', 'stack of loo rolls'] as const;
/** Sight is tested at the floor and at the top of the thing. */
export const TALL = { mouse: .055, prop: .09, dust: .02 };
/** Metres a second. A stick pushed past `dust` of the way leaves a trail; a gentler one tiptoes. */
export const SPEED = { run: .36, slide: .12, carry: .9, dust: .72 };
export const RULES = {
  hideMs: 10000, exposedMs: 3000, heatUp: .7, heatDown: .5, squeakMs: 8000, pokeMs: 700, missMs: 8000, rattleMs: 4000, graceMs: 500,
  props: 24, crumbs: 10, crumbMs: 4000, pick: .05, drop: .1, blur: .14, dustMs: 4500, dustGap: .11, reach: .08,
  points: { catch: 5, sweep: 5, spot: 1, crumb: 2, gadget: 2, tour: 5, survive: 3, squeak: [1, 2, 3] },
} as const;
const RAD = Math.PI / 180;
/** The gaze: a cone of 7° (11° warns the phones), but its pool on the floor is never wider than `pool` (`rim`), however far back the seeker stands. */
export const GAZE = { watch: 7 * RAD, near: 11 * RAD, pool: .3, rim: .46 }, AIM = 4 * RAD;
/** How large the wearer may show the house, and the sizes the Size button steps through. */
export const SCALES = [.32, .45, .64, .9] as const, SCALE = { min: .28, max: 1, start: .45 };
/** How the wearer holds the house on its stage: the house point at the stage's middle, its turn and its size. */
export type Hold = { x: number; z: number; yaw: number; scale: number };
/** Two pinching hands as the second pinch began: the house point between them, how far apart and which way they lay, and the hold then. */
export type Grip = { held: readonly [number, number]; wide: number; turn: number; yaw: number; scale: number };
/** A stage floor point as a point of the house. */
export const onHouse = (hold: Hold, x: number, z: number): [number, number] => [hold.x + (x * Math.cos(hold.yaw) - z * Math.sin(hold.yaw)) / hold.scale, hold.z + (x * Math.sin(hold.yaw) + z * Math.cos(hold.yaw)) / hold.scale];
/** Slide the house so its point `held` lies under a stage point: what a pinch that took hold of the floor does. The middle of the stage never leaves the house. */
export function pull(hold: Hold, held: readonly [number, number], x: number, z: number) { const [dx, dz] = onHouse({ ...hold, x: 0, z: 0 }, x, z); hold.x = Math.max(-HX, Math.min(HX, held[0] - dx)); hold.z = Math.max(-HZ, Math.min(HZ, held[1] - dz)); }
/** Two hands: the house point that was between them stays between them, turns as they turn and grows as they part. */
export function twoHands(hold: Hold, from: Grip, mid: readonly [number, number], wide: number, turn: number) { hold.scale = Math.max(SCALE.min, Math.min(SCALE.max, from.scale * wide / from.wide)); hold.yaw = from.yaw + turn - from.turn; pull(hold, from.held, mid[0], mid[1]); }
/** Where the unscaled frame the house stands in sits on the stage: `[x, z, turn]`. The head pose is sent in this frame, divided by the size. */
export const framePlace = (hold: Hold): [number, number, number] => { const fx = hold.x * hold.scale, fz = hold.z * hold.scale, cos = Math.cos(hold.yaw), sin = Math.sin(hold.yaw); return [-(fx * cos + fz * sin), fx * sin - fz * cos, hold.yaw]; };

export type Room = { name: string; x0: number; z0: number; x1: number; z1: number; kinds: readonly number[]; floor: string; wall: string };
const room = (name: string, x0: number, z0: number, x1: number, z1: number, kinds: number[], floor: string, wall: string): Room => ({ name, x0, z0, x1, z1, kinds, floor, wall });
/** Seven rooms. `kinds` are the props that belong there: a teapot in the bathroom is a clue. */
export const ROOMS: readonly Room[] = [
  room('Kitchen', -HX, -HZ, -.7, -.25, [0, 3], '#fff0c9', '#ffd98a'), room('Parlour', -.7, -HZ, .8, -.25, [0, 1, 2], '#f6c887', '#bfeef6'), room('Bedroom', .8, -HZ, HX, -.25, [8, 1], '#d9c7ff', '#ffc9dd'),
  room('Hallway', -HX, -.25, HX, .25, [6, 2], '#e9a765', '#fff6e5'), room('Bathroom', -HX, .25, -1, HZ, [4, 9], '#c5f3ea', '#a8e4f7'), room('Nursery', -1, .25, .5, HZ, [5, 4], '#ffe2a8', '#c9f2b6'), room('Garden', .5, .25, HX, HZ, [7, 2, 6], '#9be07a', '#fff6e5'),
];
export const roomAt = (x: number, z: number) => ROOMS.findIndex(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

/** A box that stops movement and sight. `y0 > 0` is a canopy: mice walk under it, a disguise does not fit, and it hides what is under it from above. */
export type Box = { kind: string; tone: string; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
const box = (kind: string, tone: string, x0: number, z0: number, x1: number, z1: number, y1: number, y0 = 0): Box => ({ kind, tone, x0, x1, z0, z1, y0, y1 });
/** Walls as lines: `[runs along, at, from, to, height, ...door centres]`. The garden's outer sides are a low fence. */
const LINES: readonly (readonly ['x' | 'z', number, number, number, number, ...number[]])[] = [
  ['x', -HZ, -HX, HX, WALL], ['x', HZ, -HX, .5, WALL], ['x', HZ, .5, HX, FENCE], ['z', -HX, -HZ, HZ, WALL], ['z', HX, -HZ, .25, WALL], ['z', HX, .25, HZ, FENCE],
  ['x', -.25, -HX, HX, WALL, -1.4, .05, 1.45], ['x', .25, -HX, HX, WALL, -1.55, -.25, 1.3], ['z', -.7, -HZ, -.25, WALL, -.75], ['z', .8, -HZ, -.25, WALL, -1], ['z', -1, .25, HZ, WALL, 1], ['z', .5, .25, HZ, WALL, .75],
];
export type Doorway = { along: 'x' | 'z'; at: number; c: number; x: number; z: number };
export const DOORS: readonly Doorway[] = LINES.flatMap(([along, at, , , , ...doors]) => doors.map(c => ({ along, at, c, x: along === 'x' ? c : at, z: along === 'x' ? at : c })));
export const WALLS: readonly Box[] = LINES.flatMap(([along, at, from, to, tall, ...doors]) => {
  const cuts = [from - THICK / 2, ...doors.flatMap(c => [c - DOOR / 2, c + DOOR / 2]), to + THICK / 2], kind = tall === WALL ? 'wall' : 'fence';
  return Array.from({ length: cuts.length / 2 }, (_, i) => along === 'x' ? box(kind, '', cuts[i * 2], at - THICK / 2, cuts[i * 2 + 1], at + THICK / 2, tall) : box(kind, '', at - THICK / 2, cuts[i * 2], at + THICK / 2, cuts[i * 2 + 1], tall));
});
/** Bright, saturated tones: dark colours vanish on see-through glasses. */
export const FURNITURE: readonly Box[] = [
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
];
/** A table, bed or bench the seeker can rattle: its public id is `RATTLE` plus its place in `FURNITURE`. */
export const RATTLE = 9000, low = (b: Box) => b.y0 > 0 && b.y0 < .15;
export const FLOOR_TINT = '#f6c887', CRUMB = '#ffe45c';
/** Mouse holes, in the walls, with the way into the room. Crumbs go here; mice come out of them. */
export const HOLES: readonly { x: number; z: number; nx: number; nz: number }[] = [{ x: -1.8, z: -HZ, nx: 0, nz: 1 }, { x: .42, z: -HZ, nx: 0, nz: 1 }, { x: HX, z: -.75, nx: -1, nz: 0 }, { x: -HX, z: .8, nx: 1, nz: 0 }, { x: 1.5, z: HZ, nx: 0, nz: -1 }];
/** One gadget a room: a mouse that steps on `x, z` sets it off (noisily). `at` is where the gadget itself sits. */
export const GADGETS: readonly { name: string; says: string; x: number; z: number; at: Vec3 }[] = [
  { name: 'kettle', says: 'The kettle whistles!', x: -.95, z: -1.2, at: [-.95, .17, -1.39] }, { name: 'gramophone', says: 'The gramophone crackles!', x: .68, z: -1.2, at: [.68, .12, -1.38] }, { name: 'alarm clock', says: 'The alarm clock rings!', x: 1.19, z: -1.22, at: [1.19, .12, -1.39] },
  { name: 'cuckoo clock', says: 'Cuckoo!', x: .7, z: -.02, at: [.7, .34, -.175] }, { name: 'tap', says: 'The tap gushes!', x: -1.3, z: .48, at: [-1.1, .14, .48] }, { name: 'jack-in-the-box', says: 'The jack-in-the-box pops!', x: .36, z: .54, at: [.36, .1, .36] }, { name: 'birdbath', says: 'Splash in the birdbath!', x: .86, z: 1.3, at: [.67, .12, 1.35] },
];
/** Floor spots a real prop may stand on, by room (the order of `ROOMS`). */
export const PROP_SPOTS: readonly (readonly [number, number])[][] = [
  [[-1.95, -1.38], [-1.62, -1.2], [-1.25, -1.18], [-2, -.5], [-1.75, -.38], [-.85, -1.15], [-1.05, -.42]],
  [[-.45, -1.15], [.1, -1.17], [.32, -1.2], [-.42, -.6], [-.1, -.5], [.3, -.62], [.66, -.76], [.38, -.95]],
  [[1, -1.25], [1.2, -.9], [1.6, -.8], [1.25, -.45], [1.1, -.62], [1.62, -.55], [1.9, -.86]],
  [[-1.85, .14], [-1.1, -.15], [0, .15], [.4, -.15], [1, .15], [1.72, -.14]],
  [[-1.95, 1.06], [-1.2, .76], [-1.78, .5], [-1.32, .36], [-1.33, 1.32], [-1.9, .66]],
  [[-.7, .45], [-.55, .82], [-.3, 1.22], [.08, 1.22], [.05, .42], [.3, 1.05]],
  [[.95, .56], [1.6, .48], [1.72, .98], [1.2, 1.27], [.95, 1.3], [1.56, .85]],
];
/** Where crumbs appear. A good few are under tables and beds. */
export const CRUMB_SPOTS: readonly (readonly [number, number])[] = [
  [-1.4, -.8], [-1.9, -1.3], [-1, -1], [-1.7, -.45], [-.1, -.9], [0, -1.14], [.62, -.33], [-.2, -.38], [1.6, -1.2], [1.05, -1.28], [1.5, -.5], [1.98, -.56],
  [-.78, .16], [.3, .1], [-1.3, 0], [1.9, .16], [1.1, -.1], [-1.54, .99], [-1.9, 1.1], [-1.3, 1], [-1.75, .35], [-.12, .8], [-.7, 1.3], [.3, .7], [-.6, .6], [.1, 1.35],
  [1.2, .88], [.72, .35], [1.8, 1.1], [1.3, 1.35], [1, 1.2], [1.7, .4],
];

const BLOCKS: readonly Box[] = [...WALLS, ...FURNITURE], SOLID = BLOCKS.filter(b => b.y0 < .15), LIMIT_X = HX - THICK / 2 - MOUSE, LIMIT_Z = HZ - THICK / 2 - MOUSE;
const inside = (b: Box, x: number, z: number, grow: number) => x > b.x0 - grow && x < b.x1 + grow && z > b.z0 - grow && z < b.z1 + grow;
/** The table, bed or bench a spot is under, as its place in `FURNITURE`; −1 in the open. */
export const tableOver = (x: number, z: number) => FURNITURE.findIndex(b => low(b) && inside(b, x, z, MOUSE));
export const underTable = (x: number, z: number) => tableOver(x, z) >= 0;
/** Can a mouse (or a disguised one, which tables also stop) stand here? */
export const standable = (x: number, z: number, disguised: boolean, grow = MOUSE) => Math.abs(x) <= HX - THICK / 2 - grow && Math.abs(z) <= HZ - THICK / 2 - grow && !SOLID.some(b => (disguised || !b.y0) && inside(b, x, z, grow));
/** Keep a mouse inside the house and out of walls and furniture: the position it ends at when it tries to stand at x, z. */
export function settle(x: number, z: number, disguised: boolean): [number, number] {
  x = Math.max(-LIMIT_X, Math.min(LIMIT_X, x)); z = Math.max(-LIMIT_Z, Math.min(LIMIT_Z, z));
  for (let pass = 0, moved = true; moved && pass < 3; pass++) {
    moved = false;
    for (const b of SOLID) {
      if (b.y0 && !disguised || !inside(b, x, z, MOUSE)) continue;
      // Leave by the nearest side.
      const west = x - b.x0 + MOUSE, east = b.x1 + MOUSE - x, north = z - b.z0 + MOUSE, south = b.z1 + MOUSE - z, least = Math.min(west, east, north, south);
      if (least === west) x = b.x0 - MOUSE; else if (least === east) x = b.x1 + MOUSE; else if (least === north) z = b.z0 - MOUSE; else z = b.z1 + MOUSE;
      moved = true;
    }
  }
  return [Math.max(-LIMIT_X, Math.min(LIMIT_X, x)), Math.max(-LIMIT_Z, Math.min(LIMIT_Z, z))];
}
/** The doorway a step from `a` to `b` goes through, or −1. */
export function doorCrossed(ax: number, az: number, bx: number, bz: number) {
  return DOORS.findIndex(d => d.along === 'x' ? (az - d.at) * (bz - d.at) < 0 && Math.abs(bx - d.c) < DOOR / 2 : (ax - d.at) * (bx - d.at) < 0 && Math.abs(bz - d.c) < DOOR / 2);
}

/** Does the straight line from the eye to a point cross a wall or furniture? Doorways are gaps in the walls. */
export function blocked(eye: Vec3, x: number, y: number, z: number): boolean {
  const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
  for (const b of BLOCKS) {
    let near = 0, far = 1;
    if (Math.abs(dx) < 1e-9) { if (eye[0] <= b.x0 || eye[0] >= b.x1) continue; } else { const a = (b.x0 - eye[0]) / dx, c = (b.x1 - eye[0]) / dx; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near >= far) continue; }
    if (Math.abs(dy) < 1e-9) { if (eye[1] <= b.y0 || eye[1] >= b.y1) continue; } else { const a = (b.y0 - eye[1]) / dy, c = (b.y1 - eye[1]) / dy; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near >= far) continue; }
    if (Math.abs(dz) < 1e-9) { if (eye[2] <= b.z0 || eye[2] >= b.z1) continue; } else { const a = (b.z0 - eye[2]) / dz, c = (b.z1 - eye[2]) / dz; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near >= far) continue; }
    return true;
  }
  return false;
}
/** In sight: the eye has a clear line to the bottom or the top of something standing at x, z. */
export const inSight = (eye: Vec3, x: number, z: number, tall: number) => !blocked(eye, x, .012, z) || !blocked(eye, x, tall, z);
export type Head = { p: Vec3; q: Quat };
/** Angle in radians between where the head points and a spot on the floor. */
export function gazeAngle(head: Head, x: number, z: number) { const f = forward(head.q), v = normalize(sub([x, .03, z], head.p)); return Math.acos(Math.max(-1, Math.min(1, f[0] * v[0] + f[1] * v[1] + f[2] * v[2]))); }
/** 0 outside, 1 near the gaze (phones warn), 2 inside it. The pool is a cone that stops widening at `GAZE.pool` across the floor. */
export const gazeLevel = (head: Head, x: number, z: number): 0 | 1 | 2 => {
  const angle = gazeAngle(head, x, z), far = Math.hypot(x - head.p[0], .03 - head.p[1], z - head.p[2]);
  return angle <= Math.min(GAZE.watch, Math.atan(GAZE.pool / far)) ? 2 : angle <= Math.min(GAZE.near, Math.atan(GAZE.rim / far)) ? 1 : 0;
};
/** Where the gaze meets the floor, or null when it never comes down within `reach`. */
export function gazeSpot(head: Head, reach = 9): [number, number] | null { const f = forward(head.q), t = f[1] < -1e-3 ? -head.p[1] / f[1] : Infinity; return t <= reach ? [head.p[0] + f[0] * t, head.p[2] + f[2] * t] : null; }
/** The rim of the pool (`rim`: of the warning ring around it) on the floor, as a polygon, for maps and markers. Empty when the gaze misses the floor. */
export function gazeFootprint(head: Head, rim = false, points = 28): [number, number][] {
  const f = forward(head.q), spot = gazeSpot(head); if (!spot) return [];
  const far = Math.hypot(spot[0] - head.p[0], head.p[1], spot[1] - head.p[2]), angle = Math.min(rim ? GAZE.near : GAZE.watch, Math.atan((rim ? GAZE.rim : GAZE.pool) / far));
  const side = normalize(Math.abs(f[1]) > .999 ? [1, 0, 0] : [-f[2], 0, f[0]]), up: Vec3 = [side[1] * f[2] - side[2] * f[1], side[2] * f[0] - side[0] * f[2], side[0] * f[1] - side[1] * f[0]];
  return Array.from({ length: points }, (_, i) => {
    const turn = i / points * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), a = Math.cos(turn) * s, b = Math.sin(turn) * s;
    const d = [f[0] * c + side[0] * a + up[0] * b, f[1] * c + side[1] * a + up[1] * b, f[2] * c + side[2] * a + up[2] * b], t = d[1] < -1e-3 ? Math.min(far * 3, -head.p[1] / d[1]) : far * 3;
    return [head.p[0] + d[0] * t, head.p[2] + d[2] * t];
  });
}
/** Something the seeker can pinch: a prop, a mouse, or a table to rattle (`r` is its half-width; default a prop's). */
export type Suspect = { id: number; x: number; z: number; tall: number; r?: number };
/** Forgiving aim: the suspect closest to the ray's direction, within `AIM` plus its own apparent size. */
export function aimAt(ray: { o: Vec3; d: Vec3 }, suspects: readonly Suspect[]): Suspect | null {
  let best: Suspect | null = null, least = Infinity;
  for (const suspect of suspects) {
    const v = sub([suspect.x, suspect.tall / 2, suspect.z], ray.o), distance = Math.hypot(v[0], v[1], v[2]) || 1e-6;
    const angle = Math.acos(Math.max(-1, Math.min(1, (v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2]) / distance))), size = Math.atan((suspect.r ?? .045) / distance);
    // A table is a big target: it wins only when the ray is on it and no prop or mouse is nearer the ray.
    if (angle <= (suspect.r ? size : AIM + size) && angle - (suspect.r ? 0 : size) < least) { best = suspect; least = angle - (suspect.r ? 0 : size); }
  }
  return best;
}
/** The tables, beds and benches as suspects. */
export const RATTLES: readonly Suspect[] = FURNITURE.flatMap((b, i) => low(b) ? [{ id: RATTLE + i, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, tall: b.y1 * 2, r: Math.min(b.x1 - b.x0, b.z1 - b.z0) / 2 }] : []);
/** Head rotation that looks from one point at another. */
export function lookAt(from: Vec3, to: Vec3): Quat { const d = sub(to, from); return quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))); }

/** The same pose measured in a house `k` times the size: positions scale, directions do not. The glasses send their pose divided by the size they show the house at. */
export function scalePose(pose: XrPose, k: number): XrPose {
  const at = (p: Vec3): Vec3 => [p[0] * k, p[1] * k, p[2] * k], both = (hands?: { left?: Vec3; right?: Vec3 }) => ({ ...(hands?.left ? { left: at(hands.left) } : {}), ...(hands?.right ? { right: at(hands.right) } : {}) });
  return { ...pose, head: { p: at(pose.head.p), q: pose.head.q }, ray: { o: at(pose.ray.o), d: pose.ray.d }, ...(pose.hands ? { hands: both(pose.hands), palms: both(pose.palms) } : {}) };
}

/* Views. Positions travel as whole millimetres and angles as whole degrees, in flat arrays. */
export type Sub = 'wait' | 'hide' | 'hunt' | 'over';
export type Cast = { id: string; name: string; color: string; bot: boolean; score: number; turn: number; role: 'seek' | 'hide' | 'idle'; caught: boolean; slot: number };
/** `door`, `prank` and `home` are the noises a mouse cannot help making: `kind` is the doorway, the gadget or the hole. */
export type Fx = { n: number; at: number; t: 'spot' | 'catch' | 'miss' | 'rattle' | 'squeak' | 'door' | 'prank' | 'home' | 'hunt' | 'over'; x: number; z: number; slot?: number; kind?: number; tier?: number };
/** The seeker's view: all the TV and the glasses are ever sent. */
export type View = {
  turn: number; phase: XrTurnPhase; sub: Sub; wearer: string | null; headset: string; seconds: number;
  /** Milliseconds left in the hunt (frozen while paused) and in the hide. */
  left: number; hide: number;
  /** The headset's packed pose in the house's frame, and how large the wearer shows the house (thousandths): the giant the phones draw is that much bigger than a person. */
  pose: number[] | null; scale: number;
  /** `[id, kind, x, z, turn]` for each prop in sight, real and pretend alike. */
  props: number[];
  /** `[id, slot, x, z, heading, flags]` for each undisguised mouse in sight; every mouse once the turn is over. */
  mice: number[];
  /** `[x, z]` for each crumb, and `[x, z, age in tenths of a second]` for each puff of dust in sight. */
  crumbs: number[]; dust: number[];
  cast: Cast[]; fx: Fx[];
};
/** A phone's private view. The wearer's own phone gets `role: 'seek'` and nothing else. */
export type Own = { role: 'seek' | 'hide' | 'idle'; me: Me | null; mice: number[]; props: number[]; crumbs: number[] };
/** `done` has a bit for each gadget this mouse has set off; `dusty`: it is running fast enough to leave a trail. */
export type Me = { slot: number; kind: number; carry: boolean; caught: boolean; exposed: number; watch: 0 | 1 | 2 | 3; heat: number; squeak: number; table: boolean; points: number; done: number; dusty: boolean };
export type PropView = { id: number; kind: number; x: number; z: number; turn: number };
export type MouseView = { id: number; slot: number; x: number; z: number; heading: number; exposed: boolean; carry: boolean; caught: boolean; kind: number };
const mm = (n: number) => Math.round(n * 1000);
export const packProp = (p: PropView) => [p.id, p.kind, mm(p.x), mm(p.z), Math.round(p.turn / RAD)];
export const packMouse = (m: MouseView) => [m.id, m.slot, mm(m.x), mm(m.z), Math.round(m.heading / RAD), +m.exposed | +m.carry << 1 | +m.caught << 2 | m.kind + 1 << 3];
const rows = <T>(flat: readonly number[], width: number, read: (row: readonly number[]) => T) => Array.from({ length: flat.length / width }, (_, i) => read(flat.slice(i * width, i * width + width)));
export const readProps = (flat: readonly number[]) => rows<PropView>(flat, 5, r => ({ id: r[0], kind: r[1], x: r[2] / 1000, z: r[3] / 1000, turn: r[4] * RAD }));
export const readMice = (flat: readonly number[]) => rows<MouseView>(flat, 6, r => ({ id: r[0], slot: r[1], x: r[2] / 1000, z: r[3] / 1000, heading: r[4] * RAD, exposed: !!(r[5] & 1), carry: !!(r[5] & 2), caught: !!(r[5] & 4), kind: (r[5] >> 3) - 1 }));
export const readCrumbs = (flat: readonly number[]) => rows(flat, 2, r => ({ x: r[0] / 1000, z: r[1] / 1000 }));
export const readDust = (flat: readonly number[]) => rows(flat, 3, r => ({ x: r[0] / 1000, z: r[1] / 1000, age: r[2] / 10 }));
