/** A small, illustrated instrument for every pocket. This module never loads Three. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArcadeButton, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { XrSfx } from '../../../party-xr/src/sfx';
import { SOUNDS } from './audio';
import { Badge, Gains, Pips } from './hud';
import { KIND, KINDS, PAY, TIME, aimAt, clockText, clueText, deskOf, fitting, liarsFor, optionName, optionTargets, reachOf, suspect, worth, type Action, type Secret, type View } from './model';
import { headline, nameOf, recordOf, revealNow, seatOf, stageOf, standingOf, wearerName } from './show';

type Props = GameViewProps<unknown, Action, View, Secret | null>;
type Controls = { view: View; secret: Secret; playerId: string | null; pending: boolean; act(action: Action): void; tick(): void };
const orderText = (order: number[]) => order.map(n => `#${n + 1}`).join(' → ');

/** The same teal boiler and brass face as the TV. The pupils follow the wearer's pointing ray. */
function Bodge({ gaze = 0, grin = false }: { gaze?: number; grin?: boolean }) {
  return <svg className="ba-bodge" viewBox="0 0 106 88" aria-hidden="true">
    <g stroke="#0a1828" strokeWidth="3" strokeLinejoin="round">
      <path d="M47 24 54 7" stroke="#f3bd56" strokeWidth="5"/><circle cx="54" cy="8" r="6" fill="#ff7952"/>
      <rect x="4" y="34" width="98" height="27" rx="8" fill="#d99440"/>
      <rect x="13" y="17" width="80" height="67" rx="20" fill="#148488"/>
      <path d="M20 33Q24 23 37 23H74" fill="none" stroke="#5bd9bc" strokeLinecap="round"/>
      <rect x="22" y="29" width="62" height="30" rx="14" fill="#f3bc55"/>
      {[39, 67].map(x => <g key={x}>
        <circle cx={x} cy="44" r="12" fill="#fff6e5"/>
        <circle cx={x + 4 * gaze} cy="46" r="6" stroke="none" fill="#152339"/>
        <circle cx={x + 4 * gaze - 2} cy="43" r="2" stroke="none" fill="white"/>
      </g>)}
      <path d={grin ? 'M34 65 Q53 89 72 65Z' : 'M38 66 Q53 76 68 66 Q53 63 38 66Z'} fill="#fff6e5"/>
      <path d="M21 65H30M76 65H85" stroke="#ff9260" strokeLinecap="round" strokeWidth="5"/>
    </g>
  </svg>;
}

