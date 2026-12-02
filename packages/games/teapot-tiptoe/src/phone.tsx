/** A person's phone: the hider's map, stick, Disguise and Squeak, and what to do while someone else has the turn. */
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ArcadeButton, Panel, SteerPad, StatusNotice, type GameViewProps, type StickValue } from '../../../party-ui/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { KINDS, RULES, readCrumbs, readMice, readProps, type Action, type Held, type MouseView, type Own, type View } from './model';
import { paintMap } from './map';
import { Standings, clock } from './hud';

type Props = GameViewProps<Held, Action, View, Own | null>;
declare global { interface Window { __teapotTiptoePhone?: { readonly mouse: MouseView | null; readonly me: Own['me'] } } }
const WATCH = [['Hidden', 'The eye cannot see you. Run!'], ['In sight', 'Tiptoe. Keep clear of the light.'], ['Eye close', 'Get ready to freeze.'], ['Freeze!', 'You are being watched.']] as const;

/** A tap that works while the other thumb holds the stick: browsers only send `click` for the first finger down, so touch and mouse act on pointer-down and `click` is left to the keyboard. */
const tap = (act: () => void) => ({ onPointerDown: (event: PointerEvent<HTMLButtonElement>) => { if (event.button) return; event.preventDefault(); act(); }, onClick: (event: MouseEvent<HTMLButtonElement>) => { if (event.detail === 0) act(); } });
/** Browsers refuse to vibrate before the first touch, and say so in the console. */
const buzz = (pattern: number | number[]) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern); };
/** The map repaints every frame, sliding mice between the last two snapshots so the stick feels direct. */
function Map({ view, own, serverNowMs }: { view: View; own: Own; serverNowMs(): number }) {
  const canvas = useRef<HTMLCanvasElement>(null), live = useRef({ view, own, was: readMice(own.mice), at: 0 });
  if (live.current.own !== own) live.current = { view, own, was: readMice(live.current.own.mice), at: performance.now() }; else live.current.view = view;
  useEffect(() => {
    let frame = 0;
    const paint = () => {
      frame = requestAnimationFrame(paint); if (!canvas.current) return;
      const { view, own, was, at } = live.current, blend = Math.min(1, (performance.now() - at) / 50), me = own.me;
      const mice = readMice(own.mice).map((mouse): MouseView => { const from = was.find(item => item.slot === mouse.slot); return from ? { ...mouse, x: from.x + (mouse.x - from.x) * blend, z: from.z + (mouse.z - from.z) * blend } : mouse; });
      const pose = view.sub === 'hunt' && view.pose ? unpackPose(view.pose) : null;
      paintMap(canvas.current, { head: pose?.worn ? pose.head : null, props: readProps(own.props), mice, crumbs: readCrumbs(view.crumbs), me: me?.slot ?? -1, colors: view.cast.reduce<string[]>((colors, person) => { if (person.slot >= 0) colors[person.slot] = person.color; return colors; }, []), watched: me?.watch === 3 && !me.caught, nowMs: serverNowMs() });
    };
    // Read-only peek for QA scripts and the demo driver: this phone's own mouse, from its own private view.
    const peek = { get mouse() { const { own } = live.current; return readMice(own.mice).find(mouse => mouse.slot === own.me?.slot) ?? null; }, get me() { return live.current.own.me; } };
    window.__teapotTiptoePhone = peek; paint();
    return () => { cancelAnimationFrame(frame); if (window.__teapotTiptoePhone === peek) delete window.__teapotTiptoePhone; };
  }, [serverNowMs]);
  return <canvas ref={canvas} className="tt-map" role="img" aria-label="The parlour from above. Dark patches are hidden from the seeker; the pale pool is where they are looking."/>;
}

