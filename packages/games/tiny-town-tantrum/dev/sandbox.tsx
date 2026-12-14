/* Dev-only harness: the real rules run in the page at 30 Hz and feed the real client views, as the room server would.
 * Query: view=headset (a stand-in plays the giant) | tv | phone | stage (all four screens side by side, sharing one room);
 * phones (people, default 3); seconds (45|60|90|120); bots=off; seed; as=<player id> picks the phone; auto=1 starts
 * each ready turn; giant=off stops the scripted giant that otherwise wears the glasses on tv and phone views; drive=1 lets
 * computer steering stand in for the phone's own stick. window.__room exposes the room. */
import '../../../party-ui/src/style.css';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type CSSProperties } from 'react';
import { client } from '../src/client';
import type { Action, Held, View } from '../src/model';
import { createRoom, type Room } from './room';

const q = new URLSearchParams(location.search), role = q.get('view') ?? 'stage', shared = q.get('shared') === '1';
const room: Room = shared ? (parent as unknown as { __room: Room }).__room : createRoom(q), { rules, state, players, serverNowMs } = room;
if (!shared) { room.scripted = (role === 'tv' || role === 'phone') && q.get('giant') !== 'off'; room.pilot.auto = true; Object.assign(window, { __room: room }); }
// Several phones share one page on the stage. A stick lets go when its window blurs; here each frame stands for its own device.
if (shared) window.addEventListener('blur', event => event.stopImmediatePropagation(), true);
const wearer = state.turns.order[0], playerId = role === 'headset' ? 'specs' : role === 'phone' ? q.get('as') ?? players.find(player => player.id !== 'specs' && player.id !== wearer)?.id ?? 'p0' : null;

function Seat() {
  const [, render] = useState(0), [ready, setReady] = useState(false), [signal] = useState(() => new AbortController().signal);
  useEffect(() => { const listener = () => flushSync(() => render(n => n + 1)); room.listeners.add(listener); return () => { room.listeners.delete(listener); }; }, []);
  const now = serverNowMs(), publicView: View = JSON.parse(JSON.stringify(rules.publicView(state, { nowMs: now, phase: 'playing' })));
  const common = { roomId: 'dev', roundId: 'dev-1', playerId, isHost: !playerId, connected: true, publicView, privateView: null, serverNowMs, setInput: (input: Held) => room.setInput(playerId!, input), releaseInput: () => room.release(playerId!), sendAction: async (action: Action) => room.act(playerId!, action), assetsReady() {} };
  const viewRole = playerId ? 'controller' as const : 'display' as const, Scene = client.SceneView!, Overlay = playerId ? client.ControllerView : client.DisplayView;
  return <div className={`kp-scene-stage kp-scene-stage-${viewRole}`} style={{ height: '100%', borderRadius: 0 }} data-ready={ready}>
    <div className="kp-scene-surface"><Scene phase="playing" settings={state.settings} players={players} viewRole={viewRole} snapshotTime={now} signal={signal} onReady={() => setReady(true)} onError={error => console.error(error)} {...common}/></div>
    <div className="kp-scene-overlay"><Overlay {...common} viewRole={viewRole}/></div>
  </div>;
}
/** All four screens of a party, as the demo video lays them out. */
function Stage() {
  const people = players.filter(player => player.id !== 'specs' && player.id !== wearer).slice(0, 2), frame = (query: string, style: CSSProperties) => <iframe key={query} src={`?${query}&shared=1`} style={{ border: 0, borderRadius: 10, ...style }}/>;
  return <div style={{ display: 'grid', gridTemplateColumns: '600px 650px', gap: 10, padding: 10, background: '#05071a', width: 1280, height: 720, boxSizing: 'border-box' }}>
    <div style={{ display: 'grid', gridTemplateRows: '345px 345px', gap: 10 }}>{frame('view=tv', { width: 600, height: 345 })}{frame('view=headset', { width: 600, height: 345 })}</div>
    <div style={{ display: 'flex', gap: 10 }}>{people.map(player => frame(`view=phone&as=${player.id}`, { width: 320, height: 700 }))}</div>
  </div>;
}
void client.prepare({ role: playerId ? 'controller' : 'display', signal: new AbortController().signal, assetBase: '/games/tiny-town-tantrum/' });
createRoot(document.getElementById('root')!).render(role === 'stage' ? <Stage/> : <Seat/>);
