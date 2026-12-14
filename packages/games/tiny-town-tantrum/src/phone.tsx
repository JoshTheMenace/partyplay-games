/** The driver’s thumb controls and dashboard sit over their chase camera. */
import { BatteryCharging, ChevronsRight, Crown, Navigation, Route, Shield, Star, Zap } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArcadeButton, HoldButton, SteerPad, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { useSlowed } from '../../../party-xr/src/react';
import { unpackPose } from '../../../party-xr/src/pose';
import { Meter, Name, Scores, standings } from './hud';
import { CAR, CHUTE, DISTRICTS, DIZZY, DRIVE, FLAT, FLY, HELD, PLANS, PROTECTED, SHOPS, clockText, threatened, waypoint, type Action, type CarWire, type Held, type View } from './model';
import { bearing, chase } from './chase';

type Props = GameViewProps<Held, Action, View, null>;
declare global { interface Window { /** A read-only view for the QA driver. */ __tttPhone?: { id: string; yaw: number; camera: typeof chase; view: View } } }

function NavigationCue({ view, car, color }: { view: View; car: CarWire; color: string }) {
  const x = car[0] / 1000, z = car[1] / 1000, cargo = !!(car[5] & 1);
  const goal = waypoint(view, x, z, cargo);
  return <div className="ttt-guide">
    <div className="ttt-direction" data-loaded={cargo} aria-label={cargo ? 'Direction to the ray' : 'Direction to the closest shop'}>
      <Navigation aria-hidden fill="currentColor" style={{ transform: `rotate(${bearing(goal.x - x, goal.z - z, chase.yaw) - Math.PI / 4}rad)` }}/>
      {cargo ? <Zap aria-hidden/> : <BatteryCharging aria-hidden/>}
    </div>
    <svg viewBox="-550 -360 1100 720" className="ttt-map" role="img" aria-label="Town map with your position, battery shops, shortcuts and the central ray">
      {PLANS[view.district].map((lot, i) => {
        const shop = SHOPS.indexOf(i), star = view.star === shop, stock = shop >= 0 && !!view.stock[shop] && !view.flat[i];
        return <g transform={`translate(${lot.x * 1000} ${lot.z * 1000})`} key={i}>
          <rect x="-60" y="-60" width="120" height="120" rx="21" fill={stock ? 'var(--kp-sun)' : shop >= 0 ? '#a67439' : lot.kind === 'plaza' ? 'var(--kp-sky)' : lot.kind === 'park' ? DISTRICTS[view.district].ink : 'var(--secondary)'}/>
          {star && stock && <path d="M0 -50 15 -16 52 -15 24 11 32 48 0 30 -32 48 -24 11 -52 -15 -15 -16Z" fill="var(--kp-ink)"/>}
        </g>;
      })}
      {view.mark && <circle cx={view.mark[0]} cy={view.mark[1]} r="81" fill="var(--kp-coral)"/>}
      <circle cx={car[0]} cy={car[1]} r="37" fill={color} stroke="var(--kp-cream)" strokeWidth="19"/>
      <path d="M-28 0 0 -43 28 0Z" fill="var(--kp-cream)" transform={`translate(${car[0]} ${car[1]}) rotate(${-chase.yaw * 180 / Math.PI}) translate(0 -61)`}/>
    </svg>
  </div>;
}

