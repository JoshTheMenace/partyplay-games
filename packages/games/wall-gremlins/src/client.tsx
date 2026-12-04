import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArcadeButton, Panel, SteerPad, ToggleRow, type GameClientModule, type GameViewProps } from '../../../party-ui/src/index';
import { XrLobbyView, isHeadsetSeat, useSlowed } from '../../../party-xr/src/dom';
import { EXIT, MACHINES, NODES, ROOM, VENTS, machineAt, nextTo } from './house';
import { Cog, Standings, eventLine, useNow } from './hud';
import { PlanMap } from './map';
import { DEFAULT_SETTINGS, PLAYS, TRAP_KINDS, TUNING, clock, type Action, type Held, type PlayKind, type Settings, type TrapKind, type View } from './model';
import './style.css';

const HouseScene = lazy(() => import('./scene')), VentCam = lazy(() => import('./vent'));
type Props = GameViewProps<Held, Action, View, null>;
const GLYPH: Record<PlayKind, string> = { boo: '!', goo: '~', decoy: '?', lever: '⚙', dark: '☾', bug: '✲', pounce: '»' };

/** A gremlin's phone: the room through its vent, a plan of the house to run about in, traps to drag in and four things to pull. */
function Phone({ publicView: live, playerId, sendAction, serverNowMs, setInput }: Props) {
  // Ten updates a second are plenty for a plan and a meter; the vent camera reads every snapshot.
  const view = useSlowed(live, 100), now = useNow(serverNowMs), { turn } = view, me = view.gremlins.find(gremlin => gremlin.id === playerId), wearing = turn.wearer === playerId, name = turn.wearerName === 'You' ? 'The wearer' : turn.wearerName;
  const [holding, setHolding] = useState<TrapKind | null>(null), [toast, setToast] = useState<{ text: string; ok: boolean; at: number } | null>(null), [flat, setFlat] = useState(false), ghost = useRef<HTMLDivElement>(null), drag = useRef<{ kind: TrapKind; x: number; y: number; moved: boolean } | null>(null);
  const bug = view.bugs.find(item => item.by === playerId), dazedUntil = me?.dazedUntil ?? 0;
  useEffect(() => { setHolding(null); }, [turn.id, me?.vent]);
  useEffect(() => { if (!bug) setInput(null); }, [!bug]);
  useEffect(() => { if (dazedUntil) try { navigator.vibrate?.(180); } catch { /* No vibration here. */ } }, [dazedUntil]);
  const say = (text: string, ok = true) => setToast({ text, ok, at: Date.now() });
  const send = (action: Action, done: string) => void sendAction(action).then(result => say(result.accepted ? done : result.reason ?? 'That did not work.', result.accepted));
  const drop = (kind: TrapKind | null, node: number) => { if (!kind) { say('Pick a trap below first, or drag one onto a ring.', false); return; } setHolding(null); send({ k: 'play', turn: turn.id, kind, node }, `${PLAYS[kind].name} set. Now hide!`); };
  // A trap token can be tapped (then tap a ring) or dragged straight onto a ring in the room.
  const token = (kind: TrapKind) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { kind, x: event.clientX, y: event.clientY, moved: false }; },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const held = drag.current; if (!held) return;
      if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) > 10) { held.moved = true; setHolding(kind); }
      if (held.moved && ghost.current) { ghost.current.hidden = false; ghost.current.textContent = GLYPH[kind]; ghost.current.dataset.kind = kind; const box = ghost.current.parentElement!.getBoundingClientRect(); ghost.current.style.transform = `translate(${event.clientX - box.left}px, ${event.clientY - box.top}px)`; }
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      const held = drag.current; drag.current = null; if (ghost.current) ghost.current.hidden = true; if (!held) return;
      if (!held.moved) { setHolding(holding === kind ? null : kind); return; }
      const ring = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-node]');
      if (ring) drop(kind, Number(ring.dataset.node)); else { setHolding(null); say('Let go of it over a ring in the room.', false); }
    },
    onPointerCancel() { drag.current = null; if (ghost.current) ghost.current.hidden = true; },
  });
  const note = toast && Date.now() - toast.at < 3500 ? toast : null, energy = (me?.energy ?? 0) / 10;
  if (turn.phase === 'finale' || turn.phase === 'done') return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">That’s the evening</p><h1>Final scores</h1><Standings view={view} me={playerId}/><ArcadeButton size="lg" tone="lime" onClick={() => send({ k: 'again', turn: turn.id }, 'Here we go again.')}>Play again</ArcadeButton><p className="kp-muted">Play again keeps the glasses in the house. Or wait: the results come up by themselves.</p></Panel>;
  if (turn.phase === 'recap' && view.recap) return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">{view.recap.wearerName === 'You' ? 'Turn over' : `${view.recap.wearerName}’s turn`}</p><h1>{view.recap.escaped ? `Out in ${clock(view.recap.ms)}` : 'Time’s up'}</h1><p>{wearing ? `You scored ${view.recap.score}.` : me ? `Your mischief this turn: ${me.points}.` : `${view.recap.score} points.`}</p><p className="kp-muted">{turn.index + 1 < turn.count ? 'The glasses go to the next person.' : 'Final scores next.'}</p></Panel>;
  if (wearing) return <Panel className="wg-phone wg-phone-card" data-testid="wg-wearer-phone">
    <p className="kp-eyebrow">Turn {turn.index + 1} of {turn.count}</p>
    {turn.phase === 'handoff' || turn.phase === 'ready' ? <><h1>You’re up!</h1><p>Put on the glasses. {turn.phase === 'ready' ? 'Pinch to start, or tap the button.' : 'The house opens once they are on.'}</p>
      <ArcadeButton size="xl" tone="lime" disabled={turn.phase !== 'ready'} onClick={() => send({ k: 'start', turn: turn.id }, 'Go!')}>Start my turn</ArcadeButton>
      <ArcadeButton tone="ghost" onClick={() => send({ k: 'pass', turn: turn.id }, 'Passed on.')}>Pass the glasses on</ArcadeButton></>
      : <><h1>{turn.phase === 'paused' ? 'Paused' : 'You’re in the house'}</h1><p className="wg-big-clock kp-numeral">{clock(turn.remainingMs)}</p><p>{turn.phase === 'paused' ? 'Put the glasses back on to carry on.' : 'Your phone rests while you wear the glasses.'}</p></>}
    {note && <p className="wg-toast" data-ok={note.ok} role="status">{note.text}</p>}
  </Panel>;
  if (!me) return <Panel className="wg-phone wg-phone-card"><h1>Watch the big screen</h1><p>You joined after this evening started. You will be a gremlin next time.</p></Panel>;
  if (turn.phase !== 'live') return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">You are a gremlin in the walls</p><h1>{turn.phase === 'paused' ? 'Paused' : `${name} is getting ready`}</h1>
    <p>{turn.phase === 'paused' ? 'The glasses are off. Hold your mischief.' : 'When the clock starts you will be looking out of a vent. Drag traps into the room, pull its lever, and run through the ducts to stay ahead of them.'}</p>
    <ul className="wg-plays-help">{(Object.keys(PLAYS) as PlayKind[]).filter(play => view.settings.scares || (play !== 'boo' && play !== 'pounce')).map(play => <li key={play}><b>{PLAYS[play].name} · {PLAYS[play].cost}</b>{PLAYS[play].hint}</li>)}</ul>
    <p className="kp-muted">Land something within {TUNING.comboMs / 1000} seconds of another gremlin for a combo. Stay hidden: if they spot you they will bonk you.</p></Panel>;

  const vent = VENTS[me.vent], room = ROOM[vent.room], running = now < me.arriveAt, dazed = now < me.dazedUntil, machine = machineAt(me.vent), busy = running || dazed, can = (play: PlayKind) => !busy && energy >= PLAYS[play].cost;
  const open = NODES.map((node, index) => index).filter(index => NODES[index].room === vent.room && index !== view.wearer.node && index !== EXIT && !view.traps.some(trap => trap.node === index) && !(holding === 'decoy' && view.cogs.includes(index)));
  const close = view.wearer.node === vent.node || nextTo(vent.node, view.machines).includes(view.wearer.node);
  const news = view.events.filter(event => (event.by === playerId || event.with === playerId) && event.kind !== 'placed' && now - event.at < 5000).at(-1), told = news && eventLine(news, view);
  const partner = view.events.filter(event => event.by && event.by !== playerId && !!event.points && ['goo', 'decoy', 'lever', 'caught', 'flinch'].includes(event.kind) && now - event.at < TUNING.comboMs).at(-1);
  const hint = dazed ? 'Bonked! They saw you. Run when the stars stop.' : running ? 'Scurrying through the ducts…' : holding ? 'Now tap a ring in the room, or drag the trap onto one.' : 'Drag a trap onto a ring. Tap the plan to run.';
  return <div className="wg-phone wg-board" data-testid="wg-gremlin-phone" style={{ '--me': me.color } as CSSProperties}>
    <header><p><b>{name}</b><span className="wg-cogs">{Array.from({ length: TUNING.cogs }, (_, index) => <Cog key={index} on={index < view.wearer.cogs}/>)}</span></p><output className="kp-numeral" data-low={turn.remainingMs <= 10000}>{clock(turn.remainingMs)}</output><p className="wg-points"><b>{me.points}</b> mischief</p></header>
    <div className="wg-vent" data-state={dazed ? 'dazed' : bug ? 'bug' : running ? 'run' : 'vent'}>
      {flat ? <p className="wg-vent-off">This phone cannot draw the room. Use the plan and the buttons.</p> : <Suspense fallback={<p className="wg-vent-off">Prising the vent open…</p>}><VentCam view={live} me={me.id} serverNowMs={serverNowMs} open={open} holding={holding} onDrop={node => drop(holding, node)} onFail={() => setFlat(true)}/></Suspense>}
      <i className="wg-slat" aria-hidden="true"/><i className="wg-paw" aria-hidden="true"/><i className="wg-paw" aria-hidden="true"/>
      <p className="wg-vent-label">{bug ? 'Your clatterbug' : running ? `Running to the ${room.name}` : `${room.name} · through the vent`}</p>
      {dazed && <p className="wg-stars" role="status">★ Bonked! ★<span>{Math.ceil((me.dazedUntil - now) / 1000)}</span></p>}
      {partner && !dazed && <p className="wg-combo">Combo open! Land something now: +{TUNING.comboPoints}</p>}
    </div>
    {flat && holding && <div className="wg-spots">{open.map((node, index) => <button key={node} type="button" onClick={() => drop(holding, node)}>Spot {index + 1}</button>)}</div>}
    {bug ? <div className="wg-drive"><SteerPad label="Steer your clatterbug" onChange={stick => setInput({ sx: stick.x, sy: -stick.y })}/><p><b>{Math.max(0, Math.ceil((bug.until - now) / 1000))} s</b> of spring left. Drive into them to tie their laces{view.settings.scares ? ' and score their flinch' : ''}.</p></div>
      : <PlanMap view={view} nowMs={now} me={playerId} onVent={index => { if (index !== me.vent) send({ k: 'go', turn: turn.id, vent: index }, `Off to the ${ROOM[VENTS[index].room].name}.`); }} className="wg-phone-plan"/>}
    <div className="wg-controls">
      <div className="wg-meter" role="meter" aria-label="Energy" aria-valuemin={0} aria-valuemax={TUNING.energyMax} aria-valuenow={Math.floor(energy)}><span style={{ width: `${energy * 10}%` }}/><b>{Math.floor(energy)} energy</b></div>
      <div className="wg-tray">
        {TRAP_KINDS.filter(kind => kind !== 'boo' || view.settings.scares).map(kind => <button key={kind} type="button" className="wg-token" data-kind={kind} data-can={can(kind)} aria-pressed={holding === kind} {...token(kind)}><i>{GLYPH[kind]}</i><b>{PLAYS[kind].name}</b><span>{PLAYS[kind].cost}</span></button>)}
      </div>
      <div className="wg-pulls">
        {machine && <button type="button" className="wg-pull" data-kind="lever" data-can={can('lever')} onClick={() => send({ k: 'play', turn: turn.id, kind: 'lever' }, `${MACHINES[machine].name} moved.`)}><i>{GLYPH.lever}</i><b>{MACHINES[machine].verb}</b><span>{PLAYS.lever.cost}</span></button>}
        {view.settings.scares && <button type="button" className="wg-pull" data-kind="pounce" data-can={can('pounce') && close} data-now={can('pounce') && close} onClick={() => send({ k: 'play', turn: turn.id, kind: 'pounce' }, 'Boo!')}><i>{GLYPH.pounce}</i><b>{close ? 'Pounce now!' : 'Pounce'}</b><span>{PLAYS.pounce.cost}</span></button>}
        <button type="button" className="wg-pull" data-kind="dark" data-can={!dazed && energy >= PLAYS.dark.cost && now >= view.darkReadyAt} onClick={() => send({ k: 'play', turn: turn.id, kind: 'dark' }, 'Lights out!')}><i>{GLYPH.dark}</i><b>Lights out</b><span>{PLAYS.dark.cost}</span></button>
        <button type="button" className="wg-pull" data-kind="bug" data-can={can('bug') && !bug} onClick={() => send({ k: 'play', turn: turn.id, kind: 'bug' }, 'Wound up. Steer it!')}><i>{GLYPH.bug}</i><b>Clatterbug</b><span>{PLAYS.bug.cost}</span></button>
      </div>
      <p className="wg-toast" data-ok={note?.ok ?? true} data-news={!note && !!told} role="status">{note?.text ?? told ?? hint}</p>
    </div>
    <div ref={ghost} className="wg-ghost" hidden/>
  </div>;
}
function Settings({ settings, onChange, disabled }: { settings: Settings; onChange(settings: Settings): void; disabled: boolean }) {
  const value = { ...DEFAULT_SETTINGS, ...settings }, set = (patch: Partial<Settings>) => onChange({ ...value, ...patch });
  return <div className="wg-settings">
    <label>Turn length <select value={value.seconds} disabled={disabled} onChange={event => set({ seconds: Number(event.target.value) as Settings['seconds'] })}><option value={60}>1 minute (a quick taste)</option><option value={120}>2 minutes</option><option value={150}>2½ minutes</option><option value={180}>3 minutes</option></select></label>
    <ToggleRow label="Jump scares and the flinch meter (off is the gentle game)" checked={value.scares} disabled={disabled} onChange={scares => set({ scares })}/>
    <label>How the wearer moves <select value={value.comfort} disabled={disabled} onChange={event => set({ comfort: event.target.value as Settings['comfort'] })}><option value="blink">Blink (most comfortable)</option><option value="glide">Short glide</option></select></label>
    <ToggleRow label="Cutaway of the house on the TV (turn off for see-through glasses)" checked={value.tvMap} disabled={disabled} onChange={tvMap => set({ tvMap })}/>
    <ToggleRow label="Computer gremlins when few people play" checked={value.bots === 'auto'} disabled={disabled} onChange={on => set({ bots: on ? 'auto' : 'off' })}/>
  </div>;
}
export const client: GameClientModule<Held, Action, Settings, View, null> = {
  // The TV and the headset seat draw the house in 3D; a phone loads its vent camera only when it plays gremlin.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  SceneView: props => <Suspense fallback={null}><HouseScene {...props}/></Suspense>,
  LobbyView: props => <XrLobbyView {...props} title="Wall Gremlins" prefer="vr" phones="People on phones are gremlins in the walls of the house."><p className="pxr-lobby-note">Everyone takes a turn in the glasses. With one or nobody on a phone, computer gremlins fill in. Jump scares can be switched off in Settings → Game rules.</p></XrLobbyView>,
  DisplayView: () => null,
  ControllerView: props => props.playerId === props.publicView.headsetId ? null : <Phone {...props}/>,
  SettingsView: Settings,
  InstructionsView: ({ role }) => <div className="wg-how"><h2>One in the house, the rest in its walls.</h2>
    <p><b>In the glasses:</b> look at a blue wisp and pinch to blink there. Find three cogs to wake the Great Door, then get out through it. Your lantern shows up fakes and traps, and a pinch throws your boxing glove: bonk a trap to set it off safely, or a gremlin you catch peeking to daze its phone.</p>
    <p><b>On a phone:</b> you are a gremlin looking out of a vent. Drag traps onto the rings in the room, pull the room’s lever to move the house about, cut the lights, pounce, or wind up a clatterbug and drive it at them. Tap a vent on the plan to run there. Two gremlins landing something close together is a combo.</p>
    {role === 'display' && <p><b>The TV</b> shows what the wearer sees, the house with its lid off, and how hard they flinch.</p>}</div>,
  ResultsView: ({ publicView, playerId }) => <div className="wg-results"><p className="kp-eyebrow">That’s the evening</p><h1>Wall Gremlins</h1><Standings view={publicView} me={playerId}/></div>,
  prepare() {}, dispose() {},
};
export default client;
