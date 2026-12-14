/**
 * The TV's overlay on the workshop: who is advising, the clock, how the contraptions have gone, a caption for the moment
 * and the cards between turns. It is given the public view only, so it cannot show an answer or a role before the game
 * has told everyone. Also the paint-and-badge chip the phones share.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { ResultsViewProps } from '../../../party-ui/src/index';
import { XR_TURN_DEFAULTS } from '../../../party-xr/src/turns';
import { COLORS, PAINT, SYMBOLS, TIME, clockText, liarsFor, worth, type Option, type View } from './model';
import { headline, kindOf, nameOf, recordOf, revealNow, seatOf, solo, stageOf, standingOf, standings, wearerName } from './show';

const STAR = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 4.4 : 10; return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`; }).join(' ');
const SHAPES = [<polygon key="star" points={STAR}/>, <path key="moon" d="M3.2-8.9A9.4 9.4 0 1 0 3.2 8.9 7.3 7.3 0 1 1 3.2-8.9Z"/>, <polygon key="bolt" points="1.5,-10 -5.5,1 -.8,1 -3,10 5.5,-2 .8,-2 4.5,-10"/>];
/** A thing's paint and badge, as it is on the bench. */
export const Badge = ({ option }: { option: Option }) => <span className="ba-badge" style={{ background: PAINT[option[0]] }} role="img" aria-label={`${COLORS[option[0]]} ${SYMBOLS[option[1]]}`}><svg viewBox="-12 -12 24 24" aria-hidden="true">{SHAPES[option[1]]}</svg></span>;
export const Pips = ({ view }: { view: View }) => <span className="ba-pips" aria-label={`${view.tally.filter(Boolean).length} of ${view.rounds} worked`}>{Array.from({ length: view.rounds }, (_, index) => <i key={index} data-state={index < view.tally.length ? view.tally[index] ? 'ok' : 'bad' : index === view.tally.length && stageOf(view) && stageOf(view) !== 'accuse' ? 'now' : 'todo'}/>)}</span>;
const scoreColumns = (count: number) => Math.min(3, Math.ceil(count / 11));
export function Gains({ view, me }: { view: View; me?: string | null }) {
  const people = standings(view), columns = scoreColumns(people.length);
  let rank = 1;
  return <ol className="ba-gains" data-columns={columns} style={{ '--ba-rows': Math.ceil(people.length / columns) } as CSSProperties}>
    {people.map((row, i) => {
      if (i && people[i - 1].score !== row.score) rank = i + 1;
      return <li key={row.id} data-me={row.id === me} data-win={!view.reveal && rank === 1}>
        <b style={{ background: row.color }}>{rank}</b>
        <span>{row.name}</span><em>{row.gain > 0 && `+${row.gain}`}</em><strong>{row.score}</strong>
      </li>;
    })}
  </ol>;
}

export function Results({ outcome, publicView: view, playerId, isHost }: ResultsViewProps<View>) {
  const count = outcome.rows.length, personal = !isHost && count > 1 && standingOf(view, playerId);
  return <div className="ba-results" data-many={count > 33}>
    <p className="kp-eyebrow">Bad Advice · Final scores</p>
    <h1>{count === 1 ? `${outcome.rows[0].score} points!` : outcome.winners.length === 1
      ? `${nameOf(view, outcome.winners[0])} wins!` : `${outcome.winners.length} inventors share the win!`}</h1>
    {personal && <strong>{personal}</strong>}
    <Gains view={{ ...view, reveal: undefined }} me={playerId}/>
  </div>;
}

