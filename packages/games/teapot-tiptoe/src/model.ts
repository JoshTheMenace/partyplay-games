/**
 * Shared by the server rules, the phones, the 3D scene and tests. Pure: the room, sight and aim maths and the view types.
 * Frame: metres, +Y up, −Z north, origin at the middle of the parlour floor (DESIGN.md).
 */
import { forward, normalize, quatFromYawPitch, sub, type Quat, type Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

export type Settings = { seconds: 45 | 90 | 120; hiders: number };
export type Stick = { x: number; y: number };
/** What a seat holds on the wire: a phone its stick, the glasses their packed pose. */
export type Held = Stick | number[];
export type Action = { t: 'start'; turn: number } | { t: 'poke'; turn: number; id: number } | { t: 'disguise'; turn: number; on: boolean } | { t: 'squeak'; turn: number };

export const HALF = .6, WALL = .22, MOUSE = .028;
export const KINDS = ['teapot', 'books', 'plant'] as const;
/** Sight is tested at the floor and at the top of the thing. */
export const TALL = { mouse: .055, prop: .09 };
export const SPEED = { run: .3, slide: .1, carry: .9 };
export const RULES = {
  hideMs: 7000, exposedMs: 2600, heatUp: .7, heatDown: .5, squeakMs: 7000, pokeMs: 700, missMs: 6000, graceMs: 500,
  crumbs: 5, crumbMs: 3000, pick: .045, drop: .075, blur: .1,
  points: { catch: 3, sweep: 2, crumb: 2, survive: 3, squeak: [1, 2, 3] },
} as const;
const RAD = Math.PI / 180;
export const GAZE = { watch: 7 * RAD, near: 11 * RAD }, AIM = 4 * RAD;

export type Furniture = 'sofa' | 'bookcase' | 'armchair' | 'table' | 'ottoman' | 'piano' | 'pedestal' | 'desk';
/** A table has `y0 > 0`: mice walk under it, a disguise does not fit, and it hides what is under it from above. */
export type Box = { kind: Furniture; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
const box = (kind: Furniture, x0: number, z0: number, x1: number, z1: number, y1: number, y0 = 0): Box => ({ kind, x0, x1, z0, z1, y0, y1 });
export const FURNITURE: readonly Box[] = [
  box('sofa', -.44, -.57, 0, -.39, .16), box('bookcase', -.58, -.16, -.46, .22, .3), box('armchair', .36, -.14, .56, .06, .15),
  box('table', -.2, -.14, .08, .04, .09, .05), box('ottoman', -.12, .22, .02, .34, .085), box('piano', -.52, .36, -.24, .52, .2),
  box('pedestal', .2, .28, .34, .42, .13), box('desk', .22, -.57, .54, -.43, .115, .05),
];
/** Bright, saturated tones: dark colours vanish on see-through glasses. Shared by the 3D parlour and the phone map. */
export const TONES: Record<Furniture, string> = { sofa: '#28c6e7', bookcase: '#b58aff', armchair: '#78d955', table: '#ffd24a', ottoman: '#ff5748', piano: '#5b8cff', pedestal: '#ff7eb6', desk: '#ffa24a' };
export const FLOOR = '#f6c887', RUG = '#8fe3cf', CRUMB = '#ffe45c';
/** Mouse holes, on the north and south walls. */
export const HOLES: readonly { x: number; z: number }[] = [{ x: .11, z: -HALF }, { x: -.08, z: HALF }];
/** Floor spots a real prop may stand on. */
export const PROP_SPOTS: readonly [number, number][] = [
  [-.52, -.3], [-.3, -.3], [-.02, -.27], [.16, -.36], [.3, -.3], [.52, -.3], [.26, -.02], [.17, .14], [-.34, 0], [-.38, .27],
  [-.2, .14], [.08, .46], [.42, .5], [.45, .2], [.53, .36], [-.54, .29], [-.16, .5], [.22, .54], [.08, .2], [-.32, -.16],
];
/** Where crumbs appear. The first two are under tables. */
export const CRUMB_SPOTS: readonly [number, number][] = [
  [-.06, -.05], [.38, -.5], [.2, -.2], [-.36, -.24], [.46, .14], [-.22, .26], [.3, .5], [-.07, .43], [.02, .12], [-.5, -.36], [.5, -.24], [-.4, .14],
];

const inside = (b: Box, x: number, z: number, grow: number) => x > b.x0 - grow && x < b.x1 + grow && z > b.z0 - grow && z < b.z1 + grow;
export const underTable = (x: number, z: number) => FURNITURE.some(b => b.y0 > 0 && inside(b, x, z, MOUSE));
/** Can a mouse (or a disguised one, which tables also stop) stand here? */
export const standable = (x: number, z: number, disguised: boolean, grow = MOUSE) => Math.abs(x) <= HALF - grow && Math.abs(z) <= HALF - grow && !FURNITURE.some(b => (disguised || !b.y0) && inside(b, x, z, grow));
/** Keep a mouse out of furniture and inside the walls: the position it ends at when it tries to stand at x, z. */
export function settle(x: number, z: number, disguised: boolean): [number, number] {
  const lim = HALF - MOUSE; x = Math.max(-lim, Math.min(lim, x)); z = Math.max(-lim, Math.min(lim, z));
  for (const b of FURNITURE) {
    if (b.y0 && !disguised || !inside(b, x, z, MOUSE)) continue;
    // Leave by the nearest side that is still inside the walls.
    const exits: [number, number, number][] = [[x - (b.x0 - MOUSE), b.x0 - MOUSE, z], [b.x1 + MOUSE - x, b.x1 + MOUSE, z], [z - (b.z0 - MOUSE), x, b.z0 - MOUSE], [b.z1 + MOUSE - z, x, b.z1 + MOUSE]];
    const exit = exits.filter(([, ex, ez]) => Math.abs(ex) <= lim && Math.abs(ez) <= lim).sort((p, q) => p[0] - q[0])[0];
    if (exit) [, x, z] = exit;
  }
  return [Math.max(-lim, Math.min(lim, x)), Math.max(-lim, Math.min(lim, z))];
}

/** Does the straight line from the eye to a point cross furniture? */
export function blocked(eye: Vec3, x: number, y: number, z: number): boolean {
  const d = [x - eye[0], y - eye[1], z - eye[2]];
  return FURNITURE.some(b => {
    let near = 0, far = 1; const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(d[axis]) < 1e-9) { if (eye[axis] <= lo[axis] || eye[axis] >= hi[axis]) return false; continue; }
      const a = (lo[axis] - eye[axis]) / d[axis], c = (hi[axis] - eye[axis]) / d[axis];
      near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c));
      if (near >= far) return false;
    }
    return true;
  });
}
/** In sight: the eye has a clear line to the bottom or the top of something standing at x, z. */
export const inSight = (eye: Vec3, x: number, z: number, tall: number) => !blocked(eye, x, .012, z) || !blocked(eye, x, tall, z);
export type Head = { p: Vec3; q: Quat };
/** Angle in radians between where the head points and a spot on the floor. */
export function gazeAngle(head: Head, x: number, z: number) { const f = forward(head.q), v = normalize(sub([x, .03, z], head.p)); return Math.acos(Math.max(-1, Math.min(1, f[0] * v[0] + f[1] * v[1] + f[2] * v[2]))); }
/** 0 outside, 1 near the gaze (phones warn), 2 inside the cone. */
export const gazeLevel = (head: Head, x: number, z: number): 0 | 1 | 2 => { const angle = gazeAngle(head, x, z); return angle <= GAZE.watch ? 2 : angle <= GAZE.near ? 1 : 0; };
/** Where the gaze cone meets the floor, as a polygon, for maps. Rays that never come down are cut off at `reach`. */
export function gazeFootprint(head: Head, angle = GAZE.watch, points = 28, reach = 3): [number, number][] {
  const f = forward(head.q), side = normalize(Math.abs(f[1]) > .999 ? [1, 0, 0] : [-f[2], 0, f[0]]), up: Vec3 = [side[1] * f[2] - side[2] * f[1], side[2] * f[0] - side[0] * f[2], side[0] * f[1] - side[1] * f[0]];
  return Array.from({ length: points }, (_, i) => {
    const turn = i / points * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), a = Math.cos(turn) * s, b = Math.sin(turn) * s;
    const d = [f[0] * c + side[0] * a + up[0] * b, f[1] * c + side[1] * a + up[1] * b, f[2] * c + side[2] * a + up[2] * b];
    const t = d[1] < -1e-3 ? Math.min(reach, -head.p[1] / d[1]) : reach;
    return [head.p[0] + d[0] * t, head.p[2] + d[2] * t];
  });
}
export type Suspect = { id: number; x: number; z: number; tall: number };
/** Forgiving aim: the suspect closest to the ray's direction, within `AIM` plus its own apparent size. */
export function aimAt(ray: { o: Vec3; d: Vec3 }, suspects: readonly Suspect[]): Suspect | null {
  let best: Suspect | null = null, least = Infinity;
  for (const suspect of suspects) {
    const v = sub([suspect.x, suspect.tall / 2, suspect.z], ray.o), distance = Math.hypot(v[0], v[1], v[2]) || 1e-6;
    const angle = Math.acos(Math.max(-1, Math.min(1, (v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2]) / distance)));
    if (angle <= AIM + Math.atan(.045 / distance) && angle < least) { best = suspect; least = angle; }
  }
  return best;
}
/** Head rotation that looks from one point at another. */
export function lookAt(from: Vec3, to: Vec3): Quat { const d = sub(to, from); return quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))); }

