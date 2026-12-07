/**
 * Every number that depends on real hands and real optics, in one place. Nothing here has been tried on real glasses:
 * the defaults are reasoned guesses, and the panels (in the glasses, on any phone, on the glasses' own page) change them
 * live. Pure: the rules validate a relayed change with `cleanTuning`, the glasses read `tuning()` every frame.
 */
export type Tunable = { key: string; label: string; unit: string; min: number; max: number; step: number; value: number; raise: string; lower: string };
export const TUNABLES = [
  { key: 'smooth', label: 'Pen smoothing', unit: 'ms', min: 0, max: 120, step: 5, value: 35, raise: 'the line wobbles while your hand is steady', lower: 'the line trails behind your fingers or rounds off corners' },
  { key: 'step', label: 'Smallest pen step', unit: 'mm', min: 2, max: 20, step: 1, value: 6, raise: 'the line knots up from tiny tremors', lower: 'small details (eyes, dots) do not appear' },
  { key: 'release', label: 'Pinch release wait', unit: 'ms', min: 0, max: 400, step: 20, value: 120, raise: 'a held line breaks into dashes', lower: 'the line keeps going after you let go' },
  { key: 'lost', label: 'Lost hand wait', unit: 'ms', min: 0, max: 1500, step: 50, value: 400, raise: 'a line ends when your hand nears the edge of the cameras’ view', lower: 'separate shapes get joined after your hand comes back' },
  { key: 'speed', label: 'Fastest hand accepted', unit: 'm/s', min: 2, max: 15, step: 1, value: 6, raise: 'fast strokes are cut in two', lower: 'straight spikes shoot across the drawing' },
  { key: 'reach', label: 'Gaze canvas distance', unit: 'cm', min: 40, max: 150, step: 5, value: 80, raise: 'ink drawn without a tracked hand appears too close', lower: 'it appears too far away' },
  { key: 'width', label: 'Ink width', unit: 'mm', min: 4, max: 28, step: 1, value: 8, raise: 'the line is hard to see against the room', lower: 'details run together' },
  { key: 'glow', label: 'Ink glow', unit: '%', min: 0, max: 100, step: 5, value: 40, raise: 'the line washes out in a bright room', lower: 'the halo smears small shapes' },
  { key: 'cardDist', label: 'Card distance', unit: 'cm', min: 80, max: 300, step: 10, value: 150, raise: 'text is hard to focus on or doubles', lower: 'text is too small to read' },
  { key: 'cardSize', label: 'Card size', unit: '%', min: 50, max: 160, step: 5, value: 100, raise: 'text is too small to read', lower: 'cards are cut off at the edge of the display' },
  { key: 'cardDrop', label: 'Card height', unit: 'cm', min: -50, max: 30, step: 2, value: -12, raise: 'cards sit too low in the display', lower: 'cards sit too high' },
  { key: 'deskDist', label: 'Palette distance', unit: 'cm', min: 40, max: 160, step: 5, value: 80, raise: 'the palette crowds the drawing', lower: 'the colours are hard to hit' },
  { key: 'deskDrop', label: 'Palette drop', unit: 'cm', min: 10, max: 110, step: 5, value: 70, raise: 'strokes drawn low land on the palette', lower: 'you must look too far down to find it' },
  { key: 'deskSize', label: 'Palette size', unit: '%', min: 50, max: 180, step: 5, value: 100, raise: 'the colours are hard to hit', lower: 'the palette does not fit in the display' },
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

// This device's values. Only the glasses (and a stand-in) draw with them; a phone's panel edits the room's copy instead.
const STORE = 'thin-air.tuning.v1', listeners = new Set<() => void>();
let current: Tuning | null = null, version = 0;
const load = (): Tuning => { try { return { ...DEFAULT_TUNING, ...cleanTuning(JSON.parse(localStorage.getItem(STORE) ?? '{}')) }; } catch { return { ...DEFAULT_TUNING }; } };
export const tuning = (): Tuning => current ??= load();
/** Merge a change, keep it for next time, tell the listeners. Returns true when something actually changed. */
export function setTuning(change: Partial<Tuning>): boolean {
  const before = tuning(), next = { ...before, ...cleanTuning(change) };
  if (TUNABLES.every(item => next[item.key] === before[item.key])) return false;
  current = next; version++; try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* Private mode: the change lasts for this page only. */ }
  for (const listener of listeners) listener();
  return true;
}
/** Counts the changes made on this device, so a frame loop can notice one without comparing objects. */
export const tuningVersion = () => version;
export const resetTuning = () => setTuning(DEFAULT_TUNING);
export const onTuning = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
