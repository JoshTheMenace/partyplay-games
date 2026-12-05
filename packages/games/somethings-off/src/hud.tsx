/**
 * The TV's overlay on the cabinet: the scores, the clock, what was heard in the dark, a line for whatever just happened, the
 * reveal's captions and the cards between turns. It is told the secrets only when the wearer cannot see the TV.
 */
import { useRef, type ReactNode } from 'react';
import { KIND, KINDS, SLOTS, clockText, type Secret, type View } from './model';
import { eventLine, playing, revealLine, revealNow, wearerName } from './show';

export const standings = (view: View) => view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.reveal?.gains[index] ?? 0 })).sort((a, b) => Number(a.bot) - Number(b.bot) || b.score - a.score);
/** The noises of the dark, in the order they were heard; the ones the wearer has since found are ticked. */
export function Heard({ view }: { view: View }) {
  const found = view.found.map(item => item.kind);
  return <ul className="so-heard" aria-label="Heard in the dark">{view.heard.map((kind, index) => { const at = found.indexOf(kind); if (at >= 0) found.splice(at, 1); return <li key={index} data-found={at >= 0}>{KIND[KINDS[kind]].heard}</li>; })}</ul>;
}
export const Pips = ({ on, of }: { on: number; of: number }) => <span className="so-pips" aria-label={`${on} of ${of}`}>{Array.from({ length: of }, (_, index) => <i key={index} data-on={index < on}/>)}</span>;
/** A reveal caption: who did what, and how it ended. Shared with the phones. */
export function Caption({ view, index }: { view: View; index: number }) {
  const items = view.reveal!.items, line = index >= 0 && index < items.length ? revealLine(view, items[index]) : null;
  if (!line) return index < 0 ? <div className="so-caption" key="was"><p className="kp-eyebrow">{view.reveal!.abandoned ? 'Turn abandoned' : 'Time!'}</p><h2>This is how it was…</h2></div> : null;
  return <div className="so-caption" key={index} data-found={line.found}><p className="kp-eyebrow">{index + 1} of {items.length} · {line.found ? 'Caught' : 'Got away'}</p><h2><b style={{ color: line.color }}>{line.who}</b> {line.did}</h2><p>{line.verdict}</p></div>;
}

