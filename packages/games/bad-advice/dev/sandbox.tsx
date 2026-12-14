/* Dev-only harness: the real rules run in the page at 30 Hz and feed the real client views, as the room server would.
 * Query: view=headset (a stand-in wears the glasses) | tv | phone | stage (all four screens side by side, sharing one room);
 * phones (0–63, default 4); pace; rounds; rotation=quick|party|tour; xr=vr|ar; mode=vr|ar|standin (what the scripted glasses claim to be); seed;
 * as=<player id> picks the phone (as=liar | helper picks one by part); auto=0 leaves Start to you.
 * kind=levers|ropes|bottles|plants|bells|hives|keys|cakes makes every contraption that kind. skip=N plays N contraptions rightly first.
 * to=intro|advice|grip|ok|bad|time|accuse|recap|sums|finale runs the room ahead to that point before the page draws, then
 * ms=<n> further; nudges=1 has every adviser plant a flag; wrong=1 makes `grip` take the wrong thing; honest=1 makes
 * `recap` accuse an honest adviser. window.__room exposes the room. */
import '../../../party-ui/src/style.css';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type CSSProperties } from 'react';
import { client } from '../src/client';
import { KINDS, revealPlan, type Action, type View } from '../src/model';
import { createRoom, type Room } from './room';

const q = new URLSearchParams(location.search), role = q.get('view') ?? 'stage', shared = q.get('shared') === '1';
const room: Room = shared ? (parent as unknown as { __room: Room }).__room : createRoom(q), { rules, state, players, serverNowMs } = room;
if (!shared) {
  room.scripted = role !== 'headset' && role !== 'stage'; Object.assign(window, { __room: room });
  const to = q.get('to'), kind = KINDS.indexOf(q.get('kind') as never), ms = q.get('ms'), was = room.scripted;
  if (kind >= 0) for (const rig of state.rigs) rig.kind = kind;
  if (to) {
    room.scripted = true; const live = () => state.turns.phase === 'live', advice = () => room.skipTo(() => live() && state.stage === 'advice'), wrong = () => state.rigs[state.round].options.findIndex((_, option) => !state.rigs[state.round].answer.includes(option));
    const solve = () => { advice(); const round = state.round; while (state.round === round && state.stage === 'advice') room.pinch(room.thing(state.rigs[round].answer[state.done.length])); };
    const flags = () => { if (q.get('nudges') === '1') state.advisers.forEach((adviser, index) => { if (!adviser.id.startsWith('bot-')) room.act(adviser.id, { kind: 'nudge', turn: state.turns.turn, round: state.round, step: state.done.length, stamp: index % 4 === 0, option: (index * 2 + 1) % state.rigs[state.round].options.length }); }); };
    for (let n = Number(q.get('skip') ?? 0); n > 0; n--) { solve(); room.skipTo(() => state.stage !== 'result'); }
    if (to === 'intro') room.skipTo(() => live() && state.stage === 'intro');
    else if (to === 'advice' || to === 'grip') { advice(); flags(); room.advance(Number(q.get('wait') ?? 5000)); if (to === 'grip') { room.script = { aim: room.thing(q.get('wrong') === '1' ? wrong() : state.rigs[state.round].answer[0]), pinch: false }; room.advance(300); room.script.pinch = true; room.advance(550); } }
    else if (to === 'ok') { advice(); flags(); solve(); }
    else if (to === 'bad') { advice(); flags(); room.pinch(room.thing(wrong())); }
    else if (to === 'time') { advice(); room.skipTo(() => state.stage === 'result'); }
    else {
      advice(); while (live() && state.stage !== 'accuse') { solve(); room.skipTo(() => state.stage !== 'result'); }
      if (to === 'accuse') room.advance(1500);
      else { const pick = state.advisers.find(adviser => adviser.liar === (q.get('honest') !== '1'))!.desk; room.advance(800); room.pinch(room.card(pick), 1200); if (to === 'sums') room.skipTo(() => serverNowMs() - state.turns.phaseAt > revealPlan(state.reveal!).sumsAt + 550); else if (to === 'finale') { room.scripted = false; room.skipTo(() => { if (state.turns.phase === 'handoff' || state.turns.phase === 'ready') room.act(state.turns.order[state.turns.index], { kind: 'skip', turn: state.turns.turn }); return state.turns.phase === 'finale'; }); } }
    }
    if (ms) room.advance(Number(ms));
    if (q.get('hold') === '1') room.hold(true);
    room.scripted = was;
  }
}
// Several phones share one page on the stage; each frame stands for its own device.
if (shared) window.addEventListener('blur', event => event.stopImmediatePropagation(), true);
const wearer = state.turns.order[state.turns.index] ?? state.turns.order[0], as = q.get('as'), part = as === 'liar' ? state.advisers.find(adviser => adviser.liar && !adviser.id.startsWith('bot-'))?.id : as === 'helper' ? state.advisers.find(adviser => !adviser.liar && !adviser.id.startsWith('bot-'))?.id : as === 'wearer' ? wearer : as;
const playerId = role === 'headset' ? 'specs' : role === 'phone' ? part ?? players.find(player => player.id !== 'specs' && player.id !== wearer)?.id ?? 'p0' : null;

function Seat() {
  const [, render] = useState(0), [ready, setReady] = useState(false), [signal] = useState(() => new AbortController().signal);
  useEffect(() => { const listener = () => flushSync(() => render(n => n + 1)); room.listeners.add(listener); return () => { room.listeners.delete(listener); }; }, []);
  const now = serverNowMs(), ctx = { nowMs: now, phase: 'playing' as const }, publicView: View = JSON.parse(JSON.stringify(rules.publicView(state, ctx)));
  // What the room server sends each screen: a seat its player view, the TV nothing.
  const privateView = JSON.parse(JSON.stringify(playerId ? rules.playerView(state, playerId, ctx) : null));
  const common = { roomId: 'dev', roundId: 'dev-1', playerId, isHost: !playerId, connected: true, publicView, privateView, serverNowMs, setInput: (input: unknown) => room.setInput(playerId!, input), releaseInput: () => room.release(playerId!), sendAction: async (action: Action) => room.act(playerId!, action), assetsReady() {} };
  const viewRole = playerId ? 'controller' as const : 'display' as const, Scene = client.SceneView!, Overlay = playerId ? client.ControllerView : client.DisplayView;
  if (role === 'phone') return <div className="kp-shell kp-shell-phone" data-ready="true"><Overlay {...common} viewRole={viewRole}/></div>;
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
    <div style={{ display: 'flex', gap: 10 }}>{people.map(player => frame(`view=phone&as=${player.id}`, { width: 185, height: 400 }))}</div>
  </div>;
}
void client.prepare({ role: playerId ? 'controller' : 'display', signal: new AbortController().signal, assetBase: '/games/bad-advice/' });
createRoot(document.getElementById('root')!).render(role === 'stage' ? <Stage/> : <Seat/>);
