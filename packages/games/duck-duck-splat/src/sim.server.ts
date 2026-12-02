/**
 * The authoritative game: the wearer's stamped head history, flights and their verdicts, the throw budget, the house's
 * golden doughnut, scores and the turn director's events. Pure state plus functions; `server.ts` adapts it to GameRules.
 */
import type { Outcome, RoundContext } from '../../../party-contract/src/index';
import { PoseHistory, XR_TURN_DEFAULTS, computerPlayers, createXrTurns, forward, restartXrTurns, rotate, skipXrTurn, splitXrSeats, startXrTurn, stepXrTurns, unpackPose, xrRemainingMs, xrTurnOrder, xrWearer, type Quat, type Vec3, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { closestPass, hitRadius, shotAt, shotEnds, swatRadius } from './flight';
import { AMMO, ARENA, KINDS, MIN_THROWERS, NET, POINTS, TRAY, aimOf, aimPoint, booth, boothAngles, clampAim, reloadMs, type Action, type Base, type Input, type Kind, type Person, type Result, type Settings, type Shot, type Tally, type Verdict, type View } from './model';
import { botStep, newBot, type Bot } from './bot';

/** The wearer at one instant, in the stage frame: eyes, the head sphere's centre, rotation and hands (palms where the device reports them, else index fingertips). */
type Moment = { eye: Vec3; q: Quat; head: Vec3; left?: Vec3; right?: Vec3 };
type Flight = Shot & { /** Instants up to here have been decided. */ checked: number; /** Server time the flight is over. */ ends: number; /** Closest it has come to the head. */ near: number; /** It would have hit a head that stood still. */ threat: boolean };
type Hand = { readyAt: number; tray: Kind[] };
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
  pulls: Map<number, [number, number]>; flights: Flight[]; nextId: number; results: Result[];
  hands: Hand[]; bots: (Bot | null)[];
  scores: number[]; turnScores: number[]; tally: Tally;
  /** Elapsed play time at which the house still owes a doughnut this turn. */
  golds: number[];
};
const emptyTally = (): Tally => ({ hits: 0, splashes: 0, shaves: 0, dodges: 0, swats: 0, golds: 0, taken: 0 });
/** How long the room waits for a named wearer before anyone may skip them. */
export const SKIP_AFTER_MS = 12000;
export const random = (state: { random: number }) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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
    config: { ...XR_TURN_DEFAULTS, turnMs: settings.turnSeconds * 1000, recapMs: 8000, finaleMs: 25000, readyMs: 30000, graceMs: 1500, abandonMs: 90000 },
    rev: 0, throwers: [], wearer: -1, namedAt: ctx.nowMs, packed: null, lastInput: null, presence: null, history: new PoseHistory(NET.historyMs, NET.trustMs), pulls: new Map(), flights: [], nextId: 1, results: [],
    hands: roster.map(() => ({ readyAt: 0, tray: [] })), bots: roster.map((person, index) => person.bot ? newBot(index - seated.length) : null),
    scores: roster.map(() => 0), turnScores: roster.map(() => 0), tally: emptyTally(), golds: [],
  };
  seatTurn(state); return state;
}
/** Work out who stands where for the current turn. */
function seatTurn(state: State) {
  const wearerId = xrWearer(state.turns); state.wearer = wearerId ? state.roster.findIndex(person => person.id === wearerId) : -1;
  // Everyone but the wearer has a booth. Alone, the glasses' seat is the player and never a thrower, not even in the finale.
  state.throwers = state.roster.map((_, index) => index).filter(index => index !== state.wearer && state.roster[index].id !== state.headset);
  // Verdicts belong to the turn they were given in: the feed names this turn's wearer.
  state.turnScores = state.roster.map(() => 0); state.tally = emptyTally(); state.flights = []; state.results = []; state.pulls.clear(); state.golds = []; state.namedAt = state.now; state.rev++;
}
function shuffledTray(state: State): Kind[] { const tray = [...TRAY]; for (let i = tray.length - 1; i > 0; i--) { const j = Math.floor(random(state) * (i + 1)); [tray[i], tray[j]] = [tray[j], tray[i]]; } return tray; }
function beginLive(state: State, now: number) {
  const { turnMs } = state.config, jitter = () => (random(state) - .5) * turnMs * .08;
  state.golds = [.22, .52, .8].map(part => part * turnMs + jitter());
  // A breath before the first volley, staggered so a room of phones does not fire as one.
  for (const index of state.throwers) { state.hands[index] = { readyAt: now + 1200 + random(state) * 800, tray: shuffledTray(state) }; const bot = state.bots[index]; if (bot) Object.assign(bot, newBot(index - state.people)); }
}
export const boothOf = (state: Pick<State, 'throwers'>, index: number) => booth(boothAngles(state.throwers.length)[state.throwers.indexOf(index)] ?? 0);

