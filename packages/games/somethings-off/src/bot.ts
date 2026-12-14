/**
 * Computer meddlers, so one person with the glasses (or a stand-in) has a whole game, and the picks the dark makes for
 * anyone who ran out of time. Server only.
 */
import { KINDS, PER_BAY, SLOTS, sameLook, whyNot, type Look } from './model';

/** When this bot chooses (milliseconds into the study), and when in the hunt it rattles (milliseconds in, soonest first). */
export type BotMind = { pickAt: number; rattles: number[]; bold: number };
export const newMind = (random: () => number, huntMs: number): BotMind => ({ pickAt: 2500 + random() * 11000, rattles: Array.from({ length: 1 + Math.floor(random() * 3) }, () => 3000 + random() * (huntMs - 9000)).sort((a, b) => a - b), bold: random() });
/** How often a bot reaches for each kind, in the order of `KINDS`: a little of everything, repaints a touch more. */
const TASTE = [2, 2, 2, 2, 2, 3, 2, 2, 2];
/** A legal change to a slot nobody has taken. */
export function choose(now: readonly Look[], taken: ReadonlySet<number>, random: () => number): { slot: number; change: number; other?: number } {
  const free = Array.from({ length: SLOTS }, (_, slot) => slot).filter(slot => !taken.has(slot)), pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)], total = TASTE.reduce((sum, weight) => sum + weight, 0);
  for (let tries = 0; tries < 60; tries++) {
    const slot = pick(free); let roll = random() * total, change = 0; while ((roll -= TASTE[change]) > 0) change++;
    if (whyNot(KINDS[change], now[slot])) continue;
    if (KINDS[change] !== 'swap') return { slot, change };
    const others = free.filter(other => other !== slot && !sameLook(now[other], now[slot])); if (others.length) return { slot, change, other: pick(others) };
  }
  return { slot: free[0], change: 0 };
}
/** Which innocent thing to rattle: more often than not one in the case the wearer is facing, where it will be noticed. */
export function bait(innocent: readonly number[], facing: number, random: () => number): number {
  const near = facing < 0 ? [] : innocent.filter(slot => Math.floor(slot / PER_BAY) === Math.floor(facing / PER_BAY) && slot !== facing), from = near.length && random() < .6 ? near : innocent;
  return from[Math.floor(random() * from.length)];
}
