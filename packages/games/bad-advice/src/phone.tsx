/**
 * A phone's controls over its own 3D view of the workshop. An adviser's phone shows its part (a clue, or the right thing
 * and the word LYING) and the row of things to plant one flag on; then it gets out of the way so the 3D view can show
 * what happens. Whoever wears the glasses gets Start and Skip on theirs, and nothing else.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArcadeButton, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { useSlowed } from '../../../party-xr/src/react';
import { Badge, Gains, Pips } from './hud';
import { KIND, KINDS, ORDINAL, PAY, clockText, clueText, liarsFor, optionName, worth, type Action, type Secret, type View } from './model';
import { headline, nameOf, revealNow, solo, stageOf, wearerName } from './show';
import { store } from './store';

type Props = GameViewProps<unknown, Action, View, Secret | null>;
export function Phone({ publicView, privateView, playerId, sendAction, serverNowMs }: Props) {
  const both = useMemo(() => ({ view: publicView, secret: privateView }), [publicView, privateView]), { view, secret } = useSlowed(both, 100);
  const [picked, setPicked] = useState(-1), [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), tray = useRef<HTMLDivElement>(null);
  // A pick made while the contraption is still rising has to survive into the advice: the two are one chapter.
  const stage = stageOf(view), chapter = `${view.turn}|${view.round}|${stage === 'intro' ? 'advice' : stage}|${view.phase}`, choosing = !!secret && (stage === 'intro' || stage === 'advice') && secret.nudge < 0;
  useEffect(() => { setPicked(-1); setError(null); }, [chapter]);
  store.picked = choosing ? picked : -1;
  // Tell the 3D view how much of the screen these controls cover, so it frames the workshop in what is left.
  useLayoutEffect(() => {
    const box = root.current?.getBoundingClientRect(), over = tray.current?.getBoundingClientRect(), bar = top.current?.getBoundingClientRect(); if (!box) return;
    const side = !!over && over.left - box.left > box.width * .3;
    store.pad.top = bar ? bar.bottom - box.top : 0; store.pad.bottom = over && !side ? box.bottom - over.top : 0; store.pad.right = over && side ? box.right - over.left : 0; store.pad.left = 0;
  });
  if (playerId === view.headsetId) return null;

  const act = async (action: Action) => { store.sfx?.play('press'); const result = await sendAction(action); setError(result.accepted ? null : result.reason ?? 'That did not go through.'); return result.accepted; };
  const me = view.roster.findIndex(seat => seat.id === playerId), wearing = view.wearer === playerId, who = wearerName(view), now = serverNowMs(), liars = liarsFor(view.advisers.length);
  const sheet = (phase: string, children: ReactNode) => <div className="ba-phone" ref={root} data-phase={phase}><div className="ba-tray ba-sheet" ref={tray}>{children}{error && <StatusNotice tone="error">{error}</StatusNotice>}</div></div>;

  if (view.phase === 'handoff' || view.phase === 'ready') return sheet(view.phase, <>
    <p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p>
    {wearing ? <><h1>You have the glasses!</h1><p>Put them on and face somewhere you can reach out. The others will tell you what to do. {liars === 1 ? 'One of them is' : `${liars} of them are`} lying.</p>
      <div className="kp-row"><ArcadeButton size="lg" tone="lime" disabled={view.phase !== 'ready'} onClick={() => void act({ kind: 'start', turn: view.turn })}>{view.phase === 'ready' ? 'Start my turn' : 'Waiting for the glasses…'}</ArcadeButton><ArcadeButton tone="ghost" onClick={() => void act({ kind: 'skip', turn: view.turn })}>Skip my turn</ArcadeButton></div></>
      : <><h1>{who} has the glasses</h1><p>When it starts, this phone shows you a secret: a <b>clue</b> to shout, or that <b>you are lying</b>. Keep it to yourself.</p>
        {now - view.phaseAt >= 12000 && <ArcadeButton tone="ghost" onClick={() => void act({ kind: 'skip', turn: view.turn })}>Skip {who}</ArcadeButton>}</>}
  </>);
  if (view.phase === 'finale' || view.phase === 'done') return sheet('finale', <>
    <p className="kp-eyebrow">Final scores</p><Gains view={view} me={playerId} people/>
    {view.phase === 'finale' && <ArcadeButton size="lg" tone="lime" onClick={() => void act({ kind: 'again', turn: view.turn })}>Play again</ArcadeButton>}
  </>);
  if (view.phase === 'recap') {
    const told = revealNow(view, now), reveal = view.reveal!, line = headline(view, now), lied = reveal.liars.includes(playerId ?? '');
    return <div className="ba-phone" ref={root} data-phase="recap"><div className="ba-tray ba-sheet ba-low" ref={tray}>{told && told.beat !== 'sums' ? <><p className="kp-eyebrow">{line.eyebrow}</p><h1>{line.title}</h1></> : <>
      <p className="kp-eyebrow">{reveal.abandoned ? 'Turn abandoned' : wearing ? reveal.caught ? 'You caught a liar!' : 'The liar got away' : lied ? reveal.accused === playerId ? `${who} caught you` : 'You got away with it!' : reveal.accused === playerId ? 'Accused, and innocent!' : 'Turn over'}</p>
      <p className="ba-gain kp-numeral">+{reveal.gains[me] ?? 0}</p><p>{reveal.liars.map(id => nameOf(view, id)).join(' and ')} {reveal.liars.length > 1 ? 'were' : 'was'} lying.</p></>}</div></div>;
  }

  // A live turn.
  const rig = view.rig, kind = rig ? KIND[KINDS[rig.kind]] : null, result = stage === 'result' ? view.result : null, flagged = secret && rig && secret.nudge >= 0 ? rig.options[secret.nudge] : null;
  const goal = !secret ? wearing ? 'You have the glasses: eyes up!' : `Watching ${who}` : stage === 'accuse' ? secret.liar ? 'Look innocent' : `Who will ${who} accuse?` : result ? result.ok ? 'It worked!' : kind?.flop ?? '' : secret.liar ? 'Lie! Send them wrong' : 'Shout your clue!';
  return <div className="ba-phone" ref={root} data-phase={view.phase} data-stage={stage ?? 'none'}>
    <div className="ba-top" ref={top}>
      <p className="ba-goal">{goal}</p>
      {(stage === 'advice' || stage === 'accuse') && <output className="ba-time kp-numeral" data-low={view.left <= 8000}>{clockText(view.left)}</output>}
    </div>
    {view.phase === 'paused' && <p className="ba-toast">Paused: the glasses are off</p>}
    {!secret || !rig || !kind ? <div className="ba-tray ba-low" ref={tray}><p className="ba-hint">{wearing ? `Everything you need is in the glasses${alone(view) ? '.' : ', and in what they shout.'}` : secret?.liar ? `You lied${secret.partners?.length ? ` with ${secret.partners.map(id => nameOf(view, id)).join(' and ')}` : ''}. If ${who} points at you, it costs you ${PAY.escape}.` : secret ? `If ${who} picks a liar, they score ${PAY.catch}. If not, the liar does.` : 'You are watching this turn.'}</p><Pips view={view}/></div>
    : result ? <div className="ba-tray ba-low" ref={tray}><p className="ba-mine">{result.ok ? secret.liar ? 'Foiled. Nothing for you this time.' : <>Good advice: <b>+{PAY.help}</b> for you{result.answer.includes(secret.nudge) && <>, <b>+{PAY.believed}</b> for your flag</>}.</> : secret.liar ? <>Lovely. <b>+{worth(view.round)}</b> for you{secret.nudge >= 0 && secret.nudge === result.chosen && <>, <b>+{PAY.fooled}</b> for your flag</>}.</> : 'Somebody sent them wrong. Was it you?'}</p><Pips view={view}/></div>
    : <div className="ba-tray" ref={tray}>
      {/* The same words in the same ink for both parts: a glance across the sofa should not give the liar away. */}
      <p className="ba-role">Contraption {view.round + 1}: you are <b>{secret.liar ? 'LYING' : 'HELPING'}</b></p>
      {secret.liar ? <>
        <ul className="ba-clues">{secret.answer?.map((option, step) => <li key={step}><i>{rig.steps > 1 ? step ? 'Then' : 'First' : 'It is'}</i><Badge option={rig.options[option]}/><b>the {optionName(rig.options[option])}</b><em>{ORDINAL[option]} from left</em></li>)}</ul>
        <p className="ba-hint">{secret.partners?.length ? `${secret.partners.map(id => nameOf(view, id)).join(' and ')} is lying too. ` : ''}They were told: {secret.told?.map(([id, clues]) => `${nameOf(view, id)}: “${clues.map(clue => clueText(clue)).join(' ')}”`).join(' ')}</p>
      </> : <>
        <ul className="ba-clues">{secret.clues.map((clue, step) => <li key={step}>{rig.steps > 1 && <i>{step ? 'Then' : 'First'}</i>}<b>{clueText(clue)}</b></li>)}</ul>
        <p className="ba-hint">True, but not the whole truth. Guess the rest if you dare.</p>
      </>}
      <div className="ba-chips" role="group" aria-label={`Plant your flag on a ${kind.thing}`}>{rig.options.map((option, index) => <button type="button" key={index} data-on={flagged ? secret.nudge === index : picked === index} disabled={!!flagged || view.done.includes(index)} aria-label={`${optionName(option)}, ${ORDINAL[index]} from left`} onClick={() => { store.sfx?.play('press'); setPicked(picked === index ? -1 : index); }}><Badge option={option}/></button>)}</div>
      {flagged ? <p className="ba-mine">Your flag is on the <b>{optionName(flagged)}</b> {kind.thing}.</p>
        : <ArcadeButton tone="sun" disabled={picked < 0} onClick={() => void act({ kind: 'nudge', turn: view.turn, round: view.round, option: picked })}>{picked < 0 ? `Tap a ${kind.thing} to flag it` : `Plant my flag on the ${optionName(rig.options[picked])}`}</ArcadeButton>}
      {error && <StatusNotice tone="error">{error}</StatusNotice>}
    </div>}
  </div>;
}
const alone = solo;
