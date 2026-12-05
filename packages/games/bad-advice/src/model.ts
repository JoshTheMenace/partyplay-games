/**
 * Bad Advice: everything both sides share, pure. The contraptions and what stands on them, the clues, where things are
 * in the workshop, how a pinch becomes a deed, and the views. No three.js, no DOM, no server state.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

/** The four contraptions. Each is a row of things on the bench; one is right. */
export const KINDS = ['levers', 'ropes', 'bottles', 'plants'] as const;
export type Kind = typeof KINDS[number];
export const KIND: Record<Kind, { name: string; task: string; thing: string; did: string; flop: string }> = {
  levers: { name: 'The Lever Bank', task: 'Pull the right lever', thing: 'lever', did: 'pulled', flop: 'Custard cannon!' },
  ropes: { name: 'The Rope Rack', task: 'Cut the right rope', thing: 'rope', did: 'cut', flop: 'Trapdoor!' },
  bottles: { name: 'The Potion Bar', task: 'Pour the right bottle', thing: 'bottle', did: 'poured', flop: 'Kaboom!' },
  plants: { name: 'The Snapper Patch', task: 'Feed the right plant', thing: 'plant', did: 'fed', flop: 'It is very offended!' },
};
/** Every thing has a paint and a badge. Neither alone names it: that is what makes a clue partial. */
export const COLORS = ['red', 'yellow', 'blue'] as const, PAINT = ['#ff5748', '#ffd24a', '#3f8cff'] as const;
export const SYMBOLS = ['star', 'moon', 'bolt'] as const;
export type Option = [color: number, symbol: number];
export const optionName = (option: Option) => `${COLORS[option[0]]} ${SYMBOLS[option[1]]}`;
export const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th'] as const;
/** How many things each contraption of a turn has, and how many of them must be done in order: they get harder. */
const SHAPES: readonly (readonly [count: number, steps: number])[] = [[3, 1], [4, 1], [5, 2], [6, 2]];
export const roundShapes = (rounds: number) => rounds === 2 ? [SHAPES[1], SHAPES[2]] : SHAPES.slice(0, rounds);

export type Rig = { kind: number; options: Option[]; answer: number[] };
/**
 * A contraption with `count` different things, `steps` of them right (in order). Every right thing shares its paint with
 * another thing and its badge with a third, so "it's blue" and "it's a star" each leave a doubt and together leave none.
 */
export function dealRig(kind: number, count: number, steps: number, random: () => number): Rig {
  const all: Option[] = COLORS.flatMap((_, color) => SYMBOLS.map((__, symbol): Option => [color, symbol]));
  for (;;) {
    const deck = [...all]; for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const options = deck.slice(0, count), shared = (i: number, part: 0 | 1) => options.some((other, j) => j !== i && other[part] === options[i][part]);
    const good = options.map((_, i) => i).filter(i => shared(i, 0) && shared(i, 1));
    if (good.length < steps) continue;
    for (let i = good.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [good[i], good[j]] = [good[j], good[i]]; }
    return { kind, options, answer: good.slice(0, steps) };
  }
}

