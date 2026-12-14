import type { GameRules } from '../../../party-contract/src/index';
import { isHeadsetSeat, parseXrSeat, unpackPose, validateXrStart } from '../../../party-xr/src/index';
import { DEFAULT_SETTINGS, KITCHEN_IDS, MAX_PEOPLE, TUNE_KEYS, snapTune, type Action, type Input, type Settings, type Tune, type TuneKey, type View } from './model';
import { act, createState, outcome, tick, view, type State } from './sim.server';

export type { State } from './sim.server';
const record = (raw: unknown, keys: readonly string[]) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.');
  return raw as Record<string, unknown>;
};
const finite = (value: unknown, limit: number): number => { if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) throw new Error('Invalid number.'); return value; };
const count = (value: unknown): number => { const n = finite(value, 1e9); if (!Number.isInteger(n) || n < 0) throw new Error('Invalid counter.'); return n; };
const aim = (value: unknown): [number, number] => { if (!Array.isArray(value) || value.length !== 2) throw new Error('Invalid aim.'); return [finite(value[0], 5), finite(value[1], 5)]; };
const among = <T,>(value: unknown, options: readonly T[], what: string): T => { if (!options.includes(value as T)) throw new Error(`Choose ${what}.`); return value as T; };
const isTuneKey = (key: unknown): key is TuneKey => TUNE_KEYS.includes(key as TuneKey);
const ACTIONS = ['start', 'again', 'skip', 'gentle', 'calibrate', 'taught'] as const, YES_NO = [true, false] as const;

export const rules: GameRules<State, Input, Action, Settings, View, null> = {
  validateSettings(raw) {
    const value = record(raw, Object.keys(DEFAULT_SETTINGS)), pick = <K extends keyof Settings>(key: K) => value[key] ?? DEFAULT_SETTINGS[key], tune: Partial<Tune> = {};
    for (const [key, amount] of Object.entries(record(value.tune ?? {}, TUNE_KEYS))) tune[key as TuneKey] = snapTune(key as TuneKey, finite(amount, 1e6));
    return {
      length: among(pick('length'), ['full', 'quick'] as const, 'a turn length'), kitchen: among(pick('kitchen'), ['tour', ...KITCHEN_IDS] as const, 'a kitchen'), rule: among(pick('rule'), ['classic', 'rush', 'golden'] as const, 'the house rules'),
      wearers: among(pick('wearers'), [0, 4, 8] as const, 'how many wear the glasses'), bots: among(pick('bots'), ['auto', 'none'] as const, 'whether computer chefs join in'), world: among(pick('world'), ['ar', 'vr'] as const, 'where the glasses play'),
      gentle: among(pick('gentle'), YES_NO, 'gentle turns on or off'), lesson: among(pick('lesson'), YES_NO, 'the lesson on or off'), music: among(pick('music'), YES_NO, 'music on or off'), tune,
    };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players, settings) {
    validateXrStart(players, { maxPeople: MAX_PEOPLE });
    if (settings.bots === 'none' && players.filter(player => !isHeadsetSeat(player)).length < 2) throw new Error('With computer chefs off, at least two people need phones: one wears the glasses and one throws.');
  },
  neutralInput: () => ({ k: 'n' }),
  parseInput(raw) {
    const value = record(raw, ['k', 't', 'p', 'b', 'n', 'f', 'm', 'w', 's', 'o', 'c', 'a']);
    if (value.k === 'n') return { k: 'n' };
    if (value.k === 'p') return { k: 'p', n: count(value.n), f: aim(value.f), m: count(value.m), w: count(value.w), s: count(value.s ?? 0), o: count(value.o ?? 0), c: among(value.c ?? 0, [0, 1, 2] as const, 'a card'), ...(value.a !== undefined ? { a: aim(value.a) } : {}) };
    if (value.k !== 'h') throw new Error('Invalid held input.');
    unpackPose(value.p);
    return { k: 'h', t: finite(value.t, 1e15), p: value.p as number[], ...(value.b ? { b: 1 as const } : {}) };
  },
  parseAction(raw) {
    const value = record(raw, ['type', 'turn', 'key', 'value']), turn = finite(value.turn, 1e9);
    if (!Number.isInteger(turn)) throw new Error('Invalid action.');
    if (value.type === 'tune') { if (value.key !== 'reset' && !isTuneKey(value.key)) throw new Error('Invalid tuning.'); return { type: 'tune', turn, key: value.key, value: finite(value.value ?? 0, 1e6) }; }
    if (value.key !== undefined || value.value !== undefined) throw new Error('Invalid action.');
    return { type: among(value.type, ACTIONS, 'an action'), turn };
  },
  create: createState,
  applyAction: act,
  tick(state, inputs, _dt, nowMs) { tick(state, inputs, nowMs); },
  onPresenceChange(state, playerId, connected) { if (connected) state.connected.add(playerId); else state.connected.delete(playerId); },
  publicView: (state, ctx) => view(state, ctx.nowMs), playerView: () => null,
  outcome, dispose() {},
};
export default rules;
