/* Duck Duck Splat sandbox: one page that runs the real rules with computer throwers and shows any screen of the game.
 *
 *   ?role=tv         tv | headset | phone | results
 *   ?people=3        phone seats, 0–32 (the glasses' seat is extra)         ?seat=1   whose phone (role=phone)
 *   ?head=sway       sway | still | duck | pro: the scripted wearer for tv and phone (role=headset is played live on this page)
 *   ?length=full     full | quick                                           ?bots=auto|none      ?world=ar|vr      ?seed=7
 *   ?kitchen=bakery  tour | bakery | noodle | parlour                       ?rule=classic|rush|golden   ?gentle=1   ?lesson=1   ?wearers=0|4|8
 *   ?phase=live      handoff | ready | live | recap | finale: play forward to that phase before the first frame
 *   ?stage=frenzy    warm | frenzy | charge | cake: then play the live turn forward to that part of it
 *   ?t=20            then play this many more seconds
 *   ?hold=1          stop the clock once the page is up, for stable screenshots
 *   ?fps=4           slow the render loop so screenshots are not starved by software WebGL
 *   ?names=Mia,Sam   names for the phone seats
 * Nothing here ships: the platform build never imports dev/. */
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../party-ui/src/style.css';
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { client } from '../src/client';
import { aimOf, type Input, type View } from '../src/model';
import { rules } from '../src/server';
import { placeOf, request, wearerNow } from '../src/sim.server';

const query = new URLSearchParams(location.search), number = (key: string, fallback: number) => query.has(key) ? Number(query.get(key)) : fallback;
const role = query.get('role') ?? 'tv', people = Math.max(0, Math.min(32, number('people', 3))), seat = Math.max(0, Math.min(people - 1, number('seat', 0)));
const NAMES = query.get('names')?.split(',') ?? ['Marguerite', 'Bartholomew V', 'Jo', 'Wilhelmina Stoat', 'Kit', 'Evangeline Marsh', 'Sam', 'Humphrey'], COLORS = ['#ff5748', '#78d955', '#b58aff', '#ffd24a', '#ff8ac0', '#4fe0c5', '#ff9a5c', '#9fb4ff'];
const players = [{ id: 'hs', name: 'Glasses', color: '#28c6e7', lobbyChoice: { xr: 'headset', standIn: true } as unknown }, ...Array.from({ length: people }, (_, i) => ({ id: `p${i}`, name: NAMES[i] ?? `Player ${i + 1}`, color: COLORS[i % COLORS.length], lobbyChoice: undefined as unknown }))];
const settings = rules.validateSettings({ length: query.get('length') ?? 'full', bots: query.get('bots') ?? 'auto', world: query.get('world') ?? 'vr', kitchen: query.get('kitchen') ?? 'bakery', rule: query.get('rule') ?? 'classic', gentle: query.has('gentle'), lesson: query.has('lesson'), wearers: number('wearers', 8), music: !query.has('quiet') });
if (query.has('fps')) { const gap = 1000 / number('fps', 4), real = requestAnimationFrame.bind(window); window.requestAnimationFrame = callback => setTimeout(() => real(callback), gap) as unknown as number; window.cancelAnimationFrame = id => clearTimeout(id); }

