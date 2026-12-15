/**
 * Shared by the server rules, the phones, the 3D scenes and tests. Pure: the sight and aim maths, the tuning numbers and the
 * view types. The houses themselves are in houses.ts.
 * Frame: metres, +Y up, −Z north, origin at the middle of the house floor (DESIGN.md). Everything a screen is sent, the
 * seeker's head included, is in this frame: sliding, turning or resizing the house in the glasses only changes where the head is in it.
 */
import { forward, normalize, quatFromYawPitch, sub, type Quat, type Vec3, type XrPose } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

export const HOUSE_IDS = ['dollhouse', 'castle', 'toyshop', 'hotel'] as const, RULE_IDS = ['classic', 'torch', 'feast'] as const;
export type HouseId = typeof HOUSE_IDS[number]; export type RuleId = typeof RULE_IDS[number];
/** `seconds` is the hunt, `hide` the head start (never under 45). `hunts`: how many hunts the giant plays in one game; whoever joined as the glasses is the giant in all of them. */
export type Settings = { seconds: 45 | 90 | 120 | 150; hide: 45 | 60 | 90; hiders: number; house: 'tour' | HouseId; rule: RuleId; hunts: 1 | 2 | 3 | 4; music: boolean; tune: Partial<Tune> };
export type Stick = { x: number; y: number };
/** What a seat holds on the wire: a phone its stick, turned into the house's frame; the glasses their packed pose, how large they show the house, and `on` while they are on a head but the house is not yet put down (the pose says not worn until it is). */
export type Held = Stick | number[] | { pose: number[]; scale: number; on?: boolean };
/** A stick pushed on a screen whose camera is turned by `yaw`, as a push in the house's frame: up the screen is away from the camera. Kept inside the range the rules accept: a full push, rounded to thousandths and turned, can come to 1.0004. */
export const turnStick = (stick: Stick, yaw: number): Stick => { const cos = Math.cos(yaw), sin = Math.sin(yaw), clamp = (n: number) => Math.max(-1, Math.min(1, n)); return { x: clamp(stick.x * cos + stick.y * sin), y: clamp(-stick.x * sin + stick.y * cos) }; };
export type Action = { t: 'start' | 'squeak' | 'shake' | 'haunt' | 'pass'; turn: number } | { t: 'poke'; turn: number; id: number } | { t: 'disguise'; turn: number; on: boolean } | { t: 'tune'; turn: number; key: TuneKey | 'reset'; value: number };

