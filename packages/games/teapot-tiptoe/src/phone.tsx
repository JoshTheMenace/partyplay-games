/** A person's phone: the hider's third-person view of their mouse (or the map), stick, Disguise and Squeak; a ghost's Haunt once caught; and what to do while someone else has the turn. */
import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ArcadeButton, Panel, SteerPad, StatusNotice, type GameViewProps, type StickValue } from '../../../party-ui/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { HOUSES, guideHeading, guideTo } from './houses';
import { KIND_NAMES, RULES, gazeOf, padCount, players, readCrumbs, readMice, readProps, readTune, turnStick, type Action, type Held, type MouseView, type Own, type View } from './model';
import { Shade, paintMap } from './map';
import { RULE_BLURBS, RULE_NAMES, Standings, clock, headline, news } from './hud';
import type { Feed } from './phone3d';

// three.js reaches a phone only when it hides, and only where it will draw.
const Third = lazy(() => import('./phone3d'));
type Props = GameViewProps<Held, Action, View, Own | null>;
declare global { interface Window { __teapotTiptoePhone?: { readonly mouse: MouseView | null; readonly me: Own['me']; readonly mice: MouseView[]; readonly crumbs: { x: number; z: number; gold: boolean }[]; readonly props: { x: number; z: number; kind: number; haunted: boolean }[]; readonly yaw: number; readonly flat: boolean } } }
const WATCH = [['Hidden', 'The giant cannot see you. Run!'], ['In sight', 'Tiptoe. Keep clear of the light.'], ['Eye close', 'Get ready to freeze.'], ['Freeze!', 'You are being watched.']] as const;

/** A tap that works while the other thumb holds the stick: browsers only send `click` for the first finger down, so touch and mouse act on pointer-down and `click` is left to the keyboard. */
const tap = (act: () => void) => ({ onPointerDown: (event: PointerEvent<HTMLButtonElement>) => { if (event.button) return; event.preventDefault(); act(); }, onClick: (event: MouseEvent<HTMLButtonElement>) => { if (event.detail === 0) act(); } });
/** Browsers refuse to vibrate before the first touch, and say so in the console. */
const buzz = (pattern: number | number[]) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern); };
const webgl = () => typeof WebGL2RenderingContext !== 'undefined';
const saved = () => { try { return localStorage.getItem('teapot.view') === 'map'; } catch { return false; } };
const short = (kind: number) => KIND_NAMES[kind]?.replace('stack of ', '') ?? 'prop';

/** The house from above: the corner map of the 3D view, or the whole view. Repainted on animation frames; `own` works out the shadows itself when no 3D view is doing it. */
function Chart({ feed, shade, mini, yaw }: { feed(): Feed; shade: Shade; mini: boolean; yaw?: { readonly current: number } }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let frame = 0, next = 0;
    const paint = (time = 0) => {
      frame = requestAnimationFrame(paint); if (!canvas.current || time < next - 1) return;
      next = Math.max(time, next) + (mini ? 50 : 1000 / 30);
      const { view, own, props, nowMs, path } = feed(), me = own.me, house = HOUSES[view.house] ?? HOUSES[0], pose = view.sub === 'hunt' && view.phase === 'live' && view.pose ? unpackPose(view.pose) : null, head = pose?.worn ? pose.head : null, colors: string[] = [];
      view.cast.forEach((person, i) => { const slot = view.tally[i * 4 + 3] ?? -1; if (slot >= 0) colors[slot] = person.color; });
      if (head && !mini) shade.step(house, head, 14);
      paintMap(canvas.current, { house, head, gaze: gazeOf(readTune(view.tune)), torch: view.rule === 1, props: readProps(props), mice: readMice(own.mice), crumbs: readCrumbs(own.crumbs), me: me?.slot ?? -1, done: (view.sub === 'hide' ? me?.scouted : me?.done) ?? 0, path, colors, watched: me?.watch === 3 && !me.caught, nowMs, mini, yaw: yaw?.current }, shade);
    };
    paint(); return () => cancelAnimationFrame(frame);
  }, [feed, shade, mini, yaw]);
  return <canvas ref={canvas} className={mini ? 'tt-mini' : 'tt-map'} role="img" aria-label="The house from above. Dark patches are hidden from the seeker; the pale pool is where they are looking."/>;
}

