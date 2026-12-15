/** Types and tuning shared by the server rules and the client. Nothing here is secret. */
import type { XrTurnPhase } from '../../../party-xr/src/index';
import type { House } from './house';
import type { Tuning } from './tuning';

export type Settings = {
  /** Seconds per turn. 60 is a quick taste; 150 is the party default. */
  seconds: 60 | 120 | 150 | 180;
  /** Jump scares and the flinch meter. Off gives a gentler game: no boo traps, no pouncing, a bug that only tangles laces. */
  scares: boolean;
  /** How the wearer moves: an instant blink (the comfortable default) or a short glide. */
  comfort: 'blink' | 'glide';
  /** The TV's cutaway shows where the gremlins and their traps are. `auto` hides them when the glasses are see-through, where the wearer can see the TV. */
  tvMap: 'auto' | 'on' | 'off';
  /** Computer gremlins join when fewer than two people are free to play them. */
  bots: 'auto' | 'off';
  /** Which house: `tour` is a different one every turn; a house's id is always that one. */
  house: string;
  /** How many turns the wearer plays in one game. Whoever joined as the glasses wears them for all of them. */
  turns: 1 | 2 | 3;
  /** The owner's numbers for real glasses (see `tuning.ts`). */
  tuning: Partial<Tuning>;
};
export const DEFAULT_SETTINGS: Settings = { seconds: 150, scares: true, comfort: 'blink', tvMap: 'auto', bots: 'auto', house: 'tour', turns: 2, tuning: {} };

/** Things a gremlin leaves on a hop spot. */
export type TrapKind = 'boo' | 'goo' | 'decoy';
/** What is inside a boo trap. Each hides as a different piece of furniture until it springs. */
export type BooKind = 'sheet' | 'crate' | 'spider';
/** Everything that can make the wearer jump: the three boo traps, a gremlin bursting out of its vent, a wind-up bug. */
export type ScareKind = BooKind | 'pounce' | 'bug';
export type PlayKind = TrapKind | 'lever' | 'dark' | 'bug' | 'pounce' | 'snatch' | 'rattle';
export const PLAYS: Record<PlayKind, { cost: number; name: string; hint: string }> = {
  boo: { cost: 2, name: 'Boo trap', hint: 'Hides in the furniture. Springs when they come close. Scores their flinch.' },
  goo: { cost: 3, name: 'Goo', hint: 'A sticky puddle. Short, slow hops for a while if they land in it.' },
  decoy: { cost: 3, name: 'Fake cog', hint: 'Looks like the real thing from across the room. Costs them time if they grab it.' },
  lever: { cost: 4, name: 'Lever', hint: 'Work the machine in this room. Scores the detour it forces.' },
  dark: { cost: 4, name: 'Lights out', hint: 'The whole house goes dark. Scares in the dark score half as much again.' },
  bug: { cost: 4, name: 'Clatterbug', hint: 'A wind-up bug you drive yourself. Catch them with it.' },
  pounce: { cost: 3, name: 'Pounce', hint: 'Burst out of your vent in their face. Only when they are right below you.' },
  snatch: { cost: 4, name: 'Snatch', hint: 'Pick a cog from their pocket. It only works if they do not look at you.' },
  rattle: { cost: 0, name: 'Rattle', hint: 'Shake your grille. They will look your way: good for a friend behind them.' },
};
export const TRAP_KINDS: readonly TrapKind[] = ['boo', 'goo', 'decoy'];
export const BOO_KINDS: readonly BooKind[] = ['crate', 'sheet', 'spider'];
export const SCARE_NAMES: Record<ScareKind, string> = { sheet: 'bedsheet ghost', crate: 'sock puppet', spider: 'rubber spider', pounce: 'pounce', bug: 'clatterbug' };
/** One thing the wearer takes into the house. Chosen in the glasses before the clock starts. */
export type Charm = 'galoshes' | 'wick' | 'glove';
export const CHARMS: Record<Charm, { name: string; hint: string }> = {
  galoshes: { name: 'Galoshes', hint: 'Goo and tied laces hold you half as long.' },
  wick: { name: 'Long wick', hint: 'Your lantern shows up fakes and traps from much further off.' },
  glove: { name: 'Quick glove', hint: 'The glove winds back twice as fast, and gremlins see stars for longer.' },
};
export const CHARM_KINDS = Object.keys(CHARMS) as Charm[];
/** At most this many gremlins are in the walls. A bigger room shares them: several phones to a gremlin, one holding the paw. */
export const MAX_GREMLINS = 8;
export const PACK_NAMES: readonly [string, string][] = [['Soot Sprites', '#56decd'], ['Rust Buckets', '#ffa260'], ['Dust Bunnies', '#ff90ba'], ['Draught Dodgers', '#97aeff'], ['Moth Balls', '#e2ef93'], ['Sock Thieves', '#b58aff'], ['Pipe Dreams', '#ff7a6a'], ['Cobweb Club', '#7ee08a']];

