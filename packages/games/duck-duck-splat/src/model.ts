/** Shared, pure: the arena, the kitchens and what they throw, the shape of a turn, the tuning table and the wire types. Server rules, every screen and the tests read this. */
import type { Vec3 } from '../../../party-xr/src/pose';
import type { XrTurnPhase } from '../../../party-xr/src/turns';

/** Wire indices: add at the end only. Five foods a kitchen, then the three gadgets the house lobs to the wearer, then the big one. */
export const KINDS = ['pie', 'tomato', 'pizza', 'baguette', 'balloon', 'bao', 'chili', 'plate', 'leek', 'prawn', 'scoop', 'cherry', 'waffle', 'sprinkles', 'jelly', 'can', 'wok', 'bell', 'cake'] as const;
export type Kind = typeof KINDS[number];
export type Gadget = 'can' | 'wok' | 'bell';
/**
 * `flight` seconds from hand to aim point, `gravity` m/s² (cartoon-light, so a lob stays under a ceiling; what has to be
 * ducked glides almost flat, like a thrown disc, so it comes in level). `rx` and `ry` are half extents across and up.
 * `shape` is how it is judged: a ball; a flat disc that has to be ducked; an upright stick that has to be leaned around; a ring
 * of pellets with a hole in the middle. `move` is what the wearer has to do about it, as the phone tells its thrower; `tell` is
 * the same from the wearer's side, for the lesson and the TV.
 */
export type Ammo = {
  label: string; move: string; tell: string; flight: number; gravity: number; rx: number; ry: number; color: string; shape: 'ball' | 'disc' | 'stick' | 'ring';
  /** Bursts on arrival and soaks a head this close: swat it. */ splash?: number;
  /** A hit burns: fan it out with a hand in time or it costs another point. */ fire?: true;
  /** What a hit pays its chef when that is not the usual two: small fast things are the harder shot. */ pay?: number;
  /** Hooks in from the side by this many metres at mid-flight. */ curve?: number;
  /** Sticks to a hand that swats it. */ sticky?: true;
};
export const AMMO: Record<Kind, Ammo> = {
  pie: { label: 'Cream pie', move: 'They lean or duck', tell: 'Lean or duck', flight: 1.35, gravity: 3, rx: .14, ry: .14, color: '#fff6e5', shape: 'ball' },
  tomato: { label: 'Tomato', move: 'Small and fast: a harder shot that pays 3', tell: 'Quick!', flight: .8, gravity: 2, rx: .1, ry: .1, color: '#ff5748', shape: 'ball', pay: 3 },
  pizza: { label: 'Spinning pizza', move: 'Too wide to lean round: they must duck', tell: 'Duck under it', flight: 1.5, gravity: .6, rx: .4, ry: .04, color: '#ffd24a', shape: 'disc' },
  baguette: { label: 'Baguette', move: 'Too tall to duck: they must lean', tell: 'Lean round it', flight: 1.5, gravity: 1.4, rx: .05, ry: .42, color: '#e0a35c', shape: 'stick' },
  balloon: { label: 'Water balloon', move: 'Bursts wide: they must swat it', tell: 'Swat it', flight: 1.9, gravity: 2.2, rx: .13, ry: .13, color: '#28c6e7', shape: 'ball', splash: .45 },
  bao: { label: 'Steamed bun', move: 'They lean or duck', tell: 'Lean or duck', flight: 1.3, gravity: 3, rx: .13, ry: .13, color: '#fff6e5', shape: 'ball' },
  chili: { label: 'Hot chili', move: 'Small and fast, pays 3, and burns until they fan it out', tell: 'Quick! Hit? Fan your face', flight: .85, gravity: 2, rx: .1, ry: .1, color: '#ff3b2e', shape: 'ball', fire: true, pay: 3 },
  plate: { label: 'Noodle plate', move: 'Too wide to lean round: they must duck', tell: 'Duck under it', flight: 1.5, gravity: .6, rx: .38, ry: .04, color: '#7fe3ff', shape: 'disc' },
  leek: { label: 'Giant leek', move: 'Too tall to duck: they must lean', tell: 'Lean round it', flight: 1.5, gravity: 1.4, rx: .05, ry: .42, color: '#9fe07a', shape: 'stick' },
  prawn: { label: 'Boomerang prawn', move: 'Hooks in from the side: aim where they will lean', tell: 'It hooks: watch the ring', flight: 1.55, gravity: 2.4, rx: .11, ry: .11, color: '#ff9a7a', shape: 'ball', curve: .55 },
  scoop: { label: 'Ice-cream scoop', move: 'They lean or duck', tell: 'Lean or duck', flight: 1.35, gravity: 3, rx: .13, ry: .13, color: '#ffc1dd', shape: 'ball' },
  cherry: { label: 'Cherry', move: 'Small and fast: a harder shot that pays 3', tell: 'Quick!', flight: .8, gravity: 2, rx: .1, ry: .1, color: '#e8203f', shape: 'ball', pay: 3 },
  waffle: { label: 'Flying waffle', move: 'Too wide to lean round: they must duck', tell: 'Duck under it', flight: 1.5, gravity: .6, rx: .38, ry: .04, color: '#f2b65a', shape: 'disc' },
  sprinkles: { label: 'Sprinkle ring', move: 'A ring with a hole: catch them in the band', tell: 'Get your head in the hole', flight: 1.6, gravity: .5, rx: .35, ry: .35, color: '#b58aff', shape: 'ring' },
  jelly: { label: 'Wobbly jelly', move: 'Slow and sticky: it gums up a hand that swats it', tell: 'Do not swat: lean', flight: 2.1, gravity: 1.8, rx: .19, ry: .19, color: '#78d955', shape: 'ball', sticky: true },
  can: { label: 'Cream cannon', move: '', tell: 'Catch it. Pinch to spray', flight: 2.4, gravity: .5, rx: .1, ry: .1, color: '#ffd24a', shape: 'ball' },
  wok: { label: 'Wok lid', move: '', tell: 'Catch it. Hold it up to block', flight: 2.4, gravity: .5, rx: .1, ry: .1, color: '#c9d3e6', shape: 'ball' },
  bell: { label: 'Service bell', move: '', tell: 'Catch it. Pinch to ring', flight: 2.4, gravity: .5, rx: .1, ry: .1, color: '#ffd24a', shape: 'ball' },
  cake: { label: 'The Big One', move: '', tell: 'Punch it away', flight: 3.2, gravity: .7, rx: .5, ry: .5, color: '#ff8ac0', shape: 'ball' },
};
/** A ring of sprinkles is a band this thick (half) around a circle of radius `AMMO.sprinkles.rx - pellet`, face on to the wearer. A head in the hole is missed by a hand's width. */
export const RING = { pellet: .05 } as const;

