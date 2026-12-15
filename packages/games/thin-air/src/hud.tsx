/**
 * The TV's overlay on the mirrored drawing: letter blanks, clock, scores, the guess feed, the cards between turns, the
 * reveal and the end-of-evening show. Public view only. Built to stay readable from a sofa with 63 phones in the room:
 * the scoreboard shows the leaders and counts the rest, and nothing here grows with the roster.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { TILE_MS, finaleBeat, leader, nameOf, standings, voteSeconds } from './show';
import { LEVELS, TEAMS, TWISTS, packName, type PublicView } from './types';

const ROWS = 8;
/** The lesson in the glasses, step by step, for the room to follow. */
const LESSON_STEPS = ['Draw a line', 'Pick a colour', 'Undo it', 'Pinch Done'];
/** Letter blanks as tiles, one word per group: a hidden letter is an empty tile. `flip` turns them over one by one (the reveal). */
export function Mask({ mask, flip = false }: { mask: string; flip?: boolean }) {
  let at = 0;
  return <p className="ta-mask" data-flip={flip} style={{ '--n': Math.max(18, mask.length), '--len': mask.length } as CSSProperties} aria-label={flip ? mask : `The word: ${mask.replace(/_/g, ' blank ')}`}>
    {mask.split(' ').map((word, index) => { at++; return <span key={index}>{[...word].map((char, n) => <i key={n} data-open={char === '_'} style={flip ? { animationDelay: `${at++ * TILE_MS}ms` } : undefined}>{char === '_' ? '' : char}</i>)}</span>; })}
  </p>;
}
export const letters = (mask: string) => mask.replace(/[^_\p{L}\p{N}]/gu, '').length;
/** “Tricky · 9 letters · Kitchen chaos”, and the twist when there is one. */
export function Clues({ view }: { view: PublicView }) {
  const count = letters(view.mask), words = view.mask.split(' ').length;
  return <p className="ta-clues"><span>{LEVELS[view.level ?? 1]}</span><span>{words > 1 ? `${words} words · ` : ''}{count} letters</span>{view.pack && <span data-hint="true">{packName(view.pack)}</span>}{view.twist && <span data-twist="true">{TWISTS[view.twist][0]}</span>}</p>;
}
const Meter = ({ view }: { view: PublicView }) => <p className="ta-meter" data-full={view.of > 0 && view.got.length >= view.of}><i><b style={{ width: `${view.of ? view.got.length / view.of * 100 : 0}%` }}/></i><span>{view.got.length ? `${view.got.length} of ${view.of} got it` : `${view.of} guessing`}</span></p>;

function Scores({ view }: { view: PublicView }) {
  const rows = standings(view), people = rows.filter(row => !row.bot), big = rows.length > ROWS + 1, shown = big ? people.slice(0, ROWS) : rows, got = new Set(view.got), away = new Set(view.away);
  return <div className="ta-side">
    {view.teams && <p className="ta-teams">{TEAMS.map(([name, color], index) => <span key={name} style={{ borderColor: color }}><b style={{ background: color }}/>{name}<strong>{view.teams![index]}</strong></span>)}</p>}
    <ol className="ta-scores" aria-label="Scores" data-big={big}>{shown.map(row => {
      const draws = row.id === view.wearer;
      return <li key={row.id} data-got={got.has(row.index)} data-draws={draws} data-away={away.has(row.index)} data-bot={row.bot}><b style={{ background: row.team === undefined ? row.color : TEAMS[row.team][1] }}/><span>{row.name}</span>
        {draws ? <em>draws</em> : got.has(row.index) ? <em role="img" aria-label="Got it"><Check width="100%" height="100%" strokeWidth={3.5} aria-hidden="true"/></em> : away.has(row.index) ? <em>away</em> : null}<strong>{row.score}{row.gain ? <small>+{row.gain}</small> : null}</strong></li>;
    })}</ol>
    {big && <p className="ta-more">and {people.length - ROWS} more on their phones</p>}
  </div>;
}

