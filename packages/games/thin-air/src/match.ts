/**
 * Judging a typed guess. Generous with spelling, never by accepting a different real word, and the verdict carries no
 * information beyond correct / close / wrong. Pure; only the server calls it.
 */
import type { Verdict } from './types';
export type Entry = { word: string; level: 0 | 1 | 2 | 3; cat: string; alts?: readonly string[]; near?: readonly string[] };

const article = (token: string) => token === 'a' || token === 'an' || token === 'the';
const singular = (token: string) => token.length <= 3 ? token : token.endsWith('ies') ? token.slice(0, -3) + 'y' : /(?:s|x|z|ch|sh)es$/.test(token) ? token.slice(0, -2) : /[^s]s$/.test(token) ? token.slice(0, -1) : token;
/** Lower case, no accents, apostrophes or punctuation, no leading article, plurals folded. `key` keeps word breaks, `compact` drops them. */
export function fold(text: string) {
  const tokens = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  while (tokens.length > 1 && article(tokens[0])) tokens.shift();
  const folded = tokens.map(singular);
  return { tokens: folded, key: folded.join(' '), compact: folded.join('') };
}
/** Edit distance where swapping two neighbouring letters counts once. */
export function distance(a: string, b: string): number {
  let before: number[] = [], row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = row; row = next;
  }
  return row[b.length];
}
const squeeze = (text: string) => text.replace(/(.)\1+/g, '$1');
/** Every word, alternative and near word of a list plus `others`, folded: the words a typo must not be mistaken for. */
export const knownWords = (entries: readonly Entry[], others: readonly string[] = []) => new Set([...entries.flatMap(entry => [entry.word, ...(entry.alts ?? []), ...(entry.near ?? [])]), ...others].map(text => fold(text).compact));

/** Accept conversational guesses, but a whole card like “jet ski” outranks the shorter alias “jet” inside it. */
function inPhrase(guess: ReturnType<typeof fold>, answer: ReturnType<typeof fold>, known: ReadonlySet<string>) {
  const match = ` ${answer.key} `;
  if (!` ${guess.key} `.includes(match)) return false;
  const words = guess.tokens;
  for (let i = 0; i < words.length; i++) {
    if (article(words[i])) continue; // As in fold: “a corn” should not match “acorn”.
    for (let end = i + answer.tokens.length + 1; end <= words.length; end++) {
      const phrase = words.slice(i, end);
      if (known.has(phrase.join('')) && ` ${phrase.join(' ')} `.includes(match)) return false;
    }
  }
  return true;
}

export function judge(guess: string, entry: Entry, known: ReadonlySet<string>): Verdict {
  const g = fold(guess);
  if (!g.compact) return 'wrong';
  const answers = [entry.word, ...(entry.alts ?? [])].map(fold);
  const typo = !known.has(g.compact);
  if (answers.some(a => g.compact === a.compact || typo && inPhrase(g, a, known))) return 'correct';
  if (typo && answers.some(a => {
    if (a.compact.length >= 5 && squeeze(g.compact) === squeeze(a.compact)) return true;
    if (g.compact[0] !== a.compact[0] || a.compact.length < 7) return false;
    return distance(g.compact, a.compact) <= (a.compact.length >= 10 ? 2 : 1);
  })) return 'correct';
  if ((entry.near ?? []).some(near => fold(near).compact === g.compact)) return 'close';
  return answers.some(a => {
    if (typo && distance(g.compact, a.compact) <= (a.compact.length >= 5 ? 2 : 1) && (a.compact.length >= 5 || g.compact[0] === a.compact[0])) return true;
    if (a.tokens.length > 1 && g.tokens.some(token => token.length >= 3 && a.tokens.includes(token))) return true;
    return g.compact.length >= 4 && a.compact.includes(g.compact) || a.compact.length >= 4 && g.compact.includes(a.compact);
  }) ? 'close' : 'wrong';
}