export const KITCHEN_IDS = ['bakery', 'noodle', 'parlour'] as const;
export type KitchenId = typeof KITCHEN_IDS[number];
/** A kitchen: where the turn is played, what flies there, what the house lobs the wearer to fight back with, and what the room charges at the end. */
export const KITCHENS: Record<KitchenId, { name: string; blurb: string; warm: Kind; menu: readonly Kind[]; gadget: Gadget; big: string; tier: string }> = {
  bakery: { name: 'The Midnight Bakery', blurb: 'The classics, and a cream cannon to spray back', warm: 'pie', menu: ['pie', 'tomato', 'pizza', 'pie', 'baguette', 'balloon', 'tomato', 'pizza', 'baguette', 'pie'], gadget: 'can', big: 'The Big One', tier: 'tiers' },
  noodle: { name: 'Neon Noodle Bar', blurb: 'Chilis that burn, prawns that hook, and a wok lid to block with', warm: 'bao', menu: ['bao', 'chili', 'plate', 'prawn', 'leek', 'bao', 'chili', 'prawn', 'plate', 'leek'], gadget: 'wok', big: 'The Big Steamer', tier: 'baskets' },
  parlour: { name: 'Sundae Service', blurb: 'Hold still for the sprinkles, never swat the jelly, and ring the bell', warm: 'scoop', menu: ['scoop', 'cherry', 'waffle', 'sprinkles', 'jelly', 'scoop', 'cherry', 'sprinkles', 'waffle', 'jelly'], gadget: 'bell', big: 'The Big Sundae', tier: 'scoops' },
};
/** Every food of a kitchen, once. */
export const foodsOf = (kitchen: KitchenId): Kind[] => [...new Set(KITCHENS[kitchen].menu)];

