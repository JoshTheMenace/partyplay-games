/**
 * The authoritative game: the wearer's stamped head history, flights and their verdicts, cream on the visor and on the
 * chefs, the shape of a turn (lesson, warm-up, frenzy with volleys, shifts at the counter, the kitchen's gadget, the big one),
 * scores, the tuning table and the turn director's events. Pure state plus functions; `server.ts` adapts it to GameRules.
 */
import { createXrRotationStore, offerXrTurn, type XrRotation } from '../../../party-xr/src/rotation.server';
import type { Outcome, RoundContext } from '../../../party-contract/src/index';
import { PoseHistory, XR_TURN_DEFAULTS, computerPlayers, createXrTurns, finishXrTurn, forward, restartXrTurns, rotate, skipXrTurn, splitXrSeats, startXrTurn, stepXrTurns, unpackPose, xrNextWearer, xrRemainingMs, xrTurnOrder, xrWearer, type Quat, type Vec3, type XrPose, type XrTurnConfig, type XrTurnPhase, type XrTurns } from '../../../party-xr/src/index';
import { botStep, botTaps, botVolley, newBot, type Bot } from './bot';
import { HEAD_PAD, clearance, closestPass, goneBy, shotAt, shotEnds } from './flight';
import { AMMO, ARENA, CAKE, CALIB, CREAMED, FLAG, GADGET, HOUSE, KINDS, KITCHENS, KITCHEN_IDS, LESSON_MAX_MS, LESSON_STEPS, LINE, MIN_THROWERS, NET, POINTS, SHIFT, SHOW, STARS, SWING_MS, TUNE_SPEC, VISOR, VOLLEY_MS, WEARER, aimOf, aimPoint, clampAim, fanOf, foodsOf, lineOf, packCards, place, placeAngles, planOf, reloadScale, shiftStep, shiftsOf, showMs, snapTune, standings, tuned, turnMsOf, type Action, type Base, type Clip, type Gadget, type Input, type Kind, type KitchenId, type Person, type PhoneInput, type Reach, type Replay, type Result, type Settings, type Shot, type Show, type Stage, type Tally, type Tune, type Verdict, type View } from './model';
import { CLIP, awardsOf, bestClips, cutClip, houseCredit, median, newStat, newTape, tapePose, type Stat, type Tape } from './show.server';
import { coverage, drip, dripRate, packBlobs, splat, wipe, type Blob } from './visor';

type Side = 'left' | 'right';
const SIDES: readonly Side[] = ['left', 'right'];
/** The wearer at one instant, in the stage frame: eyes, the head sphere's centre, rotation, hands (palms where the device reports them, else index fingertips) and the pinch. */
type Moment = { eye: Vec3; q: Quat; head: Vec3; left?: Vec3; right?: Vec3; ray: { o: Vec3; d: Vec3 }; select: boolean; selects: number };
type Flight = Shot & { /** Instants up to here have been decided. */ checked: number; /** Server time the flight is over. */ ends: number; /** Closest it has come to touching the head. */ near: number; /** It would have hit a head that stood still. */ threat: boolean };
type Moment1 = Replay & { rate: number; clip: Clip | null };
/** Something on a tray: golden, or ordered from the kitchen by a roster index. */
type Item = { kind: Kind; g?: 1; o?: number };
type Chef = {
  readyAt: number; tray: Item[]; deck: Kind[];
  /** The phone's counters as last seen (−1: not heard from yet): throws, taps on the big one, wipes, swaps, orders. */
  n: number; m: number; w: number; s: number; o: number;
  aim: [number, number] | null; windAt: number;
  /** A throw on its way out of the hand. */
  fire: { at: number; u: number; v: number; volley: boolean; special: boolean } | null;
  creamedAt: number; wiped: boolean; refusal: number; pumps: number; credit: number; soak: number; bot: Bot | null;
  /** Already hosed by the cream cannon the wearer is holding: doing it again is funny, but scores nothing. */
  hosed: boolean;
  /** Splats landed toward a special, and the three foods on offer while in the kitchen. */
  stars: number; cards: Kind[]; stat: Stat;
};
export type State = {
  settings: Settings; random: number; now: number;
  headset: string; roster: Person[]; people: number; connected: Set<string>;
  turns: XrTurns; config: XrTurnConfig; phase: XrTurnPhase;
  rev: number; throwers: number[]; wearer: number;
  /** When this turn's wearer was named. */
  namedAt: number;
  /** Everybody, in wearing order: an evening takes as many from the front as the settings allow, then the queue moves round. */
  rotation: XrRotation; turnNo: number; kitchen: KitchenId;
  gentle: boolean; gentleBy: Set<number>; taught: Set<number>; wore: Set<number>; tune: Tune;
  packed: number[] | null; lastInput: Input | null; presence: { worn: boolean; selects: number } | null; busy: boolean;
  /** A second of stamped poses: flights are judged against where the head was, not where it was last heard. */
  history: PoseHistory;
  /** Each hand when the cameras last saw it, and how it was moving: a hand lost mid-swing carries on for a moment. */
  seen: Partial<Record<Side, { t: number; p: Vec3; v: Vec3 }>>; handsSeen: boolean;
  flights: Flight[]; nextId: number; results: Result[];
  th: Chef[];
  /** Who is at the counter, who is next, which shift this is, the play times the later ones begin, and where the walk through the throwers has got to. */
  line: number[]; next: number[]; shift: number; shiftTimes: number[]; shiftAt: number; rota: number;
  /** Orders from the kitchen waiting for a chef, oldest first. */
  pass: { kind: Kind; by: number }[];
  scores: number[]; turnScores: number[]; tally: Tally;
  stage: Stage; stand: number; liveAt: number;
  /** Live time the lesson took: the turn's own clock starts after it. */
  lessonMs: number;
  lesson: { step: number; passed: number; tries: number; at: number; since: number; id: number } | null;
  calib: { got: number[]; lobs: number; at: number; id: number; peak: number; speed: number; doneAt: number } | null;
  cream: Blob[]; marks: number[]; clean: number;
  /** A chili that is still burning, and who threw it. */
  fire: { until: number; by: number } | null;
  /** Each hand in the head's own axes when it was last heard, for wiping. */
  palms: Partial<Record<Side, { p: Vec3; t: number }>>;
  /** Play times at which a volley is still owed, and the server time of the one that has been called. */
  volleys: number[]; volleyAt: number;
  gadgetDue: boolean; gadget: { kind: Gadget; until: number; side: Side | null; selects: number } | null; spray: number;
  cake: { charge: number; tiers: number; id: number; finishAt: number };
  /** When each hand last moved fast, last landed on the big one, last swatted, and until when it is gummed up; the pinch count as the big one came into reach. */
  thrust: Record<Side, number>; punch: Record<Side, number>; swatAt: Record<Side, number>; stuck: Record<Side, number>; cakeSelects: number | null;
  /** The turn's best moment, and its best that is not the big one (the show wants both): each is cut from the tape once the moment has played out. */
  best: Moment1 | null; side: Moment1 | null;
  tape: Tape; clips: (Clip & { rate: number })[]; show: Show | null;
  /** Each turn's wearer score, and the mean of the people who threw in it: what the house credit is worked out from. */
  pots: number[]; shares: number[];
};
const emptyTally = (): Tally => ({ taken: 0, shaves: 0, backs: 0, creamed: 0, cake: 0 }), never = (): Record<Side, number> => ({ left: -1e9, right: -1e9 });
/** How long the room waits for a named wearer before anyone may skip them. */
export const SKIP_AFTER_MS = 12000;
export const random = (state: { random: number }) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const round3 = (v: Vec3) => v.map(n => Math.round(n * 1000) / 1000) as Vec3;
const newChef = (bot: Bot | null): Chef => ({ readyAt: 0, tray: [], deck: [], n: 0, m: 0, w: 0, s: 0, o: 0, aim: null, windAt: 0, fire: null, creamedAt: 0, wiped: false, refusal: 0, pumps: 0, credit: 0, soak: 0, bot, hosed: false, stars: 0, cards: [], stat: newStat() });
const rotations = createXrRotationStore();
function evening({ rotation, connected, settings }: Pick<State, 'rotation' | 'connected' | 'settings'>) {
  const available = rotation.order.filter(id => connected.has(id));
  return (available.length ? available : rotation.order).slice(0, settings.wearers || rotation.order.length);
}

