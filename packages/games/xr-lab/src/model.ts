import type { XrTurnPhase } from '../../../party-xr/src/index';
export type Settings = { seconds: number };
export type Balloon = { id: number; x: number; y: number; z: number; color: string };
export type Action = { kind: 'pop'; turn: number; id: number } | { kind: 'add'; turn: number } | { kind: 'start'; turn: number };
export type View = {
  headsetId: string; pose: number[] | null;
  turn: { id: number; phase: XrTurnPhase; wearer: string | null; remainingMs: number };
  balloons: Balloon[]; people: { id: string; name: string; color: string; pops: number }[];
};
/** Only the headset seat receives this. */
export type Secret = { word: string };
/** Stage units are metres; the stage is a table top about a metre across. */
export const STAGE = { radius: .45, balloon: .07, max: 9 };
export const COLORS = ['#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ffd24a'];