/** Half the house, wall height and thickness, the heights of a picket fence and a low stone sill, a mouse's radius, the width of a doorway. */
export const HX = 2.1, HZ = 1.5, WALL = .26, THICK = .04, FENCE = .09, SILL = .1, MOUSE = .028, DOOR = .28;
export const KINDS = ['teapot', 'books', 'plant', 'pot', 'duck', 'blocks', 'boot', 'can', 'lamp', 'rolls', 'goblet', 'helmet', 'candle', 'keg', 'crown', 'robot', 'ball', 'drum', 'teddy', 'rocket'] as const;
export const KIND_NAMES = ['teapot', 'stack of books', 'plant', 'cooking pot', 'rubber duck', 'toy blocks', 'boot', 'watering can', 'lamp', 'stack of loo rolls', 'goblet', 'helmet', 'candle', 'keg', 'crown', 'toy robot', 'beach ball', 'toy drum', 'teddy bear', 'toy rocket'] as const;
/** Sight is tested at the floor and at the top of the thing. `sheet`: the top of the dust sheet, where the warm-up targets stand. */
export const TALL = { mouse: .055, prop: .09, dust: .02, sheet: WALL + .08, bunny: .165 };
/** During the hide, keep the buttons' pinch margins above the raised dust bunnies as the house changes size. */
export const signHeight = (cm: number, scale: number, hide: boolean, expanded: boolean) => cm / 100 + (hide ? (TALL.sheet + TALL.bunny) * scale : 0) + (expanded ? .32 : 0);
/** Metres a second. A stick pushed past `dust` of the way leaves a trail; a gentler one tiptoes. A ghost drifts a little faster than a mouse runs. */
export const SPEED = { run: .36, slide: .12, carry: .9, gold: .8, dust: .72, ghost: .44 };
export const RULES = {
  exposedMs: 3000, heatDown: .5, squeakMs: 8000, pokeMs: 700, missMs: 8000, rattleMs: 4000,
  crumbs: 10, crumbMs: 4000, pick: .05, drop: .1, blur: .14, dustMs: 4500, dustGap: .11, reach: .08, quietMs: 5000,
  /** The golden crumb: first seen this long into the hunt, then this long after the last one went home. */
  goldMs: [16000, 26000],
  /** Lights out: the seeker's screens are sent only what stands this near the middle of the light. */
  torch: .62,
  /** The warm-up under the dust sheet: how many pops earn the second and third Shake, and the wait between pops. */
  drill: [3, 7], drillMs: 250,
  /** A Shake: the warning before it lands, and how far a startled mouse's yelp is blurred. */
  quakeMs: 1300, yelp: .1,
  /** A ghost's Haunt: how near a prop must be, how long the ghost can slide it, how long a poke on it still counts as fooled, and the rest between haunts. */
  haunt: .32, rideMs: 2600, fooledMs: 7000, hauntMs: 5000,
  /** A phone gone this long hands its mouse to the computer until it is back. */
  absentMs: 3000,
  points: { sweep: 5, spot: 1, crumb: 3, gold: 9, gadget: 2, tour: 5, survive: 5, squeak: [1, 2, 3], fool: 3 },
} as const;
/** What a catch pays the seeker: three in a small house, less in a crowd, where there are many more to catch. Measured with tools/balance.ts so a turn with the glasses pays about the same at every room size. */
export const catchPoints = (hiders: number) => Math.max(1, Math.min(3, Math.round(12 / Math.max(1, hiders))));
/** How many real props stand about, and how many crumbs lie on the floor and how often one appears: more mice need more of each. */
export const stock = (hiders: number, rooms: number, feast: boolean) => ({ props: Math.min(54, Math.max(24, rooms * 3, Math.round(hiders * 1.5) + 12)), crumbs: Math.round(Math.max(RULES.crumbs, hiders * 1.2) * (feast ? 2 : 1)), crumbMs: Math.max(700, RULES.crumbMs * 4 / Math.max(4, hiders)) / (feast ? 2 : 1) });
const RAD = Math.PI / 180;

/**
 * Every number that depends on real hands and real optics, in one place: the host's Game rules list them, and so does the
 * Tune panel in the glasses. `side` says who reads it: the rules on the server, or the glasses themselves.
 * `turn`: which way to turn it when something is wrong on the real thing.
 */
