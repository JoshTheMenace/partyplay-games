/** Wire and view types shared by the rules and the screens. No answers live here. */
import type { XrTurnPhase } from '../../../party-xr/src/turns';

/** Bright only: on additive see-through displays dark ink is invisible. These are the party-xr UI tones, in palette order. */
export const COLORS = ['#fff6e5', '#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff'] as const;
export const COLOR_TONES = ['cream', 'sun', 'coral', 'sky', 'lime', 'grape'] as const;
export const LEVELS = ['Easy', 'Medium', 'Tricky', 'Fiendish'] as const;
export const DRAWER_POINTS = [100, 150, 200, 250] as const;
export const GUESS_MAX = 32;
export const LAST_CALL_MS = 10000;

/** `words`: 'hard' offers medium, tricky and fiendish; 'easy' offers easy, medium and tricky. */
export type Settings = { seconds: 45 | 70 | 90; laps: 1 | 2; bots: 'auto' | 'off'; words: 'hard' | 'easy' };
/** The stroke being drawn: its turn, its number within the turn, colour, the index of the first point in `d`, a tail of packed points, and whether the pen is still down. */
export type Pen = { t: number; k: number; c: number; i: number; d: string; on: boolean };
/** Held input of the headset seat. Phones hold nothing. */
export type WireInput = { pose: number[]; tip: string; pen: Pen | null } | null;
export type Tool = 'undo' | 'clear' | 'done';
export type Action =
  /** The new wearer has the glasses on: show them the words. */
  | { kind: 'here'; turn: number }
  | { kind: 'pick'; turn: number; index: number }
  /** From the wearer's own phone when a pinch will not register: a surprise word, and the turn starts. */
  | { kind: 'go'; turn: number }
  /** From the wearer's own phone before their turn starts: pass the glasses on. */
  | { kind: 'skip'; turn: number }
  | { kind: 'guess'; turn: number; text: string }
  | { kind: 'tool'; turn: number; tool: Tool }
  | { kind: 'again'; turn: number };

export type Verdict = 'correct' | 'close' | 'wrong';
export type Seat = { id: string; name: string; color: string; bot: boolean };
/** One line of the public guess feed. Only a wrong guess carries its text. */
export type FeedItem = { n: number; by: string; kind: Verdict; text?: string };
export type PublicView = {
  /** Snapshot cache revision: bumps when `ink` or `roster` change. */
  rev: number;
  /** Closed strokes, each a colour digit followed by packed points. */
  ink: string[];
  /** The people who score, then the computer guessers. */
  roster: Seat[];
  headsetId: string;
  turn: number; index: number; turns: number;
  phase: XrTurnPhase; phaseAt: number;
  wearer: string | null;
  endsAt: number; remainingMs: number; turnMs: number;
  /** Letter blanks, for example `_ _ _   _ a _`. */
  mask: string;
  level: number | null;
  /** Present from the reveal on. */
  word?: string;
  got: string[];
  feed: FeedItem[];
  /** The turn's wrong guesses, for the reveal. */
  wrong?: string[];
  scores: number[];
  /** Points won this turn, aligned with `roster`. Present from the reveal on. */
  gains?: number[];
  away: string[];
  /** The headset's packed pose (party-xr), or null while it is silent. */
  pose: number[] | null;
  tip: string;
  pen: Omit<Pen, 'on'> | null;
  /** Share of the ink budget already used, 0–1. */
  used: number;
  lastCall: boolean;
};
export type HeadsetView = { seat: 'headset'; choices: { word: string; level: number }[] | null; word: string | null; closed: number };
export type PhoneView = { seat: 'phone'; mine: { text: string; kind: Verdict }[]; points: number | null };
export type PrivateView = HeadsetView | PhoneView;
