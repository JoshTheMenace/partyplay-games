/**
 * Something's Off: everything both sides share, pure. The cabinet's geometry, the things that can stand in it, how one
 * slot looks, the kinds of mischief, and the views. No three.js, no DOM, no server state.
 */
import { forward, type Quat, type Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

/** Three cases in an arc round the wearer, three shelves each, three things a shelf. Slot = case * 9 + shelf * 3 + column. */
export const BAYS = 3, SHELVES = 3, COLS = 3, PER_BAY = SHELVES * COLS, SLOTS = BAYS * PER_BAY;
/**
 * Metres, +Y up, the wearer at the origin looking down -Z. `yaw` is each case's bearing (positive is to the wearer's left),
 * `shelfY` the top of each shelf board from the top shelf down, `gap` the spacing of things along a shelf.
 */
export const CABINET = { radius: 1.45, yaw: [.77, 0, -.77], shelfY: [1.6, 1.18, .76], gap: .3, width: 1, depth: .34, top: 2.1, eye: 1.6 } as const;
export const BAY_NAMES = ['Star', 'Moon', 'Sun'] as const, SHELF_NAMES = ['top', 'middle', 'bottom'] as const, COL_NAMES = ['left', 'middle', 'right'] as const;
export type Place = { bay: number; shelf: number; col: number; yaw: number; p: Vec3 };
/** Where a slot's thing stands (the middle of its base) and which way it faces: straight at the wearer. */
export function slotPlace(slot: number): Place {
  const bay = Math.floor(slot / PER_BAY), shelf = Math.floor(slot % PER_BAY / COLS), col = slot % COLS, yaw = CABINET.yaw[bay], off = (col - 1) * CABINET.gap;
  return { bay, shelf, col, yaw, p: [-Math.sin(yaw) * CABINET.radius + Math.cos(yaw) * off, CABINET.shelfY[shelf], -Math.cos(yaw) * CABINET.radius - Math.sin(yaw) * off] };
}
export const PLACES: readonly Place[] = Array.from({ length: SLOTS }, (_, slot) => slotPlace(slot));
export const slotName = (slot: number) => { const { bay, shelf, col } = PLACES[slot]; return `${BAY_NAMES[bay]} case, ${SHELF_NAMES[shelf]} shelf, ${COL_NAMES[col]}`; };

/** Main colours a thing can be painted. */
export const PALETTE = ['#ff5748', '#ffd24a', '#78d955', '#28c6e7', '#b58aff', '#ff7eb6', '#fff6e5', '#3a6df0'] as const;
export const COLOR_NAMES = ['red', 'yellow', 'green', 'sky blue', 'purple', 'pink', 'cream', 'royal blue'] as const;
/** A repaint must be unmissable: these are the colours far enough from each one. */
const FAR: readonly (readonly number[])[] = [[3, 2, 7], [4, 3, 7], [0, 4, 5], [0, 1, 5], [1, 2, 0], [2, 3, 7], [0, 4, 7], [1, 0, 6]];
export const farColors = (color: number) => FAR[color] ?? FAR[0];
/** How big a thing stands: small, as made, large. */
export const SIZES = [.62, 1, 1.42] as const;

/**
 * `h` is the height in metres as made (labels, flipping about the middle), `colors` the paints it comes in, `flip` whether
 * upside down looks different from where the wearer stands, `face` whether a stuck-on face would show (not on things that
 * already have one). The 3D recipes live in `render/things.ts` under the same ids.
 */
export type Thing = { id: string; name: string; h: number; colors: readonly number[]; flip: boolean; face: boolean; silly?: true };
const thing = (id: string, name: string, h: number, colors: number[], flags: { flip?: false; face?: false; silly?: true } = {}): Thing => ({ id, name, h, colors, flip: flags.flip !== false, face: flags.face !== false, ...(flags.silly ? { silly: true as const } : {}) });
export const THINGS: readonly Thing[] = [
  thing('teapot', 'Teapot', .17, [3, 0, 5]), thing('globe', 'Globe', .22, [3, 7, 4]), thing('cactus', 'Cactus', .24, [0, 1, 4]), thing('duck', 'Rubber Duck', .17, [1, 5, 3], { face: false }),
  thing('tophat', 'Top Hat', .16, [7, 4, 0]), thing('candle', 'Candle', .22, [6, 5, 2]), thing('books', 'Stack of Books', .15, [0, 4, 2]), thing('clock', 'Alarm Clock', .2, [0, 3, 2]),
  thing('toadstool', 'Toadstool', .2, [0, 4, 3]), thing('trophy', 'Trophy', .22, [1, 6, 3]), thing('robot', 'Toy Robot', .24, [3, 2, 0], { face: false }), thing('crystal', 'Crystal Ball', .19, [4, 3, 5]),
  thing('potion', 'Potion Bottle', .21, [2, 4, 5]), thing('hourglass', 'Hourglass', .22, [1, 5, 3], { flip: false }), thing('birdhouse', 'Birdhouse', .25, [3, 1, 5]), thing('cupcake', 'Cupcake', .19, [5, 3, 1]),
  thing('rocket', 'Toy Rocket', .25, [6, 0, 1]), thing('lamp', 'Table Lamp', .23, [1, 5, 2]), thing('boot', 'Welly Boot', .2, [1, 0, 2]), thing('pineapple', 'Pineapple', .25, [1, 5, 3]),
  thing('bell', 'Hand Bell', .22, [1, 0, 6]), thing('king', 'Chess King', .25, [6, 7, 0]), thing('boat', 'Toy Sailboat', .23, [0, 7, 2]), thing('vase', 'Flower Vase', .26, [7, 5, 2]),
  thing('dice', 'Pair of Dice', .16, [0, 2, 4]), thing('drum', 'Toy Drum', .15, [0, 3, 4]), thing('crown', 'Crown', .13, [1, 6, 5]), thing('pumpkin', 'Pumpkin', .15, [0, 1, 2]),
  thing('can', 'Watering Can', .17, [2, 3, 0]), thing('magnet', 'Magnet', .17, [0, 7, 4]), thing('teacup', 'Teacup', .12, [5, 3, 1]), thing('owl', 'Wooden Owl', .19, [4, 0, 3], { face: false }),
  thing('gnome', 'Garden Gnome', .25, [0], { face: false, silly: true }), thing('cone', 'Traffic Cone', .23, [0], { silly: true }), thing('chicken', 'Rubber Chicken', .25, [1], { face: false, silly: true }),
  thing('plunger', 'Plunger', .25, [0], { silly: true }), thing('banana', 'Banana', .14, [1], { silly: true }),
];
/** What stands in the cabinet when it is dealt, and what a prank puts there instead. */
export const PLAIN = THINGS.flatMap((item, index) => item.silly ? [] : [index]), SILLY = THINGS.flatMap((item, index) => item.silly ? [index] : []);

/** How one slot looks: which thing, its paint, its size step, upside down or not, a stuck-on face or not. The whole truth about a slot, and nothing about how it came to be so. */
export type Look = [item: number, color: number, size: number, flip: number, face: number];
export const sameLook = (a: Look, b: Look) => a.every((value, index) => value === b[index]);
/** How tall a look stands, in metres. */
export const lookHeight = (look: Look) => THINGS[look[0]].h * SIZES[look[2]];
/** A plain description of a look, for labels and the reveal. */
export function lookName(look: Look) {
  const item = THINGS[look[0]];
  return `${look[2] === 0 ? 'tiny ' : look[2] === 2 ? 'giant ' : ''}${look[3] ? 'upside-down ' : ''}${COLOR_NAMES[look[1]]} ${item.name}${look[4] ? ' with a face' : ''}`;
}

/** The kinds of mischief, boldest first. `value` is what a change is worth: bold ones are a safe laugh, subtle ones a risky score. */
export const KINDS = ['prank', 'flip', 'grow', 'shrink', 'face', 'paint', 'swap'] as const;
export type Kind = typeof KINDS[number];
export const KIND: Record<Kind, { label: string; value: number; hint: string; heard: string }> = {
  prank: { label: 'Replace', value: 1, hint: 'Something silly stands there instead', heard: 'a pop' }, flip: { label: 'Flip', value: 1, hint: 'Upside down', heard: 'a clunk' },
  grow: { label: 'Grow', value: 2, hint: 'A size bigger', heard: 'a stretch' }, shrink: { label: 'Shrink', value: 2, hint: 'A size smaller', heard: 'a squeak' },
  face: { label: 'Face', value: 2, hint: 'Googly eyes on, or off', heard: 'a boop' }, paint: { label: 'Repaint', value: 3, hint: 'A new colour', heard: 'a splat' },
  swap: { label: 'Swap', value: 3, hint: 'Trades places with another', heard: 'a shuffle' },
};
export const kindValue = (kind: number) => KIND[KINDS[kind]].value;
/** Why this kind cannot be done to this look, or null when it can. Every legal change shows from where the wearer stands. */
export function whyNot(kind: Kind, look: Look): string | null {
  const item = THINGS[look[0]];
  if (kind === 'flip' && !item.flip) return `${item.name} looks the same upside down.`;
  if (kind === 'face' && !item.face) return `${item.name} already has a face of its own.`;
  if (kind === 'grow' && look[2] >= SIZES.length - 1) return 'It cannot get any bigger.';
  if (kind === 'shrink' && look[2] <= 0) return 'It cannot get any smaller.';
  return null;
}
/**
 * What a slot looks like after one kind of mischief (not a swap, which trades two looks). `salt` picks the new paint or the
 * silly replacement; it comes from the slot and the turn, so a phone can show exactly what the server will do.
 */
export function meddled(look: Look, kind: Kind, salt: number): Look {
  switch (kind) {
    case 'prank': { const item = SILLY[salt % SILLY.length]; return [item, THINGS[item].colors[0], 1, 0, 0]; }
    case 'flip': return [look[0], look[1], look[2], look[3] ? 0 : 1, look[4]];
    case 'grow': return [look[0], look[1], look[2] + 1, look[3], look[4]];
    case 'shrink': return [look[0], look[1], look[2] - 1, look[3], look[4]];
    case 'face': return [look[0], look[1], look[2], look[3], look[4] ? 0 : 1];
    case 'paint': { const far = farColors(look[1]); return [look[0], far[salt % far.length], look[2], look[3], look[4]]; }
    case 'swap': return look;
  }
}
export const saltOf = (slot: number, turn: number) => slot * 3 + turn * 7;
/** "flipped the Teapot", for "Sam ___" lines. `before` is the picked slot's look before, `after` the same slot after, `other` the look it traded with. */
export function deed(kind: Kind, before: Look, after: Look, other?: Look) {
  const name = `the ${THINGS[before[0]].name}`;
  switch (kind) {
    case 'prank': return `swapped ${name} for a ${THINGS[after[0]].name}`;
    case 'flip': return before[3] ? `stood ${name} the right way up` : `flipped ${name}`;
    case 'grow': return `grew ${name}`;
    case 'shrink': return `shrank ${name}`;
    case 'paint': return `painted ${name} ${COLOR_NAMES[after[1]]}`;
    case 'face': return before[4] ? `wiped the face off ${name}` : `gave ${name} a face`;
    case 'swap': return `swapped ${name} and the ${other ? THINGS[other[0]].name : 'thing beside it'}`;
  }
}

/** Timings, in milliseconds of live turn time (the clock stops while the glasses are off). */
export const TIME = {
  study: 20000,
  /** In the dark: a breath, then one change is made every `each`; picks are waited for until `wait`, then the dark picks for you. */
  darkLead: 1800, darkEach: 1300, darkWait: 10000, darkTail: 1500,
  /** A wrong accusation costs this much of the hunt and freezes the wearer's pinch for a moment. */
  wrongCost: 4000, lockout: 1500,
  /** A phone may rattle this often; a wrong accusation within `decoy` of your rattle on that thing pays you. */
  rattleEvery: 3000, rattleShake: 1300, decoy: 8000,
  /** The reveal: the cabinet as it was, then each change in turn, then the sums. */
  revealLead: 2400, revealEach: 3200, revealTail: 5500,
} as const;
/** Each phone gets this many rattles a hunt: bait on an innocent thing, or a dare on its own. */
export const RATTLES = 3;
export const PAY = { sweep: 3, wrong: 1, decoy: 2, room: 1, dare: 1 } as const;
/** Half-angle of what counts as "looking straight at it" for the reveal's "walked right past it" line. */
export const STARE_DEG = 9;
export const revealMs = (changes: number) => TIME.revealLead + changes * TIME.revealEach + TIME.revealTail;
/** How far into its three seconds a revealed change flips from "as it was" to "as it is now". */
export const REVEAL_FLIP = 1000;
/**
 * Where the reveal has got to, `elapsed` milliseconds in: `index` is the change being told (-1 before the first, the number
 * of changes once the sums are up), `t` the milliseconds into it, and `made` how many changes the cabinet shows again so far.
 */
export function revealAt(changes: number, elapsed: number): { index: number; t: number; made: number } {
  if (elapsed < TIME.revealLead) return { index: -1, t: Math.max(0, elapsed), made: 0 };
  const index = Math.floor((elapsed - TIME.revealLead) / TIME.revealEach);
  if (index >= changes) return { index: changes, t: elapsed - TIME.revealLead - changes * TIME.revealEach, made: changes };
  const t = elapsed - TIME.revealLead - index * TIME.revealEach; return { index, t, made: index + (t >= REVEAL_FLIP ? 1 : 0) };
}

/** The angle in degrees between where the head points and a slot. */
export function gazeOff(head: { p: Vec3; q: Quat }, slot: number, lift = .1): number {
  const at = PLACES[slot].p, f = forward(head.q), dx = at[0] - head.p[0], dy = at[1] + lift - head.p[1], dz = at[2] - head.p[2], far = Math.hypot(dx, dy, dz) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (f[0] * dx + f[1] * dy + f[2] * dz) / far))) * 180 / Math.PI;
}
/** The slot nearest a ray, within `maxDeg`; -1 when the ray points at none. Pointing is forgiving: hands wobble. */
export function slotOnRay(ray: { o: readonly number[]; d: readonly number[] }, looks: readonly Look[] | null, maxDeg = 7): number {
  let best = -1, bestOff = maxDeg;
  for (let slot = 0; slot < SLOTS; slot++) {
    const at = PLACES[slot].p, look = looks?.[slot], lift = look ? lookHeight(look) / 2 : .1;
    const dx = at[0] - ray.o[0], dy = at[1] + lift - ray.o[1], dz = at[2] - ray.o[2], far = Math.hypot(dx, dy, dz) || 1, off = Math.acos(Math.max(-1, Math.min(1, (ray.d[0] * dx + ray.d[1] * dy + ray.d[2] * dz) / far))) * 180 / Math.PI;
    if (off < bestOff) { best = slot; bestOff = off; }
  }
  return best;
}

