/* Dev-only harness: the real rules, the real scene and the real phone screens in one page, with no room server.
 * The rules tick at 30 Hz and publish views at 20 Hz through a JSON round trip, like the room would. The glasses' pane is
 * the party-xr stand-in headset, so the mouse draws; scripts drive it through window.__partyXrStandIn.
 *
 * Query: people (phones, 0–63, default 2), seed, any room setting (seconds, length, words, pack, hat, teams, twists,
 * tutorial, bots), long=1 (16-character names),
 * only=tv|glasses|phone (one pane filling the window, for screenshots; phone=<n> picks which phone; tv and phone hold a
 * worn, motionless headset so scripts can play the wearer through __thinAir.act), caption=<text>.
 * window.__thinAir exposes { state, view(), secret(), act(id, action), people } for scripted sessions.
 * Everything runs on performance.now() and requestAnimationFrame, so a recorder can step time frame by frame. */
import '../../../party-ui/src/style.css';
import './sandbox.css';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type ReactNode } from 'react';
import { packPose, restPose } from '../../../party-xr/src/index';
import { XrSfx } from '../../../party-xr/src/sfx';
import { SOUNDS } from '../src/audio';
import { client } from '../src/client';
import { packPoint, packPoints, tailOf } from '../src/ink';
import { rules, type Input } from '../src/server';
import type { PrivateView, PublicView } from '../src/types';