function moment(pose: XrPose): Moment {
  const back = forward(pose.head.q), eye = pose.head.p, left = pose.palms?.left ?? pose.hands?.left, right = pose.palms?.right ?? pose.hands?.right;
  return { eye, q: pose.head.q, head: [eye[0] - back[0] * ARENA.headBack, eye[1] - back[1] * ARENA.headBack, eye[2] - back[2] * ARENA.headBack], ...(left ? { left } : {}), ...(right ? { right } : {}) };
}
/** The wearer at instant `t`, interpolated between stamped poses. Beyond the newest pose the head stands where it was last heard. */
export const wearerAt = (state: Pick<State, 'history'>, t: number): Moment | null => { const pose = state.history.at(t); return pose && moment(pose); };
/** The wearer as last heard. */
export const wearerNow = (state: Pick<State, 'history'>) => wearerAt(state, state.history.latestMs ?? 0);
const fresh = (state: State, now: number) => state.history.latestMs !== null && now - state.history.latestMs <= NET.staleMs;
/** How fast a hand is moving at `t`, from where it was a pose period earlier. */
function handSpeed(state: State, at: Moment, side: 'left' | 'right', t: number) { const before = wearerAt(state, t - SPEED_MS)?.[side]; return before ? distance(at[side]!, before) / (SPEED_MS / 1000) : 0; }
const SPEED_MS = 30;

