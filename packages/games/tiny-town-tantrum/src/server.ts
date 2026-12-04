/**
 * Tiny Town Tantrum rules. One platform round is a whole evening: the party-xr turn director says who wears the glasses
 * and runs the clock; `sim.server.ts` plays the turn. Nothing is secret, so there are no private views.
 */
import type { GameRules } from '../../../party-contract/src/index';
import { PoseHistory, XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import type { Action, Seat, Settings, View } from './model';
import { carWire, createSim, endTurn, stepSim, type Sim, type Steer } from './sim.server';

export type Input = { k: 'h'; t: number; pose: XrPose } | { k: 'd'; x: number; z: number; b: number } | null;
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
};

const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const order = (state: State) => { const ids = state.roster.filter(person => !person.bot).map(person => person.id); return xrTurnOrder(ids, Math.floor(rand(state) * 0x7fffffff) + 1, Math.max(state.settings.laps, Math.ceil(2 / ids.length))); };
/** A fresh town for the next giant: everyone else drives, and computer drivers make it at least four vehicles. */
function deal(state: State): Sim {
  const wearer = xrWearer(state.turns), people = state.roster.flatMap((person, seat) => person.id === wearer ? [] : [{ id: person.id, seat, bot: person.bot }]);
  state.rev++;
  return createSim(people, state.roster.findIndex(person => person.id === wearer), state.roster.length, () => rand(state), state.settings.seconds);
}
/** The turn is over: bank its points. */
function settle(state: State, abandoned = false) { endTurn(state.sim, abandoned); state.sim.gains.forEach((points, seat) => { state.roster[seat].score += points; }); }
const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

