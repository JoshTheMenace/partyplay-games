/**
 * The tuning panel as a page: every number that depends on a real head, real hands and real optics, each with what to watch
 * for. The host's Settings give it the room's settings (kept for the next round); a phone between turns gives it the room's
 * live copy and sends each change, which the glasses apply at once and remember. The glasses have the same panel inside.
 */
import { useEffect, useRef, useState } from 'react';
import { ArcadeButton } from '../../../party-ui/src/index';
import { DEFAULT_TUNING, TUNABLES, cleanTuning, formatTuning, type Tuning, type TuningKey } from './tuning';

export function TuningPanel({ values, onChange, disabled = false, live = false }: { values: Partial<Tuning>; onChange(change: Partial<Tuning>): void; disabled?: boolean; /** Changes go to the room as they are made, a few a second. */ live?: boolean }) {
  const [draft, setDraft] = useState<Partial<Tuning>>({}), waiting = useRef<Partial<Tuning>>({}), timers = useRef<ReturnType<typeof setTimeout>[]>([]), shown = { ...DEFAULT_TUNING, ...values, ...draft };
  useEffect(() => () => { for (const timer of timers.current) clearTimeout(timer); }, []);
  const change = (key: TuningKey, value: number) => {
    const clean = cleanTuning({ [key]: value }); if (!live) { onChange(clean); return; }
    // A dragged slider sends its latest value four times a second; the room's echo replaces the draft a moment later.
    setDraft(before => ({ ...before, ...clean })); const idle = !Object.keys(waiting.current).length; Object.assign(waiting.current, clean);
    if (idle) timers.current.push(setTimeout(() => { const out = waiting.current; waiting.current = {}; onChange(out); timers.current.push(setTimeout(() => { if (!Object.keys(waiting.current).length) setDraft({}); }, 1500)); }, 250));
  };
  return <div className="wg-tune">
    {TUNABLES.map(item => {
      const value = shown[item.key], id = `wg-tune-${item.key}`;
      return <div key={item.key} className="wg-tune-row">
        <label htmlFor={id}><span>{item.label}</span><output>{formatTuning(item, value)}</output></label>
        <div><button type="button" aria-label={`Lower ${item.label}`} disabled={disabled || value <= item.min} onClick={() => change(item.key, value - item.step)}>−</button>
          <input id={id} type="range" min={item.min} max={item.max} step={item.step} value={value} disabled={disabled} onChange={event => change(item.key, Number(event.target.value))}/>
          <button type="button" aria-label={`Raise ${item.label}`} disabled={disabled || value >= item.max} onClick={() => change(item.key, value + item.step)}>+</button></div>
        <small><b>Raise</b> if {item.raise}. <b>Lower</b> if {item.lower}.</small>
      </div>;
    })}
    <ArcadeButton tone="ghost" size="sm" disabled={disabled} onClick={() => { setDraft({}); onChange(DEFAULT_TUNING); }}>Back to the starting values</ArcadeButton>
  </div>;
}
