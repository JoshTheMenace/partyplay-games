import { lazy, Suspense } from 'react';
import type { GameClientModule, InstructionsViewProps, ResultsViewProps, SettingsViewProps } from '../../../party-ui/src/index';
// The light half of party-xr: no three.js reaches a phone through the lobby.
import { XrLobbyView, isHeadsetSeat } from '../../../party-xr/src/dom';
import { RULES, type Action, type Held, type Own, type Settings, type View } from './model';
import { Phone } from './phone';
import './style.css';

// Phones never mount the scene, so three.js stays out of their download.
const Parlour = lazy(() => import('./scene'));
function Settings({ settings, onChange, disabled }: SettingsViewProps<Settings>) {
  const seconds = settings?.seconds ?? 90, hiders = settings?.hiders ?? 3;
  return <div className="kp-row">
    <label>Turn length <select value={seconds} disabled={disabled} onChange={event => onChange({ seconds: Number(event.target.value) as Settings['seconds'], hiders })}><option value={45}>Quick · 45 seconds</option><option value={90}>90 seconds</option><option value={120}>Long · 2 minutes</option></select></label>
    <label>Computer mice fill the room to <select value={hiders} disabled={disabled} onChange={event => onChange({ seconds, hiders: Number(event.target.value) })}>{[0, 1, 2, 3, 4].map(count => <option key={count} value={count}>{count ? `${count} ${count === 1 ? 'hider' : 'hiders'}` : 'people only'}</option>)}</select></label>
  </div>;
}
const Instructions = ({ role }: InstructionsViewProps) => <>
  <h2>One seeker in the glasses. Everyone else is a mouse.</h2>
  <ul>
    <li><b>Seeker:</b> put the parlour on the floor, ring the bell, then lean, crouch and walk around it. Point and pinch to poke a suspect. A real prop costs {RULES.missMs / 1000} seconds.</li>
    <li><b>Mice:</b> carry crumbs to a mouse hole. Disguise as a teapot, a stack of books or a plant when you are in the open. Run in the dark patches of your map: the seeker cannot see there.</li>
    <li><b>Freeze when watched.</b> Keep moving in the pool of light and you are spotted. A teapot that holds still is just a teapot.</li>
    <li><b>Squeak</b> for points: the nearer the light, the more it pays, and the seeker hears where it came from.</li>
  </ul>
  <p className="kp-muted">{role === 'display' ? 'This screen shows what the seeker sees. Everyone takes a turn with the glasses.' : 'Stick to scurry, Disguise and Squeak under your other thumb.'}</p>
</>;
function Results({ outcome, publicView: view, playerId }: ResultsViewProps<View>) {
  const name = (id: string) => view?.cast.find(person => person.id === id), bots = view?.cast.filter(person => person.bot) ?? [];
  // Computer mice have no row, but a person who was out-scored by one has not won.
  const outdone = bots.some(bot => bot.score > (outcome.rows[0]?.score ?? 0));
  return <div className="tt-results">
    <p className="kp-eyebrow">Teapot Tiptoe</p><h1>{outdone ? 'The mice win this one' : outcome.winners.length > 1 ? 'A tie!' : `${name(outcome.winners[0])?.name ?? 'Nobody'} wins`}</h1>
    <ol className="tt-standings">{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId || undefined}><b className="tt-rank kp-numeral">{row.rank}</b><i style={{ background: name(row.playerId)?.color }} aria-hidden="true"/><span>{name(row.playerId)?.name ?? 'Player'}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>
    {bots.length > 0 && <p className="kp-muted">Computer mice: {bots.map(bot => `${bot.name} ${bot.score}`).join(' · ')}</p>}
  </div>;
}

export const client: GameClientModule<Held, Action, Settings, View, Own | null> = {
  // Only the TV and the glasses draw the 3D parlour.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: props => <XrLobbyView {...props} title="Teapot Tiptoe" prefer="ar" phones="Phones are the mice."/>,
  SceneView: props => <Suspense fallback={null}><Parlour {...props}/></Suspense>,
  // The TV's HUD is drawn inside the mirror's frame by the scene, so it lines up with the canvas.
  DisplayView: () => null, ControllerView: Phone, SettingsView: Settings, InstructionsView: Instructions, ResultsView: Results,
  prepare() {}, dispose() {},
};
export default client;
