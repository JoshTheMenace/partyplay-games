import { lazy, Suspense } from 'react';
import type { GameClientModule, InstructionsViewProps, LobbyViewProps, ResultsViewProps, SettingsViewProps } from '../../../party-ui/src/index';
// The light half of party-xr: no three.js reaches a phone through the lobby.
import { XrLobbyView, isHeadsetSeat } from '../../../party-xr/src/dom';
import { Art } from './art';
import { HOUSES } from './houses';
import { RULE_BLURBS, RULE_NAMES, ordinal } from './hud';
import { RULES, RULE_IDS, TUNE_SPEC, players, snapTune, type Action, type Held, type Own, type Settings, type TuneKey, type View } from './model';
import { Phone } from './phone';
import { TunePanel } from './tune';
import './style.css';

// Load the seeker scene only on the TV and glasses. Hiders load a smaller third-person view.
const House = lazy(() => import('./scene'));
const DEFAULTS: Settings = { seconds: 90, hide: 45, hiders: 4, house: 'tour', rule: 'classic', hunts: 2, music: true, tune: {} };
const houseName = (id: Settings['house']) => id === 'tour' ? 'a tour of four houses' : HOUSES.find(house => house.id === id)!.name;

function Settings({ settings, onChange, disabled }: SettingsViewProps<Settings>) {
  const now = { ...DEFAULTS, ...settings }, set = (patch: Partial<Settings>) => onChange({ ...now, ...patch }), changed = Object.keys(now.tune).length;
  // A tuned number is kept only while it differs from its default, so "all at their defaults" is an empty table.
  const retune = (key: TuneKey, value: number) => { const tune = { ...now.tune, [key]: snapTune(key, value) }; if (tune[key] === TUNE_SPEC[key].def) delete tune[key]; set({ tune }); };
  return <div className="tt-settings">
    <div className="kp-row">
      <label>House <select value={now.house} disabled={disabled} onChange={event => set({ house: event.target.value as Settings['house'] })}><option value="tour">House tour · a different house each hunt</option>{HOUSES.map(house => <option key={house.id} value={house.id}>{house.name} · {house.blurb}</option>)}</select></label>
      <label>House rules <select value={now.rule} disabled={disabled} onChange={event => set({ rule: event.target.value as Settings['rule'] })}>{RULE_IDS.map((id, i) => <option key={id} value={id}>{RULE_NAMES[i]} · {RULE_BLURBS[i]}</option>)}</select></label>
    </div>
    <div className="kp-row">
      <label>Time to hide <select value={now.hide} disabled={disabled} onChange={event => set({ hide: Number(event.target.value) as Settings['hide'] })}><option value={45}>45 seconds</option><option value={60}>1 minute</option><option value={90}>1½ minutes</option></select></label>
      <label>The hunt <select value={now.seconds} disabled={disabled} onChange={event => set({ seconds: Number(event.target.value) as Settings['seconds'] })}><option value={45}>Quick · 45 seconds</option><option value={90}>90 seconds</option><option value={120}>2 minutes</option><option value={150}>Long · 2½ minutes</option></select></label>
    </div>
    <div className="kp-row">
      <label>Computer mice fill the house to <select value={now.hiders} disabled={disabled} onChange={event => set({ hiders: Number(event.target.value) })}>{[0, 1, 2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count ? `${count} ${count === 1 ? 'hider' : 'hiders'}` : 'people only'}</option>)}</select></label>
      <label>Hunts for the giant <select value={now.hunts} disabled={disabled} onChange={event => set({ hunts: Number(event.target.value) as Settings['hunts'] })}>{([1, 2, 3, 4] as const).map(count => <option key={count} value={count}>{count} {count === 1 ? 'hunt' : 'hunts'} · about {Math.round(count * (now.hide + now.seconds) / 60)} min</option>)}</select></label>
    </div>
    <label className="tt-check"><input type="checkbox" checked={now.music} disabled={disabled} onChange={event => set({ music: event.target.checked })}/> Music on the TV</label>
    <details className="tt-tunebox"><summary>First-run tuning for real glasses{changed > 0 && ` · ${changed} changed`}</summary>
      <p>Every number that depends on real hands and real optics. These are the evening’s starting values; whoever wears the glasses can change them on the spot with <b>Tune</b> on the sign, and each line says which way to turn it.</p>
      <TunePanel values={now.tune} onChange={retune} onReset={() => set({ tune: {} })} disabled={disabled}/>
    </details>
  </div>;
}
const Instructions = ({ role }: InstructionsViewProps) => <>
  <h2>One seeker in the glasses. Everyone else is a mouse.</h2>
  <ul>
    <li><b>The seeker</b> is whoever joined as the glasses, for every hunt. Sit down and place the house on the floor. Pinch dust bunnies for extra Shakes while the mice hide. Pull the floor to slide the house. Use both hands to turn and stretch it. When the sheet lifts, pinch anything that looks wrong. A real prop costs {RULES.missMs / 1000} seconds. Pinch a table or a bed to rattle out whoever is under it, and <b>Shake</b> the house to show up everything still moving.</li>
    <li><b>Mice</b> can follow the dots to two purple pads and try a disguise while hiding. That earns Velvet paws, five seconds of quiet running during the hunt.</li>
    <li>Carry crumbs home (gold earns {RULES.points.gold}) and set off the gadget in every room. Disguise as a nearby prop. The dark floor on your screen is where the giant cannot see.</li>
    <li><b>Tiptoe.</b> Push the stick gently and you leave no trace. Run flat out and you kick up dust and bang doors.</li>
    <li><b>Freeze when watched,</b> and when the house shakes. Keep moving in the pool of light and you are spotted. A teapot that holds still is just a teapot.</li>
    <li><b>Squeak</b> for points. The closer the light, the more it pays. The seeker hears where it came from.</li>
    <li><b>Caught?</b> You come back as a ghost. Haunt a real prop. Tricking the seeker into poking it earns {RULES.points.fool} points to you.</li>
  </ul>
  <p className="kp-muted">{role === 'display' ? 'This screen shows what the seeker sees, and nothing they may not know.' : 'Stick to scurry, drag the picture to turn the camera, Disguise and Squeak under your other thumb.'}</p>