export const TUNE_SPEC = {
  gaze: { label: 'Gaze cone', unit: '°', min: 4, max: 14, step: 1, def: 7, side: 'rules', turn: 'Mice are never spotted: wider. A glance spots everything: narrower.' },
  pool: { label: 'Light pool', unit: 'cm', min: 15, max: 60, step: 5, def: 30, side: 'rules', turn: 'The pool of light is lost on the floor: larger. It floods a whole room: smaller.' },
  stare: { label: 'Stare to spot', unit: 'ms', min: 300, max: 1500, step: 100, def: 700, side: 'rules', turn: 'Head tracking jitters and spots nobody: shorter. Phones cannot react in time: longer.' },
  grace: { label: 'Poke grace', unit: 'ms', min: 200, max: 1500, step: 100, def: 500, side: 'rules', turn: 'Pokes answer “It slipped out of sight”: longer.' },
  aim: { label: 'Aim help', unit: '°', min: 1, max: 10, step: .5, def: 4, side: 'glasses', turn: 'The ring will not settle on a suspect: more. It jumps to the wrong one: less.' },
  hold: { label: 'Pinch hold', unit: 'ms', min: 0, max: 400, step: 20, def: 80, side: 'glasses', turn: 'Stray pinches poke things: longer. Pokes feel late or get lost: shorter.' },
  steady: { label: 'Hand smoothing', unit: 'ms', min: 0, max: 300, step: 20, def: 60, side: 'glasses', turn: 'The pointing ray shakes: more. It lags behind the hand: less.' },
  glide: { label: 'House smoothing', unit: 'ms', min: 0, max: 300, step: 30, def: 90, side: 'glasses', turn: 'The house jitters while held: more. It swims after the hand: less.' },
  size: { label: 'House size', unit: '%', min: 28, max: 100, step: 4, def: 44, side: 'glasses', turn: 'Mice are too small to aim at: larger. The house does not fit the floor or the view: smaller.' },
  near: { label: 'House distance', unit: 'cm', min: 60, max: 220, step: 10, def: 130, side: 'glasses', turn: 'The near rooms are under your knees: farther. The far rooms are out of reach: nearer.' },
  dwell: { label: 'Gaze to place', unit: 's', min: 0, max: 6, step: .5, def: 3, side: 'glasses', turn: 'The house lands before you are ready: longer, or 0 for pinch only. The pinch is not seen: shorter.' },
  sign: { label: 'Sign height', unit: 'cm', min: 20, max: 120, step: 10, def: 50, side: 'glasses', turn: 'The clock and buttons are cut off by the view: lower or higher until they sit with the far rooms.' },
  ring: { label: 'Marker boldness', unit: '%', min: 50, max: 250, step: 25, def: 100, side: 'glasses', turn: 'Rings and the light pool are faint on see-through lenses: bolder.' },
  glow: { label: 'House brightness', unit: '%', min: 60, max: 160, step: 10, def: 100, side: 'glasses', turn: 'The house is washed out by the room: brighter. It glares: dimmer.' },
  echo: { label: 'Sound in the glasses', unit: '', min: 0, max: 2, step: 1, def: 1, side: 'glasses', turn: '0 silent, 1 your own pokes and the clock, 2 everything. Turn down if the TV and the glasses echo.' },
} as const;
export type TuneKey = keyof typeof TUNE_SPEC; export type Tune = Record<TuneKey, number>;
export const TUNE_KEYS = Object.keys(TUNE_SPEC) as TuneKey[];
export const isTuneKey = (key: unknown): key is TuneKey => typeof key === 'string' && Object.hasOwn(TUNE_SPEC, key);
/** A value inside its range, on its step. */
export const snapTune = (key: TuneKey, value: number) => { const { min, max, step } = TUNE_SPEC[key]; return Math.round(Math.round((Math.max(min, Math.min(max, value)) - min) / step) * step * 100 + min * 100) / 100; };
export const tuned = (over: Partial<Tune> = {}): Tune => Object.fromEntries(TUNE_KEYS.map(key => [key, over[key] === undefined ? TUNE_SPEC[key].def : snapTune(key, over[key]!)])) as Tune;
export const readTune = (flat: readonly number[] | undefined): Tune => tuned(Object.fromEntries(TUNE_KEYS.map((key, i) => [key, flat?.[i]]).filter(([, value]) => typeof value === 'number')) as Partial<Tune>);
/** The gaze: a cone (`watch`; the phones warn at `near`), whose pool on the floor is never wider than `pool` (`rim`), however far back the seeker stands. */
export type Gaze = { watch: number; near: number; pool: number; rim: number };
export const gazeOf = (tune: Tune): Gaze => ({ watch: tune.gaze * RAD, near: tune.gaze * RAD * 11 / 7, pool: tune.pool / 100, rim: tune.pool / 100 * 1.53 });
export const GAZE = gazeOf(tuned()), AIM = TUNE_SPEC.aim.def * RAD;
/** How large the wearer may show the house, and the sizes the Size button steps through. */
export const SCALES = [.32, .44, .64, .9] as const, SCALE = { min: .28, max: 1, start: TUNE_SPEC.size.def / 100 };
/** Choose a nearby floor point, or a real table in the same band. A wall is never a tabletop. */
export function placement(eye: Vec3, ray: { o: Vec3; d: Vec3 }, tune: Pick<Tune, 'near' | 'size'>) {
  const down = ray.d[1] < -.25, t = down ? -ray.o[1] / ray.d[1] : 1;
  const dx = ray.o[0] + ray.d[0] * t - eye[0], dz = ray.o[2] + ray.d[2] * t - eye[2], far = Math.hypot(dx, dz);
  // Even a small model must stay within the torch's nine-metre reach in house space.
  const range = tune.size * .087, distance = tune.near / 100;
  const limit = Math.sqrt(Math.max(.09, range * range - eye[1] * eye[1]));
  const near = Math.min(limit, Math.max(distance - .3, Math.min(distance + .3, far)));
  const floor: Vec3 = [eye[0] + (far ? dx / far * near : 0), 0, eye[2] + (far ? dz / far * near : -near)];
  const accepts = (p: Vec3, up: number) => {
    const away = Math.hypot(p[0] - eye[0], p[2] - eye[2]), drop = eye[1] - p[1];
    return down && up >= .94 && p[1] >= -.2 && drop >= .35 && Math.abs(away - distance) <= .3 && Math.hypot(away, drop) <= range;
  };
  return { floor, accepts, down };
}
export const shortTurn = (delta: number) => Math.atan2(Math.sin(delta), Math.cos(delta));

