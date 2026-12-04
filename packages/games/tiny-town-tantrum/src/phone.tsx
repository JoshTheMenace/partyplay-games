/**
 * A phone's controls over its own third-person view: a stick that steers relative to the camera, one big button (boost, or
 * wriggle while the giant holds you), what to do next, and the cards between turns. The glasses' seat draws nothing here.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArcadeButton, SteerPad, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { useSlowed } from '../../../party-xr/src/react';
import { Meter, standings } from './hud';
import { CAR, CHUTE, DIZZY, FLAT, FLY, HELD, RAY, SHOPS, clockText, type Action, type Held, type View } from './model';
import { chase } from './chase';

type Props = GameViewProps<Held, Action, View, null>;
declare global { interface Window { /** For QA scripts and the demo: what this phone knows, so a script can steer its stick like a person. */ __tttPhone?: { id: string; yaw: number; view: View } } }
export function Phone({ publicView, playerId, setInput, sendAction, serverNowMs }: Props) {
  const view = useSlowed(publicView, 100), stick = useRef({ x: 0, y: 0 }), presses = useRef(0), sent = useRef(''), [error, setError] = useState<string | null>(null), [cooling, setCooling] = useState(0);
  const me = view.drivers.indexOf(playerId ?? ''), car = me >= 0 ? view.cars[me] : null, state = car?.[4] ?? 0, flags = car?.[5] ?? 0, live = view.phase === 'live', driving = !!car && live;
  // The stick is read against the camera, which keeps turning: translate it to town axes many times a second, not once a push.
  useEffect(() => {
    if (!driving) return;
    const send = () => { const { x, y } = stick.current, cos = Math.cos(chase.yaw), sin = Math.sin(chase.yaw), held: Held = { k: 'd', x: Math.round((cos * x + sin * y) * 100), z: Math.round((cos * y - sin * x) * 100), b: presses.current }, key = JSON.stringify(held); if (key !== sent.current) { sent.current = key; setInput(held); } };
    const timer = setInterval(send, 50); send();
    return () => { clearInterval(timer); sent.current = ''; };
  }, [driving, setInput]);
  const press = () => { presses.current = presses.current + 1 & 255; if (state !== HELD && serverNowMs() >= cooling) setCooling(serverNowMs() + CAR.boostEveryMs); };
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.code === 'Space' && !event.repeat && driving) { event.preventDefault(); press(); } }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });
  const act = async (kind: Action['kind']) => { const result = await sendAction({ kind, turn: view.turn }); setError(result.accepted ? null : result.reason ?? 'That did not go through.'); };
  useEffect(() => setError(null), [view.phase, view.turn]);
  if (playerId === view.headsetId) return null;
  window.__tttPhone = { id: playerId ?? '', get yaw() { return chase.yaw; }, view: publicView };

  const name = (id: string | null) => view.roster.find(seat => seat.id === id)?.name ?? 'Someone', mine = view.roster.findIndex(seat => seat.id === playerId), giant = view.wearer === playerId, color = view.roster[mine]?.color;
  const waited = serverNowMs() - view.phaseAt >= 12000, stocked = SHOPS.some((lot, shop) => view.stock[shop] && !view.flat[lot]);
  if (view.phase === 'handoff' || view.phase === 'ready') return <div className="ttt-phone" data-phase={view.phase}><div className="ttt-sheet">
    <p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p>
    {giant ? <><h1>You’re the giant!</h1><p>Put on the glasses and clear a space around you. Slam, swat and pinch the town before the Tickle Ray gets you {RAY.zaps} times.</p>
      <div className="kp-row"><ArcadeButton size="lg" tone="lime" disabled={view.phase !== 'ready'} onClick={() => void act('start')}>{view.phase === 'ready' ? 'Start my turn' : 'Waiting for the glasses…'}</ArcadeButton><ArcadeButton tone="ghost" onClick={() => void act('skip')}>Skip my turn</ArcadeButton></div></>
      : <><h1>{name(view.wearer)} is the giant</h1><p><b className="ttt-swatch" style={{ background: color }}/> You drive. Load a battery at a yellow shop, bring it to the ray in the middle. {RAY.zaps} zaps and the town wins.</p>
        <p className="ttt-hint">The stick steers the way the camera faces. Watch for shadows.</p>{waited && <ArcadeButton tone="ghost" onClick={() => void act('skip')}>Skip {name(view.wearer)}</ArcadeButton>}</>}
    {error && <StatusNotice tone="error">{error}</StatusNotice>}</div></div>;
  if (view.phase === 'recap') return <div className="ttt-phone" data-phase="recap"><div className="ttt-sheet" data-won={view.won}>
    <p className="kp-eyebrow">{view.won === 'town' ? 'The town wins the turn' : 'The tantrum wins the turn'}</p><h1>{giant === (view.won === 'giant') ? 'Nicely done!' : view.won === 'town' ? 'Tickled!' : 'Flattened!'}</h1>
    <p className="ttt-gain kp-numeral">+{view.gains?.[mine] ?? 0}</p><p>{view.tally.delivered} batteries delivered · {view.tally.squashed + view.tally.swatted + view.tally.tossed} drivers clobbered</p></div></div>;
  if (view.phase === 'finale' || view.phase === 'done') return <div className="ttt-phone" data-phase="finale"><div className="ttt-sheet">
    <p className="kp-eyebrow">Final scores</p><ol className="ttt-gains">{standings(view).filter(row => !row.bot).map(row => <li key={row.id} data-me={row.id === playerId}><b style={{ background: row.color }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol>
    {view.phase === 'finale' && <ArcadeButton size="lg" tone="lime" onClick={() => void act('again')}>Play again</ArcadeButton>}{error && <StatusNotice tone="error">{error}</StatusNotice>}</div></div>;

  const carrying = !!(flags & 1), stared = !!(flags & 8), left = Math.max(0, cooling - serverNowMs());
  const goal = !car ? 'You are the giant. Glasses on!' : state === FLAT ? 'Squashed! Popping back…' : state === HELD ? 'Caught! Mash WRIGGLE' : state === FLY ? 'Wheeee!' : state === CHUTE ? 'Parachuting back in…' : state === DIZZY ? 'Dizzy…' : flags & 4 ? 'Pumping the shop back up!' : stared ? 'The giant is staring at you! Boost!' : carrying ? 'Bring it to the ray!' : stocked ? 'Load a battery at a yellow shop' : 'Shops are restocking…';
  return <div className="ttt-phone" data-phase={view.phase} data-state={state} data-stared={stared}>
    <div className="ttt-top"><div><p className="ttt-goal" data-carry={carrying} data-alarm={state === FLAT || state === HELD || stared}>{carrying && <i aria-hidden="true">⚡</i>}{goal}</p><output className="ttt-time kp-numeral" data-low={view.remainingMs <= 10000}>{clockText(view.remainingMs)}</output></div><Meter view={view}/></div>
    {view.phase === 'paused' && <p className="ttt-toast">Paused: the giant took the glasses off</p>}
    {car && <div className="ttt-controls"><SteerPad label="Steer" disabled={!live} onChange={value => { stick.current = value; }}/>
      <button type="button" className="ttt-boost" data-wriggle={state === HELD} data-cooling={state !== HELD && left > 0} disabled={!live} style={{ '--ttt-cool': `${left}ms` } as CSSProperties} key={state === HELD ? 'w' : cooling} onPointerDown={event => { event.preventDefault(); press(); }}>{state === HELD ? 'Wriggle!' : 'Boost'}</button></div>}
  </div>;
}
