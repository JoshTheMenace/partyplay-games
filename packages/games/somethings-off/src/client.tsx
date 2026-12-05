import { lazy, Suspense } from 'react';
import { ToggleRow, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { standings } from './hud';
import type { Action, Secret, Settings, View } from './model';
import { Phone } from './phone';
import './style.css';
const Cabinet = lazy(() => import('./scene'));

export const client: GameClientModule<unknown, Action, Settings, View, Secret | null> = {
  // Every seat is 3D: the glasses inside the cabinet, the TV high behind the wearer, and the same view on each phone.
  sceneSeat: () => true,
  LobbyView: props => <XrLobbyView {...props} title="Something’s Off" prefer={props.settings.xr ?? 'vr'} phones="Phones each secretly change one thing while the lights are out."/>,
  SceneView: props => <Suspense fallback={null}><Cabinet {...props}/></Suspense>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the canvas.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="so-settings">
    <label>The hunt lasts <select value={settings.hunt ?? 45} disabled={disabled} onChange={event => onChange({ ...settings, hunt: Number(event.target.value) as Settings['hunt'] })}><option value={30}>30 seconds</option><option value={45}>45 seconds</option><option value={60}>60 seconds</option></select></label>
    <label>Turns with the glasses <select value={settings.laps ?? 1} disabled={disabled} onChange={event => onChange({ ...settings, laps: Number(event.target.value) as Settings['laps'] })}><option value={1}>Once each</option><option value={2}>Twice each</option></select></label>
    <label>The glasses show <select value={settings.xr ?? 'vr'} disabled={disabled} onChange={event => onChange({ ...settings, xr: event.target.value as Settings['xr'] })}><option value="vr">A curiosity shop (VR)</option><option value="ar">Your own room (AR)</option></select></label>
    <label>This TV shows who changed what <select value={settings.tv ?? 'auto'} disabled={disabled} onChange={event => onChange({ ...settings, tv: event.target.value as Settings['tv'] })}><option value="auto">Only when the wearer cannot see it (VR)</option><option value="all">Always: the wearer promises not to peek</option><option value="safe">Never, until each reveal</option></select></label>
    <ToggleRow label="Computer meddlers fill a small room" checked={(settings.bots ?? 'auto') === 'auto'} disabled={disabled} onChange={on => onChange({ ...settings, bots: on ? 'auto' : 'off' })}/>
  </div>,
  InstructionsView: ({ role }) => role === 'display'
    ? <><h2>A memory game, sabotaged.</h2><p>One of you wears the glasses and gets 20 seconds to memorise a cabinet of 27 curiosities. The lights go out and everyone else secretly changes one thing each: flip it, shrink it, repaint it, swap it. Lights on: the wearer points at what changed and pinches. A wrong guess costs time and pays the room.</p></>
    : <><h2>Change one thing. Keep a straight face.</h2><p>Tap a thing in the cabinet, then what to do to it. Bold changes are worth 1 if they survive, subtle ones up to 3. During the hunt, rattle an innocent thing as bait. When it is your turn, put on the glasses and memorise.</p></>,
  ResultsView: ({ outcome, publicView, playerId }) => {
    const names = new Map(publicView.roster.map(seat => [seat.id, seat])), bots = standings(publicView).filter(row => row.bot);
    return <div className="so-results"><p className="kp-eyebrow">Something’s Off</p><h1>{outcome.rows.length === 1 ? `${outcome.rows[0].score} points!` : outcome.winners.length === 1 ? `${names.get(outcome.winners[0])?.name ?? 'Someone'} wins!` : 'A shared win!'}</h1>
      <ol className="so-gains">{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId} data-win={outcome.winners.includes(row.playerId)}><b style={{ background: names.get(row.playerId)?.color }}/><span>{names.get(row.playerId)?.name ?? 'Player'}</span><strong>{row.score}</strong></li>)}</ol>
      {!!bots.length && <p className="so-hint">Computer meddlers: {bots.map(row => `${row.name} ${row.score}`).join(' · ')}</p>}</div>;
  },
  prepare() {}, dispose() {},
};
export default client;