/** How the wearer holds the house on its stage: the house point at the stage's middle, its turn and its size. */
export type Hold = { x: number; z: number; yaw: number; scale: number };
/** Two pinching hands as the second pinch began: the house point between them, how far apart and which way they lay, and the hold then. */
export type Grip = { held: readonly [number, number]; wide: number; turn: number; yaw: number; scale: number };
/** A stage floor point as a point of the house. */
export const onHouse = (hold: Hold, x: number, z: number): [number, number] => [hold.x + (x * Math.cos(hold.yaw) - z * Math.sin(hold.yaw)) / hold.scale, hold.z + (x * Math.sin(hold.yaw) + z * Math.cos(hold.yaw)) / hold.scale];
/** Slide the house so its point `held` lies under a stage point: what a pinch that took hold of the floor does. The middle of the stage never leaves the house. */
export function pull(hold: Hold, held: readonly [number, number], x: number, z: number) { const [dx, dz] = onHouse({ ...hold, x: 0, z: 0 }, x, z); hold.x = Math.max(-HX, Math.min(HX, held[0] - dx)); hold.z = Math.max(-HZ, Math.min(HZ, held[1] - dz)); }
/** Two hands: the house point that was between them stays between them, turns as they turn and grows as they part. */
export function twoHands(hold: Hold, from: Grip, mid: readonly [number, number], wide: number, turn: number) {
  if (from.wide < .035) return;
  hold.scale = Math.max(SCALE.min, Math.min(SCALE.max, from.scale * wide / from.wide));
  hold.yaw = from.yaw + shortTurn(turn - from.turn);
  pull(hold, from.held, mid[0], mid[1]);
}
/** Where the unscaled frame the house stands in sits on the stage: `[x, z, turn]`. The head pose is sent in this frame, divided by the size. */
export const framePlace = (hold: Hold): [number, number, number] => { const fx = hold.x * hold.scale, fz = hold.z * hold.scale, cos = Math.cos(hold.yaw), sin = Math.sin(hold.yaw); return [-(fx * cos + fz * sin), fx * sin - fz * cos, hold.yaw]; };