function Hider({ publicView: view, privateView, setInput, releaseInput, sendAction, serverNowMs }: Props) {
  const own = privateView!, me = own.me!, [note, setNote] = useState<string | null>(null), busy = useRef(false), seen = useRef({ points: me.points, exposed: false, caught: false, watch: 0 });
  useEffect(() => { if (!note) return; const timer = setTimeout(() => setNote(null), 1800); return () => clearTimeout(timer); }, [note]);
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
  const stick = (value: StickValue) => { if (value.x || value.y) setInput(value); else releaseInput?.(); };
  const hiding = view.sub === 'hide', exposed = me.exposed > 0, level = me.caught ? 'caught' : exposed ? 'spotted' : hiding ? 'hide' : `watch${me.watch}`, disguised = me.kind >= 0;
  const [title, hint] = me.caught ? ['Caught!', 'You are out until the next turn. Watch the TV.'] : exposed ? ['Spotted! Run!', 'No disguise until it wears off.'] : hiding ? [`Hide! ${Math.ceil(view.hide / 1000)}`, 'The seeker cannot see yet. Grab a crumb or find cover.'] : view.phase === 'paused' ? ['Paused', 'The glasses came off.'] : WATCH[me.watch];
  return <div className="tt-phone" data-level={level}>
    <div className="tt-stage">
      <p className="tt-status" role="status"><strong>{title}</strong><span>{hint}</span></p>
      <div className="tt-board"><Map view={view} own={own} serverNowMs={serverNowMs}/>
        {!me.caught && me.heat > 0 && <i className="tt-heat" style={{ width: `${me.heat}%` }} aria-hidden="true"/>}
        {note && <p className="tt-note" role="status">{note}</p>}
      </div>
    </div>
    <div className="tt-left"><SteerPad label="Scurry" onChange={stick} disabled={me.caught}/></div>
    <div className="tt-right">
      <p className="tt-score kp-numeral"><b>{me.points}</b> pts · {hiding ? 'hide' : clock(view.left)}{me.carry && <em> · crumb!</em>}</p>
      <ArcadeButton className="tt-squeak" tone="grape" disabled={me.caught || hiding || me.squeak > 0} {...tap(() => void act({ t: 'squeak', turn: view.turn }))}>{me.squeak > 0 && !hiding ? `Squeak ${Math.ceil(me.squeak / 1000)}` : `Squeak +${RULES.points.squeak[me.watch === 3 ? 2 : me.watch ? 1 : 0]}`}</ArcadeButton>
      <ArcadeButton className="tt-disguise" size="lg" tone={disguised ? 'coral' : 'lime'} disabled={me.caught || !disguised && (exposed || me.table)} aria-pressed={disguised} {...tap(() => void act({ t: 'disguise', turn: view.turn, on: !disguised }))}>{disguised ? `Drop the ${KINDS[me.kind]}` : me.table ? 'No room here' : 'Disguise'}</ArcadeButton>
    </div>
  </div>;
}

export function Phone(props: Props) {
  const { publicView: view, privateView: own, playerId, sendAction } = props, name = (id: string | null) => view.cast.find(person => person.id === id)?.name ?? 'Someone', [error, setError] = useState<string | null>(null);
  // The glasses' own page: everything the wearer needs is drawn in the scene.
  if (playerId === view.headset || !own) return null;
  if (own.me && (view.sub === 'hide' || view.sub === 'hunt')) return <Hider {...props}/>;
  const seeking = own.role === 'seek', start = () => void sendAction({ t: 'start', turn: view.turn }).then(result => setError(result.accepted ? null : result.reason ?? 'Not yet.'), () => setError('Not sent. Try again.'));
  return <Panel className="tt-wait">
    <p className="kp-eyebrow">Teapot Tiptoe · turn {view.turn}</p>
    {view.phase === 'finale' || view.phase === 'done' ? <><h1>Final standings</h1><Standings view={view} me={playerId}/></>
      : view.sub === 'over' ? <><h1>{seeking ? 'Glasses off!' : 'Turn over'}</h1><Standings view={view} me={playerId}/></>
      : seeking ? <><h1>{view.phase === 'handoff' ? 'You’re the seeker!' : view.sub === 'wait' ? 'Ring the bell' : view.phase === 'paused' ? 'Paused' : `Seeking · ${clock(view.left)}`}</h1>
        <p>{view.phase === 'handoff' ? 'Put on the glasses, look at the floor or a table and pinch to put the parlour down.' : view.sub === 'wait' ? 'Pinch the bell above the parlour to start. If the pinch is not picked up, start from here.' : view.phase === 'paused' ? 'Put the glasses back on to carry on.' : 'Your phone has nothing to tell you. Use your eyes.'}</p>
        {view.phase === 'ready' && <ArcadeButton size="xl" tone="lime" onClick={start}>Start the hunt</ArcadeButton>}{error && <StatusNotice tone="error">{error}</StatusNotice>}</>
      : own.role === 'hide' ? <><h1>Get ready to hide</h1><p><b>{name(view.wearer)}</b> is putting on the glasses. When the bell rings you have {RULES.hideMs / 1000} seconds before they can see the room.</p><p className="kp-muted">Carry crumbs to a mouse hole. Disguise in the open. Freeze when the light is on you.</p></>
      : <><h1>Watching this one</h1><p>You joined after the game began. Follow the TV; you are in from the next game.</p></>}
  </Panel>;
}
