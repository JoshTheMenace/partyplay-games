import type { GameRules } from '../../../party-contract/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { parseXrSeat, validateXrStart } from '../../../party-xr/src/seats';
import { SCALE, type Action, type Own, type Settings, type View } from './model';
import { act, create, outcome, playerView, presence, publicView, tick, type Input, type State } from './sim.server';

export type { Input, State } from './sim.server';
const record = (raw: unknown, keys: readonly string[], what: string) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw Error(`Invalid ${what}.`);
  return raw as Record<string, unknown>;
};
export const rules: GameRules<State, Input, Action, Settings, View, Own | null> = {
  validateSettings(raw) {
    const v = record(raw, ['seconds', 'hiders'], 'settings'), seconds = v.seconds ?? 90, hiders = v.hiders ?? 4;
    if (seconds !== 45 && seconds !== 90 && seconds !== 120 && seconds !== 150 || !Number.isInteger(hiders) || (hiders as number) < 0 || (hiders as number) > 6) throw Error('Choose a 45, 90, 120 or 150 second turn and up to six computer mice.');
    return { seconds, hiders: hiders as number };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players) { validateXrStart(players, { maxPeople: 10 }); },
  // The glasses hold their packed pose in the house's frame and how large they show the house; a phone holds its stick.
  parseInput(raw) {
    if (Array.isArray(raw)) return { pose: unpackPose(raw), scale: 1 };
    if (raw && typeof raw === 'object' && 'pose' in raw) {
      const { pose, scale } = record(raw, ['pose', 'scale'], 'pose');
      if (typeof scale !== 'number' || !(scale >= SCALE.min && scale <= SCALE.max)) throw Error('Invalid scale.');
      return { pose: unpackPose(pose), scale };
    }
    const { x, y } = record(raw, ['x', 'y'], 'stick');
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1 || Math.abs(y) > 1) throw Error('Invalid stick.');
    const length = Math.max(1, Math.hypot(x, y));
    return { stick: { x: x / length, y: y / length } };
  },
  neutralInput: () => ({ stick: { x: 0, y: 0 } }),
  parseAction(raw) {
    const v = record(raw, ['t', 'turn', 'id', 'on'], 'action'), { t, turn, id, on } = v, only = (...keys: string[]) => Object.keys(v).every(key => key === 't' || key === 'turn' || keys.includes(key));
    if (!Number.isInteger(turn)) throw Error('Invalid action.');
    if ((t === 'start' || t === 'squeak') && only()) return { t, turn: turn as number };
    if (t === 'poke' && only('id') && Number.isInteger(id)) return { t, turn: turn as number, id: id as number };
    if (t === 'disguise' && only('on') && typeof on === 'boolean') return { t, turn: turn as number, on };
    throw Error('Invalid action.');
  },
  create, applyAction: act, tick,
  onPresenceChange: (state, playerId, connected) => presence(state, playerId, connected),
  publicView, playerView, outcome, dispose() {},
};
export default rules;