/** A box that stops movement and sight. `y0 > 0` is a canopy: mice walk under it, a disguise does not fit, and it hides what is under it from above. */
export type Box = { kind: string; tone: string; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
/** A table, bed or bench the seeker can rattle: its public id is `RATTLE` plus its place in the house's furniture. A warm-up target's id is `DRILL` plus its number. */
export const RATTLE = 9000, DRILL = 9800, low = (b: Box) => b.y0 > 0 && b.y0 < .15;
export const CRUMB = '#ffe45c', GOLD = '#ffb300';
/** What sight and movement need of a house (houses.ts builds them). */
export type Solid = { blocks: readonly Box[]; solid: readonly Box[] };
const inside = (b: Box, x: number, z: number, grow: number) => x > b.x0 - grow && x < b.x1 + grow && z > b.z0 - grow && z < b.z1 + grow, LIMIT_X = HX - THICK / 2 - MOUSE, LIMIT_Z = HZ - THICK / 2 - MOUSE;
/** Can a mouse (or a disguised one, which tables also stop) stand here? */
export const standable = (h: Solid, x: number, z: number, disguised: boolean, grow = MOUSE) => Math.abs(x) <= HX - THICK / 2 - grow && Math.abs(z) <= HZ - THICK / 2 - grow && !h.solid.some(b => (disguised || !b.y0) && inside(b, x, z, grow));
/** The table, bed or bench a spot is under, as its place in `furniture`; −1 in the open. */
export const tableOver = (furniture: readonly Box[], x: number, z: number) => furniture.findIndex(b => low(b) && inside(b, x, z, MOUSE));
/** Keep a mouse inside the house and out of walls and furniture: the position it ends at when it tries to stand at x, z. */
export function settle(h: Solid, x: number, z: number, disguised: boolean): [number, number] {
  x = Math.max(-LIMIT_X, Math.min(LIMIT_X, x)); z = Math.max(-LIMIT_Z, Math.min(LIMIT_Z, z));
  for (let pass = 0, moved = true; moved && pass < 3; pass++) {
    moved = false;
    for (const b of h.solid) {
      if (b.y0 && !disguised || !inside(b, x, z, MOUSE)) continue;
      // Leave by the nearest side.
      const west = x - b.x0 + MOUSE, east = b.x1 + MOUSE - x, north = z - b.z0 + MOUSE, south = b.z1 + MOUSE - z, least = Math.min(west, east, north, south);
      if (least === west) x = b.x0 - MOUSE; else if (least === east) x = b.x1 + MOUSE; else if (least === north) z = b.z0 - MOUSE; else z = b.z1 + MOUSE;
      moved = true;
    }
  }
  return [Math.max(-LIMIT_X, Math.min(LIMIT_X, x)), Math.max(-LIMIT_Z, Math.min(LIMIT_Z, z))];
}
/** Does the straight line from the eye to a point cross a wall or furniture? Doorways are gaps in the walls. */
export function blocked(h: Solid, eye: Vec3, x: number, y: number, z: number): boolean {
  const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
  for (const b of h.blocks) {
    let near = 0, far = 1;
    if (Math.abs(dx) < 1e-9) { if (eye[0] <= b.x0 || eye[0] >= b.x1) continue; } else { const a = (b.x0 - eye[0]) / dx, c = (b.x1 - eye[0]) / dx; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near >= far) continue; }
    if (Math.abs(dy) < 1e-9) { if (eye[1] <= b.y0 || eye[1] >= b.y1) continue; } else { const a = (b.y0 - eye[1]) / dy, c = (b.y1 - eye[1]) / dy; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near >= far) continue; }
    if (Math.abs(dz) < 1e-9) { if (eye[2] <= b.z0 || eye[2] >= b.z1) continue; } else { const a = (b.z0 - eye[2]) / dz, c = (b.z1 - eye[2]) / dz; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near >= far) continue; }
    return true;
  }
  return false;
}
/** In sight: the eye has a clear line to the bottom or the top of something standing at x, z. */
export const inSight = (h: Solid, eye: Vec3, x: number, z: number, tall: number) => !blocked(h, eye, x, .012, z) || !blocked(h, eye, x, tall, z);
export type Head = { p: Vec3; q: Quat };
/** Angle in radians between where the head points and a spot on the floor. */
export function gazeAngle(head: Head, x: number, z: number) { const f = forward(head.q), v = normalize(sub([x, .03, z], head.p)); return Math.acos(Math.max(-1, Math.min(1, f[0] * v[0] + f[1] * v[1] + f[2] * v[2]))); }
/** 0 outside, 1 near the gaze (phones warn), 2 inside it. The pool is a cone that stops widening at `pool` across the floor. */
export const gazeLevel = (head: Head, x: number, z: number, gaze: Gaze = GAZE): 0 | 1 | 2 => {
  const angle = gazeAngle(head, x, z), far = Math.hypot(x - head.p[0], .03 - head.p[1], z - head.p[2]);
  return angle <= Math.min(gaze.watch, Math.atan(gaze.pool / far)) ? 2 : angle <= Math.min(gaze.near, Math.atan(gaze.rim / far)) ? 1 : 0;
};
/** Where the gaze meets the floor, or null when it never comes down within `reach`. */
export function gazeSpot(head: Head, reach = 9): [number, number] | null { const f = forward(head.q), t = f[1] < -1e-3 ? -head.p[1] / f[1] : Infinity; return t <= reach ? [head.p[0] + f[0] * t, head.p[2] + f[2] * t] : null; }
/** Lights out: is a spot inside the torch, the disc of floor round the middle of the gaze? */
export const inTorch = (head: Head, x: number, z: number) => { const spot = gazeSpot(head); return !!spot && Math.hypot(spot[0] - x, spot[1] - z) <= RULES.torch; };
/** The rim of the pool (`rim`: of the warning ring around it) on the floor, as a polygon, for maps and markers. Empty when the gaze misses the floor. */
export function gazeFootprint(head: Head, rim = false, gaze: Gaze = GAZE, points = 28): [number, number][] {
  const f = forward(head.q), spot = gazeSpot(head); if (!spot) return [];
  const far = Math.hypot(spot[0] - head.p[0], head.p[1], spot[1] - head.p[2]), angle = Math.min(rim ? gaze.near : gaze.watch, Math.atan((rim ? gaze.rim : gaze.pool) / far));
  const side = normalize(Math.abs(f[1]) > .999 ? [1, 0, 0] : [-f[2], 0, f[0]]), up: Vec3 = [side[1] * f[2] - side[2] * f[1], side[2] * f[0] - side[0] * f[2], side[0] * f[1] - side[1] * f[0]];
  return Array.from({ length: points }, (_, i) => {
    const turn = i / points * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), a = Math.cos(turn) * s, b = Math.sin(turn) * s;
    const d = [f[0] * c + side[0] * a + up[0] * b, f[1] * c + side[1] * a + up[1] * b, f[2] * c + side[2] * a + up[2] * b], t = d[1] < -1e-3 ? Math.min(far * 3, -head.p[1] / d[1]) : far * 3;
    return [head.p[0] + d[0] * t, head.p[2] + d[2] * t];
  });
}
/** Something the seeker can pinch: a prop, a mouse, a warm-up target (standing at height `y`), or a table to rattle (`r` is its half-width; default a prop's). */
export type Suspect = { id: number; x: number; z: number; tall: number; r?: number; y?: number };
/** Forgiving aim: the suspect closest to the ray's direction, within `aim` plus its own apparent size. */
export function aimAt(ray: { o: Vec3; d: Vec3 }, suspects: readonly Suspect[], aim = AIM, held: number | null = null): Suspect | null {
  let best: Suspect | null = null, least = Infinity;
  for (const suspect of suspects) {
    const v = sub([suspect.x, (suspect.y ?? 0) + suspect.tall / 2, suspect.z], ray.o), distance = Math.hypot(v[0], v[1], v[2]) || 1e-6;
    const angle = Math.acos(Math.max(-1, Math.min(1, (v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2]) / distance))), size = Math.atan((suspect.r ?? .045) / distance);
    // A table is a big target: it wins only when the ray is on it and no prop or mouse is nearer the ray.
    if (angle > (suspect.r ? size : aim + size)) continue;
    // A second mouse darting through the ring cannot steal a pinch. A deliberate slide still cancels it.
    if (suspect.id === held) return suspect;
    const gap = angle - (suspect.r ? 0 : size);
    if (gap < least) { best = suspect; least = gap; }
  }
  return best;
}
/** Head rotation that looks from one point at another. */
export function lookAt(from: Vec3, to: Vec3): Quat { const d = sub(to, from); return quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))); }