function Hider({ publicView: view, privateView, setInput, releaseInput, sendAction }: Props) {
  const own = privateView!, me = own.me!, house = HOUSES[view.house] ?? HOUSES[0], [note, setNote] = useState<string | null>(null), busy = useRef(false), seen = useRef({ quiet: 0, points: me.points, exposed: false, caught: false, watch: 0, quake: false, fx: view.fx.at(-1)?.n ?? 0 });
  // The 3D view where the phone can draw it and the player has not chosen the map.
  const [flat, setFlat] = useState(() => saved() || !webgl()), [broken, setBroken] = useState(!webgl()), map = flat || broken;
  const live = useRef<Feed>({ view, own, props: own.props ?? [], path: [], nowMs: 0 }), feed = useRef(() => { live.current.nowMs = performance.now(); return live.current; }).current, keep = useRef<Shade>(null!); keep.current ??= new Shade();
  // Props come about once a second (they hardly move): keep the last.
  Object.assign(live.current, { view, own, ...(own.props ? { props: own.props } : {}) });
  // Both the mini-map and the mouse's camera use the same path. A disguised mouse cannot fit under tables.
  const goal = view.sub === 'hide' && padCount(me.scouted) < 2 ? me.scouted : me.carry ? null : undefined;
  const guide = useRef<{ goal?: number | null; x: number; z: number; heading: number }>({ x: 0, z: 0, heading: 0 });
  if (goal === undefined || me.kind >= 0 || me.caught) { live.current.path = []; guide.current.goal = undefined; }
  else {
    const mine = readMice(own.mice).find(item => item.slot === me.slot);
    if (mine && (goal !== guide.current.goal || Math.hypot(mine.x - guide.current.x, mine.z - guide.current.z) > .04)) {
      live.current.path = guideTo(house, mine.x, mine.z, goal);
      guide.current = { goal, x: mine.x, z: mine.z, heading: guideHeading(house, mine.x, mine.z, live.current.path) };
    }
  }
  // The stick is relative to the camera: up the screen is away from it. The held input is the push turned into the house's frame, sent again when the camera turns under a held stick.
  const paused = view.phase === 'paused';
  // Start behind this mouse. Turning the camera is up to the player from here on.
  const [facing] = useState(() => readMice(own.mice).find(item => item.slot === me.slot)?.heading ?? Math.PI);
  const yaw = useRef(facing - Math.PI), pitch = useRef(34 * Math.PI / 180), stick = useRef<StickValue>({ x: 0, y: 0 }), sentYaw = useRef(0);
  const arrow = useRef<SVGSVGElement>(null);
  const bearing = () => `rotate(${Math.PI - guide.current.heading + (map ? 0 : yaw.current)}rad)`;
  const push = () => { const { x, y } = stick.current, turn = map ? 0 : yaw.current; sentYaw.current = turn; if (x || y) setInput(turnStick(stick.current, turn)); else releaseInput?.(); };
  const latest = useRef(push); latest.current = push;
  useEffect(() => {
    const stop = () => { if (stick.current.x || stick.current.y) { stick.current = { x: 0, y: 0 }; latest.current(); } };
    const timer = setInterval(() => {
      if (!map && arrow.current) arrow.current.style.transform = bearing();
      if (!map && (stick.current.x || stick.current.y) && Math.abs(yaw.current - sentYaw.current) > .03) latest.current();
    }, 80);
    window.addEventListener('blur', stop); window.addEventListener('orientationchange', stop); document.addEventListener('visibilitychange', stop);
    return () => { clearInterval(timer); stop(); window.removeEventListener('blur', stop); window.removeEventListener('orientationchange', stop); document.removeEventListener('visibilitychange', stop); };
  }, [map]);
  useEffect(() => { if (!note) return; const timer = setTimeout(() => setNote(null), 1800); return () => clearTimeout(timer); }, [note]);
  useEffect(() => {
    // Read-only peek for QA scripts and the demo driver: what this phone's own private view holds (its mouse, the mice, the crumbs and the props), and which way its camera faces.
    const peek = { get mouse() { const { own } = live.current; return readMice(own.mice).find(mouse => mouse.slot === own.me?.slot) ?? null; }, get me() { return live.current.own.me; }, get mice() { return readMice(live.current.own.mice); }, get crumbs() { return readCrumbs(live.current.own.crumbs); }, get props() { return readProps(live.current.props); }, get yaw() { return yaw.current; }, get flat() { return map; } };
    window.__teapotTiptoePhone = peek; return () => { if (window.__teapotTiptoePhone === peek) delete window.__teapotTiptoePhone; };
  }, [map]);
  // Feedback the thumbs can feel: a buzz when the gaze lands or a Shake is coming, a longer one when spotted or caught, a note when points arrive or something worth chasing turns up.
  const quake = view.quake > 0 && !me.caught, last = view.fx.at(-1);
  useEffect(() => {
    const was = seen.current, exposed = me.exposed > 0, fresh = view.fx.filter(item => item.n > was.fx), gold = fresh.find(item => item.t === 'gold'), fooled = fresh.find(item => item.t === 'fool' && item.slot === me.slot);
    if (me.quiet && !was.quiet) { setNote('Velvet paws earned!'); buzz([45, 50, 45]); }
    else if (!me.quiet && was.quiet && !me.caught) setNote('Quiet time up');
    else if (fooled) setNote(`Fooled them! +${RULES.points.fool}`); else if (me.points > was.points) setNote(`+${me.points - was.points}`); else if (gold) setNote(news(view, gold));
    if (me.caught && !was.caught) buzz([120, 60, 240]); else if (quake && !was.quake) buzz([200, 60, 200]); else if (exposed && !was.exposed) buzz([60, 40, 60]); else if (me.watch === 3 && was.watch < 3) buzz(40);
    seen.current = { quiet: me.quiet, points: me.points, exposed, caught: me.caught, watch: me.watch, quake, fx: last?.n ?? was.fx };
  }, [!!me.quiet, me.points, me.exposed > 0, me.caught, me.watch, quake, last?.n]);
  // A long name wraps the platform's bar onto a second row: the view starts under all of it, so Settings stays in reach.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { const bar = document.querySelector('.kp-header'); if (!bar) return; const fit = () => root.current?.style.setProperty('--tt-top', `${Math.max(64, Math.ceil(bar.getBoundingClientRect().bottom))}px`), watch = new ResizeObserver(fit); watch.observe(bar); fit(); return () => watch.disconnect(); }, []);
  const act = async (action: Action) => {
    if (paused || busy.current) return; busy.current = true;
    try { const result = await sendAction(action); if (!result.accepted) setNote(result.reason ?? 'Not now.'); } catch { setNote('Not sent. Try again.'); } finally { busy.current = false; }
  };
  const choose = () => { const next = !flat; setFlat(next); try { localStorage.setItem('teapot.view', next ? 'map' : '3d'); } catch { /* Storage unavailable. */ } };
  const hiding = view.sub === 'hide', exposed = me.exposed > 0, ghost = me.caught, level = ghost ? 'ghost' : quake ? 'quake' : exposed ? 'spotted' : hiding ? 'hide' : `watch${me.watch}`, disguised = me.kind >= 0, pranks = house.gadgets.filter((_, i) => me.done >> i & 1).length;
  const visited = padCount(me.scouted), practice = me.quiet ? (disguised ? 'Find a spot where your disguise belongs.' : 'A table hides a mouse. Or try a disguise.') : visited === 2 ? 'Try a disguise to earn 5s of quiet running.' : disguised ? 'Drop your disguise to see the route to a pad.' : me.tried ? 'Follow the dots to the purple pads.' : 'Follow dots to two purple pads. Try a disguise.';
  const [title, hint] = paused ? ['Paused', 'The glasses came off. The clock waits.']
    : ghost ? me.ride > 0 ? ['Haunting!', `Slide it about. If the giant pokes it, that is +${RULES.points.fool}.`] : ['You’re a ghost', me.haunt >= 0 ? `Haunt the ${short(me.haunt)}: slide it and fool the giant.` : 'Float through the walls to a prop and haunt it.']
    : quake ? ['Shake! Freeze!', 'Anything still moving when it lands is shown up.'] : exposed ? ['Spotted! Run!', 'No disguise until it wears off.']
    : hiding ? [`Hide! ${Math.ceil(view.hide / 1000)}`, view.hide < 7000 ? 'Find a hiding spot. The sheet is coming off!' : practice]
    : me.carry && me.watch < 2 ? [WATCH[me.watch][0], disguised ? 'Drop the disguise to see your way home.' : 'Follow the dots to a mouse hole.'] : WATCH[me.watch];
  return <div ref={root} className="tt-phone" data-level={level} data-flat={map || undefined}>
    <div className="tt-view">
      {map ? <Chart feed={feed} shade={keep.current} mini={false}/> : <Suspense fallback={<Chart feed={feed} shade={keep.current} mini={false}/>}><Third feed={feed} yaw={yaw} pitch={pitch} stick={stick} shade={keep.current} onFail={() => setBroken(true)}/></Suspense>}
      {!map && <Chart feed={feed} shade={keep.current} mini yaw={yaw}/>}
      {!ghost && me.heat > 0 && <i className="tt-heat" style={{ width: `${me.heat}%` }} aria-hidden="true"/>}
      {note && <p className="tt-note" role="status">{note}</p>}
    </div>
    <p className="tt-status" role="status"><strong>{title}</strong><span>{hint}</span></p>
    {!broken && <button type="button" className="tt-toggle" {...tap(choose)}>{flat ? '3D view' : 'Map view'}</button>}
    <div className="tt-left">
      <SteerPad disabled={paused} label={ghost ? 'Float' : 'Scurry'} onChange={value => { stick.current = value; push(); }}/>
      {!!live.current.path.length && !paused && !quake && (hiding ? view.hide >= 7000 : me.watch < 2) &&
        <svg ref={arrow} aria-hidden="true" className="tt-guide" style={{ transform: bearing() }} viewBox="0 0 100 100">
          <path d="M37 17 50 5 63 17 50 13Z" fill="#fff77a" stroke="#181330" strokeWidth="2.5" strokeLinejoin="round"/>
        </svg>}
    </div>
    <div className="tt-right">
      <p className="tt-score kp-numeral"><b>{me.points}</b> pts · {hiding ? 'hide' : clock(view.left)}{me.quiet > 0 && !hiding && <em> · Quiet {Math.ceil(me.quiet / 1000)}s</em>}{me.carry > 0 && !ghost && <em> · {me.carry === 2 ? 'golden crumb!' : 'crumb!'}</em>}{pranks > 0 && !me.quiet && !me.carry && <span> · {pranks}/{house.gadgets.length} gadgets</span>}</p>
      {/* While the mice hide, the wearer's warm-up is their threat: every Shake earned is one more to freeze for. */}
      <p className="tt-pace" data-run={me.dusty && !ghost || undefined}>{ghost ? 'Ghosts pass through walls' : hiding ? `The giant has ${view.shakes} ${view.shakes === 1 ? 'Shake' : 'Shakes'} ready` : me.quiet ? 'No dust or swinging doors' : me.dusty ? 'Running leaves a trail' : disguised ? 'Sliding in disguise' : 'Push gently to tiptoe'}</p>
      {hiding ? <div className="tt-prep" data-ready={!!me.quiet || undefined}>
        <strong>Velvet paws {me.quiet ? '✓' : `· ${visited + Number(me.tried)}/3`}</strong>
        <span>{me.quiet ? '5s of quiet running' : `Pads ${visited}/2 · Disguise ${me.tried ? '✓' : '0/1'}`}</span>
      </div> : <ArcadeButton className="tt-squeak" tone="grape" disabled={paused || me.squeak > 0} {...tap(() => void act({ t: 'squeak', turn: view.turn }))}>{me.squeak > 0 ? `Squeak ${Math.ceil(me.squeak / 1000)}` : ghost ? 'Squeak (decoy)' : `Squeak +${RULES.points.squeak[me.watch === 3 ? 2 : me.watch ? 1 : 0]}`}</ArcadeButton>}
      {ghost ? <ArcadeButton className="tt-disguise" size="lg" tone="sky" disabled={paused || hiding || me.ride > 0 || me.rest > 0 || me.haunt < 0} {...tap(() => void act({ t: 'haunt', turn: view.turn }))}>{me.ride > 0 ? `Sliding ${Math.ceil(me.ride / 1000)}` : me.rest > 0 ? `Rest ${Math.ceil(me.rest / 1000)}` : me.haunt >= 0 ? `Haunt the ${short(me.haunt)}` : 'Find a prop'}</ArcadeButton>
        : <ArcadeButton className="tt-disguise" size="lg" tone={disguised ? 'coral' : 'lime'} disabled={paused || !disguised && (exposed || me.table)} aria-pressed={disguised} {...tap(() => void act({ t: 'disguise', turn: view.turn, on: !disguised }))}>{disguised ? `Drop the ${short(me.kind)}` : me.table ? 'No room here' : 'Disguise'}</ArcadeButton>}
    </div>
  </div>;
}