export function createState(ctx: RoundContext, settings: Settings): State {
  // The contract test creates rounds with no lobby choices: then the first seat stands for the glasses.
  const split = splitXrSeats(ctx.players), headset = split.headset ?? ctx.players[0], people = ctx.players.filter(player => player.id !== headset.id);
  const seated: Person[] = (people.length ? people : [headset]).map(({ id, name, color }) => ({ id, name, color }));
  // Each turn one person wears, so the most chefs any turn has is everyone else.
  const bots = settings.bots === 'auto' ? computerPlayers(Math.max(0, MIN_THROWERS - Math.max(0, people.length - 1))) : [];
  const roster: Person[] = [...seated, ...bots.map(({ id, name, color }) => ({ id, name, color, bot: true as const }))];
  const rotation = rotations.start(ctx, xrTurnOrder(seated.map(person => person.id), ctx.seed)), connected = new Set(ctx.players.map(player => player.id));
  const state: State = {
    settings, random: ctx.seed >>> 0 || 1, now: ctx.nowMs, headset: headset.id, roster, people: seated.length, connected,
    turns: createXrTurns(evening({ rotation, connected, settings }), ctx.nowMs), phase: 'handoff',
    // The turn ends itself when the big one has landed; the director's own clock is only the backstop, and leaves room for a lesson.
    config: { ...XR_TURN_DEFAULTS, turnMs: turnMsOf(settings) + LESSON_MAX_MS + 1500, recapMs: 12000, finaleMs: SHOW.scoresMs, readyMs: seated.length > 1 ? XR_TURN_DEFAULTS.readyMs : 0, graceMs: 1500, abandonMs: 90000 },
    rev: 0, throwers: [], wearer: -1, namedAt: ctx.nowMs, rotation, turnNo: 0, kitchen: 'bakery', gentle: false, gentleBy: new Set(), taught: new Set(), wore: new Set(), tune: tuned(settings.tune),
    packed: null, lastInput: null, presence: null, busy: false, history: new PoseHistory(NET.historyMs, NET.trustMs), seen: {}, handsSeen: false, flights: [], nextId: 1, results: [],
    th: roster.map((person, index) => newChef(person.bot ? newBot(index - seated.length) : null)), line: [], next: [], shift: 0, shiftTimes: [], shiftAt: 0, rota: 0, pass: [],
    scores: roster.map(() => 0), turnScores: roster.map(() => 0), tally: emptyTally(), stage: 'warm', stand: 1.6, liveAt: 0, lessonMs: 0, lesson: null, calib: null, cream: [], marks: [], clean: 0, fire: null, palms: {},
    volleys: [], volleyAt: 0, gadgetDue: false, gadget: null, spray: -1, cake: { charge: 0, tiers: 1, id: 0, finishAt: 0 }, thrust: never(), punch: never(), swatAt: never(), stuck: never(), cakeSelects: null, best: null, side: null,
    tape: newTape(), clips: [], show: null, pots: [], shares: [],
  };
  seatTurn(state); return state;
}
const present = (state: Pick<State, 'roster' | 'connected'>, index: number) => !!state.roster[index].bot || state.connected.has(state.roster[index].id);
/** The next shift starts at a room seat. Its position in the shorter list changes when the glasses move. */
export function counterPlan(pool: number[], shift: number, resumeAt: number) {
  const start = Math.max(0, pool.findIndex(index => index >= resumeAt)), step = shiftStep(pool.length);
  const seats = lineOf(pool.length, shift, start).map(position => pool[position]);
  return { seats, resumeAt: step ? seats[step - 1] + 1 : 0 };
}
const staff = (state: State) => state.throwers.length <= LINE ? state.throwers : state.throwers.filter(index => present(state, index));
/**
 * Who takes the counter in shift `shift`. A phone that has gone is passed over once there are more chefs than places, and
 * whoever stays on keeps their place at it: only the newcomers move in, to where somebody left.
 */
function lineFor(state: State, shift: number): number[] {
  const { seats: wanted } = counterPlan(staff(state), shift, state.rota);
  if (!shift || wanted.length !== state.line.length) return wanted;
  const fresh = wanted.filter(index => !state.line.includes(index)); return state.line.map(index => wanted.includes(index) ? index : fresh.shift()!);
}
/** Work out who stands where for the current turn, and wipe the slate. */
function seatTurn(state: State) {
  const wearerId = xrWearer(state.turns); state.wearer = wearerId ? state.roster.findIndex(person => person.id === wearerId) : -1;
  if (wearerId) offerXrTurn(state.rotation, wearerId);
  // Everyone but the wearer throws. Alone, the glasses' seat is the player and never a chef, not even in the finale.
  state.throwers = state.roster.map((_, index) => index).filter(index => index !== state.wearer && state.roster[index].id !== state.headset);
  // A tour moves on a kitchen every turn, and carries on where it was after "Same again".
  if (state.wearer >= 0) state.kitchen = state.settings.kitchen === 'tour' ? KITCHEN_IDS[state.turnNo++ % KITCHEN_IDS.length] : state.settings.kitchen;
  state.gentle = state.settings.gentle || state.gentleBy.has(state.wearer);
  for (const [index, chef] of state.th.entries()) state.th[index] = { ...newChef(chef.bot && newBot(index - state.people)), n: chef.n, m: chef.m, w: chef.w, s: chef.s, o: chef.o, stars: chef.stars, stat: chef.stat };
  Object.assign(state, { turnScores: state.roster.map(() => 0), tally: emptyTally(), flights: [], results: [], stage: 'warm', lessonMs: 0, lesson: null, calib: null, cream: [], marks: [], clean: 0, fire: null, palms: {}, seen: {}, handsSeen: false, volleys: [], volleyAt: 0, gadgetDue: false, gadget: null, spray: -1, cake: { charge: 0, tiers: 1, id: 0, finishAt: 0 }, thrust: never(), punch: never(), swatAt: never(), stuck: never(), cakeSelects: null, best: null, side: null, tape: newTape(), next: [], shift: 0, shiftTimes: [], shiftAt: 0, pass: [], namedAt: state.now });
  state.line = lineFor(state, 0); state.rev++;
}
const shuffled = <T>(state: State, list: readonly T[]): T[] => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random(state) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
const plan = (state: Pick<State, 'settings'>) => planOf(state.settings);
const elapsed = (state: Pick<State, 'turns' | 'config'>, now: number) => state.config.turnMs - xrRemainingMs(state.turns, now, state.config);
/** Milliseconds of play so far this turn: it stops while the turn is paused, and does not count the lesson. */
export const played = (state: Pick<State, 'turns' | 'config' | 'lessonMs'>, now: number) => Math.max(0, elapsed(state, now) - state.lessonMs);
const award = (state: State, index: number, points: number) => { if (index >= 0 && points) { state.scores[index] += points; state.turnScores[index] += points; } };
/** What this turn may ask of this wearer. */
export const reachOf = (state: Pick<State, 'stand' | 'tune' | 'gentle'>): Reach => ({ stand: state.stand, wide: state.tune.aimWide / 100, bob: state.tune.bob / 100, gentle: state.gentle });
/** A gentle turn has nothing to duck, and everything flies a quarter slower. */
const allowed = (state: Pick<State, 'gentle'>, kind: Kind) => !state.gentle || AMMO[kind].shape !== 'disc';
const flightMs = (state: Pick<State, 'tune' | 'gentle'>, seconds: number) => Math.round(seconds * 10 * state.tune.pace * (state.gentle ? 1.25 : 1));
const handPad = (state: Pick<State, 'tune'>) => ARENA.handRadius + state.tune.swatReach / 100;
const warmOf = (state: Pick<State, 'kitchen'>) => KITCHENS[state.kitchen].warm;
/** Fill a chef's tray: an order off the pass first, then the kitchen's own menu. Until the frenzy it is the plain food only. */
function deal(state: State, index: number) {
  const chef = state.th[index], frenzy = state.stage === 'frenzy';
  while (chef.tray.length < 2) {
    const order = frenzy ? state.pass.shift() : undefined;
    if (!order && !chef.deck.length) chef.deck = frenzy ? shuffled(state, KITCHENS[state.kitchen].menu.filter(kind => allowed(state, kind))) : [warmOf(state)];
    chef.tray.push({ kind: order?.kind ?? chef.deck.pop()!, ...(order ? { o: order.by } : {}), ...(frenzy && state.settings.rule === 'golden' && random(state) < .2 ? { g: 1 as const } : {}) });
  }
}
const dealCards = (state: State, index: number) => { state.th[index].cards = shuffled(state, foodsOf(state.kitchen).filter(kind => allowed(state, kind))).slice(0, 3); };
function beginLive(state: State, now: number) {
  for (const flight of state.flights.slice()) conclude(state, flight, 'void', now);
  const eye = wearerNow(state)?.eye[1], { frenzy, volleys, clean } = plan(state);
  state.stand = Math.round(clamp(eye ?? 1.6, state.gentle ? ARENA.sitMin : ARENA.standMin, ARENA.standMax) * 100) / 100; state.liveAt = now; state.calib = null; state.results = [];
  state.gadgetDue = true; state.wore.add(state.wearer);
  // Spotless to begin with: every splat taken costs one of these.
  state.clean = clean; award(state, state.wearer, clean);
  // More chefs than places: the counter is worked in shifts, changed between volleys and never during one.
  state.line = lineFor(state, 0); const count = shiftsOf(state.throwers.filter(index => present(state, index)).length, frenzy);
  state.shiftTimes = Array.from({ length: count - 1 }, (_, i) => Math.round(frenzy * (i + 1) / count));
  // Move the countdown, never the shift. Give new cooks time to take their places and let the last throw clear.
  state.volleys = volleys.map(at => {
    for (const change of state.shiftTimes) {
      const earlier = change - 900, later = change + VOLLEY_MS + 1300;
      if (at > earlier && at < later) return at - earlier < later - at ? earlier : later;
    }
    return at;
  });
  const lesson = state.settings.lesson && !state.taught.has(state.wearer);
  state.stage = lesson ? 'lesson' : 'warm'; state.lesson = lesson ? { step: 0, passed: 0, tries: 0, at: now + 900, since: now, id: 0 } : null; state.lessonMs = 0;
  // A breath before the first throw, staggered so a room of phones does not fire as one.
  for (const index of state.throwers) { Object.assign(state.th[index], { readyAt: now + 1200 + random(state) * 800, tray: [], deck: [] }); dealCards(state, index); }
  for (const index of state.line) deal(state, index);
  state.rev++;
}
export const placeOf = (state: Pick<State, 'line'>, index: number) => place(placeAngles(state.line.length)[state.line.indexOf(index)] ?? 0);
const reload = (state: State) => plan(state).reload[state.stage === 'warm' ? 0 : 1] * reloadScale(state.line.length) * (state.gentle ? 1.3 : 1);