export const TUNING = {
  /** A full house of gremlins starts with less each, so the first ten seconds are not a pile-on: `startShare` between them, within these limits. */
  energyMax: 10, energyStart: 5, energyStartMin: 2, startShare: 16,
  /** Milliseconds per energy point for one gremlin; more gremlins each refill slower, so the room's total is the same from two gremlins to eight. */
  refillMs: 1500, refillMinMs: 3000, refillMaxMs: 12000,
  /** Once the wearer has every cog the house wakes up and gremlins refill this much faster. */
  awakeRefill: 1.6,
  /** A pack refills at `windBase` of a lone gremlin's rate with nobody winding and `windBase + windBoost` with everybody at it; a phone counts as winding for this long after a tap. */
  windBase: .75, windBoost: .5, windMs: 1600, signalMs: 8000, shortcut: .25,
  /** How long one member of a pack holds the paw: the turn shared out, within these limits. */
  pawMinMs: 12000, pawMaxMs: 20000,
  hopCooldownMs: 300, gooCooldownMs: 1100, gooMs: 7000, tiedMs: 3000,
  maxOwn: 3, maxDecoys: 2, darkMs: 8000, darkCooldownMs: 20000, leverCooldownMs: 7000, machineMs: 1500,
  /** Gremlins run through the ducts at this speed, metres a second. */
  scurry: 7, peekMs: 2600, rattleMs: 1500,
  bonkCooldownMs: 900, bonkReach: 11, dazeMs: 5000, safeMs: 3000, bonkEnergy: 2,
  bugMs: 13000, bugSpeed: 3.2, bugTurn: 2.6, bugCatch: .8, bugCooldownMs: 6000, pounceCooldownMs: 8000,
  /** A snatch takes this long, in plain sight; the wearer must look at the thief for `spotMs` of it to stop it. */
  snatchMs: 2200, spotMs: 250, snatchCooldownMs: 15000, maxSnatches: 2, snatchPoints: 16, spotPoints: 5,
  gooPoints: 4, decoyPoints: 6, decoyPenaltyMs: 8000, tanglePoints: 6, leverMaxPoints: 8, comboPoints: 3, comboMs: 4000, darkBonus: 1.5,
  /** The wearer scores for cogs and escapes, the gremlins for mischief: a clean escape is worth about two good turns as a gremlin. `escapeMsPerPoint` of time left is a point. */
  cogPoints: 8, escapeBase: 20, escapeMsPerPoint: 3000, bonkPoints: 3, defusePoints: 4,
  /** A sprung scare stays on stage this long; the Great Door takes this long to grind open. */
  scareShowMs: 3000, openMs: 2800,
  /** The wearer's first turn in the glasses is this much longer; once they have played one, the gremlins refill this much faster for them. */
  rookieMs: 30000, veteranRefill: 1.25,
  /** The lesson starts the turn by itself this long after its last step; any phone may skip a turn once the glasses have been off a head for `idleMs`. */
  lessonGoMs: 12000, idleMs: 75000,
} as const;

