/**
 * Tiny Town Tantrum: constants, the town plan and the wire types shared by the rules and every screen. Pure.
 * Space is the stage's: metres, +Y up, the town's ground at y = 0 and its centre at the origin. The giant stands on the
 * +Z side, so −Z is the far edge of town. Everything a hand does is judged in this frame.
 */
import type { XrTurnPhase } from '../../../party-xr/src/turns';
import type { XrPose } from '../../../party-xr/src/pose';

export const TOWN = { cols: 5, rows: 3, block: .12, street: .07 } as const;
export const PITCH = TOWN.block + TOWN.street, HALF = TOWN.block / 2;
/** Footprint of the island: 1.02 m wide, 0.64 m deep. */
export const W = TOWN.cols * TOWN.block + (TOWN.cols + 1) * TOWN.street, D = TOWN.rows * TOWN.block + (TOWN.rows + 1) * TOWN.street;

export type LotKind = 'plaza' | 'shop' | 'cottage' | 'house' | 'tower' | 'park';
/** One block of the town. `turn` is quarter turns of its model; `tint` picks a wall colour. */
export type Lot = { c: number; r: number; x: number; z: number; kind: LotKind; turn: number; tint: number };
const PLAN: LotKind[][] = [
  ['shop', 'tower', 'house', 'tower', 'shop'],
  ['house', 'cottage', 'plaza', 'cottage', 'tower'],
  ['shop', 'cottage', 'house', 'cottage', 'shop'],
];
export const LOTS: Lot[] = PLAN.flatMap((row, r) => row.map((kind, c) => ({ c, r, kind, x: -W / 2 + TOWN.street + HALF + c * PITCH, z: -D / 2 + TOWN.street + HALF + r * PITCH, turn: (c * 3 + r * 5) % 4, tint: (c * 2 + r * 3) % 5 })));
/** Two blocks open as shortcuts in each district. The same addresses drive collisions, render and navigation. */
export const DISTRICTS = [
  { name: 'Spin City', rule: 'Orange strips give a free boost', pads: [6, 8], ink: '#ff9046', icon: 'Boost' },
  { name: 'Bubble Bay', rule: 'Mint pools give a free shield', pads: [1, 13], ink: '#57ebc4', icon: 'Shield' },
  { name: 'Moon Market', rule: 'Purple portals warp cargo to the plaza', pads: [3, 11], ink: '#cd9aff', icon: 'Warp' },
] as const;
export type District = 0 | 1 | 2;
export const PLANS = DISTRICTS.map(district => LOTS.map((lot, index): Lot => district.pads.some(i => i === index) ? { ...lot, kind: 'park' } : lot));
/** Lot indices of the four battery shops, and the plaza that holds the Tickle Ray. */
export const SHOPS = LOTS.flatMap((lot, index) => lot.kind === 'shop' ? [index] : []), PLAZA = LOTS.findIndex(lot => lot.kind === 'plaza');
/** Roof height of each kind, for drawing and for what hides a street from the giant. */
export const HEIGHT: Record<LotKind, number> = { plaza: 0, park: .03, cottage: .06, house: .085, shop: .075, tower: .135 };
/** Parks and the plaza have nothing to flatten. */
export const flattens = (kind: LotKind) => kind !== 'plaza' && kind !== 'park';

export const CAR = {
  radius: .016, speed: .15, boost: .3, boostMs: 650, boostEveryMs: 3500, accel: 9,
  /** A battery on the roof is heavy: this much of top speed while carrying one. */
  loaded: .8,
  /** Out of action: squashed flat, sitting dazed after a landing, floating back on a parachute. */
  flatMs: 2800, dizzyMs: 1100, hopMs: 380, chuteMs: 2300,
  shieldMs: 1450, shieldEveryMs: 8200, padEveryMs: 3600,
} as const;
export const RAY = { x: LOTS[PLAZA].x, z: LOTS[PLAZA].z, radius: .026, reach: .072, zaps: 3, tickleMs: 2600, stingMs: 1500, keepOut: .06 } as const;
export const SHOP = { reach: .034, restockMs: 6000, flatMs: 12000, pumpReach: .05 } as const;
export const BUILDING = { flatMs: 9000 } as const;
export const STAR_MS = 10500, CHAIN = 3, CHAIN_MS = 4800, MEGA = 1.65, PAT_POINTS = 8, PINCH_DELAY = 460, PINCH_RESET = 1150;
/** What a hand must do, and how big it is. Forgiving on purpose: none of this has met a real hand yet. */
export const HAND = {
  /** A slam: an open hand coming down this fast, or any hand at `hardSpeed`, that ends low or crosses `floor`. */
  slamSpeed: .55, hardSpeed: 1, floor: .05, reach: .16, rearm: .06,
  /** A swat: moving sideways this fast below `swatHeight`. */
  swatSpeed: .6, swatHard: 1.1, swatHeight: .085,
  /** Reach of a slam (squash, then a harmless bounce), a swat and a pinch around the palm or fingertip. */
  squash: .07, bump: .12, lot: .035, swat: .065, grab: .075, grabHeight: .14,
  holdMs: 3500, wriggleMs: 500, lostMs: 700,
  /** Samples further apart than this, or a jump faster than `glitch`, are a tracking gap and judge nothing. */
  gapMs: 300, glitch: 9,
} as const;
/** Leaning in: a head within `reach` of the spot it looks at stares, and vehicles within `radius` of that spot lose their nerve. */
export const STARE = { reach: .6, radius: .075, slow: .6 } as const;
export const GRAVITY = 2.6;