export const ARENA = {
  /**
   * The spot. A head further than `ring` from its axis has taken a step; eyes more than `low` under standing height are a
   * crouch and more than `high` over it a jump. Nothing needs any of them, and a dodge made that way does not count.
   */
  ring: .6, low: .45, high: .2,
  /** Chefs stand this far from the spot, on an arc centred straight ahead (−Z), `step` degrees apart. */
  radius: 3.4, step: 16,
  /** A throw leaves the hand this far in front of its chef and this high. */
  handInset: .3, handHeight: 1.32,
  /** The aim window on the vertical plane through the spot that faces a chef: sideways (never wider than this, whatever the tuning says) and height, metres. */
  aimU: .7, aimVMin: .8, aimVMax: 2.1,
  /** The head is a sphere this far behind the eyes. A hand is a sphere at the palm. */
  headRadius: .12, headBack: .07, handRadius: .1,
  /** Drawn contact minus this is a hit: the wearer's benefit of the doubt for clock error. */
  grace: .04,
  /** A miss closer than this is a close shave. */
  shave: .15,
  /** A flight whose centre is this far past the middle of the head is over: what has gone by the face cannot hit from behind. */
  past: .1,
  /** A hand that has just swatted has cream on it this long; one gummed up by a jelly, this long. A still hand is not a shield, and neither is a windmill. */
  swatRestMs: 450, stuckMs: 2600,
  /** A hand that drops out of the cameras' view mid-swing carries on where it was going for this long. */
  lostHandMs: 180,
  /** A gadget is caught by a head this close to its centre, or a hand this close. */
  catchHead: .3, catchHand: .28,
  /** Where the house lobs gadgets from, and where the big one starts. */
  house: [0, 2.55, -3.5] as Vec3, cakeFrom: [0, 1.75, -5.1] as Vec3,
  /** Chefs' flights at once (a volley is everybody at the counter instead). */
  maxFlights: 5,
  /** Seconds a flight carries on past its aim point before it is scored a miss. */
  tail: .35,
  /** A standing eye height outside this range is taken as the nearest end (a child, a tall adult); a gentle turn may be played seated. */
  standMin: 1.15, standMax: 1.9, sitMin: .95,
} as const;
/** The most people a room holds besides the glasses: see DESIGN.md "The roster". */
export const MAX_PEOPLE = 32;
/** How many chefs stand at the counter at once. More throwers than this take the counter in shifts, and the rest run the kitchen. */
export const LINE = 6;
/** Cream on the visor. Positions are tangents of the view angle (0 is straight ahead; 1 is 45° off). */
export const VISOR = {
  /** Most blobs at once: the oldest goes first. */
  max: 6,
  /** A hand wipes while it is at least this far in front of the eyes (metres). How far out it still wipes, how fast it must move and how long cream lasts are tuned. */
  near: .1,
  /** Seconds of wiping that clear one blob, and how far beyond its edge a palm still wipes it (tangent units). */
  rub: .3, reach: .22,
  /** A chili's burn: fanned out within this long or it costs another point; then it is gone whatever happens. */
  fireMs: 4000,
} as const;
/** The gadgets: how long each lasts once caught. The cannon creams a chef held in its cone for `soak` seconds; the wok lid bounces back anything that comes within `shield` of the hand that holds it. */
export const GADGET = { ms: 6500, cone: 11, soak: .3, shield: .34, ahead: .42 } as const;
/** The big one: taps for a full charge per thrower, tiers at full charge, both hands within `pair` ms. Punched, it is back over the counter in `backMs`. */
export const CAKE = { taps: 28, tiers: 4, flightMs: 3200, lingerMs: 2800, pairMs: 450, reach: .14, backMs: 650 } as const;
export const cakeRadius = (tiers: number) => .34 + .09 * tiers;
/** A throw leaves the hand this long after it is asked for: the wind-up the wearer reads. */
export const SWING_MS = 280;
/** A volley is called this long before everyone fires together. */
export const VOLLEY_MS = 3000;
/** A new shift is called this long before it takes the counter, and nobody throws for `lull` after it has. */
export const SHIFT = { callMs: 3000, lullMs: 1400 } as const;
/** A chef who has been creamed wipes their own screen; nobody is locked out longer than this. */
export const CREAMED = { minMs: 500, maxMs: 9000, botMs: 2400 } as const;
export const POINTS = {
  hit: 2, soak: 1, volley: 1,
  /** A chef's special is one more for the first of its three to land; a golden item is two more, for whoever comes out of it better. */
  special: 1, golden: 2,
  /** Whoever ordered the food from the kitchen, when it lands. */
  assist: 1,
  /** A jelly stuck to a swatting hand, and a chili left to burn. */
  stuck: 1, burn: 1,
  /** The wearer: something swatted or blocked back at its thrower, a balloon popped clear, a chef hosed with the cannon (once each per cannon), the bell rung. */
  back: 1, pop: 1, spray: 1, bell: 2,
  /** The big one, plus one a tier: each thrower who helped charge it if it lands; the wearer if they punch it away. */
  cakeLand: 1, cakePunch: 3,
} as const;
/** Splats a chef needs for a special: their next throw is three at once. */
export const STARS = 3;
/** The latency policy, in milliseconds. See DESIGN.md "Deciding a hit fairly". */
export const NET = { waitMs: 250, trustMs: 250, staleMs: 400, historyMs: 1000, stepMs: 8 } as const;

/**
 * Every number that depends on real hands, heads and optics, with what to watch for and which way to turn it. `side` says who
 * uses it: the rules, or the glasses' own drawing. Nothing here can break the safety envelope: the limits are part of it.
 */
