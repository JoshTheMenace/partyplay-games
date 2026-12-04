/**
 * The authoritative game: the wearer's stamped head history, flights and their verdicts, cream on the visor and on the
 * throwers, the shape of a turn (warm-up, frenzy with volleys and the cream cannon, the big cake), scores and the turn
 * director's events. Pure state plus functions; `server.ts` adapts it to GameRules.
 */
import type { Outcome, RoundContext } from '../../../party-contract/src/index';
import { PoseHistory, XR_TURN_DEFAULTS, computerPlayers, createXrTurns, finishXrTurn, forward, restartXrTurns, rotate, skipXrTurn, splitXrSeats, startXrTurn, stepXrTurns, unpackPose, xrRemainingMs, xrTurnOrder, xrWearer, type Quat, type Vec3, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { botStep, botTaps, botVolley, newBot, type Bot } from './bot';
import { HAND_PAD, HEAD_PAD, clearance, closestPass, shotAt, shotEnds } from './flight';
import { AMMO, ARENA, CAKE, CANNON, CREAMED, HOUSE, KINDS, MIN_THROWERS, NET, PLAN, POINTS, SWING_MS, TRAYS, VOLLEY_MS, WEARER, aimOf, aimPoint, clampAim, place, placeAngles, reloadScale, turnMsOf, type Action, type Base, type Input, type Kind, type Person, type PhoneInput, type Replay, type Result, type Settings, type Shot, type Stage, type Tally, type Verdict, type View } from './model';
import { drip, packBlobs, splat, wipe, type Blob } from './visor';

/** The wearer at one instant, in the stage frame: eyes, the head sphere's centre, rotation, hands (palms where the device reports them, else index fingertips) and the pinch. */
type Moment = { eye: Vec3; q: Quat; head: Vec3; left?: Vec3; right?: Vec3; ray: { o: Vec3; d: Vec3 }; select: boolean; selects: number };
type Flight = Shot & { /** Instants up to here have been decided. */ checked: number; /** Server time the flight is over. */ ends: number; /** Closest it has come to touching the head. */ near: number; /** It would have hit a head that stood still. */ threat: boolean };
type Thrower = {
  readyAt: number; tray: Kind[];
  /** The phone's counters as last seen (−1: not heard from yet): throws, taps on the cake, wipes. */
  n: number; m: number; w: number;
  aim: [number, number] | null; windAt: number;
  /** A throw on its way out of the hand. */
  fire: { at: number; u: number; v: number; volley: boolean } | null;
  creamedAt: number; pumps: number; credit: number; soak: number; bot: Bot | null;
  /** Already hosed by the cream cannon the wearer is holding: doing it again is funny, but scores nothing. */
  hosed: boolean;
};
export type State = {
  settings: Settings; random: number; now: number;
  headset: string; roster: Person[]; people: number; connected: Set<string>;
  turns: XrTurns; config: XrTurnConfig;
  rev: number; throwers: number[]; wearer: number;
  /** When this turn's wearer was named. */
  namedAt: number;
  packed: number[] | null; lastInput: Input | null; presence: { worn: boolean; selects: number } | null;
  /** A second of stamped poses: flights are judged against where the head was, not where it was last heard. */
  history: PoseHistory;
  flights: Flight[]; nextId: number; results: Result[];
  th: Thrower[];
  scores: number[]; turnScores: number[]; tally: Tally;
  stage: Stage; stand: number; liveAt: number;
  cream: Blob[]; marks: number[]; clean: number;
  /** Each hand in the head's own axes when it was last heard, for wiping. */
  palms: { left?: { p: Vec3; t: number }; right?: { p: Vec3; t: number } };
  /** Play times at which a volley is still owed, and the server time of the one that has been called. */
  volleys: number[]; volleyAt: number;
  canDue: boolean; cannonUntil: number; spray: number;
  cake: { charge: number; tiers: number; id: number; finishAt: number };
  /** When each hand last moved fast, and when each last landed on the cake; the pinch count as the cake came into reach. */
  thrust: { left: number; right: number }; punch: { left: number; right: number }; swatAt: { left: number; right: number }; cakeSelects: number | null;
  best: (Replay & { rate: number }) | null; replay: Replay | null;
};
const emptyTally = (): Tally => ({ taken: 0, shaves: 0, backs: 0, creamed: 0, cake: 0 });
/** How long the room waits for a named wearer before anyone may skip them. */
export const SKIP_AFTER_MS = 12000;
export const random = (state: { random: number }) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const round3 = (v: Vec3) => v.map(n => Math.round(n * 1000) / 1000) as Vec3;
const newThrower = (bot: Bot | null): Thrower => ({ readyAt: 0, tray: [...TRAYS.warm], n: -1, m: -1, w: -1, aim: null, windAt: 0, fire: null, creamedAt: 0, pumps: 0, credit: 0, soak: 0, bot, hosed: false });

export function createState(ctx: RoundContext, settings: Settings): State {
  // The contract test creates rounds with no lobby choices: then the first seat stands for the glasses.
  const split = splitXrSeats(ctx.players), headset = split.headset ?? ctx.players[0], people = ctx.players.filter(player => player.id !== headset.id);
  const seated: Person[] = (people.length ? people : [headset]).map(({ id, name, color }) => ({ id, name, color }));
  // Each turn one person wears, so the most throwers any turn has is everyone else.
  const bots = settings.bots === 'auto' ? computerPlayers(Math.max(0, MIN_THROWERS - Math.max(0, people.length - 1))) : [];
  const roster: Person[] = [...seated, ...bots.map(({ id, name, color }) => ({ id, name, color, bot: true as const }))];
  const state: State = {
    settings, random: ctx.seed >>> 0 || 1, now: ctx.nowMs, headset: headset.id, roster, people: seated.length, connected: new Set(ctx.players.map(player => player.id)),
    turns: createXrTurns(xrTurnOrder(seated.map(person => person.id), ctx.seed), ctx.nowMs),
    // The turn ends itself when the cake has landed; the director's own clock is only the backstop.
    config: { ...XR_TURN_DEFAULTS, turnMs: turnMsOf(settings.length) + 1500, recapMs: 12000, finaleMs: 25000, readyMs: 30000, graceMs: 1500, abandonMs: 90000 },
    rev: 0, throwers: [], wearer: -1, namedAt: ctx.nowMs, packed: null, lastInput: null, presence: null, history: new PoseHistory(NET.historyMs, NET.trustMs), flights: [], nextId: 1, results: [],
    th: roster.map((person, index) => newThrower(person.bot ? newBot(index - seated.length) : null)),
    scores: roster.map(() => 0), turnScores: roster.map(() => 0), tally: emptyTally(), stage: 'warm', stand: 1.6, liveAt: 0, cream: [], marks: [], clean: 0, palms: {},
    volleys: [], volleyAt: 0, canDue: false, cannonUntil: 0, spray: -1, cake: { charge: 0, tiers: 1, id: 0, finishAt: 0 }, thrust: { left: -1e9, right: -1e9 }, punch: { left: -1e9, right: -1e9 }, swatAt: { left: -1e9, right: -1e9 }, cakeSelects: null, best: null, replay: null,
  };
  seatTurn(state); return state;
}
/** Work out who stands where for the current turn, and wipe the slate. */
function seatTurn(state: State) {
  const wearerId = xrWearer(state.turns); state.wearer = wearerId ? state.roster.findIndex(person => person.id === wearerId) : -1;
  // Everyone but the wearer throws. Alone, the glasses' seat is the player and never a thrower, not even in the finale.
  state.throwers = state.roster.map((_, index) => index).filter(index => index !== state.wearer && state.roster[index].id !== state.headset);
  for (const [index, thrower] of state.th.entries()) state.th[index] = { ...newThrower(thrower.bot && newBot(index - state.people)), n: thrower.n, m: thrower.m, w: thrower.w };
  Object.assign(state, { turnScores: state.roster.map(() => 0), tally: emptyTally(), flights: [], results: [], stage: 'warm', cream: [], marks: [], clean: 0, palms: {}, volleys: [], volleyAt: 0, canDue: false, cannonUntil: 0, spray: -1, cake: { charge: 0, tiers: 1, id: 0, finishAt: 0 }, thrust: { left: -1e9, right: -1e9 }, punch: { left: -1e9, right: -1e9 }, swatAt: { left: -1e9, right: -1e9 }, cakeSelects: null, best: null, replay: null, namedAt: state.now });
  state.rev++;
}
const shuffled = (state: State, tray: readonly Kind[]): Kind[] => { const out = [...tray]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random(state) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
const plan = (state: Pick<State, 'settings'>) => PLAN[state.settings.length];
/** Milliseconds of play so far this turn: it stops while the turn is paused. */
export const played = (state: Pick<State, 'turns' | 'config'>, now: number) => state.config.turnMs - xrRemainingMs(state.turns, now, state.config);
const award = (state: State, index: number, points: number) => { if (index >= 0 && points) { state.scores[index] += points; state.turnScores[index] += points; } };
function beginLive(state: State, now: number) {
  const eye = wearerNow(state)?.eye[1];
  state.stand = Math.round(clamp(eye ?? 1.6, ARENA.standMin, ARENA.standMax) * 100) / 100; state.liveAt = now; state.stage = 'warm'; state.volleys = [...plan(state).volleys]; state.canDue = true;
  // Spotless to begin with: every splat taken costs one of these.
  state.clean = plan(state).clean; award(state, state.wearer, state.clean);
  // A breath before the first throw, staggered so a room of phones does not fire as one.
  for (const index of state.throwers) { state.th[index].readyAt = now + 1200 + random(state) * 800; state.th[index].tray = [...TRAYS.warm]; }
}
export const placeOf = (state: Pick<State, 'throwers'>, index: number) => place(placeAngles(state.throwers.length)[state.throwers.indexOf(index)] ?? 0);
const reload = (state: State) => plan(state).reload[state.stage === 'warm' ? 0 : 1] * reloadScale(state.throwers.length);

function moment(pose: XrPose): Moment {
  const back = forward(pose.head.q), eye = pose.head.p, left = pose.palms?.left ?? pose.hands?.left, right = pose.palms?.right ?? pose.hands?.right;
  return { eye, q: pose.head.q, head: [eye[0] - back[0] * ARENA.headBack, eye[1] - back[1] * ARENA.headBack, eye[2] - back[2] * ARENA.headBack], ...(left ? { left } : {}), ...(right ? { right } : {}), ray: pose.ray, select: pose.select, selects: pose.selects };
}
/** The wearer at instant `t`, interpolated between stamped poses. Beyond the newest pose the head stands where it was last heard. */
export const wearerAt = (state: Pick<State, 'history'>, t: number): Moment | null => { const pose = state.history.at(t); return pose && moment(pose); };
/** The wearer as last heard. */
export const wearerNow = (state: Pick<State, 'history'>) => wearerAt(state, state.history.latestMs ?? 0);
const fresh = (state: State, now: number) => state.history.latestMs !== null && now - state.history.latestMs <= NET.staleMs;
const SPEED_MS = 30;
/** How fast a hand is moving at `t`, from where it was a pose period earlier. */
function handSpeed(state: State, at: Moment, side: 'left' | 'right', t: number) { const before = wearerAt(state, t - SPEED_MS)?.[side]; return before ? distance(at[side]!, before) / (SPEED_MS / 1000) : 0; }
/** A point in the head's own axes: right, up, back of the eyes. */
const inHead = (at: Moment, point: Vec3): Vec3 => rotate([-at.q[0], -at.q[1], -at.q[2], at.q[3]], [point[0] - at.eye[0], point[1] - at.eye[1], point[2] - at.eye[2]]);

/** Cream a thrower: their phone is covered until they wipe it, and their arm comes down. */
function cream(state: State, index: number, at: number) {
  const thrower = state.th[index]; if (!thrower || thrower.creamedAt) return;
  Object.assign(thrower, { creamedAt: at, aim: null, fire: null, windAt: 0, soak: 0 }); state.tally.creamed++;
}
/** The wearer takes one: cream on the visor, a mark on the avatar, and spotless points gone. */
function splatter(state: State, flight: Flight, p: Vec3, at: number, cost: number) {
  state.cream.push(...splat(flight.kind, p, state.nextId, random(state) * 6.28)); state.nextId += 8; drip(state.cream, 0);
  const far = Math.hypot(p[0], p[1], p[2]) || 1, mark = flight.kind === 'cake' ? [127, 127] : [Math.round(clamp(p[0] / far, -1, 1) * 100), Math.round(clamp(p[1] / far, -1, 1) * 100)];
  if (state.marks.length < 4 * 30) state.marks.push(KINDS.indexOf(flight.kind), ...mark, Math.round((at - state.liveAt) / 100));
  const lost = Math.min(state.clean, cost); state.clean -= lost; award(state, state.wearer, -lost); state.tally.taken++;
}
/** How good a moment is to watch again. */
const rate = (verdict: Verdict, flight: Flight, p: Vec3) => verdict === 'punch' || verdict === 'land' ? 100 : verdict === 'creamed' ? 55 : verdict === 'hit' ? (flight.v ? 62 : flight.kind === 'pizza' || flight.kind === 'baguette' ? 36 : flight.kind === 'tomato' ? 26 : 30) + 8 * (1 - Math.min(1, Math.hypot(p[0], p[1]) / .12)) : verdict === 'soak' ? 20 : verdict === 'back' ? 12 : 0;
function conclude(state: State, flight: Flight, verdict: Verdict, at: number) {
  state.flights.splice(state.flights.indexOf(flight), 1);
  // Where the flight was, as the wearer saw it: right, up and back of the eyes. The visor splat lands there.
  const then = wearerAt(state, at), where = shotAt(flight, at), p: Vec3 = then ? round3(inHead(then, where)) : [0, 0, -1], tiers = flight.tiers ?? 1;
  let thrower = 0, wearer = 0;
  if (verdict === 'hit') { thrower = POINTS.hit + (flight.v ? POINTS.volley : 0); splatter(state, flight, p, at, 1); }
  else if (verdict === 'soak') { thrower = POINTS.soak; splatter(state, flight, p, at, 1); }
  else if (verdict === 'shave') state.tally.shaves++;
  else if (verdict === 'pop') wearer = POINTS.pop;
  else if (verdict === 'caught') { state.cannonUntil = at + CANNON.ms; for (const thrower of state.th) thrower.hosed = false; }
  else if (verdict === 'creamed') cream(state, flight.at!, at);
  else if (verdict === 'back') {
    wearer = POINTS.back; state.tally.backs++;
    // Back where it came from, flat and fast. Whoever threw it cannot duck.
    if (state.throwers.includes(flight.by)) { const target = placeOf(state, flight.by).at, shot: Shot = { id: state.nextId++, kind: flight.kind, by: WEARER, t0: Math.round(at), from: round3(where), to: [target[0], 1.22, target[2]], ms: 520, at: flight.by }; state.flights.push({ ...shot, checked: shot.t0, ends: shot.t0 + shot.ms, near: Infinity, threat: false }); }
  } else if (verdict === 'punch') { wearer = POINTS.cakePunch + tiers; state.tally.cake = 1; for (const index of state.throwers) { state.th[index].creamedAt = 0; cream(state, index, at + CAKE.backMs); } }
  else if (verdict === 'land') { thrower = POINTS.cakeLand + tiers; state.tally.cake = -1; splatter(state, flight, p, at, 1 + tiers); }
  const result: Result = { id: flight.id, kind: flight.kind, by: flight.by, verdict, at: Math.round(at), p, thrower, wearer, ...(flight.v ? { v: 1 as const } : {}), ...(flight.at !== undefined ? { on: flight.at } : {}) };
  state.results.push(result); if (state.results.length > 10) state.results.shift();
  // The cake belongs to everyone who helped charge it.
  if (verdict === 'land') for (const index of state.throwers) { if (state.th[index].pumps > 0) award(state, index, thrower); } else award(state, flight.by, thrower);
  award(state, state.wearer, wearer);
  const worth = rate(verdict, flight, p); if (worth > 0 && worth >= (state.best?.rate ?? 0)) state.best = { rate: worth, at: result.at, id: flight.id, verdict, kind: flight.kind, by: flight.by === WEARER ? flight.at! : flight.by };
  if (flight.kind === 'cake') { state.stage = 'over'; state.cake.finishAt = Math.max(state.now, at) + CAKE.lingerMs; }
}
/** The big cake at one instant: two hands landing on it together send it back; otherwise it buries the head it reaches. */
function cakeAt(state: State, flight: Flight, at: Vec3, head: Moment, t: number): Verdict | null {
  const sides = (['left', 'right'] as const).filter(side => head[side]), near = clearance(flight, at, head.head, 0);
  for (const side of sides) {
    // A punch is a hand thrown at the cake. Wiping cream off, or flapping, moves a hand across it and is not one.
    const hand = head[side]!, before = wearerAt(state, t - SPEED_MS)?.[side], far = distance(at, hand) || 1;
    const toward = before ? ((hand[0] - before[0]) * (at[0] - hand[0]) + (hand[1] - before[1]) * (at[1] - hand[1]) + (hand[2] - before[2]) * (at[2] - hand[2])) / far / (SPEED_MS / 1000) : 0;
    if (toward >= CAKE.punchSpeed) state.thrust[side] = t;
    if (t - state.thrust[side] <= 350 && clearance(flight, at, hand, HAND_PAD + CAKE.reach) < 0) state.punch[side] = t;
  }
  // One tracked hand is enough when the other is out of the cameras' sight; with no hand tracked at all, a pinch as it arrives.
  if (sides.length ? sides.every(side => t - state.punch[side] <= CAKE.pairMs) : near < 1.2 && (state.cakeSelects ??= head.selects) !== head.selects) return 'punch';
  return clearance(flight, at, head.head, HEAD_PAD + .2) < 0 ? 'land' : t >= flight.ends ? 'wide' : null;
}
/** Decide every instant of every flight for which the head is known, or has been waited for long enough. */
function decide(state: State, now: number) {
  // Something swatted back needs no head: it arrives when it arrives.
  for (const flight of state.flights.slice()) if (flight.by === WEARER && now >= flight.ends) conclude(state, flight, 'creamed', flight.ends);
  const latest = state.history.latestMs, incoming = () => state.flights.filter(flight => flight.by !== WEARER);
  // A silent head is not fair game: whatever is in the air fizzles.
  if (latest === null || now - latest > NET.staleMs) { for (const flight of incoming()) conclude(state, flight, 'void', Math.min(now, flight.ends)); return; }
  // Judge only instants the head is known for, but never wait longer than the policy allows.
  const limit = Math.max(Math.min(now, latest), now - NET.waitMs);
  for (const flight of incoming()) {
    while (flight.checked < limit && state.flights.includes(flight)) {
      const t = flight.checked = Math.min(limit, flight.ends, flight.checked + NET.stepMs), at = shotAt(flight, t), head = wearerAt(state, t)!, gap = clearance(flight, at, head.head, HEAD_PAD);
      // A lob is coming down as it arrives: once it has gone by, it must not clip the back of a head that ducked under it.
      const dx = flight.to[0] - flight.from[0], dz = flight.to[2] - flight.from[2], over = t >= flight.ends || ((at[0] - head.head[0]) * dx + (at[2] - head.head[2]) * dz) / (Math.hypot(dx, dz) || 1) > ARENA.past;
      flight.near = Math.min(flight.near, gap);
      if (flight.kind === 'cake') { const verdict = cakeAt(state, flight, at, head, t); if (verdict) conclude(state, flight, verdict, t); continue; }
      const can = flight.kind === 'can', hand = (['left', 'right'] as const).find(side => head[side] && (can ? distance(at, head[side]!) < ARENA.catchHand : t - state.swatAt[side] >= ARENA.swatRestMs && clearance(flight, at, head[side]!, HAND_PAD) < 0 && handSpeed(state, head, side, t) >= ARENA.swatSpeed));
      if (can) { if (hand || distance(at, head.head) < ARENA.catchHead) conclude(state, flight, 'caught', t); else if (over) conclude(state, flight, 'lost', t); continue; }
      const balloon = flight.kind === 'balloon';
      // Swatted, a balloon bursts on the hand and anything else goes back where it came from.
      if (hand) { state.swatAt[hand] = t; conclude(state, flight, balloon ? 'pop' : 'back', t); }
      else if (gap < 0) conclude(state, flight, 'hit', t);
      else if (over) conclude(state, flight, balloon && distance(at, head.head) < ARENA.splash ? 'soak' : !balloon && flight.near < ARENA.shave ? 'shave' : flight.threat ? 'dodge' : 'wide', t);
    }
  }
}
function fly(state: State, shot: Omit<Shot, 'id' | 't0' | 'from' | 'to'> & { from: Vec3; to: Vec3 }, now: number) {
  const record: Shot = { ...shot, id: state.nextId++, t0: Math.round(now), from: round3(shot.from), to: round3(shot.to) }, head = wearerNow(state)?.head;
  state.flights.push({ ...record, checked: record.t0, ends: record.t0 + shotEnds(record) * 1000, near: Infinity, threat: !!head && closestPass(record, head) < (shot.kind === 'balloon' ? ARENA.splash - AMMO.balloon.rx - HEAD_PAD : 0) });
  return record;
}
const airborne = (state: State) => state.flights.filter(flight => flight.by >= 0).length + state.th.filter(thrower => thrower.fire).length;
/** A thrower asks to throw. Returns the reason it is refused, or null: the throw then leaves the hand after the swing. */
export function request(state: State, by: number, u: number, v: number, now: number): string | null {
  if (state.turns.phase !== 'live') return state.turns.phase === 'paused' ? 'Paused: the glasses dropped out.' : 'Wait for the turn to start.';
  if (!state.throwers.includes(by)) return by === state.wearer ? 'You are wearing the glasses this turn.' : 'You are not throwing this turn.';
  if (!Number.isFinite(u) || !Number.isFinite(v)) return 'Bad aim.';
  const thrower = state.th[by];
  if (state.stage !== 'warm' && state.stage !== 'frenzy') return 'The big cake is coming. Tap to charge it!';
  if (thrower.creamedAt) return 'Wipe your screen first.';
  if (state.volleyAt) return 'Hold your aim for the volley.';
  if (thrower.fire) return 'Already throwing.';
  if (now < thrower.readyAt) return 'Still reloading.';
  if (airborne(state) >= ARENA.maxFlights) return 'The air is full. Wait a beat.';
  if (!fresh(state, now)) return 'The glasses dropped out. Hold fire.';
  const [cu, cv] = clampAim(thrower.tray[0] ?? 'pie', u, v, state.stand);
  thrower.fire = { at: now + SWING_MS, u: cu, v: cv, volley: false }; thrower.windAt ||= now; thrower.readyAt = now + SWING_MS + reload(state);
  return null;
}
/** Throws whose swing is over leave the hand. */
function release(state: State, now: number) {
  for (const index of state.throwers) {
    const thrower = state.th[index], fire = thrower.fire; if (!fire || now < fire.at) continue;
    thrower.fire = null; thrower.windAt = 0; if (thrower.bot) thrower.aim = null;
    if (!fresh(state, now)) continue;
    const from = placeOf(state, index), kind: Kind = fire.volley ? 'pie' : thrower.tray.shift() ?? 'pie';
    if (thrower.tray.length < 2) thrower.tray.push(...shuffled(state, state.stage === 'warm' ? TRAYS.warm : TRAYS.frenzy));
    fly(state, { kind, by: index, from: from.hand, to: aimPoint(from, fire.u, fire.v), ms: fire.volley ? 1150 : AMMO[kind].flight * 1000, ...(fire.volley ? { v: 1 as const } : {}) }, now);
  }
}
/** The turn's shape: stages, volleys, the cream cannon and the big cake. */
function direct(state: State, now: number, dt: number) {
  const { warm, frenzy, charge, can } = plan(state), at = played(state, now), eye = wearerNow(state)?.eye, clear = () => { for (const index of state.throwers) Object.assign(state.th[index], { aim: null, fire: null, windAt: 0 }); };
  if (state.stage === 'warm' && at >= warm) { state.stage = 'frenzy'; for (const index of state.throwers) state.th[index].tray = shuffled(state, TRAYS.frenzy); }
  if (state.stage === 'frenzy') {
    if (at >= frenzy) { state.stage = 'charge'; state.volleyAt = 0; state.cannonUntil = 0; state.spray = -1; clear(); for (const index of state.throwers) Object.assign(state.th[index], { creamedAt: 0, pumps: 0 }); return; }
    // A volley: everybody holds an aim, and everybody still aiming when the count ends throws a pie at the same instant.
    if (!state.volleyAt && state.volleys.length && at >= state.volleys[0] - VOLLEY_MS && at < frenzy - 2000) { state.volleys.shift(); state.volleyAt = now + VOLLEY_MS; for (const index of state.throwers) { const thrower = state.th[index]; thrower.fire = null; if (thrower.bot) thrower.bot.windUntil = 0; } }
    if (state.volleyAt && now >= state.volleyAt - SWING_MS) {
      for (const index of state.throwers) { const thrower = state.th[index]; if (thrower.aim && !thrower.creamedAt && !thrower.fire) { thrower.fire = { at: state.volleyAt, u: thrower.aim[0], v: thrower.aim[1], volley: true }; thrower.readyAt = state.volleyAt + reload(state); } }
      if (now >= state.volleyAt) state.volleyAt = 0;
    }
    // The house lobs the cream cannon beside the head, toward the middle of the ring, so catching it is a reach and never a step.
    if (state.canDue && at >= can && eye && fresh(state, now)) {
      state.canDue = false; const side = eye[0] > .1 ? -1 : eye[0] < -.1 ? 1 : random(state) < .5 ? -1 : 1;
      fly(state, { kind: 'can', by: HOUSE, from: ARENA.house, to: [clamp(eye[0] + side * (.3 + random(state) * .08), -.5, .5), clamp(eye[1] - .12 + random(state) * .16, 1.05, 1.85), clamp(eye[2] - .12, -.3, .1)], ms: AMMO.can.flight * 1000 }, now);
    }
  }
  // The cannon: a pinch sprays along the pointing ray, and whoever stays in it is creamed.
  state.spray = -1;
  if (now < state.cannonUntil) {
    const aim = wearerNow(state);
    if (aim?.select) {
      let best = Math.cos(CANNON.cone * Math.PI / 180);
      for (const index of state.throwers) { const target = placeOf(state, index).at, to: Vec3 = [target[0] - aim.ray.o[0], 1.15 - aim.ray.o[1], target[2] - aim.ray.o[2]], cos = (to[0] * aim.ray.d[0] + to[1] * aim.ray.d[1] + to[2] * aim.ray.d[2]) / (Math.hypot(...to) || 1); if (cos > best && !state.th[index].creamedAt) { best = cos; state.spray = index; } }
    }
  }
  for (const index of state.throwers) { const thrower = state.th[index]; if (index === state.spray) { thrower.soak += dt; if (thrower.soak >= CANNON.soak) { const points = thrower.hosed ? 0 : POINTS.spray; thrower.hosed = true; cream(state, index, now); award(state, state.wearer, points); state.results.push({ id: state.nextId++, kind: 'can', by: WEARER, verdict: 'creamed', at: Math.round(now), p: [0, 0, -1], thrower: 0, wearer: points, on: index }); if (state.results.length > 10) state.results.shift(); if ((state.best?.rate ?? 0) <= 45) state.best = { rate: 45, at: Math.round(now), id: 0, verdict: 'creamed', kind: 'can', by: index }; } } else thrower.soak = Math.max(0, thrower.soak - dt); }
  // Nobody stays creamed for ever: a computer thrower wipes after a moment, and a person who never does is let back in.
  for (const index of state.throwers) { const thrower = state.th[index]; if (thrower.creamedAt && state.stage !== 'over' && now - thrower.creamedAt >= (thrower.bot ? CREAMED.botMs : CREAMED.maxMs)) thrower.creamedAt = 0; }
  if (state.stage === 'charge') {
    // Every tap from every phone goes into one cake.
    const total = state.throwers.reduce((sum, index) => sum + state.th[index].pumps, 0), full = Math.max(1, state.throwers.length * CAKE.taps * charge / 8000);
    state.cake.charge = Math.min(1, total / full); state.cake.tiers = 1 + Math.floor(state.cake.charge * (CAKE.tiers - 1) + 1e-9);
    if (at >= frenzy + charge) {
      state.stage = 'cake';
      if (!fresh(state, now)) { state.stage = 'over'; state.cake.finishAt = now + 500; return; }
      state.cake.id = fly(state, { kind: 'cake', by: HOUSE, from: ARENA.cakeFrom, to: [0, clamp(state.stand - .12, 1.05, 1.7), 0], ms: CAKE.flightMs, tiers: state.cake.tiers }, now).id;
    }
  }
  // A cake that fizzled (the glasses dropped out) still ends the turn.
  if (state.stage === 'cake' && !state.flights.some(flight => flight.kind === 'cake') && !state.cake.finishAt) { state.stage = 'over'; state.cake.finishAt = now + 500; }
}
function runBots(state: State, now: number) {
  const newest = wearerNow(state), earlier = wearerAt(state, (state.history.latestMs ?? 0) - 150); if (!newest || !earlier) return;
  const seconds = .15, rand = () => random(state);
  for (const index of state.throwers) {
    const thrower = state.th[index], bot = thrower.bot; if (!bot) continue;
    if (state.stage === 'charge') { thrower.pumps += botTaps(bot, now, rand); continue; }
    if (thrower.creamedAt || thrower.fire || state.stage === 'cake' || state.stage === 'over') { if (!thrower.fire) thrower.aim = null; continue; }
    const from = placeOf(state, index), [u, v] = aimOf(from, newest.head), [pu, pv] = aimOf(from, earlier.head), kind = thrower.tray[0] ?? 'pie';
    if (state.volleyAt) { thrower.aim = clampAim('pie', ...botVolley(bot, [u, v], rand), state.stand); thrower.windAt ||= now; continue; }
    const move = botStep(bot, { now, readyAt: thrower.readyAt, kind, head: [u, v], velocity: [(u - pu) / seconds, (v - pv) / seconds], flight: AMMO[kind].flight, random: rand });
    if (move.aim) { thrower.aim = clampAim(kind, ...move.aim, state.stand); thrower.windAt ||= now; } else { thrower.aim = null; thrower.windAt = 0; }
    if (move.fire) request(state, index, ...move.fire, now);
  }
}
/** One phone's held state: counters for throws, taps and wipes, and the aim while a finger is down. */
function phone(state: State, index: number, input: PhoneInput, now: number, dt: number) {
  const thrower = state.th[index], live = state.turns.phase === 'live';
  if (thrower.n < 0) Object.assign(thrower, { n: input.n, m: input.m, w: input.w });
  if (input.w !== thrower.w) { thrower.w = input.w; if (thrower.creamedAt && now - thrower.creamedAt >= CREAMED.minMs) thrower.creamedAt = 0; }
  // Nobody taps faster than sixteen times a second.
  thrower.credit = Math.min(8, thrower.credit + dt * 16);
  if (input.m !== thrower.m) { const taps = Math.max(0, Math.min(input.m - thrower.m, Math.floor(thrower.credit))); thrower.m = input.m; if (live && state.stage === 'charge') { thrower.pumps += taps; thrower.credit -= taps; } }
  if (input.n !== thrower.n) { const next = input.n === thrower.n + 1; thrower.n = input.n; if (next) request(state, index, input.f[0], input.f[1], now); }
  const aiming = live && !!input.a && !thrower.creamedAt && (state.stage === 'warm' || state.stage === 'frenzy');
  if (!thrower.fire) { thrower.aim = aiming ? clampAim(state.volleyAt ? 'pie' : thrower.tray[0] ?? 'pie', input.a![0], input.a![1], state.stand) : null; thrower.windAt = aiming ? thrower.windAt || now : 0; }
}

export function tick(state: State, inputs: ReadonlyMap<string, Input>, now: number) {
  const dt = Math.min(.1, Math.max(0, (now - state.now) / 1000)); state.now = now;
  const input = inputs.get(state.headset);
  // The platform hands over the latest held input every step: a new object is a new pose.
  if (input?.k !== 'h') { state.packed = null; state.presence = null; state.history.push(0, null, now); state.palms = {}; }
  else if (input !== state.lastInput) {
    const pose = unpackPose(input.p); state.history.push(input.t, pose, now); state.packed = input.p; state.presence = { worn: pose.worn, selects: pose.selects };
    // Wiping: a hand that crosses in front of the face takes the cream under it.
    const at = moment(pose), t = state.history.latestMs ?? now;
    for (const side of ['left', 'right'] as const) { const hand = at[side]; if (!hand) { delete state.palms[side]; continue; } const p = inHead(at, hand), before = state.palms[side]; wipe(state.cream, before ? before.p : null, p, before ? (t - before.t) / 1000 : 0); state.palms[side] = { p, t }; }
  }
  state.lastInput = input ?? null; const presence = state.presence;
  for (const index of state.throwers) { const thrower = state.th[index]; if (thrower.bot) continue; const held = inputs.get(state.roster[index].id); if (held?.k === 'p') phone(state, index, held, now, dt); else if (!thrower.fire) { thrower.aim = null; thrower.windAt = 0; } }
  for (const event of stepXrTurns(state.turns, now, presence, state.config, id => state.connected.has(id))) {
    if (event === 'start') beginLive(state, now);
    else if (event === 'pause' || event === 'timeout' || event === 'abandon') { for (const flight of state.flights.slice()) conclude(state, flight, 'void', Math.min(now, flight.ends)); state.volleyAt = 0; for (const thrower of state.th) Object.assign(thrower, { aim: null, fire: null, windAt: 0 }); }
    else if (event === 'resume') for (const index of state.throwers) state.th[index].readyAt = Math.max(state.th[index].readyAt, now + 800);
    else if (event === 'next' || event === 'finale') seatTurn(state);
  }
  if (state.turns.phase === 'live') {
    runBots(state, now); direct(state, now, dt); release(state, now);
    if (state.cake.finishAt && now >= state.cake.finishAt) finishXrTurn(state.turns, now);
  }
  decide(state, now);
  // Cream slides off by itself, quickly once the turn is over so the recap can be read.
  drip(state.cream, state.turns.phase === 'live' ? dt : state.turns.phase === 'paused' ? 0 : dt * 8);
  if (state.turns.phase === 'recap' && !state.replay && state.best) { const { rate: _rate, ...best } = state.best; state.replay = best; }
}
export function act(state: State, playerId: string, action: Action, now: number) {
  state.now = now;
  if (action.turn !== state.turns.turn) throw new Error('That turn is over.');
  const index = state.roster.findIndex(person => person.id === playerId && !person.bot);
  if (action.type === 'start') {
    // The wearer's own phone can start the turn if a pinch is not being recognised.
    if (index !== state.wearer && playerId !== state.headset) throw new Error('Only the person wearing the glasses starts the turn.');
    if (!startXrTurn(state.turns, now, state.config)) throw new Error(state.turns.phase === 'handoff' ? 'Put the glasses on first.' : 'The turn has already started.');
    beginLive(state, now); return;
  }
  if (action.type === 'skip') {
    // The person named can pass; anyone can move things on once the room has waited a while for them.
    if (index !== state.wearer && now - state.namedAt < SKIP_AFTER_MS) throw new Error('Give them a moment to put the glasses on.');
    if (state.people < 2 || !skipXrTurn(state.turns, now)) throw new Error('This turn cannot be skipped now.');
    seatTurn(state); return;
  }
  if (state.turns.phase !== 'finale') throw new Error('Wait for the final scores.');
  restartXrTurns(state.turns, xrTurnOrder(state.roster.slice(0, state.people).map(person => person.id), state.random), now);
  state.scores = state.roster.map(() => 0); random(state); seatTurn(state);
}

export function view(state: State, now: number): View {
  const order = state.turns.order.map(id => state.roster.findIndex(person => person.id === id)), { frenzy, charge } = plan(state), at = played(state, now), live = state.turns.phase === 'live' || state.turns.phase === 'paused';
  const base: Base = { roster: state.roster.map(person => ({ ...person })), throwers: [...state.throwers], wearer: state.wearer, order, length: state.settings.length, headset: state.headset };
  return {
    rev: state.rev, base, turn: state.turns.turn, phase: state.turns.phase, phaseAt: Math.round(state.turns.phaseAt),
    // The clock the room watches counts down to the cake, then to its launch.
    left: Math.round(!live ? state.turns.phase === 'handoff' || state.turns.phase === 'ready' ? frenzy : 0 : state.stage === 'charge' ? Math.max(0, frenzy + charge - at) : Math.max(0, frenzy - at)), stage: state.stage,
    pose: state.packed, poseAt: Math.round(state.history.latestMs ?? 0), stand: state.stand,
    th: state.th.map(thrower => [Math.round(thrower.readyAt), KINDS.indexOf(thrower.tray[0] ?? 'pie'), KINDS.indexOf(thrower.tray[1] ?? 'pie'), Math.round(thrower.windAt), Math.round((thrower.fire?.u ?? thrower.aim?.[0] ?? 0) * 1000), Math.round((thrower.fire?.v ?? thrower.aim?.[1] ?? 0) * 1000), Math.round(thrower.fire?.at ?? 0), Math.round(thrower.creamedAt), thrower.pumps, Math.max(0, thrower.n)]),
    shots: state.flights.map(({ checked: _checked, ends: _ends, near: _near, threat: _threat, ...shot }) => shot), results: state.results.map(result => ({ ...result })),
    cream: packBlobs(state.cream), marks: [...state.marks], clean: state.clean,
    volleyAt: Math.round(state.volleyAt), cannon: [Math.round(state.cannonUntil > now ? state.cannonUntil : 0), state.spray],
    cake: [Math.round(state.cake.charge * 100), state.cake.tiers, state.turns.phase === 'live' && state.stage === 'charge' ? Math.round(now + frenzy + charge - at) : 0],
    scores: [...state.scores], turnScores: [...state.turnScores], tally: { ...state.tally }, replay: state.replay && { ...state.replay },
    skipAt: state.people > 1 && (state.turns.phase === 'handoff' || state.turns.phase === 'ready') ? Math.round(state.namedAt + SKIP_AFTER_MS) : 0,
  };
}
/** People only: the glasses are a device and computer throwers never win. */
export function outcome(state: State): Outcome {
  const rows = state.roster.slice(0, state.people).map((person, index) => ({ playerId: person.id, score: state.scores[index] })).sort((a, b) => b.score - a.score), best = rows[0]?.score ?? 0;
  return { complete: state.turns.phase === 'done', winners: rows.filter(row => row.score === best).map(row => row.playerId), rows: rows.map(row => ({ ...row, rank: 1 + rows.filter(other => other.score > row.score).length })) };
}
