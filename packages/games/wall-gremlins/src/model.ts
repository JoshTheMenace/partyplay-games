/** Types and tuning shared by the server rules and the client. Nothing here is secret. */
import type { XrTurnPhase } from '../../../party-xr/src/index';
import type { MachineId, Machines } from './house';

export type Settings = {
  /** Seconds per turn. 60 is a quick taste; 150 is the party default. */
  seconds: 60 | 120 | 150 | 180;
  /** Jump scares and the flinch meter. Off gives a gentler game: no boo traps, no pouncing, a bug that only tangles laces. */
  scares: boolean;
  /** How the wearer moves: an instant blink (the comfortable default) or a short glide. */
  comfort: 'blink' | 'glide';
  /** Show the cutaway of the house on the TV. Turn it off for see-through glasses, where the wearer can see the TV. */
  tvMap: boolean;
  /** Computer gremlins join when fewer than two people are free to play them. */
  bots: 'auto' | 'off';
};
export const DEFAULT_SETTINGS: Settings = { seconds: 150, scares: true, comfort: 'blink', tvMap: true, bots: 'auto' };

/** Things a gremlin leaves on a hop spot. */
export type TrapKind = 'boo' | 'goo' | 'decoy';
/** What is inside a boo trap. Each hides as a different piece of furniture until it springs. */
export type BooKind = 'sheet' | 'crate' | 'spider';
/** Everything that can make the wearer jump: the three boo traps, a gremlin bursting out of its vent, a wind-up bug. */
export type ScareKind = BooKind | 'pounce' | 'bug';
export type PlayKind = TrapKind | 'lever' | 'dark' | 'bug' | 'pounce';
export const PLAYS: Record<PlayKind, { cost: number; name: string; hint: string }> = {
  boo: { cost: 3, name: 'Boo trap', hint: 'Hides in the furniture. Springs when they come close. Scores their flinch.' },
  goo: { cost: 2, name: 'Goo', hint: 'A sticky puddle. Short, slow hops for a while if they land in it.' },
  decoy: { cost: 3, name: 'Fake cog', hint: 'Looks like the real thing from across the room. Costs them time if they grab it.' },
  lever: { cost: 4, name: 'Lever', hint: 'Work the machine in this room. Scores the detour it forces.' },
  dark: { cost: 4, name: 'Lights out', hint: 'The whole house goes dark. Scares in the dark score half as much again.' },
  bug: { cost: 5, name: 'Clatterbug', hint: 'A wind-up bug you drive yourself. Catch them with it.' },
  pounce: { cost: 3, name: 'Pounce', hint: 'Burst out of your vent in their face. Only when they are right below you.' },
};
export const TRAP_KINDS: readonly TrapKind[] = ['boo', 'goo', 'decoy'];
export const BOO_KINDS: readonly BooKind[] = ['crate', 'sheet', 'spider'];
export const SCARE_NAMES: Record<ScareKind, string> = { sheet: 'bedsheet ghost', crate: 'sock puppet', spider: 'rubber spider', pounce: 'pounce', bug: 'clatterbug' };

export const TUNING = {
  energyMax: 10, energyStart: 5,
  /** Milliseconds per energy point for one gremlin; more gremlins each refill slower so the room's total stays playable. */
  refillMs: 1500, refillMinMs: 2000, refillMaxMs: 9000,
  /** Once the wearer has every cog the house wakes up and gremlins refill this much faster. */
  awakeRefill: 1.6,
  hopCooldownMs: 300, gooCooldownMs: 1100, gooMs: 7000, tiedMs: 3000, glideMs: 220,
  maxOwn: 3, maxDecoys: 2, darkMs: 8000, darkCooldownMs: 20000, leverCooldownMs: 7000, machineMs: 1500,
  /** Gremlins run through the ducts at this speed, metres a second. */
  scurry: 7, peekMs: 2600,
  bonkCooldownMs: 900, bonkReach: 11, dazeMs: 5000, safeMs: 3000, bonkEnergy: 2,
  bugMs: 13000, bugSpeed: 2.7, bugTurn: 2.6, bugCatch: .8, bugCooldownMs: 6000, pounceCooldownMs: 8000,
  gooPoints: 4, decoyPoints: 6, decoyPenaltyMs: 8000, tanglePoints: 4, leverMaxPoints: 8, comboPoints: 3, comboMs: 8000, darkBonus: 1.5,
  cogPoints: 10, escapeBase: 40, bonkPoints: 3, defusePoints: 4, cogs: 3,
  /** A sprung scare stays on stage this long; the Great Door takes this long to grind open. */
  scareShowMs: 3000, openMs: 2800,
} as const;