export const TUNE_SPEC = {
  swatSpeed: { def: .7, min: .3, max: 1.5, step: .05, unit: 'm/s', side: 'rules', label: 'Swat speed', turn: 'Real swats are ignored: down. A hand that is only resting or drifting swats: up. Or use Measure my swat.' },
  swatReach: { def: 4, min: 0, max: 14, step: 1, unit: 'cm', side: 'rules', label: 'Swat grace', turn: 'The hand plainly reached the food and it still hit: up. Food bounces off a hand that was nowhere near: down.' },
  wipeFar: { def: 50, min: 30, max: 70, step: 5, unit: 'cm', side: 'rules', label: 'Wipe distance', turn: 'Cream only wipes with the hand almost on the glasses: up. A swat at arm’s length wipes it: down.' },
  wipeSpeed: { def: .25, min: .1, max: .6, step: .05, unit: 'm/s', side: 'rules', label: 'Wipe speed', turn: 'Wiping takes frantic waving: down. Cream vanishes when a hand merely drifts by: up.' },
  punchSpeed: { def: .5, min: .2, max: 1.2, step: .05, unit: 'm/s', side: 'rules', label: 'Punch speed', turn: 'A real two-handed shove does not send the big one back: down. It flies back when the hands were only held up: up.' },
  aimWide: { def: 70, min: 35, max: 70, step: 5, unit: 'cm', side: 'rules', label: 'Aim window', turn: 'Dodging the widest throws feels like a lunge or a step: down. It never goes above 70.' },
  bob: { def: 10, min: 4, max: 14, step: 1, unit: 'cm', side: 'rules', label: 'Duck depth', turn: 'How far under the eyes the lowest pizza comes; clearing it is a bob of this plus 15 cm. Ducking feels deep or wobbly: down. A nod clears everything: up. It never goes above 14.' },
  pace: { def: 100, min: 80, max: 160, step: 5, unit: '%', side: 'rules', label: 'Flight time', turn: 'Food arrives before it can be read through the glasses: up. Everything is easy to dodge: down.' },
  drip: { def: 16, min: 6, max: 20, step: 1, unit: 's', side: 'rules', label: 'Cream drip time', turn: 'Cream that cannot be wiped (no hand seen) stays too long: down. It never goes above 20.' },
  cream: { def: 100, min: 40, max: 140, step: 10, unit: '%', side: 'glasses', label: 'Cream size', turn: 'One splat hides the whole display: down. A splat is hardly noticed: up.' },
  arrow: { def: 80, min: 40, max: 95, step: 5, unit: '%', side: 'glasses', label: 'Arrow placement', turn: 'The warning arrows are cut off at the edge of the display: down. They sit on top of the chefs: up.' },
  sign: { def: 235, min: 150, max: 300, step: 5, unit: 'cm', side: 'glasses', label: 'Sign height', turn: 'The clock over the chefs is above the top of the display: down. It hides their wind-ups: up.' },
  banner: { def: -8, min: -40, max: 20, step: 2, unit: 'cm', side: 'glasses', label: 'Banner height', turn: 'The one-line calls are below the bottom of the display: up. They cover the food coming at you: down.' },
} as const satisfies Record<string, { def: number; min: number; max: number; step: number; unit: string; side: 'rules' | 'glasses'; label: string; turn: string }>;
export type TuneKey = keyof typeof TUNE_SPEC;
export type Tune = Record<TuneKey, number>;
export const TUNE_KEYS = Object.keys(TUNE_SPEC) as TuneKey[];
/** A tuned number, snapped to its step and held inside its limits. */
export const snapTune = (key: TuneKey, value: number) => { const { min, max, step, def } = TUNE_SPEC[key]; return Number.isFinite(value) ? Math.round(Math.max(min, Math.min(max, Math.round((value - min) / step) * step + min)) * 1000) / 1000 : def; };
/** The whole table: the defaults with `changes` laid over them. */
export const tuned = (changes: Partial<Tune> = {}): Tune => Object.fromEntries(TUNE_KEYS.map(key => [key, changes[key] === undefined ? TUNE_SPEC[key].def : snapTune(key, changes[key]!)])) as Tune;

export type Settings = {
  length: 'full' | 'quick';
  /** Where the turns are played: a different kitchen each turn, or always the same one. */
  kitchen: 'tour' | KitchenId;
  /** House rules: rush hour has no warm-up and reloads faster; golden hour deals a golden item now and then. */
  rule: 'classic' | 'rush' | 'golden';
  /** Most people who wear the glasses in one evening; 0 is everyone. */
  wearers: 0 | 4 | 8;
  bots: 'auto' | 'none'; world: 'ar' | 'vr';
  /** Everyone plays gentle turns: nothing to duck, slower food, seated is fine. A wearer can also choose it for their own turn. */
  gentle: boolean;
  /** A first-time wearer is taught to dodge, wipe, swat and punch before their clock starts. */
  lesson: boolean;
  music: boolean;
  /** The evening's starting values for the tuning table; only what differs from the defaults. */
  tune: Partial<Tune>;
};
export const DEFAULT_SETTINGS: Settings = { length: 'full', kitchen: 'tour', rule: 'classic', wearers: 8, bots: 'auto', world: 'ar', gentle: false, lesson: true, music: true, tune: {} };
/**
 * The shape of a turn, in milliseconds of play: the kitchen's plain food only until `warm`, everything until `frenzy`, then
 * the room charges the big one for `charge`. Volleys fire at `volleys`; the house lobs the gadget at `gadget`. The wearer starts
 * the turn with `clean` spotless points, and each splat taken costs one of them.
 */