/* Views. Positions travel as whole millimetres and angles as whole degrees, in flat arrays. */
export type Sub = 'wait' | 'hide' | 'hunt' | 'over';
export type Cast = { id: string; name: string; color: string; bot: boolean; score: number; turn: number; role: 'seek' | 'hide' | 'idle'; caught: boolean; slot: number };
export type Fx = { n: number; at: number; t: 'spot' | 'catch' | 'miss' | 'squeak' | 'hunt' | 'over'; x: number; z: number; slot?: number; kind?: number; tier?: number };
/** The seeker's view: all the TV and the glasses are ever sent. */
export type View = {
  turn: number; phase: XrTurnPhase; sub: Sub; wearer: string | null; headset: string; seconds: number;
  /** Milliseconds left in the hunt (frozen while paused) and in the hide. */
  left: number; hide: number;
  /** The headset's packed pose in the parlour's frame. */
  pose: number[] | null;
  /** `[id, kind, x, z, turn]` for each prop in sight, real and pretend alike. */
  props: number[];
  /** `[id, slot, x, z, heading, flags]` for each undisguised mouse in sight; every mouse once the turn is over. */
  mice: number[];
  /** `[x, z]` for each crumb. */
  crumbs: number[];
  cast: Cast[]; fx: Fx[];
};
/** A phone's private view. The wearer's own phone gets `role: 'seek'` and nothing else. */
export type Own = { role: 'seek' | 'hide' | 'idle'; me: Me | null; mice: number[]; props: number[] };
export type Me = { slot: number; kind: number; carry: boolean; caught: boolean; exposed: number; watch: 0 | 1 | 2 | 3; heat: number; squeak: number; table: boolean; points: number };
export type PropView = { id: number; kind: number; x: number; z: number; turn: number };
export type MouseView = { id: number; slot: number; x: number; z: number; heading: number; exposed: boolean; carry: boolean; caught: boolean; kind: number };
const mm = (n: number) => Math.round(n * 1000);
export const packProp = (p: PropView) => [p.id, p.kind, mm(p.x), mm(p.z), Math.round(p.turn / RAD)];
export const packMouse = (m: MouseView) => [m.id, m.slot, mm(m.x), mm(m.z), Math.round(m.heading / RAD), +m.exposed | +m.carry << 1 | +m.caught << 2 | m.kind + 1 << 3];
const rows = <T>(flat: readonly number[], width: number, read: (row: readonly number[]) => T) => Array.from({ length: flat.length / width }, (_, i) => read(flat.slice(i * width, i * width + width)));
export const readProps = (flat: readonly number[]) => rows<PropView>(flat, 5, r => ({ id: r[0], kind: r[1], x: r[2] / 1000, z: r[3] / 1000, turn: r[4] * RAD }));
export const readMice = (flat: readonly number[]) => rows<MouseView>(flat, 6, r => ({ id: r[0], slot: r[1], x: r[2] / 1000, z: r[3] / 1000, heading: r[4] * RAD, exposed: !!(r[5] & 1), carry: !!(r[5] & 2), caught: !!(r[5] & 4), kind: (r[5] >> 3) - 1 }));
export const readCrumbs = (flat: readonly number[]) => rows(flat, 2, r => ({ x: r[0] / 1000, z: r[1] / 1000 }));