function moment(pose: XrPose): Moment {
  const back = forward(pose.head.q), eye = pose.head.p, left = pose.palms?.left ?? pose.hands?.left, right = pose.palms?.right ?? pose.hands?.right;
  return { eye, q: pose.head.q, head: [eye[0] - back[0] * ARENA.headBack, eye[1] - back[1] * ARENA.headBack, eye[2] - back[2] * ARENA.headBack], ...(left ? { left } : {}), ...(right ? { right } : {}), ray: pose.ray, select: pose.select, selects: pose.selects };
}
/** The wearer at instant `t`, interpolated between stamped poses. Beyond the newest pose the head stands where it was last heard. */
export const wearerAt = (state: Pick<State, 'history'>, t: number): Moment | null => { const pose = state.history.at(t); return pose && moment(pose); };
/** The wearer as last heard. */
export const wearerNow = (state: Pick<State, 'history'>) => wearerAt(state, state.history.latestMs ?? 0);
/** The head can be judged: poses are arriving and the glasses say they are on a face (off it, or with tracking lost, the pose is only where the head last was). */
const fresh = (state: State, now: number) => state.history.latestMs !== null && now - state.history.latestMs <= NET.staleMs && !!state.presence?.worn;
const SPEED_MS = 30;
/**
 * A hand at `t`: where it is, and (worked out only when asked) how it is moving. A hand the cameras have just lost carries on
 * the way it was going for a moment, so a swat that leaves their view on its way to the food still counts.
 */
function handAt(state: State, head: Moment, side: Side, t: number): { p: Vec3; v(): Vec3 } | null {
  const p = head[side];
  if (p) return { p, v: () => { const before = wearerAt(state, t - SPEED_MS)?.[side], k = 1000 / SPEED_MS; return before ? [(p[0] - before[0]) * k, (p[1] - before[1]) * k, (p[2] - before[2]) * k] : [0, 0, 0]; } };
  const last = state.seen[side], dt = last ? (t - last.t) / 1000 : -1;
  return last && dt >= 0 && dt <= ARENA.lostHandMs / 1000 ? { p: [last.p[0] + last.v[0] * dt, last.p[1] + last.v[1] * dt, last.p[2] + last.v[2] * dt], v: () => last.v } : null;
}
/** A point in the head's own axes: right, up, back of the eyes. */
const inHead = (at: Moment, point: Vec3): Vec3 => rotate([-at.q[0], -at.q[1], -at.q[2], at.q[3]], [point[0] - at.eye[0], point[1] - at.eye[1], point[2] - at.eye[2]]);