export type Trap = { id: number; kind: TrapKind; node: number; by: string; boo?: BooKind };
export type Gremlin = {
  id: string; name: string; color: string; bot: boolean;
  /** Tenths of an energy point. */
  energy: number;
  /** Mischief this turn and over the evening. */
  points: number; total: number;
  /** The vent it is at or running to, the one it left, and when it left and arrives. */
  vent: number; from: number; leftAt: number; arriveAt: number;
  /** Seeing stars after a bonk; then safe from another for a moment so it can run. */
  dazedUntil: number; safeUntil: number;
  /** Hanging out of its vent after doing something: easy to spot. */
  peekUntil: number;
};
export type Bug = { id: number; by: string; x: number; y: number; z: number; yaw: number; until: number; /** When the wearer flipped it on its back, or 0. */ flippedAt: number };
export type GameEvent = {
  id: number; at: number;
  kind: 'placed' | 'sprung' | 'flinch' | 'goo' | 'decoy' | 'lever' | 'dark' | 'bugout' | 'caught' | 'bonk' | 'cog' | 'awake' | 'locked' | 'open' | 'escape' | 'timeup' | 'combo';
  /** The gremlin behind it (for a bonk: the gremlin on the receiving end). */
  by?: string; with?: string;
  play?: PlayKind; scare?: ScareKind; machine?: MachineId;
  /** What a bonk landed on. */
  hit?: 'gremlin' | 'boo' | 'decoy' | 'bug' | 'cog' | 'nothing';
  /** Where it happened, for the sound's direction. */
  node?: number;
  /** Points awarded, a flinch score, or seconds, depending on the kind. */
  points?: number; score?: number;
};
export type Standing = { id: string; name: string; color: string; escapeMs: number | null; cogs: number; escapeScore: number; mischief: number; total: number };
export type View = {
  headsetId: string; pose: number[] | null;
  turn: { id: number; phase: XrTurnPhase; wearer: string | null; wearerName: string; remainingMs: number; totalMs: number; index: number; count: number };
  people: { id: string; name: string; color: string }[];
  gremlins: Gremlin[];
  machines: Machines;
  /** When each machine last moved (0 = not this turn), and where the shutter came from, for the animation. */
  moved: Record<MachineId, number>; drumFrom: number;
  /** Hop spots that still hold a cog. */
  cogs: number[];
  wearer: { node: number; from: number; hopAt: number; hopReadyAt: number; cogs: number; score: number; gooUntil: number; tiedUntil: number; bonkReadyAt: number };
  traps: Trap[]; bugs: Bug[];
  darkUntil: number; darkReadyAt: number;
  /** The wearer has every cog: the house is awake. `openAt` is when the Great Door began to open (0 = shut). */
  awake: boolean; openAt: number;
  /** A scare that has sprung and is still on stage. */
  sprung: { id: number; kind: ScareKind; node: number; vent: number; at: number; by: string } | null;
  /** The latest measured flinch, for the TV's moment. */
  flinch: { id: number; by: string; score: number; points: number; scare: ScareKind; at: number } | null;
  /** The wearer's latest bonk, for the glove's flight. */
  bonk: { id: number; at: number; hit: NonNullable<GameEvent['hit']>; x: number; y: number; z: number } | null;
  events: GameEvent[];
  /** The finished turn, during its recap. */
  recap: { wearerName: string; escaped: boolean; ms: number; cogs: number; score: number } | null;
  /** Everyone's evening so far; the finale reads it. */
  standings: Standing[];
  settings: Pick<Settings, 'scares' | 'comfort' | 'tvMap'>;
};
export type Action =
  | { k: 'hop'; turn: number; node: number }
  | { k: 'bonk'; turn: number; hit: 'gremlin'; id: string } | { k: 'bonk'; turn: number; hit: 'trap' | 'bug'; id: number } | { k: 'bonk'; turn: number; hit: 'nothing' }
  | { k: 'go'; turn: number; vent: number }
  | { k: 'play'; turn: number; kind: TrapKind; node: number } | { k: 'play'; turn: number; kind: 'lever' | 'dark' | 'bug' | 'pounce' }
  | { k: 'start'; turn: number } | { k: 'pass'; turn: number } | { k: 'again'; turn: number };
/** Held input: the headset's packed pose, or a phone steering its bug (−1…1 each way). */
export type Held = number[] | { sx: number; sy: number } | null;

export const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
/** A gremlin is at its vent (not in the ducts) at `nowMs`. */
export const atVent = (gremlin: Pick<Gremlin, 'arriveAt'>, nowMs: number) => nowMs >= gremlin.arriveAt;
