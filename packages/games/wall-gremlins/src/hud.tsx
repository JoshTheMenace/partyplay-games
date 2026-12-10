/** The TV's DOM over the mirror: clock and cogs, the gremlins, the feed of mischief, a moment for every catch, the flinch replay and the cards between turns. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { flinchWord } from './flinch';
import { COGS, type House } from './house';
import { CHARMS, PLAYS, SCARE_NAMES, clock, type GameEvent, type Gremlin, type View } from './model';

/** Re-render a few times a second on the server clock (clocks, fades). */
export function useNow(serverNowMs: () => number, everyMs = 250) {
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => { const timer = setInterval(() => setNow(serverNowMs()), everyMs); return () => clearInterval(timer); }, [serverNowMs, everyMs]);
  return now;
}
const TEETH = [0, 45, 90, 135, 180, 225, 270, 315];
/** A cog, drawn here: lit when the wearer has it. A fake has five odd teeth, a bite out of its rim and a square hole. */
export function Cog({ on = true, fake = false }: { on?: boolean; fake?: boolean }) {
  return <svg className="wg-cog" data-on={on} data-fake={fake} viewBox="-12 -12 24 24" aria-hidden="true">
    {(fake ? [10, 85, 150, 232, 300] : TEETH).map(turn => <rect key={turn} x="-2.6" y="-11.5" width={fake ? 4.2 : 5.2} height="6" rx="1" transform={`rotate(${turn})`}/>)}
    {fake ? <><path d="M7.6 0A7.6 7.6 0 1 1 3.2-6.9L1.6-3.2 5.4-2.6Z"/><rect className="wg-cog-hole" x="-2.4" y="-2.4" width="4.8" height="4.8"/></> : <><circle r="7.6"/><circle className="wg-cog-hole" r="2.8"/></>}
  </svg>;
}
export const wearerName = (view: View) => view.turn.wearerName === 'You' ? 'The wearer' : view.turn.wearerName;
/** A gremlin by name; a pack is credited with whoever holds its paw. */
export function credit(view: View, id?: string) {
  const gremlin = view.gremlins.find(item => item.id === id); if (!gremlin) return 'A gremlin';
  const paw = gremlin.size > 1 ? view.people.find(person => person.id === gremlin.paw)?.name : null; return paw ? `${gremlin.name} (${paw})` : gremlin.name;
}
/** One line of news for the room, or null for what is not news. `secrets` false leaves out what a wearer who can see the TV must not learn. */
export function eventLine(event: GameEvent, view: View, house: House, secrets = true): string | null {
  const who = credit(view, event.by), wearer = wearerName(view), plus = event.points ? ` +${event.points}` : '';
  switch (event.kind) {
    case 'placed': return secrets && event.play && house.nodes[event.node ?? -1] ? `${who} left ${event.play === 'goo' ? 'goo' : `a ${PLAYS[event.play].name.toLowerCase()}`} in the ${house.room[house.nodes[event.node!].room].name}.` : null;
    case 'sprung': return event.scare === 'pounce' ? `${who} pounced!` : event.scare === 'bug' ? null : `${who}’s ${SCARE_NAMES[event.scare ?? 'crate']} sprang!`;
    case 'flinch': return `Flinch ${event.score}: ${flinchWord(event.score ?? 0).toLowerCase()}.${plus ? `${plus} to ${who}` : ` Nothing for ${who}.`}`;
    case 'goo': return `${wearer} hopped into ${who}’s goo.${plus}`;
    case 'decoy': return `${wearer} grabbed ${who}’s fake cog.${plus}`;
    case 'lever': return `${who} worked the ${(house.machines[event.machine ?? 0]?.name ?? 'machine').toLowerCase()}.${plus}`;
    case 'dark': return `${who} cut the lights.`;
    case 'bugout': return `${who} wound up a clatterbug.`;
    case 'caught': return `${who}’s clatterbug tied ${wearer}’s laces.${plus}`;
    case 'bonk': return event.hit === 'gremlin' ? event.by ? `${wearer} bonked ${who}!` : null : event.hit === 'boo' ? `${wearer} set off ${who}’s trap from a safe distance.` : event.hit === 'decoy' ? event.by ? `${wearer} popped ${who}’s fake cog.` : null : event.hit === 'bug' ? `${wearer} flipped ${who}’s clatterbug.` : null;
    case 'cog': return `${wearer} has cog ${event.score} of ${COGS}.`;
    case 'awake': return 'All three cogs. The house is awake!';
    case 'locked': return `The Great Door wants ${event.score} more.`;
    case 'open': return 'The Great Door is opening!';
    case 'escape': return `${wearer} is out!`;
    case 'timeup': return 'Time’s up.';
    case 'combo': return `Combo! ${who} and ${credit(view, event.with)}${plus} each.`;
    case 'reach': return secrets ? `${who} has a paw in ${wearer}’s pocket…` : null;
    case 'snatched': return `${who} picked ${wearer}’s pocket. A cog is back in the house!${plus}`;
    case 'spotted': return `${wearer} caught ${who} red-pawed.`;
    default: return null;
  }
}
type Stamp = { word: string; sub?: string; tone: 'sun' | 'coral' | 'lime' | 'sky' | 'grape' };
/** The big word the TV slaps on the screen when something lands: every catch and every step of an escape gets its moment. */
function stampFor(event: GameEvent, view: View, house: House): Stamp | null {
  const who = credit(view, event.by), wearer = wearerName(view);
  switch (event.kind) {
    case 'goo': return { word: 'Splat!', sub: `${wearer} is stuck in ${who}’s goo`, tone: 'lime' };
    case 'decoy': return { word: 'Fake!', sub: `${who}’s fake cog cost ${wearer} ${event.score} seconds`, tone: 'coral' };
    case 'caught': return { word: 'Laces tied!', sub: `${who}’s clatterbug got ${wearer}`, tone: 'coral' };
    case 'snatched': return { word: 'Pickpocketed!', sub: `${who} put a cog back in the house`, tone: 'grape' };
    case 'spotted': return { word: 'Red-pawed!', sub: `${wearer} caught ${who} in their pocket`, tone: 'lime' };
    case 'bonk': return event.hit === 'gremlin' && event.by ? { word: 'Bonk!', sub: `${who} is seeing stars`, tone: 'sun' } : event.hit === 'decoy' && event.by ? { word: 'Popped!', sub: `${who}’s fake cog`, tone: 'lime' } : event.hit === 'bug' ? { word: 'Flipped!', sub: `${who}’s clatterbug`, tone: 'lime' } : event.hit === 'boo' ? { word: 'Defused!', sub: `${who}’s trap, from a safe distance`, tone: 'lime' } : null;
    case 'cog': return { word: `Cog ${event.score} of ${COGS}`, tone: 'sun' };
    case 'awake': return { word: 'The house is awake!', sub: 'Run for the Great Door', tone: 'coral' };
    case 'locked': return { word: 'Locked!', sub: `The Great Door wants ${event.score} more`, tone: 'coral' };
    case 'open': return { word: 'The Great Door opens!', tone: 'lime' };
    case 'lever': return event.points ? { word: `${house.machines[event.machine ?? 0]?.name ?? 'Lever'}!`, sub: `${who} sent ${wearer} the long way round`, tone: 'sky' } : null;
    case 'combo': return { word: 'Combo!', sub: `${who} and ${credit(view, event.with)}`, tone: 'sun' };
    case 'dark': return { word: 'Lights out!', sub: `${who} cut the lights`, tone: 'grape' };
    default: return null;
  }
}
/**
 * The flinch, played back: the wearer's head as a cartoon, moved by the trace the glasses recorded from a quarter second
 * before the scare, at a third of the speed. `trace` is pitch, turn, roll (degrees) and speed (cm/s) per sample.
 */