export function Phone(props: Props) {
  const { publicView: view, privateView: own, playerId, sendAction } = props, people = players(view), name = (id: string | null) => people.find(person => person.id === id)?.name ?? 'Someone', [error, setError] = useState<string | null>(null), house = HOUSES[view.house] ?? HOUSES[0];
  // Fetch the 3D view while waiting to hide, so the turn does not open on the map.
  useEffect(() => { if (own?.role === 'hide' && !saved() && webgl()) void import('./phone3d').catch(() => {}); }, [own?.role]);
  useEffect(() => setError(null), [view.turn, view.phase]);
  // The glasses' own page: everything the wearer needs is drawn in the scene.
  if (playerId === view.headset || !own) return null;
  if (own.me && (view.sub === 'hide' || view.sub === 'hunt')) return <Hider {...props}/>;
  const seeking = own.role === 'seek', waiting = view.phase === 'handoff' || view.phase === 'ready', send = (t: 'start' | 'pass') => void sendAction({ t, turn: view.turn }).then(result => setError(result.accepted ? null : result.reason ?? 'Not yet.'), () => setError('Not sent. Try again.'));
  return <Panel className="tt-wait">
    <p className="kp-eyebrow">{house.name}{view.rule > 0 && ` · ${RULE_NAMES[view.rule]}`} · turn {view.nth} of {view.of}</p>
    {view.phase === 'finale' || view.phase === 'done' ? <><h1>Final standings</h1><p>{headline(view)[1]}</p><Standings view={view} me={playerId}/></>
      : view.sub === 'over' ? <><h1>{seeking ? 'Glasses off!' : 'Turn over'}</h1>{view.next && <p>{view.next === playerId ? <b>You wear the glasses next.</b> : <><b>{name(view.next)}</b> wears the glasses next.</>}</p>}<Standings view={view} me={playerId}/></>
      : seeking ? <><h1>{view.phase === 'handoff' ? 'You’re the seeker!' : view.sub === 'wait' ? 'Pinch Start' : view.phase === 'paused' ? 'Paused' : `Seeking · ${clock(view.left)}`}</h1>
        <p>{view.phase === 'handoff' ? `Sit down, put on the glasses, look at the floor and pinch to put ${house.name} there.` : view.sub === 'wait' ? 'Start is under the sign past the house. If the pinch is not picked up, start from here.' : view.phase === 'paused' ? 'Put the glasses back on to carry on.' : 'Your phone has nothing to tell you. Use your eyes.'}</p>
        {view.phase === 'ready' && <ArcadeButton size="xl" tone="lime" onClick={() => send('start')}>Start the hunt</ArcadeButton>}
        {waiting && <ArcadeButton tone="ghost" onClick={() => send('pass')}>Not this time: pass the glasses on</ArcadeButton>}</>
      : own.role === 'hide' ? <><h1>Get ready to hide</h1><p><b>{name(view.wearer)}</b> is putting on the glasses. Once they start you have {view.hides} seconds before they can see {house.name}.</p>
        <p className="kp-muted">{view.rule > 0 && <b>{RULE_NAMES[view.rule]}: {RULE_BLURBS[view.rule]} </b>}Use the stick to run. Drag the room to look around. Visit two purple pads and try a disguise for five quiet seconds. Carry crumbs home and freeze in the light. Caught? You come back as a ghost.</p>
        {waiting && <details className="tt-pass"><summary>{name(view.wearer)} is not coming?</summary><ArcadeButton tone="ghost" onClick={() => send('pass')}>Skip this turn with the glasses</ArcadeButton></details>}</>
      : <><h1>Watching this one</h1><p>You joined after the game began. Follow the TV; you are in from the next game.</p></>}
    {error && <StatusNotice tone="error">{error}</StatusNotice>}
  </Panel>;
}
