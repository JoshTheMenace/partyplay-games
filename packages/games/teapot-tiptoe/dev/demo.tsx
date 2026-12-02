/* Dev-only: the demo stage. One room on a manual clock and four real client views of it in iframes, laid out for a
 * 1280×720 capture: the TV mirror large, the stand-in headset's own view and two hiders' phones beside it, each labelled,
 * and a caption line. tools/demo.ts steps the clock one simulation step per video frame. Query as for sandbox.tsx. */
import '../../../party-ui/src/style.css';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { createRoom } from './room';

const q = new URLSearchParams(location.search); if (!q.has('phones')) q.set('phones', '3'); if (!q.has('seconds')) q.set('seconds', '45');
const room = createRoom(q, 'manual'), wearer = room.state.turns.order[0], hiders = room.players.filter(player => player.id !== 'specs' && player.id !== wearer).slice(0, 2);
const caption = { text: '', set(text: string) { caption.text = text; caption.changed?.(); }, changed: undefined as undefined | (() => void) };
type StandIn = { lean(x: number, y: number, z: number): void; look(yaw: number, pitch: number): void };
/** What the recorder's script needs to know each frame. It directs a demo; the pages are sent only what the rules send them. */
const world = () => {
  const { state } = room, now = room.serverNowMs();
  return { now, phase: state.turns.phase, sub: state.sub, turn: state.turns.turn, props: state.props.map(({ id, kind, x, z }) => ({ id, kind, x, z })), crumbs: state.crumbs.map(({ x, z }) => ({ x, z })), fx: state.fx.map(item => [item.n, item.t]),
    hiders: Object.fromEntries(state.hiders.map(h => [h.person.id, { id: h.person.id, bot: h.person.bot, x: h.x, z: h.z, kind: h.kind, watch: h.watch, caught: h.caught, carry: h.carry, exposed: now < h.exposedUntil, points: h.points }])) };
};
/** One video frame in one call: pose the stand-in, step the room, let the views draw it. `only` draws just the stand-in (a rehearsal). */
async function frame(pose: { lean: [number, number, number]; yaw: number; pitch: number } | null, only = false) {
  const views = [...document.querySelectorAll('iframe')].map(view => view.contentWindow as Window & { __partyXrStandIn?: StandIn }), standIn = views.find(view => view.__partyXrStandIn);
  if (pose) { standIn?.__partyXrStandIn!.lean(...pose.lean); standIn?.__partyXrStandIn!.look(pose.yaw, pose.pitch); }
  room.step(1);
  await Promise.all((only ? [standIn ?? window] : views).map(view => new Promise(done => view.requestAnimationFrame(done))));
  return world();
}
Object.assign(window, { __room: room, __demo: { caption, wearer, hiders: hiders.map(player => player.id), world, frame } });
const share = `&shared=1`, label = { position: 'absolute', left: 0, top: 0, height: 20, padding: '0 8px', font: '800 12px/20px Nunito, sans-serif', letterSpacing: '.06em', textTransform: 'uppercase', color: '#05071a', background: '#ffd24a', borderRadius: '0 0 8px 0', zIndex: 2 } as const;
/** A client view at its own real size, scaled to fit its slot. */
function Screen({ name, src, width, height, x, y, scale }: { name: string; src: string; width: number; height: number; x: number; y: number; scale: number }) {
  return <div style={{ position: 'absolute', left: x, top: y, width: width * scale, height: height * scale, overflow: 'hidden', borderRadius: 10, boxShadow: '0 0 0 2px #fff6e522' }}>
    <span style={label}>{name}</span><iframe title={name} src={src} style={{ width, height, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', background: '#0b1030' }}/>
  </div>;
}
function Stage() {
  const [, render] = useState(0); useEffect(() => { caption.changed = () => render(n => n + 1); }, []);
  const card = { position: 'absolute', display: 'grid', alignContent: 'center', boxSizing: 'border-box', borderRadius: 10, background: '#0b1030' } as const;
  return <div style={{ position: 'relative', width: 1280, height: 720, fontFamily: 'Nunito, sans-serif', color: '#fff6e5' }}>
    <Screen name="TV · mirrors what the seeker sees" src={`./index.html?view=tv${share}`} width={1024} height={576} x={6} y={6} scale={.75}/>
    <Screen name="The glasses · a stand-in headset" src={`./index.html?view=headset${share}`} width={576} height={360} x={6} y={444} scale={.75}/>
    {hiders.map((player, i) => <Screen key={player.id} name={`${player.name}’s phone · a mouse`} src={`./index.html?view=phone&as=${player.id}${share}`} width={667} height={375} x={780} y={6 + i * 284} scale={.7406}/>)}
    <div style={{ ...card, left: 444, top: 444, width: 330, height: 270, padding: '0 18px' }}><span data-caption style={{ font: '400 29px/1.16 "Lilita One", sans-serif' }}>{caption.text}</span></div>
    <div style={{ ...card, left: 780, top: 574, width: 494, height: 140, padding: '0 20px', gap: 4 }}>
      <span style={{ font: '400 34px/1 "Lilita One", sans-serif', color: '#ffd24a' }}>Teapot Tiptoe</span>
      <span style={{ font: '800 15px/1.3 Nunito, sans-serif' }}>XR hide and seek prototype. One seeker in the glasses, everyone else a mouse on a phone. Recorded with a stand-in headset and a scripted seeker; {room.state.cast.filter(person => person.bot).map(person => person.name).join(' and ')} {room.state.cast.filter(person => person.bot).length === 1 ? 'is a computer mouse' : 'are computer mice'}.</span>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Stage/>);
