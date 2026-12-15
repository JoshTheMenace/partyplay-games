/**
 * Balance run: scripted guessers play whole evenings on the real rules, across room sizes, turn lengths and card tiers,
 * and the numbers that matter for fairness are printed. Run: node --import tsx packages/games/thin-air/tools/balance.ts
 *
 * The guessers are a model, not people. Each has a fixed skill; the one artist (whoever joined as the glasses) has a fixed
 * hand for the evening. `people` is the number of phones. The time a guesser needs
 * for a word is log-normal around a median set by the card's tier (MEDIAN_S below), shortened by the artist's hand, the
 * guesser's skill and each hint. Nobody can know those medians before real people have played: the point of this run is
 * that the rules treat the tiers and the room sizes evenly *if* the medians are roughly right, and to show how far the
 * outcome moves when they are not (the "harsh" rows double the tricky and fiendish medians).
 */
import { packPose, restPose } from '../../../party-xr/src/index';
import { packPoints, tailOf, type P3 } from '../src/ink';
import { rules, type Input, type State } from '../src/server';
import { HINT_AT, LEVELS, type HeadsetView, type PublicView } from '../src/types';

const MEDIAN_S = [12, 22, 40, 75], SPREAD = .7, HINT_GAIN = .8;
let seed = 12345;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / Math.max(1, list.length);
const squiggle: P3[] = Array.from({ length: 30 }, (_, i) => [Math.sin(i / 3) * .2, 1.4 + Math.cos(i / 5) * .2, -.6]);

type Tally = { turns: number; solved: number; of: number; artist: number[]; guesser: number[]; early: number; seconds: number[] };
const tally = (): Tally => ({ turns: 0, solved: 0, of: 0, artist: [], guesser: [], early: 0, seconds: [] });