function Finale({ view, nowMs, wearer }: { view: PublicView; nowMs: number; wearer: string }) {
  const beat = finaleBeat(view, nowMs - view.phaseAt), rows = standings(view), people = rows.filter(row => !row.bot), best = people[0]?.score ?? 0, winners = people.filter(row => row.score === best);
  if (beat.part === 'intro') return <div className="ta-card"><p className="kp-eyebrow">That’s the evening</p><h1>{view.gallery.length ? 'First, the gallery' : 'And the scores are in'}</h1>{!!view.gallery.length && <p>The drawings this room read best, and the one nobody could.</p>}</div>;
  if (beat.part === 'gallery') {
    const item = view.gallery[beat.item], unseen = !item.got;
    return <div className="ta-caption" key={beat.item}><p className="kp-eyebrow">Gallery · {beat.item + 1} of {view.gallery.length}{unseen ? ' · the one that got away' : ''}</p><h1>{item.word}</h1>
      <p>Drawn by <b>{nameOf(view, item.by)}</b>{item.author !== undefined && <> · written by <b>{nameOf(view, item.author)}</b></>}{item.twist && <> · {TWISTS[item.twist][0].toLowerCase()}</>}</p>
      <p className="ta-caption-got" data-none={unseen}>{unseen ? 'Nobody got it' : `${item.got} of ${item.of} got it`}{item.best && <> · best wrong guess: “{item.best}”</>}</p></div>;
  }
  if (beat.part === 'awards') return <div className="ta-awards"><p className="kp-eyebrow">Tonight’s awards</p><ul>{view.awards!.slice(0, beat.item).map(award => <li key={award.title}><strong>{award.title}</strong><span>{nameOf(view, award.to)}</span><small>{award.note}</small></li>)}</ul></div>;
  const teams = view.teams, top = leader(teams);
  return <div className="ta-card ta-finale"><p className="kp-eyebrow">Final scores</p>
    <h1>{teams ? top === null ? 'The teams tie!' : `Team ${TEAMS[top][0]} wins!` : people.length === 1 ? `${best} points!` : winners.length === 1 ? `${winners[0].name} wins!` : `${winners.slice(0, 3).map(row => row.name).join(' & ')}${winners.length > 3 ? ' & more' : ''} share it!`}</h1>
    {teams && <p className="ta-teams">{TEAMS.map(([name, color], index) => <span key={name} style={{ borderColor: color }}><b style={{ background: color }}/>{name}<strong>{teams[index]}</strong></span>)}</p>}
    <ol data-many={people.length > 6}>{people.slice(0, 12).map(row => <li key={row.id}><i>{row.place}</i><b style={{ background: row.team === undefined ? row.color : TEAMS[row.team][1] }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol>
    {people.length > 12 && <p className="ta-more">and {people.length - 12} more: everyone’s place is on their phone</p>}
    <p>{people.length === 1 ? <>Pinch <b>Play again</b> in the glasses</> : <>Tap <b>Play again</b> on a phone</>} for another evening{people.length > 1 && `: ${wearer} draws again`}.</p></div>;
}

export function TvHud({ view, nowMs }: { view: PublicView; nowMs: number }) {
  // The artist is whoever joined as the glasses, all evening. `alone` is a room with nobody on a phone.
  const wearer = view.roster.find(seat => seat.id === view.headsetId)?.name ?? 'The artist', alone = view.roster.every(seat => seat.bot || seat.id === view.headsetId);
  const drawing = view.phase === 'live' || view.phase === 'paused', seconds = Math.ceil(view.remainingMs / 1000), order = `Drawing ${view.index + 1} of ${view.turns}`, twist = view.twist ? TWISTS[view.twist] : null;
  if (view.phase === 'finale') return <div className="ta-hud" data-phase="finale" data-turn={view.turn}><Finale view={view} nowMs={nowMs} wearer={wearer}/></div>;
  let card: ReactNode = null;
  if (view.phase === 'handoff') card = <div className="ta-card" key={`h${view.turn}`}><p className="kp-eyebrow">{order}</p><h1>{wearer}, glasses on!</h1><p>Put on the glasses to pick a card.{!alone && ' Everyone else: thumbs ready.'}</p>
    {twist && <p className="ta-twist"><b>Twist: {twist[0]}</b>{twist[1]}</p>}
    {view.fave && <p className="ta-fave"><b>Crowd favourite</b>“{view.fave.text}” from {nameOf(view, view.fave.by)}</p>}
    {view.hat !== undefined && <p className="ta-hat">{view.hat ? `${view.hat} ${view.hat === 1 ? 'word' : 'words'} in the hat.` : 'The hat is empty.'} Write one for {wearer} to draw: it is on your phone now.</p>}
    {view.nudge && <p className="ta-nudge">Glasses still off? Anybody can skip this drawing from their phone.</p>}</div>;
  else if (view.phase === 'ready') card = <div className="ta-card" key={`r${view.turn}`}><p className="kp-eyebrow">{order}</p>
    {view.lesson ? <><h1>{wearer} is learning the pen</h1><ol className="ta-lesson">{LESSON_STEPS.map((text, n) => <li key={text} data-state={n < (view.step ?? 0) ? 'done' : n === (view.step ?? 0) ? 'now' : 'next'}>{text}</li>)}</ol><p>Look down to find the palette near your waist.</p></> : <><h1>{wearer} is choosing a card…</h1><p>Drag the sketch on your phone to see it from the side.</p></>}
    {twist && <p className="ta-twist"><b>Twist: {twist[0]}</b>{twist[1]}</p>}</div>;
  else if (view.phase === 'paused') card = <div className="ta-card ta-card-small"><h1>Paused</h1><p>Waiting for the glasses. Keep guessing.</p></div>;
  const wrong = view.wrong ?? [];
  return <div className="ta-hud" data-phase={view.phase} data-turn={view.turn} data-ink={view.ink.length}>
    <div className="ta-top">
      {view.phase === 'recap' ? <div className="ta-reveal" key={view.turn}><p className="kp-eyebrow">It was</p><Mask mask={view.mask} flip/>
        <p className="ta-reveal-got" data-none={!view.got.length}>{view.got.length ? `${view.got.length} of ${view.of} got it` : 'Nobody got it'}{view.author !== undefined && <> · {nameOf(view, view.author)} wrote it</>}</p></div>
        : drawing && <div className="ta-word"><Mask mask={view.mask}/><Clues view={view}/><Meter view={view}/></div>}
    </div>
    {drawing && <output className="ta-clock kp-numeral" data-low={seconds <= 10} aria-label="Seconds left">{seconds}</output>}
    <Scores view={view}/>
    {drawing && <ul className="ta-feed" aria-label="Guesses" aria-live="off">{view.feed.slice(-3).map(item => <li key={item.n} data-kind={item.kind}><b>{nameOf(view, item.by)}</b>{item.kind === 'wrong' ? <span>{item.text}?</span> : item.kind === 'close' ? <span>is close!</span> : <span>got it!</span>}</li>)}</ul>}
    {view.phase === 'recap' && <div className="ta-after">
      {!!wrong.length && <><p className="kp-eyebrow">Vote on your phone · {voteSeconds(view, nowMs)}s</p><ul>{[...wrong].sort((a, b) => b.laughs - a.laughs || a.n - b.n).slice(0, 3).map(item => <li key={item.n} data-liked={item.laughs > 0}><span>“{item.text}”</span><b>{nameOf(view, item.by)}</b>{item.laughs > 0 && <em>ha ×{item.laughs}</em>}</li>)}</ul></>}
      <p className="ta-next">{view.index + 1 < view.turns ? <>{wearer} draws again: <b>drawing {view.index + 2} of {view.turns}</b></> : 'That was the last drawing'}</p></div>}
    {view.lastCall && view.phase === 'live' && <p className="ta-lastcall">Last call!</p>}
    {card}
  </div>;
}
