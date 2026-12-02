/* Duck Duck Splat sandbox: one page that runs the real rules with computer throwers and shows any screen of the game.
 *
 *   ?role=tv         tv | headset | phone | results
 *   ?people=3        phone seats, 0–8 (the glasses' seat is extra)          ?seat=1   whose phone (role=phone)
 *   ?head=sway       sway | still | duck: the scripted wearer for tv and phone (role=headset is played live on this page)
 *   ?turn=60         turn length, 30 / 60 / 90 seconds                      ?bots=auto|none      ?seed=7
 *   ?phase=live      handoff | ready | live | recap | finale: play forward to that phase before the first frame
 *   ?t=20            then play this many more seconds
 *   ?stage=splat     incoming | splat | busy | gold: set up a moment in a live turn and (with ?hold=1) keep it on screen
 *   ?hold=1          stop the clock once the page is up, for stable screenshots
 *   ?fps=4           slow the render loop so screenshots are not starved by software WebGL
 *   ?demo=1          the scripted session of the demo video (demo.ts): nothing moves until the recorder sets window.__demoStartAt,
 *                    then every page with the same parameters plays the same game on whatever clock the recorder steps
 *   ?names=Mia,Sam   names for the phone seats
 * Nothing here ships: the platform build never imports dev/. */
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../party-ui/src/style.css';
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { XrSfx } from '../../../party-xr/src/sfx';
import { RECIPES } from '../src/audio';
import { client } from '../src/client';
import { aimOf, type Input, type View } from '../src/model';
import { rules } from '../src/server';
import { boothOf, launch, wearerNow } from '../src/sim.server';
import { createDemo } from './demo';

const query = new URLSearchParams(location.search), number = (key: string, fallback: number) => query.has(key) ? Number(query.get(key)) : fallback;
const role = query.get('role') ?? 'tv', people = Math.max(0, Math.min(8, number('people', 3))), seat = Math.max(0, Math.min(people - 1, number('seat', 0)));
const NAMES = query.get('names')?.split(',') ?? ['Marguerite', 'Bartholomew V', 'Jo', 'Wilhelmina Stoat', 'Kit', 'Evangeline Marsh', 'Sam', 'Humphrey'], COLORS = ['#ff5748', '#78d955', '#b58aff', '#ffd24a', '#ff8ac0', '#4fe0c5', '#ff9a5c', '#9fb4ff'];
const players = [{ id: 'hs', name: 'Glasses', color: '#28c6e7', lobbyChoice: { xr: 'headset', standIn: true } as unknown }, ...Array.from({ length: people }, (_, i) => ({ id: `p${i}`, name: NAMES[i] ?? `Player ${i + 1}`, color: COLORS[i], lobbyChoice: undefined as unknown }))];
const settings = rules.validateSettings({ turnSeconds: number('turn', 60), bots: query.get('bots') ?? 'auto' });
// In a recording the frame callback runs straight off the stepped clock, so each captured frame is drawn exactly once.
if (query.has('fps')) { const real = requestAnimationFrame.bind(window), gap = 1000 / number('fps', 4), exact = query.has('demo'); window.requestAnimationFrame = callback => setTimeout(() => exact ? callback(performance.now()) : real(callback), gap) as unknown as number; window.cancelAnimationFrame = id => clearTimeout(id); }

