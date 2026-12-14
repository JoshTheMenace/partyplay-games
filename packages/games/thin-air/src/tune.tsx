/**
 * The tuning panel as a page: every number that depends on real hands and real optics, each with what to watch for.
 * On the glasses' own page it edits the values kept on that device. On a phone it is given the room's copy and a way to
 * send a change, which the glasses apply at once and keep. (The same numbers have a pinchable panel inside the glasses.)
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArcadeButton } from '../../../party-ui/src/index';
import { DEFAULT_TUNING, TUNABLES, cleanTuning, formatTuning, onTuning, resetTuning, setTuning, tuning, type Tuning, type TuningKey } from './tuning';

export function TuningPanel({ values, onChange }: { values?: Partial<Tuning>; onChange?(change: Partial<Tuning>): void }) {
  const local = useSyncExternalStore(onTuning, tuning, () => DEFAULT_TUNING), [draft, setDraft] = useState<Partial<Tuning>>({}), waiting = useRef<Partial<Tuning>>({}), timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { for (const timer of timers.current) clearTimeout(timer); }, []);
  const shown = onChange ? { ...DEFAULT_TUNING, ...values, ...draft } : local;
  const change = (key: TuningKey, value: number) => {
    const clean = cleanTuning({ [key]: value });
    if (!onChange) { setTuning(clean); return; }
    // A dragged slider sends its latest value four times a second, and the room's echo replaces the draft a moment later.
    setDraft(before => ({ ...before, ...clean })); const idle = !Object.keys(waiting.current).length; Object.assign(waiting.current, clean);
    if (idle) timers.current.push(setTimeout(() => { const out = waiting.current; waiting.current = {}; onChange(out); timers.current.push(setTimeout(() => { if (!Object.keys(waiting.current).length) setDraft({}); }, 1500)); }, 250));
  };
  return <div className="ta-tune">
    <p className="ta-hint">{onChange ? 'Changes reach the glasses at once and stay on them.' : 'Kept on this device. The same panel is inside the glasses: pinch “Tune the glasses” before a turn.'}</p>
    {TUNABLES.map(item => {
      const value = shown[item.key], id = `ta-tune-${item.key}`;
      return <div key={item.key} className="ta-tune-row">
        <label htmlFor={id}><span>{item.label}</span><output>{formatTuning(item, value)}</output></label>
        <div><button type="button" aria-label={`Lower ${item.label}`} disabled={value <= item.min} onClick={() => change(item.key, value - item.step)}>−</button>
          <input id={id} type="range" min={item.min} max={item.max} step={item.step} value={value} onChange={event => change(item.key, Number(event.target.value))}/>
          <button type="button" aria-label={`Raise ${item.label}`} disabled={value >= item.max} onClick={() => change(item.key, value + item.step)}>+</button></div>
        <small><b>Raise</b> if {item.raise}. <b>Lower</b> if {item.lower}.</small>
      </div>;
    })}
    <ArcadeButton tone="ghost" size="sm" onClick={() => onChange ? onChange(DEFAULT_TUNING) : resetTuning()}>Back to the starting values</ArcadeButton>
  </div>;
}