const q = new URLSearchParams(location.search), people = Math.max(0, Math.min(63, Number(q.get('people') ?? 2))), long = q.get('long') === '1';
const NAMES = ['Mira', 'Oskar', 'Lin', 'Tess', 'Juno', 'Kit', 'Remy', 'Sol'], LONG = ['Bartholomew Fizzz', 'Gertrude Q. Hoott', 'Wilhelmina Wobbbb', 'Maximilian Mossss', 'Ottoline Pepperrr', 'Persephone Quill', 'Archibald Snooze', 'Clementine Zapp'];
const COLORS = ['#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ffd24a', '#ff8ac0', '#5ad1b3', '#ff9a3c'];
const players = [{ id: 'hs', name: 'Glasses', color: '#fff6e5', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: people }, (_, i) => ({ id: `p${i + 1}`, name: long ? LONG[i % 8].slice(0, 16) : i < 8 ? NAMES[i] : `${NAMES[i % 8]} ${Math.floor(i / 8) + 1}`, color: COLORS[i % 8] }))];
const settings = rules.validateSettings(Object.fromEntries(['seconds', 'length', 'words', 'pack', 'hat', 'teams', 'twists', 'tutorial', 'bots'].flatMap(key => { const value = q.get(key); return value === null ? [] : [[key, key === 'seconds' ? Number(value) : value === 'true' ? true : value === 'false' ? false : value]]; })));
const epoch = performance.now(), serverNowMs = () => 1e6 + performance.now() - epoch;
const state = rules.create({ roomId: 'dev', roundId: 'dev-1', players, seed: Number(q.get('seed') ?? 20260908), nowMs: serverNowMs() }, settings);
const only = q.get('only'), inputs = new Map<string, Input>(), wire = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
type Frame = { time: number; pub: PublicView; seats: Record<string, PrivateView> };
const snapshot = (): Frame => { const ctx = { nowMs: serverNowMs(), phase: 'playing' as const }; return wire({ time: ctx.nowMs, pub: rules.publicView(state, ctx), seats: Object.fromEntries(players.map(player => [player.id, rules.playerView(state, player.id, ctx)])) }); };
const act = (id: string, action: unknown) => { try { rules.applyAction(state, id, rules.parseAction(wire(action)), serverNowMs()); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } };
const listeners = new Set<(frame: Frame) => void>();
// With no glasses pane on the page, a worn headset standing still keeps the turns moving for scripts.
if (only === 'tv' || only === 'phone') inputs.set('hs', rules.parseInput({ pose: packPose({ ...restPose('standin'), worn: true }), tip: '', pen: null }));
let ticked = serverNowMs(), published = 0, running = only === 'phone';
const loop = () => {
  const now = serverNowMs();
  // Like the room, play starts once the screens are ready; long stalls are not caught up.
  if (running) { if (now - ticked > 500) ticked = now - 500; while (ticked + 1000 / 30 <= now) { ticked += 1000 / 30; rules.tick(state, inputs, 1 / 30, ticked); } } else ticked = now;
  if (now - published >= 50) { published = now; const frame = snapshot(); for (const listener of listeners) listener(frame); }
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
/** For the demo recorder: replay the sound log offline and return a 16-bit mono WAV as base64. */
async function renderAudio(log: { name: string; t: number; pan: number; gain: number }[], seconds: number, rate = 32000) {
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate), sfx = new XrSfx(SOUNDS, offline);
  for (const item of log) { sfx.origin = item.t / 1000; if (sfx.origin < seconds - .05) SOUNDS[item.name]?.(sfx, { pan: item.pan, gain: item.gain }); }
  const samples = (await offline.startRendering()).getChannelData(0), bytes = new Uint8Array(44 + samples.length * 2), data = new DataView(bytes.buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
  text(0, 'RIFF'); data.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  let binary = ''; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
/** For scripts with no glasses pane: draw one stroke through the rules' own input path, a few points at a time, as a pen would. */
async function ink(c: number, points: number[][], chunk = 5, ms = 70) {
  const k = (snapshot().seats.hs as { closed: number }).closed + 1, turn = snapshot().pub.turn, pose = packPose({ ...restPose('standin'), worn: true });
  const hold = (n: number, on: boolean) => inputs.set('hs', rules.parseInput({ pose, tip: packPoint(points[n - 1]), pen: { t: turn, k, c, ...tailOf(packPoints(points.slice(0, n))), on } }));
  for (let n = 1; n < points.length; n += chunk) { hold(n, true); await new Promise(done => setTimeout(done, ms)); }
  hold(points.length, true); await new Promise(done => setTimeout(done, ms * 2)); hold(points.length, false); await new Promise(done => setTimeout(done, ms * 2));
}
Object.assign(window, { __thinAir: { renderAudio, ink, state, people: players.slice(1).map(player => player.id), view: () => snapshot().pub, secret: () => snapshot().seats.hs, act, start: () => { running = true; } } });

const controller = new AbortController(), noop = () => {};
function Seat({ id, frame, scene }: { id: string | null; frame: Frame; scene: boolean }) {
  const common = { roundId: 'dev-1', playerId: id, isHost: !id, connected: true, publicView: frame.pub, privateView: id ? frame.seats[id] : null, serverNowMs, releaseInput: noop,
    setInput: (input: unknown) => { if (id) inputs.set(id, rules.parseInput(wire(input))); }, sendAction: (action: unknown) => Promise.resolve(act(id!, action)) };
  if (!scene) return <client.ControllerView {...common} roomId="dev" viewRole="controller" assetsReady={noop}/>;
  const Scene = client.SceneView!;
  return <div className={`kp-scene-stage kp-scene-stage-${id ? 'controller' : 'display'}`}><div className="kp-scene-surface"><Scene {...common} viewRole={id ? 'controller' : 'display'} phase="playing" settings={settings} players={players} snapshotTime={frame.time} signal={controller.signal} onReady={() => { running = true; }} onError={error => console.error(error)}/></div></div>;
}
const Pane = ({ label, className, children }: { label: string; className: string; children: ReactNode }) => <section className={`sb-pane ${className}`}><div className="sb-body">{children}</div><h2>{label}</h2></section>;
function App() {
  const [frame, setFrame] = useState(snapshot);
  useEffect(() => { listeners.add(setFrame); return () => { listeners.delete(setFrame); }; }, []);
  const phone = `p${Math.max(1, Math.min(people, Number(q.get('phone') ?? 1)))}`, name = (id: string) => players.find(player => player.id === id)?.name ?? id;
  if (only === 'tv') return <div className="sb-only"><Seat id={null} frame={frame} scene/></div>;
  if (only === 'glasses') return <div className="sb-only"><Seat id="hs" frame={frame} scene/></div>;
  if (only === 'phone') return <div className="sb-only sb-only-phone kp-shell"><Seat id={phone} frame={frame} scene={false}/></div>;
  return <main className="sb-wall">
    <Pane label="The TV" className="sb-tv"><Seat id={null} frame={frame} scene/></Pane>
    <Pane label="In the glasses (stand-in headset)" className="sb-glasses"><Seat id="hs" frame={frame} scene/></Pane>
    {['p1', 'p2'].filter(id => players.some(player => player.id === id)).map((id, index) => <Pane key={id} label={`${name(id)}’s phone`} className={`sb-phone sb-phone-${index}`}><Seat id={id} frame={frame} scene={false}/></Pane>)}
    <aside className="sb-caption"><h1>Thin Air</h1><p id="sb-caption">{q.get('caption') ?? 'One wears the glasses and draws a secret word in mid-air. Everyone else races to guess it.'}</p></aside>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