function conclude(state: State, flight: Flight, verdict: Verdict, at: number) {
  state.flights.splice(state.flights.indexOf(flight), 1);
  const thrower = verdict === 'hit' ? POINTS.hit : verdict === 'splash' ? POINTS.splash : 0, wearer = verdict === 'shave' ? POINTS.shave : verdict === 'dodge' ? POINTS.dodge : verdict === 'swat' ? POINTS.swat : verdict === 'gold' ? POINTS.gold : 0;
  // Where the flight was, as the wearer saw it: right, up and back of the eyes. The visor splat lands there.
  const then = wearerAt(state, at), where = shotAt(flight, at), p: Vec3 = then ? rotate([-then.q[0], -then.q[1], -then.q[2], then.q[3]], [where[0] - then.eye[0], where[1] - then.eye[1], where[2] - then.eye[2]]) : [0, 0, -1];
  state.results.push({ id: flight.id, kind: flight.kind, by: flight.by, verdict, at: Math.round(at), p: p.map(n => Math.round(n * 1000) / 1000) as Vec3, thrower, wearer });
  if (state.results.length > 8) state.results.shift();
  if (thrower && flight.by >= 0) { state.scores[flight.by] += thrower; state.turnScores[flight.by] += thrower; }
  if (wearer && state.wearer >= 0) { state.scores[state.wearer] += wearer; state.turnScores[state.wearer] += wearer; }
  const tally = state.tally;
  if (verdict === 'hit') { tally.hits++; tally.taken++; } else if (verdict === 'splash') { tally.splashes++; tally.taken++; } else if (verdict === 'shave') tally.shaves++; else if (verdict === 'dodge') tally.dodges++; else if (verdict === 'swat') tally.swats++; else if (verdict === 'gold') tally.golds++;
}
/** Decide every instant of every flight for which the head is known, or has been waited for long enough. */
function decide(state: State, now: number) {
  const latest = state.history.latestMs;
  // A silent head is not fair game: whatever is in the air fizzles.
  if (latest === null || now - latest > NET.staleMs) { for (const flight of state.flights.slice()) conclude(state, flight, 'void', Math.min(now, flight.ends)); return; }
  // Judge only instants the head is known for, but never wait longer than the policy allows.
  const limit = Math.max(Math.min(now, latest), now - NET.waitMs);
  for (const flight of state.flights.slice()) {
    while (flight.checked < limit && state.flights.includes(flight)) {
      const t = flight.checked = Math.min(limit, flight.ends, flight.checked + NET.stepMs), at = shotAt(flight, t), head = wearerAt(state, t)!, gap = distance(at, head.head);
      flight.near = Math.min(flight.near, gap);
      const hand = (['left', 'right'] as const).find(side => head[side] && distance(at, head[side]!) < (flight.kind === 'gold' ? ARENA.catchHand : swatRadius(flight.kind)) && (flight.kind === 'gold' || handSpeed(state, head, side, t) >= ARENA.swatSpeed));
      if (flight.kind === 'gold') { if (hand || gap < ARENA.catchHead) conclude(state, flight, 'gold', t); else if (t >= flight.ends) conclude(state, flight, 'lost', t); continue; }
      // A swatted balloon bursts in the hand: close to the face, that is still a soaking.
      if (hand) conclude(state, flight, flight.kind === 'balloon' && gap < ARENA.splash ? 'splash' : 'swat', t);
      else if (gap < hitRadius(flight.kind)) conclude(state, flight, 'hit', t);
      else if (t >= flight.ends) conclude(state, flight, flight.kind === 'balloon' && gap < ARENA.splash ? 'splash' : flight.kind !== 'balloon' && flight.near < hitRadius(flight.kind) + ARENA.shave ? 'shave' : flight.threat ? 'dodge' : 'wide', t);
    }
  }
}
function fly(state: State, kind: Kind, by: number, from: Vec3, to: Vec3, now: number) {
  const shot: Shot = { id: state.nextId++, kind, by, t0: Math.round(now), from: from.map(n => Math.round(n * 1000) / 1000) as Vec3, to: to.map(n => Math.round(n * 1000) / 1000) as Vec3, wobble: Math.round(random(state) * 628) / 100 };
  // A balloon bursts at its aim point; everything else carries on past it.
  const ends = shot.t0 + (kind === 'balloon' ? AMMO.balloon.flight : shotEnds(shot)) * 1000, head = wearerNow(state)?.head;
  state.flights.push({ ...shot, checked: shot.t0, ends, near: Infinity, threat: !!head && closestPass(shot, head) < (kind === 'balloon' ? ARENA.splash : hitRadius(kind)) });
  return shot;
}
/** A thrower lets go. Returns the reason a throw is refused, or null. */
export function launch(state: State, by: number, u: number, v: number, now: number): string | null {
  if (state.turns.phase !== 'live') return state.turns.phase === 'paused' ? 'Paused: the glasses dropped out.' : 'Wait for the turn to start.';
  if (!state.throwers.includes(by)) return by === state.wearer ? 'You are wearing the glasses this turn.' : 'You are not throwing this turn.';
  if (!Number.isFinite(u) || !Number.isFinite(v)) return 'Bad aim.';
  const hand = state.hands[by];
  if (now < hand.readyAt) return 'Still reloading.';
  if (state.flights.filter(flight => flight.kind !== 'gold').length >= ARENA.maxFlights) return 'The sky is full. Wait a beat.';
  if (!fresh(state, now)) return 'The glasses dropped out. Hold fire.';
  const from = boothOf(state, by), kind = hand.tray.shift() ?? 'pie';
  if (hand.tray.length < 2) hand.tray.push(...shuffledTray(state));
  fly(state, kind, by, from.launch, aimPoint(from, ...clampAim(u, v)), now); hand.readyAt = now + reloadMs(state.throwers.length);
  return null;
}
function house(state: State, now: number) {
  const elapsed = state.config.turnMs - xrRemainingMs(state.turns, now, state.config), eye = wearerNow(state)?.eye;
  if (!state.golds.length || elapsed < state.golds[0] || !eye || !fresh(state, now)) return;
  state.golds.shift();
  // Beside the head, toward the middle of the ring, so catching it is a lean and never a step.
  const side = eye[0] > .1 ? -1 : eye[0] < -.1 ? 1 : random(state) < .5 ? -1 : 1, clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
  fly(state, 'gold', -1, ARENA.house, [clamp(eye[0] + side * (.32 + random(state) * .1), -.5, .5), clamp(eye[1] + (random(state) - .4) * .24, 1.05, 1.85), clamp(eye[2], -.2, .2)], now);
}
function runBots(state: State, now: number) {
  const newest = wearerNow(state), earlier = wearerAt(state, (state.history.latestMs ?? 0) - 150); if (!newest || !earlier) return;
  const seconds = .15;
  for (const index of state.throwers) {
    const bot = state.bots[index]; if (!bot) continue;
    const from = boothOf(state, index), [u, v] = aimOf(from, newest.head), [pu, pv] = aimOf(from, earlier.head), kind = state.hands[index].tray[0] ?? 'pie';
    const move = botStep(bot, { now, readyAt: state.hands[index].readyAt, head: [u, v], velocity: [(u - pu) / seconds, (v - pv) / seconds], flight: AMMO[kind].flight, random: () => random(state) });
    if (move.pull) state.pulls.set(index, clampAim(...move.pull)); else state.pulls.delete(index);
    if (move.fire) launch(state, index, ...move.fire, now);
  }
}

