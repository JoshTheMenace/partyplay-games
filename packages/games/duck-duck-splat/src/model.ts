/** Shared, pure: the arena, the ammunition table, the shape of a turn and the wire types. Server rules, every screen and the tests read this. */
import type { Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

export const KINDS = ['pie', 'tomato', 'pizza', 'baguette', 'balloon', 'can', 'cake'] as const;
export type Kind = typeof KINDS[number];
/**
 * `flight` seconds from hand to aim point, `gravity` m/s² (cartoon-light, so a lob stays under a ceiling; a pizza glides almost
 * flat, like a thrown disc, so that what has to be ducked comes in level). `rx` and `ry` are
 * half extents across and up: a pizza is wide and thin, a baguette tall and thin, the rest are balls. `move` is what the
 * wearer has to do about it, and what the phone tells its thrower.
 */
export const AMMO: Record<Kind, { label: string; move: string; flight: number; gravity: number; rx: number; ry: number; color: string }> = {
  pie: { label: 'Cream pie', move: 'They lean or duck', flight: 1.35, gravity: 3, rx: .14, ry: .14, color: '#fff6e5' },
  tomato: { label: 'Tomato', move: 'Fast: they must be quick', flight: .8, gravity: 2, rx: .08, ry: .08, color: '#ff5748' },
  pizza: { label: 'Spinning pizza', move: 'Too wide to lean round: they must duck', flight: 1.5, gravity: .6, rx: .4, ry: .04, color: '#ffd24a' },
  baguette: { label: 'Baguette', move: 'Too tall to duck: they must lean', flight: 1.5, gravity: 1.4, rx: .05, ry: .42, color: '#e0a35c' },
  balloon: { label: 'Water balloon', move: 'Bursts wide: they must swat it', flight: 1.9, gravity: 2.2, rx: .13, ry: .13, color: '#28c6e7' },
  can: { label: 'Cream cannon', move: '', flight: 2.4, gravity: .5, rx: .1, ry: .1, color: '#ffd24a' },
  cake: { label: 'The Big One', move: '', flight: 3.2, gravity: .7, rx: .5, ry: .5, color: '#ff8ac0' },
};
/** What a thrower is dealt. Warm-up is pies; the frenzy shuffles everything. */
export const TRAYS = { warm: ['pie', 'pie', 'pie'], frenzy: ['pie', 'tomato', 'pizza', 'pie', 'baguette', 'balloon', 'tomato', 'pizza', 'baguette', 'pie'] } as const satisfies Record<string, readonly Kind[]>;

export const ARENA = {
  /** The wearer's feet stay inside this circle around the spot. */
  ring: .6,
  /** Throwers stand this far from the spot, on an arc centred straight ahead (−Z), never wider than `arc` degrees in all. */
  radius: 3.4, arc: 84, step: 16,
  /** A throw leaves the hand this far in front of its thrower and this high. */
  handInset: .3, handHeight: 1.32,
  /** The aim window on the vertical plane through the spot that faces a thrower: sideways and height, metres. */
  aimU: .7, aimVMin: .8, aimVMax: 2.1,
  /** The head is a sphere this far behind the eyes. A hand is a sphere at the palm. */
  headRadius: .12, headBack: .07, handRadius: .1,
  /** Drawn contact minus this is a hit: the wearer's benefit of the doubt for clock error. */
  grace: .04,
  /** A miss closer than this is a close shave. */
  shave: .15,
  /** A flight whose centre is this far past the middle of the head is over: what has gone by the face cannot hit from behind. */
  past: .1,
  /** A balloon bursting this close to the head soaks it: a small lean is not enough. Swatted, it bursts on the hand. */
  splash: .45,
  /** A hand must move at least this fast to swat (m/s), and has cream on it for `swatRestMs` afterwards. A still hand is not a shield, and neither is a windmill. */
  swatSpeed: .7, swatRestMs: 450,
  /** The cream cannon is caught by a head this close to its centre, or a hand this close. */
  catchHead: .3, catchHand: .28,
  /** Where the house lobs the cream cannon from, and where the big cake starts. */
  house: [0, 2.55, -3.5] as Vec3, cakeFrom: [0, 1.75, -5.1] as Vec3,
  /** Flights at once, not counting the house's. */
  maxFlights: 5,
  /** Seconds a flight carries on past its aim point before it is scored a miss. */
  tail: .35,
  /** A standing eye height outside this range is taken as the nearest end (a child, a tall adult). */
  standMin: 1.15, standMax: 1.9,
} as const;
/** Cream on the visor. Positions are tangents of the view angle (0 is straight ahead; 1 is 45° off). */
export const VISOR = {
  /** Most blobs at once: the oldest goes first. */
  max: 6,
  /** A blob left alone drips away in this many seconds. */
  drip: 16,
  /** A hand wipes while it is this far in front of the eyes (metres) and moving at least `speed` m/s across the face. */
  near: .1, far: .5, speed: .25,
  /** Seconds of wiping that clear one blob, and how far beyond its edge a palm still wipes it (tangent units). */
  rub: .3, reach: .22,
} as const;
/** The cream cannon: a pinch sprays along the pointing ray; a thrower held in the cone this long is creamed. */
export const CANNON = { ms: 6500, cone: 11, soak: .3 } as const;
/** The big cake: taps for a full charge per thrower, tiers at full charge, a punch needs a hand moving this fast, both hands within `pair` ms. Punched, it is back over the counter in `backMs`. */
export const CAKE = { taps: 28, tiers: 4, flightMs: 3200, lingerMs: 2800, punchSpeed: .5, pairMs: 450, reach: .14, backMs: 650 } as const;
export const cakeRadius = (tiers: number) => .34 + .09 * tiers;
/** A throw leaves the hand this long after it is asked for: the wind-up the wearer reads. */
export const SWING_MS = 280;
/** A volley is called this long before everyone fires together. */
export const VOLLEY_MS = 3000;
/** A thrower who has been creamed wipes their own screen; nobody is locked out longer than this. */
export const CREAMED = { minMs: 500, maxMs: 9000, botMs: 2400 } as const;
export const POINTS = {
  hit: 2, soak: 1, volley: 1,
  /** The wearer: something swatted back at its thrower, a balloon popped clear, a thrower hosed with the cannon (once each per cannon). */
  back: 1, pop: 1, spray: 1,
  /** The big cake, plus one a tier: each thrower who helped charge it if it lands; the wearer if they punch it away. */
  cakeLand: 1, cakePunch: 3,
} as const;
/** The latency policy, in milliseconds. See DESIGN.md "Deciding a hit fairly". */
export const NET = { waitMs: 150, trustMs: 250, staleMs: 400, historyMs: 1000, stepMs: 8 } as const;

export type Settings = { length: 'full' | 'quick'; bots: 'auto' | 'none'; world: 'ar' | 'vr' };
export const DEFAULT_SETTINGS: Settings = { length: 'full', bots: 'auto', world: 'ar' };
/**
 * The shape of a turn, in milliseconds of play: pies only until `warm`, everything until `frenzy`, then the room charges
 * the big cake for `charge`. Volleys fire at `volleys`; the house lobs the cream cannon at `can`. The wearer starts the turn
 * with `clean` spotless points, and each splat taken costs one of them.
 */
export const PLAN: Record<Settings['length'], { warm: number; frenzy: number; charge: number; volleys: readonly number[]; can: number; reload: readonly [number, number]; clean: number }> = {
  full: { warm: 14000, frenzy: 50000, charge: 8000, volleys: [23000, 43000], can: 30000, reload: [2200, 1400], clean: 12 },
  quick: { warm: 6000, frenzy: 21000, charge: 5000, volleys: [18500], can: 7000, reload: [2000, 1300], clean: 6 },
};
export const turnMsOf = (length: Settings['length']) => PLAN[length].frenzy + PLAN[length].charge + CAKE.flightMs + CAKE.lingerMs;
/** With fewer throwers than this, computer throwers make up the number (setting `bots: 'auto'`). */
export const MIN_THROWERS = 3;
/** The room throws about as much however big it is: reloads stretch once there are more than three throwers. */
export const reloadScale = (throwers: number) => Math.max(1, throwers / MIN_THROWERS);
export type Stage = 'warm' | 'frenzy' | 'charge' | 'cake' | 'over';

/** Thrower headings in degrees for `count` throwers: 0 is straight ahead of the wearer, positive to the wearer's right. */
export function placeAngles(count: number): number[] {
  const step = count > 1 ? Math.min(ARENA.step, ARENA.arc / (count - 1)) : 0;
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * step);
}
export type Place = { /** Floor position. */ at: Vec3; /** The hand a flight leaves from. */ hand: Vec3; /** The thrower's right, a unit vector: `u` runs along it. */ right: Vec3; /** Degrees. */ angle: number };
export function place(angle: number): Place {
  const a = angle * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a), r = ARENA.radius, l = r - ARENA.handInset;
  return { at: [sin * r, 0, -cos * r], hand: [sin * l, ARENA.handHeight, -cos * l], right: [-cos, 0, -sin], angle };
}
/** The legal aim for a kind. A pizza is never so low that ducking under it is deep, and a baguette never so high or low that its end misses a standing head. */
export function clampAim(kind: Kind, u: number, v: number, stand = 1.6): [number, number] {
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
  const [lo, hi] = kind === 'pizza' ? [stand - .12, stand + .3] : kind === 'baguette' ? [stand - .3, stand + .1] : [ARENA.aimVMin, ARENA.aimVMax];
  return [clamp(u, -ARENA.aimU, ARENA.aimU), clamp(v, Math.max(ARENA.aimVMin, lo), Math.min(ARENA.aimVMax, hi))];
}
/** The point a thrower at `from` aims at. */
export const aimPoint = (from: Place, u: number, v: number): Vec3 => [from.right[0] * u, v, from.right[2] * u];
/** A world point as a thrower's `(u, v)`: where the wearer's head is on that phone's aim window. */
export const aimOf = (from: Place, point: Vec3): [number, number] => [from.right[0] * point[0] + from.right[2] * point[2], point[1]];