/** One true or false thing to say about a step's right thing. `s` is the step it is about. */
export type ClueKind = 'isColor' | 'isSymbol' | 'notColor' | 'notSymbol' | 'side' | 'ends' | 'notSpot';
export type Clue = { s: number; k: ClueKind; v: number };
export function clueFits(clue: Clue, options: readonly Option[], i: number): boolean {
  const [color, symbol] = options[i], middle = (options.length - 1) / 2;
  switch (clue.k) {
    case 'isColor': return color === clue.v;
    case 'isSymbol': return symbol === clue.v;
    case 'notColor': return color !== clue.v;
    case 'notSymbol': return symbol !== clue.v;
    case 'side': return clue.v ? i > middle : i < middle;
    case 'ends': return (i === 0 || i === options.length - 1) === !!clue.v;
    case 'notSpot': return i !== clue.v;
  }
}
/** A clue as a phone shows it, or `loud` as a computer adviser shouts it. */
export function clueText(clue: Clue, loud = false): string {
  const color = COLORS[clue.v], symbol = SYMBOLS[clue.v];
  switch (clue.k) {
    case 'isColor': return loud ? `It’s ${color.toUpperCase()}!` : `It’s ${color}.`;
    case 'isSymbol': return loud ? `It’s a ${symbol.toUpperCase()}!` : `It’s a ${symbol}.`;
    case 'notColor': return loud ? `NOT ${color}!` : `It’s not ${color}.`;
    case 'notSymbol': return loud ? `NOT a ${symbol}!` : `It’s not a ${symbol}.`;
    case 'side': return loud ? `${clue.v ? 'RIGHT' : 'LEFT'} of the middle!` : `It’s ${clue.v ? 'right' : 'left'} of the middle.`;
    case 'ends': return loud ? clue.v ? 'At one END!' : 'NOT at an end!' : clue.v ? 'It’s at one of the ends.' : 'It’s not at either end.';
    case 'notSpot': return loud ? `NOT the ${ORDINAL[clue.v]} from the left!` : `It’s not the ${ORDINAL[clue.v]} from the left.`;
  }
}
/** What an adviser says in one breath: a clue a step, "First… Then…" when there are two. */
export const cluesText = (clues: readonly Clue[], loud = false) => clues.length < 2 ? clues.map(clue => clueText(clue, loud)).join('') : clues.map((clue, step) => `${step ? 'Then' : 'First'}: ${clueText(clue, loud)}`).join(' ');
/** The things a set of clues about one step still allows. */
export const fitting = (clues: readonly Clue[], options: readonly Option[], step: number) => options.map((_, i) => i).filter(i => clues.every(clue => clue.s !== step || clueFits(clue, options, i)));
/** Every clue shape about one step, true or not, that says something: it fits some things and not others. */
function allClues(options: readonly Option[], step: number): Clue[] {
  const list: Clue[] = [];
  for (const k of ['isColor', 'notColor'] as const) for (let v = 0; v < COLORS.length; v++) list.push({ s: step, k, v });
  for (const k of ['isSymbol', 'notSymbol'] as const) for (let v = 0; v < SYMBOLS.length; v++) list.push({ s: step, k, v });
  for (const k of ['side', 'ends'] as const) for (const v of [0, 1]) list.push({ s: step, k, v });
  for (let v = 0; v < options.length; v++) list.push({ s: step, k: 'notSpot', v });
  return list.filter(clue => { const fits = fitting([clue], options, step).length; return fits > 0 && fits < options.length; });
}
/** The honest clues about a step: true, and never the whole answer. */
export const trueClues = (rig: Rig, step: number) => allClues(rig.options, step).filter(clue => clueFits(clue, rig.options, rig.answer[step]) && fitting([clue], rig.options, step).length > 1);
const pick = <T,>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length)];
/**
 * A clue a step for each of `helpers` honest advisers. Two of them hold a pair that settles the step between them (no
 * single clue does); the rest get other true clues. With every helper believed, the wearer can always work it out.
 */
export function dealClues(rig: Rig, helpers: number, random: () => number): Clue[][] {
  const hands: Clue[][] = Array.from({ length: helpers }, () => []);
  rig.answer.forEach((_, step) => {
    const pool = trueClues(rig, step), strong = pool.filter(clue => clue.k !== 'notSpot');
    const pairs = strong.flatMap((a, i) => strong.slice(i + 1).filter(b => fitting([a, b], rig.options, step).length === 1).map(b => [a, b]));
    const pair = pick(pairs, random), order = hands.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const spare = pool.filter(clue => !pair.includes(clue));
    order.forEach((helper, turn) => { hands[helper].push(turn < 2 ? pair[turn] : spare.length ? spare.splice(Math.floor(random() * spare.length), 1)[0] : pick(pool, random)); });
  });
  return hands;
}
/**
 * What a computer liar says about a step: a confident clue that is false of the right thing and true of a wrong one (the
 * decoy it then points at). The decoy shares a paint or a badge with the right thing where it can, so the lie sits beside
 * an honest clue instead of against all of them.
 */
export function lieAbout(rig: Rig, step: number, random: () => number): { clue: Clue; decoy: number } {
  const right = rig.answer[step], others = rig.options.map((_, i) => i).filter(i => !rig.answer.includes(i)), near = others.filter(i => rig.options[i][0] === rig.options[right][0] || rig.options[i][1] === rig.options[right][1]);
  const decoy = pick(near.length ? near : others, random), bold = allClues(rig.options, step).filter(clue => (clue.k === 'isColor' || clue.k === 'isSymbol' || clue.k === 'side' || clue.k === 'ends') && clueFits(clue, rig.options, decoy) && !clueFits(clue, rig.options, right));
  return { clue: pick(bold, random), decoy };
}

