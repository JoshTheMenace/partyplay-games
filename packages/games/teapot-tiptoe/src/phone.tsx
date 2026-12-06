/** A person's phone: the hider's third-person view of their mouse (or the map), stick, Disguise and Squeak, and what to do while someone else has the turn. */
import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ArcadeButton, Panel, SteerPad, StatusNotice, type GameViewProps, type StickValue } from '../../../party-ui/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { GADGETS, KIND_NAMES, RULES, readCrumbs, readMice, readProps, turnStick, type Action, type Held, type MouseView, type Own, type View } from './model';
import { Shade, paintMap } from './map';
import { Standings, clock } from './hud';
import type { Feed } from './phone3d';

// three.js reaches a phone only when it hides, and only where it will draw.
const Third = lazy(() => import('./phone3d'));
type Props = GameViewProps<Held, Action, View, Own | null>;
declare global { interface Window { __teapotTiptoePhone?: { readonly mouse: MouseView | null; readonly me: Own['me']; readonly mice: MouseView[]; readonly crumbs: { x: number; z: number }[]; readonly yaw: number; readonly flat: boolean } } }
const WATCH = [['Hidden', 'The giant cannot see you. Run!'], ['In sight', 'Tiptoe. Keep clear of the light.'], ['Eye close', 'Get ready to freeze.'], ['Freeze!', 'You are being watched.']] as const;

