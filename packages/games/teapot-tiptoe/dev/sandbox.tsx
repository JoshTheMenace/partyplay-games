/* Dev-only harness: the real rules run in the page at 30 Hz and feed the real client views, as the room server would.
 * Query: view=headset (a stand-in plays the wearer) | tv | phone | results; phones (people, default 2, up to 32); seconds (45|90|120|150);
 * hide (45|60|90); house (tour|dollhouse|castle|toyshop); rule (classic|torch|feast); seekers; hiders; seed;
 * as=<player id> picks the phone; auto=1 starts the turn as soon as the turn is ready; seeker=0 leaves the glasses to you on
 * tv/phone views (they are scripted there by default); at=<x,y,z> pins the scripted seeker's head; stare=1 keeps its gaze on
 * the phone's own mouse; shared=1 joins the room of the parent page. window.__room exposes the room (`__room.jump(45000)` skips the hide). */
import '../../../party-ui/src/style.css';
import { Panel } from '../../../party-ui/src/index';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import type { Vec3 } from '../../../party-xr/src/pose';
import { client } from '../src/client';
import type { Action, Held, Own, View } from '../src/model';
import { createRoom, type Room } from './room';

const q = new URLSearchParams(location.search), role = q.get('view') ?? 'headset', shared = q.get('shared') === '1';
const room: Room = shared ? (parent as unknown as { __room: Room }).__room : createRoom(q, 'real'), { rules, state, players, serverNowMs } = room;
const wearer = state.turns.order[0], playerId = role === 'headset' ? 'specs' : role === 'phone' ? q.get('as') ?? players.find(player => player.id !== 'specs' && player.id !== wearer)?.id ?? 'p0' : null;
// On the demo stage several phones share one page. A touch in one frame takes focus from the others, and a stick lets go when
// its window blurs (right on a real phone, where it means the player left). Here each frame stands for its own device.
if (shared) window.addEventListener('blur', event => event.stopImmediatePropagation(), true);
if (!shared) {
  const scripted = role !== 'headset' && q.get('seeker') !== '0', pinned = q.get('at')?.split(',').map(Number) as Vec3 | undefined;
  const stare = (): Vec3 | null => { const mine = q.get('stare') === '1' && state.hiders.find(hider => hider.person.id === playerId); return mine ? [mine.x, 0, mine.z] : null; };
  room.before = () => {
    if (scripted) room.script(stare, pinned);
    if (q.get('auto') === '1' && state.turns.phase === 'ready') room.act('specs', { t: 'start', turn: state.turns.turn });
  };
  Object.assign(window, { __room: room });
}

function App() {
  const [, render] = useState(0), [ready, setReady] = useState(false), [signal] = useState(() => new AbortController().signal);
  // Each tick is on screen before the next begins, so the recorder needs only one animation frame per step.
  useEffect(() => { const listener = () => flushSync(() => render(n => n + 1)); room.listeners.add(listener); return () => { room.listeners.delete(listener); }; }, []);
  const now = serverNowMs(), publicView: View = JSON.parse(JSON.stringify(rules.publicView(state, { nowMs: now, phase: 'playing' }))), privateView: Own | null = playerId ? JSON.parse(JSON.stringify(rules.playerView(state, playerId, { nowMs: now, phase: 'playing' }))) : null;
  const shared = { roomId: 'dev', roundId: 'dev-1', playerId, isHost: !playerId, connected: true, publicView, privateView, serverNowMs, setInput: (input: Held) => room.setInput(playerId!, input), releaseInput: () => room.release(playerId!), sendAction: async (action: Action) => room.act(playerId!, action), assetsReady() {} };
  const viewRole = playerId ? 'controller' as const : 'display' as const, Scene = client.SceneView!, View = playerId ? client.ControllerView : client.DisplayView;
  // The results as the platform frames them: its shell, a bar, a panel. (`as` picks whose screen; none is the TV.)
  if (role === 'results') { const Results = client.ResultsView!; return <main className="kp-shell"><header className="kp-header"/><Panel className="kp-round-results"><Results outcome={rules.outcome(state)} publicView={publicView} playerId={q.get('as')} isHost={!q.get('as')}/></Panel></main>; }
  // A phone in the real shell has a 64 px header above the game; the sandbox draws a plain one with the player's name.
  if (role === 'phone') return <><header style={{ position: 'fixed', inset: '0 0 auto', height: 64, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 14px', font: '800 1rem Nunito, sans-serif', color: '#fff6e5' }}>{players.find(player => player.id === playerId)?.name}</header><fieldset className="kp-game-viewport" style={{ border: 0, margin: 0, padding: '64px 1rem 1rem' }}><View {...shared} viewRole={viewRole}/></fieldset></>;
  return <div className={`kp-scene-stage kp-scene-stage-${viewRole}`} style={{ height: '100%', borderRadius: 0 }} data-ready={ready}>
    <div className="kp-scene-surface"><Scene phase="playing" settings={state.settings} players={players} viewRole={viewRole} snapshotTime={now} signal={signal} onReady={() => setReady(true)} onError={error => console.error(error)} {...shared}/></div>
    <div className="kp-scene-overlay"><View {...shared} viewRole={viewRole}/></div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
