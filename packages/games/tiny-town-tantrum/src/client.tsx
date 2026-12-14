import { lazy, Suspense } from 'react';
import { ToggleRow, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { ResultTitle, Scores, standings } from './hud';
import { DISTRICTS, type Action, type Held, type Settings, type View } from './model';
import { Phone } from './phone';
import { setAssetBase } from './render/kit';
import './style.css';
const Town = lazy(() => import('./scene'));

export const client: GameClientModule<Held, Action, Settings, View, null> = {
  sceneSeat: () => true,
  LobbyView: props => <XrLobbyView {...props} title="Tiny Town Tantrum" prefer="ar"
    phones={props.settings.extraCharge ? 'Expert drivers · Drive batteries to the center. Each zap needs 20% more charge, rounded up.' :
      'Drive a battery from a yellow shop to the center ray. Three zaps beat the giant!'}
    note={<p className="pxr-lobby-note">The giant needs clear space for small hand motions. Put your phone down when it’s your turn to wear the glasses.</p>}/>,
  SceneView: props => <Suspense fallback={null}><Town {...props}/></Suspense>,
  // The TV overlay lives inside the mirror frame, so it lines up with the inset.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="ttt-settings">
    <label>Time per turn<select value={settings.seconds ?? 60} disabled={disabled} onChange={event => onChange({ ...settings, seconds: Number(event.target.value) as Settings['seconds'] })}>
      {[45, 60, 90, 120].map(n => <option value={n} key={n}>{n} seconds</option>)}</select></label>
    <label>Pass the glasses<select value={settings.format ?? 'tour'} disabled={disabled} onChange={event => onChange({ ...settings, format: event.target.value as Settings['format'] })}>
      <option value="sprint">Sprint · 1 turn</option><option value="tour">Tour · 3 turns (2 for a pair)</option><option value="relay">Relay · 6 turns</option></select></label>
    <label>District<select value={settings.district ?? 'mix'} disabled={disabled} onChange={event => onChange({ ...settings, district: event.target.value === 'mix' ? 'mix' : Number(event.target.value) as Settings['district'] })}>
      <option value="mix">Rotate each turn</option>{DISTRICTS.map((d, index) => <option key={d.name} value={index}>{d.name} · {d.icon}</option>)}</select></label>
    <ToggleRow label="Fill up to four cars with bots" checked={(settings.bots ?? 'auto') === 'auto'} disabled={disabled} onChange={on => onChange({ ...settings, bots: on ? 'auto' : 'off' })}/>
    <ToggleRow label="Expert drivers" checked={settings.extraCharge ?? false} disabled={disabled} onChange={extraCharge => onChange({ ...settings, extraCharge })}/>
    <p className="ttt-hint">Expert drivers need 20% more charge per zap, rounded up. Solo always has four bots.</p>
  </div>,
  InstructionsView: ({ role }) => <>
    <h2>{role === 'display' ? 'Three zaps to save Tiny Town' : 'Race the giant'}</h2>
    <p><b>Drivers</b> steer or hold Route. Pick up a battery at a yellow shop and bring it to the center for 20 points. A star gives 30 points and double charge. Shield when you see a shadow. Boost to escape. If caught, tap Wriggle.</p>
    <p><b>The giant</b> stays still with space to move both hands in open air. Pat cars flat, swat them aside or pinch to lift one. Aim and pinch high to pat from afar. Chain three hits or recover from a zap for a bigger pat. Each pat earns up to 8 points. Avoid touching the ray.</p>
    <p>Three zaps win it for the town. Run out the clock to win as the giant. The winning side gets 40 bonus points. Highest total wins.</p>
  </>,
  ResultsView: ({ publicView, playerId }) => {
    const rows = standings(publicView), self = rows.find(row => row.id === playerId);
    return <div className="ttt-results"><p className="kp-eyebrow">Tiny Town Tantrum · Final standings</p>
      <ResultTitle rows={rows}/>{self && <strong>You placed #{self.rank} · {self.score} points</strong>}
      <Scores rows={rows} playerId={playerId}/></div>;
  },
  prepare(ctx) { setAssetBase(ctx.assetBase); }, dispose() {},
};
export default client;