/**
 * The workshop, in metres, +Y up, the wearer standing at the origin looking down -Z. The bench is an arc in front of them;
 * things stand on it `radius` away, so every one is a point-and-pinch (or a short reach) from the same spot.
 */
export const BENCH = { radius: 1.05, top: .92, eye: 1.6, inner: .8, outer: 1.32 } as const;
/** Radians between neighbours, by how many things there are. */
const SPREAD = [0, 0, .5, .46, .4, .34, .29];
/** A thing's bearing: positive is to the wearer's left, so index 0 is the leftmost. */
export const optionYaw = (count: number, i: number) => ((count - 1) / 2 - i) * SPREAD[count];
export const onArc = (yaw: number, radius: number, y: number): Vec3 => [-Math.sin(yaw) * radius, y, -Math.cos(yaw) * radius];
/** Something to point at: a centre and half its height (a rope is tall, a lever knob is not). */
export type Target = { p: Vec3; h: number };
/** Where each kind's grabbable part is: its height, half its length, and how far behind the bench line. */
export const GRAB: Record<Kind, readonly [y: number, half: number, back: number]> = { levers: [1.25, .1, .22], ropes: [1.22, .26, .12], bottles: [1.07, .12, 0], plants: [1.22, .15, .04] };
export const optionTargets = (kind: Kind, count: number): Target[] => Array.from({ length: count }, (_, i) => ({ p: onArc(optionYaw(count, i), BENCH.radius + GRAB[kind][2], GRAB[kind][0]), h: GRAB[kind][1] }));
/** The accusation: a name card for each adviser, in one row up to four and two rows beyond. */
export const CARD = { w: .34, h: .28, radius: 1.25, step: .3 } as const;
export function cardPlace(count: number, i: number): { p: Vec3; yaw: number } {
  const top = count > 4 ? Math.ceil(count / 2) : count, upper = i < top, row = upper ? top : count - top, col = upper ? i : i - top, yaw = ((row - 1) / 2 - col) * CARD.step;
  return { p: onArc(yaw, CARD.radius, count > 4 ? upper ? 1.37 : 1.07 : 1.3), yaw };
}
export const cardTargets = (count: number): Target[] => Array.from({ length: count }, (_, i) => ({ p: cardPlace(count, i).p, h: CARD.h / 2 }));
/** Where computer advisers hover, and where their speech bubbles go. */
export const PERCH: readonly Vec3[] = [[-.8, 1.6, -1.28], [.8, 1.6, -1.28], [0, 2.3, -1.3]];
/** The machine's sign: the task and the clock, at eye level behind the bench. */
export const SIGN: Vec3 = [0, 1.66, -1.37];

/** The part of a pose a pinch is judged from. */
export type Reach = { ray: { o: readonly number[]; d: readonly number[] }; select: boolean; hand?: readonly number[] };
export const reachOf = (pose: { ray: Reach['ray']; select: boolean; selectHand?: 'left' | 'right'; hands?: { left?: Vec3; right?: Vec3 } }): Reach => {
  const hand = pose.hands?.[pose.selectHand ?? 'right'] ?? pose.hands?.right ?? pose.hands?.left;
  return { ray: pose.ray, select: pose.select, ...(hand ? { hand } : {}) };
};
/**
 * The target the wearer means, or -1: the nearest one within `maxDeg` of the pointing ray, measured to five points up its
 * height, or any target a fingertip is touching. Forgiving, because hands wobble.
 */
export function aimAt(reach: Reach, targets: readonly Target[], usable: (i: number) => boolean = () => true, maxDeg = 9): number {
  let best = -1, bestOff = maxDeg; const { o, d } = reach.ray;
  targets.forEach((target, index) => {
    if (!usable(index)) return;
    for (let k = -1; k <= 1; k += .5) {
      const y = target.p[1] + k * target.h, dx = target.p[0] - o[0], dy = y - o[1], dz = target.p[2] - o[2], far = Math.hypot(dx, dy, dz) || 1;
      let off = Math.acos(Math.max(-1, Math.min(1, (d[0] * dx + d[1] * dy + d[2] * dz) / far))) * 180 / Math.PI;
      if (reach.hand && Math.hypot(target.p[0] - reach.hand[0], y - reach.hand[1], target.p[2] - reach.hand[2]) < .14) off = Math.min(off, .5);
      if (off < bestOff) { best = index; bestOff = off; }
    }
  });
  return best;
}
/**
 * A deed in progress. A pinch on a thing takes hold of it; holding the pinch for `HOLD.ms` does the deed, and so does
 * pulling the hand `HOLD.pull` metres the way the thing moves (a lever comes down, a bottle goes up). Letting go lets it
 * spring back, a little slower than it came, so a flicker of hand tracking does not undo a pull: the room gets a second
 * to shout "not that one!".
 */
