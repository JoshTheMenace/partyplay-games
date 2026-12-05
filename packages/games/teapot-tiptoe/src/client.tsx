import { lazy, Suspense } from 'react';
import type { GameClientModule, InstructionsViewProps, ResultsViewProps, SettingsViewProps } from '../../../party-ui/src/index';
// The light half of party-xr: no three.js reaches a phone through the lobby.
import { XrLobbyView, isHeadsetSeat } from '../../../party-xr/src/dom';
import { RULES, type Action, type Held, type Own, type Settings, type View } from './model';
import { Phone } from './phone';
import './style.css';

// Phones never mount the scene, so three.js stays out of their download.
const House = lazy(() => import('./scene'));
function Settings({ settings, onChange, disabled }: SettingsViewProps<Settings>) {
  const seconds = settings?.seconds ?? 90, hiders = settings?.hiders ?? 4;
  return <div className="kp-row">
    <label>Turn length <select value={seconds} disabled={disabled} onChange={event => onChange({ seconds: Number(event.target.value) as Settings['seconds'], hiders })}><option value={45}>Quick · 45 seconds</option><option value={90}>90 seconds</option><option value={120}>2 minutes</option><option value={150}>Long · 2½ minutes</option></select></label>
    <label>Computer mice fill the house to <select value={hiders} disabled={disabled} onChange={event => onChange({ seconds, hiders: Number(event.target.value) })}>{[0, 1, 2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count ? `${count} ${count === 1 ? 'hider' : 'hiders'}` : 'people only'}</option>)}</select></label>
  </div>;
}
const Instructions = ({ role }: InstructionsViewProps) => <>
  <h2>One seeker in the glasses. Everyone else is a mouse.</h2>
  <ul>
    <li><b>Seeker:</b> sit down and put the dollhouse on the floor. Pinch the floor and pull to slide the house past you; pinch with both hands to turn or resize it, or use Turn and Size. Point at a suspect and pinch to poke it: a real prop costs {RULES.missMs / 1000} seconds. Poke a table or a bed to rattle out whoever is under it.</li>
    <li><b>Mice:</b> carry crumbs to a mouse hole and set off the gadget in each room. Disguise as something that belongs in the room you are in. Walls and tables hide you: the dark floor on your screen is where the giant cannot see.</li>
    <li><b>Tiptoe.</b> Push the stick gently and you leave no trace. Run flat out and you kick up dust and bang doors.</li>
    <li><b>Freeze when watched.</b> Keep moving in the pool of light and you are spotted. A teapot that holds still is just a teapot.</li>
    <li><b>Squeak</b> for points: the nearer the light, the more it pays, and the seeker hears where it came from.</li>
  </ul>
  <p className="kp-muted">{role === 'display' ? 'This screen shows what the seeker sees. Everyone takes a turn with the glasses.' : 'Stick to scurry, drag the picture to turn the camera, Disguise and Squeak under your other thumb.'}</p>
</>;
function Results({ outcome, publicView: view, playerId }: ResultsViewProps<View>) {
  const name = (id: string) => view?.cast.find(person => person.id === id), mice = view?.cast.filter(person => person.role === 'hide') ?? [];
  // One seat alone played one turn against computer mice: the catch is the result. Computer mice have no score and no row.
  const solo = outcome.rows.length === 1 && mice.length > 0 && mice.every(mouse => mouse.bot), caught = mice.filter(mouse => mouse.caught).length;
  return <div className="tt-results">
    <p className="kp-eyebrow">Teapot Tiptoe</p><h1>{solo ? caught === mice.length ? 'Every mouse caught!' : `Caught ${caught} of ${mice.length} mice` : outcome.winners.length > 1 ? 'A tie!' : `${name(outcome.winners[0])?.name ?? 'Nobody'} wins`}</h1>
    <ol className="tt-standings">{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId || undefined}><b className="tt-rank kp-numeral">{row.rank}</b><i style={{ background: name(row.playerId)?.color }} aria-hidden="true"/><span>{name(row.playerId)?.name ?? 'Player'}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>
  </div>;
}

export const client: GameClientModule<Held, Action, Settings, View, Own | null> = {
  // The TV and the glasses mount the scene; a hiding phone draws its own third-person view inside its controller, so a phone without WebGL still plays.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: props => <XrLobbyView {...props} title="Teapot Tiptoe" prefer="ar" phones="Phones are the mice."/>,
  SceneView: props => <Suspense fallback={null}><House {...props}/></Suspense>,
  // The TV's HUD is drawn inside the mirror's frame by the scene, so it lines up with the canvas.
  DisplayView: () => null, ControllerView: Phone, SettingsView: Settings, InstructionsView: Instructions, ResultsView: Results,
  prepare() {}, dispose() {},
};
export default client;