export type Plan = { warm: number; frenzy: number; charge: number; volleys: readonly number[]; gadget: number; reload: readonly [number, number]; clean: number };
export const PLAN: Record<Settings['length'], Plan> = {
  full: { warm: 12000, frenzy: 50000, charge: 8000, volleys: [22000, 42000], gadget: 30000, reload: [2200, 1400], clean: 12 },
  quick: { warm: 5000, frenzy: 21000, charge: 5000, volleys: [17000], gadget: 7000, reload: [2000, 1300], clean: 6 },
};
export function planOf(settings: Pick<Settings, 'length' | 'rule'>): Plan {
  const plan = PLAN[settings.length]; if (settings.rule !== 'rush') return plan;
  // Rush hour loses the warm-up but always leaves room for six full or three quick shifts.
  const full = settings.length === 'full';
  return { ...plan, warm: 0, frenzy: full ? 42000 : 21000, volleys: full ? [10000, 22000, 34000] : [7000, 16500], gadget: Math.round(plan.gadget * .6), reload: [plan.reload[1] * .85, plan.reload[1] * .85] };
}
export const turnMsOf = (settings: Pick<Settings, 'length' | 'rule'>) => planOf(settings).frenzy + planOf(settings).charge + CAKE.flightMs + CAKE.lingerMs;
/** The lesson is off the clock, and never longer than this. */
export const LESSON_MAX_MS = 30000;
export const LESSON_STEPS = ['lean', 'wipe', 'swat', 'punch'] as const;
/** Calibrating a swat: this many measured swats (out of at most `lobs` practice pies), and the threshold is this share of the middle one's peak speed. */
export const CALIB = { want: 5, lobs: 9, share: .4 } as const;
export type LessonStep = typeof LESSON_STEPS[number];
/** With fewer throwers than this, computer chefs make up the number (setting `bots: 'auto'`). */
export const MIN_THROWERS = 3;
/** The room throws about as much however big it is: reloads stretch once there are more than three at the counter. */
export const reloadScale = (line: number) => Math.max(1, line / MIN_THROWERS);
/** How far the counter moves on at a shift change: with a few too many chefs only those few swap, and everybody else stays where they are. */
export const shiftStep = (throwers: number) => Math.min(LINE, Math.max(0, throwers - LINE));
/** How many shifts take the counter in one turn: one if everybody fits, otherwise enough for everybody to have had a go, but never shorter than seven seconds each. */
export const shiftsOf = (throwers: number, frenzyMs: number) => throwers <= LINE ? 1 : Math.max(2, Math.min(Math.ceil(throwers / shiftStep(throwers)), Math.floor(frenzyMs / 7000)));
/** Who is at the counter in shift `shift`, by position in the turn's list of throwers: the list is walked round, and the walk carries on from turn to turn, so everybody gets the same share. */
export const lineOf = (throwers: number, shift: number, rota = 0): number[] => throwers <= LINE ? Array.from({ length: throwers }, (_, i) => i) : Array.from({ length: LINE }, (_, slot) => (rota + shift * shiftStep(throwers) + slot) % throwers);
export type Stage = 'lesson' | 'warm' | 'frenzy' | 'charge' | 'cake' | 'over';

/** Chef headings in degrees for `count` at the counter: 0 is straight ahead of the wearer, positive to the wearer's right. Six span ±40°. */
export function placeAngles(count: number): number[] { return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * ARENA.step); }
export type Place = { /** Floor position. */ at: Vec3; /** The hand a flight leaves from. */ hand: Vec3; /** The chef's right, a unit vector: `u` runs along it. */ right: Vec3; /** Degrees. */ angle: number };
export function place(angle: number): Place {
  const a = angle * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a), r = ARENA.radius, l = r - ARENA.handInset;
  return { at: [sin * r, 0, -cos * r], hand: [sin * l, ARENA.handHeight, -cos * l], right: [-cos, 0, -sin], angle };
}
/**
 * A chef's special is three at once, spread so that it asks for more of the same dodge and never a different or a bigger one:
 * round things come as a column (it cannot be bobbed under, and is leaned out of exactly as one is), sticks side by side (a
 * slightly longer lean), and what must be ducked or threaded comes one after another (stay down, or stay put, a moment longer).
 * `u` and `v` are the spacing in metres, `ms` the gap in time.
 */
export const fanOf = (kind: Kind): { u: number; v: number; ms: number } => AMMO[kind].shape === 'stick' ? { u: .17, v: 0, ms: 0 } : AMMO[kind].shape === 'ball' ? { u: 0, v: .25, ms: 0 } : { u: 0, v: 0, ms: 260 };
/** What a turn asks of this wearer: their standing eye height, how wide the aim window is, how far under the eyes a disc may come, and whether the turn is gentle. */
export type Reach = { stand: number; wide: number; bob: number; gentle: boolean };
export const REACH: Reach = { stand: 1.6, wide: ARENA.aimU, bob: .1, gentle: false };
/**
 * The legal aim for a kind. Nothing is aimed further from the spot's axis than the window, or below 0.8 m. What must be
 * ducked is never so low that ducking under it is deep; what must be leaned around is never so high or low that its end
 * misses a standing head; a ring is centred where a head can stand in its hole.
 */
