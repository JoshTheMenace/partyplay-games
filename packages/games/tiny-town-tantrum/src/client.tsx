import { lazy, Suspense } from 'react';
import { ToggleRow, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { standings } from './hud';
import type { Action, Held, Settings, View } from './model';
import { Phone } from './phone';
import { setAssetBase } from './render/kit';
import './style.css';
const Town = lazy(() => import('./scene'));

export const client: GameClientModule<Held, Action, Settings, View, null> = {
  // Every seat is 3D: the glasses, the TV's helicopter, and a chase camera on each phone.
  sceneSeat: () => true,
  LobbyView: props => <XrLobbyView {...props} title="Tiny Town Tantrum" prefer="ar" phones="Phones drive the townsfolk’s little cars."/>,
  SceneView: props => <Suspense fallback={null}><Town {...props}/></Suspense>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the canvas.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="ttt-settings">
    <label>A turn as the giant <select value={settings.seconds ?? 90} disabled={disabled} onChange={event => onChange({ ...settings, seconds: Number(event.target.value) as Settings['seconds'] })}><option value={60}>60 seconds</option><option value={90}>90 seconds</option><option value={120}>2 minutes</option></select></label>
    <label>Turns with the glasses <select value={settings.laps ?? 1} disabled={disabled} onChange={event => onChange({ ...settings, laps: Number(event.target.value) as Settings['laps'] })}><option value={1}>Once each</option><option value={2}>Twice each</option></select></label>
    <ToggleRow label="Computer drivers fill a small town" checked={(settings.bots ?? 'auto') === 'auto'} disabled={disabled} onChange={on => onChange({ ...settings, bots: on ? 'auto' : 'off' })}/>
  </div>,
  InstructionsView: ({ role }) => role === 'display'
    ? <><h2>A giant is having a tantrum over a toy town.</h2><p>One of you wears the glasses: the town floats in front of you and your bare hands are the weapons. Slam a flat hand, swat sideways, pinch a car and throw it. Everyone else drives: fetch batteries from the yellow shops and charge the Tickle Ray. Three zaps and the town wins the turn.</p></>
    : <><h2>Drive for your life.</h2><p>Steer with the stick, the way the camera faces. Load a battery at a yellow shop and bring it to the ray in the middle. Watch for shadows. When it is your turn, put on the glasses and clear a space first.</p></>,
  ResultsView: ({ outcome, publicView, playerId }) => {
    const names = new Map(publicView.roster.map(seat => [seat.id, seat])), bots = standings(publicView).filter(row => row.bot);
    return <div className="ttt-results"><p className="kp-eyebrow">Tiny Town Tantrum</p><h1>{outcome.rows.length === 1 ? `${outcome.rows[0].score} points!` : outcome.winners.length === 1 ? `${names.get(outcome.winners[0])?.name ?? 'Someone'} wins!` : 'A shared win!'}</h1>
      <ol className="ttt-gains">{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId} data-win={outcome.winners.includes(row.playerId)}><b style={{ background: names.get(row.playerId)?.color }}/><span>{names.get(row.playerId)?.name ?? 'Player'}</span><strong>{row.score}</strong></li>)}</ol>
      {!!bots.length && <p className="ttt-hint">Computer drivers: {bots.map(row => `${row.name} ${row.score}`).join(' · ')}</p>}</div>;
  },
  prepare(ctx) { setAssetBase(ctx.assetBase); }, dispose() {},
};
export default client;
