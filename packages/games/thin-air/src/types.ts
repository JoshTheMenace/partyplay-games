/** Wire and view types shared by the rules and the screens. No answers live here. */
import { MAX_ROOM_PLAYERS } from '../../../party-contract/src/index';
import type { XrTurnPhase } from '../../../party-xr/src/turns';
import type { Tuning } from './tuning';

/** Bright only: on additive see-through displays dark ink is invisible. These are the party-xr UI tones, in palette order. */
export const COLORS = ['#fff6e5', '#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff'] as const;
export const COLOR_TONES = ['cream', 'sun', 'coral', 'sky', 'lime', 'grape'] as const;
export const LEVELS = ['Easy', 'Medium', 'Tricky', 'Fiendish'] as const;
/**
 * The artist scores the room's average guess, times this. A harder card is solved by fewer people, later, so it pays more
 * for each; the steps are set so that (in tools/balance.ts) a fiendish card is worth a little more to draw than a medium one.
 */
export const LEVEL_FACTOR = [.7, 1, 1.5, 2.4] as const;
export const GUESS_MAX = 32;
export const LAST_CALL_MS = 10000;
/** Words the room writes for each other: length, how many one person may have waiting, and the size of the hat. */
const WORDS_PER_PHONE = 3;
export const HAT = { min: 2, max: 28, mine: WORDS_PER_PHONE, size: (MAX_ROOM_PLAYERS - 1) * WORDS_PER_PHONE } as const;
/** After this long without the turn starting, anyone may pass the glasses on. */
export const NUDGE_MS = 40000;
/** Points for the wrong guess the room liked best. */
export const LAUGH_POINTS = 150;
/** A right guess: `base` plus up to `speed` for the time left, plus `first` for getting there before anyone else. */
export const SCORE = { base: 100, speed: 400, first: 100 } as const;
/** Shares of the turn after which the room is given the word's pack, then letters, then more letters. */
export const HINT_AT = [.3, .5, .75] as const;
/** Strokes live this long under the vanishing-ink twist. */
export const FADE_MS = 7000;

/** Themed word packs. The words themselves are server only (`content.ts`). */
export const PACKS = [
  ['mix', 'Everything'], ['animals', 'Creature feature'], ['food', 'Kitchen chaos'], ['home', 'Around the house'], ['nature', 'Great outdoors'],
  ['travel', 'Getting there'], ['play', 'Fun and games'], ['wearing', 'Dressing up'], ['places', 'Out and about'], ['pretend', 'Make-believe'],
  ['signs', 'Body and mind'], ['sayings', 'Figures of speech'], ['actions', 'Doing words'], ['work', 'Nine to five'], ['party', 'Party night'],
  ['science', 'Mad science'], ['sport', 'Good sports'], ['spooky', 'Things that go bump'], ['winter', 'Deep midwinter'], ['grownups', 'Adulting'], ['stories', 'Once upon a time'],
  ['depths', 'Into the deep'], ['orbit', 'Outer space'],
] as const;
export type PackId = typeof PACKS[number][0];
export const packName = (id: string) => id === 'hat' ? 'From the room' : PACKS.find(pack => pack[0] === id)?.[1] ?? 'Everything';

/** House twists: one turn played by a different rule. `blind` is kept by the glasses (they hide the ink); the rest by the rules. */
export const TWISTS = {
  oneline: ['One line', 'Only one line at a time: a new line wipes the last.'],
  fade: ['Vanishing ink', 'Every line fades seven seconds after it is drawn.'],
  blind: ['Invisible ink', 'The artist cannot see their own drawing. Everyone else can.'],
  rush: ['Rush job', 'Half the time on the clock.'],
} as const;
export type TwistId = keyof typeof TWISTS;
/** The artist's points are multiplied by this on a twist turn: the room finds it harder through no fault of theirs. */
export const TWIST_FACTOR = 1.5;

export type Settings = {
  seconds: 45 | 70 | 90;
  /** quick: six drawings. standard: everyone draws once, twelve at most. long: everyone twice, twenty-four at most. */
  length: 'quick' | 'standard' | 'long';
  /** 'hard' offers medium, tricky and fiendish; 'easy' offers easy, medium and tricky. */
  words: 'hard' | 'easy';
  pack: PackId;
  /** Phones may write words for each other to draw. */
  hat: boolean;
  teams: boolean;
  twists: 'off' | 'some' | 'all';
  /** First-time wearers get a short lesson by doing before their cards. */
  tutorial: boolean;
  bots: 'auto' | 'off';
};
export const DEFAULT_SETTINGS: Settings = { seconds: 70, length: 'standard', words: 'hard', pack: 'mix', hat: true, teams: false, twists: 'some', tutorial: true, bots: 'auto' };
/** Drawings in one evening for a room of `people` phones (a solo room counts as one). */
export const turnCount = (length: Settings['length'], people: number) => { const n = Math.max(1, people); return length === 'quick' ? Math.max(3, Math.min(6, n)) : length === 'standard' ? Math.max(4, Math.min(12, n)) : Math.max(8, Math.min(24, n * 2)); };
export const TEAMS = [['Coral', '#ff5748'], ['Sky', '#28c6e7']] as const;
/** The stroke being drawn: its turn, its number within the turn, colour, the index of the first point in `d`, a tail of packed points, and whether the pen is still down. */
export type Pen = { t: number; k: number; c: number; i: number; d: string; on: boolean };
/** Held input of the headset seat. Phones hold nothing. */
export type WireInput = { pose: number[]; tip: string; pen: Pen | null } | null;
export type Tool = 'undo' | 'clear' | 'done';
export type Action =
  /** The new wearer has the glasses on: unlock their turn. */
  | { kind: 'here'; turn: number }
  /** The wearer has finished (or skipped) the lesson: show them the words. */
  | { kind: 'taught'; turn: number }
  /** The wearer has got this many steps of the lesson right (1–3): the TV ticks them off for the room. */
  | { kind: 'step'; turn: number; step: number }
  | { kind: 'pick'; turn: number; index: number }
  /** From the wearer's own phone when a pinch will not register: a surprise word, and the turn starts. */
  | { kind: 'go'; turn: number }
  /** Pass the glasses on: the wearer's own phone at any time before the turn starts, anyone once the room has waited long enough. */
  | { kind: 'skip'; turn: number }
  | { kind: 'guess'; turn: number; text: string }
  | { kind: 'tool'; turn: number; tool: Tool }
  /** During the reveal: this wrong guess (its feed number) made me laugh. */
  | { kind: 'laugh'; turn: number; n: number }
  | { kind: 'again'; turn: number }
  /** A word for somebody else to draw, and taking one of your own back out. Not tied to a turn. */
  | { kind: 'hat'; text: string }
  | { kind: 'unhat'; text: string }
  /** "I would rather just guess": leave me out of the wearing order. */
  | { kind: 'sit'; on: boolean }
  /** Change how the glasses feel (pen smoothing, card distance…): from the glasses themselves or from any phone. */
  | { kind: 'tune'; values: Partial<Tuning> };