function FlinchReplay({ trace, at, serverNowMs }: { trace: readonly number[]; at: number; serverNowMs(): number }) {
  const face = useRef<SVGGElement>(null), mouth = useRef<SVGEllipseElement>(null);
  useEffect(() => {
    const count = Math.floor(trace.length / 4); if (count < 2) return; let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      // Two passes in the four seconds the panel is up.
      const t = ((serverNowMs() - at) / 2000) % 1 * (count - 1), i = Math.min(count - 2, Math.max(0, Math.floor(t))), k = Math.max(0, t - i), value = (field: number) => trace[i * 4 + field] + (trace[(i + 1) * 4 + field] - trace[i * 4 + field]) * k;
      const pitch = value(0) - trace[0], turn = value(1), roll = value(2) - trace[2], speed = Math.max(0, value(3));
      face.current?.setAttribute('transform', `translate(${(-turn * .5).toFixed(1)} ${(-pitch * .7 - Math.min(14, speed * .12)).toFixed(1)}) rotate(${(-roll * 1.2).toFixed(1)}) scale(${(1 + Math.min(.25, speed / 400)).toFixed(3)})`);
      mouth.current?.setAttribute('ry', (1.2 + Math.min(7, speed * .09 + Math.abs(pitch) * .12)).toFixed(1));
    };
    draw(); return () => cancelAnimationFrame(frame);
  }, [trace, at, serverNowMs]);
  return <svg className="wg-replay" viewBox="-40 -40 80 80" aria-hidden="true"><g ref={face}>
    <circle className="wg-replay-head" r="24"/><rect className="wg-replay-glasses" x="-22" y="-12" width="44" height="14" rx="6"/><circle className="wg-replay-eye" cx="-10" cy="-5" r="3.4"/><circle className="wg-replay-eye" cx="10" cy="-5" r="3.4"/>
    <ellipse ref={mouth} className="wg-replay-mouth" cx="0" cy="12" rx="5" ry="2"/>
  </g></svg>;
}
export function Standings({ view, me, limit = 8 }: { view: View; me?: string | null; limit?: number }) {
  const rows = view.standings, top = rows.slice(0, limit), mine = rows.findIndex(row => row.id === me), shown = mine >= limit ? [...top.slice(0, limit - 1), rows[mine]] : top;
  return <div className="wg-standings">
    {!!view.awards.length && <div className="wg-awards">{view.awards.map(award => <p key={award.title} style={{ '--tone': award.color } as CSSProperties}><span>{award.title}</span><b>{award.name}</b><small>{award.detail}</small></p>)}</div>}
    <ol>{shown.map(row => <li key={row.id} data-me={row.id === me}><i style={{ background: row.color }}>{rows.indexOf(row) + 1}</i><b>{row.name}</b><span>{row.wore ? row.escapeMs === null ? `${row.cogs} of ${COGS} cogs` : `Out in ${clock(row.escapeMs)}` : 'Gremlin'} · {row.mischief} mischief</span><strong>{row.total}</strong></li>)}</ol>
    {rows.length > shown.length && <p className="wg-more">and {rows.length - shown.length} more</p>}
    {rows.length === 1 && !!view.gremlins.length && <p className="wg-more">Computer gremlins: {view.gremlins.map(gremlin => `${gremlin.name} ${gremlin.total}`).join(' · ')}</p>}
  </div>;
}
const LESSON = ['Blink to a wisp', 'Bonk the gremlin', 'Pop the fake cog'];
const HOW = [['In the glasses', 'Find three cogs. They wake the Great Door. Get out before the clock runs down.'], ['On the phones', 'You are gremlins in the walls. Trap, scare, steal and pull the levers.'], ['Everybody', 'Shout. Help them, or send them the wrong way.']];
const GremlinRow = ({ gremlin, view, now }: { gremlin: Gremlin; view: View; now: number }) => <li data-dazed={now < gremlin.dazedUntil}><i style={{ background: gremlin.color }}/><b>{gremlin.name}{gremlin.size > 1 && <small> ×{gremlin.size} · {view.people.find(person => person.id === gremlin.paw)?.name ?? 'nobody'}</small>}</b><span className="wg-energy"><span style={{ width: `${gremlin.energy}%` }}/></span><strong>{now < gremlin.dazedUntil ? '★' : gremlin.points}</strong></li>;

