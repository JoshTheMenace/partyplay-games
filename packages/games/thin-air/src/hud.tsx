/** The TV's overlay on the mirrored drawing: letter blanks, clock, scores, the guess feed, and the cards between turns. Public view only. */
import type { ReactNode } from 'react';
import { LEVELS, type PublicView } from './types';

/** Letter blanks as boxes: `_ _ _   _ a _` is two words. */
export function Mask({ mask }: { mask: string }) {
  return <p className="ta-mask" aria-label={`The word: ${mask.replace(/_/g, 'blank')}`}>{mask.split('   ').map((word, index) => <span key={index}>{word.split(' ').map((char, at) => <i key={at} data-open={char === '_'}>{char === '_' ? '' : char}</i>)}</span>)}</p>;
}
export const standings = (view: PublicView) => view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.gains?.[index] ?? 0 })).sort((a, b) => Number(a.bot) - Number(b.bot) || b.score - a.score);

export function TvHud({ view }: { view: PublicView }) {
  const name = (id: string | null) => view.roster.find(seat => seat.id === id)?.name ?? 'Someone', solo = view.wearer === view.headsetId, wearer = solo ? 'The wearer' : name(view.wearer);
  const drawing = view.phase === 'live' || view.phase === 'paused', seconds = Math.ceil(view.remainingMs / 1000), guessers = view.roster.length - 1;
  let card: ReactNode = null;
  if (view.phase === 'handoff') card = <div className="ta-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{solo ? 'Glasses on!' : `${wearer}, you’re up!`}</h1><p>{solo ? 'Put on the glasses to pick a word.' : 'Put on the glasses. Everyone else: phones ready.'}</p></div>;
  else if (view.phase === 'ready') card = <div className="ta-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{wearer} is choosing a word…</h1><p>Three words, one pinch. No letters, no numbers: just draw.</p></div>;
  else if (view.phase === 'paused') card = <div className="ta-card ta-card-small"><h1>Paused</h1><p>Waiting for the glasses.</p></div>;
  else if (view.phase === 'finale') {
    const rows = standings(view), best = rows.find(row => !row.bot)?.score ?? 0, winners = rows.filter(row => !row.bot && row.score === best);
    card = <div className="ta-card ta-finale"><p className="kp-eyebrow">That’s the evening</p><h1>{winners.length === 1 ? `${winners[0].name} wins!` : `${winners.map(row => row.name).join(' & ')} share it!`}</h1>
      <ol>{rows.map(row => <li key={row.id} data-bot={row.bot}><b style={{ background: row.color }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol><p>Tap Play again on a phone, or wait for the results.</p></div>;
  }
  return <div className="ta-hud" data-phase={view.phase} data-turn={view.turn} data-ink={view.ink.length}>
    <div className="ta-top">
      {view.phase === 'recap' ? <div className="ta-reveal"><p className="kp-eyebrow">It was</p><h1 style={{ fontSize: `min(4.2em, ${(36 / (view.word?.length ?? 8)).toFixed(2)}em)` }}>{view.word}</h1><p>{view.got.length ? `${view.got.length} of ${guessers} got it` : 'Nobody got it'}</p></div>
        : drawing && <div className="ta-word"><Mask mask={view.mask}/><p className="ta-level">{LEVELS[view.level ?? 0]} · {view.mask.replace(/[^_a-z]/g, '').length} letters</p></div>}
    </div>
    {drawing && <output className="ta-clock kp-numeral" data-low={seconds <= 10} aria-label="Seconds left">{seconds}</output>}
    <ol className="ta-scores" aria-label="Scores">{view.roster.map((seat, index) => {
      const got = view.got.includes(seat.id), away = view.away.includes(seat.id), draws = seat.id === view.wearer;
      return <li key={seat.id} data-got={got} data-draws={draws} data-away={away}><b style={{ background: seat.color }}/><span>{seat.name}</span>
        {draws ? <em>draws</em> : got ? <em>got it</em> : away ? <em>away</em> : null}<strong>{view.scores[index]}{view.gains?.[index] ? <small>+{view.gains[index]}</small> : null}</strong></li>;
    })}</ol>
    {drawing && <ul className="ta-feed" aria-label="Guesses" aria-live="off">{view.feed.slice(-4).map(item => <li key={item.n} data-kind={item.kind}><b>{name(item.by)}</b>{item.kind === 'wrong' ? <span>{item.text}?</span> : item.kind === 'close' ? <span>is close!</span> : <span>got it!</span>}</li>)}</ul>}
    {view.phase === 'recap' && !!view.wrong?.length && <p className="ta-wrong"><b>Not quite:</b> {view.wrong.slice(0, 10).join(' · ')}</p>}
    {view.lastCall && view.phase === 'live' && <p className="ta-lastcall">Last call!</p>}
    {card}
  </div>;
}
