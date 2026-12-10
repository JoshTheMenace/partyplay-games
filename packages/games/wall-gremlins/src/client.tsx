import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArcadeButton, Panel, SteerPad, ToggleRow, type GameAudioProps, type GameClientModule, type GameViewProps } from '../../../party-ui/src/index';
import { XrLobbyView, isHeadsetSeat, useSlowed } from '../../../party-xr/src/dom';
import { XrSfx } from '../../../party-xr/src/sfx';
import { MUSIC, MUSIC_LEVEL, SOUNDS } from './audio';
import { COGS } from './house';
import { HOUSES, houseOf } from './houses/index';
import { Cog, Standings, eventLine, useNow, wearerName } from './hud';
import { PlanMap } from './map';
import { CHARMS, DEFAULT_SETTINGS, MAX_GREMLINS, PLAYS, TRAP_KINDS, TUNING, clock, type Action, type Held, type PlayKind, type Settings, type TrapKind, type View } from './model';
import { TuningPanel } from './tune';
import './style.css';

const HouseScene = lazy(() => import('./scene')), VentCam = lazy(() => import('./vent'));
type Props = GameViewProps<Held, Action, View, null>;
const GLYPH: Record<PlayKind, string> = { boo: '!', goo: '~', decoy: '?', lever: '⚙', dark: '☾', bug: '✲', pounce: '»', snatch: '✋', rattle: '≋' };
/** A phone that has left a trap once needs no more coaching. */
const PLACED = 'wall-gremlins.placed', seasoned = () => { try { return localStorage.getItem(PLACED) === '1'; } catch { return true; } };
const storedMute = () => { try { return localStorage.getItem('party.sound.muted') === 'true'; } catch { return false; } };

