import { lazy, Suspense } from 'react';
import type { GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { isHeadsetSeat } from '../../../party-xr/src/seats';
import { Results } from './hud';
import { POINTS, type Action, type Input, type Settings, type View } from './model';
import { Phone } from './phone';
import './style.css';

const SplatScene = lazy(() => import('./scene'));
export const client: GameClientModule<Input, Action, Settings, View, null> = {
  // The TV and the glasses draw the 3D scene; phones are 2D slingshots.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  SceneView: props => <Suspense fallback={null}><SplatScene {...props}/></Suspense>,
  LobbyView: props => <XrLobbyView {...props} title="Duck Duck Splat" prefer="ar" phones="Phones are slingshots: pull back, aim and let fly at whoever is wearing the glasses."/>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the outside view.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => <div className="kp-row dds-settings">
    <label>Turn length <select value={settings.turnSeconds} disabled={disabled} onChange={event => onChange({ ...settings, turnSeconds: Number(event.target.value) as Settings['turnSeconds'] })}><option value={30}>30 seconds (quick try)</option><option value={60}>60 seconds</option><option value={90}>90 seconds</option></select></label>
    <label>Computer throwers <select value={settings.bots} disabled={disabled} onChange={event => onChange({ ...settings, bots: event.target.value as Settings['bots'] })}><option value="auto">Fill in up to three throwers</option><option value="none">None</option></select></label>
  </div>,
  InstructionsView: ({ role }) => <>
    <h2>{role === 'display' ? 'One of you dodges for real. The rest of you throw.' : 'Sling pies at whoever is in the glasses.'}</h2>
    <p>Everyone takes a turn in the glasses, standing on the ring. Phones are slingshots: drag back for power, slide to aim, let go. The TV shows what the wearer sees.</p>
    <p><b>In the glasses:</b> dodge +{POINTS.dodge}, close shave +{POINTS.shave}, swat with a hand +{POINTS.swat}, catch the golden doughnut +{POINTS.gold}. <b>On a phone:</b> a hit is +{POINTS.hit}, a water-balloon splash +{POINTS.splash}.</p>
    <p><b>Before your turn:</b> clear a space with room on every side. Lean and duck, but keep your feet on the ring. Nothing in the game needs a step or a lunge.</p>
  </>,
  ResultsView: Results,
  prepare() {}, dispose() {},
};
export default client;
