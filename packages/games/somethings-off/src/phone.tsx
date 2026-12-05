/**
 * A phone's controls over its own 3D view of the cabinet. While the wearer memorises, tap a thing and choose what to do
 * to it; in the hunt, rattle things to set bait or to dare; then watch the reveal. The glasses' seat draws nothing here.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ArcadeButton, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { useSlowed } from '../../../party-xr/src/react';
import { Caption, Heard, Pips, standings } from './hud';
import { KIND, KINDS, PAY, PER_BAY, RATTLES, THINGS, clockText, deed, kindValue, lookName, meddled, saltOf, whyNot, type Action, type Secret, type View } from './model';
import { nameOf, playing, revealNow, wearerName } from './show';
import { slotAt, store } from './store';

type Props = GameViewProps<unknown, Action, View, Secret | null>;
const SWAP = KINDS.indexOf('swap'), capital = (text: string) => text[0].toUpperCase() + text.slice(1);
export function Phone({ publicView, privateView, playerId, sendAction, serverNowMs }: Props) {
  const both = useMemo(() => ({ view: publicView, secret: privateView }), [publicView, privateView]), { view, secret } = useSlowed(both, 100);
  const [selected, setSelected] = useState(-1), [swap, setSwap] = useState(false), [zoom, setZoom] = useState(-1), [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), tray = useRef<HTMLDivElement>(null), down = useRef<{ x: number; y: number } | null>(null);
  const live = playing(view), stage = live ? view.stage : null, hunting = stage === 'hunt', mine = secret?.changes.find(change => change.by === playerId), meddling = !!secret && (stage === 'study' || stage === 'dark') && !mine?.applied;
  const chapter = `${view.turn}|${live ? hunting ? 'hunt' : 'meddle' : view.phase}`;
  useEffect(() => { setSelected(-1); setSwap(false); setZoom(-1); setError(null); }, [chapter]);
  const busy = meddling || hunting && !!secret; store.selected = busy ? selected : -1; store.swap = swap; store.zoom = busy ? zoom : -1;
  // Tell the 3D view how much of the screen these controls cover, so it frames the cabinet in what is left.
  useLayoutEffect(() => {
    const box = root.current?.getBoundingClientRect(), over = tray.current?.getBoundingClientRect(), bar = top.current?.getBoundingClientRect(); if (!box) return;
    const side = !!over && over.left - box.left > box.width * .3;
    store.pad.top = bar ? bar.bottom - box.top : 0; store.pad.bottom = over && !side ? box.bottom - over.top : 0; store.pad.right = over && side ? box.right - over.left : 0; store.pad.left = 0;
  });
  if (playerId === view.headsetId) return null;

  const act = async (action: Action) => { const result = await sendAction(action); setError(result.accepted ? null : result.reason ?? 'That did not go through.'); return result.accepted; };
  const me = view.roster.findIndex(seat => seat.id === playerId), wearing = view.wearer === playerId, who = wearerName(view), color = view.roster[me]?.color, now = serverNowMs();
  const tap = (event: PointerEvent<HTMLDivElement>) => {
    const from = down.current, box = event.currentTarget.getBoundingClientRect(); down.current = null;
    if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) > 14 || !busy) return;
    const slot = slotAt(event.clientX - box.left, event.clientY - box.top, zoom >= 0 ? 64 : 48); store.sfx?.play('press'); setError(null);
    if (slot < 0) { if (zoom >= 0) setZoom(-1); else { setSelected(-1); setSwap(false); } return; }
    if (meddling && swap && selected >= 0 && slot !== selected) { setSwap(false); void act({ kind: 'pick', turn: view.turn, slot: selected, change: SWAP, other: slot }); return; }
    setZoom(Math.floor(slot / PER_BAY));
    setSelected(slot);
  };
  const touch = <div className="so-touch" onPointerDown={event => { down.current = { x: event.clientX, y: event.clientY }; }} onPointerUp={tap} onPointerCancel={() => { down.current = null; }}/>;
  const sheet = (phase: string, children: ReactNode) => <div className="so-phone" ref={root} data-phase={phase}><div className="so-tray so-sheet" ref={tray}>{children}{error && <StatusNotice tone="error">{error}</StatusNotice>}</div></div>;

  if (view.phase === 'handoff' || view.phase === 'ready') return sheet(view.phase, <>
    <p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p>
    {wearing ? <><h1>You have the glasses!</h1><p>Put them on and stand where you can turn a little. You get 20 seconds to memorise the cabinet, then everyone else changes one thing each.</p>
      <div className="kp-row"><ArcadeButton size="lg" tone="lime" disabled={view.phase !== 'ready'} onClick={() => void act({ kind: 'start', turn: view.turn })}>{view.phase === 'ready' ? 'Start my turn' : 'Waiting for the glasses…'}</ArcadeButton><ArcadeButton tone="ghost" onClick={() => void act({ kind: 'skip', turn: view.turn })}>Skip my turn</ArcadeButton></div></>
      : <><h1>{who} has the glasses</h1><p><b className="so-swatch" style={{ background: color }}/> While they memorise the cabinet, pick <b>one thing</b> and what to do to it. Bold changes are worth 1 if they survive; subtle ones 2 or 3.</p>
        {now - view.phaseAt >= 12000 && <ArcadeButton tone="ghost" onClick={() => void act({ kind: 'skip', turn: view.turn })}>Skip {who}</ArcadeButton>}</>}
  </>);
  if (view.phase === 'finale' || view.phase === 'done') return sheet('finale', <>
    <p className="kp-eyebrow">Final scores</p><ol className="so-gains">{standings(view).filter(row => !row.bot).map(row => <li key={row.id} data-me={row.id === playerId}><b style={{ background: row.color }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol>
    {view.phase === 'finale' && <ArcadeButton size="lg" tone="lime" onClick={() => void act({ kind: 'again', turn: view.turn })}>Play again</ArcadeButton>}
  </>);
  if (view.phase === 'recap') {
    const told = revealNow(view, now), reveal = view.reveal!, own = reveal.items.find(item => item.by === playerId);
    return <div className="so-phone" ref={root} data-phase="recap"><div className="so-tray so-sheet" ref={tray}>{told && told.index < reveal.items.length ? <Caption view={view} index={told.index}/> : <>
      <p className="kp-eyebrow">{reveal.abandoned ? 'Turn abandoned' : wearing ? reveal.sweep ? 'A clean sweep!' : `You found ${view.tally.found} of ${reveal.items.length}` : own ? own.found ? `${who} caught you` : 'You got away with it!' : 'Turn over'}</p>
      <p className="so-gain kp-numeral">+{reveal.gains[me] ?? 0}</p><p>{reveal.wrongs} wrong guess{reveal.wrongs === 1 ? '' : 'es'} this turn{reveal.wrongs && !wearing ? `: +${reveal.wrongs * PAY.room} each for the room` : ''}.</p></>}</div></div>;
  }

  // A live turn.
  const look = selected >= 0 && secret ? secret.now[selected] : null, theirs = selected >= 0 ? secret?.changes.find(change => change.a === selected || change.b === selected) : undefined, rival = theirs && theirs.by !== playerId ? theirs : undefined;
  const did = mine && secret ? deed(KINDS[mine.kind], secret.base[mine.a], mine.applied ? secret.now[mine.a] : meddled(secret.now[mine.a], KINDS[mine.kind], saltOf(mine.a, view.turn)), mine.b === undefined ? undefined : secret.base[mine.b]) : '';
  const hot = hunting && !!mine && !mine.found && [store.aimed, store.gazed].some(slot => slot >= 0 && (slot === mine.a || slot === mine.b));
  const accused = view.events.some(event => event.k === 'wrong' && event.s === selected), cooling = (secret?.cool ?? 0) > 0;
  const choose = (kind: number) => { store.sfx?.play('press'); setError(null); if (kind === SWAP) { setSwap(true); return; } setSwap(false); void act({ kind: 'pick', turn: view.turn, slot: selected, change: kind }); };
  const rattle = async () => { store.sfx?.play('press'); if (await act({ kind: 'rattle', turn: view.turn, slot: selected })) setSelected(-1); };
  return <div className="so-phone" ref={root} data-phase={view.phase} data-stage={stage ?? 'none'} data-hot={hot}>
    {touch}
    <div className="so-top" ref={top}>
      <p className="so-goal" data-alarm={hot}>{!secret ? wearing ? 'You have the glasses: eyes up!' : 'Watch the cabinet' : hot ? 'They are looking right at it!' : stage === 'study' ? mine ? 'Chosen. Change your mind?' : 'Pick a thing to mess with' : stage === 'dark' ? mine?.applied ? 'Done! Shh…' : mine ? 'Chosen. Here it comes…' : 'Hurry: pick something!' : mine?.found ? 'Caught! Set some bait' : 'Stay cool. Rattle to set bait'}</p>
      {stage && <output className="so-time kp-numeral" data-low={stage !== 'study' && view.left <= 10000}>{stage === 'dark' ? view.locked < view.saboteurs ? clockText(view.left) : '…' : clockText(view.left)}</output>}
    </div>
    {view.phase === 'paused' && <p className="so-toast">Paused: the glasses are off</p>}
    {!secret ? <div className="so-tray" ref={tray}><p className="so-hint">{wearing ? 'Everything you need is in the glasses. Point at what changed and pinch.' : 'You are watching this turn.'}</p>{hunting && <Heard view={view}/>}</div>
    : meddling ? <div className="so-tray" ref={tray} data-zoomed={zoom >= 0}>
      {look ? <>
        <div className="so-tray-head">{zoom >= 0 && <button type="button" className="so-back" onClick={() => { store.sfx?.play('press'); setZoom(-1); }}>‹ All</button>}<h2>{capital(lookName(look))}</h2></div>
        {rival ? <p className="so-hint">{nameOf(view, rival.by)} got there first. Pick another.</p> : swap ? <p className="so-hint" data-strong="true">Now tap the thing it trades places with.</p>
          : <div className="so-kinds">{KINDS.map((kind, index) => { const why = whyNot(kind, look), on = !!mine && mine.a === selected && mine.kind === index; return <button type="button" key={kind} data-on={on} disabled={!!why} title={why ?? KIND[kind].hint} onClick={() => choose(index)}><b>{KIND[kind].label}</b><i>+{KIND[kind].value}</i></button>; })}</div>}
      </> : <p className="so-hint" data-strong="true">Tap a thing in the cabinet.</p>}
      <p className="so-mine" data-set={!!mine}>{mine ? <>You {did}. <b>+{kindValue(mine.kind)}</b> if it survives.</> : stage === 'dark' ? `The dark picks for you in ${clockText(view.left)}` : 'Bold is worth 1, subtle up to 3.'}</p>
      {error && <StatusNotice tone="error">{error}</StatusNotice>}
    </div>
    : <div className="so-tray" ref={tray}>
      {hunting ? <>
        <div className="so-tray-head">{zoom >= 0 && <button type="button" className="so-back" onClick={() => { store.sfx?.play('press'); setZoom(-1); }}>‹ All</button>}<p className="so-mine" data-set="true" data-found={!!mine?.found}>{mine ? mine.found ? <>{who} caught you: you {did}.</> : <>Still hidden: you {did}. <b>+{kindValue(mine.kind) + mine.dares * PAY.dare}</b> if it survives.</> : 'Your change is in there somewhere.'}</p></div>
        <div className="so-rattle"><ArcadeButton size="lg" tone={theirs && !rival ? 'coral' : 'sun'} disabled={!look || !!rival || !!theirs?.found || accused || cooling || !secret.left} onClick={() => void rattle()}>
          {!secret.left ? 'No rattles left' : !look ? 'Tap a thing to rattle it' : rival ? `${nameOf(view, rival.by)}’s handiwork` : theirs?.found || accused ? 'They know about that one' : cooling ? 'Wait…' : theirs ? 'Dare: rattle your own' : `Bait: rattle the ${THINGS[look[0]].name}`}</ArcadeButton><Pips on={secret.left} of={RATTLES}/></div>
        <p className="so-hint">{theirs && !rival ? `A dare: +${PAY.dare} more if it still survives.` : `Bait: +${PAY.decoy + PAY.room} if they accuse it within 8 seconds.`}</p>
      </> : <><p className="so-mine" data-set="true">You {did}.</p><p className="so-hint">The others are still at it. {who} can hear every change, but not where.</p><Heard view={view}/></>}
      {error && <StatusNotice tone="error">{error}</StatusNotice>}
    </div>}
  </div>;
}