export type Grip = { target: number; ms: number; held: boolean; from: number | null; pull: number };
export type Hand = { grip: Grip | null; /** After a deed the pinch must be let go before it can take hold again. */ latch: boolean };
export const HOLD = { ms: 1000, card: 800, pull: .2, quick: 300, back: 1.6 } as const;
export const PULL: Record<Kind, -1 | 0 | 1> = { levers: -1, ropes: 0, bottles: 1, plants: 0 };
export const gripProgress = (grip: Grip | null, holdMs: number = HOLD.ms) => grip ? Math.max(0, Math.min(1, Math.max(grip.ms / holdMs, Math.min(grip.pull / HOLD.pull, grip.ms / HOLD.quick)))) : 0;
/** One step of the hand. Returns the target whose deed is now done, or -1. */
export function stepHand(hand: Hand, reach: Reach | null, targets: readonly Target[], usable: (i: number) => boolean, dtMs: number, pull: -1 | 0 | 1 = 0, holdMs: number = HOLD.ms): number {
  const held = !!reach?.select, grip = hand.grip;
  if (hand.latch) { if (!held) hand.latch = false; hand.grip = null; return -1; }
  if (!held || !reach) { if (grip) { grip.held = false; grip.from = null; grip.pull = 0; grip.ms -= dtMs * HOLD.back; if (grip.ms <= 0) hand.grip = null; } return -1; }
  if (!grip?.held) {
    const target = aimAt(reach, targets, usable); if (target < 0) { if (grip) { grip.ms -= dtMs * HOLD.back; if (grip.ms <= 0) hand.grip = null; } return -1; }
    hand.grip = grip && grip.target === target ? grip : { target, ms: 0, held: true, from: null, pull: 0 };
    hand.grip.held = true; hand.grip.from = reach.hand ? reach.hand[1] : null;
  }
  const now = hand.grip!; now.ms += dtMs; if (pull && now.from !== null && reach.hand) now.pull = Math.max(0, (reach.hand[1] - now.from) * pull);
  if (gripProgress(now, holdMs) < 1 || !usable(now.target)) return -1;
  hand.grip = null; hand.latch = true; return now.target;
}

/** Timings, in milliseconds of live turn time (the clock stops while the glasses are off). */
export const TIME = {
  /** The contraption rises out of the bench and the advisers read their clues. */
  intro: 3200,
  /** How long a contraption's ending plays: it worked, or it very much did not. */
  good: 4600, bad: 6400,
  accuse: 15000,
  /** The reveal: a drum roll, the accused card turns, each liar still hidden is unmasked, then the sums. */
  revealLead: 2000, revealAccused: 3200, revealLiar: 2600, revealTail: 6500,
} as const;
export const PAY = { catch: 3, escape: 3, help: 1, believed: 1, fooled: 1 } as const;
/** What a contraption is worth: to the wearer when it works, to each liar when it does not. */
export const worth = (round: number) => round + 1;
export const liarsFor = (advisers: number) => advisers >= 5 ? 2 : 1;

export type Seat = { id: string; name: string; color: string; bot: boolean };
export type Stage = 'intro' | 'advice' | 'result' | 'accuse';
/** How a contraption ended. `chosen` is the thing the wearer did last (-1: the clock ran out); `answer` is no secret by now. */
export type Result = { ok: boolean; chosen: number; answer: number[]; why: 'done' | 'wrong' | 'time' };
/** The end of a turn, told to everyone. `rounds` is 1 or 0 for each contraption; `gains` lines up with `roster`. */
export type Reveal = { liars: string[]; accused: string | null; caught: boolean; rounds: number[]; gains: number[]; abandoned?: true };
/**
 * What every screen is sent, the glasses and the TV included: the contraption as it stands and what has been said and
 * pointed at in public. Never which thing is right, nor who is lying, until a contraption has ended (`result`) or the
 * turn has (`reveal`).
 */
