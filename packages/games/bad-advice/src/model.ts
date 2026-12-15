/** Public language and geometry. The deal, answers and adviser logic live on the server. */
import type { Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

export const KINDS = ['levers', 'ropes', 'bottles', 'plants', 'bells', 'hives', 'keys', 'cakes'] as const;
export type Kind = typeof KINDS[number];
export const KIND: Record<Kind, { name: string; task: string; thing: string; flop: string }> = {
  levers: { name: 'The Lever Bank', task: 'Pull the right lever', thing: 'lever', flop: 'Custard cannon!' },
  ropes: { name: 'The Rope Rack', task: 'Cut the right rope', thing: 'rope', flop: 'Trapdoor!' },
  bottles: { name: 'The Potion Bar', task: 'Pour the right bottle', thing: 'bottle', flop: 'Purple panic!' },
  plants: { name: 'The Snapper Patch', task: 'Feed the right plant', thing: 'plant', flop: 'Spitting mad!' },
  bells: { name: 'The Alarm Choir', task: 'Ring the right bell', thing: 'bell', flop: 'Wake the neighbours!' },
  hives: { name: 'The Honey Heist', task: 'Lift the right hive', thing: 'hive', flop: 'Bee stampede!' },
  keys: { name: 'The Wind-up Vault', task: 'Wind the right key', thing: 'key', flop: 'Spring fever!' },
  cakes: { name: 'The Cake Press', task: 'Squash the right cake', thing: 'cake', flop: 'Jam ambush!' },
};
export const COLORS = ['red', 'yellow', 'blue'] as const, PAINT = ['#ff5748', '#ffd24a', '#468eff'] as const;
export const SYMBOLS = ['star', 'moon', 'bolt'] as const;
export type Option = [color: number, symbol: number];
export const optionName = (option: Option) => `${COLORS[option[0]]} ${SYMBOLS[option[1]]}`;
export const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th'] as const;
const SHAPES: readonly (readonly [count: number, steps: number])[] = [[3, 1], [4, 1], [5, 2], [6, 2]];
export const roundShapes = (rounds: number) => rounds === 2 ? [SHAPES[1], SHAPES[2]] : SHAPES.slice(0, rounds);
export type Rig = { kind: number; options: Option[]; answer: number[] };

export type ClueKind = 'isColor' | 'isSymbol' | 'notColor' | 'notSymbol' | 'side' | 'ends' | 'notSpot' | 'parity' | 'besideColor' | 'besideSymbol' | 'pair' | 'near' | 'repeat';
export type Clue = { s: number; k: ClueKind; v: number };
export function clueFits(clue: Clue, options: readonly Option[], i: number): boolean {
  const [color, symbol] = options[i], middle = (options.length - 1) / 2, v = clue.v;
  switch (clue.k) {
    case 'isColor': return color === v;
    case 'isSymbol': return symbol === v;
    case 'notColor': return color !== v;
    case 'notSymbol': return symbol !== v;
    case 'side': return v ? i > middle : i < middle;
    case 'ends': return (i === 0 || i === options.length - 1) === !!v;
    case 'notSpot': return i !== v;
    case 'parity': return i % 2 === v;
    case 'besideColor': return options[i - 1]?.[0] === v || options[i + 1]?.[0] === v;
    case 'besideSymbol': return options[i - 1]?.[1] === v || options[i + 1]?.[1] === v;
    case 'pair': return !!(v & 1 << i);
    case 'near': return Math.abs(i - v) === 1;
    case 'repeat': return options.some((piece, index) => i !== index && piece[v] === options[i][v]);
  }
}
export function clueText({ k, v }: Clue): string {
  switch (k) {
    case 'isColor': return `It’s ${COLORS[v]}.`;
    case 'isSymbol': return `It’s a ${SYMBOLS[v]}.`;
    case 'notColor': return `Avoid ${COLORS[v]}.`;
    case 'notSymbol': return `Avoid the ${SYMBOLS[v]}.`;
    case 'side': return v ? 'Right of centre.' : 'Left of centre.';
    case 'ends': return v ? 'At one of the ends.' : 'Away from both ends.';
    case 'notSpot': return `Avoid #${v + 1}.`;
    case 'parity': return v ? 'An even number.' : 'An odd number.';
    case 'besideColor': return `Next to ${COLORS[v]}.`;
    case 'besideSymbol': return `Next to a ${SYMBOLS[v]}.`;
    case 'pair': return ORDINAL.flatMap((_, i) => v & 1 << i ? [`#${i + 1}`] : []).join(' or ') + '.';
    case 'near': return `Next to #${v + 1}.`;
    case 'repeat': return `Its ${v ? 'symbol' : 'colour'} repeats.`;
  }
}
export const fitting = (clues: readonly Clue[], options: readonly Option[], step: number) => options.map((_, i) => i).filter(i => clues.every(clue => clue.s !== step || clueFits(clue, options, i)));

export const CREWS: Seat[] = ['Sparks', 'Rivets', 'Bolts', 'Gears', 'Springs', 'Pistons', 'Cogs'].map((name, i) => ({
  id: `desk-${i}`, name, color: ['#ffab5f', '#72e1fa', '#f691cf', '#91e57a', '#b8a2ff', '#ffd74a', '#ff726c'][i], bot: false,
}));
export const deskOf = (view: View, id: string | null) => view.crew.length ? view.crew[view.roster.findIndex(s => s.id === id)] ?? -1 : id ? view.advisers.indexOf(id) : -1;
export const suspect = (view: View, id: string | null) => view.advisers[deskOf(view, id)] ?? null;
/** Turns in one game. Whoever joined as the glasses plays every one of them. */
export const TURNS = { quick: 1, party: 2, tour: 3 } as const;

/**
 * The workshop, in metres, +Y up, the wearer standing at the origin looking down -Z. The bench is an arc in front of them;
 * things stand on it `radius` away, so every one is a point-and-pinch (or a short reach) from the same spot.
 */
export const BENCH = { radius: 1.05, top: .92, eye: 1.6, inner: .8, outer: 1.32 } as const;
/** The flat preview looks between the sign and the number plates. WebXR uses the wearer's own view. */
export const PREVIEW = { pitch: -.285, fov: 76 } as const;
/** Radians between neighbours, by how many things there are. */
const SPREAD = [0, 0, .5, .46, .4, .34, .29];
/** A thing's bearing: positive is to the wearer's left, so index 0 is the leftmost. */
export const optionYaw = (count: number, i: number) => ((count - 1) / 2 - i) * SPREAD[count];
export const onArc = (yaw: number, radius: number, y: number): Vec3 => [-Math.sin(yaw) * radius, y, -Math.cos(yaw) * radius];
/** Something to point at: a centre and half its height (a rope is tall, a lever knob is not). */
export type Target = { p: Vec3; h: number; plate?: Vec3 };
/** Where each kind's grabbable part is: its height, half its length, and how far behind the bench line. */
export const GRAB: Record<Kind, readonly [y: number, half: number, back: number]> = { levers: [1.25, .1, .22], ropes: [1.22, .26, .12], bottles: [1.07, .12, 0], plants: [1.22, .15, .04], bells: [1.16, .12, .07], hives: [1.15, .12, .06], keys: [1.19, .13, .06], cakes: [1.14, .12, .06] };
// Read-only geometry shared by live input, local prediction and the rendered pointer.
const choices = new Map<number, Target[]>(), cards = new Map<number, Target[]>();
export function optionTargets(kind: Kind, count: number): readonly Target[] {
  const key = 10 * KINDS.indexOf(kind) + count;
  if (!choices.has(key)) choices.set(key, Array.from({ length: count }, (_, i) => ({ p: onArc(optionYaw(count, i), BENCH.radius + GRAB[kind][2], GRAB[kind][0]), h: GRAB[kind][1], plate: onArc(optionYaw(count, i), BENCH.inner + .075, BENCH.top + .075) })));
  return choices.get(key)!;
}
/** The accusation: a name card for each adviser, in one row up to four and two rows beyond. */
export const CARD = { w: .34, h: .28, radius: 1.25, step: .3 } as const;
export function cardPlace(count: number, i: number): { p: Vec3; yaw: number } {
  const top = count > 4 ? Math.ceil(count / 2) : count, upper = i < top, row = upper ? top : count - top, col = upper ? i : i - top, yaw = ((row - 1) / 2 - col) * CARD.step;
  return { p: onArc(yaw, CARD.radius, count > 4 ? upper ? 1.37 : 1.07 : 1.3), yaw };
}
export function cardTargets(count: number): readonly Target[] {
  if (!cards.has(count)) cards.set(count, Array.from({ length: count }, (_, i) => ({ p: cardPlace(count, i).p, h: CARD.h / 2 })));
  return cards.get(count)!;
}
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
 * height plus its numbered plate, or any target a fingertip is touching. Forgiving, because hands wobble.
 */
export function aimAt(reach: Reach, targets: readonly Target[], usable: (i: number) => boolean = () => true, maxDeg = 9): number {
  let best = -1, bestOff = maxDeg; const { o, d } = reach.ray;
  targets.forEach((target, index) => {
    if (!usable(index)) return;
    for (let k = -1; k <= (target.plate ? 1.5 : 1); k += .5) {
      const p = k > 1 ? target.plate! : target.p;
      const y = p[1] + (k > 1 ? 0 : k * target.h), dx = p[0] - o[0], dy = y - o[1], dz = p[2] - o[2], far = Math.hypot(dx, dy, dz) || 1;
      let off = Math.acos(Math.max(-1, Math.min(1, (d[0] * dx + d[1] * dy + d[2] * dz) / far))) * 180 / Math.PI;
      if (reach.hand && Math.hypot(p[0] - reach.hand[0], y - reach.hand[1], p[2] - reach.hand[2]) < .14) off = Math.min(off, .5);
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
export const PULL: Record<Kind, -1 | 0 | 1> = { levers: -1, ropes: 0, bottles: 1, plants: 0, bells: -1, hives: 1, keys: 0, cakes: -1 };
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
  intro: 2900,
  /** How long a contraption's ending plays: it worked, or it very much did not. */
  good: 4200, bad: 5300,
  /** Predictions close before the TV shows which card the inventor is pointing at. */
  predict: 10000, accuse: 16000, retry: 7000,
  /** The reveal: a drum roll, the accused card turns, each liar still hidden is unmasked, then the sums. */
  revealLead: 1600, revealAccused: 2600, revealLiar: 2000, revealTail: 5400,
} as const;
export const PAY = { catch: 3, escape: 1, help: 1, spoiled: 1, believed: 1, fooled: 2, stamp: 1, predict: 2 } as const;
/** A two-step job is worth an extra point. */
export const worth = (steps: number) => steps + 1;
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
  /** Cards are players in a small room, named crews beyond eight. Crew maps roster index to card. */
  advisers: string[]; crew: number[];
  /** A stamped flag counts twice. Evidence is one mark per completed deed, by card (+1 right, -1 wrong, 0 pass). */
  stamps: number[]; evidence: number[][]; scan: string | null; scanner: boolean;
  /** A prediction stays private. Only the number of predictions is public. */
  ballots: number;
  /** This contraption's silent nudges: an adviser (by index) points at a thing. */
  nudges: [adviser: number, option: number][];
  /** What the computer advisers have said aloud this contraption. */
  says: [adviser: number, text: string][];
  result: Result | null;
  /** 1 or 0 for each contraption of this turn that has ended. */
  tally: number[];
  pose: number[] | null; scores: number[]; reveal?: Reveal; away: string[];
};
/** Adviser-only. A bluff is a plausible false clue supplied in the same format as an honest clue. */
export type Payout = { flags: number; stamp: number; machine: number };
export type Secret = { payout?: Payout; liar: boolean; clues: Clue[]; answer?: number[]; partners?: string[]; bluff?: Clue[]; votes?: number[]; voters?: number; nudge: number; stamped: boolean; prediction: number; earned: number };
export type Settings = { pace: 20 | 30 | 45; rounds: 2 | 3 | 4; length: keyof typeof TURNS; xr: 'vr' | 'ar' };
/** Glasses that stay off a head this long before a turn starts let a phone skip that turn. Never while they are on. */
export const SKIP_MS = 60000;
export type Action = { kind: 'start' | 'again' | 'skip'; turn: number }
  | { kind: 'nudge'; turn: number; round: number; option: number; step?: number; stamp?: boolean }
  | { kind: 'scan'; turn: number; round: number; step: number }
  | { kind: 'predict'; turn: number; card: number };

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