/** The same pose measured in a house `k` times the size: positions scale, directions do not. The glasses send their pose divided by the size they show the house at. */
export function scalePose(pose: XrPose, k: number): XrPose {
  const at = (p: Vec3): Vec3 => [p[0] * k, p[1] * k, p[2] * k], both = (hands?: { left?: Vec3; right?: Vec3 }) => ({ ...(hands?.left ? { left: at(hands.left) } : {}), ...(hands?.right ? { right: at(hands.right) } : {}) });
  return { ...pose, head: { p: at(pose.head.p), q: pose.head.q }, ray: { o: at(pose.ray.o), d: pose.ray.d }, ...(pose.hands ? { hands: both(pose.hands), palms: both(pose.palms) } : {}) };
}

/* Views. Positions travel as whole millimetres and angles as whole degrees, in flat arrays. */
export type Sub = 'wait' | 'hide' | 'hunt' | 'over';
/** Who is in the game. Sent once (the snapshot cache holds it): what changes is in `tally`. */
export type Cast = { id: string; name: string; color: string; bot: boolean };
export type Role = 'seek' | 'hide' | 'idle';
/** A cast member with this snapshot's numbers: the running score, this turn's points, the part they play this turn. */
export type Player = Cast & { score: number; turn: number; role: Role; caught: boolean; slot: number };
/**
 * Things that happen. `door`, `prank`, `home` and `yelp` are noises the house makes: `kind` is the doorway, the
 * gadget or the hole. `pop`: a warm-up target burst. `quake`: a Shake is coming. `gold`: a golden crumb appeared.
 * `fool`: a ghost's haunted prop was poked. `skip`: a hunt the giant never started was skipped.
 */