export function TvHud({ view, secret, color, serverNowMs }: { view: View; secret: Secret | null; color?: string; serverNowMs(): number }) {
  const news = useRef({ turn: -1, n: 0, text: '', tone: 'sun', at: 0, edition: 0 }), now = serverNowMs();
  if (news.current.turn !== view.turn) news.current = { turn: view.turn, n: 0, text: '', tone: 'sun', at: 0, edition: news.current.edition + 1 };
  for (const event of view.events) if (event.n > news.current.n) { const line = event.k === 'meddle' ? null : eventLine(view, secret, event); news.current.n = event.n; if (line) news.current = { ...news.current, ...line, at: event.t, edition: news.current.edition + 1 }; }
  const solo = view.wearer === view.headsetId, who = wearerName(view), live = playing(view), stage = live ? view.stage : null, told = revealNow(view, now), summing = !!told && told.index >= view.reveal!.items.length;
  const rows = standings(view), people = rows.filter(row => !row.bot);
  let card: ReactNode = null;
  if (view.phase === 'handoff') card = <div className="so-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{solo ? 'Glasses on!' : `${who}, glasses on!`}</h1><p>You will get 20 seconds to memorise a cabinet of {SLOTS} things. Then the lights go out, and everyone else changes one thing each.</p></div>;
  else if (view.phase === 'ready') card = <div className="so-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{who} is getting ready…</h1><ol className="so-steps"><li><b>Memorise</b> the cabinet: 20 seconds.</li><li><b>Lights out.</b> Everyone else secretly changes one thing.</li><li><b>Hunt.</b> Point at what changed and pinch. A wrong guess costs 4 seconds and pays the room.</li></ol></div>;
  else if (view.phase === 'paused') card = <div className="so-card so-card-small"><h1>Paused</h1><p>Waiting for the glasses.</p></div>;
  else if (stage === 'study') card = <div className="so-card so-card-slim"><h1>{who} is memorising…</h1><p>Meddlers: pick a thing and what to do to it. Bold changes are a safe laugh; subtle ones score more if they survive.</p><p className="so-count"><Pips on={view.locked} of={view.saboteurs}/> {view.locked} of {view.saboteurs} chosen</p></div>;
  else if (stage === 'dark') card = <div className="so-card so-card-slim" data-tone="grape"><p className="kp-eyebrow">Lights out</p><h1>{view.heard.length < view.saboteurs ? 'Something is changing…' : 'All done. Lights!'}</h1>{view.locked < view.saboteurs ? <p className="so-count"><Pips on={view.locked} of={view.saboteurs}/> Still choosing: the dark picks for you in {clockText(view.left)}</p> : <p>{who} can hear every change, but not where it is.</p>}</div>;
  // The sums are a strip along the bottom, so the cabinet stays on show with every culprit's name on it.
  else if (summing) card = <div className="so-card so-card-slim so-sums" data-tone={view.reveal!.sweep ? 'lime' : 'sun'}><p className="kp-eyebrow">{view.reveal!.abandoned ? 'Turn abandoned' : `Turn ${view.index + 1} of ${view.turns}`}{view.reveal!.wrongs > 0 && ` · ${view.reveal!.wrongs} wrong guess${view.reveal!.wrongs === 1 ? '' : 'es'} paid the room`}</p><h1>{view.reveal!.abandoned ? 'No points this turn' : view.reveal!.sweep ? `${who} found them all!` : `${who} found ${view.tally.found} of ${view.reveal!.items.length}`}</h1>
    <ol className="so-gains">{rows.map(row => <li key={row.id} data-bot={row.bot}><b style={{ background: row.color }}/><span>{row.name}</span><em>{row.gain > 0 && `+${row.gain}`}</em><strong>{row.score}</strong></li>)}</ol></div>;
  else if (view.phase === 'finale') {
    const best = people[0]?.score ?? 0, winners = people.filter(row => row.score === best);
    card = <div className="so-card so-finale"><p className="kp-eyebrow">That’s the evening</p><h1>{people.length === 1 ? `${best} points!` : winners.length === 1 ? `${winners[0].name} wins!` : winners.length > 2 ? `A ${winners.length}-way tie!` : `${winners.map(row => row.name).join(' & ')} share it!`}</h1>
      <ol className="so-gains">{people.map(row => <li key={row.id} data-win={row.score === best}><b style={{ background: row.color }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol><p>{solo ? 'The results are on their way.' : 'Tap Play again on a phone, or wait for the results.'}</p></div>;
  }
  const fresh = stage === 'hunt' && news.current.text && now - news.current.at < 5200;
  return <div className="so-hud" data-phase={view.phase} data-stage={stage ?? 'none'} data-turn={view.turn}>
    {!stage && !told && view.phase !== 'finale' && <ol className="so-scores" aria-label="Scores">{rows.map(row => <li key={row.id} data-bot={row.bot} data-wearer={row.id === view.wearer} data-away={view.away.includes(row.id)}><b style={{ background: row.color }}/><span>{row.name}</span>{row.id === view.wearer ? <em>glasses</em> : row.bot ? <em>cpu</em> : null}<strong>{row.score}</strong></li>)}</ol>}
    {stage && <div className="so-status">
      <p className="so-stage" data-stage={stage} style={stage === 'hunt' ? undefined : { borderColor: color }}>{stage === 'study' ? 'Memorise' : stage === 'dark' ? 'Lights out' : 'The hunt'}</p>
      {stage !== 'dark' && <output className="so-clock kp-numeral" data-low={stage === 'hunt' && view.left <= 10000} aria-label="Time left">{clockText(view.left)}</output>}
      {stage === 'hunt' && <p className="so-found">Found <b>{view.tally.found}</b> of {view.saboteurs}</p>}
      {stage !== 'study' && !!view.heard.length && <><p className="so-heard-title">Heard in the dark</p><Heard view={view}/></>}
      <p className="so-secrets" data-on={view.spoilers}>{view.spoilers ? `Secrets on this TV: no peeking, ${who}` : 'This TV keeps the secrets'}</p>
    </div>}
    {fresh && <div className="so-news" key={news.current.edition} data-tone={news.current.tone}><p>{news.current.text}</p></div>}
    {told && !summing && <Caption view={view} index={told.index}/>}
    {card}
  </div>;
}
