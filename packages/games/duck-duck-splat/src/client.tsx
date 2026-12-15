import { lazy, Suspense } from 'react';
import type { GameClientModule, InstructionsViewProps, LobbyViewProps, SettingsViewProps } from '../../../party-ui/src/index';
// The light half of party-xr: the lobby brings no three.js with it.
import { XrLobbyView } from '../../../party-xr/src/dom';
import { Results } from './hud';
import { DEFAULT_SETTINGS, KITCHENS, KITCHEN_IDS, LINE, MAX_PEOPLE, STARS, TUNE_SPEC, snapTune, turnMsOf, type Action, type Input, type Settings, type TuneKey, type View } from './model';
import { TunePanel } from './tune';
import './style.css';

const SplatScene = lazy(() => import('./scene'));
const RULES: Record<Settings['rule'], [string, string]> = { classic: ['Classic', 'a warm-up, then the frenzy'], rush: ['Rush hour', 'no warm-up, faster hands, one more volley'], golden: ['Golden hour', 'golden food: two more for whoever comes out of it better'] };
const kitchenName = (id: Settings['kitchen']) => id === 'tour' ? 'a tour of all three kitchens' : KITCHENS[id].name;

function SettingsView({ settings, onChange, disabled }: SettingsViewProps<Settings>) {
  const now = { ...DEFAULT_SETTINGS, ...settings }, set = (patch: Partial<Settings>) => onChange({ ...now, ...patch }), changed = Object.keys(now.tune).length;
  // A tuned number is kept only while it differs from its default, so "all at their defaults" is an empty table.
  const retune = (key: TuneKey, value: number) => { const tune = { ...now.tune, [key]: snapTune(key, value) }; if (tune[key] === TUNE_SPEC[key].def) delete tune[key]; set({ tune }); };
  return <div className="dds-settings">
    <div className="kp-row">
      <label>Kitchen <select value={now.kitchen} disabled={disabled} onChange={event => set({ kitchen: event.target.value as Settings['kitchen'] })}><option value="tour">Kitchen tour · a different kitchen each turn</option>{KITCHEN_IDS.map(id => <option key={id} value={id}>{KITCHENS[id].name} · {KITCHENS[id].blurb}</option>)}</select></label>
      <label>House rules <select value={now.rule} disabled={disabled} onChange={event => set({ rule: event.target.value as Settings['rule'] })}>{(Object.keys(RULES) as Settings['rule'][]).map(id => <option key={id} value={id}>{RULES[id][0]} · {RULES[id][1]}</option>)}</select></label>
    </div>
    <div className="kp-row">
      <label>Each turn <select value={now.length} disabled={disabled} onChange={event => set({ length: event.target.value as Settings['length'] })}><option value="full">Full · about a minute</option><option value="quick">Quick · half a minute</option></select></label>
      <label>Turns for the wearer <select value={now.turns} disabled={disabled} onChange={event => set({ turns: Number(event.target.value) as Settings['turns'] })}>{([1, 3, 5] as const).map(turns => <option key={turns} value={turns}>{turns === 1 ? 'One turn' : `${turns} turns`} · about {Math.ceil(turns * (turnMsOf(now) + 25000) / 60000)} min</option>)}</select></label>
    </div>
    <div className="kp-row">
      <label>Computer chefs <select value={now.bots} disabled={disabled} onChange={event => set({ bots: event.target.value as Settings['bots'] })}><option value="auto">Fill the counter to three</option><option value="none">People only</option></select></label>
      <label>In the glasses <select value={now.world} disabled={disabled} onChange={event => set({ world: event.target.value as Settings['world'] })}><option value="ar">See-through · the kitchen in your room</option><option value="vr">Virtual · inside the kitchen</option></select></label>
    </div>
    <div className="dds-checks">
    <label className="dds-check"><input type="checkbox" checked={now.gentle} disabled={disabled} onChange={event => set({ gentle: event.target.checked })}/> Gentle turns for everyone: nothing to duck, slower food, sitting is fine</label>
    <label className="dds-check"><input type="checkbox" checked={now.lesson} disabled={disabled} onChange={event => set({ lesson: event.target.checked })}/> Teach the wearer before their first turn, off the clock</label>
    <label className="dds-check"><input type="checkbox" checked={now.music} disabled={disabled} onChange={event => set({ music: event.target.checked })}/> Music on the TV</label>
    </div>
    <details className="dds-tunebox"><summary>First-run tuning for real glasses{changed > 0 && ` · ${changed} changed`}</summary>
      <p>Every number that depends on real hands, heads and optics. These are the evening’s starting values; whoever wears the glasses can change them on the spot with <b>Tune</b> before their turn, or measure their own swat, and each line says which way to turn it.</p>
      <TunePanel values={now.tune} onChange={retune} onReset={() => set({ tune: {} })} disabled={disabled}/>
    </details>
  </div>;
}
const Instructions = ({ role }: InstructionsViewProps) => <>
  <h2>One of you dodges for real. The rest of you are the chefs.</h2>
  <ul>
    <li><b>In the glasses</b> leave room for both hands and stay on the spot. You can play a gentle turn seated. Lean to dodge. On a regular turn, duck under flat food. Swat food back with an open hand and the chef who threw it wears it. Cream on your view? Wave a hand past your face. Catch what the house lobs you and pinch to use it. When the big one comes, punch it away with both hands.</li>
    <li><b>Chefs</b> drag to aim and release to throw. Read the tray to see how each food works. Gentle turns skip flat food. Land {STARS} and your next throw is three at once. When “VOLLEY” is called, hold your aim and everybody throws together.</li>
    <li><b>Big room?</b> {LINE} chefs stand at the counter at a time and the shifts change every few seconds. Waiting in the kitchen, you order food onto a chef’s tray and score when it lands. Everybody taps to charge the big one.</li>
    <li><b>Scoring:</b> the wearer starts spotless and loses a point a splat, and earns points for everything sent back. Three close shaves restore one lost point. Whoever joined as the glasses wears them every turn. Highest total wins. Open Splat Cam between turns to watch the replay from another angle.</li>
  </ul>
  <p className="kp-muted">{role === 'display' ? 'Nothing in the game needs a step, a jump or a lunge, and nothing comes from behind. Anyone can ask for a gentle turn and play sitting down.' : 'The wearer can make any turn a gentle one from the glasses: nothing to duck, slower food, sitting is fine.'}</p>
