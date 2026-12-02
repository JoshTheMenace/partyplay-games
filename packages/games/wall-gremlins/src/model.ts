/** Types and tuning shared by the server rules and the client. Nothing here is secret. */
import type { XrTurnPhase } from '../../../party-xr/src/index';
import type { Maze } from './maze';

export type Settings = {
  /** Seconds per turn. 60 is a quick taste; 150 is the party default. */
  seconds: 60 | 120 | 150 | 180;
  /** Jump scares and the flinch meter. Off gives a gentler game with five traps. */
  scares: boolean;
  /** How the wearer moves: an instant blink (the comfortable default) or a short glide. */
  comfort: 'blink' | 'glide';
  /** Show the map on the TV. Turn it off for see-through glasses, where the wearer can see the TV. */
  tvMap: boolean;
  /** Computer gremlins join when fewer than two people are free to play them. */
  bots: 'auto' | 'off';
};
export const DEFAULT_SETTINGS: Settings = { seconds: 150, scares: true, comfort: 'blink', tvMap: true, bots: 'auto' };

export type TrapKind = 'wall' | 'slime' | 'scare' | 'decoy';
/** Things a gremlin can spend energy on. `twist` and `dark` act at once and leave nothing in a cell. */
export type PlayKind = TrapKind | 'twist' | 'dark';
export type ScareKind = 'jack' | 'chicken' | 'ghost';
export const PLAYS: Record<PlayKind, { cost: number; name: string; hint: string }> = {
  wall: { cost: 3, name: 'Fake wall', hint: 'Looks solid. Pops when they poke it. Scores while it fools them.' },
  slime: { cost: 2, name: 'Slime', hint: 'Slows their hops for a while when they step in it.' },
  scare: { cost: 3, name: 'Scare box', hint: 'Something springs out when they come close. Scores their flinch.' },
  decoy: { cost: 4, name: 'Decoy door', hint: 'A wrong exit with the wrong keyhole. Costs them time.' },
  twist: { cost: 5, name: 'Twist', hint: 'Turns a block of walls a quarter turn. Scores the detour.' },
  dark: { cost: 4, name: 'Lights out', hint: 'Darkness for a few seconds. Flinches in the dark score more.' },
};
export const PLAY_ORDER: readonly PlayKind[] = ['wall', 'slime', 'scare', 'decoy', 'twist', 'dark'];

/** World scale, metres. The maze's cell (0,0) has its corner at the world origin. */
export const CELL = 2, WALL_HEIGHT = 2.3, WALL_THICK = .18;
export const TUNING = {
  energyMax: 10, energyStart: 5,
  /** Milliseconds per energy point for one gremlin; more gremlins each refill slower so the room's total stays playable. */
  refillMs: 1500, refillMinMs: 2000, refillMaxMs: 9000,
  hopRange: 3, hopCooldownMs: 300, slimedRange: 1, slimedCooldownMs: 1100, slimeMs: 8000,
  /** A trap must land at least this many cells (king moves) from the wearer. */
  keepAway: 2, maxOwn: 3, darkMs: 8000, darkCooldownMs: 20000, twistCooldownMs: 6000, twistMs: 1200,
  wallMaxPoints: 12, slimePoints: 5, decoyPoints: 8, decoyPenaltyMs: 8000, darkFlinchBonus: 1.5, twistMaxPoints: 8,
  escapeBase: 60, keyPoints: 20, scareShowMs: 2800, symbols: 4,
} as const;

export type Trap = { id: number; kind: TrapKind; cx: number; cy: number; by: string; /** Decoy doors: the keyhole they show. */ symbol?: number; /** Scare boxes: what is inside. */ scare?: ScareKind };
export type GameEvent = {
  id: number; at: number;
  kind: 'placed' | 'pop' | 'slimed' | 'scare' | 'flinch' | 'decoy' | 'twist' | 'dark' | 'key' | 'locked' | 'escape' | 'timeup' | 'bonk';
  /** The gremlin behind it. */
  by?: string;
  play?: PlayKind; scare?: ScareKind; cx?: number; cy?: number;
  /** Points awarded, a flinch score, or seconds, depending on the kind. */
  points?: number; score?: number;
};
export type Gremlin = { id: string; name: string; color: string; bot: boolean; /** Tenths of an energy point. */ energy: number; /** Mischief this turn and over the evening. */ points: number; total: number };
export type Standing = { id: string; name: string; color: string; escapeMs: number | null; hasKey: boolean; escapeScore: number; mischief: number; total: number };
export type View = {
  headsetId: string; pose: number[] | null;
  turn: { id: number; phase: XrTurnPhase; wearer: string | null; wearerName: string; remainingMs: number; totalMs: number; index: number; count: number };
  people: { id: string; name: string; color: string }[];
  gremlins: Gremlin[];
  maze: Maze; rev: number; start: [number, number]; exit: [number, number]; key: [number, number] | null; symbol: number;
  wearer: { cx: number; cy: number; fromX: number; fromY: number; hopAt: number; hopReadyAt: number; hasKey: boolean; slimedUntil: number };
  traps: Trap[];
  twist: { bx: number; by: number; size: number; at: number } | null;
  darkUntil: number; darkReadyAt: number; twistReadyAt: number;
  /** A scare that has sprung and is still on stage. */
  sprung: { id: number; kind: ScareKind; cx: number; cy: number; at: number; by: string } | null;
  /** The latest measured flinch, for the TV's meter. */
  flinch: { id: number; by: string; score: number; points: number; scare: ScareKind; at: number } | null;
  events: GameEvent[];
  /** The finished turn, during its recap. */
  recap: { wearerName: string; escaped: boolean; ms: number; hasKey: boolean; score: number } | null;
  /** Everyone's evening so far; the finale reads it. */
  standings: Standing[];
  settings: Pick<Settings, 'scares' | 'comfort' | 'tvMap'>;
};
export type Action =
  | { k: 'hop' | 'poke'; turn: number; cx: number; cy: number }
  | { k: 'play'; turn: number; kind: PlayKind; cx: number; cy: number }
  | { k: 'start'; turn: number } | { k: 'pass'; turn: number } | { k: 'again'; turn: number };

/** World position of a cell's centre. */
export const cellCentre = (cx: number, cy: number): [number, number] => [(cx + .5) * CELL, (cy + .5) * CELL];
export const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
export const SCARE_NAMES: Record<ScareKind, string> = { jack: 'jack-in-the-box', chicken: 'rubber chicken', ghost: 'bedsheet ghost' };