export type Trap = { id: number; kind: TrapKind; node: number; by: string; boo?: BooKind };
export type Gremlin = {
  /** A person's id, a computer's, or `pack-n` when several phones share it. */
  id: string; name: string; color: string; bot: boolean;
  /** How many phones share it, and who holds the paw until when (its own id when it is one phone or a computer). */
  size: number; paw: string; nextPaw?: string; pawUntil: number;
  /** Tenths of an energy point. */
  energy: number;
  /** Mischief this turn and over the evening. */
  points: number; total: number;
  /** The vent it is at or running to, the one it left, and when it left and arrives. */
  vent: number; from: number; leftAt: number; arriveAt: number;
  /** Seeing stars after a bonk; then safe from another for a moment so it can run. */
  dazedUntil: number; safeUntil: number;
  /** Hanging out of its vent after doing something: easy to spot. Rattling its grille until `rattleUntil`. */
  peekUntil: number; rattleUntil: number; rattleReadyAt: number;
  /** How many of its other members are winding the spring, 0 to 1. */
  wind: number;
  /** A pack's suggested vent and how many scouts back it. Never a player's individual ballot. */
  signal?: { vent: number; votes: number };
};
export type Bug = { id: number; by: string; x: number; y: number; z: number; yaw: number; until: number; /** When the wearer flipped it on its back, or 0. */ flippedAt: number };
export type GameEvent = {
  id: number; at: number;
  kind: 'placed' | 'sprung' | 'flinch' | 'goo' | 'decoy' | 'lever' | 'dark' | 'bugout' | 'caught' | 'bonk' | 'cog' | 'awake' | 'locked' | 'open' | 'escape' | 'timeup' | 'combo' | 'rattle' | 'reach' | 'snatched' | 'spotted' | 'lesson' | 'boo';
  /** The gremlin behind it (for a bonk: the gremlin on the receiving end). */
  by?: string; with?: string;
  play?: PlayKind; scare?: ScareKind; machine?: number;
  /** What a bonk landed on. */
  hit?: 'gremlin' | 'boo' | 'decoy' | 'bug' | 'cog' | 'nothing';
  /** Where it happened, for the sound's direction. */
  node?: number;
  /** Points awarded, a flinch score, or seconds, depending on the kind. */
  points?: number; score?: number;
};
/** One row for each player. `wore` marks the wearer: their fastest escape, and their escapes, cogs and points over every turn. */
export type Standing = { id: string; name: string; color: string; escapeMs: number | null; escapes: number; cogs: number; mischief: number; total: number; wore: boolean; rank: number };
/** What a row says under the name: the wearer's escapes and cogs, a gremlin's mischief. */
export const rowNote = (row: Standing) => row.wore ? `${row.escapes} ${row.escapes === 1 ? 'escape' : 'escapes'} · ${row.cogs} ${row.cogs === 1 ? 'cog' : 'cogs'}` : `Gremlin · ${row.mischief} mischief`;
export function finaleTitle(view: View) {
  const [first, second] = view.standings;
  if (!view.people.length) return first.escapeMs !== null ? 'You got out!' : 'The house wins';
  if (!first.total) return 'No points scored';
  return second?.rank === 1 ? `Tied at ${first.total} points` : `${first.name} wins!`;
}
/** A line of the evening's honours: who, for what. */
export type Award = { title: string; name: string; color: string; detail: string };
/** The wearer's lesson: one thing to do at a time. 0 blink to a wisp, 1 bonk the gremlin, 2 pop the fake cog, 3 pick a charm. */
export type Lesson = { step: 0 | 1 | 2 | 3; vent: number; node: number; trap: number; doneAt: number };
/** Calibrating the flinch meter on the person wearing the glasses now. */
export type Calibration = { step: 'look' | 'wait' | 'boo' | 'done'; n: number; until: number; result: { look: number; jumps: number[] } | null };
export type View = {
  /** Counts changes to the fields the snapshot cache holds back: `people`, `standings`, `awards`, `tuning`. */
  rev: number;
  headsetId: string; pose: number[] | null;
  turn: { id: number; phase: XrTurnPhase; phaseAt: number; autoStartAt: number | null; wearer: string | null; wearerName: string; remainingMs: number; totalMs: number; index: number; count: number; house: number; gentle: boolean; /** Their first turn in the glasses: a longer clock and slower gremlins. */ rookie: boolean; charm: Charm | null };
  /** Everybody on a phone, and the gremlin each of them plays this turn. The wearer is not one of them. */
  people: { id: string; name: string; color: string; pack: number }[];
  gremlins: Gremlin[];
  /** The machines' positions, when each last moved (0 = not this turn) and where it came from, for the animation. */
  machines: number[]; moved: number[]; movedFrom: number[];
  /** Hop spots that still hold a cog. */
  cogs: number[];
  wearer: { node: number; from: number; hopAt: number; hopReadyAt: number; cogs: number; score: number; gooUntil: number; tiedUntil: number; bonkReadyAt: number };
  traps: Trap[]; bugs: Bug[];
  darkUntil: number; darkReadyAt: number;
  /** The wearer has every cog: the house is awake. `openAt` is when the Great Door began to open (0 = shut). */
  awake: boolean; openAt: number;
  /** A scare that has sprung and is still on stage. */
  sprung: { id: number; kind: ScareKind; node: number; vent: number; at: number; by: string } | null;
  /** A paw reaching for the wearer's pocket: `seen` is how long the wearer has looked at it. */
  grab: { id: number; by: string; vent: number; at: number; until: number; seen: number } | null;
  /** The latest measured flinch, for the TV's moment: the score and how the head moved, eight samples a second from just before the scare. */
  flinch: { id: number; by: string; score: number; points: number; scare: ScareKind; at: number; trace: number[] } | null;
  /** The wearer's latest bonk, for the glove's flight. */
  bonk: { id: number; at: number; hit: NonNullable<GameEvent['hit']>; x: number; y: number; z: number } | null;
  lesson: Lesson | null; cal: Calibration | null;
  events: GameEvent[];
  /** The finished turn, during its recap. */
  recap: { escaped: boolean; ms: number; cogs: number; score: number; best: { by: string; score: number; scare: ScareKind } | null; top: { name: string; color: string; points: number } | null } | null;
  /** Everyone's evening so far; the finale reads it. */
  standings: Standing[]; awards: Award[];
  /** The TV must not show what the wearer must not know: they can see it through their glasses. */
  hush: boolean;
  settings: Pick<Settings, 'scares' | 'comfort'>; tuning: Tuning;
};
export type Action =
  | { k: 'hop'; turn: number; node: number }
  | { k: 'bonk'; turn: number; hit: 'gremlin'; id: string } | { k: 'bonk'; turn: number; hit: 'trap' | 'bug'; id: number } | { k: 'bonk'; turn: number; hit: 'nothing' }
  | { k: 'go'; turn: number; vent: number }
  | { k: 'signal'; turn: number; vent: number }
  | { k: 'play'; turn: number; kind: TrapKind; node: number } | { k: 'play'; turn: number; kind: 'lever' | 'dark' | 'bug' | 'pounce' | 'snatch' | 'rattle' }
  | { k: 'wind'; turn: number }
  | { k: 'start'; turn: number; charm?: Charm } | /** A phone skips a turn the wearer has not started. */ { k: 'pass'; turn: number } | { k: 'again'; turn: number }
  | { k: 'gentle'; turn: number; on: boolean } | { k: 'skip'; turn: number }
  | { k: 'tune'; values: Partial<Tuning> } | { k: 'calibrate'; turn: number; on: boolean };