export function clampAim(kind: Kind, u: number, v: number, reach: Reach = REACH, special = false): [number, number] {
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n)), { shape, rx } = AMMO[kind], stand = reach.stand, fan = special ? fanOf(kind) : { u: 0, v: 0 };
  const wide = Math.max(0, Math.min(ARENA.aimU, reach.wide) - (shape === 'ring' ? rx - .1 : 0) - fan.u);
  const [lo, hi] = shape === 'disc' ? [stand - Math.min(.14, reach.bob), stand + .3] : shape === 'stick' ? [stand - .3, stand + .1] : shape === 'ring' ? [stand - .12, stand + .12] : [ARENA.aimVMin + fan.v, ARENA.aimVMax - fan.v];
  return [clamp(u, -wide, wide), clamp(v, Math.max(ARENA.aimVMin, lo), Math.min(ARENA.aimVMax, Math.max(hi, ARENA.aimVMin)))];
}
/** The point a chef at `from` aims at. */
export const aimPoint = (from: Place, u: number, v: number): Vec3 => [from.right[0] * u, v, from.right[2] * u];
/** A world point as a chef's `(u, v)`: where the wearer's head is on that phone's aim window. */
export const aimOf = (from: Place, point: Vec3): [number, number] => [from.right[0] * point[0] + from.right[2] * point[2], point[1]];

/** `by` values that are not a roster index. */
export const HOUSE = -1, WEARER = -2;
/** A flight is fully described by its launch: everything after is `flight.ts`. Times are server milliseconds. */
export type Shot = {
  id: number; kind: Kind;
  /** Roster index of the thrower, HOUSE, or WEARER for something sent back. */
  by: number;
  t0: number; from: Vec3; to: Vec3;
  /** Milliseconds from `from` to `to`. */
  ms: number;
  /** Part of a volley. */
  v?: 1;
  /** Sent back: the roster index it is flying at. */
  at?: number;
  /** The big one's tiers. */
  tiers?: number;
  /** Golden. */
  g?: 1;
  /** One of a chef's special: the id of the first of the three. */
  s?: number;
  /** Ordered from the kitchen by this roster index. */
  o?: number;
  /** Practice: the lesson's, or a swat being calibrated. Scores nothing. */
  l?: 1;
};
export type Verdict =
  /** The wearer was hit, soaked by a balloon, or buried by the big one. */
  | 'hit' | 'soak' | 'land'
  /** The wearer got away with it. */
  | 'shave' | 'dodge' | 'wide'
  /** The wearer got away from it by leaving the spot, crouching or jumping: it counts as landed, without the cream. */
  | 'out'
  /** The wearer hit back: sent it at its thrower, popped a balloon clear, punched the big one away, caught the gadget. */
  | 'back' | 'pop' | 'punch' | 'caught'
  /** Something sent back reached its thrower. */
  | 'creamed'
  /** A jelly stuck to the hand that swatted it; a chili nobody fanned out. */
  | 'stuck' | 'burn'
  | 'lost' | 'void';
/** One decided flight. `at` is the instant it describes; `p` is where the flight was then, relative to the eyes, in the head's own axes (right, up, back). */
export type Result = { id: number; kind: Kind; by: number; verdict: Verdict; at: number; p: Vec3; /** Points to the thrower and to the wearer. */ thrower: number; wearer: number; v?: 1; g?: 1; s?: number; l?: 1; /** Who a `creamed` verdict landed on. */ on?: number; /** Who ordered it from the kitchen, when that paid. */ o?: number };
export type Person = { id: string; name: string; color: string; bot?: true };
/** Computer chefs appear during play but never take a place on the podium. */
export function standings(roster: Person[], scores: number[], everyone = false) {
  const rows = roster.map((person, index) => ({ person, index, score: scores[index] ?? 0, rank: 0 }))
    .filter(row => everyone || !row.person.bot).sort((a, b) => b.score - a.score);
  let people = 0, previous: typeof rows[number] | undefined;
  for (const row of rows) {
    if (row.person.bot) continue;
    people++;
    row.rank = row.score === previous?.score ? previous.rank : people;
    previous = row;
  }
  return rows;
}

export function winnerLine(rows: ReturnType<typeof standings>) {
  if (rows.length < 2) return `${rows[0]?.score ?? 0} points`;
  const winners = rows.filter(row => row.rank === 1).map(row => row.person.name);
  if (winners.length === 1) return `${winners[0]} wins!`;
  const names = winners.join(', ');
  return winners.length < 4 && names.length <= 24 ? `${names} tie!` : `${winners.length} people tie!`;
}
export type Tally = { /** Splats taken. */ taken: number; /** Close shaves. */ shaves: number; /** Sent back. */ backs: number; /** Chefs creamed, by a swat or a gadget. */ creamed: number; /** 1 punched, −1 buried, 0 not yet. */ cake: number };
/** The moment of the turn worth seeing again. */
export type Replay = { at: number; id: number; verdict: Verdict; kind: Kind; by: number };
/**
 * A few seconds of a turn, kept so any screen can show it again: the wearer's packed poses with their offsets from `t0`
 * (milliseconds), what was in the air, and how it ended. The recap replays the turn's, the finale the evening's best.
 */