export type View = {
  /** Snapshot cache revision: bumps when `roster` changes. */
  rev: number; roster: Seat[];
  headsetId: string; turn: number; index: number; turns: number; phase: XrTurnPhase; phaseAt: number; wearer: string | null;
  /** The contraption of this turn that is up (0-based) and how many there are. */
  round: number; rounds: number;
  /** The part of a live turn, milliseconds into it, and what is left and the whole of its clock. */
  stage: Stage | null; t: number; left: number; total: number;
  /** What is on the bench: its kind, its things from left to right, and how many must be done. Null between contraptions. */
  rig: { kind: number; options: Option[]; steps: number } | null;
  /** Things done right so far this contraption, in order. */
  done: number[];
  /** What the wearer has hold of (a thing, or a name card when accusing) and how far the deed has got, 0 to 100. */
  grip: [target: number, percent: number] | null;
  /** Who advises this turn (everyone but the wearer), in card order. */
  advisers: string[];
  /** This contraption's silent nudges: an adviser (by index) points at a thing. */
  nudges: [adviser: number, option: number][];
  /** What the computer advisers have said aloud this contraption. */
  says: [adviser: number, text: string][];
  result: Result | null;
  /** 1 or 0 for each contraption of this turn that has ended. */
  tally: number[];
  pose: number[] | null; scores: number[]; reveal?: Reveal; away: string[];
};
/**
 * What an adviser's phone knows and nobody else may: its role and its own clues, and for a liar the right things, the
 * other liars and what every helper was told. Never sent to the glasses, to the wearer's own phone or to the TV.
 */
export type Secret = { liar: boolean; clues: Clue[]; answer?: number[]; partners?: string[]; told?: [id: string, clues: Clue[]][]; nudge: number };
export type Settings = { pace: 20 | 30 | 45; rounds: 2 | 3 | 4; laps: 1 | 2; xr: 'vr' | 'ar' };
export type Action = { kind: 'start' | 'skip' | 'again'; turn: number } | { kind: 'nudge'; turn: number; round: number; option: number };

/** How long the reveal runs, and where it has got to `elapsed` milliseconds in. */
export function revealPlan(reveal: Reveal) {
  const later = reveal.liars.filter(id => id !== reveal.accused), accusedMs = reveal.accused ? TIME.revealAccused : 0, sumsAt = TIME.revealLead + accusedMs + later.length * TIME.revealLiar;
  return { later, accusedAt: TIME.revealLead, liarsAt: TIME.revealLead + accusedMs, sumsAt, total: sumsAt + TIME.revealTail };
}
export const revealMs = (reveal: Reveal) => reveal.abandoned ? 6000 : revealPlan(reveal).total;
/**
 * The reveal's beats. `shown` is every adviser whose card has turned by now; `focus` is the one turning; `beat` names the
 * moment: the drum roll, the accused card, a liar who got away, the sums.
 */
export function revealAt(reveal: Reveal, advisers: readonly string[], elapsed: number): { beat: 'lead' | 'accused' | 'liar' | 'sums'; focus: string | null; t: number; shown: string[] } {
  const plan = revealPlan(reveal);
  if (reveal.abandoned || elapsed >= plan.sumsAt) return { beat: 'sums', focus: null, t: Math.max(0, elapsed - plan.sumsAt), shown: [...advisers] };
  if (elapsed < plan.accusedAt) return { beat: 'lead', focus: reveal.accused, t: Math.max(0, elapsed), shown: [] };
  const turned = reveal.accused ? [reveal.accused] : [];
  if (elapsed < plan.liarsAt) return { beat: 'accused', focus: reveal.accused, t: elapsed - plan.accusedAt, shown: turned };
  const index = Math.min(plan.later.length - 1, Math.floor((elapsed - plan.liarsAt) / TIME.revealLiar));
  return { beat: 'liar', focus: plan.later[index], t: elapsed - plan.liarsAt - index * TIME.revealLiar, shown: [...turned, ...plan.later.slice(0, index + 1)] };
}
export const clockText = (ms: number) => String(Math.max(0, Math.ceil(ms / 1000)));
