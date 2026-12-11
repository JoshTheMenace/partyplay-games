/**
 * The tuning table as a form: every number that depends on real hands, heads and optics, with which way to turn it when
 * something is wrong on the real thing. The host's Game rules show it (it sets the evening's starting values); the glasses'
 * own page and the wearer's phone show it too (they change it on the spot). Inside a session the same table is on a card,
 * under Tune.
 */
import { ArcadeButton } from '../../../party-ui/src/index';
import { TUNE_KEYS, TUNE_SPEC, tuned, type Tune, type TuneKey } from './model';

export function TunePanel({ values, onChange, onReset, disabled }: { values: Partial<Tune>; onChange(key: TuneKey, value: number): void; onReset(): void; disabled?: boolean }) {
  const now = tuned(values), changed = TUNE_KEYS.filter(key => now[key] !== TUNE_SPEC[key].def).length;
  return <div className="dds-tune">
    {TUNE_KEYS.map(key => { const spec = TUNE_SPEC[key]; return <label key={key} data-changed={now[key] !== spec.def || undefined}>
      <span><b>{spec.label}</b><em>{spec.side === 'rules' ? 'rules' : 'glasses'}</em><strong className="kp-numeral">{now[key]} {spec.unit}</strong></span>
      <input type="range" min={spec.min} max={spec.max} step={spec.step} value={now[key]} disabled={disabled} aria-label={spec.label} onChange={event => onChange(key, Number(event.target.value))}/>
      <small>{spec.turn}</small>
    </label>; })}
    <ArcadeButton tone="ghost" disabled={disabled || !changed} onClick={onReset}>{changed ? `Back to the defaults (${changed} changed)` : 'All at their defaults'}</ArcadeButton>
  </div>;
}