export function TvHud({ view, house, watching, serverNowMs }: { view: View; house: House; /** The wearer's view is on the screen, with the cutaway in its corner. */ watching: boolean; serverNowMs(): number }) {
  const now = useNow(serverNowMs), { turn, lesson, cal, recap } = view, name = wearerName(view), solo = !view.people.length, playing = turn.phase === 'live' || turn.phase === 'paused', secrets = !view.hush;
  const lines = view.events.map(event => ({ event, text: eventLine(event, view, house, secrets) })).filter(item => item.text && now - item.event.at < 9000).slice(-3);
  const flinch = view.flinch && now - view.flinch.at < 4200 ? view.flinch : null, sprung = view.sprung && now - view.sprung.at < 1500 ? view.sprung : null, seconds = Math.ceil(turn.remainingMs / 1000);
  const stamp = [...view.events].reverse().filter(event => now - event.at < 2400).map(event => ({ event, stamp: stampFor(event, view, house) })).find(item => item.stamp);
  const grab = view.grab && secrets ? view.grab : null, people = view.people.length;
  const status = grab ? 'A paw in their pocket!' : now < view.wearer.tiedUntil ? 'Laces tied!' : now < view.darkUntil ? 'Lights out' : now < view.wearer.gooUntil ? 'Stuck in goo' : view.openAt ? 'The Great Door is opening' : view.awake ? 'Run for the Great Door!' : 'Finding cogs';
  const where = `${house.name} · turn ${turn.index + 1} of ${turn.count}`;
  return <div className="wg-tv" data-phase={turn.phase} data-awake={view.awake} data-corner={watching && !view.hush}>
    {playing && <>
      <div className="wg-tv-clock" data-low={seconds <= 10}><output className="kp-numeral">{clock(turn.remainingMs)}</output><p className="wg-cogs">{Array.from({ length: COGS }, (_, index) => <Cog key={index} on={index < view.wearer.cogs}/>)}</p><p>{status}</p><small>{turn.gentle ? `${house.name} · gentle turn` : house.name}</small></div>
      <ul className="wg-tv-gremlins" data-many={view.gremlins.length > 5}>{view.gremlins.map(gremlin => <GremlinRow key={gremlin.id} gremlin={gremlin} view={view} now={now}/>)}</ul>
      <ul className="wg-tv-feed" aria-live="polite">{lines.map(item => <li key={item.event.id} data-kind={item.event.kind}>{item.text}</li>)}</ul>
      {/* The flinch as a moment: the shout as it springs, the needle while the meter listens, then the verdict and the replay. */}
      {(sprung || flinch) && <div className="wg-tv-flinch" data-big={!!flinch && flinch.score >= 55} data-open={!flinch}>
        {flinch && <FlinchReplay trace={flinch.trace} at={flinch.at} serverNowMs={serverNowMs}/>}
        <p className="wg-tv-shout">{flinch ? flinchWord(flinch.score) : `${credit(view, sprung!.by)}’s ${SCARE_NAMES[sprung!.kind]}!`}</p>
        <div className="wg-meter"><span style={{ width: flinch ? `${Math.max(3, flinch.score)}%` : undefined }}/></div>
        <p>{flinch ? <><output className="kp-numeral">{flinch.score}</output> on the flinch meter · {flinch.points ? `+${flinch.points} to ${credit(view, flinch.by)}` : 'no points'}</> : 'Flinch meter listening…'}</p>
      </div>}
      {stamp && !sprung && !flinch && <div key={stamp.event.id} className="wg-tv-stamp" data-tone={stamp.stamp!.tone}><b>{stamp.stamp!.word}</b>{stamp.stamp!.sub && <span>{stamp.stamp!.sub}</span>}</div>}
      {grab && <div className="wg-tv-grab"><b>{credit(view, grab.by)}</b> is picking {name}’s pocket<span className="wg-meter"><span style={{ width: `${Math.min(100, (now - grab.at) / Math.max(1, grab.until - grab.at) * 100)}%` }}/></span></div>}
      {turn.phase === 'paused' && <div className="wg-tv-card"><p className="kp-eyebrow">Paused</p><h1>Glasses off?</h1><p>The clock is stopped until {name} is back in the house.</p></div>}
    </>}
    {turn.phase === 'handoff' && <div className="wg-tv-card"><p className="kp-eyebrow">{where}</p><h1>{solo ? 'Glasses on!' : `${turn.wearerName}, you’re up!`}</h1>
      <ol className="wg-tv-how">{HOW.map(([title, text]) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ol>
      <p>{solo ? 'Computer gremlins are in the walls.' : `${Math.max(0, people - 1)} ${people === 2 ? 'gremlin' : 'gremlins'} in the walls${view.gremlins.some(gremlin => gremlin.size > 1) ? `, in ${view.gremlins.length} packs` : ''}. Rather not wear them? Tap Pass on your phone.`}</p></div>}
    {turn.phase === 'ready' && (cal ? <div className="wg-tv-card" data-tone={cal.step === 'boo' ? 'lose' : undefined}><p className="kp-eyebrow">Setting the flinch meter to {name}</p>
      <h1>{cal.step === 'look' ? 'Look around calmly' : cal.step === 'wait' ? 'Wait for it…' : cal.step === 'boo' ? `Boo! Jump! (${cal.n + 1} of 3)` : 'Meter set'}</h1>
      <p>{cal.step === 'done' && cal.result ? `Looking about now scores ${cal.result.look}. The three jumps score ${cal.result.jumps.join(', ')}.` : cal.step === 'look' ? `${Math.max(0, Math.ceil((cal.until - now) / 1000))} seconds: look left, right, up and down as you would while playing.` : 'Flinch on the cue as if something had jumped out, three times.'}</p></div>
      : <div className="wg-tv-card"><p className="kp-eyebrow">{where}{turn.rookie && !solo ? ' · first turn: +30 s' : ''}</p>
        <h1>{lesson && lesson.step < 3 ? `${name} is learning the ropes` : `${name} is picking a charm`}</h1>
        {lesson ? <ol className="wg-tv-lesson">{LESSON.map((text, step) => <li key={text} data-done={lesson.step > step} data-now={lesson.step === step}>{text}</li>)}</ol>
          : <ol className="wg-tv-how">{Object.values(CHARMS).map(charm => <li key={charm.name}><b>{charm.name}</b><span>{charm.hint}</span></li>)}</ol>}
        <p>{turn.gentle ? 'A gentle turn: no jump scares. ' : ''}{solo ? 'The clock starts when a charm is picked.' : 'Gremlins: phones ready. The clock starts when a charm is picked.'}</p></div>)}
    {turn.phase === 'recap' && recap && <div className="wg-tv-card wg-tv-recap" data-tone={recap.escaped ? 'win' : 'lose'}><p className="kp-eyebrow">{recap.wearerName === 'You' ? 'The wearer' : recap.wearerName} · {house.name}</p>
      <h1>{recap.escaped ? `Out in ${clock(recap.ms)}!` : recap.cogs === COGS ? 'So close. Time’s up.' : 'Time’s up.'}</h1>
      <p>{recap.cogs} of {COGS} cogs · {recap.score} points</p>
      <ul>{recap.best && recap.best.score >= 12 && <li><span>Biggest jump</span><b>{recap.best.score}</b> at {view.people.find(person => person.id === recap.best!.by)?.name ?? credit(view, recap.best.by)}’s {SCARE_NAMES[recap.best.scare]}</li>}
        {recap.top && <li><span>Top gremlin</span><b style={{ color: recap.top.color }}>{recap.top.name}</b> with {recap.top.points} mischief</li>}</ul>
      <p>{turn.index + 1 < turn.count ? 'The glasses go to the next person.' : 'Final scores next.'}</p></div>}
    {(turn.phase === 'finale' || turn.phase === 'done') && <div className="wg-tv-card wg-tv-finale"><p className="kp-eyebrow">That’s the evening</p><h1>{!view.standings[0] ? 'Wall Gremlins' : solo ? view.standings[0].escapeMs !== null ? 'You got out!' : 'The house wins' : `${view.standings[0].name} wins!`}</h1><Standings view={view}/><p>Play again on any phone or in the glasses, or wait for the results.</p></div>}
  </div>;
}
