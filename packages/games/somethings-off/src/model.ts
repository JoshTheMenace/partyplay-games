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
  thing('teapot', 'Teapot', .17, [3, 0, 5]), thing('globe', 'Globe', .22, [3, 7, 4]), thing('cactus', 'Cactus', .24, [0, 1, 4]), thing('duck', 'Royal Duck', .23, [1, 1, 1, 5, 3], { face: false }),
  thing('tophat', 'Top Hat', .16, [7, 4, 0]), thing('candle', 'Candle', .22, [6, 5, 2]), thing('books', 'Stack of Books', .15, [0, 4, 2]), thing('clock', 'Alarm Clock', .2, [0, 3, 2]),
  thing('toadstool', 'Toadstool', .2, [0, 4, 3]), thing('trophy', 'Trophy', .22, [1, 6, 3]), thing('robot', 'Toy Robot', .24, [3, 2, 0], { face: false }), thing('crystal', 'Crystal Ball', .19, [4, 3, 5]),
  thing('potion', 'Potion Bottle', .21, [2, 4, 5]), thing('hourglass', 'Hourglass', .22, [1, 5, 3], { flip: false }), thing('birdhouse', 'Birdhouse', .25, [3, 1, 5]), thing('cupcake', 'Cupcake', .19, [5, 3, 1]),
  thing('rocket', 'Toy Rocket', .25, [6, 0, 1]), thing('lamp', 'Table Lamp', .23, [1, 5, 2]), thing('boot', 'Welly Boot', .2, [1, 0, 2]), thing('pineapple', 'Pineapple', .25, [1, 5, 3]),
  thing('bell', 'Hand Bell', .22, [1, 0, 6]), thing('king', 'Chess King', .25, [6, 7, 0]), thing('boat', 'Toy Sailboat', .23, [0, 7, 2]), thing('vase', 'Flower Vase', .26, [7, 5, 2]),
  thing('dice', 'Pair of Dice', .16, [0, 2, 4]), thing('drum', 'Toy Drum', .15, [0, 3, 4]), thing('crown', 'Crown', .13, [1, 6, 5]), thing('pumpkin', 'Pumpkin', .15, [0, 1, 2]),
  thing('can', 'Watering Can', .17, [2, 3, 0]), thing('magnet', 'Magnet', .17, [0, 7, 4]), thing('teacup', 'Teacup', .12, [5, 3, 1]), thing('owl', 'Wooden Owl', .19, [4, 0, 3], { face: false }),
  thing('fox', 'Little Fox', .21, [0, 1, 5], { face: false }), thing('acorn', 'Lucky Acorn', .20, [0, 1, 2]), thing('flower', 'Sunflower', .25, [1, 5, 4]),
  thing('snail', 'Snail', .17, [0, 3, 4], { face: false }), thing('whale', 'Whale', .16, [3, 4, 7], { face: false }), thing('lighthouse', 'Lighthouse', .25, [0, 4, 7]),
  thing('pearl', 'Pearl Shell', .16, [5, 4, 3]), thing('buoy', 'Life Ring', .2, [0, 2, 7], { flip: false }), thing('planet', 'Saturn', .2, [1, 3, 5]),
  thing('telescope', 'Telescope', .23, [3, 5, 7]), thing('alien', 'Space Pet', .21, [2, 3, 5], { face: false }), thing('ufo', 'Flying Saucer', .15, [0, 4, 7]),
  thing('tent', 'Big Top', .22, [0, 3, 7]), thing('popcorn', 'Popcorn', .22, [0, 4, 7]), thing('bunny', 'Show Rabbit', .24, [6, 5, 4], { face: false }),
  thing('balloon', 'Hot Air Balloon', .25, [0, 3, 5]),
  thing('gnome', 'Garden Gnome', .25, [0], { face: false, silly: true }), thing('cone', 'Traffic Cone', .23, [0], { silly: true }), thing('chicken', 'Rubber Chicken', .25, [1], { face: false, silly: true }),
  thing('plunger', 'Plunger', .25, [0], { silly: true }), thing('banana', 'Banana', .14, [1], { silly: true }),
];
/** What stands in the cabinet when it is dealt, and what a prank puts there instead. */
export const PLAIN = THINGS.flatMap((item, index) => item.silly ? [] : [index]), SILLY = THINGS.flatMap((item, index) => item.silly ? [index] : []);

