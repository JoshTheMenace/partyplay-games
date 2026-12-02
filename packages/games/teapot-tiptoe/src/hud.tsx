/** Words and standings shared by every screen, and the TV's HUD. */
import type { ReactNode } from 'react';
import { KINDS, RULES, type Fx, type View } from './model';

export const clock = (ms: number) => { const seconds = Math.ceil(ms / 1000); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
/** A line for the newest thing that happened, in words the seeker may read too. */
export function news(view: View, item: Fx): string {
  const who = view.cast.find(person => person.slot === item.slot)?.name ?? 'A mouse';
  return item.t === 'catch' ? `Caught ${who}!${item.kind! >= 0 ? ` It was the ${KINDS[item.kind!]}.` : ''}` : item.t === 'spot' ? `Spotted ${who}!` : item.t === 'miss' ? `Just a ${KINDS[item.kind!] === 'books' ? 'stack of books' : KINDS[item.kind!]}. −${RULES.missMs / 1000} s` : item.t === 'squeak' ? ['Squeak!', 'Cheeky squeak!', 'Squeak, right under their nose!'][item.tier ?? 0] : item.t === 'hunt' ? 'The hunt is on!' : '';
}
/** What every screen says about the turn: a headline and a line under it. */
export function headline(view: View): [string, string] {
  const wearer = view.cast.find(person => person.id === view.wearer)?.name ?? 'Seeker', hiders = view.cast.filter(person => person.role === 'hide'), caught = hiders.filter(person => person.caught).length;
  return view.phase === 'handoff' ? [`${wearer}, you’re up!`, 'Put on the glasses and put the parlour down.']
    : view.phase === 'ready' ? [`Ring the bell, ${wearer}!`, `Mice get ${RULES.hideMs / 1000} seconds to hide.`]
    : view.phase === 'paused' ? ['Paused', 'The glasses came off. The clock waits.']
    : view.phase === 'finale' || view.phase === 'done' ? ['Final standings', 'Everyone has had the glasses.']
    : view.sub === 'over' ? [caught === hiders.length ? `${wearer} caught them all!` : `${wearer} caught ${caught} of ${hiders.length}`, caught === hiders.length ? `With ${clock(view.left)} to spare.` : 'The rest were hiding here.']
    : view.sub === 'hide' ? [`No peeking! ${Math.ceil(view.hide / 1000)}`, 'The mice are hiding.'] : ['', ''];
}

/** The TV's HUD over the mirror. The wearer can see the TV through the glasses, so it shows nothing they may not know. */
export function TvHud({ view, nowMs: now }: { view: View; nowMs: number }): ReactNode {
  const [title, line] = headline(view), latest = view.fx.filter(item => item.t !== 'over' && now - item.at < 2400).at(-1), over = view.sub === 'over' || view.phase === 'finale' || view.phase === 'done';
  return <div className="tt-tv" data-phase={view.phase} data-sub={view.sub}>
    <header>
      <p className="tt-tv-clock kp-numeral" data-low={view.sub === 'hunt' && view.left < 10000 || undefined}>{view.sub === 'hide' ? 'HIDE' : clock(view.left)}</p>
      <ol className="tt-tv-cast">{view.cast.map(person => <li key={person.id} data-role={person.role} data-caught={person.caught || undefined}><i style={{ background: person.color }} aria-hidden="true"/><span>{person.name}</span><em>{person.role === 'seek' ? 'seeking' : person.caught ? 'caught' : ''}</em><b className="kp-numeral">{person.score}</b></li>)}</ol>
    </header>
    {title && <section className="tt-tv-banner"><h1>{title}</h1><p>{line}</p>{over && <Standings view={view}/>}</section>}
    {latest && !title && <p className="tt-tv-news" data-kind={latest.t} key={latest.n}>{news(view, latest)}</p>}
  </div>;
}
/** The standings between and after turns: this turn's points beside the running score. */
export function Standings({ view, me }: { view: View; me?: string | null }) {
  return <ol className="tt-standings">{[...view.cast].sort((a, b) => b.score - a.score).map(person => <li key={person.id} data-me={person.id === me || undefined} data-bot={person.bot || undefined}>
    <i style={{ background: person.color }} aria-hidden="true"/><span>{person.name}</span>
    {view.sub === 'over' && view.phase === 'recap' && <em>{person.role === 'seek' ? `seeker +${person.turn}` : person.role === 'hide' ? `${person.caught ? 'caught' : 'survived'} +${person.turn}` : ''}</em>}<b className="kp-numeral">{person.score}</b>
  </li>)}</ol>;
}