/** `by` values that are not a roster index. */
export const HOUSE = -1, WEARER = -2;
/** A flight is fully described by its launch: everything after is `flight.ts`. Times are server milliseconds. */
export type Shot = {
  id: number; kind: Kind;
  /** Roster index of the thrower, HOUSE, or WEARER for something swatted back. */
  by: number;
  t0: number; from: Vec3; to: Vec3;
  /** Milliseconds from `from` to `to`. */
  ms: number;
  /** Part of a volley. */
  v?: 1;
  /** Swatted back: the roster index it is flying at. */
  at?: number;
  /** The big cake's tiers. */
  tiers?: number;
};
export type Verdict =
  /** The wearer was hit, soaked by a balloon, or buried by the cake. */
  | 'hit' | 'soak' | 'land'
  /** The wearer got away with it. */
  | 'shave' | 'dodge' | 'wide'
  /** The wearer hit back: swatted it at its thrower, popped a balloon clear, punched the cake away, caught the cannon. */
  | 'back' | 'pop' | 'punch' | 'caught'
  /** Something swatted back reached its thrower. */
  | 'creamed'
  | 'lost' | 'void';
/** One decided flight. `at` is the instant it describes; `p` is where the flight was then, relative to the eyes, in the head's own axes (right, up, back). */
export type Result = { id: number; kind: Kind; by: number; verdict: Verdict; at: number; p: Vec3; /** Points to the thrower and to the wearer. */ thrower: number; wearer: number; v?: 1; /** Who a `creamed` verdict landed on. */ on?: number };
export type Person = { id: string; name: string; color: string; bot?: true };
export type Tally = { /** Splats taken. */ taken: number; /** Close shaves. */ shaves: number; /** Swatted back. */ backs: number; /** Throwers creamed, by a swat or the cannon. */ creamed: number; /** 1 punched, −1 buried, 0 not yet. */ cake: number };
/** The moment of the turn the TV replays. */
export type Replay = { at: number; id: number; verdict: Verdict; kind: Kind; by: number };
export type Base = {
  /** People first (phone seats, or the headset seat itself when it plays alone), then computer throwers. */
  roster: Person[];
  /** Roster indices in standing order for this turn, left to right as the wearer sees them. */
  throwers: number[];
  /** Roster index of who wears the glasses this turn, or −1 in the finale. */
  wearer: number;
  /** Wearing order as roster indices. */
  order: number[];
  length: Settings['length'];
  /** The glasses' own seat id, so that seat knows it is the device. */
  headset: string;
};
/** Per thrower, by roster index. */
export const TH = { readyAt: 0, kind: 1, next: 2, windAt: 3, u: 4, v: 5, fireAt: 6, creamedAt: 7, pumps: 8, n: 9 } as const;
export type View = {
  rev: number; base: Base;
  /** Game-owned turn id; every action carries it. */
  turn: number; phase: XrTurnPhase; phaseAt: number;
  /** Milliseconds of play left in this turn, and which part of it this is. */
  left: number; stage: Stage;
  /** The wearer's latest pose (party-xr packed form) and its server-clock stamp; null while the glasses are silent. */
  pose: number[] | null; poseAt: number;
  /** The wearer's standing eye height, measured as the turn starts. */
  stand: number;
  /**
   * Per roster index, see `TH`: server time the next throw is allowed, the loaded kind and the one after (indices into
   * KINDS), when the wind-up began (0: arm down), where it is aimed (mm), when the throw leaves the hand (0: not yet), when
   * they were creamed (0: clean), their taps on the cake and the count of their throws the server has seen.
   */
  th: number[][];
  shots: Shot[];
  /** The last few verdicts, oldest first. */
  results: Result[];
  /** Cream on the visor, six numbers a blob: id, x, y, rx, ry (thousandths of a tangent), what is left of it (0–100). */
  cream: number[];
  /** Every splat the wearer has taken this turn, four numbers each: KINDS index, where on the head it struck (right and up, hundredths of the head's radius, −100…100; 127 127 is the whole cake) and tenths of a second into the turn. */
  marks: number[];
  /** The wearer's spotless points left this turn. */
  clean: number;
  /** Server time everyone fires together, or 0. */
  volleyAt: number;
  /** The cream cannon: server time it runs out (0: nobody holds it) and the roster index being sprayed right now (−1: nobody). */
  cannon: [number, number];
  /** The big cake: charge 0–100, tiers, and the server time it launches (0: not this stage). */
  cake: [number, number, number];
  /** Per roster index: total score, and this turn's part of it. */
  scores: number[]; turnScores: number[];
  tally: Tally;
  /** Set from the recap on: the best moment of the turn. */
  replay: Replay | null;
  /** From this server time anyone may skip a named wearer who has not started; 0 when there is nobody to skip to. */
  skipAt: number;
};
export type HeadInput = { k: 'h'; /** The headset's estimate of the server clock when this pose was sampled. */ t: number; /** party-xr packed pose. */ p: number[] };
/**
 * A phone's whole state, held: counters instead of actions, because an evening is one platform round and a keen thrower would
 * run out of reliable actions. `n` counts throws and `f` is where throw `n` was aimed; `m` counts taps on the cake; `w` counts
 * wipes of a creamed screen; `a` is the aim while a finger is down.
 */
export type PhoneInput = { k: 'p'; n: number; f: [number, number]; m: number; w: number; a?: [number, number] };
export type Input = HeadInput | PhoneInput | { k: 'n' };
export type Action = { type: 'start' | 'again' | 'skip'; turn: number };
