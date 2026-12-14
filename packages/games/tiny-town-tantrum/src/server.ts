/**
 * Tiny Town Tantrum rules. One platform round holds a match: the party-xr turn director says who wears the glasses
 * and runs the clock; `sim.server.ts` plays the turn. Nothing is secret, so there are no private views.
 */
import { createXrRotationStore, offerXrTurn, type XrRotation } from '../../../party-xr/src/rotation.server';
import type { GameRules } from '../../../party-contract/src/index';
import { PoseHistory, XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrNextWearer, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { DISTRICTS, type Action, type District, type Seat, type Settings, type View } from './model';
import { carWire, createSim, endTurn, shield, stepSim, type Sim, type Steer } from './sim.server';
import { manifest } from './manifest';

export type Input = { k: 'h'; t: number; pose: XrPose } | ({ k: 'd' } & Steer) | null;
type Person = Seat & { connected: boolean; score: number };
export type State = {
  headsetId: string;
  /** The people who score (in a solo room, the headset seat), then the computer drivers. */
  roster: Person[];
  settings: Settings; config: XrTurnConfig; turns: XrTurns; sim: Sim;
  /** Stamped poses: the stamp is trusted only within the last quarter second. */
  history: PoseHistory; pose: XrPose | null;
  /**
   * Added to every stamp: the headset's clock is trusted for the time between its samples, not for where they sit in
   * server time. It moves only as far as it must to keep a stamp inside the last quarter second, so a clock that runs
   * ahead, or a pose that misses a tick, shifts every sample alike and never turns into fake speed.
   */
  skew: number;
  random: number; rev: number; complete: boolean;
  rotation: XrRotation; firstDistrict: number; pausedMs: number;
};

const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const rotations = createXrRotationStore();
const present = (state: State, id: string) => id === state.headsetId || state.roster.some(person => person.id === id && person.connected);
/** One fair queue spans rematches so a large party needn't play 32 turns in a row. */
function order(state: State) {
  const { rotation: { order: queue }, settings } = state, turns = settings.format === 'sprint' ? 1 : settings.format === 'relay' ? 6 : queue.length === 2 ? 2 : 3;
  const ids = queue.filter(id => present(state, id)), active = ids.length ? ids : queue;
  return Array.from({ length: turns }, (_, i) => active[i % active.length]);
}
/** A fresh town for the next giant: everyone else drives, and computer drivers make it at least four vehicles. */
function deal(state: State): Sim {
  const wearer = xrWearer(state.turns), people = state.roster.flatMap((person, seat) => person.id === wearer ? [] : [{ id: person.id, seat, bot: person.bot, away: !person.connected }]);
  if (wearer) offerXrTurn(state.rotation, wearer);
  state.rev++; state.pausedMs = 0;
  const district = state.settings.district === 'mix' ? (state.firstDistrict + state.turns.turn - 1) % DISTRICTS.length as District : state.settings.district;
  return createSim(people, state.roster.findIndex(person => person.id === wearer), state.roster.length, () => rand(state), state.settings.seconds, district, state.settings.extraCharge);
}
/** The turn is over: bank its points. */
function settle(state: State, abandoned = false) { endTurn(state.sim, abandoned); state.sim.gains.forEach((points, seat) => { state.roster[seat].score += points; }); }
const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

export const rules: GameRules<State, Input, Action, Settings, View, null> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['seconds', 'format', 'district', 'bots', 'extraCharge']), seconds = value.seconds ?? 60, format = value.format ?? 'tour', district = value.district ?? 'mix', bots = value.bots ?? 'auto';
    if (seconds !== 45 && seconds !== 60 && seconds !== 90 && seconds !== 120) throw new Error('Choose 45, 60, 90 or 120 seconds a turn.');
    if (format !== 'sprint' && format !== 'tour' && format !== 'relay') throw new Error('Choose a sprint, tour or relay.');
    if (district !== 'mix' && district !== 0 && district !== 1 && district !== 2) throw new Error('Choose a district or mix them up.');
    if (bots !== 'auto' && bots !== 'off') throw new Error('Computer drivers are auto or off.');
    if (value.extraCharge !== undefined && typeof value.extraCharge !== 'boolean') throw new Error('Extra charge must be on or off.');
    return { seconds, format, district, bots, extraCharge: value.extraCharge ?? false };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: manifest.players.max - 1 }),
  parseInput(raw) {
    if (raw === null) return null;
    const value = record(raw, ['k', 't', 'p', 'x', 'z', 'b', 'route']);
    if (value.k === 'h' && typeof value.t === 'number' && Number.isFinite(value.t) && value.x === undefined && value.z === undefined && value.b === undefined && value.route === undefined) return { k: 'h', t: value.t, pose: unpackPose(value.p) };
    if (value.k === 'd' && whole(value.x, -100, 100) && whole(value.z, -100, 100) && whole(value.b, 0, 255) && value.t === undefined && value.p === undefined && (value.route === undefined || typeof value.route === 'boolean')) {
      const x = value.x / 100, z = value.z / 100, far = Math.max(1, Math.hypot(x, z));
      return { k: 'd', x: x / far, z: z / far, b: value.b, route: value.route === true };
    }
    throw new Error('Invalid input.');
  },
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn']);
    if (!whole(value.turn, 1, 1e6) || value.kind !== 'start' && value.kind !== 'skip' && value.kind !== 'again' && value.kind !== 'shield') throw new Error('Invalid action.');
    return { kind: value.kind, turn: value.turn };
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), bots = settings.bots === 'auto' || people.length < 2 ? computerPlayers(computerFill(Math.max(0, people.length - 1), 4)) : [];
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, score: 0 });
    const state: State = {
      headsetId: headset.id, roster: [...(people.length ? people : [headset]).map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))], settings,
      // Even solo, wait for an explicit clear-space confirmation before anyone moves.
      config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 7000, finaleMs: 16000, readyMs: 0, abandonMs: 60000 },
      rotation: rotations.start(ctx, xrTurnOrder(people.length ? people.map(person => person.id) : [headset.id], ctx.seed)), firstDistrict: ctx.seed >>> 0, pausedMs: 0,
      turns: null!, sim: null!, history: new PoseHistory(1000, 250), pose: null, skew: 0, random: ctx.seed >>> 0 || 1, rev: 0, complete: false,
    };
    state.turns = createXrTurns(order(state), ctx.nowMs); state.sim = deal(state);
    return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const { turns, config } = state, headset = playerId === state.headsetId, person = state.roster.find(item => item.id === playerId && !item.bot);
    if (action.turn !== turns.turn) throw new Error('That turn is over.');
    if (!headset && !person) throw new Error('Only players can do that.');
    switch (action.kind) {
      case 'shield':
        if (turns.phase !== 'live' || turns.endsAt <= nowMs) throw new Error('Shields work while driving.');
        return shield(state.sim, playerId, nowMs - state.pausedMs);
      case 'start':
        if (!headset && playerId !== xrWearer(turns)) throw new Error('Only the giant can start the turn.');
        if (!state.pose?.worn) throw new Error('Put the glasses on first.');
        if (!startXrTurn(turns, nowMs, config)) throw new Error(turns.phase === 'handoff' ? 'Put the glasses on first.' : 'The turn has already started.');
        state.sim.selects = state.pose.selects;
        return;
      case 'skip': {
        // The named giant may pass; so may anyone once the room has waited a while for them.
        if (playerId !== xrWearer(turns) && nowMs - turns.phaseAt < 12000) throw new Error('Give them a moment: anyone can skip after 12 seconds.');
        const next = skipXrTurn(turns, nowMs, id => present(state, id));
        if (!next) throw new Error('Too late to skip: the turn has started.');
        if (next === 'next') state.sim = deal(state);
        return;
      }
      case 'again':
        if (turns.phase !== 'finale') throw new Error('The match is not over yet.');
        for (const item of state.roster) item.score = 0;
        restartXrTurns(turns, order(state), nowMs); state.sim = deal(state); return;
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const input = inputs.get(state.headsetId) ?? null, { turns, config, sim } = state, pose = state.pose = input?.k === 'h' ? input.pose : null;
    if (input?.k === 'h') { state.skew = Math.min(nowMs - input.t, Math.max(nowMs - 250 - input.t, state.skew)); state.history.push(input.t + state.skew, input.pose, nowMs); } else state.history.push(0, null, nowMs);
    const before = turns.phaseAt;
    // `selects: 0`: the in-world buttons that move the town are pinches too, so only the Start button starts a turn.
    for (const event of stepXrTurns(turns, nowMs, pose && { worn: pose.worn, selects: 0 }, config, id => present(state, id))) {
      if (event === 'timeout' || event === 'abandon') settle(state, event === 'abandon');
      else if (event === 'resume') { state.pausedMs += nowMs - before; sim.selects = pose!.selects; sim.hands = [null, null]; }
      else if (event === 'next') state.sim = deal(state);
      else if (event === 'done') state.complete = true;
    }
    if (turns.phase !== 'live') return;
    const steer = (id: string, seat: number): Steer | null => { const held = inputs.get(id); return held?.k === 'd' && state.roster[seat].connected ? held : null; };
    stepSim(sim, pose?.worn ? pose : null, (state.history.latestMs ?? 0) - state.pausedMs, steer, dtSeconds, nowMs - state.pausedMs, () => rand(state));
    if (sim.won && finishXrTurn(turns, nowMs)) settle(state);
  },
  onPresenceChange(state, playerId, connected) {
    const person = state.roster.find(item => item.id === playerId);
    if (person) person.connected = connected;
    const car = state.sim.cars.find(item => item.id === playerId);
    if (car) { car.away = !connected; car.presses = 0; }
    if (!connected && playerId === state.headsetId) state.pose = null;
  },
  publicView(state, ctx) {
    const { turns, sim, config, pose } = state, over = turns.phase === 'recap' || turns.phase === 'finale' || turns.phase === 'done', live = turns.phase === 'live' || turns.phase === 'paused';
    const now = (turns.phase === 'paused' ? turns.phaseAt : ctx.nowMs) - state.pausedMs;
    return {
      rev: state.rev, roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), drivers: sim.cars.map(car => car.id), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns),
      remainingMs: xrRemainingMs(turns, ctx.nowMs, config), turnMs: config.turnMs,
      district: sim.district, next: xrNextWearer(turns, id => present(state, id)), star: sim.star, chain: sim.chain,
      mark: sim.mark && [Math.round(sim.mark.x * 1000), Math.round(sim.mark.z * 1000), Math.ceil(sim.mark.at - now)], pinchWait: Math.max(0, Math.ceil(sim.pinchAt - now)),
      pose: pose && packPose(pose), limp: (now < sim.limp[0] ? 1 : 0) | (now < sim.limp[1] ? 2 : 0),
      cars: sim.cars.map(car => carWire(car, now)), flat: sim.flat.map(Math.ceil), stock: sim.stock.map(left => left ? 0 : 1),
      charge: sim.charge, need: sim.need, zaps: sim.zaps, events: sim.events.map(event => ({ ...event })), gaze: live && sim.gaze ? [Math.round(sim.gaze[0] * 1000), Math.round(sim.gaze[1] * 1000), sim.gaze[2] ? 1 : 0] : null,
      // Mid-turn the standings already count the turn's points; they are banked when it ends.
      scores: state.roster.map((person, seat) => person.score + (over ? 0 : sim.gains[seat])), ...(over && sim.won ? { gains: [...sim.gains], won: sim.won } : {}),
      tally: { ...sim.tally }, away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
    };
  },
  playerView: () => null,
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    let rank = 1;
    const rows = people.map((person, i) => { if (i && people[i - 1].score !== person.score) rank = i + 1; return { playerId: person.id, score: person.score, rank }; });
    return { complete: state.complete, winners: people.filter(person => person.score === best).map(person => person.id), rows };
  },
  dispose() {},
};
export default rules;