/** The owner's numbers, from any phone between turns: sliders that reach the glasses at once, and the one-minute flinch calibration. */
function Tune({ view, send }: { view: View; send(action: Action, done: string): void }) {
  const waiting = view.turn.phase === 'handoff' || view.turn.phase === 'ready';
  return <details className="wg-tune-box"><summary>Tune the glasses</summary>
    <p className="kp-muted">For whoever owns the glasses. Changes reach them at once and they remember them. The same panel is inside the glasses.</p>
    {waiting && <ArcadeButton tone="grape" size="sm" onClick={() => send({ k: 'calibrate', turn: view.turn.id, on: !view.cal }, view.cal ? 'Stopped.' : 'Watch the TV: look around, then jump on the cue.')}>{view.cal ? 'Stop setting the flinch meter' : 'Set the flinch meter on the wearer (1 minute)'}</ArcadeButton>}
    <TuningPanel live values={view.tuning} onChange={values => send({ k: 'tune', values }, 'Sent to the glasses.')}/>
  </details>;
}
/** A gremlin's phone: the room its vent looks into, a plan of the ducts to run through, traps to leave and levers to pull. */
function Phone({ publicView: live, playerId, sendAction, serverNowMs, setInput }: Props) {
  // Ten updates a second are plenty for a plan and a meter; the camera reads every snapshot.
  const view = useSlowed(live, 100), now = useNow(serverNowMs), { turn } = view, house = houseOf(turn.house), seat = view.people.find(person => person.id === playerId), me = view.gremlins[seat?.pack ?? -1], wearing = turn.wearer === playerId, name = wearerName(view);
  const [holding, setHolding] = useState<TrapKind | null>(null), [toast, setToast] = useState<{ text: string; ok: boolean; at: number } | null>(null), [flat, setFlat] = useState(false), [fresh, setFresh] = useState(() => !seasoned());
  const ghost = useRef<HTMLDivElement>(null), drag = useRef<{ kind: TrapKind; x: number; y: number; moved: boolean } | null>(null), sfx = useRef<XrSfx | null>(null), wound = useRef(0), pawed = useRef(false);
  const paw = !!me && me.paw === playerId, shared = !!me && me.size > 1, bug = me && view.bugs.find(item => item.by === me.id), dazedUntil = me?.dazedUntil ?? 0, playing = turn.phase === 'live';
  useEffect(() => { const made = sfx.current = new XrSfx(SOUNDS); return () => made.dispose(); }, []);
  // A first-time gremlin starts with a trap already in hand: one tap on a glowing ring and it has left its first.
  useEffect(() => { setHolding(fresh && paw && playing ? turn.gentle ? 'goo' : 'boo' : null); }, [turn.id, me?.vent, paw, playing]);
  useEffect(() => { if (!bug || !paw) setInput(null); }, [!bug, paw]);
  useEffect(() => { if (dazedUntil) { sfx.current?.play('bonk'); try { navigator.vibrate?.(180); } catch { /* No vibration here. */ } } }, [dazedUntil]);
  useEffect(() => { if (paw && shared && playing) { sfx.current?.play('paw'); try { navigator.vibrate?.([60, 60, 60]); } catch { /* No vibration here. */ } } }, [paw && shared && playing]);
  const say = (text: string, ok = true) => setToast({ text, ok, at: Date.now() });
  const send = (action: Action, done: string) => void sendAction(action).then(result => { say(result.accepted ? done : result.reason ?? 'That did not work.', result.accepted); return result.accepted; });
  const drop = (kind: TrapKind | null, node: number) => {
    if (!kind) { say('Pick a trap below first, or drag one onto a ring.', false); return; }
    setHolding(null); void sendAction({ k: 'play', turn: turn.id, kind, node }).then(result => { say(result.accepted ? `${PLAYS[kind].name} set. Now hide!` : result.reason ?? 'That did not work.', result.accepted); if (result.accepted) { sfx.current?.play('giggle'); setFresh(false); try { localStorage.setItem(PLACED, '1'); } catch { /* It will coach again next time. */ } } });
  };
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
  const note = toast && Date.now() - toast.at < 3500 ? toast : null, energy = (me?.energy ?? 0) / 10, where = `${house.name} · turn ${turn.index + 1} of ${turn.count}`, mates = shared ? view.people.filter(person => person.pack === seat!.pack && person.id !== playerId) : [];
  if (turn.phase === 'finale' || turn.phase === 'done') return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">That’s the evening</p><h1>Final scores</h1><Standings view={view} me={playerId} limit={5}/><ArcadeButton size="lg" tone="lime" onClick={() => send({ k: 'again', turn: turn.id }, 'Here we go again.')}>Play again</ArcadeButton><p className="kp-muted">Play again keeps the glasses in the house, and whoever has worn them least goes first. Or wait: the results come up by themselves.</p></Panel>;
  if (turn.phase === 'recap' && view.recap) return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">{view.recap.wearerName === 'You' ? 'Turn over' : `${view.recap.wearerName}’s turn`}</p><h1>{view.recap.escaped ? `Out in ${clock(view.recap.ms)}` : 'Time’s up'}</h1><p>{wearing ? `You scored ${view.recap.score}.` : me ? `${shared ? `${me.name}’s` : 'Your'} mischief this turn: ${me.points}.` : `${view.recap.score} points.`}</p><Standings view={view} me={playerId} limit={5}/><p className="kp-muted">{turn.index + 1 < turn.count ? 'The glasses go to the next person.' : 'Final scores next.'}</p></Panel>;
  if (wearing) return <Panel className="wg-phone wg-phone-card" data-testid="wg-wearer-phone">
    <p className="kp-eyebrow">{where}</p>
    {turn.phase === 'handoff' || turn.phase === 'ready' ? <><h1>You’re up!</h1><p>Put on the glasses. {turn.phase === 'ready' ? view.lesson && view.lesson.step < 3 ? 'A short lesson comes first: do what the card in the glasses says. Start from here to skip it.' : 'Pinch a charm in the glasses to start the clock.' : 'The house opens once they are on.'}{turn.rookie ? ' First turn: you get 30 seconds extra.' : ''}</p>
      <ArcadeButton size="xl" tone="lime" disabled={turn.phase !== 'ready'} onClick={() => send({ k: 'start', turn: turn.id }, 'Go!')}>Start my turn</ArcadeButton>
      <ToggleRow label={view.settings.scares ? 'Gentle turn for me: no jump scares' : 'Jump scares are off for everyone'} checked={turn.gentle} disabled={!view.settings.scares} onChange={on => send({ k: 'gentle', turn: turn.id, on }, on ? 'A gentle turn: no jump scares.' : 'Jump scares are on for your turn.')}/>
      <ArcadeButton tone="ghost" onClick={() => send({ k: 'pass', turn: turn.id }, 'Passed on.')}>Pass the glasses on</ArcadeButton>
      <Tune view={view} send={send}/></>
      : <><h1>{turn.phase === 'paused' ? 'Paused' : 'You’re in the house'}</h1><p className="wg-big-clock kp-numeral">{clock(turn.remainingMs)}</p><p>{turn.phase === 'paused' ? 'Put the glasses back on to carry on.' : 'Your phone rests while you wear the glasses.'}</p></>}
    {note && <p className="wg-toast" data-ok={note.ok} role="status">{note.text}</p>}
  </Panel>;
  if (!me) return <Panel className="wg-phone wg-phone-card"><h1>Watch the big screen</h1><p>You joined after this round started. You are a gremlin from the next one: it starts when the host plays again from the results.</p></Panel>;
  if (!playing) return <Panel className="wg-phone wg-phone-card" style={{ '--me': me.color } as CSSProperties}><p className="kp-eyebrow">You are a gremlin in the walls · {where}</p><h1>{turn.phase === 'paused' ? 'Paused' : `${name} is getting ready`}</h1>
    {shared && <p className="wg-pack"><b>{me.name}</b>You share one gremlin with {mates.slice(0, 5).map(person => person.name).join(', ')}{mates.length > 5 ? ` and ${mates.length - 5} more` : ''}. One of you holds the paw; the rest wind its spring.</p>}
    <p>{turn.phase === 'paused' ? 'The glasses are off. Hold your mischief.' : 'When the clock starts you look down into a room from your vent. Tap a trap, then a glowing ring. Tap the plan to run to another vent.'}{turn.gentle && turn.phase !== 'paused' ? ' This is a gentle turn: no jump scares.' : ''}</p>
    {turn.phase !== 'paused' && now - turn.phaseAt > TUNING.idleMs && <ArcadeButton tone="ghost" onClick={() => send({ k: 'pass', turn: turn.id }, 'Moving on.')}>Move on without {name}</ArcadeButton>}
    <ul className="wg-plays-help">{(Object.keys(PLAYS) as PlayKind[]).filter(play => !turn.gentle || (play !== 'boo' && play !== 'pounce')).map(play => <li key={play}><i>{GLYPH[play]}</i><b>{PLAYS[play].name} · {PLAYS[play].cost || 'free'}</b>{PLAYS[play].hint}</li>)}</ul>
    <p className="kp-muted">Land something within {TUNING.comboMs / 1000} seconds of another gremlin for a combo. Stay hidden: if they spot you they will bonk you.</p>
    <Tune view={view} send={send}/>{note && <p className="wg-toast" data-ok={note.ok} role="status">{note.text}</p>}</Panel>;

  const vent = house.vents[me.vent], room = house.room[vent.room], running = now < me.arriveAt, dazed = now < me.dazedUntil, machine = house.machines[house.machineAt(me.vent)], busy = running || dazed, can = (play: PlayKind) => paw && !busy && energy >= PLAYS[play].cost, holder = view.people.find(person => person.id === me.paw)?.name ?? 'Nobody', left = Math.max(0, Math.ceil((me.pawUntil - now) / 1000));
  const open = house.nodes.map((_, index) => index).filter(index => house.nodes[index].room === vent.room && index !== view.wearer.node && index !== house.exit && !view.traps.some(trap => trap.node === index) && !(holding === 'decoy' && view.cogs.includes(index)));
  const close = view.wearer.node === vent.node || house.nextTo(vent.node, view.machines).includes(view.wearer.node), pocket = close && view.wearer.cogs > 0 && !view.openAt && !view.grab, thief = view.grab?.by === me.id;
  const news = view.events.filter(event => (event.by === me.id || event.with === me.id) && event.kind !== 'placed' && event.kind !== 'rattle' && now - event.at < 5000).at(-1), told = news && eventLine(news, view, house);
  const partner = view.events.filter(event => event.by && event.by !== me.id && !!event.points && ['goo', 'decoy', 'lever', 'caught', 'flinch', 'snatched'].includes(event.kind) && now - event.at < TUNING.comboMs).at(-1);
  const struck = view.events.filter(event => event.by === me.id && (event.kind === 'spotted' || event.kind === 'bonk' && event.hit === 'gremlin')).at(-1); if (struck) pawed.current = struck.kind === 'spotted';
  const hint = dazed ? pawed.current ? 'Red-pawed! They looked. Run when the stars stop.' : 'Bonked! They saw you. Run when the stars stop.' : thief ? 'Your paw is in their pocket. If they look at you, you are caught!' : running ? 'Scurrying through the ducts…' : !paw ? `${holder} has the paw for ${left} more seconds. Wind the spring: it fills the energy faster.` : holding ? `Tap a glowing ring to leave ${holding === 'goo' ? 'goo' : `a ${PLAYS[holding].name.toLowerCase()}`} there.` : 'Tap a trap, then a ring. Tap the plan to run to another vent.';
  const wind = () => { sfx.current?.play('wind', { gain: me.wind }); if (Date.now() - wound.current > 400) { wound.current = Date.now(); void sendAction({ k: 'wind', turn: turn.id }); } };
  const pull = (kind: 'lever' | 'pounce' | 'snatch' | 'dark' | 'bug' | 'rattle', label: string, done: string, ready: boolean, urgent = false) => <button type="button" className="wg-pull" data-kind={kind} data-can={ready} data-now={ready && urgent} onClick={() => send({ k: 'play', turn: turn.id, kind }, done)}><i>{GLYPH[kind]}</i><b>{label}</b><span>{PLAYS[kind].cost || '0'}</span></button>;
  return <div className="wg-phone wg-board" data-testid="wg-gremlin-phone" data-paw={paw} style={{ '--me': me.color } as CSSProperties}>
    <header><p><b>{name}</b><span className="wg-cogs">{Array.from({ length: COGS }, (_, index) => <Cog key={index} on={index < view.wearer.cogs}/>)}</span></p><output className="kp-numeral" data-low={turn.remainingMs <= 10000}>{clock(turn.remainingMs)}</output><p className="wg-points"><b>{me.points}</b> mischief</p></header>
    <div className="wg-vent" data-state={dazed ? 'dazed' : bug ? 'bug' : running ? 'run' : 'vent'}>
      {flat ? <p className="wg-vent-off">This phone cannot draw the room. Use the plan and the buttons.</p> : <Suspense fallback={<p className="wg-vent-off">Prising the vent open…</p>}><VentCam view={live} gremlin={me.id} serverNowMs={serverNowMs} open={paw ? open : []} holding={paw ? holding : null} onDrop={node => drop(holding, node)} onFail={() => setFlat(true)}/></Suspense>}
      <p className="wg-vent-label">{bug ? `${paw ? 'Your' : `${holder}’s`} clatterbug` : running ? `Running to the ${room.name}` : `${room.name} · from your vent`}</p>
      {shared && <p className="wg-pack-tag"><b>{me.name}</b>{paw ? `You have the paw · ${left}s` : `${holder} has the paw · ${left}s`}</p>}
      {dazed && <p className="wg-stars" role="status">★ {pawed.current ? 'Red-pawed!' : 'Bonked!'} ★<span>{Math.ceil((me.dazedUntil - now) / 1000)}</span></p>}
      {partner && !dazed && paw && <p className="wg-combo">Combo open! Land something now: +{TUNING.comboPoints}</p>}
      {fresh && paw && !busy && !bug && !partner && <p className="wg-coach">{holding ? '☟ Tap a glowing ring' : '☟ Tap a trap below'}</p>}
    </div>
    {flat && holding && paw && <div className="wg-spots">{open.map((node, index) => <button key={node} type="button" onClick={() => drop(holding, node)}>Spot {index + 1}</button>)}</div>}
    {bug && paw ? <div className="wg-drive"><SteerPad label="Steer your clatterbug" onChange={stick => setInput({ sx: stick.x, sy: -stick.y })}/><p><b>{Math.max(0, Math.ceil((bug.until - now) / 1000))} s</b> of spring left. Drive into them to tie their laces{turn.gentle ? '' : ' and score their flinch'}.</p></div>
      : <PlanMap view={view} house={house} nowMs={now} mine={me} onVent={paw ? index => { if (index !== me.vent) send({ k: 'go', turn: turn.id, vent: index }, `Off to the ${house.room[house.vents[index].room].name}.`); } : undefined} className="wg-phone-plan"/>}
    <div className="wg-controls">
      <div className="wg-meter" role="meter" aria-label="Energy" aria-valuemin={0} aria-valuemax={TUNING.energyMax} aria-valuenow={Math.floor(energy)}><span style={{ width: `${energy * 10}%` }}/><b>{Math.floor(energy)} energy{shared ? ` · ${Math.round(me.wind * (me.size - 1))} of ${me.size - 1} winding` : ''}</b></div>
      {paw ? <>
        <div className="wg-tray">{TRAP_KINDS.filter(kind => kind !== 'boo' || !turn.gentle).map(kind => <button key={kind} type="button" className="wg-token" data-kind={kind} data-can={can(kind)} aria-pressed={holding === kind} {...token(kind)}><i>{GLYPH[kind]}</i><b>{PLAYS[kind].name}</b><span>{PLAYS[kind].cost}</span></button>)}</div>
        <div className="wg-pulls">
          {machine && pull('lever', machine.name, `${machine.name} moved.`, can('lever'))}
          {!turn.gentle && pull('pounce', close ? 'Pounce now!' : 'Pounce', 'Boo!', can('pounce') && close, true)}
          {pull('snatch', pocket ? 'Snatch a cog!' : 'Snatch', 'Paw in their pocket. Hope they do not look!', can('snatch') && pocket, true)}
          {pull('dark', 'Lights out', 'Lights out!', paw && !dazed && energy >= PLAYS.dark.cost && now >= view.darkReadyAt)}
          {pull('bug', 'Clatterbug', 'Wound up. Steer it!', can('bug') && !bug)}
          {pull('rattle', 'Rattle', 'Rattle rattle.', !busy)}
        </div></>
        : <div className="wg-wind"><button type="button" className="wg-wind-key" onPointerDown={wind}><i>↻</i><b>Wind the spring</b><span>Tap, tap, tap: energy fills faster for {holder}</span></button>{pull('rattle', 'Rattle', 'Rattle rattle.', !busy)}</div>}
      <p className="wg-toast" data-ok={dazed || (note?.ok ?? true)} data-news={(dazed || !note) && !!told} role="status">{dazed ? told ?? hint : note?.text ?? told ?? hint}</p>
    </div>
    <div ref={ghost} className="wg-ghost" hidden/>
  </div>;
}
/** The TV's music bed: two tracks already in this repository. Dread while someone is in the house, louder and a shade quicker once the house is awake or the clock is short; it breaks into the comedy track when a turn ends. */
function Music({ viewRole, publicView }: GameAudioProps<View>) {
  const set = useRef<((mood: keyof typeof MUSIC_LEVEL) => void) | null>(null), phase = publicView?.turn.phase;
  const mood: keyof typeof MUSIC_LEVEL = phase === 'recap' || phase === 'finale' || phase === 'done' ? 'between' : phase === 'live' ? publicView!.awake || publicView!.turn.remainingMs < 30000 ? 'awake' : 'turn' : 'lobby';
  useEffect(() => {
    if (viewRole !== 'display' || typeof AudioContext === 'undefined') return;
    const context = new AudioContext(), abort = new AbortController(), dread = context.createGain(), comedy = context.createGain(), buffers: { dread?: AudioBuffer; comedy?: AudioBuffer } = {};
    let muted = storedMute(), now: keyof typeof MUSIC_LEVEL = 'lobby', bed: AudioBufferSourceNode | null = null, sting: AudioBufferSourceNode | null = null;
    for (const gain of [dread, comedy]) { gain.gain.value = 0; gain.connect(context.destination); }
    const resume = () => { if (!muted && !document.hidden) void context.resume().catch(() => {}); };
    const level = (seconds: number) => {
      const between = now === 'between'; dread.gain.setTargetAtTime(muted || between || !bed ? 0 : MUSIC_LEVEL[now], context.currentTime, seconds / 3); comedy.gain.setTargetAtTime(muted || !between ? 0 : MUSIC_LEVEL.between, context.currentTime, .1);
      bed?.playbackRate.setTargetAtTime(now === 'awake' ? 1.07 : 1, context.currentTime, 1);
    };
    const loop = (buffer: AudioBuffer, into: GainNode) => { const source = context.createBufferSource(); source.buffer = buffer; source.loop = true; source.connect(into); source.start(); return source; };
    set.current = next => { if (next === now) return; if (next === 'between' && buffers.comedy) { sting?.stop(); sting = loop(buffers.comedy, comedy); } now = next; level(next === 'between' ? .3 : 1.5); };
    for (const key of ['dread', 'comedy'] as const) fetch(MUSIC[key], { signal: abort.signal }).then(response => response.arrayBuffer()).then(data => context.decodeAudioData(data)).then(buffer => { if (abort.signal.aborted) return; buffers[key] = buffer; if (key === 'dread') { bed = loop(buffer, dread); level(2); } }).catch(() => { /* Music is optional. */ });
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, resume, { signal: abort.signal });
    window.addEventListener('party-sound', event => { muted = !!(event as CustomEvent<{ muted: boolean }>).detail?.muted; level(.4); resume(); }, { signal: abort.signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void context.suspend().catch(() => {}); else resume(); }, { signal: abort.signal });
    resume();
    return () => { set.current = null; abort.abort(); void context.close().catch(() => {}); };
  }, [viewRole]);
  useEffect(() => { set.current?.(mood); }, [mood]);
  return null;
}
function Settings({ settings, onChange, disabled }: { settings: Settings; onChange(settings: Settings): void; disabled: boolean }) {
  const value = { ...DEFAULT_SETTINGS, ...settings }, set = (patch: Partial<Settings>) => onChange({ ...value, ...patch });
  return <div className="wg-settings">
    <label>Turn length <select value={value.seconds} disabled={disabled} onChange={event => set({ seconds: Number(event.target.value) as Settings['seconds'] })}><option value={60}>1 minute (a quick taste)</option><option value={120}>2 minutes</option><option value={150}>2½ minutes</option><option value={180}>3 minutes</option></select></label>
    <label>House <select value={value.house} disabled={disabled} onChange={event => set({ house: event.target.value })}><option value="tour">The tour: a different house each turn</option>{HOUSES.map(house => <option key={house.id} value={house.id}>{house.name} only</option>)}</select></label>
    <label>Wearers in one evening <select value={value.wearers} disabled={disabled} onChange={event => set({ wearers: Number(event.target.value) as Settings['wearers'] })}><option value={4}>Up to 4 (about 15 minutes)</option><option value={8}>Up to 8 (about half an hour)</option></select></label>
    <ToggleRow label="Jump scares and the flinch meter (off is the gentle game for everyone)" checked={value.scares} disabled={disabled} onChange={scares => set({ scares })}/>
    <label>How the wearer moves <select value={value.comfort} disabled={disabled} onChange={event => set({ comfort: event.target.value as Settings['comfort'] })}><option value="blink">Blink (most comfortable)</option><option value="glide">Short glide</option></select></label>
    <label>Gremlins and traps on the TV <select value={value.tvMap} disabled={disabled} onChange={event => set({ tvMap: event.target.value as Settings['tvMap'] })}><option value="auto">Show them, unless the glasses are see-through</option><option value="on">Always show them</option><option value="off">Never: the wearer can see the TV</option></select></label>
    <ToggleRow label="Computer gremlins when fewer than two people play them" checked={value.bots === 'auto'} disabled={disabled} onChange={on => set({ bots: on ? 'auto' : 'off' })}/>
    <details className="wg-tune-box"><summary>Tune the glasses</summary><p className="kp-muted">For whoever owns the glasses. These take effect when the next game starts; the same panel inside the glasses, and on any phone between turns, changes them at once.</p><TuningPanel disabled={disabled} values={value.tuning} onChange={change => set({ tuning: { ...value.tuning, ...change } })}/></details>
  </div>;
}
const STEPS = [['One wears the glasses', 'and hunts three cogs through a house that will not sit still.'], ['Everyone else is a gremlin', 'in its walls: phones leave traps, pull levers and pick pockets.'], ['Jump and the room sees it', 'The flinch meter scores every scare. Gentle turns have none.'], ['Then the glasses move on', 'to a different house. Most points at the end of the evening wins.']] as const;
export const client: GameClientModule<Held, Action, Settings, View, null> = {
  // The TV and the headset seat draw the house in 3D; a phone loads its camera only when it plays gremlin.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  SceneView: props => <Suspense fallback={null}><HouseScene {...props}/></Suspense>,
  LobbyView: props => <XrLobbyView {...props} title="Wall Gremlins" prefer="vr" phones="People on phones are gremlins in the walls of the house." note={null}>
    <div className="wg-lobby"><img src="/games/wall-gremlins/cover.webp" alt=""/><ol>{STEPS.map(([title, text], index) => <li key={title}><i>{index + 1}</i><b>{title}</b><span>{text}</span></li>)}</ol></div>
    <p className="pxr-lobby-note">One to sixty-three people on phones; more than {MAX_GREMLINS} share gremlins in packs. Alone or with one phone, computer gremlins fill the walls. First time in the glasses? A lesson of three pinches comes first. Charms: {Object.values(CHARMS).map(charm => charm.name).join(', ')}.</p>
  </XrLobbyView>,
  AudioView: Music,
  DisplayView: () => null,
  ControllerView: props => props.playerId === props.publicView.headsetId ? null : <Phone {...props}/>,
  SettingsView: Settings,
  InstructionsView: ({ role }) => <div className="wg-how"><h2>One in the house, the rest in its walls.</h2>
    <p><b>In the glasses:</b> look at a blue wisp and pinch to blink there. Find three cogs to wake the Great Door, then follow the gold wisps out through it. Your lantern shows fakes for what they are (a real cog is round; a fake has a bite out of its rim) and the eyes inside a trap. A pinch throws your boxing glove: bonk a trap to set it off safely, or a gremlin you catch peeking. If a paw goes for your pocket, look straight at it.</p>
    <p><b>On a phone:</b> you are a gremlin looking down into a room from your vent. Tap a trap, then a glowing ring. Pull the room’s lever to move the house about, cut the lights, pounce, pick a cog from their pocket, or wind up a clatterbug and drive it at them. Tap a vent on the plan to run there. Two gremlins landing something within {TUNING.comboMs / 1000} seconds is a combo. In a big room you share a gremlin: one holds the paw, the rest wind its spring.</p>
    {role === 'display' ? <p><b>The TV</b> shows what the wearer sees, the house with its lid off, and how hard they flinch.</p> : <p><b>Rather not wear them?</b> Pass when it is your turn, or switch on a gentle turn for no jump scares.</p>}</div>,
  ResultsView: ({ publicView, playerId }) => <div className="wg-results"><p className="kp-eyebrow">That’s the evening</p><h1>Wall Gremlins</h1><Standings view={publicView} me={playerId} limit={playerId ? 5 : 8}/></div>,
  prepare() {}, dispose() {},
};
export default client;