/** Cream a chef: their phone is covered until they wipe it, and their arm comes down. */
function cream(state: State, index: number, at: number) {
  const chef = state.th[index]; if (!chef || chef.creamedAt) return;
  Object.assign(chef, { creamedAt: at, wiped: false, aim: null, fire: null, windAt: 0, soak: 0 }); state.tally.creamed++;
}
/** The wearer takes one: cream on the visor, a mark on the avatar, and spotless points gone. */
function splatter(state: State, flight: Flight, p: Vec3, at: number, cost: number) {
  state.cream.push(...splat(flight.kind, p, state.nextId, random(state) * 6.28)); state.nextId += 8; drip(state.cream, 0);
  const far = Math.hypot(p[0], p[1], p[2]) || 1, mark = flight.kind === 'cake' ? [127, 127] : [Math.round(clamp(p[0] / far, -1, 1) * 100), Math.round(clamp(p[1] / far, -1, 1) * 100)];
  if (state.marks.length < 4 * 30) state.marks.push(KINDS.indexOf(flight.kind), ...mark, Math.round((at - state.liveAt) / 100));
  lose(state, cost); state.tally.taken++;
}
const lose = (state: State, cost: number) => { const lost = Math.min(state.clean, cost); state.clean -= lost; award(state, state.wearer, -lost); };
/** Off the spot, crouched or in the air: nothing asks for it, so nothing is dodged that way. */
const outside = (state: Pick<State, 'stand'>, head: Moment) => Math.hypot(head.eye[0], head.eye[2]) > ARENA.ring || head.eye[1] < state.stand - ARENA.low || head.eye[1] > state.stand + ARENA.high;
function note(state: State, result: Result) { state.results.push(result); if (state.results.length > 14) state.results.shift(); state.tape.results.push(result); }
/** How good a moment is to watch again. */
function rate(verdict: Verdict, flight: Shot, p: Vec3) {
  const { shape, flight: seconds } = AMMO[flight.kind];
  return verdict === 'punch' || verdict === 'land' ? 100 + 2 * (flight.tiers ?? 1) + (verdict === 'land' ? 3 : 0) : verdict === 'creamed' ? 55 : verdict === 'stuck' ? 40
    : verdict === 'hit' ? (flight.v ? 62 : flight.s ? 58 : shape === 'disc' || shape === 'stick' || shape === 'ring' ? 36 : seconds < 1 ? 26 : 30) + 8 * (1 - Math.min(1, Math.hypot(p[0], p[1]) / .12))
    : verdict === 'soak' || verdict === 'out' ? 20 : verdict === 'back' ? 12 : 0;
}
function moments(state: State, worth: number, replay: Replay) {
  if (worth <= 0) return; const moment: Moment1 = { rate: worth, ...replay, clip: null };
  if (worth >= (state.best?.rate ?? 0)) state.best = moment;
  if (replay.kind !== 'cake' && worth >= (state.side?.rate ?? 0)) state.side = moment;
}
function conclude(state: State, flight: Flight, verdict: Verdict, at: number, side?: Side) {
  state.flights.splice(state.flights.indexOf(flight), 1);
  // Where the flight was, as the wearer saw it: right, up and back of the eyes. The visor splat lands there.
  const then = wearerAt(state, at), where = shotAt(flight, at), p: Vec3 = then ? round3(inHead(then, where)) : [0, 0, -1], tiers = flight.tiers ?? 1, chef = state.th[flight.by] as Chef | undefined;
  const real = !flight.l, gold = flight.g ? POINTS.golden : 0, first = !flight.s || flight.s === flight.id;
  let thrower = 0, wearer = 0;
  if (verdict === 'hit' || verdict === 'soak' || verdict === 'out' && flight.kind !== 'cake') {
    // The lesson's first bun is allowed to land: there has to be something to wipe.
    if (!real) { if (state.lesson?.step === 0) { state.cream.push(...splat(flight.kind, p, state.nextId, 0)); state.nextId += 8; } }
    else {
      thrower = (verdict === 'soak' ? POINTS.soak : AMMO[flight.kind].pay ?? POINTS.hit) + (flight.v ? POINTS.volley : 0) + (flight.s ? POINTS.special : 0) + gold;
      // Got away from by leaving the spot: it scores as landed, but nobody is blinded as a punishment.
      if (verdict === 'out') lose(state, 1); else { splatter(state, flight, p, at, 1); if (AMMO[flight.kind].fire) state.fire = { until: at + VISOR.fireMs, by: flight.by }; }
      if (chef) { chef.stat.hits++; chef.stars = Math.min(STARS, chef.stars + 1); }
      // Only the first of a chef's special to land counts: the rest of it fizzles.
      if (flight.s) for (const other of state.flights.filter(other => other.s === flight.s)) conclude(state, other, 'void', at);
    }
  } else if (verdict === 'shave') {
    // Count at most one close shave for a fan of three. The bonus can only replace a lost spotless point.
    if (real && first && ++state.tally.shaves % 3 === 0 && state.clean < plan(state).clean) {
      state.clean++; wearer = 1;
    }
  }
  else if (verdict === 'wide') { if (real && chef && first) chef.stat.wides++; }
  else if (verdict === 'pop') wearer = real ? POINTS.pop + gold : 0;
  else if (verdict === 'stuck') thrower = real ? POINTS.stuck : 0;
  else if (verdict === 'caught') { state.gadget = { kind: flight.kind as Gadget, until: at + GADGET.ms, side: side ?? null, selects: then?.selects ?? 0 }; for (const other of state.th) other.hosed = false; }
  else if (verdict === 'creamed') { if (flight.at! >= 0) { cream(state, flight.at!, at); state.th[flight.at!].stat.own++; } }
  else if (verdict === 'back') {
    if (real) { wearer = POINTS.back + gold; state.tally.backs++; }
    // Back where it came from, flat and fast. Whoever threw it cannot duck.
    const target = state.line.includes(flight.by) ? placeOf(state, flight.by).at : real ? null : ARENA.house;
    if (target) { const shot: Shot = { id: state.nextId++, kind: flight.kind, by: WEARER, t0: Math.round(at), from: round3(where), to: [target[0], real ? 1.22 : target[1], target[2]], ms: 520, at: real ? flight.by : -1, ...(real ? {} : { l: 1 as const }) }; state.flights.push({ ...shot, checked: shot.t0, ends: shot.t0 + shot.ms, near: Infinity, threat: false }); state.tape.shots.push(shot); }
  } else if (verdict === 'punch' && real) { wearer = POINTS.cakePunch + tiers; state.tally.cake = 1; for (const index of state.throwers) { state.th[index].creamedAt = 0; cream(state, index, at + CAKE.backMs); } }
  else if ((verdict === 'land' || verdict === 'out') && real) { thrower = POINTS.cakeLand + tiers; state.tally.cake = -1; if (verdict === 'land') splatter(state, flight, p, at, 1 + tiers); else lose(state, 1 + tiers); }
  const result: Result = { id: flight.id, kind: flight.kind, by: flight.by, verdict, at: Math.round(at), p, thrower, wearer, ...(flight.v ? { v: 1 as const } : {}), ...(flight.g ? { g: 1 as const } : {}), ...(flight.s ? { s: flight.s } : {}), ...(flight.l ? { l: 1 as const } : {}), ...(flight.at !== undefined ? { on: flight.at } : {}) };
  // Whoever ordered it from the kitchen shares in the splat.
  if (flight.o !== undefined && thrower && flight.kind !== 'cake' && verdict !== 'stuck') { result.o = flight.o; award(state, flight.o, POINTS.assist); state.th[flight.o].stat.assists++; }
  note(state, result);
  // The big one belongs to everyone who helped charge it.
  if (flight.kind === 'cake') for (const index of state.throwers) { if (state.th[index].pumps > 0) award(state, index, thrower); } else award(state, flight.by, thrower);
  award(state, state.wearer, wearer);
  if (real) moments(state, rate(verdict, flight, p), { at: result.at, id: flight.id, verdict, kind: flight.kind, by: flight.by === WEARER ? flight.at! : flight.by });
  if (flight.kind === 'cake' && real) { state.stage = 'over'; state.cake.finishAt = Math.max(state.now, at) + CAKE.lingerMs; }
}
/** The big one at one instant: two hands landing on it together send it back; otherwise it buries the head it reaches. */
function cakeAt(state: State, flight: Flight, at: Vec3, head: Moment, t: number): Verdict | null {
  const hands = SIDES.flatMap(side => { const hand = handAt(state, head, side, t); return hand ? [{ side, ...hand }] : []; }), near = clearance(flight, at, head.head, 0);
  for (const { side, p, v } of hands) {
    // A punch is a hand thrown at it. Wiping cream off, or flapping, moves a hand across it and is not one.
    const far = distance(at, p) || 1, speed = v(), toward = (speed[0] * (at[0] - p[0]) + speed[1] * (at[1] - p[1]) + speed[2] * (at[2] - p[2])) / far;
    if (toward >= state.tune.punchSpeed) state.thrust[side] = t;
    if (t - state.thrust[side] <= 350 && clearance(flight, at, p, handPad(state) + CAKE.reach) < 0) state.punch[side] = t;
  }
  // One tracked hand is enough when the other is out of the cameras' sight; with no hand tracked at all, a pinch as it arrives.
  if (hands.length ? hands.every(({ side }) => t - state.punch[side] <= CAKE.pairMs) : near < 1.2 && (state.cakeSelects ??= head.selects) !== head.selects) return 'punch';
  // It cannot be side-stepped: it is too big to lean out from under, and a step does not count.
  return clearance(flight, at, head.head, HEAD_PAD + .2) < 0 ? 'land' : t >= flight.ends ? outside(state, head) && !flight.l ? 'out' : 'wide' : null;
}
/** Where the wok lid is: in the hand that caught it, else the other, else held out in front of the eyes (a lost hand must not drop the shield). */
function shieldAt(state: State, head: Moment, t: number): Vec3 {
  const side = state.gadget!.side, hand = (side && handAt(state, head, side, t)) ?? SIDES.map(other => handAt(state, head, other, t)).find(Boolean), ahead = forward(head.q);
  return hand?.p ?? [head.eye[0] + ahead[0] * GADGET.ahead, head.eye[1] + ahead[1] * GADGET.ahead, head.eye[2] + ahead[2] * GADGET.ahead];
}
/** Decide every instant of every flight for which the head is known, or has been waited for long enough. */
function decide(state: State, now: number) {
  // Something swatted back needs no head: it arrives when it arrives.
  for (const flight of state.flights.slice()) if (flight.by === WEARER && now >= flight.ends) conclude(state, flight, 'creamed', flight.ends);
  const latest = state.history.latestMs, incoming = () => state.flights.filter(flight => flight.by !== WEARER);
  // Only a tracked wearer can be hit, including by the final cake.
  if (!state.presence?.worn || latest === null || now - latest > NET.staleMs) {
    for (const flight of incoming()) conclude(state, flight, 'void', Math.min(now, flight.ends));
    return;
  }
  // Judge only instants the head is known for, but never wait longer than the policy allows.
  const limit = Math.max(Math.min(now, latest), now - NET.waitMs), pad = handPad(state);
  for (const flight of incoming()) {
    const ammo = AMMO[flight.kind], gadget = flight.by === HOUSE && flight.kind !== 'cake' && !flight.l;
    while (flight.checked < limit && state.flights.includes(flight)) {
      const t = flight.checked = Math.min(limit, flight.ends, flight.checked + NET.stepMs), at = shotAt(flight, t), head = wearerAt(state, t)!, gap = clearance(flight, at, head.head, HEAD_PAD);
      const over = t >= flight.ends || goneBy(flight, at, head.head);
      flight.near = Math.min(flight.near, gap);
      if (flight.kind === 'cake') { const verdict = cakeAt(state, flight, at, head, t); if (verdict) conclude(state, flight, verdict, t); continue; }
      const hands = SIDES.flatMap(side => { const hand = handAt(state, head, side, t); return hand ? [{ side, ...hand }] : []; });
      if (gadget) { const hand = hands.find(hand => distance(at, hand.p) < ARENA.catchHand); if (hand || distance(at, head.head) < ARENA.catchHead) conclude(state, flight, 'caught', t, hand?.side); else if (over) conclude(state, flight, 'lost', t); continue; }
      // The wok lid turns back whatever reaches it, moving or not.
      if (state.gadget?.kind === 'wok' && t < state.gadget.until && clearance(flight, at, shieldAt(state, head, t), GADGET.shield) < 0) { conclude(state, flight, 'back', t); continue; }
      // A swat is a moving hand: one that has just swatted is still covered in it, and one gummed up by a jelly is no use at all. Practice swats only have to be swats.
      const speed = flight.l ? TUNE_SPEC.swatSpeed.min : state.tune.swatSpeed, swat = hands.find(hand => t - state.swatAt[hand.side] >= ARENA.swatRestMs && t >= state.stuck[hand.side] && clearance(flight, at, hand.p, pad) < 0 && Math.hypot(...hand.v()) >= speed);
      // Swatted, a balloon bursts on the hand, a jelly sticks to it and anything else goes back where it came from.
      if (swat) { state.swatAt[swat.side] = t; if (ammo.sticky) state.stuck[swat.side] = t + ARENA.stuckMs; conclude(state, flight, ammo.sticky ? 'stuck' : ammo.splash ? 'pop' : 'back', t); }
      else if (gap < 0) conclude(state, flight, 'hit', t);
      else if (over) { const verdict = ammo.splash && distance(at, head.head) < ammo.splash ? 'soak' : !ammo.splash && flight.near < ARENA.shave ? 'shave' : flight.threat ? 'dodge' : 'wide'; conclude(state, flight, (verdict === 'dodge' || verdict === 'shave') && !flight.l && outside(state, head) ? 'out' : verdict, t); }
    }
  }
}
function fly(state: State, shot: Omit<Shot, 'id' | 't0'>, t0: number) {
  const record: Shot = { ...shot, id: state.nextId++, t0: Math.round(t0), from: round3(shot.from), to: round3(shot.to) }, head = wearerNow(state)?.head, ammo = AMMO[shot.kind];
  // A ring is a threat to anyone standing in its hole: all they have to do is not flinch.
  state.flights.push({ ...record, checked: record.t0, ends: record.t0 + shotEnds(record) * 1000, near: Infinity, threat: !!head && closestPass(record, head) < (ammo.splash ? ammo.splash - ammo.rx - HEAD_PAD : ammo.shape === 'ring' ? .2 : 0) });
  state.tape.shots.push(record); return record;
}
/** What the chefs have in the air, with what is about to leave their hands: a special is three. */
const CROWDED = 'The air is full. Wait a beat.';
const airborne = (state: State) => state.flights.filter(flight => flight.by >= 0).length + state.th.reduce((sum, chef) => sum + (chef.fire ? chef.fire.special ? 3 : 1 : 0), 0);
/** A chef asks to throw. Returns the reason it is refused, or null: the throw then leaves the hand after the swing. */
export function request(state: State, by: number, u: number, v: number, now: number): string | null {
  if (state.turns.phase !== 'live') return state.turns.phase === 'paused' ? 'Paused: the glasses dropped out.' : 'Wait for the turn to start.';
  if (!state.throwers.includes(by)) return by === state.wearer ? 'You are wearing the glasses this turn.' : 'You are not throwing this turn.';
  if (!Number.isFinite(u) || !Number.isFinite(v)) return 'Bad aim.';
  if (state.stage === 'lesson') return 'They are learning the ropes. Hold fire.';
  if (state.stage !== 'warm' && state.stage !== 'frenzy') return 'The big one is coming. Tap to charge it!';
  if (!state.line.includes(by)) return 'You are in the kitchen this shift. Send an order out.';
  const chef = state.th[by];
  if (chef.creamedAt) return 'Wipe your screen first.';
  if (state.volleyAt) return 'Hold your aim for the volley.';
  if (chef.fire) return 'Already throwing.';
  if (now < chef.readyAt) return 'Still reloading.';
  const air = airborne(state); if (air >= ARENA.maxFlights) return CROWDED;
  if (!fresh(state, now)) return 'The glasses dropped out. Hold fire.';
  // Splats earn a special: the next throw is three at once, when there is room in the air for three. Never on a gentle turn.
  const special = chef.stars >= STARS && !state.gentle && air <= ARENA.maxFlights - 3, [cu, cv] = clampAim(chef.tray[0]?.kind ?? warmOf(state), u, v, reachOf(state), special);
  chef.fire = { at: now + SWING_MS, u: cu, v: cv, volley: false, special }; chef.windAt ||= now; chef.readyAt = now + SWING_MS + reload(state); if (special) chef.stars = 0;
  return null;
}
/** Throws whose swing is over leave the hand. */
function release(state: State, now: number) {
  for (const index of state.line) {
    const chef = state.th[index], fire = chef.fire; if (!fire || now < fire.at) continue;
    chef.fire = null; chef.windAt = 0; if (chef.bot) chef.aim = null;
    if (!fresh(state, now)) continue;
    const from = placeOf(state, index), item: Item = fire.volley ? { kind: warmOf(state) } : chef.tray.shift() ?? { kind: warmOf(state) }, fan = fanOf(item.kind), first = state.nextId;
    deal(state, index); chef.stat.throws++;
    // A special is three of it: a column, a fan or one after another, as the food is dodged.
    for (const i of fire.special ? [-1, 0, 1] : [0]) fly(state, { kind: item.kind, by: index, from: from.hand, to: aimPoint(from, fire.u + i * fan.u, fire.v + i * fan.v), ms: fire.volley ? flightMs(state, 1.15) : flightMs(state, AMMO[item.kind].flight), ...(fire.volley ? { v: 1 as const } : {}), ...(item.g ? { g: 1 as const } : {}), ...(item.o !== undefined ? { o: item.o } : {}), ...(fire.special ? { s: first } : {}) }, now + (fire.special ? (i + 1) * fan.ms : 0));
  }
}
/** The counter changes hands: called three seconds ahead, then the old shift's arms come down and whatever they still held goes back on the pass. */
function shifts(state: State, now: number, at: number) {
  const due = state.shiftTimes[0]; state.shiftAt = 0; if (due === undefined || at < due - SHIFT.callMs) return;
  if (!state.next.length) { state.next = lineFor(state, state.shift + 1); state.rev++; }
  if (at < due) { state.shiftAt = Math.round(now + due - at); return; }
  const back: State['pass'] = [];
  const leaving = state.line.filter(index => !state.next.includes(index)), arriving = state.next.filter(index => !state.line.includes(index));
  for (const index of leaving) { const chef = state.th[index]; for (const item of chef.tray) if (item.o !== undefined) back.push({ kind: item.kind, by: item.o }); Object.assign(chef, { aim: null, fire: null, windAt: 0, tray: [], deck: [] }); }
  state.pass.unshift(...back); state.shift++; state.shiftTimes.shift(); state.line = state.next; state.next = [];
  for (const index of arriving) { Object.assign(state.th[index], { readyAt: now + SHIFT.lullMs + random(state) * 500, creamedAt: 0 }); deal(state, index); }
  state.rev++;
}
/** The bell: everything in the air fizzles and the whole counter wears it. */
function ring(state: State, now: number) {
  for (const flight of state.flights.filter(flight => flight.by !== WEARER && flight.kind !== 'cake')) conclude(state, flight, 'void', Math.min(now, flight.ends));
  for (const index of state.line) cream(state, index, now);
  award(state, state.wearer, POINTS.bell); note(state, { id: state.nextId++, kind: 'bell', by: WEARER, verdict: 'creamed', at: Math.round(now), p: [0, 0, -1], thrower: 0, wearer: POINTS.bell, on: -1 });
  moments(state, 50, { at: Math.round(now), id: 0, verdict: 'creamed', kind: 'bell', by: state.line[0] ?? -1 });
}
/** A first-time wearer learns by doing, off the clock: lean out of the way of a slow bun, wipe the cream off, swat one back, punch a small one away. */
/** Where the house lobs a practice pie from: over the hearth, and no more than a metre above the head it is for, so a seated or small wearer is not lobbed at from on high. */
export const lobFrom = (head: Vec3): Vec3 => [ARENA.house[0], clamp(head[1] + .95, 1.9, ARENA.house[1]), ARENA.house[2]];
function teach(state: State, now: number) {
  const lesson = state.lesson!, spent = state.lessonMs = elapsed(state, now), step = LESSON_STEPS[lesson.step], head = wearerNow(state);
  const next = (ok: boolean) => { if (ok) lesson.passed |= 1 << lesson.step; lesson.step++; lesson.tries = 0; lesson.id = 0; lesson.at = lesson.since = now + 700; };
  if (!step || spent >= LESSON_MAX_MS) {
    if (spent < LESSON_MAX_MS && now < lesson.at) return;
    // Class dismissed: the clock starts now.
    for (const flight of state.flights.slice()) conclude(state, flight, 'void', now);
    state.lesson = null; state.taught.add(state.wearer); state.stage = 'warm'; state.cream = []; state.results = [];
    for (const index of state.throwers) state.th[index].readyAt = now + 1000 + random(state) * 800;
    return;
  }
  if (!head || !fresh(state, now) || now < lesson.at || state.flights.some(flight => flight.id === lesson.id)) return;
  if (step === 'wipe') {
    // Something to wipe: what the first bun left, or a dollop put there for the purpose. With no hand in sight it slides off by itself.
    if (!lesson.tries) { lesson.tries = 1; if (!state.cream.length) { state.cream.push(...splat(warmOf(state), [0, 0, -.1], state.nextId, 0)); state.nextId += 8; } }
    else if (!state.cream.length) next(true);
    else if (now - lesson.since >= 6000) { state.cream = []; next(false); }
    return;
  }
  if (lesson.id) {
    const verdict = state.results.find(result => result.id === lesson.id)?.verdict, most = step === 'punch' ? 2 : step === 'swat' && !state.handsSeen ? 1 : 3; lesson.id = 0;
    // A dropout in the middle of a try is not a try.
    if (verdict === 'void' || verdict === undefined) lesson.tries--;
    else if (step === 'lean' ? verdict !== 'hit' : step === 'swat' ? verdict === 'back' || verdict === 'pop' : verdict === 'punch') return next(true);
    else if (lesson.tries >= most) return next(false);
    lesson.at = now + 500; return;
  }
  lesson.tries++;
  if (step === 'punch') { Object.assign(state, { thrust: never(), punch: never(), cakeSelects: null }); lesson.id = fly(state, { kind: 'cake', by: HOUSE, from: [0, 1.7, -3.6], to: [0, clamp(state.stand - .12, .85, 1.7), 0], ms: 2400, tiers: 1, l: 1 }, now).id; }
  else lesson.id = fly(state, { kind: warmOf(state), by: HOUSE, from: lobFrom(head.head), to: head.head, ms: 2000, l: 1 }, now).id;
}
/** Measuring a real swat before the turn: slow pies lobbed beside the head, and the fastest the hand moved near each. */
function calibrate(state: State, now: number) {
  const calib = state.calib!, head = wearerNow(state), flight = state.flights.find(flight => flight.id === calib.id);
  if (calib.doneAt) { if (now - calib.doneAt > 6000) { state.calib = null; state.rev++; } return; }
  if (flight && head) { for (const side of SIDES) { const hand = handAt(state, head, side, state.history.latestMs ?? now); if (hand && distance(shotAt(flight, now), hand.p) < .55) calib.peak = Math.max(calib.peak, Math.hypot(...hand.v())); } return; }
  if (calib.id) { calib.id = 0; if (calib.peak >= .2) calib.got.push(calib.peak); calib.peak = 0; calib.at = now + 500; }
  if (calib.got.length >= CALIB.want || calib.lobs >= CALIB.lobs) {
    // Three good swats are enough to go on; fewer, and the number stays as it was.
    const found = calib.got.length >= 3 ? snapTune('swatSpeed', median(calib.got) * CALIB.share) : 0;
    if (found) state.tune.swatSpeed = found;
    calib.speed = found ? Math.round(found * 1000) : -1; calib.doneAt = now; state.rev++;
  } else if (head && fresh(state, now) && now >= calib.at) {
    const side = calib.lobs++ % 2 ? -1 : 1;
    calib.id = fly(state, { kind: warmOf(state), by: HOUSE, from: lobFrom(head.head), to: [head.head[0] + side * .3, head.head[1] - .12, head.head[2] - .3], ms: 1900, l: 1 }, now).id;
  }
}
/** The turn's shape: the lesson, stages, shifts, volleys, the kitchen's gadget and the big one. */
function direct(state: State, now: number, dt: number) {
  if (state.stage === 'lesson') { teach(state, now); if (state.stage === 'lesson') return; }
  const { warm, frenzy, charge, gadget } = plan(state), at = played(state, now), eye = wearerNow(state)?.eye, clear = () => { for (const index of state.throwers) Object.assign(state.th[index], { aim: null, fire: null, windAt: 0 }); };
  if (state.stage === 'warm' && at >= warm) { state.stage = 'frenzy'; for (const index of state.line) { Object.assign(state.th[index], { tray: [], deck: [] }); deal(state, index); } }
  if (state.stage === 'warm' || state.stage === 'frenzy') shifts(state, now, at);
  if (state.stage === 'frenzy') {
    if (at >= frenzy) { Object.assign(state, { stage: 'charge', volleyAt: 0, gadget: null, spray: -1, shiftAt: 0, next: [], fire: null }); clear(); for (const index of state.throwers) Object.assign(state.th[index], { creamedAt: 0, pumps: 0 }); state.rev++; return; }
    // A volley: everybody at the counter holds an aim, and everybody still aiming when the count ends throws at the same instant.
    if (!state.volleyAt && state.volleys.length && at >= state.volleys[0] - VOLLEY_MS && at < frenzy - 2000) { state.volleys.shift(); state.volleyAt = now + VOLLEY_MS; for (const index of state.line) { const chef = state.th[index]; chef.fire = null; if (chef.bot) chef.bot.windUntil = 0; } }
    if (state.volleyAt && now >= state.volleyAt - SWING_MS) {
      // Whoever has been holding an aim since before the last beat of the count: an arm that only just went up has not been seen.
      for (const index of state.line) { const chef = state.th[index]; if (chef.aim && chef.windAt && chef.windAt <= state.volleyAt - SWING_MS && !chef.creamedAt && !chef.fire) { chef.fire = { at: state.volleyAt, u: chef.aim[0], v: chef.aim[1], volley: true, special: false }; chef.readyAt = state.volleyAt + reload(state); } }
      // A computer chef who sat the volley out starts a fresh wind-up: nothing is thrown without one.
      if (now >= state.volleyAt) { state.volleyAt = 0; for (const index of state.line) { const bot = state.th[index].bot; if (bot) bot.windUntil = 0; } }
    }
    // The house lobs the kitchen's gadget beside the head, toward the middle of the ring, so catching it is a reach and never a step.
    if (state.gadgetDue && at >= gadget && eye && fresh(state, now)) {
      state.gadgetDue = false; const side = eye[0] > .1 ? -1 : eye[0] < -.1 ? 1 : random(state) < .5 ? -1 : 1;
      fly(state, { kind: KITCHENS[state.kitchen].gadget, by: HOUSE, from: ARENA.house, to: [clamp(eye[0] + side * (.3 + random(state) * .08), -.5, .5), clamp(eye[1] - .12 + random(state) * .16, .85, 1.85), clamp(eye[2] - .12, -.3, .1)], ms: flightMs(state, AMMO.can.flight) }, now);
    }
  }
  // The gadget in hand. The cannon: a pinch sprays along the pointing ray, and whoever stays in it is creamed. The bell: a pinch rings it, and it rings itself when its time is up.
  state.spray = -1; const held = state.gadget, aim = wearerNow(state);
  if (held && (now >= held.until || held.kind === 'bell' && aim && aim.selects !== held.selects)) { state.gadget = null; if (held.kind === 'bell') ring(state, now); }
  else if (held?.kind === 'can' && aim?.select) {
    let best = Math.cos(GADGET.cone * Math.PI / 180);
    for (const index of state.line) { const target = placeOf(state, index).at, to: Vec3 = [target[0] - aim.ray.o[0], 1.15 - aim.ray.o[1], target[2] - aim.ray.o[2]], cos = (to[0] * aim.ray.d[0] + to[1] * aim.ray.d[1] + to[2] * aim.ray.d[2]) / (Math.hypot(...to) || 1); if (cos > best && !state.th[index].creamedAt) { best = cos; state.spray = index; } }
  }
  for (const index of state.line) {
    const chef = state.th[index]; if (index !== state.spray) { chef.soak = Math.max(0, chef.soak - dt); continue; }
    chef.soak += dt; if (chef.soak < GADGET.soak) continue;
    const points = chef.hosed ? 0 : POINTS.spray; chef.hosed = true; cream(state, index, now); chef.stat.own++; award(state, state.wearer, points);
    note(state, { id: state.nextId++, kind: 'can', by: WEARER, verdict: 'creamed', at: Math.round(now), p: [0, 0, -1], thrower: 0, wearer: points, on: index }); moments(state, 45, { at: Math.round(now), id: 0, verdict: 'creamed', kind: 'can', by: index });
  }
  // Nobody stays creamed for ever: a computer chef wipes after a moment, and a person who never does is let back in.
  for (const index of state.throwers) { const chef = state.th[index]; if (chef.creamedAt && state.stage !== 'over' && now - chef.creamedAt >= (chef.bot ? CREAMED.botMs : chef.wiped ? CREAMED.minMs : CREAMED.maxMs)) chef.creamedAt = 0; }
  // A chili nobody fanned out burns on: one more spotless point, and one for whoever threw it. Not when no hand has been seen all turn.
  if (state.fire && now >= state.fire.until) {
    const { by } = state.fire; state.fire = null;
    if (state.handsSeen) { const lost = Math.min(state.clean, 1); state.clean -= lost; award(state, state.wearer, -lost); award(state, by, POINTS.burn); note(state, { id: state.nextId++, kind: 'chili', by, verdict: 'burn', at: Math.round(now), p: [0, 0, -1], thrower: POINTS.burn, wearer: 0 }); }
  }
  if (state.stage === 'charge') {
    // Every tap from every phone goes into one.
    const total = state.throwers.reduce((sum, index) => sum + state.th[index].pumps, 0), full = Math.max(1, state.throwers.filter(index => present(state, index)).length * CAKE.taps * charge / 8000);
    state.cake.charge = Math.min(1, total / full); state.cake.tiers = 1 + Math.floor(state.cake.charge * (CAKE.tiers - 1) + 1e-9);
    if (at >= frenzy + charge) {
      state.stage = 'cake';
      if (!fresh(state, now)) { state.stage = 'over'; state.cake.finishAt = now + 500; return; }
      Object.assign(state, { thrust: never(), punch: never(), cakeSelects: null });
      state.cake.id = fly(state, { kind: 'cake', by: HOUSE, from: ARENA.cakeFrom, to: [0, clamp(state.stand - .12, .85, 1.7), 0], ms: flightMs(state, CAKE.flightMs / 1000), tiers: state.cake.tiers }, now).id;
    }
  }
  // A big one that fizzled (the glasses dropped out) still ends the turn.
  if (state.stage === 'cake' && !state.flights.some(flight => flight.kind === 'cake') && !state.cake.finishAt) { state.stage = 'over'; state.cake.finishAt = now + 500; }
}
function runBots(state: State, now: number) {
  const newest = wearerNow(state), earlier = wearerAt(state, (state.history.latestMs ?? 0) - 150); if (!newest || !earlier) return;
  const seconds = .15, rand = () => random(state), reach = reachOf(state);
  for (const index of state.throwers) {
    const chef = state.th[index], bot = chef.bot; if (!bot) continue;
    if (state.stage === 'charge') { chef.pumps += botTaps(bot, now, rand); continue; }
    // Interrupted (creamed, the stage moved on), a computer chef starts its next wind-up from the beginning: nothing is thrown without one.
    if (chef.creamedAt || chef.fire || state.stage !== 'warm' && state.stage !== 'frenzy' || !state.line.includes(index)) { if (!chef.fire) { chef.aim = null; bot.windUntil = bot.idleUntil = 0; } continue; }
    const from = placeOf(state, index), [u, v] = aimOf(from, newest.head), [pu, pv] = aimOf(from, earlier.head), kind = chef.tray[0]?.kind ?? warmOf(state);
    if (state.volleyAt) { chef.aim = clampAim(warmOf(state), ...botVolley(bot, [u, v], rand), reach); chef.windAt ||= now; continue; }
    const move = botStep(bot, { now, readyAt: chef.readyAt, kind, head: [u, v], velocity: [(u - pu) / seconds, (v - pv) / seconds], flight: flightMs(state, AMMO[kind].flight) / 1000, random: rand });
    if (move.aim) { chef.aim = clampAim(kind, ...move.aim, reach); chef.windAt ||= now; } else { chef.aim = null; chef.windAt = 0; }
    if (move.fire) request(state, index, ...move.fire, now);
  }
}
/** One phone's held state: counters for throws, taps, wipes, swaps and orders, and the aim while a finger is down. */
function phone(state: State, index: number, input: PhoneInput, now: number, dt: number) {
  const chef = state.th[index], live = state.turns.phase === 'live', throwing = live && (state.stage === 'warm' || state.stage === 'frenzy'), counter = state.line.includes(index);
  // A fresh phone counts from zero. It can act before a neutral packet arrives, including after wearing the glasses.
  if (input.w !== chef.w) {
    const next = input.w === chef.w + 1; chef.w = input.w;
    // A fast rub finishes once. Remember it until the minimum time has elapsed.
    if (next && chef.creamedAt) {
      chef.wiped = true;
      if (now - chef.creamedAt >= CREAMED.minMs) chef.creamedAt = 0;
    }
  }
  // Nobody taps faster than sixteen times a second.
  chef.credit = Math.min(8, chef.credit + dt * 16);
  if (input.m !== chef.m) { const taps = Math.max(0, Math.min(input.m - chef.m, Math.floor(chef.credit))); chef.m = input.m; if (live && state.stage === 'charge') { chef.pumps += taps; chef.credit -= taps; chef.stat.taps += taps; } }
  // The other thing on the tray, for a chef who would rather throw that.
  if (input.s !== chef.s) { const next = input.s === chef.s + 1; chef.s = input.s; if (next && counter && !chef.fire && chef.tray.length > 1) chef.tray.reverse(); }
  // An order from the kitchen goes on the pass; ordering again before a chef has taken it changes it.
  if (input.o !== chef.o) {
    const kind = input.o === chef.o + 1 && throwing && !counter && state.throwers.includes(index) ? chef.cards[input.c] : undefined; chef.o = input.o;
    if (kind) { const waiting = state.pass.find(order => order.by === index); if (waiting) waiting.kind = kind; else state.pass.push({ kind, by: index }); dealCards(state, index); }
  }
  if (input.n !== chef.n) {
    const reason = input.n === chef.n + 1 ? request(state, index, input.f[0], input.f[1], now) : null;
    chef.n = input.n;
    chef.refusal = reason ? FLAG.refused | (reason === CROWDED ? FLAG.crowded : 0) : 0;
  }
  const aiming = throwing && counter && !!input.a && !chef.creamedAt;
  if (!chef.fire) { chef.aim = aiming ? clampAim(state.volleyAt ? warmOf(state) : chef.tray[0]?.kind ?? warmOf(state), input.a![0], input.a![1], reachOf(state), !state.volleyAt && chef.stars >= STARS && !state.gentle && airborne(state) <= ARENA.maxFlights - 3) : null; chef.windAt = aiming ? chef.windAt || now : 0; }
}
/** A turn is over: its best moments are cut from the tape and its numbers go into the evening's. */
function endTurn(state: State) {
  if (state.wearer < 0) return;
  for (const moment of new Set([state.best, state.side])) if (moment) state.clips.push({ ...cut(state, moment), rate: moment.rate });
  const people = state.throwers.filter(index => index < state.people), stat = state.th[state.wearer].stat;
  state.pots.push(state.turnScores[state.wearer]); state.shares.push(people.reduce((sum, index) => sum + state.turnScores[index], 0) / Math.max(1, people.length));
  stat.taken.push(state.tally.taken); stat.backs += state.tally.backs;
  state.rota = counterPlan(staff(state), state.shift, state.rota).resumeAt;
}
function cut(state: State, moment: Moment1) {
  const { rate: _rate, clip: _clip, ...replay } = moment;
  return moment.clip ??= cutClip(state.tape, replay, { turn: state.turns.turn, wearer: state.wearer, kitchen: state.kitchen, stand: state.stand, live: Math.round(state.liveAt), marks: [...state.marks], line: [...state.line] });
}
/** The evening is over: the best splats again, the awards, and the house evening things out between those who wore the glasses and those who never did. */
function curtain(state: State) {
  const house = state.wore.size < state.people ? houseCredit(state.pots, state.shares) : 0;
  for (let index = 0; index < state.people; index++) if (state.wore.has(index) ? house < 0 : house > 0) state.scores[index] += Math.abs(house);
  state.show = { clips: bestClips(state.clips), awards: awardsOf(state.th.slice(0, state.people).map(chef => chef.stat)), house };
  state.config.finaleMs = showMs(state.show) + SHOW.scoresMs;
}