/** Held input: the headset's packed pose, or a phone steering its bug (−1…1 each way). */
export type Held = number[] | { sx: number; sy: number } | null;

/** Another turn is still to come: the same player wears the glasses for it. */
export const moreTurns = ({ turn }: View) => turn.index + 1 < turn.count;
export const nextLine = (view: View) => moreTurns(view) ? `${view.turn.wearerName} goes again: turn ${view.turn.index + 2} of ${view.turn.count}.` : 'Final scores next.';
export const startHint = (turn: View['turn'], now: number) => turn.autoStartAt === null ? 'Take your time' : `Starts in ${Math.max(1, Math.ceil((turn.autoStartAt - now) / 1000))}s`;
export const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
/** A gremlin is at its vent (not in the ducts) at `nowMs`. */
export const atVent = (gremlin: Pick<Gremlin, 'arriveAt'>, nowMs: number) => nowMs >= gremlin.arriveAt;
/** A ring is a location, even before a trap is picked. A decoy also needs a spot without a real cog. */
export const openSpot = (house: House, view: View, vent: number, node: number, kind: TrapKind | null) =>
  house.nodes[node]?.room === house.vents[vent].room && node !== view.wearer.node && node !== house.exit &&
  !view.traps.some(trap => trap.node === node) && !(kind === 'decoy' && view.cogs.includes(node));
