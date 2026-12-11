/** DOM shared by the TV, phones and results: verdict words, the food icons, standings, the turn tally and the TV's overlay. No three.js here. */
import type { CSSProperties } from 'react';
import type { ResultsViewProps } from '../../../party-ui/src/index';
import { Art } from './art';
import { AMMO, AWARDS, CAKE, FLAG, KINDS, KITCHENS, LESSON_STEPS, PLAN, TH, WEARER, foodsOf, showAt, type Kind, type Result, type Stage, type Tally, type Verdict, type View } from './model';

export const VERDICT_WORDS: Record<Verdict, [string, string]> = {
  hit: ['SPLAT!', '#ff5748'], soak: ['Soaked!', '#28c6e7'], land: ['BURIED!', '#ff8ac0'], shave: ['Close shave', '#78d955'], dodge: ['Dodged', '#78d955'], wide: ['Wide', '#a9b3e6'], out: ['Off the spot!', '#ff5748'],
  back: ['Swatted back!', '#ffd24a'], pop: ['Popped!', '#28c6e7'], punch: ['PUNCHED IT!', '#ffd24a'], caught: ['Got it!', '#ffd24a'], creamed: ['Creamed!', '#fff6e5'], stuck: ['Jelly hand!', '#78d955'], burn: ['Too hot!', '#ff5a1e'], lost: ['Missed it', '#a9b3e6'], void: ['Fizzled', '#a9b3e6'],
};
export const STAGE_WORDS: Record<Stage, string> = { lesson: 'Lesson', warm: 'Warm-up', frenzy: 'Frenzy!', charge: 'Charge it!', cake: 'Incoming!', over: 'Time!' };
/** What the wearer is told at each step of the lesson, in the glasses and on the TV. */
export const LESSON_WORDS: Record<typeof LESSON_STEPS[number], string> = { lean: 'A slow one is coming: lean out of its way', wipe: 'Wipe the cream off: wave a hand past your face', swat: 'Swat this one back with an open hand', punch: 'Both hands: punch the big one away' };
/** What the wearer holds, in a line. */
export const GADGET_WORDS = { can: ['CREAM CANNON!', 'Pinch and point to spray the chefs'], wok: ['WOK LID!', 'Hold it up: it bounces everything back'], bell: ['SERVICE BELL!', 'Pinch to ring it and cream the whole counter'] } as const;
export const bigOf = (view: View) => KITCHENS[view.base.kitchen].big;
/** A food as a shape: round, flat, tall or a ring is also what the wearer has to do about it. */
export function Food({ kind, gold = false }: { kind: Kind; gold?: boolean }) { return <i className="dds-food" data-shape={AMMO[kind].shape} data-gold={gold} style={{ '--c': AMMO[kind].color } as CSSProperties} aria-hidden/>; }
/** What a verdict meant, in a line, and who it paid. Null for a flight nobody needs to hear about. */
export function feedLine(view: View, result: Pick<Result, 'verdict' | 'kind' | 'by' | 'thrower' | 'wearer' | 'on' | 'v' | 'g' | 's' | 'l'>): { text: string; points: number; tone: string } | null {
  if (result.l) return null;
  const { roster, wearer } = view.base, thrower = roster[result.by]?.name ?? 'The house', who = roster[wearer]?.name ?? 'The wearer', item = `${result.g ? 'golden ' : ''}${AMMO[result.kind].label.toLowerCase()}`, tone = VERDICT_WORDS[result.verdict][1], victim = roster[result.on ?? -1]?.name ?? 'a chef', big = bigOf(view);
  switch (result.verdict) {
    case 'hit': return { text: result.v ? `${thrower}’s volley got ${who}` : result.s ? `${thrower}’s special got ${who}` : `${thrower} got ${who} with a ${item}`, points: result.thrower, tone };
    case 'soak': return { text: `${thrower} soaked ${who}`, points: result.thrower, tone };
    case 'out': return { text: result.kind === 'cake' ? `${who} ran from ${big}: it counts` : `${who} left the spot: ${thrower}’s ${item} counts`, points: result.thrower, tone };
    case 'land': return { text: `${big} buried ${who}`, points: result.thrower, tone };
    case 'back': return { text: `${who} sent ${thrower}’s ${item} back`, points: result.wearer, tone };
    case 'pop': return { text: `${who} popped ${thrower}’s balloon`, points: result.wearer, tone };
    case 'punch': return { text: `${who} punched ${big} away`, points: result.wearer, tone };
    case 'caught': return { text: `${who} has the ${AMMO[result.kind].label.toLowerCase()}`, points: 0, tone };
    case 'creamed': return { text: result.kind === 'bell' ? `${who} rang the bell: the whole counter is creamed` : result.by === WEARER && result.kind === 'can' ? `${who} sprayed ${victim}` : `${victim} wears their own ${item}`, points: result.wearer, tone };
    case 'stuck': return { text: `${thrower}’s jelly is stuck to ${who}’s hand`, points: result.thrower, tone };
    case 'burn': return { text: `${who} let ${thrower}’s chili burn`, points: result.thrower, tone };
    case 'shave': return { text: `Close shave: ${thrower}’s ${item}`, points: 0, tone };
    default: return null;
  }
}
export function TallyLine({ view }: { view: View }) {
  const tally: Tally = view.tally, parts: [number | string, string][] = [[tally.taken, tally.taken === 1 ? 'splat taken' : 'splats taken'], [tally.backs, 'sent back'], [tally.creamed, tally.creamed === 1 ? 'chef creamed' : 'chefs creamed'], [tally.shaves, tally.shaves === 1 ? 'close shave' : 'close shaves'], [`+${view.clean}`, 'still spotless']];
  return <><ul className="dds-tally">{parts.map(([count, label]) => <li key={label} data-zero={count === 0}><b className="kp-numeral">{count}</b>{label}</li>)}</ul>
    {tally.cake !== 0 && <p className="dds-cake-line" data-won={tally.cake > 0}>{tally.cake > 0 ? `Punched ${bigOf(view)} clean away.` : `Buried by ${bigOf(view)}.`}</p>}</>;
}
/** How a list of this many rows is laid out: one column, two, or four narrow ones for a full house. */
const sizeOf = (rows: number) => rows > 16 ? 'huge' : rows > 8 ? 'big' : rows > 4 ? 'mid' : 'small';
/**
 * People by score. Computer chefs are listed on the TV during play but never ranked. A long list is cut to `limit` rows
 * during play, always keeping `me` and whoever is in the glasses; the final table shows everybody, in columns.
 */