/** A tap that works while the other thumb holds the stick: browsers only send `click` for the first finger down, so touch and mouse act on pointer-down and `click` is left to the keyboard. */
const tap = (act: () => void) => ({ onPointerDown: (event: PointerEvent<HTMLButtonElement>) => { if (event.button) return; event.preventDefault(); act(); }, onClick: (event: MouseEvent<HTMLButtonElement>) => { if (event.detail === 0) act(); } });
/** Browsers refuse to vibrate before the first touch, and say so in the console. */
const buzz = (pattern: number | number[]) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern); };
const webgl = () => { try { const canvas = document.createElement('canvas'); return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl')); } catch { return false; } };
const saved = () => { try { return localStorage.getItem('teapot.view') === 'map'; } catch { return false; } };

/** The house from above: the corner map of the 3D view, or the whole view. Repainted on animation frames; `own` works out the shadows itself when no 3D view is doing it. */
function Chart({ feed, shade, mini }: { feed(): Feed; shade: Shade; mini: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let frame = 0, count = 0;
    const paint = () => {
      frame = requestAnimationFrame(paint); if (!canvas.current || mini && count++ % 3) return;
      const { view, own, nowMs } = feed(), me = own.me, pose = view.sub === 'hunt' && view.phase === 'live' && view.pose ? unpackPose(view.pose) : null, head = pose?.worn ? pose.head : null;
      if (head && !mini) shade.step(head);
      paintMap(canvas.current, { head, props: readProps(own.props), mice: readMice(own.mice), crumbs: readCrumbs(own.crumbs), me: me?.slot ?? -1, done: me?.done ?? 0, colors: view.cast.reduce<string[]>((colors, person) => { if (person.slot >= 0) colors[person.slot] = person.color; return colors; }, []), watched: me?.watch === 3 && !me.caught, nowMs, mini }, shade);
    };
    paint(); return () => cancelAnimationFrame(frame);
  }, [feed, shade, mini]);
  return <canvas ref={canvas} className={mini ? 'tt-mini' : 'tt-map'} role="img" aria-label="The house from above. Dark patches are hidden from the seeker; the pale pool is where they are looking."/>;
}

function Hider({ publicView: view, privateView, setInput, releaseInput, sendAction }: Props) {
  const own = privateView!, me = own.me!, [note, setNote] = useState<string | null>(null), busy = useRef(false), seen = useRef({ points: me.points, exposed: false, caught: false, watch: 0 });
  // The 3D view where the phone can draw it and the player has not chosen the map.
  const [flat, setFlat] = useState(() => saved() || !webgl()), [broken, setBroken] = useState(false), map = flat || broken;
  const live = useRef<Feed>({ view, own, nowMs: 0 }), feed = useRef(() => { live.current.nowMs = performance.now(); return live.current; }).current, keep = useRef<Shade>(null!); keep.current ??= new Shade();
  Object.assign(live.current, { view, own });
  // The stick is relative to the camera: up the screen is away from it. The held input is the push turned into the house's frame, sent again when the camera turns under a held stick.
  const yaw = useRef(0), stick = useRef<StickValue>({ x: 0, y: 0 }), sentYaw = useRef(0);
  const push = () => { const { x, y } = stick.current, turn = map ? 0 : yaw.current; sentYaw.current = turn; if (x || y) setInput(turnStick(stick.current, turn)); else releaseInput?.(); };
  useEffect(() => { const timer = setInterval(() => { if ((stick.current.x || stick.current.y) && Math.abs(yaw.current - sentYaw.current) > .03) push(); }, 80); return () => clearInterval(timer); });
  useEffect(() => { if (!note) return; const timer = setTimeout(() => setNote(null), 1800); return () => clearTimeout(timer); }, [note]);
  useEffect(() => {
    // Read-only peek for QA scripts and the demo driver: what this phone's own private view holds (its mouse, the mice and the crumbs), and which way its camera faces.
    const peek = { get mouse() { const { own } = live.current; return readMice(own.mice).find(mouse => mouse.slot === own.me?.slot) ?? null; }, get me() { return live.current.own.me; }, get mice() { return readMice(live.current.own.mice); }, get crumbs() { return readCrumbs(live.current.own.crumbs); }, get yaw() { return yaw.current; }, get flat() { return map; } };
    window.__teapotTiptoePhone = peek; return () => { if (window.__teapotTiptoePhone === peek) delete window.__teapotTiptoePhone; };
  }, [map]);
  // Feedback the thumbs can feel: a buzz when the gaze lands, a longer one when spotted or caught, a note when points arrive.
  useEffect(() => {
    const was = seen.current, exposed = me.exposed > 0;
    if (me.points > was.points) setNote(`+${me.points - was.points}`);
    if (me.caught && !was.caught) buzz([120, 60, 240]); else if (exposed && !was.exposed) buzz([60, 40, 60]); else if (me.watch === 3 && was.watch < 3) buzz(40);
    seen.current = { points: me.points, exposed, caught: me.caught, watch: me.watch };
  }, [me.points, me.exposed > 0, me.caught, me.watch]);
  const act = async (action: Action) => {
    if (busy.current) return; busy.current = true;
    try { const result = await sendAction(action); if (!result.accepted) setNote(result.reason ?? 'Not now.'); } catch { setNote('Not sent. Try again.'); } finally { busy.current = false; }
  };
  const choose = () => { const next = !flat; setFlat(next); try { localStorage.setItem('teapot.view', next ? 'map' : '3d'); } catch { /* Storage unavailable. */ } };
  const hiding = view.sub === 'hide', exposed = me.exposed > 0, level = me.caught ? 'caught' : exposed ? 'spotted' : hiding ? 'hide' : `watch${me.watch}`, disguised = me.kind >= 0, pranks = GADGETS.filter((_, i) => me.done >> i & 1).length;
  const [title, hint] = me.caught ? ['Caught!', 'You are out until the next turn. Watch the TV.'] : exposed ? ['Spotted! Run!', 'No disguise until it wears off.'] : hiding ? [`Hide! ${Math.ceil(view.hide / 1000)}`, 'The seeker cannot see yet. Find a good spot: crumbs wait for the hunt.'] : view.phase === 'paused' ? ['Paused', 'The glasses came off.'] : WATCH[me.watch];
  return <div className="tt-phone" data-level={level} data-flat={map || undefined}>
    <div className="tt-view">
      {map ? <Chart feed={feed} shade={keep.current} mini={false}/> : <Suspense fallback={<Chart feed={feed} shade={keep.current} mini={false}/>}><Third feed={feed} yaw={yaw} stick={stick} shade={keep.current} onFail={() => setBroken(true)}/></Suspense>}
      {!map && <Chart feed={feed} shade={keep.current} mini/>}
      {!me.caught && me.heat > 0 && <i className="tt-heat" style={{ width: `${me.heat}%` }} aria-hidden="true"/>}
      {note && <p className="tt-note" role="status">{note}</p>}
    </div>
    <p className="tt-status" role="status"><strong>{title}</strong><span>{hint}</span></p>
    {!broken && <button type="button" className="tt-toggle" {...tap(choose)}>{flat ? '3D view' : 'Map view'}</button>}
    <div className="tt-left"><SteerPad label="Scurry" onChange={value => { stick.current = value; push(); }} disabled={me.caught}/></div>
    <div className="tt-right">
      <p className="tt-score kp-numeral"><b>{me.points}</b> pts · {hiding ? 'hide' : clock(view.left)}{me.carry && <em> · crumb!</em>}{pranks > 0 && <span> · {pranks}/{GADGETS.length} gadgets</span>}</p>
      <p className="tt-pace" data-run={me.dusty || undefined}>{me.dusty ? 'Running: dust and doors give you away' : disguised ? 'Sliding in disguise' : 'Push gently to tiptoe'}</p>
      <ArcadeButton className="tt-squeak" tone="grape" disabled={me.caught || hiding || me.squeak > 0} {...tap(() => void act({ t: 'squeak', turn: view.turn }))}>{me.squeak > 0 && !hiding ? `Squeak ${Math.ceil(me.squeak / 1000)}` : `Squeak +${RULES.points.squeak[me.watch === 3 ? 2 : me.watch ? 1 : 0]}`}</ArcadeButton>
      <ArcadeButton className="tt-disguise" size="lg" tone={disguised ? 'coral' : 'lime'} disabled={me.caught || !disguised && (exposed || me.table)} aria-pressed={disguised} {...tap(() => void act({ t: 'disguise', turn: view.turn, on: !disguised }))}>{disguised ? `Drop the ${KIND_NAMES[me.kind].replace('stack of ', '')}` : me.table ? 'No room here' : 'Disguise'}</ArcadeButton>
    </div>
  </div>;
}

export function Phone(props: Props) {
  const { publicView: view, privateView: own, playerId, sendAction } = props, name = (id: string | null) => view.cast.find(person => person.id === id)?.name ?? 'Someone', [error, setError] = useState<string | null>(null);
  // Fetch the 3D view while waiting to hide, so the turn does not open on the map.
  useEffect(() => { if (own?.role === 'hide' && !saved() && webgl()) void import('./phone3d').catch(() => {}); }, [own?.role]);
  // The glasses' own page: everything the wearer needs is drawn in the scene.
  if (playerId === view.headset || !own) return null;
  if (own.me && (view.sub === 'hide' || view.sub === 'hunt')) return <Hider {...props}/>;
  const seeking = own.role === 'seek', start = () => void sendAction({ t: 'start', turn: view.turn }).then(result => setError(result.accepted ? null : result.reason ?? 'Not yet.'), () => setError('Not sent. Try again.'));
  return <Panel className="tt-wait">
    <p className="kp-eyebrow">Teapot Tiptoe · turn {view.turn}</p>
    {view.phase === 'finale' || view.phase === 'done' ? <><h1>Final standings</h1><Standings view={view} me={playerId}/></>
      : view.sub === 'over' ? <><h1>{seeking ? 'Glasses off!' : 'Turn over'}</h1><Standings view={view} me={playerId}/></>
      : seeking ? <><h1>{view.phase === 'handoff' ? 'You’re the seeker!' : view.sub === 'wait' ? 'Pinch Start' : view.phase === 'paused' ? 'Paused' : `Seeking · ${clock(view.left)}`}</h1>
        <p>{view.phase === 'handoff' ? 'Sit down, put on the glasses, look at the floor and pinch to put the dollhouse there.' : view.sub === 'wait' ? 'Start is under the sign past the house. If the pinch is not picked up, start from here.' : view.phase === 'paused' ? 'Put the glasses back on to carry on.' : 'Your phone has nothing to tell you. Use your eyes.'}</p>
        {view.phase === 'ready' && <ArcadeButton size="xl" tone="lime" onClick={start}>Start the hunt</ArcadeButton>}{error && <StatusNotice tone="error">{error}</StatusNotice>}</>
      : own.role === 'hide' ? <><h1>Get ready to hide</h1><p><b>{name(view.wearer)}</b> is putting on the glasses. Once they start you have {RULES.hideMs / 1000} seconds before they can see the house.</p><p className="kp-muted">Carry crumbs to a mouse hole. Set off the gadgets. Disguise in the open, and freeze when the light is on you.</p></>
      : <><h1>Watching this one</h1><p>You joined after the game began. Follow the TV; you are in from the next game.</p></>}
  </Panel>;
}
