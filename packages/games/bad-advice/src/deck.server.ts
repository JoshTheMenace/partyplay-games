import { COLORS, SYMBOLS, clueFits, fitting, type Clue, type ClueKind, type Option, type Rig } from './model';

export function shuffle<T>(list: readonly T[], random: () => number) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const pick = <T>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length)];

/** Choose targets independently of the visible row. Any piece can win, including a unique colour or badge. */
export function dealRig(kind: number, count: number, steps: number, random: () => number): Rig {
  const all = COLORS.flatMap((_, color) => SYMBOLS.map((__, symbol): Option => [color, symbol]));
  const options = shuffle(all, random).slice(0, count);
  return { kind, options, answer: shuffle(options.map((_, i) => i), random).slice(0, steps) };
}

/** A real clue must narrow the remaining choices without singling one out, even after a correct first deed. */
function allClues(rig: Rig, s: number) {
  const list: Clue[] = [], add = (k: ClueKind, v: number) => list.push({ k, v, s });
  for (const k of ['isColor', 'notColor', 'isSymbol', 'notSymbol', 'besideColor', 'besideSymbol'] as const)
    for (let i = 0; i < 3; i++) add(k, i);
  for (const k of ['side', 'ends', 'parity', 'repeat'] as const) { add(k, 0); add(k, 1); }
  for (let i = 0; i < rig.options.length; i++) {
    add('notSpot', i); add('near', i);
    // Two-slot tickets guarantee a solution even for exotic rows with no other useful predicates.
    for (let j = 0; j < i; j++) add('pair', 1 << i | 1 << j);
  }
  const done = rig.answer.slice(0, s);
  return list.filter(clue => {
    const remains = fitting([clue], rig.options, s).filter(i => !done.includes(i));
    return remains.length > 1 && remains.length < rig.options.length - done.length;
  });
}
export const trueClues = (rig: Rig, s: number) => allClues(rig, s).filter(c => clueFits(c, rig.options, rig.answer[s]));
export function dealClues(rig: Rig, helpers: number, random: () => number): Clue[][] {
  const hands: Clue[][] = Array.from({ length: helpers }, () => []);
  rig.answer.forEach((_, step) => {
    const pool = trueClues(rig, step);
    const pairs = pool.flatMap((a, i) => pool.slice(i + 1).filter(b => fitting([a, b], rig.options, step).length === 1).map(b => [a, b]));
    const descriptive = pairs.filter(pair => pair.every(c => c.k !== 'pair' && c.k !== 'notSpot'));
    const pair = pick(descriptive.length ? descriptive : pairs, random);
    const others = shuffle(pool.filter(c => !pair.includes(c)), random);
    shuffle(hands, random).forEach((hand, i) => hand.push(pair[i] ?? others.pop() ?? pick(pool, random)));
  });
  return hands;
}
/** A liar's script fits a decoy, never the current answer. As with a real clue it leaves room for doubt. */
export function lieAbout(rig: Rig, step: number, random: () => number) {
  const right = rig.answer[step], decoys = rig.options.map((_, i) => i).filter(i => !rig.answer.includes(i));
  const near = decoys.filter(i => rig.options[i][0] === rig.options[right][0] || rig.options[i][1] === rig.options[right][1]);
  const decoy = pick(near.length ? near : decoys, random);
  const claims = allClues(rig, step).filter(c => clueFits(c, rig.options, decoy) && !clueFits(c, rig.options, right));
  return { clue: pick(claims, random), decoy };
}
