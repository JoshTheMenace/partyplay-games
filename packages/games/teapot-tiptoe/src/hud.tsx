/** Words and standings shared by every screen, and the TV's HUD. */
import type { ReactNode } from 'react';
import { HOUSES, roomAt } from './houses';
import { KIND_NAMES, RULES, players, type Fx, type Player, type View } from './model';

export const clock = (ms: number) => { const seconds = Math.ceil(ms / 1000); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
export const RULE_NAMES = ['Classic', 'Lights out', 'Crumb feast'] as const;
export const RULE_BLURBS = ['Hide, tiptoe, freeze when watched.', 'The seeker sees only what the torch lights.', 'Twice the crumbs, twice as fast.'] as const;
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const sizeHint = (bothHands: boolean) => bothHands ? 'PINCH WITH BOTH HANDS\nTO TURN AND STRETCH IT' : 'TRY TURN OR SIZE\nABOVE THE HOUSE';
const short = (name: string) => name.replace('stack of ', '');
/** A line for the newest thing that happened, in words the seeker may read too. */
export function news(view: View, item: Fx): string {
  const h = HOUSES[view.house], who = view.cast[view.tally.findIndex((slot, i) => i % 4 === 3 && slot === item.slot) >> 2]?.name ?? 'A mouse', room = (h.rooms[roomAt(h, item.x, item.z)]?.name ?? 'house').toLowerCase();
  switch (item.t) {
    case 'catch': return `Caught ${who}!${item.kind! >= 0 ? ` It was the ${short(KIND_NAMES[item.kind!])}.` : ''}`;
    case 'spot': return `Spotted ${who}!`;
    // A ghost's trick says so itself.
    case 'miss': return view.fx.some(other => other.t === 'fool' && other.at === item.at) ? '' : `Just a ${short(KIND_NAMES[item.kind!])}. −${RULES.missMs / 1000} s`;
    case 'fool': return `${who}’s ghost fooled the seeker! −${RULES.missMs / 1000} s`;
    case 'squeak': return ['Squeak!', 'Cheeky squeak!', 'Squeak, right under their nose!'][item.tier ?? 0];
    case 'rattle': return item.tier ? 'Rattled them out!' : `Nobody under there. −${RULES.rattleMs / 1000} s`;
    case 'prank': return h.gadgets[item.kind ?? 0]?.says ?? '';
    case 'door': return `A door bangs by the ${room}.`;
    case 'home': return item.tier === 2 ? `The golden crumb went down the ${room} hole!` : `A crumb went down the ${room} hole.`;
    case 'hunt': return 'The hunt is on!';
    case 'pop': return (RULES.drill as readonly number[]).includes(item.tier ?? 0) ? 'Pop! That earns another Shake.' : 'Pop!';
    case 'quake': return !item.tier ? 'The house is shaking! Freeze!' : item.tier > 1 ? `Shake! ${item.tier - 1} ${item.tier === 2 ? 'mouse' : 'mice'} yelped.` : 'Shake! Nobody was moving.';
    case 'gold': return `A golden crumb in the ${(h.rooms[item.kind ?? 0]?.name ?? 'house').toLowerCase()}!`;
    case 'skip': return 'That hunt was skipped.';
    default: return '';
  }
}
/** A few words to float where it happened, in the glasses and in the mirror. */
export function toast(view: View, item: Fx): string {
  const who = view.cast[view.tally.findIndex((slot, i) => i % 4 === 3 && slot === item.slot) >> 2]?.name ?? 'A mouse';
  return item.t === 'catch' ? `Caught ${who}!` : item.t === 'spot' ? `Spotted ${who}!` : item.t === 'fool' ? `Ghost trick! −${RULES.missMs / 1000} s` : item.t === 'miss' ? view.fx.some(other => other.t === 'fool' && other.at === item.at) ? '' : `Just a ${short(KIND_NAMES[item.kind!])} −${RULES.missMs / 1000} s`
    : item.t === 'rattle' ? item.tier ? 'Rattled out!' : `Empty −${RULES.rattleMs / 1000} s` : item.t === 'pop' ? (RULES.drill as readonly number[]).includes(item.tier ?? 0) ? 'Pop! +1 Shake' : 'Pop!' : item.t === 'gold' ? 'Golden crumb!' : item.t === 'yelp' ? 'Eek!' : '';
}
/** Between hunts nothing is handed over: the same giant goes again. Empty after the last one. */
export const upNext = (view: View) => view.nth < view.of ? `Hunt ${view.nth + 1} of ${view.of} is next.` : '';
/** What every screen says about the turn: a headline and a line under it. */
export function headline(view: View): [string, string] {
  const people = players(view), wearer = people.find(person => person.id === view.wearer)?.name ?? 'Seeker', hiders = people.filter(person => person.role === 'hide'), caught = hiders.filter(person => person.caught).length, house = HOUSES[view.house].name;
  if (view.phase === 'finale' || view.phase === 'done') {
    const humans = people.filter(person => !person.bot), best = Math.max(0, ...humans.map(person => person.score)), leaders = humans.filter(person => person.score === best);
    const points = `${best} ${best === 1 ? 'point' : 'points'}`;
    if (humans.length === 1) return [caught === hiders.length ? 'Every mouse caught!' : `Caught ${caught} of ${hiders.length} mice`, `You scored ${points}.`];
    return ['Final standings', leaders.length === 1 ? `${leaders[0].name} wins with ${points}.` : `${leaders.length} players tie at ${points}.`];
  }
  return view.phase === 'handoff' ? [view.nth > 1 ? `Hunt ${view.nth} of ${view.of}, ${wearer}!` : `${wearer}, you’re up!`, view.nth > 1 ? `With the glasses on, put ${house} on the floor.` : `Sit down, put on the glasses and put ${house} on the floor.`]
    : view.phase === 'ready' ? [`Pinch Start, ${wearer}!`, `The mice get ${view.hides} seconds to hide in ${house}.`]
    : view.phase === 'paused' ? ['Paused', 'The glasses came off. The clock waits.']
    : view.sub === 'over' ? [caught === hiders.length ? `${wearer} caught them all!` : `${wearer} caught ${caught} of ${hiders.length}`, `${caught === hiders.length ? `With ${clock(view.left)} to spare.` : 'The rest were hiding here.'} ${upNext(view)}`.trim()]
    : view.sub === 'hide' ? [`No peeking! ${Math.ceil(view.hide / 1000)}`, view.popped ? `The mice are hiding. ${wearer} has popped ${view.popped} dust ${view.popped === 1 ? 'bunny' : 'bunnies'}.` : `The mice are hiding. ${wearer} warms up on dust bunnies.`] : ['', ''];
}
/** Where somebody stands among the people (computer mice have no score). */
export const rankOf = (people: readonly Player[], person: Player) => 1 + people.filter(other => !other.bot && other.score > person.score).length;

/** The TV's HUD over the mirror. The wearer can see the TV through the glasses, so it shows nothing they may not know. */
export function TvHud({ view, nowMs: now }: { view: View; nowMs: number }): ReactNode {
  const [title, line] = headline(view), latest = view.fx.filter(item => item.t !== 'over' && item.t !== 'yelp' && now - item.at < 2600 && news(view, item)).at(-1), final = view.phase === 'finale' || view.phase === 'done', over = view.sub === 'over' || final;
  const people = players(view), seeker = people.find(person => person.role === 'seek'), hiders = people.filter(person => person.role === 'hide'), caught = hiders.filter(person => person.caught).length, crowd = hiders.length > 8, hunt = view.sub === 'hunt';
  return <div className="tt-tv" data-phase={view.phase} data-sub={view.sub} data-crowd={crowd || undefined}>
    <header>
      <div className="tt-tv-left">
        {!final && <p className="tt-tv-clock kp-numeral" data-low={hunt && view.left < 10000 || undefined}>{view.sub === 'hide' ? Math.ceil(view.hide / 1000) : clock(view.left)}</p>}
        <p className="tt-tv-where"><b>{HOUSES[view.house].name}</b>{view.rule > 0 && <em>{RULE_NAMES[view.rule]}</em>}<span>Hunt {view.nth} of {view.of}</span></p>
        {hunt && <p className="tt-tv-shakes" aria-label={`${view.shakes} shakes left`}>Shakes {[0, 1, 2].map(i => <i key={i} data-on={i < view.shakes || undefined}/>)}{view.quake > 0 && <strong>Shaking!</strong>}</p>}
      </div>
      {/* The last turn's parts are over by the final standings, which list everybody. */}
      {!final && <div className="tt-tv-cast">
        {seeker && <p className="tt-tv-seeker"><i style={{ background: seeker.color }} aria-hidden="true"/><span>{seeker.name}</span><em>seeking{hunt || over ? ` +${seeker.turn}` : ''}</em></p>}
        {/* A small house lists its mice by name; a crowd is a board of dots, with a count. */}
        {crowd ? <><p className="tt-tv-count kp-numeral"><b>{hiders.length - caught}</b> hiding · <b>{caught}</b> caught</p><ol className="tt-tv-dots">{hiders.map(person => <li key={person.id} data-caught={person.caught || undefined} style={{ background: person.color }} title={person.name}/>)}</ol></>
          : <ol className="tt-tv-names">{hiders.map(person => <li key={person.id} data-caught={person.caught || undefined}><i style={{ background: person.color }} aria-hidden="true"/><span>{person.name}</span><em>{person.caught ? 'ghost' : person.bot ? 'computer' : ''}</em>{!person.bot && <b className="kp-numeral">{person.score}</b>}</li>)}</ol>}
      </div>}
    </header>
    {title && <section className="tt-tv-banner"><h1>{title}</h1><p>{line}</p>{over && <Standings view={view} limit={10}/>}</section>}
    {latest && !title && <p className="tt-tv-news" data-kind={latest.t} key={latest.n}>{news(view, latest)}</p>}
  </div>;
}
/**
 * The standings between and after turns: this turn's points beside the running score. Computer mice have no score: after a
 * turn they are listed as caught or not, and at the end not at all. `limit` shows the top of a long list (and always `me`).
 */
export function Standings({ view, me, limit = 99 }: { view: View; me?: string | null; limit?: number }) {
  const recap = view.sub === 'over' && view.phase === 'recap', all = players(view).filter(person => recap && person.role !== 'idle' || !person.bot).sort((a, b) => +a.bot - +b.bot || b.score - a.score), people = all.filter(person => !person.bot);
  const mine = people.find(person => person.id === me), rows = all.slice(0, limit);
  if (mine && !rows.includes(mine)) rows[limit - 1] = mine;
  return <>
    {mine && people.length > 6 && <p className="tt-mine">You are <b>{ordinal(rankOf(people, mine))}</b> of {people.length} with <b className="kp-numeral">{mine.score}</b>{recap && mine.role !== 'idle' && <em> (+{mine.turn} this turn)</em>}</p>}
    <ol className="tt-standings" data-long={rows.length > 8 || undefined}>{rows.map(person => <li key={person.id} data-me={person.id === me || undefined} data-bot={person.bot || undefined}>
      {!person.bot && <b className="tt-rank kp-numeral">{rankOf(people, person)}</b>}<i style={{ background: person.color }} aria-hidden="true"/><span>{person.name}</span>
      {recap && <em>{person.role === 'seek' ? `seeker +${person.turn}` : person.bot ? person.caught ? 'caught' : 'got away' : person.role === 'hide' ? `${person.caught ? 'caught' : 'survived'} +${person.turn}` : ''}</em>}{!person.bot && <b className="kp-numeral">{person.score}</b>}
    </li>)}</ol>
    {all.length > rows.length && <p className="tt-more">and {all.length - rows.length} more: everyone’s place is on their phone.</p>}
  </>;
}