export function Standings({ view, me = -1, everyone = false, limit = 0 }: { view: View; me?: number; everyone?: boolean; limit?: number }) {
  const all = view.base.roster.map((person, index) => ({ person, index, score: view.scores[index] ?? 0 })).filter(row => everyone || !row.person.bot).sort((a, b) => b.score - a.score || a.index - b.index);
  const keep = (row: typeof all[number]) => row.index === me || row.index === view.base.wearer, rows = limit && all.length > limit ? [...all.slice(0, limit).filter((row, i) => i < limit - all.slice(limit).filter(keep).length || keep(row)), ...all.slice(limit).filter(keep)] : all;
  return <ol className="dds-standings" data-size={sizeOf(rows.length)} data-cut={rows.length < all.length}>{rows.map(row => <li key={row.person.id} data-me={row.index === me} data-wearer={row.index === view.base.wearer} data-bot={!!row.person.bot}>
    <i style={{ background: row.person.color }}>{row.person.bot ? '' : 1 + all.filter(other => !other.person.bot && other.score > row.score).length}</i><span>{row.person.name}{row.index === view.base.wearer && <em> · glasses</em>}</span><b className="kp-numeral">{row.score}</b></li>)}
    {rows.length < all.length && <li className="dds-more">and {all.length - rows.length} more</li>}</ol>;
}
/** The big one's charge: one block a tier. */
export function CakeMeter({ view }: { view: View }) {
  const [charge, tiers] = view.cake, name = KITCHENS[view.base.kitchen].tier;
  return <div className="dds-cake-meter" role="img" aria-label={`${bigOf(view)}: ${tiers} of ${CAKE.tiers} ${name}`}>{Array.from({ length: CAKE.tiers }, (_, i) => <i key={i} data-on={i < tiers} style={{ '--fill': `${Math.max(0, Math.min(1, charge / 100 * (CAKE.tiers - 1) - (i - 1))) * 100}%` } as CSSProperties}/>)}</div>;
}
/** A kitchen's menu: each food with what the wearer has to do about it. The TV shows it while the glasses change hands. */
export function Menu({ view }: { view: View }) {
  return <ul className="dds-menu">{foodsOf(view.base.kitchen).filter(kind => !view.base.gentle || AMMO[kind].shape !== 'disc').map(kind => <li key={kind}><Food kind={kind}/><b>{AMMO[kind].label}</b><span>{AMMO[kind].tell}</span></li>)}</ul>;
}