/** One evening. `card` fixes which card the artist picks (0–2), or -1 for a random one. Returns each guesser's skill and score, and the artist's total. */
function evening(people: number, settings: Record<string, unknown>, card: number, harsh: number, tiers: Tally[]) {
  const players = [{ id: 'hs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: people }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, color: '#28c6e7' }))];
  const valid = rules.validateSettings({ tutorial: false, twists: 'off', hat: false, bots: 'off', ...settings });
  const state: State = rules.create({ roomId: `balance-${random()}`, roundId: 'r', players, seed: Math.floor(random() * 2 ** 31), nowMs: 0 }, valid);
  const inputs = new Map<string, Input>(), skill = new Map(players.slice(1).map(p => [p.id, normal() * .45])), hand = normal() * .3;
  let now = 0; const view = (): PublicView => rules.publicView(state, { nowMs: now, phase: 'playing' });
  const hold = (pen: Input extends infer T ? T extends { pen: infer P } ? P : never : never = null) => inputs.set('hs', rules.parseInput({ pose: packPose({ ...restPose('standin'), worn: true }), tip: '', pen }));
  const run = (ms: number) => { for (let t = 0; t < ms; t += 250) { now += 250; rules.tick(state, inputs, .25, now); } };
  hold();
  for (let guard = 0; guard < 200 && view().phase !== 'finale'; guard++) {
    run(1500);
    const cards = (rules.playerView(state, 'hs', { nowMs: now, phase: 'playing' }) as HeadsetView).choices!, index = card < 0 ? Math.floor(random() * 3) : card, chosen = cards[index];
    rules.applyAction(state, 'hs', rules.parseAction({ kind: 'pick', turn: view().turn, index }), now);
    const start = now, turn = view(), turnS = turn.turnMs / 1000, median = MEDIAN_S[chosen.level] * (chosen.level >= 2 ? harsh : 1);
    // The artist needs a few seconds to get something recognisable up; each hint shortens what is left of a guesser's wait.
    const plan = players.slice(1).map(p => {
      let need = 4 + median * Math.exp(SPREAD * normal() - skill.get(p.id)! - hand);
      for (const at of HINT_AT) if (need > at * turnS) need = at * turnS + (need - at * turnS) * HINT_GAIN;
      return { id: p.id, at: need * 1000 };
    }).sort((a, b) => a.at - b.at);
    hold({ t: turn.turn, k: 1, c: 1, ...tailOf(packPoints(squiggle)), on: false }); run(500);
    while (view().phase === 'live') { while (plan.length && plan[0].at <= now - start) { const next = plan.shift()!; try { rules.applyAction(state, next.id, rules.parseAction({ kind: 'guess', turn: turn.turn, text: chosen.word }), now); } catch { /* the turn ended this tick */ } } run(250); }
    // The artist is first on the roster.
    const done = view(), bucket = tiers[chosen.level];
    bucket.turns++; bucket.solved += done.got.length; bucket.of += people; bucket.artist.push(done.gains![0]); bucket.early += done.got.length === people ? 1 : 0; bucket.seconds.push((now - start) / 1000);
    bucket.guesser.push(...done.gains!.slice(1));
    run(11250);
  }
  const final = view();
  return { rows: final.roster.slice(1).map((seat, i) => ({ skill: skill.get(seat.id)!, score: final.scores[i + 1] })), artist: final.scores[0] };
}
/** Rank correlation between skill and final score: 1 means the evening ranks people exactly by how well they guess. */
function rankCorrelation(rows: { skill: number; score: number }[]) {
  const rank = (key: 'skill' | 'score') => { const sorted = [...rows].sort((a, b) => a[key] - b[key]); return rows.map(row => sorted.indexOf(row)); };
  const a = rank('skill'), b = rank('score'), n = rows.length;
  return n < 3 ? Number.NaN : 1 - 6 * a.reduce((sum, value, i) => sum + (value - b[i]) ** 2, 0) / (n * (n * n - 1));
}
const pad = (value: string | number, width: number) => String(value).padStart(width);
const row = (label: string, tiers: Tally[], extra = '') => {
  console.log(label);
  tiers.forEach((bucket, level) => { if (bucket.turns) console.log(`    ${LEVELS[level].padEnd(9)} turns ${pad(bucket.turns, 5)}  solved ${pad(Math.round(100 * bucket.solved / bucket.of), 3)}%  guesser avg ${pad(Math.round(mean(bucket.guesser)), 4)}  artist avg ${pad(Math.round(mean(bucket.artist)), 4)}  everyone-got-it ${pad(Math.round(100 * bucket.early / bucket.turns), 3)}%  turn ${pad(mean(bucket.seconds).toFixed(0), 3)} s`); });
  if (extra) console.log(`    ${extra}`);
};

console.log(`Model: median seconds to solve by tier ${MEDIAN_S.join(' / ')}, log-normal spread ${SPREAD}, each hint leaves ${HINT_GAIN * 100}% of the wait.\n`);
console.log('1. Room size, 70-second turns, a random card each turn (default hard cards: medium, tricky, fiendish)');
for (const people of [1, 2, 4, 8, 16, 32, 63]) {
  const tiers = [tally(), tally(), tally(), tally()], correlations: number[] = [], totals: number[] = [], phones: number[] = [], best: number[] = []; let first = 0, games = 0;
  for (let i = 0; i < (people > 16 ? 12 : 40); i++) {
    const { rows, artist } = evening(people, { length: 'standard' }, -1, 1, tiers), top = Math.max(...rows.map(item => item.score));
    correlations.push(rankCorrelation(rows)); totals.push(artist); phones.push(mean(rows.map(item => item.score))); best.push(top); games++; if (artist >= top) first++;
  }
  // The artist draws every word and every phone guesses every word, so an evening's totals compare like for like.
  row(`  ${people} ${people === 1 ? 'phone' : 'phones'}`, tiers, `evening totals: artist ${Math.round(mean(totals))}, average phone ${Math.round(mean(phones))}, best phone ${Math.round(mean(best))}; the artist tops the board in ${Math.round(100 * first / games)}% of evenings; skill-to-rank correlation among phones ${people < 3 ? 'n/a' : mean(correlations).toFixed(2)}`);
}
console.log('\n2. Which card should the artist pick? Eight phones, 70 seconds, the artist always takes the same card');
for (const card of [0, 1, 2]) { const tiers = [tally(), tally(), tally(), tally()]; for (let i = 0; i < 40; i++) evening(8, {}, card, 1, tiers); row(`  always card ${card + 1}`, tiers); }
console.log('\n3. The same, if tricky and fiendish words turn out twice as slow to solve as assumed');
for (const card of [0, 1, 2]) { const tiers = [tally(), tally(), tally(), tally()]; for (let i = 0; i < 40; i++) evening(8, {}, card, 2, tiers); row(`  always card ${card + 1}`, tiers); }
console.log('\n4. Turn length, eight phones, a random card');
for (const seconds of [45, 70, 90]) { const tiers = [tally(), tally(), tally(), tally()]; for (let i = 0; i < 40; i++) evening(8, { seconds }, -1, 1, tiers); row(`  ${seconds} seconds`, tiers); }
console.log('\n5. Easy cards (easy, medium, tricky), eight phones');
{ const tiers = [tally(), tally(), tally(), tally()]; for (let i = 0; i < 40; i++) evening(8, { words: 'easy' }, -1, 1, tiers); row('  70 seconds', tiers); }