export type Seat = { id: string; name: string; color: string; bot: boolean };
export type Stage = 'study' | 'dark' | 'hunt';
/**
 * Things that happen, newest last, stamped with server time. `meddle` (one change made in the dark) says only its kind:
 * each has its own noise. `rattle` never says who. `wrong` names who baited it, if anyone; `found` whose change it was:
 * by then neither is a secret.
 */
export type Happening = { n: number; t: number; k: 'meddle' | 'rattle' | 'wrong' | 'found'; s?: number; kind?: number; by?: string };
export type Found = { a: number; b?: number; kind: number; by: string };
/** One change as the reveal tells it. `stared` is how long the wearer looked straight at it without accusing it, in milliseconds. */
export type RevealItem = { by: string; kind: number; a: number; b?: number; found: boolean; stared: number; dares: number; pay: number };
export type Reveal = { base: Look[]; items: RevealItem[]; wrongs: number; sweep: boolean; gains: number[]; abandoned?: true };
/**
 * What every screen is sent, the glasses included. `scene` is the cabinet as it now is, or null while the blinds are down:
 * never which things were changed or by whom, until a change is found (`found`) or the turn is over (`reveal`).
 */
export type View = {
  /** Snapshot cache revision: bumps when `roster` changes. */
  rev: number; roster: Seat[];
  headsetId: string; turn: number; index: number; turns: number; phase: XrTurnPhase; phaseAt: number; wearer: string | null;
  /** The part of a live turn, how long it has left and how long it is in all (the dark counts up to `total` instead: how long it waits for stragglers). */
  stage: Stage | null; left: number; total: number;
  scene: Look[] | null; pose: number[] | null;
  /** How many will meddle this turn, how many have chosen, and the kinds of the changes made so far in the dark. */
  saboteurs: number; locked: number; heard: number[];
  found: Found[]; events: Happening[];
  /** Milliseconds the wearer's pinch stays frozen after a wrong accusation, and the wearer's finds and misses so far. */
  frozen: number; tally: { found: number; wrong: number; gain: number };
  scores: number[]; reveal?: Reveal;
  /** The TV is being sent the secrets (the wearer cannot see it). False: the TV knows no more than the glasses. */
  spoilers: boolean; away: string[];
};
export type SecretChange = { by: string; kind: number; a: number; b?: number; applied: boolean; found: boolean; dares: number };
/**
 * What the room knows and the wearer must not: sent to each saboteur's phone, and to the TV only when the wearer cannot see
 * it. `base` is the cabinet as it was studied, `now` as it stands behind the blinds. `left` and `cool` are this phone's own
 * rattles and the wait before the next; `who` says who made each rattle.
 */