export const rules: GameRules<State, Input, Action, Settings, View, null> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['seconds', 'laps', 'bots']), seconds = value.seconds ?? 90, laps = value.laps ?? 1, bots = value.bots ?? 'auto';
    if (seconds !== 60 && seconds !== 90 && seconds !== 120) throw new Error('Choose 60, 90 or 120 seconds a turn.');
    if (laps !== 1 && laps !== 2) throw new Error('Everyone is the giant once or twice.');
    if (bots !== 'auto' && bots !== 'off') throw new Error('Computer drivers are auto or off.');
    return { seconds, laps, bots };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: 8 }),
  parseInput(raw) {
    if (raw === null) return null;
    const value = record(raw, ['k', 't', 'p', 'x', 'z', 'b']);
    if (value.k === 'h' && typeof value.t === 'number' && Number.isFinite(value.t) && value.x === undefined && value.z === undefined && value.b === undefined) return { k: 'h', t: value.t, pose: unpackPose(value.p) };
    if (value.k === 'd' && whole(value.x, -100, 100) && whole(value.z, -100, 100) && whole(value.b, 0, 255) && value.t === undefined && value.p === undefined) { const x = value.x / 100, z = value.z / 100, far = Math.max(1, Math.hypot(x, z)); return { k: 'd', x: x / far, z: z / far, b: value.b }; }
    throw new Error('Invalid input.');
  },
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn']);
    if (!whole(value.turn, 1, 1e6) || value.kind !== 'start' && value.kind !== 'skip' && value.kind !== 'again') throw new Error('Invalid action.');
    return { kind: value.kind, turn: value.turn };
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), bots = settings.bots === 'auto' || people.length < 2 ? computerPlayers(computerFill(Math.max(0, people.length - 1), 4)) : [];
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, score: 0 });
    const state: State = {
      headsetId: headset.id, roster: [...(people.length ? people : [headset]).map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))], settings,
      // Arms are about to swing: with people in the room the giant must say there is space (in the glasses or on their phone).
      // Someone playing alone has no phone to fall back on, so their turn starts by itself after half a minute.
      config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 9000, finaleMs: 20000, readyMs: people.length ? 0 : 30000, abandonMs: 60000 },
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
      case 'start':
        if (!headset && playerId !== xrWearer(turns)) throw new Error('Only the giant can start the turn.');
        if (!startXrTurn(turns, nowMs, config)) throw new Error(turns.phase === 'handoff' ? 'Put the glasses on first.' : 'The turn has already started.');
        return;
      case 'skip': {
        // The named giant may pass; so may anyone once the room has waited a while for them.
        if (playerId !== xrWearer(turns) && nowMs - turns.phaseAt < 12000) throw new Error('Give them a moment: anyone can skip after 12 seconds.');
        const next = skipXrTurn(turns, nowMs);
        if (!next) throw new Error('Too late to skip: the turn has started.');
        if (next === 'next') state.sim = deal(state);
        return;
      }
      case 'again':
        if (turns.phase !== 'finale') throw new Error('The evening is not over yet.');
        for (const item of state.roster) item.score = 0;
        restartXrTurns(turns, order(state), nowMs); state.sim = deal(state); return;
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const input = inputs.get(state.headsetId) ?? null, { turns, config, sim } = state, pose = state.pose = input?.k === 'h' ? input.pose : null;
    if (input?.k === 'h') { state.skew = Math.min(nowMs - input.t, Math.max(nowMs - 250 - input.t, state.skew)); state.history.push(input.t + state.skew, input.pose, nowMs); } else state.history.push(0, null, nowMs);
    const here = (id: string) => id === state.headsetId || !!state.roster.find(person => person.id === id)?.connected;
    // `selects: 0`: the in-world buttons that move the town are pinches too, so only the Start button starts a turn.
    for (const event of stepXrTurns(turns, nowMs, pose && { worn: pose.worn, selects: 0 }, config, here)) {
      if (event === 'timeout' || event === 'abandon') settle(state, event === 'abandon');
      else if (event === 'next') state.sim = deal(state);
      else if (event === 'done') state.complete = true;
    }
    if (turns.phase !== 'live') return;
    const steer = (id: string): Steer | null => { const held = inputs.get(id); return held?.k === 'd' && state.roster.find(person => person.id === id)?.connected ? held : null; };
    stepSim(sim, pose, state.history.latestMs ?? 0, steer, dtSeconds, nowMs, () => rand(state));
    if (sim.won && finishXrTurn(turns, nowMs)) settle(state);
  },
  onPresenceChange(state, playerId, connected) { const person = state.roster.find(item => item.id === playerId); if (person) person.connected = connected; },
  publicView(state, ctx) {
    const { turns, sim, config, pose } = state, over = turns.phase === 'recap' || turns.phase === 'finale' || turns.phase === 'done', live = turns.phase === 'live' || turns.phase === 'paused';
    return {
      rev: state.rev, roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), drivers: sim.cars.map(car => car.id), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns),
      remainingMs: xrRemainingMs(turns, ctx.nowMs, config), turnMs: config.turnMs,
      pose: pose && packPose(pose), limp: (ctx.nowMs < sim.limp[0] ? 1 : 0) | (ctx.nowMs < sim.limp[1] ? 2 : 0),
      cars: sim.cars.map(car => carWire(car, ctx.nowMs)), flat: sim.flat.map(Math.ceil), stock: sim.stock.map(left => left ? 0 : 1),
      charge: sim.charge, need: sim.need, zaps: sim.zaps, events: sim.events.map(event => ({ ...event })), gaze: live && sim.gaze ? [Math.round(sim.gaze[0] * 1000), Math.round(sim.gaze[1] * 1000), sim.gaze[2] ? 1 : 0] : null,
      // Mid-turn the standings already count the turn's points; they are banked when it ends.
      scores: state.roster.map((person, seat) => person.score + (over ? 0 : sim.gains[seat])), ...(over && sim.won ? { gains: [...sim.gains], won: sim.won } : {}),
      tally: { ...sim.tally }, away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
    };
  },
  playerView: () => null,
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    return { complete: state.complete, winners: people.filter(person => person.score === best).map(person => person.id), rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
  },
  dispose() {},
};
export default rules;