export type Verdict = 'correct' | 'close' | 'wrong';
export type Seat = { id: string; name: string; color: string; bot: boolean; team?: 0 | 1 };
/** One line of the public guess feed. `by` is an index into `roster`. Only a wrong guess carries its text; a rude one is bleeped. */
export type FeedItem = { n: number; by: number; kind: Verdict; text?: string };
/** A wrong guess on show at the reveal, with the laughs it has so far. */
export type WrongGuess = { n: number; by: number; text: string; laughs: number };
/** One drawing kept for the end-of-evening gallery. `by` and `author` are roster indexes. */
export type GalleryItem = { word: string; by: number; got: number; of: number; ink: string[]; twist?: TwistId; author?: number; best?: string };
export type Award = { title: string; to: number; note: string };
export type PublicView = {
  /** Snapshot cache revision: bumps when `ink`, `roster`, `gallery` or `tuning` change. */
  rev: number;
  /** Closed strokes, each a colour digit followed by packed points. */
  ink: string[];
  /** The people who score, then the computer guessers. */
  roster: Seat[];
  /** The evening's best drawings, from the finale on; empty before. */
  gallery: GalleryItem[];
  /** The glasses' feel settings as the room last set them; the glasses apply and keep them. Empty until someone has. */
  tuning: Partial<Tuning>;
  headsetId: string;
  turn: number; index: number; turns: number;
  phase: XrTurnPhase; phaseAt: number;
  wearer: string | null;
  /** Roster index of whoever wears the glasses after this turn, when somebody does. */
  next?: number;
  endsAt: number; remainingMs: number; turnMs: number;
  /** One character per letter of the word: `_` for a hidden letter, a space between words. For example `___ a_r _a__oo_`. */
  mask: string;
  level: number | null;
  /** The word's pack, once it is given away as a hint (or from the start when the room chose one pack). */
  pack?: string;
  twist?: TwistId;
  /** Present from the reveal on. */
  word?: string;
  /** Roster index of whoever wrote the word, when it came out of the hat. From the reveal on. */
  author?: number;
  /** Roster indexes of everyone who has it, in the order they got it. */
  got: number[];
  /** How many seats are guessing this turn (everyone but the artist, the word's author and phones that have gone). */
  of: number;
  feed: FeedItem[];
  /** The turn's wrong guesses, for the reveal and the laugh vote. */
  wrong?: WrongGuess[];
  scores: number[];
  /** Points won this turn, aligned with `roster`. Present from the reveal on. */
  gains?: number[];
  /** Roster indexes of people whose phones are gone. */
  away: number[];
  /** Team totals, when the room plays in teams. */
  teams?: [number, number];
  /** The headset's packed pose (party-xr), or null while it is silent. */
  pose: number[] | null;
  tip: string;
  pen: Omit<Pen, 'on'> | null;
  /** Share of the ink budget already used, 0–1. */
  used: number;
  /** Nobody in the rotation can take the glasses for a rematch yet. */
  needsArtist?: true;
  lastCall: boolean;
  /** Words waiting in the hat. Absent when the room has switched the hat off. */
  hat?: number;
  /** The room has waited long enough: anyone may pass the glasses on. */
  nudge: boolean;
  /** The wearer is in their first-time lesson. */
  lesson: boolean;
  /** Steps of that lesson done so far, 0–3. */
  step?: number;
  /** Last turn's crowd favourite: the wrong guess the room laughed at most. */
  fave?: { by: number; text: string };
  awards?: Award[];
};
export type Choice = { word: string; level: number; pack: string };
export type HeadsetView = {
  seat: 'headset';
  /** The glasses may still be on the last wearer's head: nothing is shown until the new wearer says so. */
  locked: boolean;
  /** This wearer has not had the lesson yet. */
  fresh: boolean;
  choices: Choice[] | null; word: string | null; closed: number;
};
export type PhoneView = {
  seat: 'phone';
  mine: { text: string; kind: Verdict }[];
  points: number | null;
  /** This phone's own words still in the hat. */
  hat: string[];
  /** The word being drawn is one this phone wrote: it sits this guess out and scores with the artist. */
  authored: string | null;
  /** The wrong guess this phone laughed at this turn. */
  voted: number | null;
  sit: boolean;
};
export type PrivateView = HeadsetView | PhoneView;
