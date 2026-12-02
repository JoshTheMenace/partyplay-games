import { lazy, Suspense } from 'react';
import { ArcadeButton, Panel, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView, isHeadsetSeat } from '../../../party-xr/src/dom';
import type { Action, Secret, Settings, View } from './model';
const LabScene = lazy(() => import('./scene'));
export const client: GameClientModule<number[] | null, Action, Settings, View, Secret | null> = {
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  SceneView: props => <Suspense fallback={null}><LabScene {...props}/></Suspense>,
  LobbyView: props => <XrLobbyView {...props} title="XR Lab" prefer="ar" phones="Phones blow up balloons."/>,
  DisplayView: () => null,
  ControllerView: ({ publicView: view, playerId, sendAction }) => playerId === view.headsetId ? null : <Panel data-testid="xr-lab-phone">
    <p className="kp-eyebrow">XR Lab · turn {view.turn.id} · {view.turn.phase}</p>
    {view.turn.wearer === playerId ? <><h1>You’re up. Put on the glasses.</h1><ArcadeButton size="xl" tone="lime" disabled={view.turn.phase !== 'ready'} onClick={() => void sendAction({ kind: 'start', turn: view.turn.id })}>Start my turn</ArcadeButton></>
      : <><h1>{view.balloons.length} balloons</h1><ArcadeButton size="xl" disabled={view.turn.phase !== 'live'} onClick={() => void sendAction({ kind: 'add', turn: view.turn.id })}>Blow up a balloon</ArcadeButton></>}
    <p>{view.people.map(person => `${person.name} ${person.pops}`).join(' · ')}</p>
  </Panel>,
  SettingsView: ({ settings, onChange, disabled }) => <label>Turn length <select value={settings.seconds ?? 30} disabled={disabled} onChange={event => onChange({ seconds: Number(event.target.value) })}><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={60}>60 seconds</option></select></label>,
  InstructionsView: () => <p>The wearer pops balloons on a small stage by pointing and pinching. Everyone else blows up more.</p>,
  prepare() {}, dispose() {},
};
export default client;