export type Fx = { n: number; at: number; t: 'spot' | 'catch' | 'miss' | 'rattle' | 'squeak' | 'door' | 'prank' | 'home' | 'hunt' | 'over' | 'pop' | 'quake' | 'yelp' | 'fool' | 'gold' | 'skip'; x: number; z: number; slot?: number; kind?: number; tier?: number };
/** The seeker's view: all the TV and the glasses are ever sent. */
export type View = {
  /** `cast` and `tune` change only when `rev` does. */
  rev: number; cast: Cast[]; tune: number[];
  /** `[score, this turn's points, role (0 idle, 1 hide, 2 seek) + 4 if caught, slot]` for each of the cast. */
  tally: number[];
  house: number; rule: number; turn: number; phase: XrTurnPhase; sub: Sub; wearer: string | null; headset: string;
  /** Which of the giant's hunts this is, of how many; `skip`: the glasses have been off a head for a minute before this hunt, so a phone may skip it. */
  nth: number; of: number; skip: boolean;
  /** The hunt and the hide in seconds; milliseconds left of each (the hunt's are frozen while paused). */
  seconds: number; hides: number; left: number; hide: number;
  /** The headset's packed pose in the house's frame, and how large the wearer shows the house (thousandths): the giant the phones draw is that much bigger than a person. */
  pose: number[] | null; scale: number;
  /** `[id, kind, x, z, turn, 0]` for each prop in sight, real and pretend alike. (The last number is a phone's alone: a ghost is moving this prop.) */
  props: number[];
  /** `[id, slot, x, z, heading, flags]` for each undisguised mouse in sight; every mouse once the turn is over. */
  mice: number[];
  /** `[x, z, golden]` for each crumb, and `[x, z, age in tenths of a second]` for each puff of dust in sight. */
  crumbs: number[]; dust: number[];
  /** The warm-up target on the dust sheet `[id, x, z]` (empty outside the hide) and how many have been popped; Shakes left; milliseconds until a Shake lands (0: none coming). */
  drill: number[]; popped: number; shakes: number; quake: number;
  fx: Fx[];
};
/** A phone's private view; nobody on a phone is ever the seeker. `props` is sent about once a second (they do not move): keep the last. */
export type Own = { role: Exclude<Role, 'seek'>; me: Me | null; mice: number[]; props?: number[]; crumbs: number[] };
/**
 * `carry`: 0 nothing, 1 a crumb, 2 the golden one. `done` has a bit for each gadget this mouse has set off; `dusty`: it is
 * running fast enough to leave a trail. A caught mouse is a ghost: `haunt` is the kind of the prop it could shake now (−1:
 * none in reach), `rest` the milliseconds until it may, and `ride` the milliseconds it still has hold of one.
 */