export type Clip = { turn: number; wearer: number; kitchen: KitchenId; stand: number; replay: Replay; t0: number; t1: number; poses: number[][]; shots: Shot[]; results: Result[]; /** When the turn went live, and every splat of it (as `View.marks`): the avatar is as messy as it was. */ live: number; marks: number[]; line: number[] };
export const AWARD_IDS = ['chef', 'sharp', 'spotless', 'magnet', 'slugger', 'medicine', 'boss', 'sous', 'butter'] as const;
export type AwardId = typeof AWARD_IDS[number];
export const AWARDS: Record<AwardId, { title: string; line(count: number): string }> = {
  chef: { title: 'Head Chef', line: n => `${n} splats landed` },
  sharp: { title: 'Sharpshooter', line: n => `${n}% of throws on target` },
  spotless: { title: 'Spotless', line: n => n ? `only ${n} ${n === 1 ? 'splat' : 'splats'} taken in the glasses` : 'not one splat taken in the glasses' },
  magnet: { title: 'Cream Magnet', line: n => `wore ${n} splats in one turn` },
  slugger: { title: 'Slugger', line: n => `${n} sent straight back` },
  medicine: { title: 'Own Medicine', line: n => `creamed ${n} times by their own food` },
  boss: { title: 'Cake Boss', line: n => `${n} taps on the big one` },
  sous: { title: 'Sous of the Night', line: n => `${n} orders that found their mark` },
  butter: { title: 'Butterfingers', line: n => `${n} throws at nobody at all` },
};
/** The end of the evening: the best moments again, then who earned what. */
export type Show = { clips: Clip[]; awards: { id: AwardId; who: number; count: number }[]; /** Evening out an evening in which not everybody wore the glasses: above zero, credited to everyone who never did; below, its size to everyone who did (0: everybody wore them, or it came out even). */ house: number };
/** How the finale's time is spent, in milliseconds from its start: a title, each clip, each award, then the scores. */
export const SHOW = { titleMs: 2600, clipMs: 7800, awardMs: 3600, scoresMs: 26000 } as const;
export const showMs = (show: Pick<Show, 'clips' | 'awards'> | null) => show ? (show.clips.length ? SHOW.titleMs + show.clips.length * SHOW.clipMs : 0) + show.awards.length * SHOW.awardMs : 0;
/** What the finale is showing `ms` after it began. */
export function showAt(show: Show | null, ms: number): { part: 'title' } | { part: 'clip'; index: number; ms: number } | { part: 'award'; index: number; ms: number } | { part: 'scores' } {
  if (!show) return { part: 'scores' };
  if (show.clips.length) { if (ms < SHOW.titleMs) return { part: 'title' }; ms -= SHOW.titleMs; if (ms < show.clips.length * SHOW.clipMs) return { part: 'clip', index: Math.floor(ms / SHOW.clipMs), ms: ms % SHOW.clipMs }; ms -= show.clips.length * SHOW.clipMs; }
  return ms < show.awards.length * SHOW.awardMs ? { part: 'award', index: Math.floor(ms / SHOW.awardMs), ms: ms % SHOW.awardMs } : { part: 'scores' };
}
export type Base = {
  /** People first (phone seats, or the headset seat itself when it plays alone), then computer chefs. */
  roster: Person[];
  /** Roster indices of everyone throwing this turn. */
  throwers: number[];
  /** Who is at the counter now, left to right as the wearer sees them, and who takes it at the next shift ([] when there is none). */
  line: number[]; next: number[];
  /** Roster index of who wears the glasses this turn, or −1 in the finale. */
  wearer: number;
  /** Wearing order as roster indices. */
  order: number[];
  length: Settings['length']; rule: Settings['rule']; kitchen: KitchenId; music: boolean;
  /** A personal gentle turn can be switched off. A room-wide one cannot. */
  gentle: boolean; gentleForAll?: true; teach: boolean;
  /** The glasses' own seat id, so that seat knows it is the device. */
  headset: string;
  tune: Tune;
  /** The turn's best moment, from the recap on. */
  clip: Clip | null;
  /** The evening's show, in the finale. */
  show: Show | null;
};
/** Per chef, by roster index: only `creamedAt` means anything for somebody who is not at the counter. */
export const TH = { readyAt: 0, kind: 1, next: 2, windAt: 3, u: 4, v: 5, fireAt: 6, creamedAt: 7, flags: 8, from: 9 } as const;
/** Tray status (gold, special ready, special held back), current traffic, and the result of release KT.n. */
export const FLAG = { gold: 1, special: 2, saved: 4, full: 8, refused: 16, crowded: 32, swap: 64, nextGold: 128 } as const;
/** Per person, by roster index, six numbers each in `View.kt`. */
export const KT = { cards: 0, order: 1, with: 2, n: 3, pumps: 4, stars: 5, size: 6 } as const;
export const packCards = (cards: readonly Kind[]) => cards.reduce((sum, kind, i) => sum + (KINDS.indexOf(kind) + 1) * 32 ** i, 0);
export const unpackCards = (packed: number): Kind[] => [0, 1, 2].map(i => KINDS[Math.floor(packed / 32 ** i) % 32 - 1]).filter(Boolean);
export const readyCountdown = (view: View, now: number) => view.autoStartAt ? ` · Starts in ${Math.max(1, Math.ceil((view.autoStartAt - now) / 1000))}s` : '';
export type View = {
  rev: number; base: Base;
  /** Game-owned turn id; every action carries it. */
  turn: number; phase: XrTurnPhase; phaseAt: number;
  /** Milliseconds of play left in this part of the turn, and which part it is. */
  left: number; stage: Stage;
  /** The wearer's latest pose (party-xr packed form) and its server-clock stamp; null while the glasses are silent. */
  pose: number[] | null; poseAt: number;
  /** The wearer's standing eye height, measured as the turn starts. */
  stand: number;
  /**
   * Per roster index, see `TH`: server time the next throw is allowed, the loaded kind and the one after (indices into
   * KINDS), when the wind-up began (0: arm down), where it is aimed (mm), when the throw leaves the hand (0: not yet), when
   * they were creamed (0: clean), flags, and who ordered the item in hand (−1: the house).
   */
  th: number[][];
  /**
   * Per roster index, see `KT`: the three foods on offer to order (packed), the kind ordered (index + 1; 0: nothing), who has
   * it (−1: on the pass, −2: in the air, else the chef's roster index), the count of this phone's throws the server has seen,
   * their taps on the big one, and their stars toward a special.
   */
  kt: number[];
  /** Per roster index: splats landed this evening (a chef's rank). */
  hits: number[];
  shots: Shot[];
  /** The last few verdicts, oldest first. */
  results: Result[];
  /** Cream on the visor, seven numbers a blob: id, x, y, rx, ry (thousandths of a tangent), what is left of it (0–100), KINDS index. */
  cream: number[];
  /** Server time a chili's burn runs out (0: nothing is burning). */
  fire: number;
  /** Every splat the wearer has taken this turn, four numbers each: KINDS index, where on the head it struck (right and up, hundredths of the head's radius, −100…100; 127 127 is the whole cake) and tenths of a second into the turn. */
  marks: number[];
  /** The wearer's spotless points left this turn. */
  clean: number;
  /** Server time everyone fires together, or 0. Server time the next shift takes the counter, or 0. */
  volleyAt: number; shiftAt: number;
  /** The gadget in the wearer's hands: KINDS index (−1: none), server time it runs out, the roster index being sprayed (−1: nobody), and which hand holds it (0: neither tracked, 1 left, 2 right). */
  gadget: [number, number, number, number];
  /** Each hand gummed up until this server time (left, right). */
  stuck: [number, number];
  /** The big one: charge 0–100, tiers, and the server time it launches (0: not this stage). */
  cake: [number, number, number];
  /** The lesson: the step being taught (index into LESSON_STEPS, 4 when done), a bit per step passed, and tries at this step. Null when there is none. */
  lesson: [number, number, number] | null;
  /** A swat being calibrated: swats measured so far, how many are wanted, and the speed found (mm/s; 0 until it is done). Null when there is none. */
  calib: [number, number, number] | null;
  /** Per roster index: total score, and this turn's part of it. */
  scores: number[]; turnScores: number[];
  tally: Tally;
  /** From this server time anyone may skip a named wearer who has not started; 0 when there is nobody to skip to. */
  skipAt: number;
  /** Omitted while learning the controls alone, tuning, or calibrating. */
  autoStartAt?: number;
  /** Roster index at the recap, after skipping absent phones. */
  nextWearer?: number;
};
export type HeadInput = { k: 'h'; /** The headset's estimate of the server clock when this pose was sampled. */ t: number; /** party-xr packed pose. */ p: number[]; /** The wearer has a panel open or is pointing at a button: a pinch now is not "go", and the turn does not start itself. */ b?: 1 };
/**
 * A phone's whole state, held: counters instead of actions, because an evening is one platform round and a keen thrower would
 * run out of reliable actions. `n` counts throws and `f` is where throw `n` was aimed; `m` counts taps on the big one; `w`
 * counts wipes of a creamed screen; `s` counts swaps of the two items on the tray; `o` counts orders from the kitchen and `c`
 * is the card order `o` took; `a` is the aim while a finger is down.
 */
export type PhoneInput = { k: 'p'; n: number; f: [number, number]; m: number; w: number; s: number; o: number; c: number; a?: [number, number] };
export type Input = HeadInput | PhoneInput | { k: 'n' };
export type Action =
  | { type: 'start' | 'again' | 'skip' | 'gentle' | 'calibrate' | 'taught'; turn: number }
  /** One number of the tuning table; `key: 'reset'` puts every one back. */
  | { type: 'tune'; turn: number; key: TuneKey | 'reset'; value: number };
