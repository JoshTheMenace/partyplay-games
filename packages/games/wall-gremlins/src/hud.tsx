/** The TV's DOM over the mirror: clock and cogs, the gremlins, the feed of mischief, the flinch moment and the cards between turns. */
import { useEffect, useState } from 'react';
import { flinchWord } from './flinch';
import { MACHINES, NODES, ROOM } from './house';
import { PLAYS, SCARE_NAMES, TUNING, clock, type GameEvent, type View } from './model';

/** Re-render a few times a second on the server clock (clocks, fades). */
export function useNow(serverNowMs: () => number, everyMs = 250) {
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => { const timer = setInterval(() => setNow(serverNowMs()), everyMs); return () => clearInterval(timer); }, [serverNowMs, everyMs]);
  return now;
}
const TEETH = [0, 45, 90, 135, 180, 225, 270, 315];
/** A cog, drawn here: lit when the wearer has it. */
export function Cog({ on = true }: { on?: boolean }) {
  return <svg className="wg-cog" data-on={on} viewBox="-12 -12 24 24" aria-hidden="true">{TEETH.map(turn => <rect key={turn} x="-2.6" y="-11.5" width="5.2" height="6" rx="1" transform={`rotate(${turn})`}/>)}<circle r="7.6"/><circle className="wg-cog-hole" r="2.8"/></svg>;
}
/** One line of news for the room, or null for what is not news. `secrets` false leaves out what a wearer who can see the TV must not learn. */
export function eventLine(event: GameEvent, view: View, secrets = true): string | null {
  const who = view.gremlins.find(gremlin => gremlin.id === event.by)?.name ?? 'A gremlin', wearer = view.turn.wearerName === 'You' ? 'The wearer' : view.turn.wearerName, plus = event.points ? ` +${event.points}` : '';
  switch (event.kind) {
    case 'placed': return secrets && event.play && event.node !== undefined ? `${who} left ${event.play === 'goo' ? 'goo' : `a ${PLAYS[event.play].name.toLowerCase()}`} in the ${ROOM[NODES[event.node].room].name}.` : null;
    case 'sprung': return event.scare === 'pounce' ? `${who} pounced!` : event.scare === 'bug' ? null : `${who}’s ${SCARE_NAMES[event.scare ?? 'crate']} sprang!`;
    case 'flinch': return `Flinch ${event.score}: ${flinchWord(event.score ?? 0).toLowerCase()}.${plus ? `${plus} to ${who}` : ` Nothing for ${who}.`}`;
    case 'goo': return `${wearer} hopped into ${who}’s goo.${plus}`;
    case 'decoy': return `${wearer} grabbed ${who}’s fake cog.${plus}`;
    case 'lever': return `${who} worked the ${MACHINES[event.machine ?? 'drum'].name.toLowerCase()}.${plus}`;
    case 'dark': return `${who} cut the lights.`;
    case 'bugout': return `${who} wound up a clatterbug.`;
    case 'caught': return `${who}’s clatterbug tied ${wearer}’s laces.${plus}`;
    case 'bonk': return event.hit === 'gremlin' ? `${wearer} bonked ${who}!` : event.hit === 'boo' ? `${wearer} set off ${who}’s trap from a safe distance.` : event.hit === 'decoy' ? `${wearer} popped ${who}’s fake cog.` : event.hit === 'bug' ? `${wearer} flipped ${who}’s clatterbug.` : null;
    case 'cog': return `${wearer} has cog ${event.score} of ${TUNING.cogs}.`;
    case 'awake': return 'All three cogs. The house is awake!';
    case 'locked': return `The Great Door wants ${event.score} more.`;
    case 'open': return 'The Great Door is opening!';
    case 'escape': return `${wearer} is out!`;
    case 'timeup': return 'Time’s up.';
    case 'combo': return `Combo! ${who} and ${view.gremlins.find(gremlin => gremlin.id === event.with)?.name ?? 'a friend'}${plus} each.`;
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
    <ol>{rows.map((row, index) => <li key={row.id} data-me={row.id === me}><i style={{ background: row.color }}>{index + 1}</i><b>{row.name}</b><span>{row.escapeMs === null ? `${row.cogs} of ${TUNING.cogs} cogs` : `Out in ${clock(row.escapeMs)}`} · {row.mischief} mischief</span><strong>{row.total}</strong></li>)}</ol>
  </div>;
}
export function TvHud({ view, serverNowMs }: { view: View; serverNowMs(): number }) {
  const now = useNow(serverNowMs), { turn } = view, name = turn.wearerName === 'You' ? 'The wearer' : turn.wearerName, playing = turn.phase === 'live' || turn.phase === 'paused', by = (id: string) => view.gremlins.find(gremlin => gremlin.id === id);
  const lines = view.events.map(event => ({ event, text: eventLine(event, view, view.settings.tvMap) })).filter(item => item.text && now - item.event.at < 9000).slice(-3);
  const flinch = view.flinch && now - view.flinch.at < 4200 ? view.flinch : null, sprung = view.sprung && now - view.sprung.at < 1500 ? view.sprung : null, seconds = Math.ceil(turn.remainingMs / 1000);
  const status = now < view.wearer.tiedUntil ? 'Laces tied!' : now < view.darkUntil ? 'Lights out' : now < view.wearer.gooUntil ? 'Stuck in goo' : view.openAt ? 'The Great Door is opening' : view.awake ? 'Run for the Great Door!' : 'Finding cogs';
  return <div className="wg-tv" data-phase={turn.phase} data-awake={view.awake} data-map={view.settings.tvMap}>
    {playing && <>
      <div className="wg-tv-clock" data-low={seconds <= 10}><output className="kp-numeral">{clock(turn.remainingMs)}</output><p className="wg-cogs">{Array.from({ length: TUNING.cogs }, (_, index) => <Cog key={index} on={index < view.wearer.cogs}/>)}</p><p>{status}</p></div>
      <ul className="wg-tv-gremlins">{view.gremlins.map(gremlin => <li key={gremlin.id} data-dazed={now < gremlin.dazedUntil}><i style={{ background: gremlin.color }}/><b>{gremlin.name}</b><span className="wg-energy"><span style={{ width: `${gremlin.energy}%` }}/></span><strong>{now < gremlin.dazedUntil ? '★' : gremlin.points}</strong></li>)}</ul>
      <ul className="wg-tv-feed" aria-live="polite">{lines.map(item => <li key={item.event.id} data-kind={item.event.kind}>{item.text}</li>)}</ul>
      {/* The flinch as a moment: the shout as it springs, the needle while the meter listens, then the verdict. */}
      {(sprung || flinch) && <div className="wg-tv-flinch" data-big={!!flinch && flinch.score >= 55} data-open={!flinch}>
        <p className="wg-tv-shout">{flinch ? flinchWord(flinch.score) : `${by(sprung!.by)?.name ?? 'A gremlin'}’s ${SCARE_NAMES[sprung!.kind]}!`}</p>
        <div className="wg-meter"><span style={{ width: flinch ? `${Math.max(3, flinch.score)}%` : undefined }}/></div>
        <p>{flinch ? <><output className="kp-numeral">{flinch.score}</output> on the flinch meter · {flinch.points ? `+${flinch.points} to ${by(flinch.by)?.name ?? 'the gremlin'}` : 'no points'}</> : 'Flinch meter listening…'}</p>
      </div>}
      {turn.phase === 'paused' && <div className="wg-tv-card"><p className="kp-eyebrow">Paused</p><h1>Glasses off?</h1><p>The clock is stopped until {name} is back in the house.</p></div>}
    </>}
    {turn.phase === 'handoff' && <div className="wg-tv-card"><p className="kp-eyebrow">Turn {turn.index + 1} of {turn.count}</p><h1>{turn.wearerName === 'You' ? 'Glasses on!' : `${turn.wearerName}, you’re up!`}</h1><p>Put on the glasses. Everyone else is a gremlin in the walls: phones ready.</p></div>}
    {turn.phase === 'ready' && <div className="wg-tv-card"><p className="kp-eyebrow">Turn {turn.index + 1} of {turn.count} · the glasses are on</p><h1>{turn.wearerName === 'You' ? 'Pinch to start' : `${turn.wearerName}, pinch to start`}</h1><p>Find three cogs to wake the Great Door, then get out before the clock runs down. {turn.wearerName !== 'You' && 'Not you in the glasses? Swap now.'}</p></div>}
    {turn.phase === 'recap' && view.recap && <div className="wg-tv-card" data-tone={view.recap.escaped ? 'win' : 'lose'}><p className="kp-eyebrow">{view.recap.wearerName === 'You' ? 'The wearer' : view.recap.wearerName}</p><h1>{view.recap.escaped ? `Out in ${clock(view.recap.ms)}!` : view.recap.cogs === TUNING.cogs ? 'So close. Time’s up.' : 'Time’s up.'}</h1><p>{view.recap.cogs} of {TUNING.cogs} cogs · {view.recap.score} points · Gremlins: {view.gremlins.map(gremlin => `${gremlin.name} ${gremlin.points}`).join(', ') || 'none'}</p></div>}
    {(turn.phase === 'finale' || turn.phase === 'done') && <div className="wg-tv-card wg-tv-finale"><p className="kp-eyebrow">That’s the evening</p><h1>Wall Gremlins</h1><Standings view={view}/></div>}
  </div>;
}