export function tick(state: State, inputs: ReadonlyMap<string, Input>, now: number) {
  state.now = now;
  const input = inputs.get(state.headset);
  // The platform hands over the latest held input every step: a new object is a new pose.
  if (input?.k !== 'h') { state.packed = null; state.presence = null; state.history.push(0, null, now); }
  else if (input !== state.lastInput) { const pose = unpackPose(input.p); state.history.push(input.t, pose, now); state.packed = input.p; state.presence = { worn: pose.worn, selects: pose.selects }; }
  state.lastInput = input ?? null; const presence = state.presence;
  for (const index of state.throwers) { if (state.bots[index]) continue; const pull = inputs.get(state.roster[index].id); if (pull?.k === 'p' && state.turns.phase === 'live') state.pulls.set(index, clampAim(pull.u, pull.v)); else state.pulls.delete(index); }
  for (const event of stepXrTurns(state.turns, now, presence, state.config, id => state.connected.has(id))) {
    if (event === 'start') beginLive(state, now);
    else if (event === 'pause' || event === 'timeout' || event === 'abandon') { for (const flight of state.flights.slice()) conclude(state, flight, 'void', Math.min(now, flight.ends)); state.pulls.clear(); }
    else if (event === 'resume') for (const index of state.throwers) state.hands[index].readyAt = Math.max(state.hands[index].readyAt, now + 800);
    else if (event === 'next' || event === 'finale') seatTurn(state);
  }
  if (state.turns.phase === 'live') { runBots(state, now); house(state, now); }
  decide(state, now);
}
export function act(state: State, playerId: string, action: Action, now: number) {
  state.now = now;
  if (action.turn !== state.turns.turn) throw new Error('That turn is over.');
  const index = state.roster.findIndex(person => person.id === playerId && !person.bot);
  if (action.type === 'throw') { const refused = launch(state, index, action.u, action.v, now); if (refused) throw new Error(refused); return; }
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
  const order = state.turns.order.map(id => state.roster.findIndex(person => person.id === id));
  const base: Base = { roster: state.roster.map(person => ({ ...person })), throwers: [...state.throwers], wearer: state.wearer, order, turnMs: state.config.turnMs, reloadMs: reloadMs(state.throwers.length), headset: state.headset };
  return {
    rev: state.rev, base, turn: state.turns.turn, phase: state.turns.phase, phaseAt: Math.round(state.turns.phaseAt), left: Math.round(xrRemainingMs(state.turns, now, state.config)),
    pose: state.packed, poseAt: Math.round(state.history.latestMs ?? 0),
    pulls: [...state.pulls].flatMap(([index, [u, v]]) => [index, Math.round(u * 1000), Math.round(v * 1000)]),
    shots: state.flights.map(({ id, kind, by, t0, from, to, wobble }) => ({ id, kind, by, t0, from, to, wobble })), results: state.results.map(result => ({ ...result })),
    hands: state.hands.map(hand => [Math.round(hand.readyAt), KINDS.indexOf(hand.tray[0] ?? 'pie'), KINDS.indexOf(hand.tray[1] ?? 'pie')]),
    scores: [...state.scores], turnScores: [...state.turnScores], tally: { ...state.tally },
    skipAt: state.people > 1 && (state.turns.phase === 'handoff' || state.turns.phase === 'ready') ? Math.round(state.namedAt + SKIP_AFTER_MS) : 0,
    goldAt: state.turns.phase === 'live' && state.golds.length ? Math.round(now + state.golds[0] - (state.config.turnMs - xrRemainingMs(state.turns, now, state.config))) : 0,
  };
}
/** People only: the glasses are a device and computer throwers never win. */
export function outcome(state: State): Outcome {
  const rows = state.roster.slice(0, state.people).map((person, index) => ({ playerId: person.id, score: state.scores[index] })).sort((a, b) => b.score - a.score), best = rows[0]?.score ?? 0;
  return { complete: state.turns.phase === 'done', winners: rows.filter(row => row.score === best).map(row => row.playerId), rows: rows.map(row => ({ ...row, rank: 1 + rows.filter(other => other.score > row.score).length })) };
}
