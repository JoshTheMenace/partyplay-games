/**
 * Computer guessers, so one person with glasses and a TV can try the game. Server only. A bot's turn is planned up front
 * from the round's random stream: a few wrong guesses from the word's own category, perhaps a near miss, and then maybe
 * the right word, late. `at` counts milliseconds of drawing time, so a bot never guesses at an empty sky.
 */
import { judge, type Entry } from './match';
export type BotGuess = { at: number; text: string };

export function planBot(random: () => number, entry: Entry, words: readonly Entry[], known: ReadonlySet<string>): BotGuess[] {
  // A word out of the hat belongs to no pack: its wrong guesses come from anywhere.
  const decoys = words.filter(other => (entry.cat === 'hat' ? other.level === entry.level : other.cat === entry.cat) && other !== entry && judge(other.word, entry, known) === 'wrong');
  for (let i = decoys.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [decoys[i], decoys[j]] = [decoys[j], decoys[i]]; }
  const plan: BotGuess[] = [], wrong = 1 + Math.floor(random() * 3);
  let at = 4000 + random() * 7000;
  for (let i = 0; i < wrong && decoys.length; i++) { plan.push({ at, text: decoys.pop()!.word }); at += 5000 + random() * 7000; }
  const near = entry.near ?? [];
  if (near.length && random() < .35) { plan.push({ at, text: near[Math.floor(random() * near.length)] }); at += 4000 + random() * 5000; }
  // Some bots never get there; a harder word takes longer.
  if (random() < .55 + .3 * random()) plan.push({ at: Math.max(at, 14000 + entry.level * 6000 + random() * 20000), text: entry.word });
  return plan;
}
