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
const count = (value: unknown): number => { const n = finite(value, 1e9); if (!Number.isInteger(n) || n < 0) throw new Error('Invalid counter.'); return n; };
const aim = (value: unknown): [number, number] => { if (!Array.isArray(value) || value.length !== 2) throw new Error('Invalid aim.'); return [finite(value[0], 5), finite(value[1], 5)]; };

export const rules: GameRules<State, Input, Action, Settings, View, null> = {
  validateSettings(raw) {
    const value = record(raw, ['length', 'bots', 'world']), length = value.length ?? DEFAULT_SETTINGS.length, bots = value.bots ?? DEFAULT_SETTINGS.bots, world = value.world ?? DEFAULT_SETTINGS.world;
    if ((length !== 'full' && length !== 'quick') || (bots !== 'auto' && bots !== 'none') || (world !== 'ar' && world !== 'vr')) throw new Error('Choose a turn length, whether computer throwers join in, and where the glasses play.');
    return { length, bots, world };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players, settings) {
    validateXrStart(players, { maxPeople: 8 });
    if (settings.bots === 'none' && players.filter(player => !isHeadsetSeat(player)).length < 2) throw new Error('With computer throwers off, at least two people need phones: one wears the glasses and one throws.');
  },
  neutralInput: () => ({ k: 'n' }),
  parseInput(raw) {
    const value = record(raw, ['k', 't', 'p', 'n', 'f', 'm', 'w', 'a']);
    if (value.k === 'n') return { k: 'n' };
    if (value.k === 'p') return { k: 'p', n: count(value.n), f: aim(value.f), m: count(value.m), w: count(value.w), ...(value.a !== undefined ? { a: aim(value.a) } : {}) };
    if (value.k !== 'h') throw new Error('Invalid held input.');
    unpackPose(value.p);
    return { k: 'h', t: finite(value.t, 1e15), p: value.p as number[] };
  },
  parseAction(raw) {
    const value = record(raw, ['type', 'turn']), turn = finite(value.turn, 1e9);
    if (!Number.isInteger(turn) || (value.type !== 'start' && value.type !== 'again' && value.type !== 'skip')) throw new Error('Invalid action.');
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
