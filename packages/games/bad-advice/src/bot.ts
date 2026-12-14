/** Computer advisers and stand-ins for missing advisers. Talk in turns so a wearer can actually read them. */
import { lieAbout, trueClues } from './deck.server';
import { clueText, fitting, type Clue, type Rig } from './model';

export type Plan = { sayAt: number; text: string; nudgeAt: number; nudge: number };
export function planFor(rig: Rig, clues: readonly Clue[], liar: boolean, last: boolean, adviceMs: number, random: () => number, step = 0, order = 0): Plan {
  const scale = Math.min(1, adviceMs / 12000), sayAt = (350 + order * 1800) * scale, nudgeAt = sayAt + 1300 * scale;
  const any = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  if (liar && (last || random() > .32)) {
    const lie = lieAbout(rig, step, random);
    return { sayAt, text: clueText(lie.clue), nudgeAt, nudge: lie.decoy };
  }
  const clue = liar ? any(trueClues(rig, step)) : clues[step];
  const allowed = fitting([clue], rig.options, step).filter(i => !rig.answer.slice(0, step).includes(i));
  return { sayAt, text: clueText(clue), nudgeAt, nudge: random() < .72 ? any(allowed) : -1 };
}
