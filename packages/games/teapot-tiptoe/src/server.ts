import type { GameRules } from '../../../party-contract/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { parseXrSeat, validateXrStart } from '../../../party-xr/src/seats';
import { HOUSE_IDS, RULE_IDS, SCALE, isTuneKey, snapTune, type Action, type Own, type Settings, type Tune, type View } from './model';
import { act, create, outcome, playerView, presence, publicView, tick, type Input, type State } from './sim.server';

export type { Input, State } from './sim.server';
/** People on phones besides the wearer. They all hide at once, and past this the houses have nowhere left to hide. */
export const MAX_PEOPLE = 32;
const record = (raw: unknown, keys: readonly string[], what: string) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw Error(`Invalid ${what}.`);
  return raw as Record<string, unknown>;
};
const among = <T>(value: unknown, options: readonly T[], what: string): T => { if (!options.includes(value as T)) throw Error(`Choose ${what}.`); return value as T; };
export const rules: GameRules<State, Input, Action, Settings, View, Own | null> = {
  validateSettings(raw) {
    const v = record(raw, ['seconds', 'hide', 'hiders', 'house', 'rule', 'hunts', 'music', 'tune'], 'settings'), hiders = v.hiders ?? 4, tune: Partial<Tune> = {};
    if (!Number.isInteger(hiders) || (hiders as number) < 0 || (hiders as number) > 6) throw Error('Choose up to six computer mice.');
    for (const [key, value] of Object.entries(record(v.tune ?? {}, Object.keys(v.tune ?? {}).filter(isTuneKey), 'tuning'))) { if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Invalid tuning.'); tune[key as keyof Tune] = snapTune(key as keyof Tune, value); }
    return {
      seconds: among(v.seconds ?? 90, [45, 90, 120, 150] as const, 'a 45, 90, 120 or 150 second hunt'),
      // Never under 45 seconds: the owner's rule. Longer is on offer; shorter is not.
      hide: among(v.hide ?? 45, [45, 60, 90] as const, 'a 45, 60 or 90 second hide'), hiders: hiders as number,
      house: among(v.house ?? 'tour', ['tour', ...HOUSE_IDS] as const, 'a house'), rule: among(v.rule ?? 'classic', RULE_IDS, 'house rules'), hunts: among(v.hunts ?? 2, [1, 2, 3, 4] as const, 'one to four hunts'), music: among(v.music ?? true, [true, false] as const, 'music on or off'), tune,
    };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players) { validateXrStart(players, { maxPeople: MAX_PEOPLE }); },
  // The glasses hold their packed pose in the house's frame, how large they show the house and whether they are on a head; a phone holds its stick.
  parseInput(raw) {
    if (Array.isArray(raw)) { const pose = unpackPose(raw); return { pose, scale: 1, on: pose.worn }; }
    if (raw && typeof raw === 'object' && 'pose' in raw) {
      const { pose, scale, on = false } = record(raw, ['pose', 'scale', 'on'], 'pose');
      if (typeof scale !== 'number' || !(scale >= SCALE.min && scale <= SCALE.max)) throw Error('Invalid scale.');
      if (typeof on !== 'boolean') throw Error('Invalid pose.');
      const sent = unpackPose(pose); return { pose: sent, scale, on: on || sent.worn };
    }
    const { x, y } = record(raw, ['x', 'y'], 'stick');
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1 || Math.abs(y) > 1) throw Error('Invalid stick.');
    const length = Math.max(1, Math.hypot(x, y));
    return { stick: { x: x / length, y: y / length } };
  },
  neutralInput: () => ({ stick: { x: 0, y: 0 } }),
  parseAction(raw) {
    const v = record(raw, ['t', 'turn', 'id', 'on', 'key', 'value'], 'action'), { t, turn, id, on, key, value } = v, only = (...keys: string[]) => Object.keys(v).every(name => name === 't' || name === 'turn' || keys.includes(name));
    if (!Number.isInteger(turn)) throw Error('Invalid action.');
    if ((t === 'start' || t === 'squeak' || t === 'shake' || t === 'haunt' || t === 'pass') && only()) return { t, turn: turn as number };
    if (t === 'poke' && only('id') && Number.isInteger(id)) return { t, turn: turn as number, id: id as number };
    if (t === 'disguise' && only('on') && typeof on === 'boolean') return { t, turn: turn as number, on };
    if (t === 'tune' && only('key', 'value') && (key === 'reset' || isTuneKey(key)) && typeof value === 'number' && Number.isFinite(value)) return { t, turn: turn as number, key, value };
    throw Error('Invalid action.');
  },
  create, applyAction: act, tick,
  onPresenceChange: presence,
  publicView, playerView, outcome, dispose() {},
};
export default rules;
