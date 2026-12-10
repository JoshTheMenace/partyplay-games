/**
 * Every number that depends on a real head, real hands and real optics, in one place. Nothing here has been tried on real
 * glasses: the defaults are reasoned guesses. The room keeps one copy (the rules validate a change with `cleanTuning`), the
 * panels on the host screen, on the glasses' page and inside the glasses change it live, and the glasses remember it.
 */
export type Tunable = { key: string; label: string; unit: string; min: number; max: number; step: number; value: number; raise: string; lower: string };
export const TUNABLES = [
  { key: 'tilt', label: 'Flinch: head tip ignored', unit: '°/s', min: 5, max: 80, step: 1, value: 20, raise: 'calm looking about scores as a twitch', lower: 'a real jump scores under 30' },
  { key: 'recoil', label: 'Flinch: recoil ignored', unit: 'cm/s', min: 2, max: 40, step: 1, value: 8, raise: 'shifting weight scores as a twitch', lower: 'stepping back from a scare scores nothing' },
  { key: 'yaw', label: 'Flinch: head turn ignored', unit: '°/s', min: 60, max: 400, step: 10, value: 180, raise: 'a quick look round scores as a flinch', lower: 'spinning away from a scare scores nothing' },
  { key: 'gain', label: 'Flinch: sensitivity', unit: '%', min: 40, max: 250, step: 5, value: 100, raise: 'a proper jump scores under 70', lower: 'everything scores 90 or more' },
  { key: 'wisp', label: 'Wisp size', unit: '%', min: 60, max: 250, step: 10, value: 100, raise: 'wisps are hard to see or to hit', lower: 'wisps hide the room behind them' },
  { key: 'reach', label: 'Longest hop', unit: 'm', min: 4, max: 10, step: .2, value: 8.2, raise: 'crossing a room takes too many pinches', lower: 'far wisps are too small to pinch' },
  { key: 'cone', label: 'Aiming cone', unit: '%', min: 50, max: 220, step: 10, value: 100, raise: 'you point at a wisp or a gremlin and nothing lights up', lower: 'the wrong thing lights up when two are close together' },
  { key: 'size', label: 'HUD size', unit: '%', min: 50, max: 160, step: 5, value: 100, raise: 'the cards are too small to read', lower: 'the cards run off the edge of what the glasses show' },
  { key: 'hud', label: 'HUD distance', unit: 'cm', min: 80, max: 300, step: 10, value: 150, raise: 'the cards are hard to focus on or look double', lower: 'the cards hang inside walls and furniture' },
  { key: 'glide', label: 'Glide time', unit: 'ms', min: 120, max: 600, step: 20, value: 220, raise: 'a glide feels like a lurch', lower: 'a glide makes you queasy' },
  { key: 'pinch', label: 'Pinch wait', unit: 'ms', min: 100, max: 800, step: 20, value: 300, raise: 'one pinch hops or bonks twice', lower: 'quick pinches are ignored' },
  { key: 'gaze', label: 'Thief-catching gaze', unit: '°', min: 12, max: 50, step: 1, value: 28, raise: 'you look straight at a thief and it still gets away', lower: 'thieves are caught without being looked at' },
  { key: 'lamp', label: 'Lantern reach', unit: 'm', min: 2.5, max: 8, step: .1, value: 4.6, raise: 'fakes and traps only show when you are on top of them', lower: 'the lantern gives every trap away from across the room' },
] as const satisfies readonly Tunable[];
export type TuningKey = typeof TUNABLES[number]['key'];
export type Tuning = Record<TuningKey, number>;
export const DEFAULT_TUNING = Object.fromEntries(TUNABLES.map(item => [item.key, item.value])) as Tuning;
/** Keep the known keys of an untrusted object, each snapped to its step and clamped to its range. */
export function cleanTuning(raw: unknown): Partial<Tuning> {
  const out: Partial<Tuning> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const item of TUNABLES) { const value = (raw as Record<string, unknown>)[item.key]; if (typeof value === 'number' && Number.isFinite(value)) out[item.key] = Math.round(Math.max(item.min, Math.min(item.max, Math.round(value / item.step) * item.step)) * 100) / 100; }
  return out;
}
export const formatTuning = (item: Tunable, value: number) => `${Number.isInteger(item.step) ? Math.round(value) : value.toFixed(1)} ${item.unit}`;
/** What the glasses keep between evenings (the room server forgets when it restarts). */
const STORE = 'wall-gremlins.tuning.v1';
export const storedTuning = (): Partial<Tuning> => { try { return cleanTuning(JSON.parse(localStorage.getItem(STORE) ?? '{}')); } catch { return {}; } };
export const storeTuning = (values: Tuning) => { try { localStorage.setItem(STORE, JSON.stringify(values)); } catch { /* Private mode: it lasts for this page only. */ } };