/** Glasses left off this long before a turn starts let a phone skip that turn. */
export const SKIP_MS = 60000;
/** `turns` is how many turns the giant plays: whoever joined as the glasses wears them for all of them. */
export type Settings = { seconds: 45 | 60 | 90 | 120; turns: 1 | 3 | 6; district: 'mix' | District; bots: 'auto' | 'off'; extraCharge: boolean };
/** Held input. The glasses send a stamped pose; a phone sends where it wants to drive, in town axes, and a press counter. */
export type Held = { k: 'h'; t: number; p: number[] } | { k: 'd'; x: number; z: number; b: number; route?: boolean } | null;
export type Action = { kind: 'start' | 'skip' | 'again' | 'shield'; turn: number };

export type Seat = { id: string; name: string; color: string; bot: boolean };
/** What a vehicle is doing. */
export const DRIVE = 0, FLAT = 1, FLY = 2, HELD = 3, DIZZY = 4, CHUTE = 5;
/** Millimetres, degrees, state, flags (1 cargo, 2 boost, 4 repair, 8 stared at, 16 shield, 32 star, 64 recovery) and tenths of a second. */
export type CarWire = [x: number, z: number, y: number, heading: number, state: number, flags: number, boostWait: number, shieldWait: number];
export const PROTECTED = 16 | 64;
export type EventKind = 'slam' | 'swat' | 'squash' | 'bump' | 'grab' | 'toss' | 'free' | 'pickup' | 'deliver' | 'zap' | 'flat' | 'pop' | 'sting' | 'over' | 'land' | 'back' | 'block' | 'star' | 'mega' | 'boost' | 'shield' | 'warp' | 'double' | 'warning';
/** Something that just happened, for sound and effects. `a` is a vehicle or lot index, or which hand (0 left, 1 right). */
export type Happening = { n: number; t: number; k: EventKind; x: number; z: number; a?: number; by?: string };
export type View = {
  /** Snapshot cache revision: bumps when `roster` or `drivers` change. */
  rev: number;
  /** The giant (the glasses seat), the people on phones, then the computer drivers. */
  roster: Seat[];
  /** Who drives each vehicle, in the order of `cars`: everyone in `roster` but the giant. */
  drivers: string[];
  headsetId: string;
  turn: number; index: number; turns: number; phase: XrTurnPhase; phaseAt: number; wearer: string | null;
  remainingMs: number; turnMs: number;
  district: District;
  /** Star shop index, the giant's chain meter and the marked spot of a pending remote pat in millimetres. */
  star: number; chain: number; mark: [number, number, number] | null; pinchWait: number;
  /** The headset's packed pose (party-xr) in the stage frame, or null while it is silent. */
  pose: number[] | null;
  /** Tickled hands do nothing: bit 1 left, bit 2 right. */
  limp: number;
  cars: CarWire[];
  /** Per lot: 0 standing, otherwise milliseconds until it pops back up. */
  flat: number[];
  /** Per shop: a battery is on the counter. */
  stock: number[];
  /** Deliveries toward the next zap, how many a zap takes, and zaps so far. */
  charge: number; need: number; zaps: number;
  events: Happening[];
  /** Where the giant is looking on the ground, in millimetres, and whether they have leaned in close enough to stare (1). */
  gaze: [number, number, number] | null;
  scores: number[];
  /** Points won this turn, aligned with `roster`, and who won it. Present from the recap on. */
  gains?: number[]; won?: 'town' | 'giant';
  /** A few numbers for the recap card. */
  tally: { squashed: number; swatted: number; tossed: number; flattened: number; delivered: number; blocked: number; stars: number };
  away: string[];
};

