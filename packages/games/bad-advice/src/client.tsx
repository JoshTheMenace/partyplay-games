import { lazy, memo, Suspense, useEffect } from 'react';
import type { GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView, isHeadsetSeat, useSlowed } from '../../../party-xr/src/dom';
import { manifest } from './manifest';
import { Results } from './hud';
import type { Action, Secret, Settings, View } from './model';
import { Phone } from './phone';
import './style.css';
const Workshop = lazy(() => import('./scene'));

const Desk = memo(Phone);
function Controller(props: Parameters<typeof Phone>[0]) {
  const pair = useSlowed(props, 85);
  useEffect(() => { window.__ba = { role: 'phone', view: props.publicView, secret: props.privateView, shot: '' }; }, [props.publicView, props.privateView]);
  useEffect(() => () => { delete window.__ba; }, []);
  return <Desk {...pair}/>;
}

export const client: GameClientModule<unknown, Action, Settings, View, Secret | null> = {
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: props => <XrLobbyView {...props} title="Bad Advice" prefer={props.settings.xr ?? 'vr'} maxPlayers={manifest.players.max} cover="/games/bad-advice/cover.webp" phones="Shout a clue, bluff or plant a flag. Can the wearer spot a liar?"/>,
  SceneView: props => <Suspense fallback={null}><Workshop {...props}/></Suspense>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the canvas.
  DisplayView: () => null,
  ControllerView: props => props.playerId === props.publicView.headsetId ? null : <Controller {...props}/>,
  SettingsView: ({ settings, onChange, disabled }) => <div className="ba-settings">
    <label>Each contraption gets <select value={settings.pace ?? 30} disabled={disabled} onChange={event => onChange({ ...settings, pace: Number(event.target.value) as Settings['pace'] })}><option value={20}>20 seconds</option><option value={30}>30 seconds</option><option value={45}>45 seconds</option></select></label>
    <label>Contraptions a turn <select value={settings.rounds ?? 3} disabled={disabled} onChange={event => onChange({ ...settings, rounds: Number(event.target.value) as Settings['rounds'] })}><option value={2}>Two</option><option value={3}>Three</option><option value={4}>Four</option></select></label>
    <label>Turn order <select value={settings.rotation ?? 'party'} disabled={disabled} onChange={event => onChange({ ...settings, rotation: event.target.value as Settings['rotation'] })}><option value="quick">Quick · 1 turn</option><option value="party">Party · 2–4 turns</option><option value="tour">Tour · 2–8 turns</option></select></label>
    <label>The glasses show <select value={settings.xr ?? 'vr'} disabled={disabled} onChange={event => onChange({ ...settings, xr: event.target.value as Settings['xr'] })}><option value="vr">A mad inventor’s workshop (VR)</option><option value="ar">The machine in your own room (AR)</option></select></label>
  </div>,
  InstructionsView: ({ role }) => role === 'display'
    ? <><h2>Who can you trust?</h2><p>The inventor points at a machine part and pinches for one second. A scan gives one true clue each turn. The phones send flags and shout advice. One or two advisers are lying. Catch one at the end for three points.</p></>
    : <><h2>Keep your role secret</h2><p>Helpers shout a clue and flag the right part. Liars know the answer and try to trick the wearer. Pick a flag each step. Stamp one per turn for a bonus. At the end, predict the name the wearer will pick.</p><p>In large rooms, your crew shares a role. The most votes decide its flag. Your own choices earn your points.</p></>,
  ResultsView: Results,
  prepare() {}, dispose() {},
};
export default client;