</>;
/** The lobby: who is the glasses and who is on a phone (party-xr's), and on the TV what the game is and what tonight's rules are. */
function Lobby(props: LobbyViewProps<Settings>) {
  const now = { ...DEFAULT_SETTINGS, ...props.settings }, seconds = Math.round(turnMsOf(now) / 1000);
  return <XrLobbyView {...props} title="Duck Duck Splat" prefer={now.world} phones="People on phones are the chefs." note={null}>
    <div className="dds-lobby"><div>
      <h2>A food fight you dodge for real</h2>
      <ul><li>In the <b>glasses</b>, {now.gentle ? 'sit or stand. Lean to dodge' : 'stay on the spot. Lean or duck'}, swat food back and wipe the cream off.</li><li>Everyone else is a <b>chef</b> on a phone: drag to aim, let go to throw.</li><li>Watch the best hits in slow motion. Tap Splat Cam to replay them from your phone.</li></ul>
      <p className="dds-tonight">Up to {MAX_PEOPLE} phones · <b>{kitchenName(now.kitchen)}</b> · {RULES[now.rule][0]} · {now.turns === 1 ? 'one' : now.turns} {seconds}-second {now.turns === 1 ? 'turn' : 'turns'}{now.gentle ? ' · gentle turns' : ''}. Change it in Settings → Game rules.</p>
    </div></div>
  </XrLobbyView>;
}
export const client: GameClientModule<Input, Action, Settings, View, null> = {
  // Every seat draws the kitchen: the glasses from the spot, the TV as a broadcast, each phone over its own chef's shoulder.
  sceneSeat: () => true,
  LobbyView: Lobby,
  SceneView: props => <Suspense fallback={null}><SplatScene {...props}/></Suspense>,
  // Each screen's own overlay lives beside its canvas in the scene, so it lines up with the picture and takes the touches.
  DisplayView: () => null, ControllerView: () => null, SettingsView, InstructionsView: Instructions, ResultsView: Results, settingsWide: true,
  prepare() {}, dispose() {},
};
export default client;
