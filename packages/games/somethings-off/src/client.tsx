import { lazy, Suspense } from 'react';
import { ToggleRow, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { isHeadsetSeat } from '../../../party-xr/src/seats';
import { COVER, Scores } from './hud';
import { COLLECTIONS, type Action, type Secret, type Settings, type View } from './model';
import { Phone } from './phone';
import './style.css';

const Cabinet = lazy(() => import('./scene'));

export const client: GameClientModule<unknown, Action, Settings, View, Secret | null> = {
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: props => <XrLobbyView {...props} cover={COVER} title="Something’s Off" prefer={props.settings.xr ?? 'vr'} phones="Take turns as detective. On your phone, change an exhibit in secret and set bait to throw the detective off."/>,
  SceneView: props => <Suspense fallback={null}><Cabinet {...props}/></Suspense>,
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="so-settings">
    <label>Visit length<select value={settings.length ?? 'tour'} disabled={disabled} onChange={event => onChange({ ...settings, length: event.target.value as Settings['length'] })}>
      <option value="single">One turn · about 2 min</option><option value="tour">Up to 4 turns · 2 solo</option><option value="long">Up to 6 turns · 3 solo</option>
    </select></label>
    <label>Exhibition<select value={settings.collection ?? -1} disabled={disabled} onChange={event => onChange({ ...settings, collection: Number(event.target.value) })}>
      <option value={-1}>Mystery tour · changes each turn</option>{COLLECTIONS.map((c, i) => <option key={c.title} value={i}>{c.title}</option>)}
    </select></label>
    <label>The hunt lasts<select value={settings.hunt ?? 45} disabled={disabled} onChange={event => onChange({ ...settings, hunt: Number(event.target.value) as Settings['hunt'] })}>
      <option value={30}>30 seconds</option><option value={45}>45 seconds</option><option value={60}>60 seconds</option>
    </select></label>
    <label>The glasses show<select value={settings.xr ?? 'vr'} disabled={disabled} onChange={event => onChange({ ...settings, xr: event.target.value as Settings['xr'] })}>
      <option value="vr">The curiosity shop (VR)</option><option value="ar">Your own room (AR)</option>
    </select></label>
    <ToggleRow label="Fill with computer meddlers (always on solo)" checked={(settings.bots ?? 'auto') === 'auto'} disabled={disabled} onChange={on => onChange({ ...settings, bots: on ? 'auto' : 'off' })}/>
  </div>,
  InstructionsView: () => <>
    <h2>Catch the meddlers</h2>
    <p><b>Glasses</b> · Stay in place. Study the cases for 20 seconds. Point and pinch to mark two shelves. They’ll count changed objects when the lights return.</p>
    <p><b>Phones</b> · Pick an exhibit and a trick. A bold trick pays more if missed. In a crowd, vote together in crews. The most votes wins, first vote breaks a tie. Every voter shares the reward.</p>
    <p><b>Lights out</b> · Listen for the tricks. On your phone, predict how many will be found for +2.</p>
    <p><b>The hunt</b> · Point and pinch to catch a trick. Open a hand for a scan. A miss costs 4 seconds and 1 point. Catch all for 10 before penalties.</p>
    <p><b>Rattles</b> · Bait an innocent exhibit. Earn +1 if the detective points at it or +3 total if they accuse it in 8 seconds. Dare them to catch your trick for +1 if it survives. Each turn pays up to 10.</p>
  </>,
  ResultsView: ({ publicView, playerId }) => <div className="so-results"><Scores view={publicView} playerId={playerId} final/></div>,
  async prepare({ role, assetBase }) {
    if (role === 'controller') {
      const atlas = new Image();
      atlas.src = assetBase + 'curios.webp';
      await atlas.decode();
    }
  },
  dispose() {},
};
export default client;