const began = Date.now(), state = rules.create({ roomId: 'sandbox', roundId: 'round', seed: number('seed', 7), nowMs: began, players }, settings), inputs = new Map<string, Input>();
let clock = began, selects = 0, random = 12345, rolling = true;
const rand = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
/** The scripted wearer: where the eyes and hands are. `pro` swats at everything and wipes; `sway` leans and bobs. */
const head = (t: number): { p: Vec3; left?: Vec3; right?: Vec3 } => {
  const s = (t - began) / 1000, mode = query.get('head') ?? 'sway';
  if (mode === 'still') return { p: [0, 1.6, 0] };
  if (mode === 'duck') return { p: [.08 * Math.sin(s * 1.3), 1.42 + .2 * Math.sin(s * 2.2), 0] };
  const p: Vec3 = [.3 * Math.sin(s * 1.7), 1.55 + .1 * Math.sin(s * 2.9), .04 * Math.sin(s)];
  if (mode === 'pro') return { p, left: [p[0] - .22 + .2 * Math.sin(s * 7), p[1] - .1 + .2 * Math.cos(s * 5), p[2] - .4], right: [p[0] + .22 + .2 * Math.cos(s * 6), p[1] - .1 + .2 * Math.sin(s * 8), p[2] - .4] };
  return { p, right: [p[0] + .25 * Math.cos(s * 5), p[1] - .2 + .2 * Math.sin(s * 4), p[2] - .42] };
};
const ctx = () => ({ nowMs: clock, phase: 'playing' as const }), me = role === 'phone' ? players[seat + 1]?.id ?? null : role === 'headset' ? 'hs' : null;
/** The view as a screen gets it: through JSON, as over the socket, so what does not survive the wire fails here too. */
const wire = (): View => JSON.parse(JSON.stringify(rules.publicView(state, ctx())));
function step() {
  clock += 1000 / 60;
  // The scripted wearer plays for the TV and the phones, and for the glasses' own page until it is up (the turns played forward before the first frame).
  if (role !== 'headset' || rolling || state.turns.phase === 'handoff' && !inputs.has('hs')) { const at = head(clock), hands = { ...(at.left ? { left: at.left } : {}), ...(at.right ? { right: at.right } : {}) }; inputs.set('hs', rules.parseInput({ k: 'h', t: clock, p: packPose({ ...restPose('standin'), worn: true, selects, select: state.gadget?.kind === 'can', head: { p: at.p, q: quatFromYawPitch(.25 * Math.sin((clock - began) / 2300), -.05) }, ray: { o: at.p, d: [.35 * Math.sin((clock - began) / 500), -.08, -.93] }, ...(at.left || at.right ? { hands, palms: hands } : {}) }) })); }
  // People who are not this page throw like keen amateurs, hold their aim for a volley and pump the cake.
  if (state.turns.phase === 'live') for (const index of state.throwers) {
    const person = state.roster[index], thrower = state.th[index]; if (person.bot || person.id === me) continue;
    const eye = wearerNow(state)?.head; if (!eye) continue; const [u, v] = aimOf(placeOf(state, index), eye);
    if (state.stage === 'charge') { if (rand() < .06) thrower.pumps++; } else if (thrower.creamedAt) { if (clock - thrower.creamedAt > 1800) thrower.creamedAt = 0; }
    // In the kitchen: an order now and then.
    else if (!state.line.includes(index)) { if ((state.stage === 'warm' || state.stage === 'frenzy') && thrower.cards.length && rand() < .01 && !state.pass.some(order => order.by === index)) state.pass.push({ kind: thrower.cards[Math.floor(rand() * thrower.cards.length)], by: index }); }
    else if (state.volleyAt) { thrower.aim = [u, v]; thrower.windAt ||= clock; } else if (clock >= thrower.readyAt && rand() < .03) request(state, index, u + (rand() - .5) * .5, v + (rand() - .5) * .4, clock);
  }
  rules.tick(state, inputs, 1 / 60, clock);
}
const wanted = query.get('phase') ?? (query.has('stage') ? 'live' : role === 'results' ? 'done' : role === 'headset' ? 'handoff' : 'live'), ORDER = ['handoff', 'ready', 'live', 'recap', 'finale', 'done'];
for (let guard = 0; state.turns.phase !== wanted && guard < 2e6; guard++) {
  if (state.turns.phase === 'ready' && ORDER.indexOf(wanted) > 1) selects++;
  // Past the first turn only when the finale or the results are asked for.
  if (state.turns.phase === 'recap' && wanted === 'recap' || state.turns.phase === 'done') break;
  step();
}
if (query.has('stage')) for (let guard = 0; state.turns.phase === 'live' && state.stage !== query.get('stage') && guard < 1e5; guard++) step();
for (let i = 0, n = number('t', 0) * 60; i < n; i++) step();
rolling = false;
const frozen = query.has('hold'), skipped = clock - began, wall = performance.now();
const now = () => frozen ? clock : began + skipped + (performance.now() - wall);

function Sandbox() {
  const [snapshot, setSnapshot] = useState<{ view: View; time: number }>(() => ({ view: wire(), time: clock })), [ready, setReady] = useState(false), abort = useMemo(() => new AbortController(), []);
  useEffect(() => {
    if (frozen) return;
    const timer = setInterval(() => { for (let guard = 0; clock < now() && guard < 30; guard++) step(); setSnapshot({ view: wire(), time: clock }); }, 33);
    return () => clearInterval(timer);
  }, []);
  const sendAction = async (action: unknown) => { try { rules.applyAction(state, me!, rules.parseAction(action), clock); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } };
  if (role === 'results') { const Results = client.ResultsView!; return <main className="kp-shell" data-ready="1"><div className="kp-panel kp-round-results"><Results outcome={rules.outcome(state)} publicView={snapshot.view} playerId={query.has('seat') ? players[seat + 1].id : null} isHost={!query.has('seat')}/></div></main>; }
  const Scene = client.SceneView!, viewRole = role === 'tv' ? 'display' as const : 'controller' as const, phone = role === 'phone';
  return <main className={phone ? 'kp-shell kp-shell-phone kp-shell-playing' : undefined} data-ready={ready || undefined}>
    {phone && <header className="kp-header"><div className="kp-header-actions"><span className="kp-session-pill">{players[seat + 1]?.name} <b className="kp-numeral">SANDBX</b></span><button className="kp-btn kp-btn-ghost kp-btn-sm"><span>Settings</span></button></div></header>}
    <div className={`kp-scene-stage kp-scene-stage-${viewRole}`} style={phone ? undefined : { height: '100dvh', borderRadius: 0 }}>
      <div className="kp-scene-surface"><Scene roundId="round" phase="playing" settings={settings} playerId={me} viewRole={viewRole} isHost={!me} connected privateView={null} releaseInput={() => { if (me) inputs.set(me, rules.neutralInput()); }} sendAction={sendAction}
        setInput={input => { if (me) inputs.set(me, rules.parseInput(JSON.parse(JSON.stringify(input)))); }} players={players} publicView={snapshot.view} snapshotTime={snapshot.time} signal={abort.signal} serverNowMs={now} onReady={() => setReady(true)} onError={error => { console.error(error); document.title = `scene error: ${error}`; }}/></div>
    </div></main>;
}
// No StrictMode: its double mount would lose the WebGL context of the canvas the scene has just claimed.
createRoot(document.getElementById('root')!).render(<Sandbox/>);