/** Street crossings: `i` counts the six streets that run away from the giant, `j` the four that run across. */
export const node = (i: number, j: number): [number, number] => [-W / 2 + TOWN.street / 2 + i * PITCH, -D / 2 + TOWN.street / 2 + j * PITCH];
export const nearestNode = (x: number, z: number): [number, number] => [Math.max(0, Math.min(TOWN.cols, Math.round((x + W / 2 - TOWN.street / 2) / PITCH))), Math.max(0, Math.min(TOWN.rows, Math.round((z + D / 2 - TOWN.street / 2) / PITCH)))];
/** Where vehicles start a turn, spread around the town. */
export const SPAWNS: [number, number][] = [[2, 3], [3, 0], [0, 1], [5, 2], [3, 3], [2, 0], [5, 1], [0, 2], [1, 3], [4, 0], [4, 3], [1, 0]];
for (let i = 0; i <= TOWN.cols; i++) for (let j = 0; j <= TOWN.rows; j++) if (!SPAWNS.some(([x, z]) => x === i && z === j)) SPAWNS.push([i, j]);
for (const i of [.5, 4.5, 1.5, 3.5]) SPAWNS.push([i, 0], [5 - i, 3]);
/** Distance from a point to a lot's square (0 inside). */
export function lotDistance(lot: Lot, x: number, z: number) { return Math.hypot(Math.max(0, Math.abs(x - lot.x) - HALF), Math.max(0, Math.abs(z - lot.z) - HALF)); }
/** Keep a vehicle on the streets: out of every block except the plaza, off the ray, inside the kerb. */
export function keepOnStreet(x: number, z: number, district: District = 0): [number, number] {
  const radius = CAR.radius;
  for (const lot of PLANS[district]) {
    if (lot.kind === 'plaza' || lot.kind === 'park') continue;
    const dx = x - lot.x, dz = z - lot.z, px = HALF + radius - Math.abs(dx), pz = HALF + radius - Math.abs(dz);
    if (px <= 0 || pz <= 0) continue;
    // Inside the grown square: leave by the nearer side. (Corners are squared off; at this size nobody can tell.)
    if (px < pz) x = lot.x + Math.sign(dx || 1) * (HALF + radius); else z = lot.z + Math.sign(dz || 1) * (HALF + radius);
  }
  const rx = x - RAY.x, rz = z - RAY.z, gap = Math.hypot(rx, rz), keep = RAY.radius + radius;
  if (gap < keep) { x = RAY.x + (gap > 1e-6 ? rx / gap : 1) * keep; z = RAY.z + (gap > 1e-6 ? rz / gap : 0) * keep; }
  return [Math.max(-W / 2 + radius, Math.min(W / 2 - radius, x)), Math.max(-D / 2 + radius, Math.min(D / 2 - radius, z))];
}
/** How many deliveries one zap takes: more drivers, more batteries. */
export function zapNeed(cars: number, seconds = 60, extraCharge = false) {
  const need = Math.max(2, Math.round((cars * (1.55 + .45 * Math.min(1, cars / 16)) + .5) * seconds / 60));
  return extraCharge ? need + Math.ceil(need / 5) : need;
}
export const shopDelay = (cars: number) => SHOP.restockMs * Math.min(1, 4 / cars);
/** The actual objective, even if a building stands between it and the car. */
export function destination(view: View, x: number, z: number, loaded: boolean) {
  if (loaded) return RAY;
  const stock = SHOPS.filter((lot, shop) => view.stock[shop] && !view.flat[lot]);
  const distance = (i: number) => Math.hypot(LOTS[i].x - x, LOTS[i].z - z);
  return LOTS[(stock.length ? stock : SHOPS).reduce((a, b) => distance(a) <= distance(b) ? a : b)];
}
/** Both arrows guide a loaded car to a crossing beside the plaza when its side streets are blocked. */
export function waypoint(view: View, x: number, z: number, loaded: boolean) {
  const corner = PITCH / 2;
  return loaded && view.district !== 0 && Math.max(Math.abs(x), Math.abs(z)) > corner + CAR.radius
    ? { x: x < 0 ? -corner : corner, z: z < 0 ? -corner : corner }
    : destination(view, x, z, loaded);
}
/** A physical hand has no delayed mark. Warn when an active palm closes in overhead. */
export function threatened(view: View, car: CarWire, palms?: XrPose['palms']) {
  if (car[4] !== DRIVE || car[5] & PROTECTED) return false;
  const radius = HAND.bump * (view.chain >= CHAIN ? MEGA : 1);
  if (view.mark && Math.hypot(car[0] - view.mark[0], car[1] - view.mark[1]) < radius * 1000) return true;
  return !!palms && [palms.left, palms.right].some((hand, i) => hand && !(view.limp & (1 << i)) && hand[1] < .32
    && Math.hypot(hand[0] - car[0] / 1000, hand[2] - car[1] / 1000) < radius);
}
/** A quick pinch can reach the server after release, with a new count but no active hand. */
export const patHand = ({ selectHand, hands }: XrPose) => selectHand ?? (hands?.left && !hands.right ? 'left' : 'right');

/** The same ray intersection for the wearer's cursor and the server. Keep the outer streets easy to target. */
export function aimSpot({ o, d }: XrPose['ray']) {
  if (d[1] >= -.05 || o[1] < 0) return null;
  const x = o[0] - d[0] * o[1] / d[1], z = o[2] - d[2] * o[1] / d[1];
  if (Math.abs(x) > W / 2 + .07 || Math.abs(z) > D / 2 + .07) return null;
  return { x: Math.max(-W / 2, Math.min(W / 2, x)), z: Math.max(-D / 2, Math.min(D / 2, z)) };
}
/** Between turns: the same giant goes again, or the game is over. */
export const nextLine = (view: View) => view.index + 1 < view.turns ? `Turn ${view.index + 2} of ${view.turns} coming up` : 'Final scores coming up';
export const clockText = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
