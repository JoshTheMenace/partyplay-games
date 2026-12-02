/** The TV's DOM over the mirror: clock, gremlins, map, the feed of mischief, the flinch meter and the cards between turns. */
import { useEffect, useState } from 'react';
import { MazeMap } from './map';
import { PLAYS, SCARE_NAMES, clock, type GameEvent, type View } from './model';
import { Symbol } from './symbols';

/** Re-render a few times a second on the server clock (clocks, fades). */
export function useNow(serverNowMs: () => number, everyMs = 250) {
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => { const timer = setInterval(() => setNow(serverNowMs()), everyMs); return () => clearInterval(timer); }, [serverNowMs, everyMs]);
  return now;
}
/** One line of news for the room, or null for things only the wearer needs. */
export function eventLine(event: GameEvent, view: View): string | null {
  const who = view.gremlins.find(gremlin => gremlin.id === event.by)?.name ?? 'A gremlin', wearer = view.turn.wearerName === 'You' ? 'The wearer' : view.turn.wearerName, plus = event.points ? ` +${event.points}` : '';
  switch (event.kind) {
    case 'placed': return `${who} set ${event.play === 'slime' ? 'some slime' : `a ${PLAYS[event.play ?? 'wall'].name.toLowerCase()}`}`;
    case 'pop': return `${wearer} popped ${who}’s fake wall.${plus}`;
    case 'slimed': return `${wearer} stepped in ${who}’s slime.${plus}`;
    case 'scare': return `${who}’s ${SCARE_NAMES[event.scare ?? 'jack']} sprang!`;
    case 'flinch': return `Flinch ${event.score}.${plus ? `${plus} to ${who}` : ` Not a twitch. Nothing for ${who}.`}`;
    case 'decoy': return `${wearer} fell for ${who}’s decoy door.${plus}`;
    case 'twist': return `${who} twisted the maze.${plus}`;
    case 'dark': return `${who} cut the lights.`;
    case 'key': return `${wearer} has the key.`;
    case 'locked': return `${wearer} found the door, but not the key.`;
    case 'escape': return `${wearer} is out!`;
    case 'timeup': return 'Time’s up.';
    default: return null;
  }
}
export function Standings({ view, me }: { view: View; me?: string | null }) {
  const rows = view.standings, fastest = rows.filter(row => row.escapeMs !== null).sort((a, b) => a.escapeMs! - b.escapeMs!)[0], top = [...rows].sort((a, b) => b.mischief - a.mischief)[0];
  return <div className="wg-standings">
    <div className="wg-awards">
      <p><span>Fastest escape</span><b>{fastest ? `${fastest.name} · ${clock(fastest.escapeMs!)}` : 'Nobody got out'}</b></p>
      {rows.length > 1 && <p><span>Top gremlin</span><b>{top && top.mischief > 0 ? `${top.name} · ${top.mischief} mischief` : 'No mischief landed'}</b></p>}
      {rows.length === 1 && <p><span>Gremlins</span><b>{view.gremlins.map(gremlin => `${gremlin.name} ${gremlin.total}`).join(' · ') || 'None'}</b></p>}
    </div>
    <ol>{rows.map((row, index) => <li key={row.id} data-me={row.id === me}><i style={{ background: row.color }}>{index + 1}</i><b>{row.name}</b><span>{row.escapeMs === null ? row.hasKey ? 'Found the key' : 'Still in there' : `Out in ${clock(row.escapeMs)}`} · {row.mischief} mischief</span><strong>{row.total}</strong></li>)}</ol>
  </div>;
}
export function TvHud({ view, serverNowMs }: { view: View; serverNowMs(): number }) {
  const now = useNow(serverNowMs), { turn } = view, name = turn.wearerName === 'You' ? 'The wearer' : turn.wearerName, playing = turn.phase === 'live' || turn.phase === 'paused';
  const lines = view.events.map(event => ({ event, text: eventLine(event, view) })).filter(item => item.text && now - item.event.at < 9000).slice(-3);
  const flinch = view.flinch && now - view.flinch.at < 4500 ? view.flinch : null, sprung = view.sprung && now - view.sprung.at < 1600 ? view.sprung : null, seconds = Math.ceil(turn.remainingMs / 1000);
  return <div className="wg-tv" data-phase={turn.phase}>
    {playing && <>
      <div className="wg-tv-clock" data-low={seconds <= 10}><output className="kp-numeral">{clock(turn.remainingMs)}</output><p>{view.wearer.hasKey ? <>Has the key. Needs the <Symbol index={view.symbol}/> door</> : 'Needs the key'}{now < view.wearer.slimedUntil && ' · slimed'}</p></div>
      <ul className="wg-tv-gremlins">{view.gremlins.map(gremlin => <li key={gremlin.id}><i style={{ background: gremlin.color }}/><b>{gremlin.name}</b><span className="wg-energy"><span style={{ width: `${gremlin.energy}%` }}/></span><strong>{gremlin.points}</strong></li>)}</ul>
      {view.settings.tvMap && <MazeMap view={view} nowMs={now} label="Map of the maze" className="wg-tv-map"/>}
      <ul className="wg-tv-feed" aria-live="polite">{lines.map(item => <li key={item.event.id} data-kind={item.event.kind}>{item.text}</li>)}</ul>
      {sprung && !flinch && <p className="wg-tv-shout">{SCARE_NAMES[sprung.kind]}!</p>}
      {flinch && <div className="wg-tv-flinch" data-big={flinch.score >= 60}><p>Flinch meter</p><div><span style={{ width: `${Math.max(3, flinch.score)}%` }}/></div><output className="kp-numeral">{flinch.score}</output><p>{flinch.points ? `+${flinch.points} to ${view.gremlins.find(gremlin => gremlin.id === flinch.by)?.name ?? 'the gremlin'}` : 'Nerves of steel'}</p></div>}
      {turn.phase === 'paused' && <div className="wg-tv-card"><p className="kp-eyebrow">Paused</p><h1>Glasses off?</h1><p>The clock is stopped until {name} is back in the maze.</p></div>}
    </>}
    {turn.phase === 'handoff' && <div className="wg-tv-card"><p className="kp-eyebrow">Turn {turn.index + 1} of {turn.count}</p><h1>{turn.wearerName === 'You' ? 'Glasses on!' : `${turn.wearerName}, you’re up!`}</h1><p>Put on the glasses. Everyone else: you are gremlins. Get your phones ready.</p></div>}
    {turn.phase === 'ready' && <div className="wg-tv-card"><p className="kp-eyebrow">Turn {turn.index + 1} of {turn.count} · the glasses are on</p><h1>{turn.wearerName === 'You' ? 'Pinch to start' : `${turn.wearerName}, pinch to start`}</h1><p>Find the key, then the door with the same shape, before the clock runs out. {turn.wearerName !== 'You' && 'Not you in the glasses? Swap now.'}</p></div>}
    {turn.phase === 'recap' && view.recap && <div className="wg-tv-card" data-tone={view.recap.escaped ? 'win' : 'lose'}><p className="kp-eyebrow">{view.recap.wearerName === 'You' ? 'The wearer' : view.recap.wearerName}</p><h1>{view.recap.escaped ? `Out in ${clock(view.recap.ms)}!` : view.recap.hasKey ? 'So close. Time’s up.' : 'Time’s up.'}</h1><p>{view.recap.score} points · Gremlins: {view.gremlins.map(gremlin => `${gremlin.name} ${gremlin.points}`).join(', ') || 'none'}</p></div>}
    {(turn.phase === 'finale' || turn.phase === 'done') && <div className="wg-tv-card wg-tv-finale"><p className="kp-eyebrow">That’s the evening</p><h1>Wall Gremlins</h1><Standings view={view}/></div>}
  </div>;
}