export function TvHud({ view, color, serverNowMs }: { view: View; color?: string; serverNowMs(): number }) {
  const now = serverNowMs(), who = wearerName(view), alone = solo(view), stage = stageOf(view), kind = kindOf(view), told = revealNow(view, now), line = headline(view, now);
  const robots = view.advisers.every(id => seatOf(view, id)?.bot), liars = liarsFor(view.advisers.length), crews = !!view.crew.length, suspects = crews ? 'crews' : 'advisers';
  let card: ReactNode = null, caption: ReactNode = null;
  if (view.phase === 'handoff' || view.phase === 'ready') card = <div className="ba-card ba-briefing">
    <img alt="" src="/games/bad-advice/cover.webp" width="640" height="360"/>
    <p className="kp-eyebrow">Bad Advice · Turn {view.index + 1} of {view.turns}</p>
    <h1>{alone ? 'Glasses on!' : `${who}, glasses on!`}</h1>
    <p>{robots ? 'Listen to the three robots.' : crews ? 'Your crew votes for one flag per step.' : 'Shout your clue and send a flag from your phone.'} <b>{liars === 1 ? 'One adviser lies.' : `Two ${suspects} lie.`}</b></p>
    <p>Point and pinch for one second. Save a scan for a tricky choice. Catch a liar at the end.</p>
    <strong>{view.left ? `Turn passes in ${clockText(view.left)}s` : view.phase === 'ready' ? `Pinch or wait ${clockText(XR_TURN_DEFAULTS.readyMs - now + view.phaseAt)}s` : 'Waiting for the glasses…'}</strong>
  </div>;
  else if (view.phase === 'paused') card = <div className="ba-card ba-card-small"><h1>Paused</h1><p>Put the glasses back on to continue.</p></div>;
  else if (told?.beat === 'sums' || view.phase === 'finale' || view.phase === 'done') {
    const turn = told?.beat === 'sums', people = standings(view), best = people[0]?.score ?? 0, winners = people.filter(row => row.score === best), reveal = view.reveal;
    card = <div className={`ba-card ${turn ? 'ba-sums' : 'ba-finale'}`} data-count={scoreColumns(people.length)} data-many={people.length > 33}>
      <p className="kp-eyebrow">{turn ? `Turn ${view.index + 1} of ${view.turns} · ${view.tally.filter(Boolean).length}/${view.rounds} machines solved${view.next ? ` · Next up · ${nameOf(view, view.next)}` : ''}` : 'Final scores'}</p>
      <h1>{turn && reveal ? reveal.abandoned ? 'Turn abandoned' : reveal.caught ? `${who} caught ${nameOf(view, reveal.accused)}!` : `${reveal.liars.map(id => nameOf(view, id)).join(' & ')} got away!`
        : people.length === 1 ? `${best} points!` : winners.length === 1 ? `${winners[0].name} wins!` : `${winners.length} inventors share the win!`}</h1>
      <Gains view={turn ? view : { ...view, reveal: undefined }}/>
      {!turn && <p>{alone ? 'Pinch Play again in the glasses.' : 'Play again on a phone to give the next inventors a turn.'}</p>}
    </div>;
  }
  else if (stage === 'intro' && kind) caption = <><p className="kp-eyebrow">{kind.name} · +{worth(view.rig!.steps)} points</p><h2>{line.footer}</h2><p>{robots ? 'The robots are about to give their advice.' : 'Check your phone for a secret clue.'}</p></>;
  else if (stage === 'advice' && kind) caption = <><p className="kp-eyebrow">{kind.name} · {liars} {liars === 1 ? 'liar' : 'liars'}</p><h2>{line.eyebrow}</h2>
    <p>{view.scan ? `True clue · ${view.scan}` : view.grip ? `Holding #${view.grip[0] + 1} · ${view.grip[1]}%` : robots ? 'Three robots. Only two tell the truth.' : crews ? 'Shout! Each crew votes for one flag.' : 'Shout your clue and plant a flag!'}</p></>;
  else if (stage === 'result' && view.result) caption = <>
    <p className="kp-eyebrow">{line.eyebrow}</p><h2>{line.title}</h2>
    <p>Right {view.result.answer.length > 1 ? 'order' : 'pick'} · {view.result.answer.map(i => `#${i + 1}`).join(' → ')}{!robots && view.round + 1 === view.rounds && ` · Predict the accusation · ${clockText(TIME.predict - view.t)}s`}</p>
  </>;
  else if (stage === 'accuse') caption = <><p className="kp-eyebrow">Catch a liar · +3 points</p><h2>{who}, who lied?</h2><p>{robots ? 'Check their flags.' : `${view.ballots} predictions in.`} Pinch and hold one card.</p></>;
  else if (told) caption = <><p className="kp-eyebrow">{line.eyebrow}</p><h2>{line.title}</h2></>;
  return <div className="ba-hud" data-phase={view.phase} data-stage={stage ?? 'none'} data-turn={view.turn}>
    {!card && <ol className="ba-advisers" aria-label="Advisers">{view.advisers.map((id, index) => {
      const seat = seatOf(view, id), flag = view.nudges.find(([desk]) => desk === index), said = view.rig ? view.says.find(([desk]) => desk === index)?.[1] : undefined;
      return <li key={id}><b style={{ background: seat?.color }}/><span>{seat?.name}</span>
        {flag && view.rig ? <strong>{view.stamps.includes(index) && '★ '}#{flag[1] + 1} <Badge option={view.rig.options[flag[1]]}/></strong> : <em>{stage === 'accuse' || told ? recordOf(view, index) : seat?.bot ? 'Bot' : crews ? `${view.crew.filter(d => d === index).length} players` : '…'}</em>}
        {said && <q>{said}</q>}</li>;
    })}</ol>}
    {stage && !card && <div className="ba-status">
      <p className="ba-stage" data-stage={stage} style={{ borderColor: color }}>{stage === 'accuse' ? 'Who lied?' : `Machine ${view.round + 1} of ${view.rounds}`}</p>
      {(stage === 'advice' || stage === 'accuse') && <output className="ba-clock kp-numeral" data-low={view.left <= 6800} aria-label="Time left">{clockText(view.left)}</output>}
      <Pips view={view}/>
    </div>}
    {caption && <div className="ba-caption" key={`${view.turn}|${view.round}|${stage}|${told?.beat}|${told?.focus}`} data-tone={line.tone}>{caption}</div>}
    {card}
  </div>;
}