/** The fifth number is an accessory (bare, face, halo, wings). No history travels with a look. */
export type Look = [item: number, color: number, size: number, flip: number, accessory: number];
export const sameLook = (a: Look, b: Look) => a.every((value, index) => value === b[index]);
/** How tall a look stands, in metres. */
export const lookHeight = (look: Look) => THINGS[look[0]].h * SIZES[look[2]];
/** A plain description of a look, for labels and the reveal. */
export function lookName(look: Look) {
  const item = THINGS[look[0]];
  return `${look[2] === 0 ? 'tiny ' : look[2] === 2 ? 'giant ' : ''}${look[3] ? 'upside-down ' : ''}${COLOR_NAMES[look[1]]} ${item.name}${['', ' with a face', ' with a halo', ' with wings'][look[4]]}`;
}

/** A conspicuous change is harder to hide and pays more if it survives. */
export const KINDS = ['prank', 'flip', 'grow', 'shrink', 'face', 'paint', 'swap', 'halo', 'wings'] as const;
export type Kind = typeof KINDS[number];
export const KIND: Record<Kind, { label: string; value: number; hint: string; heard: string }> = {
  prank: { label: 'Replace', value: 4, hint: 'A silly impostor', heard: 'Pop' }, flip: { label: 'Flip', value: 4, hint: 'Turn it over', heard: 'Clunk' },
  grow: { label: 'Grow', value: 3, hint: 'A size bigger', heard: 'Stretch' }, shrink: { label: 'Shrink', value: 3, hint: 'A size smaller', heard: 'Squeak' },
  face: { label: 'Face', value: 3, hint: 'Googly eyes on or off', heard: 'Boop' }, paint: { label: 'Repaint', value: 2, hint: 'A new colour', heard: 'Splat' },
  swap: { label: 'Swap', value: 2, hint: 'Trade places', heard: 'Shuffle' },
  halo: { label: 'Halo', value: 3, hint: 'Golden halo on or off', heard: 'Chime' },
  wings: { label: 'Wings', value: 4, hint: 'Wings on or off', heard: 'Flutter' },
};
export const COLLECTIONS = [
  { title: 'Star Observatory', ink: '#29254e', gem: '#af92ff', scan: 'bay', bonus: ['halo', 'paint'], stock: 'planet telescope alien ufo rocket globe robot crystal magnet hourglass lamp clock books duck' },
  { title: 'Coral Arcade', ink: '#062f44', gem: '#42e6e9', scan: 'shelf', bonus: ['flip', 'swap'], stock: 'whale lighthouse pearl buoy boat globe boot duck bell teacup vase trophy potion' },
  { title: 'Glass Garden', ink: '#113c37', gem: '#8feb9d', scan: 'col', bonus: ['grow', 'shrink'], stock: 'fox acorn flower snail cactus birdhouse owl toadstool pineapple vase pumpkin can teapot duck' },
  { title: 'Velvet Circus', ink: '#4e1943', gem: '#ff91bc', scan: 'bay', bonus: ['wings', 'face'], stock: 'tent popcorn bunny balloon tophat drum duck cupcake bell trophy dice crown king' },
] as const;
export const scanLabels = (collection: number) => ({ bay: BAY_NAMES, shelf: SHELF_NAMES, col: COL_NAMES })[COLLECTIONS[collection].scan];
export const kindValue = (kind: number, collection: number) => {
  const bonus: readonly string[] = COLLECTIONS[collection].bonus;
  return KIND[KINDS[kind]].value + Number(bonus.includes(KINDS[kind]));
};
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
    case 'face': case 'halo': case 'wings': {
      const accessory = kind === 'face' ? 1 : kind === 'halo' ? 2 : 3;
      return [look[0], look[1], look[2], look[3], look[4] === accessory ? 0 : accessory];
    }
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
    case 'face': return before[4] === 1 ? `wiped the face off ${name}` : `gave ${name} a face`;
    case 'halo': return before[4] === 2 ? `took the halo off ${name}` : `gave ${name} a halo`;
    case 'wings': return before[4] === 3 ? `took the wings off ${name}` : `gave ${name} wings`;
    case 'swap': return `swapped ${name} and the ${other ? THINGS[other[0]].name : 'thing beside it'}`;
  }
}

