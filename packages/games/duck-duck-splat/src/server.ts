import type { GameRules } from '../../../party-contract/src/index';
import { isHeadsetSeat, parseXrSeat, unpackPose, validateXrStart } from '../../../party-xr/src/index';
import { DEFAULT_SETTINGS, type Action, type Input, type Settings, type View } from './model';
import { act, createState, outcome, tick, view, type State } from './sim.server';

export type { State } from './sim.server';
const record = (raw: unknown, keys: readonly string[]) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.');
  return raw as Record<string, unknown>;
};
const finite = (value: unknown, limit: number): number => { if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) throw new Error('Invalid number.'); return value; };

export const rules: GameRules<State, Input, Action, Settings, View, null> = {
  validateSettings(raw) {
    const value = record(raw, ['turnSeconds', 'bots']), turnSeconds = value.turnSeconds ?? DEFAULT_SETTINGS.turnSeconds, bots = value.bots ?? DEFAULT_SETTINGS.bots;
    if (![30, 60, 90].includes(turnSeconds as number) || (bots !== 'auto' && bots !== 'none')) throw new Error('Choose a turn length and whether computer throwers join in.');
    return { turnSeconds, bots } as Settings;
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players, settings) {
    validateXrStart(players, { maxPeople: 8 });
    if (settings.bots === 'none' && players.filter(player => !isHeadsetSeat(player)).length < 2) throw new Error('With computer throwers off, at least two people need phones: one wears the glasses and one throws.');
  },
  neutralInput: () => ({ k: 'n' }),
  parseInput(raw) {
    const value = record(raw, ['k', 't', 'p', 'u', 'v']);
    if (value.k === 'n') return { k: 'n' };
    if (value.k === 'p') return { k: 'p', u: finite(value.u, 5), v: finite(value.v, 5) };
    if (value.k !== 'h') throw new Error('Invalid held input.');
    unpackPose(value.p);
    return { k: 'h', t: finite(value.t, 1e15), p: value.p as number[] };
  },
  parseAction(raw) {
    const value = record(raw, ['type', 'turn', 'u', 'v']), turn = finite(value.turn, 1e9);
    if (!Number.isInteger(turn)) throw new Error('Invalid turn.');
    if (value.type === 'throw') return { type: 'throw', turn, u: finite(value.u, 5), v: finite(value.v, 5) };
    if ((value.type !== 'start' && value.type !== 'again' && value.type !== 'skip') || 'u' in value || 'v' in value) throw new Error('Invalid action.');
    return { type: value.type, turn };
  },
  create: createState,
  applyAction: act,
  tick(state, inputs, _dt, nowMs) { tick(state, inputs, nowMs); },
  onPresenceChange(state, playerId, connected) { if (connected) state.connected.add(playerId); else state.connected.delete(playerId); },
  publicView: (state, ctx) => view(state, ctx.nowMs), playerView: () => null,
  outcome, dispose() {},
};
export default rules;