const began = Date.now(), state = rules.create({ roomId: 'sandbox', roundId: 'round', seed: number('seed', 7), nowMs: began, players }, settings), inputs = new Map<string, Input>();
let clock = began, selects = 0, random = 12345;
const rand = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
/** The scripted wearer. */
const head = (t: number): { p: Vec3; right?: Vec3 } => {
  const s = (t - began) / 1000, mode = query.get('head') ?? 'sway';
  if (mode === 'still') return { p: [0, 1.6, 0] };
  if (mode === 'duck') return { p: [.08 * Math.sin(s * 1.3), 1.42 + .2 * Math.sin(s * 2.2), 0] };
  return { p: [.32 * Math.sin(s * 1.7), 1.55 + .1 * Math.sin(s * 2.9), .04 * Math.sin(s)], right: [.3 * Math.sin(s * 1.7) + .25 * Math.cos(s * 5), 1.35 + .2 * Math.sin(s * 4), -.42] };
};
const ctx = () => ({ nowMs: clock, phase: 'playing' as const });
const demo = query.has('demo') ? createDemo(state, inputs, { role, seat }) : null, started = () => (window as unknown as { __demoStartAt?: number }).__demoStartAt;
// The recorder renders the soundtrack offline from the TV page's log of effects, with the game's own recipes.
if (demo) Object.assign(window, { __demoAudio: { RECIPES, XrSfx } });
function step() {
  clock += 1000 / 60;
  if (demo) { demo.step(clock); rules.tick(state, inputs, 1 / 60, clock); return; }
  if (role !== 'headset' || state.turns.phase === 'handoff' && !inputs.has('hs')) { const at = head(clock); inputs.set('hs', rules.parseInput({ k: 'h', t: clock, p: packPose({ ...restPose('standin'), worn: true, selects, head: { p: at.p, q: quatFromYawPitch(.25 * Math.sin((clock - began) / 2300), -.05) }, ...(at.right ? { hands: { right: at.right } } : {}) }) })); }
  // People who are not this page throw like keen amateurs.
  if (state.turns.phase === 'live') for (const index of state.throwers) {
    const person = state.roster[index]; if (person.bot || role === 'phone' && person.id === players[seat + 1]?.id || clock < state.hands[index].readyAt || rand() > .03) continue;
    const eye = wearerNow(state)?.head; if (eye) { const [u, v] = aimOf(boothOf(state, index), eye); launch(state, index, u + (rand() - .5) * .5, v + (rand() - .5) * .4, clock); }
  }
  rules.tick(state, inputs, 1 / 60, clock);
}
const wanted = query.get('phase') ?? (demo ? 'handoff' : query.has('stage') ? 'live' : role === 'results' ? 'done' : role === 'headset' ? 'handoff' : 'live'), ORDER = ['handoff', 'ready', 'live', 'recap', 'finale', 'done'];
for (let guard = 0; state.turns.phase !== wanted && guard < 2e6; guard++) {
  if (state.turns.phase === 'ready' && ORDER.indexOf(wanted) > 1) selects++;
  // Past the first turn only when the finale or the results are asked for.
  if (state.turns.phase === 'recap' && wanted === 'recap' || state.turns.phase === 'done') break;
  step();
}
for (let i = 0, n = number('t', 0) * 60; i < n; i++) step();
const aimAtHead = (index: number, du = 0, dv = 0) => { const eye = wearerNow(state)!.head, [u, v] = aimOf(boothOf(state, index), eye); state.hands[index].readyAt = 0; launch(state, index, u + du, v + dv, clock); };
if (query.has('stage') && state.turns.phase === 'live') {
  const stage = query.get('stage'), [a, b, c] = state.throwers;
  if (stage === 'splat') { state.hands[a].tray[0] = 'pie'; aimAtHead(a); const id = state.flights.at(-1)!.id; inputs.set('hs', rules.parseInput({ k: 'h', t: clock, p: packPose({ ...restPose('standin'), worn: true, selects }) })); const frozen = inputs.get('hs')!; for (let i = 0; i < 400 && !state.results.some(result => result.id === id); i++) { clock += 1000 / 60; inputs.set('hs', { ...frozen, t: clock } as Input); rules.tick(state, inputs, 1 / 60, clock); } for (let i = 0; i < 10; i++) { clock += 1000 / 60; inputs.set('hs', { ...frozen, t: clock } as Input); rules.tick(state, inputs, 1 / 60, clock); } }
  else if (stage === 'gold') { state.golds = [0]; for (let i = 0; i < 95; i++) step(); }
  else { state.hands[a].tray[0] = 'pie'; aimAtHead(a, .05, 0); if (b !== undefined && stage === 'busy') { state.hands[b].tray[0] = 'chicken'; aimAtHead(b, -.2, .1); } if (c !== undefined && stage === 'busy') { state.hands[c].tray[0] = 'balloon'; aimAtHead(c, .25, 0); } for (let i = 0; i < (stage === 'busy' ? 50 : 62); i++) step(); if (b !== undefined) { state.hands[b].tray[0] = 'tomato'; aimAtHead(b, -.1, -.05); for (let i = 0; i < 26; i++) step(); } }
}
const frozen = query.has('hold'), skipped = clock - began, wall = performance.now();
// In a demo the game clock is the recorder's: it starts when the recorder says so and follows the (fake) page clock exactly.
const now = () => demo ? began + Math.max(0, Date.now() - (started() ?? Infinity)) : frozen ? clock : began + skipped + (performance.now() - wall);