export type Secret = { base: Look[]; now: Look[]; changes: SecretChange[]; left: number; cool: number; who: [n: number, by: string][] };
export type Settings = { hunt: 30 | 45 | 60; laps: 1 | 2; bots: 'auto' | 'off'; tv: 'auto' | 'all' | 'safe'; xr: 'vr' | 'ar' };
export type Action = { kind: 'start' | 'skip' | 'again'; turn: number } | { kind: 'pick'; turn: number; slot: number; change: number; other?: number } | { kind: 'accuse' | 'rattle'; turn: number; slot: number };
export const clockText = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
/** The looks a screen should draw for a slot list plus one phone's not-yet-made pick, so the phone sees what it is about to do. */
export function withPick(looks: readonly Look[], pick: { kind: number; a: number; b?: number } | null, turn: number): Look[] {
  const out = looks.map(look => [...look] as Look); if (!pick) return out;
  const kind = KINDS[pick.kind];
  if (kind === 'swap') { if (pick.b !== undefined) [out[pick.a], out[pick.b]] = [out[pick.b], out[pick.a]]; } else out[pick.a] = meddled(out[pick.a], kind, saltOf(pick.a, turn));
  return out;
}
/** The cabinet part-way through the reveal: as it was studied, with the first `made` changes made again. */
export function revealLooks(reveal: Reveal, scene: readonly Look[], made: number): Look[] {
  const out = reveal.base.map(look => [...look] as Look);
  for (const item of reveal.items.slice(0, made)) { out[item.a] = [...scene[item.a]] as Look; if (item.b !== undefined) out[item.b] = [...scene[item.b]] as Look; }
  return out;
}
