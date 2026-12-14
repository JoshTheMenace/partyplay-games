/* Dev-only harness: the real rules run in the page at 30 Hz and feed the real client views, as the room server would.
 * Query: view=headset (a stand-in wears the glasses) | tv | phone | stage (all four screens side by side, sharing one room);
 * phones (people, default 2); hunt (30|45|60); bots=off; length=tour|single|long; collection=-1..3; mode=vr|ar|standin (what the scripted glasses
 * claim to be); seed; as=<player id> picks the phone; auto=0 leaves Start to you; to=dark|hunt|recap|finale runs the room
 * ahead to that point before the page draws. window.__room exposes the room. */
import '../../../party-ui/src/style.css';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type CSSProperties } from 'react';
import { client } from '../src/client';
import type { Action, View } from '../src/model';
import { createRoom, type Room } from './room';

const q = new URLSearchParams(location.search), role = q.get('view') ?? 'stage', shared = q.get('shared') === '1';
const room: Room = shared ? (parent as unknown as { __room: Room }).__room : createRoom(q), { rules, state, players, serverNowMs } = room;
if (!shared) {
  room.scripted = role !== 'headset' && role !== 'stage'; Object.assign(window, { __room: room });
  const to = q.get('to'); if (to) { const was = room.scripted; room.scripted = true; room.skipTo(() => to === 'finale' ? state.turns.phase === 'finale' : to === 'recap' ? state.turns.phase === 'recap' : state.stage === to); room.scripted = was; }
}
// Several phones share one page on the stage; each frame stands for its own device.
if (shared) window.addEventListener('blur', event => event.stopImmediatePropagation(), true);
const wearer = state.turns.order[0], playerId = role === 'headset' ? 'specs' : role === 'phone' ? q.get('as') ?? players.find(player => player.id !== 'specs' && player.id !== wearer)?.id ?? 'p0' : null;

function Seat() {
  const [, render] = useState(0), [ready, setReady] = useState(false), [signal] = useState(() => new AbortController().signal);
  useEffect(() => { const listener = () => flushSync(() => render(n => n + 1)); room.listeners.add(listener); return () => { room.listeners.delete(listener); }; }, []);
  const now = serverNowMs(), ctx = { nowMs: now, phase: 'playing' as const }, publicView: View = JSON.parse(JSON.stringify(rules.publicView(state, ctx)));
  // What the room server sends each screen: a seat its player view, the TV the display view.
  const privateView = JSON.parse(JSON.stringify(playerId ? rules.playerView(state, playerId, ctx) : rules.displayView!(state, ctx)));
  const common = { roomId: 'dev', roundId: 'dev-1', playerId, isHost: !playerId, connected: true, publicView, privateView, serverNowMs, setInput: (input: unknown) => room.setInput(playerId!, input), releaseInput: () => room.release(playerId!), sendAction: async (action: Action) => room.act(playerId!, action), assetsReady() {} };
  const viewRole = playerId ? 'controller' as const : 'display' as const, Scene = client.SceneView!, Overlay = playerId ? client.ControllerView : client.DisplayView;
  if (role === 'phone') return <Overlay {...common} viewRole={viewRole}/>;
  return <div className={`kp-scene-stage kp-scene-stage-${viewRole}`} style={{ height: '100%', borderRadius: 0 }} data-ready={ready}>
    <div className="kp-scene-surface"><Scene phase="playing" settings={state.settings} players={players} viewRole={viewRole} snapshotTime={now} signal={signal} onReady={() => setReady(true)} onError={error => console.error(error)} {...common}/></div>
    <div className="kp-scene-overlay"><Overlay {...common} viewRole={viewRole}/></div>
  </div>;
}
/** All four screens of a party, as the demo video lays them out. */
function Stage() {
  const people = players.filter(player => player.id !== 'specs' && player.id !== wearer).slice(0, 2), frame = (query: string, style: CSSProperties) => <iframe key={query} src={`?${query}&shared=1`} style={{ border: 0, borderRadius: 10, ...style }}/>;
  return <div style={{ display: 'grid', gridTemplateColumns: '880px 380px', gap: 10, padding: 10, background: '#05071a', width: 1280, height: 720, boxSizing: 'border-box' }}>
    <div style={{ display: 'grid', gridTemplateRows: '495px 1fr', gap: 10 }}>{frame('view=tv', { width: 880, height: 495 })}{frame('view=headset', { width: 352, height: 195 })}</div>
    <div style={{ display: 'flex', gap: 10 }}>{people.map(player => frame(`view=phone&as=${player.id}`, { width: 366, height: 792, transform: 'scale(.5)', transformOrigin: 'top left', marginRight: -183, flex: 'none' }))}</div>
  </div>;
}
void client.prepare({ role: playerId ? 'controller' : 'display', signal: new AbortController().signal, assetBase: '/games/somethings-off/' });
createRoot(document.getElementById('root')!).render(role === 'stage' ? <Stage/> : <Seat/>);
