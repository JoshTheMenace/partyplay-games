import { lazy, Suspense } from 'react';
import { ToggleRow, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { isHeadsetSeat } from '../../../party-xr/src/seats';
import { standings } from './hud';
import { Phone } from './phone';
import type { Action, PrivateView, PublicView, Settings, WireInput } from './types';
import './styles.css';
const Sky = lazy(() => import('./scene'));

export const client: GameClientModule<WireInput, Action, Settings, PublicView, PrivateView> = {
  // The TV and the glasses' seat mount the 3D scene; phones keep a plain 2D screen.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: props => <XrLobbyView {...props} title="Thin Air" prefer="ar" phones="Phones race to guess the drawing."/>,
  SceneView: props => <Suspense fallback={null}><Sky {...props}/></Suspense>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the canvas.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="ta-settings">
    <label>Drawing time <select value={settings.seconds ?? 70} disabled={disabled} onChange={event => onChange({ ...settings, seconds: Number(event.target.value) as Settings['seconds'] })}><option value={45}>45 seconds</option><option value={70}>70 seconds</option><option value={90}>90 seconds</option></select></label>
    <label>Turns with the glasses <select value={settings.laps ?? 1} disabled={disabled} onChange={event => onChange({ ...settings, laps: Number(event.target.value) as Settings['laps'] })}><option value={1}>Once each</option><option value={2}>Twice each</option></select></label>
    <label>Words <select value={settings.words ?? 'hard'} disabled={disabled} onChange={event => onChange({ ...settings, words: event.target.value as Settings['words'] })}><option value="hard">Medium, tricky, fiendish</option><option value="easy">Easy, medium, tricky</option></select></label>
    <ToggleRow label="Computer guessers fill a small room" checked={(settings.bots ?? 'auto') === 'auto'} disabled={disabled} onChange={on => onChange({ ...settings, bots: on ? 'auto' : 'off' })}/>
  </div>,
  InstructionsView: ({ role }) => role === 'display'
    ? <><h2>Draw it out of thin air.</h2><p>One of you wears the glasses and gets a secret word. Pinch and hold to draw it in mid-air. No letters, no numbers. Everyone else types guesses on a phone: the faster you get it, the more it is worth, and the artist scores for everyone who does.</p></>
    : <><h2>Guess what is being drawn.</h2><p>Watch the TV and type guesses, as many as you like. When it is your turn, put on the glasses, pinch a word, then pinch and hold to draw.</p></>,
  ResultsView: ({ outcome, publicView, playerId }) => {
    const names = new Map(publicView.roster.map(seat => [seat.id, seat])), bots = standings(publicView).filter(row => row.bot);
    return <div className="ta-results"><p className="kp-eyebrow">Thin Air</p><h1>{outcome.rows.length === 1 ? `${outcome.rows[0].score} points!` : outcome.winners.length === 1 ? `${names.get(outcome.winners[0])?.name ?? 'Someone'} wins!` : 'A shared win!'}</h1>
      <ol className="ta-rank">{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId} data-win={outcome.winners.includes(row.playerId)}><i>{row.rank}</i><b style={{ background: names.get(row.playerId)?.color }}/><span>{names.get(row.playerId)?.name ?? 'Player'}</span><strong>{row.score}</strong></li>)}</ol>
      {!!bots.length && <p className="ta-hint">Computer guessers: {bots.map(row => `${row.name} ${row.score}`).join(' · ')}</p>}</div>;
  },
  prepare() {}, dispose() {},
};
export default client;