export function Phone(props: Props) {
  const { playerId, publicView, connected = true } = props, view = useSlowed(publicView, 80);
  const me = view.drivers.indexOf(playerId ?? ''), car = view.cars[me], state = car?.[4] ?? DRIVE, flags = car?.[5] ?? 0;
  const live = view.phase === 'live' && connected, driving = !!car && live, giant = view.wearer === playerId;
  const controls = useRef({ x: 0, y: 0, b: 0, route: false, sent: '' }), latest = useRef(props);
  const [error, setError] = useState(''), [pending, setPending] = useState<Action['kind'] | null>(null);
  const protectedNow = !!(flags & PROTECTED), canShield = driving && state === DRIVE && !protectedNow && !car[7] && !pending;
  latest.current = props;
  useEffect(() => {
    if (!playerId || playerId === view.headsetId) return;
    const hook = { id: playerId, get yaw() { return chase.yaw; }, get camera() { return { ...chase }; }, get view() { return latest.current.publicView; } };
    window.__tttPhone = hook;
    return () => { if (window.__tttPhone === hook) delete window.__tttPhone; };
  }, [playerId, view.headsetId]);
  useEffect(() => { setError(''); setPending(null); }, [view.phase, view.turn]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(''), 2800); return () => clearTimeout(timer);
  }, [error]);
  const act = async (kind: Action['kind']) => {
    if (!connected || pending) return;
    setPending(kind);
    try {
      const result = await props.sendAction({ kind, turn: view.turn });
      if (latest.current.publicView.turn === view.turn) setError(result.accepted ? '' : result.reason ?? 'Try again.');
    } finally { setPending(null); }
  };

  // Reproject a held stick as the camera turns. Press, release and cancellation publish immediately.
  const send = () => {
    if (!driving || latest.current.publicView.phase !== 'live') return;
    const { x, y, b, route } = controls.current, cos = Math.cos(chase.yaw), sin = Math.sin(chase.yaw);
    const held: Held = { k: 'd', x: Math.round((cos * x + sin * y) * 100), z: Math.round((cos * y - sin * x) * 100), b, route };
    const key = JSON.stringify(held);
    if (key !== controls.current.sent) { controls.current.sent = key; latest.current.setInput(held); }
  };
  const boost = () => {
    if (!driving || state !== HELD && (state !== DRIVE || car[6] > 0)) return;
    controls.current.b = controls.current.b + 1 & 255; send();
  };
  useEffect(() => { controls.current.b = 0; }, [connected, view.turn]);
  useEffect(() => {
    if (!driving) return;
    const timer = setInterval(send, 50); send();
    return () => {
      clearInterval(timer); Object.assign(controls.current, { x: 0, y: 0, route: false, sent: '' });
      latest.current.releaseInput?.();
    };
  }, [driving, view.turn]);
  useEffect(() => {
    if (!driving) return;
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'Space' && (!(event.target instanceof HTMLButtonElement) || event.target.classList.contains('kp-steer-pad'))) { event.preventDefault(); boost(); }
      if (event.code === 'KeyQ' && canShield) void act('shield');
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  if (playerId === view.headsetId) return null;
  const district = DISTRICTS[view.district], name = (id: string | null) => view.roster.find(seat => seat.id === id)?.name ?? 'Someone';
  const mine = view.roster.findIndex(seat => seat.id === playerId), color = view.roster[mine]?.color, waited = props.serverNowMs() - view.phaseAt >= 12000;
  const feedback = error && <StatusNotice tone="error">{error}</StatusNotice>;
  if (view.phase === 'handoff' || view.phase === 'ready') return <div className="ttt-phone" data-phase={view.phase}><div className="ttt-sheet">
    <p className="kp-eyebrow">{district.name} · Turn {view.index + 1} of {view.turns}</p>
    {giant ? <><h1>You’re the giant!</h1>
      <p>Clear your reach. Put on the glasses and stay still. Pat or pinch in open air. Stop three zaps to win.</p>
      <div className="kp-row"><ArcadeButton tone="lime" disabled={!connected || !!pending || view.phase !== 'ready'} onClick={() => void act('start')}>{view.phase === 'ready' ? 'Start my turn' : 'Glasses off'}</ArcadeButton>
        <ArcadeButton tone="ghost" disabled={!connected || !!pending} onClick={() => void act('skip')}>Skip my turn</ArcadeButton></div></>
    : <><h1><b className="ttt-swatch" style={{ background: color }}/> You drive!</h1>
      <p>Get a battery at a yellow shop and bring it to the center ray. A star counts twice.</p>
      <p className="ttt-tip"><Route aria-hidden/>Steer or hold Route. Shield when a shadow falls.</p>
      <p className="ttt-tip"><Star aria-hidden/>{district.rule}.</p>
      <p className="ttt-hint">Giant <Name name={name(view.wearer)}/></p>
      {waited && <ArcadeButton tone="ghost" disabled={!connected || !!pending} onClick={() => void act('skip')}>Skip this giant</ArcadeButton>}</>}
    {feedback}</div></div>;
  if (view.phase === 'recap') return <div className="ttt-phone" data-phase="recap"><div className="ttt-sheet" data-won={view.won}>
    <p className="kp-eyebrow">{view.won === 'town' ? 'The town wins' : 'The giant wins'}</p>
    <h1>{giant === (view.won === 'giant') ? 'You won the turn!' : view.won === 'town' ? 'Tickled!' : 'Time’s up!'}</h1>
    <p className="ttt-gain kp-numeral">+{view.gains?.[mine] ?? 0}</p><p>{view.scores[mine]} points total</p>
    <p className="ttt-next">{!view.next ? 'Final scores coming up' : view.next === playerId ? 'You’re the next giant!' : <>Next giant <Name name={name(view.next)}/></>}</p>
  </div></div>;
  if (view.phase === 'finale' || view.phase === 'done') {
    const rows = standings(view), self = rows.find(row => row.id === playerId);
    return <div className="ttt-phone" data-phase="finale"><div className="ttt-sheet">
      <p className="kp-eyebrow">Final standings</p><h1>#{self?.rank} · {self?.score} points</h1>
      {view.phase === 'finale' && <ArcadeButton tone="lime" disabled={!connected || !!pending} onClick={() => void act('again')}>Play again</ArcadeButton>}
      {feedback}<div className="ttt-gallery" tabIndex={0}><Scores rows={rows} playerId={playerId}/></div>
    </div></div>;
  }
  if (!car || !live) return <div className="ttt-phone" data-phase={view.phase}>
    <div className="ttt-toast">{giant && <Crown aria-hidden/>}{!connected ? 'Reconnecting…' : view.phase === 'paused' ? 'Paused · Put the glasses back on' : 'You’re the giant. Keep the glasses on!'}</div>
  </div>;
  const carrying = !!(flags & 1), starred = !!(flags & 32), stared = !!(flags & 8);
  const danger = threatened(view, car, view.pose ? unpackPose(view.pose).palms : undefined);
  const earned = view.events.slice().reverse().find(e => e.by === playerId && (e.k === 'deliver' || e.k === 'double' || e.k === 'block'));
  const stocked = SHOPS.some((lot, shop) => view.stock[shop] && !view.flat[lot]);
  const goal = state === FLAT ? 'Squashed! Back soon' : state === HELD ? 'Caught! Tap Wriggle' : state === FLY ? 'Airborne!' : state === CHUTE ? 'Floating home' : state === DIZZY ? 'Dizzy…'
    : danger ? car[7] ? 'Hand! Dodge!' : 'Hand! Shield now!' : flags & 4 ? 'Repairing the shop' : stared ? 'Spotted! Boost!' : starred ? 'Star to ray · ×2' : carrying ? 'Drive to the ray' : stocked ? 'Find a yellow shop' : 'Shops restocking';
  const wriggle = state === HELD, boostWait = car[6], shieldWait = car[7];
  return <div className="ttt-phone" data-phase={view.phase} data-state={state} data-stared={stared}>
    <div className="ttt-top">
      <p className="ttt-goal" data-carry={carrying} data-alarm={state === FLAT || wriggle || stared || danger}>{goal}</p>
      <output className="ttt-time kp-numeral" data-low={view.remainingMs <= 10000}>{clockText(view.remainingMs)}</output>
      <Meter view={view}/><span className="ttt-personal"><b className="ttt-swatch" style={{ background: color }}/>{view.scores[mine]} pts</span>
      <NavigationCue view={view} car={car} color={color}/>
      {earned && <span className="ttt-earned" key={earned.n}>{earned.k === 'block' ? 'Saved +8' : earned.k === 'double' ? 'Star +30' : 'Run +20'}</span>}
    </div>
    {error && <div className="ttt-toast">{feedback}</div>}
    <div className="ttt-controls">
      <div><HoldButton label="Hold Route to drive" onChange={held => { controls.current.route = held; send(); }}><Route aria-hidden/> Hold Route</HoldButton>
        <SteerPad label="Steer" onChange={value => { Object.assign(controls.current, value); send(); }}/>
      </div>
      <div><ArcadeButton type="button" tone="sky" className="ttt-shield" data-on={protectedNow} data-danger={danger} disabled={!canShield}
        onPointerDown={event => { if (event.button === 0 && canShield) { event.preventDefault(); void act('shield'); } }}
        onClick={event => { if (!event.detail) void act('shield'); }}>
        <Shield aria-hidden/>{protectedNow ? 'Safe' : shieldWait ? `${Math.ceil(shieldWait / 10)}s` : 'Shield'}
      </ArcadeButton>
      <button type="button" className="ttt-boost" data-wriggle={wriggle} disabled={!wriggle && (state !== DRIVE || !!boostWait)}
        style={{ '--ready': `${wriggle ? 100 : 100 - boostWait * 10000 / CAR.boostEveryMs}%` } as CSSProperties}
        onPointerDown={event => { if (event.button === 0) { event.preventDefault(); boost(); } }} onClick={event => { if (!event.detail) boost(); }}>
        {wriggle ? 'Wriggle!' : <><ChevronsRight aria-hidden/>{boostWait ? `${Math.ceil(boostWait / 10)}s` : 'Boost'}</>}
      </button></div>
    </div>
  </div>;
}
