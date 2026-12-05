/**
 * Computer advisers, so one person with the glasses (or a stand-in) has a whole game. Voices cannot be faked, so they
 * "speak" in bubbles in the wearer's world: an honest one says its clue and sometimes points at a thing its clue allows
 * (which may be the wrong one: it only knows part of the truth); a liar says something confident and false and points at
 * its decoy, or now and then lies low and tells the truth to be trusted later. Server only.
 */
import { cluesText, fitting, lieAbout, trueClues, type Clue, type Rig } from './model';

/** When this adviser speaks and points (milliseconds into the advice), and what at. `nudge` -1: it keeps its hands to itself. */
export type Plan = { sayAt: number; text: string; nudgeAt: number; nudge: number };
export function planFor(rig: Rig, clues: readonly Clue[], liar: boolean, last: boolean, adviceMs: number, random: () => number): Plan {
  const sayAt = adviceMs * (.05 + random() * .2), nudgeAt = adviceMs * (.36 + random() * .26), any = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  if (!liar) { const allowed = fitting(clues, rig.options, 0); return { sayAt, text: cluesText(clues, true), nudgeAt, nudge: random() < .5 ? any(allowed) : -1 }; }
  // The last contraption is worth the most: a liar always strikes there. Earlier it sometimes tells the truth instead.
  if (!last && random() < .35) return { sayAt, text: cluesText(rig.answer.map((_, step) => any(trueClues(rig, step))), true), nudgeAt, nudge: -1 };
  // One lie is enough: about the first thing to do, so the deed goes wrong at once.
  const lie = lieAbout(rig, 0, random);
  return { sayAt, text: cluesText(rig.answer.map((_, step) => step ? any(trueClues(rig, step)) : lie.clue), true), nudgeAt, nudge: lie.decoy };
}