function Sandbox() {
  const [snapshot, setSnapshot] = useState<{ view: View; time: number }>(() => ({ view: rules.publicView(state, ctx()), time: clock })), [ready, setReady] = useState(false), abort = useMemo(() => new AbortController(), []);
  useEffect(() => {
    if (frozen) return;
    const timer = setInterval(() => { for (let guard = 0; clock < now() && guard < (demo ? 600 : 30); guard++) step(); setSnapshot({ view: rules.publicView(state, ctx()), time: clock }); }, demo ? 16 : 33);
    return () => clearInterval(timer);
  }, []);
  const me = role === 'phone' ? players[seat + 1]?.id ?? null : role === 'headset' ? 'hs' : null;
  const shared = { roomId: 'sandbox', roundId: 'round', playerId: me, isHost: !me, connected: true, publicView: snapshot.view, privateView: null, serverNowMs: now,
    setInput: (input: Input) => { if (!demo) inputs.set(me!, rules.parseInput(JSON.parse(JSON.stringify(input)))); }, releaseInput: () => { if (me && !demo) inputs.set(me, rules.neutralInput()); },
    sendAction: async (action: unknown) => { if (demo) return { accepted: true }; try { rules.applyAction(state, me!, rules.parseAction(action), clock); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } }, assetsReady: () => {} };
  if (role === 'results') { const Results = client.ResultsView!; return <main className="kp-shell" data-ready="1"><div className="kp-panel kp-round-results"><Results outcome={rules.outcome(state)} publicView={snapshot.view} playerId={query.has('seat') ? players[seat + 1].id : null} isHost={!query.has('seat')}/></div></main>; }
  if (role === 'phone') return <main className="kp-shell kp-shell-phone kp-shell-playing" data-ready="1"><header className="kp-header"><div className="kp-header-actions"><span className="kp-session-pill">{players[seat + 1]?.name} <b className="kp-numeral">SANDBX</b></span><button className="kp-btn kp-btn-ghost kp-btn-sm"><span>Settings</span></button></div></header><fieldset className="kp-game-viewport"><client.ControllerView {...shared} viewRole="controller"/></fieldset></main>;
  const Scene = client.SceneView!, viewRole = role === 'headset' ? 'controller' as const : 'display' as const;
  return <main data-ready={ready || undefined}><div className={`kp-scene-stage kp-scene-stage-${viewRole}`} style={{ height: '100dvh', borderRadius: 0 }}>
    <div className="kp-scene-surface"><Scene roundId="round" phase="playing" settings={settings} playerId={me} viewRole={viewRole} isHost={!me} connected privateView={null} setInput={shared.setInput as (input: unknown) => void} releaseInput={shared.releaseInput} sendAction={shared.sendAction}
      players={players} publicView={snapshot.view} snapshotTime={snapshot.time} signal={abort.signal} serverNowMs={now} onReady={() => setReady(true)} onError={error => { console.error(error); document.title = `scene error: ${error}`; }}/></div>
  </div></main>;
}
// No StrictMode: its double mount would lose the WebGL context of the canvas the scene has just claimed.
createRoot(document.getElementById('root')!).render(<Sandbox/>);