export function tick(state: State, inputs: ReadonlyMap<string, Input>, now: number) {
  const dt = Math.min(.1, Math.max(0, (now - state.now) / 1000)); state.now = now;
  const input = inputs.get(state.headset), running = state.turns.phase === 'live' || state.turns.phase === 'paused';
  // The platform hands over the latest held input every step: a new object is a new pose.
  if (input?.k !== 'h') { state.packed = null; state.presence = null; state.busy = false; state.history.push(0, null, now); state.palms = {}; }
  else if (input !== state.lastInput) {
    const pose = unpackPose(input.p); state.history.push(input.t, pose, now); state.packed = input.p; state.presence = { worn: pose.worn, selects: pose.selects }; state.busy = !!input.b;
    const at = moment(pose), t = state.history.latestMs ?? now;
    for (const side of SIDES) {
      const hand = at[side]; if (!hand) { delete state.palms[side]; continue; }
      const p = inHead(at, hand), before = state.palms[side], last = state.seen[side], gap = last ? (t - last.t) / 1000 : 0;
      // Wiping: a hand that crosses in front of the face takes the cream under it, and fans out a chili.
      if (wipe(state.cream, before ? before.p : null, p, before ? (t - before.t) / 1000 : 0, state.tune.wipeFar / 100, state.tune.wipeSpeed)) state.fire = null;
      state.palms[side] = { p, t }; state.handsSeen = true;
      state.seen[side] = { t, p: hand, v: last && gap > 0 && gap <= .12 ? [(hand[0] - last.p[0]) / gap, (hand[1] - last.p[1]) / gap, (hand[2] - last.p[2]) / gap] : [0, 0, 0] };
    }
    if (running) tapePose(state.tape, t, input.p);
  }
  state.lastInput = input ?? null; const presence = state.presence;
  for (const index of state.throwers) { const chef = state.th[index]; if (chef.bot) continue; const held = inputs.get(state.roster[index].id); if (held?.k === 'p') phone(state, index, held, now, dt); else if (!chef.fire) { chef.aim = null; chef.windAt = 0; } }
  // A wearer with a panel open, or measuring their swat, is not ready: a pinch then is not "go", the turn does not start itself, and nobody is asked to skip them.
  if (state.turns.phase === 'ready' && (state.busy || state.calib)) {
    // Keep the skip timer off the result card, but honor its "Pinch to start" prompt.
    state.turns.phaseAt = state.namedAt = now;
    if (presence && (state.busy || !state.calib?.doneAt)) state.turns.selects = presence.selects;
  }
  for (const event of stepXrTurns(state.turns, now, presence, state.config, id => state.connected.has(id))) {
    if (event === 'start') beginLive(state, now);
    else if (event === 'pause' || event === 'timeout' || event === 'abandon') { for (const flight of state.flights.slice()) conclude(state, flight, 'void', Math.min(now, flight.ends)); state.volleyAt = 0; for (const chef of state.th) { Object.assign(chef, { aim: null, fire: null, windAt: 0 }); if (chef.bot) chef.bot.windUntil = 0; } }
    else if (event === 'resume') { for (const index of state.line) state.th[index].readyAt = Math.max(state.th[index].readyAt, now + 800); if (state.lesson) state.lesson.at = Math.max(state.lesson.at, now + 600); }
    else if (event === 'next' || event === 'finale') seatTurn(state);
  }
  if (state.turns.phase === 'live') {
    runBots(state, now); direct(state, now, dt); release(state, now);
    if (state.cake.finishAt && now >= state.cake.finishAt) finishXrTurn(state.turns, now);
  } else if (state.turns.phase === 'ready' && state.calib) calibrate(state, now);
  else if (state.calib) { state.calib = null; state.rev++; }
  decide(state, now);
  // Cream slides off by itself, quickly once the turn is over so the recap can be read.
  drip(state.cream, state.turns.phase === 'paused' || state.stage === 'lesson' ? 0 : state.turns.phase !== 'live' || state.stage === 'over' ? dt * 8 : dt * dripRate(coverage(state.cream), state.handsSeen), state.tune.drip);
  for (const moment of [state.best, state.side]) if (moment && !moment.clip && now >= moment.at + CLIP.after) cut(state, moment);
  // Every screen learns of a new phase at once, with whatever it brings: the turn's clip, the evening's show.
  if (state.turns.phase !== state.phase) { state.phase = state.turns.phase; if (state.phase === 'recap') endTurn(state); if (state.phase === 'finale') curtain(state); state.rev++; }
}
export function act(state: State, playerId: string, action: Action, now: number) {
  state.now = now;
  const index = state.roster.findIndex(person => person.id === playerId && !person.bot), wearing = playerId === state.headset || index >= 0 && index === state.wearer;
  // Tuning is for whoever wears the glasses, at any moment of the evening.
  if (action.type === 'tune') {
    if (!wearing) throw new Error('Tuning is for whoever wears the glasses.');
    if (action.key === 'reset') state.tune = tuned(state.settings.tune); else state.tune[action.key] = snapTune(action.key, action.value);
    state.rev++; return;
  }
  if (action.turn !== state.turns.turn) throw new Error('That turn is over.');
  if (action.type === 'gentle' || action.type === 'taught' || action.type === 'calibrate') {
    if (!wearing) throw new Error('That is for whoever wears the glasses this turn.');
    if (state.turns.phase !== 'handoff' && state.turns.phase !== 'ready') throw new Error('The turn has already started.');
    if (action.type === 'gentle' && state.settings.gentle) throw new Error('Gentle turns are on for everyone.');
    if (action.type === 'calibrate') {
      if (state.turns.phase !== 'ready') throw new Error('Put the glasses on first.');
      for (const flight of state.flights.slice()) conclude(state, flight, 'void', now);
      state.calib = state.calib && !state.calib.doneAt ? null : { got: [], lobs: 0, at: now + 900, id: 0, peak: 0, speed: 0, doneAt: 0 };
    } else { const who = action.type === 'gentle' ? state.gentleBy : state.taught; if (!who.delete(state.wearer)) who.add(state.wearer); state.gentle = state.settings.gentle || state.gentleBy.has(state.wearer); }
    state.rev++; return;
  }
  if (action.type === 'start') {
    // The wearer's own phone can start the turn if a pinch is not being recognised.
    if (!wearing) throw new Error('Only the person wearing the glasses starts the turn.');
    if (!startXrTurn(state.turns, now, state.config)) throw new Error(state.turns.phase === 'handoff' ? 'Put the glasses on first.' : 'The turn has already started.');
    beginLive(state, now); return;
  }
  if (action.type === 'skip') {
    // The person named can pass; anyone can move things on once the room has waited a while for them.
    if (index !== state.wearer && now - state.namedAt < SKIP_AFTER_MS) throw new Error('Give them a moment to put the glasses on.');
    if (state.people < 2 || !skipXrTurn(state.turns, now, id => state.connected.has(id))) throw new Error('This turn cannot be skipped now.');
    seatTurn(state); return;
  }
  if (state.turns.phase !== 'finale') throw new Error('Wait for the final scores.');
  restartXrTurns(state.turns, evening(state), now);
  for (const chef of state.th) { chef.stat = newStat(); chef.stars = 0; }
  Object.assign(state, { scores: state.roster.map(() => 0), clips: [], show: null, pots: [], shares: [], wore: new Set() }); state.config.finaleMs = SHOW.scoresMs; random(state); seatTurn(state);
}

