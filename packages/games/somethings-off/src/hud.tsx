import type { CSSProperties } from 'react';
import { BadgeCheck, Crown, Search, Sparkles } from 'lucide-react';
import { ChangePair } from './curio';
import { XR_TURN_DEFAULTS } from '../../../party-xr/src/turns';
import { COLLECTIONS, SEALS, clockText, type View } from './model';
import { clues, eventLine, nameOf, playing, revealLine, revealNow, scanText, wearerName } from './show';

export const COVER = '/games/somethings-off/cover.webp';
export const tint = (view: View) => ({ '--so-ink': COLLECTIONS[view.collection].ink, '--so-gem': COLLECTIONS[view.collection].gem }) as CSSProperties;
export const standings = (view: View) => view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.reveal?.gains[index] ?? 0 })).filter(row => !row.bot).sort((a, b) => b.score - a.score);
export const Name = ({ name }: { name: string }) => <span className={name.length > 10 ? 'so-long-name' : undefined}>{name}</span>;

export function Scores({ view, playerId, final = false }: { view: View; playerId?: string | null; final?: boolean }) {
  const rows = standings(view), best = rows[0].score, winners = rows.filter(row => row.score === best);
  const win = rows.length === 1 ? `${best} points!` : winners.length === 1 ? <><Name name={rows[0].name}/> wins!</> : `${winners.length} share the win!`;
  const recap = view.reveal?.abandoned ? 'Turn cancelled' : view.reveal?.sweep ? 'Every trick caught!' : `${view.tally.found} of ${view.saboteurs} tricks caught`;
  const columns = Math.min(3, Math.ceil(rows.length / 11)), personal = rows.find(row => row.id === playerId);
  const ranks = new Map<number, number>();
  rows.forEach((row, i) => { if (!ranks.has(row.score)) ranks.set(row.score, i + 1); });
  return <section className="so-rank" data-columns={columns} data-large={rows.length > 33}>
    <p className="kp-eyebrow">{final ? 'Something’s Off  ·  Final scores' : `Turn ${view.index + 1} of ${view.turns}${view.next ? ` · Next up · ${nameOf(view, view.next)}` : ''}`}</p>
    <h1>{final ? win : recap}</h1>
    {personal && rows.length > 5 && <p className="so-personal">You · #{ranks.get(personal.score)} · {personal.score} points</p>}
    <ol className="so-gains" style={{ '--so-rows': Math.ceil(rows.length / columns) } as CSSProperties}>
      {rows.map(row => <li key={row.id} data-me={row.id === playerId} data-win={final && row.score === best}>
        <b>{final && row.score === best ? <Crown aria-label="Winner"/> : ranks.get(row.score)}</b>
        <span><i style={{ background: row.color }}/>{row.name}</span>
        {!final && <em>{row.gain > 0 && `+${row.gain}`}</em>}<strong>{row.score}</strong>
      </li>)}
    </ol>
  </section>;
}

export function Heard({ view }: { view: View }) {
  return <ul className="so-heard" aria-label="Tricks heard in the dark">{clues(view).map(({ label, solved }, index) =>
    <li key={index} data-found={solved}>{solved && <BadgeCheck aria-label="Caught"/>}{label}</li>)}</ul>;
}

export function Caption({ view, index }: { view: View; index: number }) {
  const reveal = view.reveal!, item = reveal.items[index];
  if (!item) return <div className="so-caption"><h2>{reveal.abandoned ? 'Turn cancelled' : 'Back to the original cabinet…'}</h2></div>;
  const line = revealLine(view, item);
  return <div className="so-caption" key={index} data-found={item.found}>
    <ChangePair before={reveal.base[item.a]} after={view.scene![item.a]}/>
    <div><p className="kp-eyebrow">{index + 1} of {reveal.items.length} · {item.found ? 'Caught' : 'Got away'}</p>
      <h2><b>{line.who}</b> {line.did}</h2><p>{line.verdict}</p></div>
  </div>;
}

/** Both immersive modes use this identical public-only overlay. */
export function TvHud({ view, serverNowMs }: { view: View; serverNowMs(): number }) {
  const now = serverNowMs(), stage = playing(view) ? view.stage : null, who = wearerName(view);
  const told = revealNow(view, now), summing = told && told.index >= view.reveal!.items.length, hunt = stage === 'hunt', dark = stage === 'dark';
  const event = view.events.at(-1), fresh = event && event.k !== 'meddle' && now - event.t < (event.k === 'rattle' ? 1700 : 3000);
  const header = hunt ? 'The hunt' : dark ? 'Lights out' : 'Memorise';
  return <div className="so-hud" data-phase={view.phase} data-stage={stage ?? 'none'} data-turn={view.turn} style={tint(view)}>
    {(view.phase === 'handoff' || view.phase === 'ready') && <div className="so-card so-welcome">
      <img src={COVER} alt=""/>
      <div>
        <p className="kp-eyebrow">{COLLECTIONS[view.collection].title} · Turn {view.index + 1} of {view.turns}</p>
        <h1>{view.wearer === view.headsetId ? 'Glasses on!' : <><Name name={who + ','}/> glasses on!</>}</h1>
        <p><Search/> <span><b>Detective</b> · Memorise for 20s. Mark two shelves, then hunt for changes.</span></p>
        <p><Sparkles/> <span><b>Phones</b> · {view.grouped ? 'Vote in crews. Everyone who votes can earn points.' : 'Pick a trick and a target.'} Fool the detective to score.</span></p>
        <strong>{view.left ? `Turn passes in ${clockText(view.left)}` : view.phase === 'ready' ? `Pinch or wait ${clockText(XR_TURN_DEFAULTS.readyMs - now + view.phaseAt)}` : 'Waiting for the glasses…'}</strong>
      </div>
    </div>}
    {view.phase === 'paused' && <div className="so-card"><h1>Clock paused</h1><p>Put the glasses back on to continue.</p></div>}
    {view.phase === 'live' && stage && <>
      <div className="so-status" data-low={view.left <= 5000 && !dark}>
        <span>{header}<small>{hunt ? `${view.tally.found}/${view.saboteurs} caught` : dark ? `${view.heard.length}/${view.saboteurs} heard` : `${view.locked}/${view.saboteurs} chosen`}</small></span>
        <output className="kp-numeral">{clockText(view.left)}</output>
      </div>
      {dark && <div className="so-card so-shut"><p className="kp-eyebrow">Shutters down</p>
        <h1>{view.heard.length ? 'Listen for the tricks…' : 'Something’s moving…'}</h1>
        <Heard view={view}/><p>Phones · Predict how many tricks will be caught.</p></div>}
      {!dark && <div className="so-news" data-tone={fresh ? event.k : ''}>
        {hunt && <Heard view={view}/>}
        <p key={fresh ? event.n : stage}>{fresh ? eventLine(view, event) : hunt ? view.scan ? `Unsolved objects · ${scanText(view)}` : 'Point & pinch to accuse  ·  A miss costs 4s' :
          `${COLLECTIONS[view.collection].title}  ·  ${view.seals.length}/${SEALS} shelves marked`}</p>
      </div>}
    </>}
    {told && !summing && <Caption view={view} index={told.index}/>}
    {(summing || view.phase === 'finale') && <div className="so-card so-summary">
      <Scores view={view} final={!summing}/>
      {!summing && !view.roster.some(row => row.id === view.headsetId) && <p>Tap Play again on a phone for the next group of detectives.</p>}
    </div>}
  </div>;
}