/** Timings, in milliseconds of live turn time (the clock stops while the glasses are off). */
export const TIME = {
  study: 20000,
  darkLead: 1500, darkEach: 1200, darkTail: 1800, darkMin: 5500,
  /** A wrong accusation costs this much of the hunt and freezes the wearer's pinch for a moment. */
  wrongCost: 4000, lockout: 1500,
  /** A phone may rattle this often; a wrong accusation within `decoy` of your rattle on that thing pays you. */
  rattleEvery: 5000, rattleShake: 1200, decoy: 8000, notice: 400, scanHold: 900,
  /** The reveal: the cabinet as it was, then each change in turn, then the sums. */
  revealLead: 2400, revealEach: 3200, revealTail: 5500,
} as const;
/** Each phone gets this many rattles a hunt: bait on an innocent thing, or a dare on its own. */
export const RATTLES = 2, SEALS = 2;
export const CREWS = ['Foxes', 'Owls', 'Hares', 'Whales', 'Bees'];
/** Turns in one visit. Whoever joined as the glasses is the detective for every one of them. */
export const TURNS = { single: 1, tour: 3, long: 5 } as const;
export const PAY = { catches: 8, sweep: 2, wrong: 1, decoy: 3, notice: 1, forecast: 2, dare: 1, cap: 10 } as const;
export const detectivePay = (found: number, total: number, wrong: number) =>
  Math.max(0, Math.round(found * PAY.catches / total) + (found === total ? PAY.sweep : 0) - wrong * PAY.wrong);
export const darkMs = (changes: number) => Math.max(TIME.darkMin, TIME.darkLead + (changes - 1) * TIME.darkEach + TIME.darkTail);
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
/** Only a solved trick names a culprit. Dark events carry a sound, rattles carry a location. */
export type Happening = { n: number; t: number; k: 'meddle' | 'rattle' | 'wrong' | 'found' | 'seal' | 'scan'; s?: number; kind?: number; by?: string };
export type Pick = { a: number; b?: number; kind: number };
export type Found = Pick & { by: string };
export type RevealItem = Found & { crew: number; found: boolean; stared: number; pay: number };
export type Receipt = { survival: number; bait: number; dare: number; forecast: number };
export type Reveal = { base: Look[]; items: RevealItem[]; wrongs: number; sweep: boolean; gains: number[]; receipts: Receipt[]; abandoned?: true };
/** A seal identifies a whole shelf. Only the aggregate number of unsolved spots is public. */
export type Seal = [shelf: number, spots: number];
export type View = {
  rev: number; roster: Seat[]; scores: number[]; scene: Look[] | null; reveal: Reveal | null;
  headsetId: string; turn: number; index: number; turns: number; phase: XrTurnPhase; phaseAt: number; wearer: string | null;
  stage: Stage | null; left: number; total: number; collection: number; pose: number[] | null;
  saboteurs: number; locked: number; heard: number[]; grouped: boolean; seals: Seal[]; scan: number[] | null;
  found: Found[]; accused: number[]; events: Happening[];
  frozen: number; tally: { found: number; wrong: number; gain: number }; away: string[];
};
export type SecretChange = Found & { crew: number; applied: boolean; found: boolean; votes: number };
/** A meddler receives the case file, personal vote and forecast. The TV and the glasses receive null. */
export type Secret = {
  base: Look[]; now: Look[]; changes: SecretChange[]; crew: number; members: number; slots: number[];
  pick: Pick | null; forecast: number | null; dared: boolean; left: number; cool: number; bait: number;
  decoys: { slot: number; noticed: boolean; left: number }[];
};
export type Settings = { hunt: 30 | 45 | 60; length: keyof typeof TURNS; collection: number; bots: 'auto' | 'off'; xr: 'vr' | 'ar' };
/** Glasses that stay off a head this long before a turn starts let a phone skip that turn. Never while they are on. */
export const SKIP_MS = 60000;
export type Action = { kind: 'start' | 'again' | 'scan' | 'skip'; turn: number }
  | { kind: 'pick'; turn: number; slot: number; change: number; other?: number }
  | { kind: 'forecast'; turn: number; found: number }
  | { kind: 'accuse' | 'rattle' | 'seal'; turn: number; slot: number };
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
