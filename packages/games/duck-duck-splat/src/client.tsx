import { lazy, Suspense } from 'react';
import type { GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { Results } from './hud';
import type { Action, Input, Settings, View } from './model';
import './style.css';

const SplatScene = lazy(() => import('./scene'));
export const client: GameClientModule<Input, Action, Settings, View, null> = {
  // Every seat draws the bakery: the glasses from the spot, the TV as a broadcast, each phone from its own chef's place.
  sceneSeat: () => true,
  SceneView: props => <Suspense fallback={null}><SplatScene {...props}/></Suspense>,
  LobbyView: props => <XrLobbyView {...props} title="Duck Duck Splat" prefer={props.settings.world} phones="Phones are the chefs: drag to aim, let go to throw at whoever is wearing the glasses. They can swat it straight back."/>,
  // Each screen's own overlay lives beside its canvas in the scene, so it lines up with the picture and takes the touches.
  DisplayView: () => null, ControllerView: () => null,
  SettingsView: ({ settings, onChange, disabled }) => <div className="kp-row dds-settings">
    <label>Turn length <select value={settings.length} disabled={disabled} onChange={event => onChange({ ...settings, length: event.target.value as Settings['length'] })}><option value="full">Full turn (about a minute)</option><option value="quick">Quick try (30 seconds)</option></select></label>
    <label>Computer chefs <select value={settings.bots} disabled={disabled} onChange={event => onChange({ ...settings, bots: event.target.value as Settings['bots'] })}><option value="auto">Fill in up to three throwers</option><option value="none">None</option></select></label>
    <label>In the glasses <select value={settings.world} disabled={disabled} onChange={event => onChange({ ...settings, world: event.target.value as Settings['world'] })}><option value="ar">See-through: chefs in your room</option><option value="vr">Virtual: the midnight bakery</option></select></label>
  </div>,
  InstructionsView: ({ role }) => <>
    <h2>{role === 'display' ? 'One of you dodges for real. The rest of you are the chefs.' : 'Throw food at whoever is in the glasses.'}</h2>
    <p>Everyone takes a turn in the glasses, standing on the spot. <b>On a phone:</b> drag to aim and let go to throw. A pie can be dodged either way, a pizza has to be ducked, a baguette leaned around and a water balloon swatted.</p>
    <p><b>In the glasses:</b> you start each turn with a pot of spotless points and lose one for every splat. Swat things back with an open hand and the chef who threw it wears it. Wipe cream off your view by passing a hand in front of your face. Catch the cream cannon and pinch to spray. Punch the big cake away with both hands.</p>
    <p><b>Before your turn:</b> clear a space with room on every side. Lean and duck, but keep your feet on the spot. Nothing in the game needs a step, a jump or a lunge.</p>
  </>,
  ResultsView: Results,
  prepare() {}, dispose() {},
};
export default client;
