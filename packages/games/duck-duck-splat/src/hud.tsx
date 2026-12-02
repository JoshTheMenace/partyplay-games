/** DOM shared by the TV, phones and results: verdict words, standings, the turn tally and the TV's overlay. No three.js here. */
import type { ResultsViewProps } from '../../../party-ui/src/index';
import { AMMO, POINTS, type Result, type Tally, type Verdict, type View } from './model';

export const VERDICT_WORDS: Record<Verdict, [string, string]> = {
  hit: ['SPLAT!', '#ff5748'], splash: ['Splash!', '#28c6e7'], shave: ['Close shave', '#78d955'], dodge: ['Dodged', '#78d955'], swat: ['Swatted!', '#ffd24a'],
  gold: ['Golden!', '#ffd24a'], wide: ['Wide', '#a9b3e6'], lost: ['Missed it', '#a9b3e6'], void: ['Fizzled', '#a9b3e6'],
};
/** One line of the TV's feed, or null for a flight that scored nobody. */
export function feedLine(view: View, result: Result): { text: string; points: number; tone: string } | null {
  const { roster, wearer } = view.base, thrower = roster[result.by]?.name ?? 'The house', who = roster[wearer]?.name ?? 'The wearer', item = AMMO[result.kind].label.toLowerCase(), tone = VERDICT_WORDS[result.verdict][1];
  switch (result.verdict) {
    case 'hit': return { text: `${thrower} splatted ${who}`, points: result.thrower, tone };
    case 'splash': return { text: `${thrower} soaked ${who}`, points: result.thrower, tone };
    case 'shave': return { text: `${who}: close shave with ${thrower}’s ${item}`, points: result.wearer, tone };
    case 'dodge': return { text: `${who} dodged ${thrower}’s ${item}`, points: result.wearer, tone };
    case 'swat': return { text: `${who} swatted ${thrower}’s ${item}`, points: result.wearer, tone };
    case 'gold': return { text: `${who} caught the golden doughnut`, points: result.wearer, tone };
    default: return null;
  }
}
export function TallyLine({ tally }: { tally: Tally }) {
  const parts: [number, string][] = [[tally.dodges, 'dodged'], [tally.shaves, tally.shaves === 1 ? 'close shave' : 'close shaves'], [tally.swats, 'swatted'], [tally.golds, tally.golds === 1 ? 'doughnut' : 'doughnuts'], [tally.taken, tally.taken === 1 ? 'splat taken' : 'splats taken']];
  return <ul className="dds-tally">{parts.map(([count, label]) => <li key={label} data-zero={count === 0}><b className="kp-numeral">{count}</b>{label}</li>)}</ul>;
}
/** People by score. Computer throwers are listed on the TV during play but never ranked. */
export function Standings({ view, me = -1, everyone = false }: { view: View; me?: number; everyone?: boolean }) {
  const rows = view.base.roster.map((person, index) => ({ person, index, score: view.scores[index] ?? 0 })).filter(row => everyone || !row.person.bot).sort((a, b) => b.score - a.score || a.index - b.index);
  return <ol className="dds-standings" data-rows={rows.length}>{rows.map(row => <li key={row.person.id} data-me={row.index === me} data-wearer={row.index === view.base.wearer} data-bot={!!row.person.bot}>
    <i style={{ background: row.person.color }}>{row.person.bot ? '' : 1 + rows.filter(other => !other.person.bot && other.score > row.score).length}</i><span>{row.person.name}{row.index === view.base.wearer && <em> · glasses</em>}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>;
}

/** Over the TV's mirror: the clock, who is wearing, the scores, the feed, and a card for every phase that is not play. */
export function TvHud({ view, nowMs }: { view: View; nowMs: number }) {
  const { roster, wearer, order } = view.base, who = roster[wearer], seconds = Math.ceil(view.left / 1000), turnIndex = order.indexOf(wearer), next = roster[order[turnIndex + 1]];
  const feed = view.results.map(result => ({ result, line: feedLine(view, result) })).filter(item => item.line).slice(-4), pop = [...view.results].reverse().find(result => nowMs - result.at < 1400 && (result.verdict === 'hit' || result.verdict === 'swat' || result.verdict === 'gold' || result.verdict === 'shave' || result.verdict === 'splash'));
  return <div className="dds-tv" data-phase={view.phase} data-turn={view.turn}>
    <div className="dds-tv-top">
      {who && <p className="dds-tv-wearer"><i style={{ background: who.color }}/><span>{who.name}</span><b className="kp-numeral">{view.turnScores[wearer]}</b><small>turn {turnIndex + 1} of {order.length}</small></p>}
      {(view.phase === 'live' || view.phase === 'paused') && <output className="dds-tv-clock kp-numeral" data-low={seconds <= 10} aria-label="Seconds left">{seconds}</output>}
    </div>
    <div className="dds-tv-scores"><Standings view={view} everyone/></div>
    <ul className="dds-tv-feed" aria-label="What just happened">{feed.map(({ result, line }) => <li key={result.id} style={{ borderColor: line!.tone }}><span>{line!.text}</span><b style={{ color: line!.tone }}>+{line!.points}</b></li>)}</ul>
    {pop && view.phase === 'live' && <p key={pop.id} className="dds-tv-pop" style={{ color: VERDICT_WORDS[pop.verdict][1] }}>{VERDICT_WORDS[pop.verdict][0]}<small>{roster[pop.thrower ? pop.by : wearer]?.name} +{pop.thrower || pop.wearer}</small></p>}
    {view.phase === 'handoff' && who && <section className="dds-tv-card"><p className="kp-eyebrow">Next in the glasses</p><h1>{who.name}, you’re up!</h1><p>Put the glasses on and stand where you have room on every side.{view.skipAt > 0 && ' Not keen? Tap Skip my turn on your phone.'}</p></section>}
    {view.phase === 'ready' && who && <section className="dds-tv-card"><p className="kp-eyebrow">{who.name} is in the glasses</p><h1>Clear a space. Pinch to start.</h1><p>Everyone else: slingshots ready. Dodge +{POINTS.dodge} · close shave +{POINTS.shave} · swat +{POINTS.swat} · doughnut +{POINTS.gold} · a hit is +{POINTS.hit} to the thrower.</p></section>}
    {view.phase === 'paused' && <section className="dds-tv-card"><p className="kp-eyebrow">Paused</p><h1>Glasses off.</h1><p>The clock is stopped. Put them back on to carry on.</p></section>}
    {view.phase === 'recap' && who && <section className="dds-tv-card"><p className="kp-eyebrow">Time!</p><h1>{who.name} scored {view.turnScores[wearer]}</h1><TallyLine tally={view.tally}/><p>{next ? `Hand the glasses to ${next.name}.` : 'That was the last turn.'}</p></section>}
    {(view.phase === 'finale' || view.phase === 'done') && <section className="dds-tv-card dds-tv-final"><p className="kp-eyebrow">Final scores</p><Standings view={view}/><p>{view.skipAt || roster.some(person => !person.bot && person.id !== view.base.headset) ? <>Tap <b>Same again</b> on a phone to go round once more.</> : 'The results are coming up.'}</p></section>}
  </div>;
}

export function Results({ outcome, publicView, playerId }: ResultsViewProps<View>) {
  const { roster } = publicView.base, name = (id: string) => roster.find(person => person.id === id)?.name ?? 'Player', solo = outcome.rows.length === 1;
  return <div className="dds-results">
    <p className="kp-eyebrow">Duck Duck Splat</p>
    <h1>{solo ? `${outcome.rows[0]?.score ?? 0} points` : outcome.winners.length === 1 ? `${name(outcome.winners[0])} wins!` : `${outcome.winners.map(name).join(' and ')} tie!`}</h1>
    <ol className="dds-standings" data-rows={outcome.rows.length}>{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId}><i style={{ background: roster.find(person => person.id === row.playerId)?.color }}>{row.rank}</i><span>{name(row.playerId)}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>
    <p className="kp-muted">{solo ? 'Dodges, close shaves, swats and doughnuts against the computer throwers.' : 'Each score is a turn in the glasses plus every hit landed on the others.'}</p>
  </div>;
}