/** The headline of the evening's last card: the people on top, never a computer chef. */
const winnerLine = (view: View) => { const rows = view.base.roster.map((person, index) => ({ person, score: view.scores[index] ?? 0 })).filter(row => !row.person.bot), top = Math.max(0, ...rows.map(row => row.score)), won = rows.filter(row => row.score === top).map(row => row.person.name); return rows.length < 2 ? `${top} points` : won.length === 1 ? `${won[0]} wins!` : won.length < 4 ? `${won.join(', ')} tie!` : `${won.length} people tie!`; };
/** Over the TV's picture: the clock, who is wearing, the scores, the news, and a card for every phase that is not play. */
export function TvHud({ view, nowMs, replaying }: { view: View; nowMs: number; replaying: boolean }) {
  const { roster, wearer, order, line, next } = view.base, who = roster[wearer], seconds = Math.ceil(view.left / 1000), turnIndex = order.indexOf(wearer), after = roster[order[turnIndex + 1]], live = view.phase === 'live', name = who?.name ?? 'The wearer', kitchen = KITCHENS[view.base.kitchen], people = roster.filter(person => !person.bot && person.id !== view.base.headset).length;
  const feed = view.results.map(result => ({ result, line: feedLine(view, result) })).filter(item => item.line).slice(-3);
  const pop = live ? [...view.results].reverse().find(result => !result.l && nowMs - result.at < 1500 && nowMs >= result.at && !['wide', 'dodge', 'lost', 'void', 'shave'].includes(result.verdict)) : undefined;
  const volley = live && view.volleyAt ? Math.max(1, Math.ceil((view.volleyAt - nowMs) / 1000)) : 0, shift = live && view.shiftAt > nowMs ? Math.max(1, Math.ceil((view.shiftAt - nowMs) / 1000)) : 0, gadget = live && view.gadget[0] >= 0 && view.gadget[1] > nowMs ? KINDS[view.gadget[0]] as keyof typeof GADGET_WORDS : null;
  const special = live ? line.find(index => (view.th[index]?.[TH.flags] ?? 0) & FLAG.special) : undefined, golden = live ? line.find(index => (view.th[index]?.[TH.flags] ?? 0) & FLAG.gold) : undefined, lesson = live && view.stage === 'lesson' && view.lesson ? LESSON_STEPS[view.lesson[0]] : undefined;
  const coming = next.filter(index => !line.includes(index)).map(index => roster[index]?.name).filter(Boolean);
  const show = view.phase === 'finale' || view.phase === 'done' ? showAt(view.base.show, view.phase === 'done' ? 1e9 : nowMs - view.phaseAt) : null, award = show?.part === 'award' ? view.base.show!.awards[show.index] : null, clip = show?.part === 'clip' ? view.base.show!.clips[show.index] : view.phase === 'recap' && replaying ? view.base.clip : null;
  const call = !live ? null
    : view.stage === 'cake' ? <p className="dds-tv-call" data-tone="pink"><b>PUNCH IT!</b> Both hands, {name}!</p>
    : view.stage === 'charge' ? <div className="dds-tv-call" data-tone="pink"><b>{kitchen.big.toUpperCase()}</b> Everybody tap your phone!<CakeMeter view={view}/></div>
    : lesson ? <p className="dds-tv-call" data-tone="lime"><b>LESSON {view.lesson![0] + 1} of {LESSON_STEPS.length}</b> {LESSON_WORDS[lesson]}</p>
    : volley ? <p className="dds-tv-call" data-tone="coral"><b>VOLLEY!</b> Hold your aim… <output className="kp-numeral">{volley}</output></p>
    : view.fire > nowMs ? <p className="dds-tv-call" data-tone="coral"><b>HOT! HOT!</b> Fan your face, {name}!</p>
    : shift && coming.length ? <p className="dds-tv-call" data-tone="sky"><b>SHIFT CHANGE</b> {coming.slice(0, 3).join(', ')}{coming.length > 3 ? ` and ${coming.length - 3} more` : ''} to the counter in <output className="kp-numeral">{shift}</output></p>
    : gadget ? <p className="dds-tv-call" data-tone="sun"><b>{GADGET_WORDS[gadget][0]}</b> {name}: {GADGET_WORDS[gadget][1].toLowerCase()}</p>
    : special !== undefined ? <p className="dds-tv-call" data-tone="sun"><b>CHEF’S SPECIAL</b> {roster[special]?.name} throws three at once</p>
    : golden !== undefined ? <p className="dds-tv-call" data-tone="sun"><b>GOLDEN {AMMO[KINDS[view.th[golden]?.[TH.kind]] ?? 'pie'].label.toUpperCase()}</b> {roster[golden]?.name} has it: two extra for whoever wins it</p>
    : null;
  return <div className="dds-tv" data-phase={view.phase} data-stage={view.stage} data-turn={view.turn} data-kitchen={view.base.kitchen} data-show={show?.part}>
    {view.phase !== 'finale' && view.phase !== 'done' && !replaying && <div className="dds-tv-top">
      {who && <p className="dds-tv-wearer"><i style={{ background: who.color }}/><span>{who.name}<small>turn {turnIndex + 1} of {order.length} · {kitchen.name}{view.base.gentle ? ' · gentle' : ''}</small></span>{(live || view.phase === 'paused') && view.stage !== 'lesson' && <em data-zero={view.clean === 0}>spotless <b className="kp-numeral">+{view.clean}</b></em>}</p>}
      {(live || view.phase === 'paused') && view.stage !== 'over' && view.stage !== 'lesson' && <p className="dds-tv-clock" data-low={seconds <= 5} data-stage={view.stage}><span>{STAGE_WORDS[view.stage]}</span>{view.stage !== 'cake' && <output className="kp-numeral" aria-label="Seconds left">{seconds}</output>}</p>}
    </div>}
    {view.phase !== 'finale' && view.phase !== 'done' && !replaying && <div className="dds-tv-scores"><Standings view={view} everyone={roster.length <= 8} limit={7}/></div>}
    {live && <ul className="dds-tv-feed" aria-label="What just happened">{feed.map(({ result, line }) => <li key={result.id} style={{ borderColor: line!.tone }}><span>{line!.text}</span>{line!.points > 0 && <b style={{ color: line!.tone }}>+{line!.points}</b>}</li>)}</ul>}
    {pop && <p key={pop.id} className="dds-tv-pop" style={{ color: VERDICT_WORDS[pop.verdict][1] }}>{VERDICT_WORDS[pop.verdict][0]}</p>}
    {call}
    {view.phase === 'handoff' && who && <section className="dds-tv-card dds-tv-low"><p className="kp-eyebrow">Next in the glasses · {kitchen.name}</p><h1>{who.name}, you’re up!</h1>
      <p>Put the glasses on and stand where you can swing both arms without touching anything. Your feet stay on the spot all turn.{view.skipAt > 0 && ' Not keen? Tap Skip my turn on your phone.'}</p><Menu view={view}/></section>}
    {view.phase === 'ready' && who && <section className="dds-tv-card dds-tv-low"><p className="kp-eyebrow">{who.name} is in the glasses · {kitchen.name}</p>
      <h1>{view.calib ? view.calib[2] ? view.calib[2] > 0 ? 'Swat measured!' : 'Not enough swats: nothing changed' : `Swat the pies: ${view.calib[0]} of ${view.calib[1]}` : 'Feet on the spot. Pinch to start.'}</h1>
      <p>{who.name}: lean, duck, swat and wipe. Never step. {people > 1 ? 'Everyone else: you are the chefs. Drag on your phone to aim and let go to throw.' : 'Computer chefs do the throwing.'}</p><Menu view={view}/></section>}
    {view.phase === 'paused' && <section className="dds-tv-card dds-tv-low"><p className="kp-eyebrow">Paused</p><h1>Glasses off.</h1><p>The clock is stopped and everything in the air has fizzled. Put them back on to carry on.</p></section>}
    {clip && <p className="dds-tv-replay"><b>{show ? `Best of the night ${show.part === 'clip' ? show.index + 1 : ''}` : 'Replay'}</b>{feedLine({ ...view, base: { ...view.base, wearer: clip.wearer, kitchen: clip.kitchen } }, { ...clip.replay, thrower: 0, wearer: 0, ...(clip.replay.verdict === 'creamed' ? { on: clip.replay.by, by: WEARER } : {}) })?.text}</p>}
    {view.phase === 'recap' && who && !replaying && <section className="dds-tv-card"><p className="kp-eyebrow">Time!</p><h1>{who.name} scored {view.turnScores[wearer]}</h1><TallyLine view={view}/><p>{after ? `Hand the glasses to ${after.name}.` : 'That was the last turn.'}</p></section>}
    {show?.part === 'title' && <section className="dds-tv-card dds-tv-title"><Art/><p className="kp-eyebrow">Duck Duck Splat</p><h1>The night’s best splats</h1></section>}
    {award && <section key={award.id} className="dds-tv-card dds-tv-award"><p className="kp-eyebrow">Award {show!.part === 'award' ? show!.index + 1 : ''} of {view.base.show!.awards.length}</p><h1>{AWARDS[award.id].title}</h1><h2><i style={{ background: roster[award.who]?.color }}/>{roster[award.who]?.name}</h2><p>{AWARDS[award.id].line(award.count)}</p></section>}
    {show?.part === 'scores' && <section className="dds-tv-card dds-tv-final"><p className="kp-eyebrow">Final scores</p><h1>{winnerLine(view)}</h1><Standings view={view}/>
      {!!view.base.show?.house && <p className="dds-house">{view.base.show.house > 0 ? `Everyone who never wore the glasses gets ${view.base.show.house} from the house, to even things up.` : `Everyone who wore the glasses gets ${-view.base.show.house} from the house, to even things up.`}</p>}
      <p>{people > 1 ? <>Tap <b>Same again</b> on a phone to go round once more.</> : 'The results are coming up.'}</p></section>}
  </div>;
}
export function Results({ outcome, publicView, playerId }: ResultsViewProps<View>) {
  const { roster, show } = publicView.base, person = (id: string) => roster.find(item => item.id === id), name = (id: string) => person(id)?.name ?? 'Player', solo = outcome.rows.length === 1;
  return <div className="dds-results">
    <Art/><p className="kp-eyebrow">Duck Duck Splat</p>
    <h1>{solo ? `${outcome.rows[0]?.score ?? 0} points` : outcome.winners.length === 1 ? `${name(outcome.winners[0])} wins!` : `${outcome.winners.slice(0, 3).map(name).join(', ')}${outcome.winners.length > 3 ? ` and ${outcome.winners.length - 3} more` : ''} tie!`}</h1>
    <ol className="dds-standings" data-size={sizeOf(outcome.rows.length)}>{outcome.rows.map(row => <li key={row.playerId} data-me={row.playerId === playerId}><i style={{ background: person(row.playerId)?.color }}>{row.rank}</i><span>{name(row.playerId)}</span><b className="kp-numeral">{row.score}</b></li>)}</ol>
    {!!show?.awards.length && <ul className="dds-awards">{show.awards.map(award => <li key={award.id}><b>{AWARDS[award.id].title}</b><span>{roster[award.who]?.name}: {AWARDS[award.id].line(award.count)}</span></li>)}</ul>}
    <p className="kp-muted">{solo ? `Spotless points, swats and the big one, against the computer chefs. A clean turn is worth ${PLAN[publicView.base.length].clean} before you lift a hand.` : 'Each score is a turn in the glasses plus everything you landed on the others.'}</p>
  </div>;
}
