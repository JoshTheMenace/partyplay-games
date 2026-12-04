/** DOM shared by the TV, phones and results: verdict words, standings, the turn tally and the TV's overlay. No three.js here. */
import type { ResultsViewProps } from '../../../party-ui/src/index';
import { AMMO, CAKE, PLAN, WEARER, type Result, type Stage, type Tally, type Verdict, type View } from './model';

export const VERDICT_WORDS: Record<Verdict, [string, string]> = {
  hit: ['SPLAT!', '#ff5748'], soak: ['Soaked!', '#28c6e7'], land: ['BURIED!', '#ff8ac0'], shave: ['Close shave', '#78d955'], dodge: ['Dodged', '#78d955'], wide: ['Wide', '#a9b3e6'],
  back: ['Swatted back!', '#ffd24a'], pop: ['Popped!', '#28c6e7'], punch: ['PUNCHED IT!', '#ffd24a'], caught: ['Cream cannon!', '#ffd24a'], creamed: ['Creamed!', '#fff6e5'], lost: ['Missed it', '#a9b3e6'], void: ['Fizzled', '#a9b3e6'],
};
export const STAGE_WORDS: Record<Stage, string> = { warm: 'Warm-up', frenzy: 'Frenzy!', charge: 'The Big One', cake: 'Incoming!', over: 'Time!' };
/** What a verdict meant, in a line, and who it paid. Null for a flight nobody needs to hear about. */
export function feedLine(view: View, result: Result): { text: string; points: number; tone: string } | null {
  const { roster, wearer } = view.base, thrower = roster[result.by]?.name ?? 'The house', who = roster[wearer]?.name ?? 'The wearer', item = AMMO[result.kind].label.toLowerCase(), tone = VERDICT_WORDS[result.verdict][1], victim = roster[result.on ?? -1]?.name ?? 'a chef';
  switch (result.verdict) {
    case 'hit': return { text: result.v ? `${thrower}’s volley pie got ${who}` : `${thrower} got ${who} with a ${item}`, points: result.thrower, tone };
    case 'soak': return { text: `${thrower} soaked ${who}`, points: result.thrower, tone };
    case 'land': return { text: `The Big One buried ${who}`, points: result.thrower, tone };
    case 'back': return { text: `${who} swatted ${thrower}’s ${item} back`, points: result.wearer, tone };
    case 'pop': return { text: `${who} popped ${thrower}’s balloon`, points: result.wearer, tone };
    case 'punch': return { text: `${who} punched The Big One away`, points: result.wearer, tone };
    case 'caught': return { text: `${who} has the cream cannon`, points: 0, tone };
    case 'creamed': return { text: result.by === WEARER && result.kind === 'can' ? `${who} sprayed ${victim}` : `${victim} wears their own ${item}`, points: result.wearer, tone };
    case 'shave': return { text: `Close shave: ${thrower}’s ${item}`, points: 0, tone };
    default: return null;
  }
}
export function TallyLine({ tally, clean }: { tally: Tally; clean: number }) {
  const parts: [number | string, string][] = [[tally.taken, tally.taken === 1 ? 'splat taken' : 'splats taken'], [tally.backs, 'swatted back'], [tally.creamed, tally.creamed === 1 ? 'chef creamed' : 'chefs creamed'], [tally.shaves, tally.shaves === 1 ? 'close shave' : 'close shaves'], [`+${clean}`, 'still spotless']];
  return <><ul className="dds-tally">{parts.map(([count, label]) => <li key={label} data-zero={count === 0}><b className="kp-numeral">{count}</b>{label}</li>)}</ul>
    {tally.cake !== 0 && <p className="dds-cake-line" data-won={tally.cake > 0}>{tally.cake > 0 ? 'Punched The Big One clean away.' : 'Buried by The Big One.'}</p>}</>;
}
/** People by score. Computer throwers are listed on the TV during play but never ranked. */
export function Standings({ view, me = -1, everyone = false }: { view: View; me?: number; everyone?: boolean }) {
  const rows = view.base.roster.map((person, index) => ({ person, index, score: view.scores[index] ?? 0 })).filter(row => everyone || !row.person.bot).sort((a, b) => b.score - a.score || a.index - b.index);
  return <ol className="dds-standings" data-rows={rows.length}>{rows.map(row => <li key={row.person.id} data-me={row.index === me} data-wearer={row.index === view.base.wearer} data-bot={!!row.person.bot}>
    <i style={{ background: row.person.color }}>{row.person.bot ? '' : 1 + rows.filter(other => !other.person.bot && other.score > row.score).length}</i><span>{row.person.name}{row.index === view.base.wearer && <em> · glasses</em>}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>;
}
/** The big cake's charge: one block a tier. */
export function CakeMeter({ view }: { view: View }) {
  const [charge, tiers] = view.cake;
  return <div className="dds-cake-meter" role="img" aria-label={`The Big One: ${tiers} of ${CAKE.tiers} tiers`}>{Array.from({ length: CAKE.tiers }, (_, i) => <i key={i} data-on={i < tiers} style={{ '--fill': `${Math.max(0, Math.min(1, charge / 100 * (CAKE.tiers - 1) - (i - 1))) * 100}%` } as React.CSSProperties}/>)}</div>;
}

/** Over the TV's picture: the clock, who is wearing, the scores, the news, and a card for every phase that is not play. */
export function TvHud({ view, nowMs, replaying }: { view: View; nowMs: number; replaying: boolean }) {
  const { roster, wearer, order } = view.base, who = roster[wearer], seconds = Math.ceil(view.left / 1000), turnIndex = order.indexOf(wearer), next = roster[order[turnIndex + 1]], live = view.phase === 'live';
  const feed = view.results.map(result => ({ result, line: feedLine(view, result) })).filter(item => item.line).slice(-3);
  const pop = live ? [...view.results].reverse().find(result => nowMs - result.at < 1500 && nowMs >= result.at && !['wide', 'dodge', 'lost', 'void', 'shave'].includes(result.verdict)) : undefined;
  const volley = live && view.volleyAt ? Math.max(1, Math.ceil((view.volleyAt - nowMs) / 1000)) : 0, cannon = live && view.cannon[0] > nowMs;
  return <div className="dds-tv" data-phase={view.phase} data-stage={view.stage} data-turn={view.turn}>
    <div className="dds-tv-top">
      {who && <p className="dds-tv-wearer"><i style={{ background: who.color }}/><span>{who.name}</span><small>turn {turnIndex + 1} of {order.length}</small>{(live || view.phase === 'paused') && <em data-zero={view.clean === 0}>spotless <b className="kp-numeral">+{view.clean}</b></em>}</p>}
      {(live || view.phase === 'paused') && view.stage !== 'over' && <p className="dds-tv-clock" data-low={seconds <= 5} data-stage={view.stage}><span>{STAGE_WORDS[view.stage]}</span>{view.stage !== 'cake' && <output className="kp-numeral" aria-label="Seconds left">{seconds}</output>}</p>}
    </div>
    <div className="dds-tv-scores"><Standings view={view} everyone/></div>
    {live && <ul className="dds-tv-feed" aria-label="What just happened">{feed.map(({ result, line }) => <li key={result.id} style={{ borderColor: line!.tone }}><span>{line!.text}</span>{line!.points > 0 && <b style={{ color: line!.tone }}>+{line!.points}</b>}</li>)}</ul>}
    {pop && <p key={pop.id} className="dds-tv-pop" style={{ color: VERDICT_WORDS[pop.verdict][1], top: view.stage === 'charge' ? '37%' : undefined }}>{VERDICT_WORDS[pop.verdict][0]}</p>}
    {volley > 0 && <p className="dds-tv-call" data-tone="coral"><b>VOLLEY!</b> Hold your aim… <output className="kp-numeral">{volley}</output></p>}
    {cannon && !volley && <p className="dds-tv-call" data-tone="sun"><b>CREAM CANNON!</b> {who?.name ?? 'The wearer'} is spraying back</p>}
    {live && view.stage === 'charge' && <div className="dds-tv-call" data-tone="pink"><b>THE BIG ONE</b> Everybody tap your phone!<CakeMeter view={view}/></div>}
    {live && view.stage === 'cake' && <p className="dds-tv-call" data-tone="pink"><b>PUNCH IT!</b> Both hands, {who?.name ?? 'now'}!</p>}
    {view.phase === 'handoff' && who && <section className="dds-tv-card dds-tv-low"><p className="kp-eyebrow">Next in the glasses</p><h1>{who.name}, you’re up!</h1><p>Put the glasses on and stand where you have room on every side.{view.skipAt > 0 && ' Not keen? Tap Skip my turn on your phone.'}</p></section>}
    {view.phase === 'ready' && who && <section className="dds-tv-card dds-tv-low"><p className="kp-eyebrow">{who.name} is in the glasses</p><h1>Feet on the spot. Pinch to start.</h1><p>Lean, duck and swat. Never step. {roster.some(person => !person.bot && person.id !== view.base.headset) ? 'Everyone else: you are the chefs. Drag on your phone to aim and let go to throw.' : 'Computer chefs do the throwing.'}</p></section>}
    {view.phase === 'paused' && <section className="dds-tv-card dds-tv-low"><p className="kp-eyebrow">Paused</p><h1>Glasses off.</h1><p>The clock is stopped. Put them back on to carry on.</p></section>}
    {view.phase === 'recap' && who && (replaying ? <p className="dds-tv-replay"><b>Replay</b>{view.replay && feedLine(view, { ...view.replay, p: [0, 0, -1], thrower: 0, wearer: 0, ...(view.replay.verdict === 'creamed' ? { on: view.replay.by, by: WEARER } : {}) })?.text}</p>
      : <section className="dds-tv-card"><p className="kp-eyebrow">Time!</p><h1>{who.name} scored {view.turnScores[wearer]}</h1><TallyLine tally={view.tally} clean={view.clean}/><p>{next ? `Hand the glasses to ${next.name}.` : 'That was the last turn.'}</p></section>)}
    {(view.phase === 'finale' || view.phase === 'done') && <section className="dds-tv-card dds-tv-final"><p className="kp-eyebrow">Final scores</p><Standings view={view}/><p>{roster.some(person => !person.bot && person.id !== view.base.headset) ? <>Tap <b>Same again</b> on a phone to go round once more.</> : 'The results are coming up.'}</p></section>}
  </div>;
}

export function Results({ outcome, publicView, playerId }: ResultsViewProps<View>) {
  const { roster } = publicView.base, name = (id: string) => roster.find(person => person.id === id)?.name ?? 'Player', solo = outcome.rows.length === 1;
  return <div className="dds-results">
    <p className="kp-eyebrow">Duck Duck Splat</p>
    <h1>{solo ? `${outcome.rows[0]?.score ?? 0} points` : outcome.winners.length === 1 ? `${name(outcome.winners[0])} wins!` : `${outcome.winners.map(name).join(' and ')} tie!`}</h1>
    <ol className="dds-standings" data-rows={outcome.rows.length}>{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId}><i style={{ background: roster.find(person => person.id === row.playerId)?.color }}>{row.rank}</i><span>{name(row.playerId)}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>
    <p className="kp-muted">{solo ? `Spotless points, swats and the cake, against the computer chefs. A clean turn is worth ${PLAN[publicView.base.length].clean} before you lift a hand.` : 'Each score is a turn in the glasses plus everything you landed on the others.'}</p>
  </div>;
}