/** A draft can survive a reload during the same step. No role, clue or answer is stored. */
function readDraft(key: string) {
  try { return Number(sessionStorage.getItem(key) ?? -1); } catch { return -1; }
}
function Instrument({ view, secret, playerId, pending, act, tick, draft }: Controls & { draft: string }) {
  const [picked, setPicked] = useState(() => readDraft(draft));
  const rig = view.rig!, kind = KIND[KINDS[rig.kind]], step = view.done.length;
  const clue = (secret.bluff ?? secret.clues)[step], matches = fitting(clue ? [clue] : [], rig.options, step).filter(i => !view.done.includes(i));
  const flagged = secret.nudge >= 0, selected = flagged ? secret.nudge : picked, valid = !!rig.options[selected] && !view.done.includes(selected);
  const desk = deskOf(view, playerId), crew = !!view.crew.length && nameOf(view, view.advisers[desk]), lead = view.nudges.find(([id]) => id === desk);
  const machine = `Machine ${view.round + 1}/${view.rounds}`;
  const hover = view.grip?.[0] ?? (view.pose ? aimAt(reachOf(unpackPose(view.pose)), optionTargets(KINDS[rig.kind], rig.options.length), i => !view.done.includes(i)) : -1);
  function choose(i: number) {
    tick(); setPicked(i);
    try { sessionStorage.setItem(draft, String(i)); } catch { /* Optional on private browsers. */ }
  }
  useEffect(() => { if (flagged) try { sessionStorage.removeItem(draft); } catch { /* Optional. */ } }, [draft, flagged]);
  const send = (stamp: boolean) => act({ kind: 'nudge', turn: view.turn, round: view.round, step, option: selected, stamp });
  return <div className="ba-instrument">
    <div className="ba-readout">
      <div className="ba-head">
        <Bodge gaze={hover < 0 ? 0 : hover / (rig.options.length - 1) * 2 - 1}/>
        <div><small>{crew ? `${crew} · ${secret.voters}/${view.crew.filter(d => d === desk).length} voted` : machine}</small><h2>{kind.name}</h2></div>
        <output className="ba-counter" data-low={view.left < 7000}>{clockText(view.left)}</output>
      </div>
      <div className="ba-secret">
        <small>{secret.liar ? 'Liar · try this bluff' : 'Helper · say this clue'}</small>
        <h1>{clue && clueText(clue)}</h1>
        <p>{secret.liar ? `Truth is #${secret.answer![step] + 1}. Fool them for +${PAY.fooled}.` : `Match another clue. Right flag +${PAY.believed}.`}</p>
        <p>{secret.partners?.length ? `Also lying · ${nameOf(view, secret.partners[0])}` : `Clue fits ${matches.map(i => `#${i + 1}`).join(', ')}`}</p>
      </div>
      <div className="ba-signal">
        <span>{rig.steps > 1 ? `Pick ${step + 1}/2` : 'Pick one'}</span>
        <strong aria-live="polite">{view.grip ? `Holding #${hover + 1} · ${view.grip[1]}%` : view.scan ? `Scan · ${view.scan}` : hover >= 0 ? `Aiming at #${hover + 1}` : `Flag a ${kind.thing}`}</strong>
      </div>
    </div>
    <div className="ba-controls">
      <div className="ba-chips" data-count={rig.options.length} role="group" aria-label="Pick a number from the bench">
        {rig.options.map((option, i) => {
          const used = view.done.includes(i), flags = secret.votes?.[i] ?? view.nudges.filter(([, n]) => n === i).length;
          return <button type="button" key={i} data-on={selected === i} data-fits={matches.includes(i)} data-hover={hover === i}
            aria-label={`#${i + 1} ${optionName(option)}${used ? ', done' : ''}${flags ? `, ${flags} ${crew ? 'crew votes' : 'flags'}` : ''}`} aria-pressed={selected === i} disabled={pending || flagged || used} onClick={() => choose(i)}>
            <b>{used ? '✓' : i + 1}</b><Badge option={option}/><span>{optionName(option)}</span>
            {!!flags && <em aria-hidden="true">⚑{flags}</em>}
            {view.grip?.[0] === i && <span className="ba-hold" aria-hidden="true"><i style={{ width: view.grip[1] + '%' }}/></span>}
          </button>;
        })}
      </div>
      {flagged ? <div className="ba-locked" role="status"><h2>Flag on #{secret.nudge + 1}</h2>
        <p>{crew && lead ? `${crew} · leading flag #${lead[1] + 1}` : 'Make your case out loud!'}</p>
      </div> : <>
        <div className="ba-submit">
          <ArcadeButton tone="sun" disabled={!valid || pending} onClick={() => send(false)}>{valid ? `Plant my flag · #${selected + 1}` : 'Choose a part'}</ArcadeButton>
          {!secret.stamped && <ArcadeButton tone="sky" disabled={!valid || pending} onClick={() => send(true)}>{crew ? 'Stamp ×2' : 'Stamp +1'}</ArcadeButton>}
        </div>
        <p className="ba-foot">{secret.stamped ? 'Stamp used · one flag per step' : crew ? 'One stamp per turn · double vote and +1 on a hit' : 'Stamp once per turn for +1 on a hit'}</p>
      </>}
      <div className="ba-strip"><Pips view={view}/><span>{crew ? machine : !view.evidence.length ? flagged ? 'Watch their pick' : 'One flag per pick' : 'Your flags'}{view.evidence.length > 0 && ' · ' + recordOf(view, desk)}</span><strong>+{secret.earned}</strong></div>
    </div>
  </div>;
}

function Prediction({ view, secret, pending, act }: Controls) {
  const selected = secret.prediction, won = secret.payout;
  return <div className="ba-ballot">
    <div className="ba-readout">
      <div className="ba-head"><Bodge grin={selected >= 0}/><div><small>Predict now · +{PAY.predict}</small><h2>Who will they pick?</h2></div><output className="ba-counter" aria-label="Seconds to predict">{clockText(TIME.predict - view.t)}</output></div>
      <p>{view.result && `${view.result.ok ? 'Fixed' : 'Broken'}${won ? ` +${won.flags + won.stamp + won.machine}` : ''} · ${orderText(view.result.answer)}`}</p>
      <p>{selected < 0 ? 'Predict their pick. Tap once to lock.' : `Locked · ${nameOf(view, view.advisers[selected])}`}</p>
    </div>
    <div className="ba-predict" role="group" aria-label="Predict the accusation">
      {view.advisers.map((id, card) => <button key={id} type="button" data-card={card} data-on={selected === card} aria-pressed={selected === card} disabled={selected >= 0 || pending}
        onClick={() => act({ kind: 'predict', card, turn: view.turn })}>
        <b style={{ background: seatOf(view, id)?.color }}>{card + 1}</b><span>{nameOf(view, id)}</span><small>{recordOf(view, card)}</small>
      </button>)}
    </div>
  </div>;
}

export function Phone({ publicView, privateView, playerId, sendAction, serverNowMs, roundId, connected }: Props) {
  const view = publicView, secret = privateView;
  const previousPick = useRef<{ turn: number; card: number } | null>(null);
  useEffect(() => {
    if (privateView && privateView.prediction >= 0) previousPick.current = { turn: publicView.turn, card: privateView.prediction };
    if (previousPick.current?.turn !== publicView.turn) previousPick.current = null;
  }, [publicView.turn, privateView]);
  const sfx = useRef<XrSfx | null>(null), busy = useRef(false), [sending, setSending] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => {
    sfx.current = new XrSfx(SOUNDS);
    return () => { sfx.current?.dispose(); sfx.current = null; };
  }, []);
  const stage = stageOf(view), draft = `ba:${roundId}:${playerId}:${view.turn}:${view.round}:${view.done.length}`;
  useEffect(() => { setError(null); }, [draft, stage, view.phase]);
  const tick = () => sfx.current?.play('press');
  const pending = sending || connected === false;
  async function act(action: Action) {
    if (busy.current || pending) return;
    busy.current = true; setSending(true); setError(null); tick();
    try {
      const result = await sendAction(action);
      if (result.accepted) sfx.current?.play(action.kind === 'nudge' && action.stamp ? 'stamp' : 'nudge');
      else setError(result.reason ?? 'Try again.');
    } catch { setError('Connection lost. Try again.'); }
    finally { busy.current = false; setSending(false); }
  }
  const me = view.roster.findIndex(seat => seat.id === playerId), wearing = view.wearer === playerId, who = wearerName(view), now = serverNowMs(), liars = liarsFor(view.advisers.length);
  const sheet = (phase: string, content: ReactNode, detailed = false) => <div className="ba-phone" data-phase={phase} data-turn={view.turn} data-round={view.round} data-step={view.done.length}>
    {detailed ? content : <div className="ba-sheet">{content}</div>}
    {error && <StatusNotice tone="error">{error}</StatusNotice>}
  </div>;
  if (view.phase === 'handoff' || view.phase === 'ready') return sheet(view.phase, <>
    <Bodge/><small>Turn {view.index + 1} of {view.turns}</small>
    {wearing ? <><h1>Your turn in the glasses!</h1><p>Stay in place. Listen to the clues and pinch for one second. Scan once for help. Catch a liar for +3.</p>
      <ArcadeButton tone="lime" disabled={view.phase !== 'ready' || pending} onClick={() => void act({ kind: 'start', turn: view.turn })}>{view.phase === 'ready' ? 'Start my turn' : 'Put on the glasses'}</ArcadeButton>
      <ArcadeButton tone="ghost" disabled={pending} onClick={() => void act({ kind: 'skip', turn: view.turn })}>Skip my turn</ArcadeButton></>
    : <><h1>{who} has the glasses</h1><p>Keep this screen private. {liars === 1 ? 'One adviser lies.' : view.crew.length ? 'Two crews lie.' : 'Two advisers lie.'} Shout a clue or bluff, then flag a part each step.</p>
      {!!view.crew.length && <p>Your crew, <b>{nameOf(view, suspect(view, playerId))}</b>, shares one role. Each vote helps choose its flag. Your points are yours.</p>}
      {now - view.phaseAt >= 12000 && <ArcadeButton tone="ghost" disabled={pending} onClick={() => void act({ kind: 'skip', turn: view.turn })}>Skip {who}</ArcadeButton>}</>}
  </>);
  if (view.phase === 'paused') return sheet('paused', <><Bodge/><h1>Paused</h1><p>Waiting for the glasses. The timer has stopped.</p></>);
  if (view.phase === 'finale' || view.phase === 'done') return sheet('finale', <>
    <small>Final scores</small><h1>{standingOf(view, playerId)}</h1>
    {view.phase === 'finale' && <ArcadeButton tone="lime" disabled={pending} onClick={() => void act({ kind: 'again', turn: view.turn })}>Play again</ArcadeButton>}
    <Gains view={view} me={playerId}/>
  </>);
  const reveal = revealNow(view, now), line = headline(view, now);
  if (reveal) {
    const identity = suspect(view, playerId), report = view.reveal!, gain = report.gains[me] ?? 0;
    const sums = reveal.beat === 'sums';
    const role = wearing ? 'Inventor' : identity && report.liars.includes(identity) ? 'You were lying' : 'You were helping';
    const pick = previousPick.current?.turn === view.turn ? view.advisers[previousPick.current.card] : null;
    return sheet('recap', <>
      <Bodge grin={report.caught}/><small>{sums && !report.abandoned ? role : line.eyebrow}</small>
      <h1>{sums && !report.abandoned ? `You earned +${gain}` : line.title}</h1>
      {pick && !report.abandoned && <p>{pick === report.accused ? `You called it! +${PAY.predict} for predicting ${nameOf(view, pick)}.` : `Your prediction was ${nameOf(view, pick)}.`}</p>}
      {sums && <>{view.next && <p>{view.next === playerId ? 'You wear the glasses next!' : `Next up · ${nameOf(view, view.next)}`}</p>}<h2>{standingOf(view, playerId)}</h2><Gains view={view} me={playerId}/></>}
    </>);
  }
  if (!secret) return sheet('wearer', <>
    <Bodge grin={!!view.result?.ok}/><small>Wearing the glasses</small><h1>{stage === 'accuse' ? 'Catch a liar' : view.rig ? KIND[KINDS[view.rig.kind]].name : 'At the bench'}</h1>
    <p>{view.result ? view.result.ok ? `+${worth(view.rig!.steps)} points!` : line.title : 'Point and pinch in the glasses.'}</p><Pips view={view}/>
  </>);
  const controls = { view, secret, playerId, act, pending, tick }, award = secret.payout;
  if (stage === 'accuse') return sheet('accuse', <>
    <Bodge grin={secret.prediction >= 0}/><small>Predictions closed</small><h1>Watch the accusation!</h1>
    <p>{secret.prediction < 0 ? 'No prediction this turn.' : `Locked · ${nameOf(view, view.advisers[secret.prediction])}`}</p>
    <p>{who} has {clockText(view.left)}s to pick a liar.</p>
  </>);
  if (view.result && view.round + 1 === view.rounds) return sheet('predict', <Prediction {...controls}/>, true);
  if (view.result) return sheet('result', <>
    <Bodge grin={view.result.ok}/><small>Machine {view.round + 1}/{view.rounds}</small><h1>{line.title}</h1>
    <p>Right answer · {orderText(view.result.answer)}</p>
    {secret.nudge >= 0 && <p>You flagged #{secret.nudge + 1}.</p>}
    {award && <div className="ba-payout" role="group" aria-label="Points this machine">
      {(['flags', 'stamp', 'machine'] as const).map(item => <div key={item} data-paid={award[item] > 0}>
        <small>{item}</small><b>+{award[item]}</b>
      </div>)}
    </div>}
    <h2>+{secret.earned} this turn</h2><Pips view={view}/>
  </>);
  return sheet('advice', <Instrument key={draft} {...controls} draft={draft}/>, true);
}
