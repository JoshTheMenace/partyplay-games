/** The TV's overlay on the helicopter shot: a breaking-news lower third, the clock, the ray's charge, the standings, and the cards between turns. Public view only. */
import { useRef, type ReactNode } from 'react';
import { LOTS, RAY, clockText, type Happening, type View } from './model';

export const standings = (view: View) => view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.gains?.[index] ?? 0 })).sort((a, b) => Number(a.bot) - Number(b.bot) || b.score - a.score);
const PLACES = { shop: 'Battery shop', tower: 'Office tower', house: 'Town house', cottage: 'Cottage', park: 'Park', plaza: 'Plaza' } as const;
/** A headline for the newest thing worth one. */
function headline(view: View, event: Happening): string | null {
  const who = view.roster.find(seat => seat.id === event.by)?.name ?? 'A driver', where = PLACES[LOTS[event.a ?? 0]?.kind ?? 'plaza'];
  switch (event.k) {
    case 'zap': return event.a === RAY.zaps ? 'Third zap! Giant helpless with giggles' : `Zap ${event.a} of ${RAY.zaps}: giant in fits of giggles`;
    case 'squash': return `${who} flattened: “I saw a shadow, then nothing”`;
    case 'swat': return `${who} swatted clean across town`;
    case 'grab': return `${who} plucked off the street`;
    case 'over': return `${who} last seen leaving town by air`;
    case 'free': return `${who} wriggles free of giant’s fingers`;
    case 'flat': return `${where} flattened. Residents “fairly cross”`;
    case 'pop': return `${where} pops back up`;
    case 'deliver': return `${who} delivers: ray at ${view.charge} of ${view.need}`;
    case 'sting': return 'Giant stung by Tickle Ray, sulks';
    default: return null;
  }
}
export function Meter({ view }: { view: View }) {
  return <div className="ttt-meter" aria-label={`Tickle Ray: ${view.charge} of ${view.need} batteries, ${view.zaps} of ${RAY.zaps} zaps`}>
    <span className="ttt-zaps">{Array.from({ length: RAY.zaps }, (_, index) => <i key={index} data-on={index < view.zaps}>⚡</i>)}</span>
    <span className="ttt-pips">{Array.from({ length: view.need }, (_, index) => <i key={index} data-on={index < view.charge}/>)}</span>
  </div>;
}
export function TvHud({ view }: { view: View }) {
  const news = useRef({ turn: -1, n: 0, text: '', edition: 0 });
  if (news.current.turn !== view.turn) news.current = { turn: view.turn, n: 0, text: 'Giant has tantrum over tiny town', edition: news.current.edition + 1 };
  for (const event of view.events) if (event.n > news.current.n) { const text = headline(view, event); news.current.n = event.n; if (text && text !== news.current.text) { news.current.text = text; news.current.edition++; } }
  const name = (id: string | null) => view.roster.find(seat => seat.id === id)?.name ?? 'Someone', solo = view.wearer === view.headsetId, giant = solo ? 'The giant' : name(view.wearer), playing = view.phase === 'live' || view.phase === 'paused', seconds = Math.ceil(view.remainingMs / 1000), rows = standings(view);
  let card: ReactNode = null;
  if (view.phase === 'handoff') card = <div className="ttt-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{solo ? 'Glasses on!' : `${giant}, you’re the giant!`}</h1><p>Put on the glasses and clear a space. Everyone else: you drive. Fetch batteries from the yellow shops and bring them to the ray.</p></div>;
  else if (view.phase === 'ready') card = <div className="ttt-card"><p className="kp-eyebrow">Turn {view.index + 1} of {view.turns}</p><h1>{giant} is clearing a space…</h1><p>Give them room to swing. {RAY.zaps} zaps from the Tickle Ray and the town wins; hold out {Math.round(view.turnMs / 1000)} seconds and the tantrum does.</p></div>;
  else if (view.phase === 'paused') card = <div className="ttt-card ttt-card-small"><h1>Paused</h1><p>Waiting for the glasses.</p></div>;
  else if (view.phase === 'recap') card = <div className="ttt-card" data-won={view.won}><p className="kp-eyebrow">{view.won === 'town' ? 'The town wins the turn' : 'The tantrum wins the turn'}</p><h1>{view.won === 'town' ? 'Tickled into submission!' : `${giant} flattened the place!`}</h1>
    <p>{view.tally.squashed} squashed · {view.tally.swatted} swatted · {view.tally.tossed} tossed · {view.tally.flattened} buildings · {view.tally.delivered} batteries</p>
    <ol className="ttt-gains">{rows.filter(row => !row.bot && row.gain > 0).slice(0, 5).map(row => <li key={row.id}><b style={{ background: row.color }}/><span>{row.name}</span><strong>+{row.gain}</strong></li>)}</ol></div>;
  else if (view.phase === 'finale') {
    const best = rows.find(row => !row.bot)?.score ?? 0, winners = rows.filter(row => !row.bot && row.score === best);
    card = <div className="ttt-card ttt-finale"><p className="kp-eyebrow">That’s the evening</p><h1>{winners.length === 1 ? `${winners[0].name} wins!` : `${winners.map(row => row.name).join(' & ')} share it!`}</h1>
      <ol className="ttt-gains">{rows.filter(row => !row.bot).map(row => <li key={row.id}><b style={{ background: row.color }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol><p>Tap Play again on a phone, or wait for the results.</p></div>;
  }
  return <div className="ttt-hud" data-phase={view.phase} data-turn={view.turn}>
    <ol className="ttt-scores" aria-label="Scores">{rows.map(row => <li key={row.id} data-bot={row.bot} data-giant={row.id === view.wearer} data-away={view.away.includes(row.id)}><b style={{ background: row.color }}/><span>{row.name}</span>{row.id === view.wearer ? <em>giant</em> : row.bot ? <em>cpu</em> : null}<strong>{row.score}</strong></li>)}</ol>
    {playing && <div className="ttt-status"><output className="ttt-clock kp-numeral" data-low={seconds <= 10} aria-label="Time left">{clockText(view.remainingMs)}</output><Meter view={view}/></div>}
    {playing && <div className="ttt-news" key={news.current.edition}><b>Live</b><p>{news.current.text}</p></div>}
    {card}
  </div>;
}
