/** The local station follows the giant from above. Its graphics and all results use public game state. */
import { CarFront, Crown, Star, Trophy, Zap } from 'lucide-react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { CHAIN, DISTRICTS, LOTS, RAY, clockText, type Happening, type View } from './model';

export function standings(view: View) {
  const people = view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.gains?.[index] ?? 0 }))
    .filter(row => !row.bot).sort((a, b) => b.score - a.score);
  let rank = 1;
  return people.map((row, i) => {
    if (i && people[i - 1].score !== row.score) rank = i + 1;
    return { ...row, rank };
  });
}
type Rows = ReturnType<typeof standings>;
/** A name gets its own width in compact lists. Use the complete name even at 16 wide glyphs. */
export function Name({ name }: { name: string }) {
  return <span className="ttt-name"><span dir="auto" style={{ fontSize: `min(1em, ${95 / Math.max(1, Array.from(name).length)}cqi)` }}>{name}</span></span>;
}
export function Scores({ rows, playerId, gains = false }: { rows: Rows; playerId?: string | null; gains?: boolean }) {
  const columns = rows.length > 16 ? 3 : rows.length > 8 ? 2 : 1;
  return <ol className="ttt-gains" aria-label={gains ? 'Points this turn' : 'Final standings'} data-columns={columns}
    style={{ '--rows': Math.ceil(rows.length / columns) } as CSSProperties}>
    {rows.map(row => <li key={row.id} data-me={row.id === playerId} data-win={!gains && row.rank === 1}>
      {gains ? <b className="ttt-swatch" style={{ background: row.color }}/> : <em>#{row.rank}</em>}
      <Name name={row.name}/><strong>{gains ? `+${row.gain}` : row.score}</strong>
    </li>)}
  </ol>;
}
export function ResultTitle({ rows }: { rows: Rows }) {
  const winners = rows.filter(row => row.rank === 1);
  return <h1 className="ttt-title" data-long={rows.length > 1 && winners.length === 1 && winners[0].name.length > 10}>
    <Trophy aria-hidden/>{rows.length === 1 ? `${rows[0].score} points!` : winners.length === 1 ? `${winners[0].name} wins!` : `${winners.length} share first place`}
  </h1>;
}
export function Meter({ view }: { view: View }) {
  return <div className="ttt-meter" role="img" aria-label={`Tickle Ray has ${view.charge} of ${view.need} charges and ${view.zaps} of ${RAY.zaps} zaps`}>
    <span className="ttt-zaps">{Array.from({ length: RAY.zaps }, (_, i) => <Zap key={i} data-on={i < view.zaps} aria-hidden/>)}</span>
    <span className="ttt-fuel"><i style={{ width: `${Math.min(1, view.charge / view.need) * 100}%` }}/></span>
    <strong>{view.charge}/{view.need}</strong>
  </div>;
}

const PLACES = { shop: 'Battery shop', tower: 'Tower', house: 'Town house', cottage: 'Cottage', park: 'Park', plaza: 'Plaza' };
function headline(view: View, event: Happening): string | null {
  const who = view.roster.find(seat => seat.id === event.by)?.name ?? 'Driver', where = PLACES[LOTS[event.a ?? 0]?.kind ?? 'plaza'];
  switch (event.k) {
    case 'zap': return `Zap ${event.a} of ${RAY.zaps}! Giant in fits of giggles`;
    case 'squash': return `${who} flattened in rush hour`;
    case 'swat': return `${who} swatted across town`;
    case 'grab': return `${who} plucked off the street`;
    case 'over': return `${who} takes the scenic route`;
    case 'free': return `${who} wriggles free`;
    case 'flat': return `${where} flattened. Rent unchanged.`;
    case 'pop': return `${where} back in business`;
    case 'deliver': return `${who} powers the ray`;
    case 'double': return `${who} delivers double charge!`;
    case 'star': return `${who} nabs a star battery`;
    case 'mega': return 'Mega pat! Earthquake felt two blocks away';
    case 'warp': return `${who} takes a portal to the plaza`;
    case 'block': return `${who} blocks a giant with a bubble`;
    case 'sting': return 'Giant stung by Tickle Ray, sulks';
    default: return null;
  }
}
function News({ view }: { view: View }) {
  const news = useRef<{ n: number; text: string; at: number }>({ n: 0, text: DISTRICTS[view.district].rule, at: -Infinity });
  for (const event of view.events) {
    if (event.n <= news.current.n) continue;
    const text = headline(view, event), urgent = event.k === 'zap' || event.k === 'mega';
    news.current.n = event.n;
    if (text && (urgent || event.t - news.current.at > 1850)) { news.current.text = text; news.current.at = event.t; }
  }
  return <div className="ttt-news"><b>Town live</b><p key={news.current.text}>{news.current.text}</p></div>;
}

export function TvHud({ view }: { view: View }) {
  const district = DISTRICTS[view.district], rows = standings(view), wearer = rows.find(row => row.id === view.wearer);
  const solo = view.roster[0]?.id === view.headsetId, giant = solo ? 'The giant' : wearer?.name ?? 'The giant';
  const next = rows.find(row => row.id === view.next), fleet = rows.filter(row => row !== wearer), scores = wearer ? [wearer, ...fleet.slice(0, 4)] : rows.slice(0, 5);
  const playing = view.phase === 'live' || view.phase === 'paused', crown = view.chain >= CHAIN, townWon = view.won === 'town';
  const turn = `Turn ${view.index + 1} of ${view.turns}`;
  let card: ReactNode = null;
  if (view.phase === 'handoff' || view.phase === 'ready') {
    card = <div className="ttt-card">
      <p className="kp-eyebrow">{turn} · {district.name}</p>
      <h1>{solo ? 'You’re the giant!' : <><Name name={giant}/> is the giant!</>}</h1>
      <p>Clear your reach and put on the glasses. Stop three zaps for {Math.round(view.turnMs / 1000)} seconds to win.</p>
      <p className="ttt-tip"><CarFront aria-hidden/>Drive from a yellow shop to the center ray. A star counts twice.</p>
      <p className="ttt-tip"><Star aria-hidden/>{district.rule}.</p>
    </div>;
  } else if (view.phase === 'paused') {
    card = <div className="ttt-card ttt-pause"><h1>Clock paused</h1><p>Waiting for the giant to put the glasses back on.</p></div>;
  } else if (view.phase === 'recap') {
    const gains = rows.slice().sort((a, b) => b.gain - a.gain).slice(0, 4);
    card = <div className="ttt-card" data-won={view.won}>
      <p className="kp-eyebrow">{turn} · {townWon ? 'The town wins' : 'The giant wins'}</p>
      <h1>{townWon ? view.zaps === RAY.zaps ? 'Tickled silly!' : 'Giant left town!' : 'Time’s up!'}</h1>
      <p>{view.tally.squashed} squashed · {view.tally.swatted} swatted<br/>{view.tally.delivered} deliveries · {view.tally.blocked} blocks</p>
      <Scores rows={gains} gains/>
      <p className="ttt-next">{next ? next.id === view.wearer ? 'Same giant, next turn' : <>Next giant <Name name={next.name}/></> : 'Final scores coming up'}</p>
    </div>;
  } else if (view.phase === 'finale' || view.phase === 'done') {
    card = <div className="ttt-card ttt-finale">
      <p className="kp-eyebrow">Final standings</p><ResultTitle rows={rows}/><Scores rows={rows}/>
      <p>Choose Play again {solo ? 'in the glasses' : 'on a phone or in the glasses'} for a rematch.</p>
    </div>;
  }
  return <div className="ttt-hud" data-phase={view.phase} data-turn={view.turn}>
    <ol className="ttt-scores" aria-label="Giant and leading drivers">
      {scores.map(row => <li key={row.id} data-giant={row === wearer} data-away={view.away.includes(row.id)}>
        {row === wearer ? <Crown aria-label="Giant"/> : <b className="ttt-swatch" style={{ background: row.color }}/>}
        <Name name={row.name}/><strong>{row.score}</strong>
      </li>)}
    </ol>
    {playing && <>
      <div className="ttt-status"><p>{turn}</p>
        <output className="ttt-clock kp-numeral" data-low={view.remainingMs <= 10000} aria-label="Time left">{clockText(view.remainingMs)}</output>
        <Meter view={view}/><p className="ttt-chain" data-mega={crown}>{crown ? 'Mega pat ready!' : `Giant chain · ${view.chain}/${CHAIN}`}</p>
      </div>
      <News key={view.turn} view={view}/>
    </>}
    {card}
  </div>;
}