export type Me = { slot: number; kind: number; carry: 0 | 1 | 2; caught: boolean; exposed: number; watch: 0 | 1 | 2 | 3; heat: number; squeak: number; table: boolean; points: number; done: number; dusty: boolean; haunt: number; rest: number; ride: number; scouted: number; tried: boolean; quiet: number };
/** The two different pads visited in warm-up count separately from scored pranks. */
export const padCount = (mask: number) => mask === 0 ? 0 : (mask & (mask - 1)) === 0 ? 1 : 2;
export type PropView = { id: number; kind: number; x: number; z: number; turn: number; haunted: boolean };
export type MouseView = { id: number; slot: number; x: number; z: number; heading: number; exposed: boolean; carry: 0 | 1 | 2; caught: boolean; kind: number };
const mm = (n: number) => Math.round(n * 1000);
export const packProp = (p: PropView) => [p.id, p.kind, mm(p.x), mm(p.z), Math.round(p.turn / RAD), +p.haunted];
export const packMouse = (m: MouseView) => [m.id, m.slot, mm(m.x), mm(m.z), Math.round(m.heading / RAD), +m.exposed | m.carry << 1 | +m.caught << 3 | m.kind + 1 << 4];
const rows = <T>(flat: readonly number[], width: number, read: (row: readonly number[]) => T) => Array.from({ length: flat.length / width }, (_, i) => read(flat.slice(i * width, i * width + width)));
export const readProps = (flat: readonly number[]) => rows<PropView>(flat, 6, r => ({ id: r[0], kind: r[1], x: r[2] / 1000, z: r[3] / 1000, turn: r[4] * RAD, haunted: !!r[5] }));
export const readMice = (flat: readonly number[]) => rows<MouseView>(flat, 6, r => ({ id: r[0], slot: r[1], x: r[2] / 1000, z: r[3] / 1000, heading: r[4] * RAD, exposed: !!(r[5] & 1), carry: (r[5] >> 1 & 3) as 0 | 1 | 2, caught: !!(r[5] & 8), kind: (r[5] >> 4) - 1 }));
export const readCrumbs = (flat: readonly number[]) => rows(flat, 3, r => ({ x: r[0] / 1000, z: r[1] / 1000, gold: !!r[2] }));
export const readDust = (flat: readonly number[]) => rows(flat, 3, r => ({ x: r[0] / 1000, z: r[1] / 1000, age: r[2] / 10 }));
const ROLES: readonly Role[] = ['idle', 'hide', 'seek'];
export const packTally = (p: Pick<Player, 'score' | 'turn' | 'role' | 'caught' | 'slot'>) => [p.score, p.turn, ROLES.indexOf(p.role) | +p.caught << 2, p.slot];
/** The cast with this snapshot's numbers. */
export const players = (view: Pick<View, 'cast' | 'tally'>): Player[] => view.cast.map((person, i) => ({ ...person, score: view.tally[i * 4] ?? 0, turn: view.tally[i * 4 + 1] ?? 0, role: ROLES[(view.tally[i * 4 + 2] ?? 0) & 3] ?? 'idle', caught: !!((view.tally[i * 4 + 2] ?? 0) & 4), slot: view.tally[i * 4 + 3] ?? -1 }));
