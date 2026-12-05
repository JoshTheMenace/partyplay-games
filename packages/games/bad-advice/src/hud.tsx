/**
 * The TV's overlay on the workshop: who is advising, the clock, how the contraptions have gone, a caption for the moment
 * and the cards between turns. It is given the public view only, so it cannot show an answer or a role before the game
 * has told everyone. Also the paint-and-badge chip the phones share.
 */
import type { ReactNode } from 'react';
import { COLORS, PAINT, SYMBOLS, clockText, liarsFor, worth, type Option, type View } from './model';
import { headline, kindOf, nameOf, revealNow, seatOf, solo, stageOf, standings, wearerName } from './show';

const STAR = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 4.4 : 10; return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`; }).join(' ');
const SHAPES = [<polygon key="star" points={STAR}/>, <path key="moon" d="M3.2-8.9A9.4 9.4 0 1 0 3.2 8.9 7.3 7.3 0 1 1 3.2-8.9Z"/>, <polygon key="bolt" points="1.5,-10 -5.5,1 -.8,1 -3,10 5.5,-2 .8,-2 4.5,-10"/>];
/** A thing's paint and badge, as it is on the bench. */
export const Badge = ({ option }: { option: Option }) => <span className="ba-badge" style={{ background: PAINT[option[0]] }} role="img" aria-label={`${COLORS[option[0]]} ${SYMBOLS[option[1]]}`}><svg viewBox="-12 -12 24 24" aria-hidden="true">{SHAPES[option[1]]}</svg></span>;
export const Pips = ({ view }: { view: View }) => <span className="ba-pips" aria-label={`${view.tally.filter(Boolean).length} of ${view.rounds} worked`}>{Array.from({ length: view.rounds }, (_, index) => <i key={index} data-state={index < view.tally.length ? view.tally[index] ? 'ok' : 'bad' : index === view.tally.length && stageOf(view) && stageOf(view) !== 'accuse' ? 'now' : 'todo'}/>)}</span>;
export const Gains = ({ view, me, people }: { view: View; me?: string | null; people?: boolean }) => <ol className="ba-gains">{standings(view).filter(row => !people || !row.bot).map(row => <li key={row.id} data-bot={row.bot} data-me={row.id === me}><b style={{ background: row.color }}/><span>{row.name}</span><em>{row.gain > 0 && `+${row.gain}`}</em><strong>{row.score}</strong></li>)}</ol>;

export function TvHud({ view, color, serverNowMs }: { view: View; color?: string; serverNowMs(): number }) {
  const now = serverNowMs(), who = wearerName(view), alone = solo(view), stage = stageOf(view), kind = kindOf(view), told = revealNow(view, now), line = headline(view, now), liars = liarsFor(view.advisers.length), people = standings(view).filter(row => !row.bot);
  let card: ReactNode = null, caption: ReactNode = null;
  if (view.phase === 'handoff') card = <div className="ba-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{alone ? 'Glasses on!' : `${who}, glasses on!`}</h1><p>The machine wants one thing done. Everyone else knows something about which, and shouts it. {liars === 1 ? 'One of them is' : `${liars} of them are`} lying.</p></div>;
  else if (view.phase === 'ready') card = <div className="ba-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{who} is getting ready…</h1><ol className="ba-steps"><li><b>Advisers:</b> your phone shows a clue, or that you are the liar. Shout!</li><li><b>{alone ? 'You' : who}:</b> point at a thing, pinch and hold to do it.</li><li><b>Then:</b> point at whoever lied.</li></ol></div>;
  else if (view.phase === 'paused') card = <div className="ba-card ba-card-small"><h1>Paused</h1><p>Waiting for the glasses.</p></div>;
  else if (told?.beat === 'sums') card = <div className="ba-card ba-sums" data-tone={view.reveal!.caught ? 'lime' : 'coral'}><p className="kp-eyebrow">{view.reveal!.abandoned ? 'Turn abandoned' : `Turn ${view.index + 1} of ${view.turns} · ${view.reveal!.rounds.filter(Boolean).length} of ${view.reveal!.rounds.length} contraptions worked`}</p>
    <h1>{view.reveal!.abandoned ? 'No points this turn' : view.reveal!.caught ? `${who} caught ${nameOf(view, view.reveal!.accused)}!` : `${view.reveal!.liars.map(id => nameOf(view, id)).join(' and ')} got away with it!`}</h1><Gains view={view}/></div>;
  else if (view.phase === 'finale' || view.phase === 'done') {
    const best = people[0]?.score ?? 0, winners = people.filter(row => row.score === best);
    card = <div className="ba-card ba-finale"><p className="kp-eyebrow">That’s the evening</p><h1>{people.length === 1 ? `${best} points!` : winners.length === 1 ? `${winners[0].name} wins!` : winners.length > 2 ? `A ${winners.length}-way tie!` : `${winners.map(row => row.name).join(' & ')} share it!`}</h1><Gains view={view} people/><p>{alone ? 'The results are on their way.' : 'Tap Play again on a phone, or wait for the results.'}</p></div>;
  }
  else if (stage === 'intro' && kind) caption = <><p className="kp-eyebrow">Contraption {view.round + 1} of {view.rounds} · worth {worth(view.round)}</p><h2>{line.footer}</h2><p>Advisers: look at your phone.</p></>;
  else if (stage === 'advice' && kind) caption = <><p className="kp-eyebrow">{line.eyebrow}</p><h2>Shout your advice!</h2><p>{liars === 1 ? 'One of you is lying.' : `${liars} of you are lying.`} {who} pinches and holds to do it.</p></>;
  else if (stage === 'result' && view.result) caption = view.result.ok ? <><p className="kp-eyebrow">It worked</p><h2>Correct! +{worth(view.round)} for {who}</h2><p>Good advice, for once.</p></> : <><p className="kp-eyebrow">{line.eyebrow}</p><h2>{line.title}</h2><p>{view.result.why === 'time' ? 'Nobody did anything in time.' : 'Now, who told them to do that?'}</p></>;
  else if (stage === 'accuse') caption = <><p className="kp-eyebrow">The accusation</p><h2>{who}: who lied to you?</h2><p>Point at a card and hold the pinch. Advisers: look innocent.</p></>;
  else if (told) caption = <><p className="kp-eyebrow">{line.eyebrow}</p><h2>{line.title}</h2></>;
  return <div className="ba-hud" data-phase={view.phase} data-stage={stage ?? 'none'} data-turn={view.turn}>
    {!stage && !told && view.phase !== 'finale' && view.phase !== 'done' && <ol className="ba-scores" aria-label="Scores">{standings(view).map(row => <li key={row.id} data-bot={row.bot} data-wearer={row.id === view.wearer} data-away={view.away.includes(row.id)}><b style={{ background: row.color }}/><span>{row.name}</span>{row.id === view.wearer ? <em>glasses</em> : row.bot ? <em>cpu</em> : null}<strong>{row.score}</strong></li>)}</ol>}
    {(stage || told) && <ol className="ba-advisers" aria-label="Advisers">{view.advisers.map((id, index) => { const seat = seatOf(view, id), flag = view.nudges.find(([adviser]) => adviser === index), said = view.rig ? view.says.find(([adviser]) => adviser === index)?.[1] : undefined; return <li key={id} data-bot={!!seat?.bot}><b style={{ background: seat?.color }}/><span>{seat?.name}</span>{flag && view.rig ? <Badge option={view.rig.options[flag[1]]}/> : seat?.bot ? <em>cpu</em> : null}{said && <q>{said}</q>}</li>; })}</ol>}
    {stage && <div className="ba-status">
      <p className="ba-stage" data-stage={stage} style={{ borderColor: color }}>{stage === 'accuse' ? 'Who lied?' : `Contraption ${view.round + 1} of ${view.rounds}`}</p>
      {(stage === 'advice' || stage === 'accuse') && <output className="ba-clock kp-numeral" data-low={view.left <= 8000} aria-label="Time left">{clockText(view.left)}</output>}
      <Pips view={view}/>
    </div>}
    {caption && <div className="ba-caption" key={`${view.turn}|${view.round}|${stage}|${told?.beat}|${told?.focus}`} data-tone={line.tone}>{caption}</div>}
    {card}
  </div>;
}
