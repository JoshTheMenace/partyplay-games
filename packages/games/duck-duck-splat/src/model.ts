/** Shared, pure: the arena, the ammunition table and the wire types. Server rules, phones, the scene and tests all read this. */
import type { Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

export const KINDS = ['pie', 'tomato', 'chicken', 'balloon', 'gold'] as const;
export type Kind = typeof KINDS[number];
/** `flight` seconds from booth to aim point, `gravity` m/s² (cartoon-light, so a lob stays under a ceiling), `radius` metres. */
export const AMMO: Record<Kind, { label: string; flight: number; gravity: number; radius: number; color: string }> = {
  pie: { label: 'Cream pie', flight: 1.5, gravity: 3, radius: .14, color: '#fff6e5' },
  tomato: { label: 'Tomato', flight: .9, gravity: 2, radius: .08, color: '#ff5748' },
  chicken: { label: 'Rubber chicken', flight: 1.9, gravity: 2, radius: .15, color: '#ffd24a' },
  balloon: { label: 'Water balloon', flight: 2, gravity: 1.8, radius: .12, color: '#28c6e7' },
  gold: { label: 'Golden doughnut', flight: 2.6, gravity: .5, radius: .16, color: '#ffd24a' },
};
/** What a thrower is dealt, shuffled per turn. */
export const TRAY: readonly Kind[] = ['pie', 'pie', 'tomato', 'pie', 'chicken', 'tomato', 'pie', 'balloon'];

export const ARENA = {
  /** The wearer's feet stay inside this circle around the spot. */
  ring: .6,
  /** Booths stand this far from the spot, on an arc centred straight ahead (−Z). */
  boothRadius: 3.4, boothArc: 84, boothStep: 16,
  /** A slingshot's pouch: this far in front of its booth and this high. */
  launchInset: .35, launchHeight: 1.25,
  /** The aim window on the vertical plane through the spot that faces a booth: sideways and height, metres. */
  aimU: .7, aimVMin: .8, aimVMax: 2.1,
  /** The head is a sphere this far behind the eyes. A hand is a sphere at the index fingertip. */
  headRadius: .12, headBack: .07, handRadius: .1,
  /** Drawn contact minus this is a hit: the wearer's benefit of the doubt for clock error. */
  grace: .04,
  /** A miss closer than hit radius + this is a close shave. */
  shave: .18,
  /** A balloon bursting this close splashes. */
  splash: .45,
  /** A hand must move at least this fast to swat (m/s). A still hand is not a shield. */
  swatSpeed: .7,
  /** The golden doughnut is caught by a head this close to its centre, or a hand this close. */
  catchHead: .3, catchHand: .26,
  /** Where the house throws the doughnut from. */
  house: [0, 2.46, -3.1] as Vec3,
  /** Flights at once, not counting the doughnut. */
  maxFlights: 5,
  /** Seconds a flight carries on past its aim point before it is scored a miss. */
  tail: .35,
} as const;
export const POINTS = { hit: 3, splash: 1, shave: 2, dodge: 1, swat: 3, gold: 5 } as const;
/** The latency policy, in milliseconds. See DESIGN.md "Deciding a hit fairly". */
export const NET = { waitMs: 150, trustMs: 250, staleMs: 400, historyMs: 1000, stepMs: 8 } as const;

export type Settings = { turnSeconds: 30 | 60 | 90; bots: 'auto' | 'none' };
export const DEFAULT_SETTINGS: Settings = { turnSeconds: 60, bots: 'auto' };
/** With fewer throwers than this, computer throwers make up the number (setting `bots: 'auto'`). */
export const MIN_THROWERS = 3;
export const reloadMs = (throwers: number) => Math.max(2000, Math.min(5000, throwers * 900));

/** Booth headings in degrees for `count` throwers: 0 is straight ahead of the wearer, positive to the wearer's right. */
export function boothAngles(count: number): number[] {
  const step = count > 1 ? Math.min(ARENA.boothStep, ARENA.boothArc / (count - 1)) : 0;
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * step);
}
export type Booth = { /** Floor position. */ at: Vec3; /** The pouch a flight leaves from. */ launch: Vec3; /** The thrower's right, a unit vector: `u` runs along it. */ right: Vec3 };
export function booth(angleDeg: number): Booth {
  const a = angleDeg * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a), r = ARENA.boothRadius, l = r - ARENA.launchInset;
  return { at: [sin * r, 0, -cos * r], launch: [sin * l, ARENA.launchHeight, -cos * l], right: [-cos, 0, -sin] };
}
export const clampAim = (u: number, v: number): [number, number] => [Math.max(-ARENA.aimU, Math.min(ARENA.aimU, u)), Math.max(ARENA.aimVMin, Math.min(ARENA.aimVMax, v))];
/** The point a thrower at `from` aims at. */
export const aimPoint = (from: Booth, u: number, v: number): Vec3 => [from.right[0] * u, v, from.right[2] * u];
/** A world point as a thrower's `(u, v)`: where the wearer's head is on that phone's aim window. */
export const aimOf = (from: Booth, point: Vec3): [number, number] => [from.right[0] * point[0] + from.right[2] * point[2], point[1]];

