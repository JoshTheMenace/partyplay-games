import { lazy, Suspense } from 'react';
import type { GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { Gains } from './hud';
import type { Action, Secret, Settings, View } from './model';
import { Phone } from './phone';
import './style.css';
const Workshop = lazy(() => import('./scene'));

export const client: GameClientModule<unknown, Action, Settings, View, Secret | null> = {
  // Every seat is 3D: the glasses at the bench, the TV's camera in the workshop, and a view over the wearer's shoulder on each phone.
  sceneSeat: () => true,
  LobbyView: props => <XrLobbyView {...props} title="Bad Advice" prefer={props.settings.xr ?? 'vr'} phones="Phones each get a secret clue to shout. One of you is told to lie."/>,
  SceneView: props => <Suspense fallback={null}><Workshop {...props}/></Suspense>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the canvas.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="ba-settings">
    <label>Each contraption gets <select value={settings.pace ?? 30} disabled={disabled} onChange={event => onChange({ ...settings, pace: Number(event.target.value) as Settings['pace'] })}><option value={20}>20 seconds</option><option value={30}>30 seconds</option><option value={45}>45 seconds</option></select></label>
    <label>Contraptions a turn <select value={settings.rounds ?? 3} disabled={disabled} onChange={event => onChange({ ...settings, rounds: Number(event.target.value) as Settings['rounds'] })}><option value={2}>Two</option><option value={3}>Three</option><option value={4}>Four</option></select></label>
    <label>Turns with the glasses <select value={settings.laps ?? 1} disabled={disabled} onChange={event => onChange({ ...settings, laps: Number(event.target.value) as Settings['laps'] })}><option value={1}>Once each</option><option value={2}>Twice each</option></select></label>
    <label>The glasses show <select value={settings.xr ?? 'vr'} disabled={disabled} onChange={event => onChange({ ...settings, xr: event.target.value as Settings['xr'] })}><option value="vr">A mad inventor’s workshop (VR)</option><option value="ar">The machine in your own room (AR)</option></select></label>
  </div>,
  InstructionsView: ({ role }) => role === 'display'
    ? <><h2>Trust nobody. Well, almost nobody.</h2><p>One of you wears the glasses and stands at a mad inventor’s machine. It wants one thing done: one lever, one rope, one bottle. Everyone else knows something about which, and shouts it. One or two of you are lying. Then the wearer points at whoever they think it was.</p></>
    : <><h2>Shout your clue. Or lie through your teeth.</h2><p>Your phone shows a clue that is true but never enough, or tells you that you are the liar and shows you the right answer. Shout. Plant one flag a contraption. When it is your turn, put on the glasses, listen, then pinch and hold the thing you believe in.</p></>,
  ResultsView: ({ outcome, publicView, playerId }) => {
    const names = new Map(publicView.roster.map(seat => [seat.id, seat]));
    return <div className="ba-results"><p className="kp-eyebrow">Bad Advice</p><h1>{outcome.rows.length === 1 ? `${outcome.rows[0].score} points!` : outcome.winners.length === 1 ? `${names.get(outcome.winners[0])?.name ?? 'Someone'} wins!` : 'A shared win!'}</h1><Gains view={{ ...publicView, reveal: undefined }} me={playerId} people/></div>;
  },
  prepare() {}, dispose() {},
};
export default client;