</>;
function Results({ outcome, publicView: view, playerId }: ResultsViewProps<View>) {
  const people = view ? players(view) : [], who = (id: string) => people.find(person => person.id === id), mice = people.filter(person => person.role === 'hide'), mine = outcome.rows.find(row => row.playerId === playerId);
  // One seat alone played against computer mice: the catch is the result. Computer mice have no score and no row.
  const solo = outcome.rows.length === 1 && mice.length > 0 && mice.every(mouse => mouse.bot), caught = mice.filter(mouse => mouse.caught).length;
  return <div className="tt-results">
    <Art/><p className="kp-eyebrow">Teapot Tiptoe</p><h1>{solo ? caught === mice.length ? 'Every mouse caught!' : `Caught ${caught} of ${mice.length} mice` : outcome.winners.length > 1 ? 'A tie!' : `${who(outcome.winners[0])?.name ?? 'Nobody'} wins`}</h1>
    {mine && outcome.rows.length > 6 && <p className="tt-mine">You came <b>{ordinal(mine.rank ?? 1)}</b> of {outcome.rows.length} with <b className="kp-numeral">{mine.score}</b></p>}
    <ol className="tt-standings" data-long={outcome.rows.length > 8 || undefined}>{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId || undefined}><b className="tt-rank kp-numeral">{row.rank}</b><i style={{ background: who(row.playerId)?.color }} aria-hidden="true"/><span>{who(row.playerId)?.name ?? 'Player'}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>
  </div>;
}
/** The lobby: who is the glasses and who is on a phone (party-xr's), and on the TV what the game is and what tonight's rules are. */
function Lobby(props: LobbyViewProps<Settings>) {
  const now = { ...DEFAULTS, ...props.settings }, rule = RULE_IDS.indexOf(now.rule);
  return <XrLobbyView {...props} title="Teapot Tiptoe" prefer="ar" phones="People on phones are the mice." note={null}>
    <div className="tt-lobby">
      <h2>One giant in the glasses. A house full of mice.</h2>
      <ul><li>The <b>giant</b> pinches anything suspicious.</li><li>The <b>mice</b> use their phones to tiptoe, disguise and freeze when watched.</li><li>Whoever joins as the glasses is the giant in every hunt. Caught mice come back as ghosts. Alone? Computer mice fill the house.</li></ul>
      <p className="tt-tonight"><b>{houseName(now.house)}</b> · {RULE_NAMES[rule]} · {now.hunts} {now.hunts === 1 ? 'hunt' : 'hunts'} · {now.hide} seconds to hide, {now.seconds} to hunt. Change it in Settings → Game rules.</p>
    </div>
  </XrLobbyView>;
}
export const client: GameClientModule<Held, Action, Settings, View, Own | null> = {
  // The TV and the glasses mount the scene; a hiding phone draws its own third-person view inside its controller, so a phone without WebGL still plays.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: Lobby,
  SceneView: props => <Suspense fallback={null}><House {...props}/></Suspense>,
  // The TV's HUD is drawn inside the mirror's frame by the scene, so it lines up with the canvas.
  DisplayView: () => null, ControllerView: Phone, SettingsView: Settings, InstructionsView: Instructions, ResultsView: Results, settingsWide: true,
  prepare() {}, dispose() {},
};
export default client;