export function view(state: State, now: number): View {
  const order = state.turns.order.map(id => state.roster.findIndex(person => person.id === id)), { frenzy, charge } = plan(state), at = played(state, now), phase = state.turns.phase, live = phase === 'live' || phase === 'paused', counter = new Set(state.line);
  const base: Base = {
    roster: state.roster.map(person => ({ ...person })), throwers: [...state.throwers], line: [...state.line], next: [...state.next], wearer: state.wearer, order,
    length: state.settings.length, rule: state.settings.rule, kitchen: state.kitchen, music: state.settings.music, gentle: state.gentle, ...(state.settings.gentle && { gentleForAll: true }), teach: state.settings.lesson && state.wearer >= 0 && !state.taught.has(state.wearer), headset: state.headset, tune: { ...state.tune },
    clip: phase === 'recap' ? state.best?.clip ?? null : null, show: phase === 'finale' || phase === 'done' ? state.show : null,
  };
  // Where somebody's order has got to: on the pass, on a chef's tray, or in the air.
  const order1 = (index: number): [number, number] => {
    const waiting = state.pass.find(item => item.by === index); if (waiting) return [KINDS.indexOf(waiting.kind) + 1, -1];
    for (const chef of state.line) { const item = state.th[chef].tray.find(item => item.o === index); if (item) return [KINDS.indexOf(item.kind) + 1, chef]; }
    const flying = state.flights.find(flight => flight.o === index); return flying ? [KINDS.indexOf(flying.kind) + 1, -2] : [0, -1];
  };
  const air = airborne(state);
  const next = phase === 'recap' ? xrNextWearer(state.turns, id => state.connected.has(id)) : null;
  const flags = (chef: Chef) => {
    const [item, next] = chef.tray;
    const swap = item && next && (item.kind !== next.kind || item.g !== next.g || item.o !== next.o);
    return chef.refusal | (item?.g ? FLAG.gold : 0) | (next?.g ? FLAG.nextGold : 0) |
      (swap ? FLAG.swap : 0) | (air >= ARENA.maxFlights ? FLAG.full : 0) |
      (chef.stars >= STARS && !state.gentle ? air <= ARENA.maxFlights - 3 ? FLAG.special : FLAG.saved : 0);
  };
  const until = (t: number) => t > now ? Math.round(t) : 0, lesson = state.lesson, calib = state.calib, held = state.gadget;
  return {
    rev: state.rev, base, turn: state.turns.turn, phase, phaseAt: Math.round(state.turns.phaseAt),
    // The clock the room watches counts down to the big one, then to its launch.
    left: Math.round(!live ? phase === 'handoff' || phase === 'ready' ? frenzy : 0 : state.stage === 'charge' ? Math.max(0, frenzy + charge - at) : Math.max(0, frenzy - at)), stage: state.stage,
    pose: state.packed, poseAt: Math.round(state.history.latestMs ?? 0), stand: state.stand,
    th: state.th.map((chef, index) => counter.has(index) ? [Math.round(chef.readyAt), KINDS.indexOf(chef.tray[0]?.kind ?? warmOf(state)), KINDS.indexOf(chef.tray[1]?.kind ?? warmOf(state)), Math.round(chef.windAt), Math.round((chef.fire?.u ?? chef.aim?.[0] ?? 0) * 1000), Math.round((chef.fire?.v ?? chef.aim?.[1] ?? 0) * 1000), Math.round(chef.fire?.at ?? 0), Math.round(chef.creamedAt), flags(chef), chef.tray[0]?.o ?? -1] : [0, 0, 0, 0, 0, 0, 0, Math.round(chef.creamedAt), 0, -1]),
    kt: state.th.flatMap((chef, index) => [packCards(chef.cards), ...order1(index), Math.max(0, chef.n), chef.pumps, chef.stars]), hits: state.th.map(chef => chef.stat.hits),
    shots: state.flights.map(({ checked: _checked, ends: _ends, near: _near, threat: _threat, ...shot }) => shot), results: state.results.map(result => ({ ...result })),
    cream: packBlobs(state.cream), fire: until(state.fire?.until ?? 0), marks: [...state.marks], clean: state.clean,
    volleyAt: Math.round(state.volleyAt), shiftAt: state.shiftAt,
    gadget: held && held.until > now ? [KINDS.indexOf(held.kind), Math.round(held.until), state.spray, held.side === 'left' ? 1 : held.side === 'right' ? 2 : 0] : [-1, 0, -1, 0],
    stuck: [until(state.stuck.left), until(state.stuck.right)],
    cake: [Math.round(state.cake.charge * 100), state.cake.tiers, phase === 'live' && state.stage === 'charge' ? Math.round(now + frenzy + charge - at) : 0],
    lesson: lesson && [lesson.step, lesson.passed, lesson.tries], calib: calib && [calib.got.length, CALIB.want, calib.speed],
    scores: [...state.scores], turnScores: [...state.turnScores], tally: { ...state.tally },
    ...(phase === 'ready' && state.config.readyMs > 0 && !state.calib && !state.busy && state.presence?.worn && { autoStartAt: Math.round(state.turns.phaseAt + state.config.readyMs) }),
    ...(next && { nextWearer: state.roster.findIndex(person => person.id === next) }),
    skipAt: state.people > 1 && (phase === 'handoff' || phase === 'ready') ? Math.round(state.namedAt + SKIP_AFTER_MS) : 0,
  };
}
/** People only: the glasses are a device and computer chefs never win. */
export function outcome(state: State): Outcome {
  const rows = standings(state.roster, state.scores).map(({ person, score, rank }) => ({ playerId: person.id, score, rank }));
  return { complete: state.turns.phase === 'done', winners: rows.filter(row => row.rank === 1).map(row => row.playerId), rows };
}