/** A flight is fully described by its launch: everything after is `flight.ts`. Times are server milliseconds. */
export type Shot = { id: number; kind: Kind; /** Roster index of the thrower, −1 for the house. */ by: number; t0: number; from: Vec3; to: Vec3; /** The chicken's weave. */ wobble: number };
export type Verdict = 'hit' | 'splash' | 'shave' | 'dodge' | 'swat' | 'gold' | 'wide' | 'lost' | 'void';
/** One decided flight. `at` is the instant it describes; `p` is where the flight was then, relative to the eyes, in the head's own axes (right, up, back). */
export type Result = { id: number; kind: Kind; by: number; verdict: Verdict; at: number; p: Vec3; /** Points to the thrower and to the wearer. */ thrower: number; wearer: number };
export type Person = { id: string; name: string; color: string; bot?: true };
export type Tally = { hits: number; splashes: number; shaves: number; dodges: number; swats: number; golds: number; taken: number };
export type Base = {
  /** People first (phone seats, or the headset seat itself when it plays alone), then computer throwers. */
  roster: Person[];
  /** Roster indices in booth order for this turn, left to right as the wearer sees them. */
  throwers: number[];
  /** Roster index of who wears the glasses this turn, or −1 in the finale. */
  wearer: number;
  /** Wearing order as roster indices. */
  order: number[];
  turnMs: number; reloadMs: number;
  /** The glasses' own seat id, so that seat knows it is the device. */
  headset: string;
};
export type View = {
  rev: number; base: Base;
  /** Game-owned turn id; every action carries it. */
  turn: number; phase: XrTurnPhase; phaseAt: number;
  /** Milliseconds of play left in this turn. */
  left: number;
  /** The wearer's latest pose (party-xr packed form) and its server-clock stamp; null while the glasses are silent. */
  pose: number[] | null; poseAt: number;
  /** Throwers pulling back now: roster index, u and v in millimetres, flattened. */
  pulls: number[];
  shots: Shot[];
  /** The last few verdicts, oldest first. */
  results: Result[];
  /** Per roster index: server time the next throw is allowed, the loaded kind and the one after (indices into KINDS). */
  hands: [number, number, number][];
  /** Per roster index: total score, and this turn's part of it. */
  scores: number[]; turnScores: number[];
  /** This turn's count of each verdict, for the recap. */
  tally: Tally;
  /** When the house will next throw a doughnut (server time), or 0. Phones show it; ambushing it is half the fun. */
  goldAt: number;
  /** From this server time anyone may skip a named wearer who has not started; 0 when there is nobody to skip to. */
  skipAt: number;
};
export type HeadInput = { k: 'h'; /** The headset's estimate of the server clock when this pose was sampled. */ t: number; /** party-xr packed pose. */ p: number[] };
export type PullInput = { k: 'p'; u: number; v: number };
export type Input = HeadInput | PullInput | { k: 'n' };
export type Action = { type: 'throw'; turn: number; u: number; v: number } | { type: 'start' | 'again' | 'skip'; turn: number };
