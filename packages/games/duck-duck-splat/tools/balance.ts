/**
 * Measures the game with scripted and computer players and prints the numbers the README quotes: how much of a turn the
 * wearer sees clearly, how often a throw lands, what each food pays, and the wearer's pot against the chefs', across room
 * sizes, skills, house rules and pose delay. Run from the platform root:
 *   node --import tsx packages/games/duck-duck-splat/tools/balance.ts [seeds=3] [quick|full]
 */
import { AMMO, type Settings } from '../src/model';
import { evening, type KindLine } from '../tests/players';

const seeds = Number(process.argv[2] ?? 3), length = (process.argv[3] ?? 'quick') as Settings['length'];
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length), pct = (n: number) => `${Math.round(n * 100)}%`.padStart(4), num = (n: number) => n.toFixed(1).padStart(5);
export function measure(people: number, skill: number, extra: Partial<Settings> = {}, lagMs = 0, count = seeds, turn: Settings['length'] = length) {
  const turns = [], kinds = new Map<string, KindLine>(); let house = 0;
  for (let seed = 1; seed <= count; seed++) {
    const night = evening(people, skill, seed * 31 + people, turn, extra, lagMs); turns.push(...night.turns); house += night.table.state.show?.house ?? 0;
    for (const [kind, row] of night.kinds) { const sum = kinds.get(kind) ?? { thrown: 0, landed: 0, back: 0, thrower: 0, wearer: 0 }; for (const key of Object.keys(sum) as (keyof KindLine)[]) sum[key] += row[key]; kinds.set(kind, sum); }
  }
  const thrown = mean(turns.map(turn => turn.thrown));
  return { turns: turns.length, thrown, landed: mean(turns.map(turn => turn.landed)) / thrown, clear: mean(turns.map(turn => turn.clear)), bare: mean(turns.map(turn => turn.bare)), pot: mean(turns.map(turn => turn.wearer)), best: mean(turns.map(turn => turn.best)), share: mean(turns.map(turn => turn.mean)), punched: mean(turns.map(turn => turn.tally.cake > 0 ? 1 : 0)), backs: mean(turns.map(turn => turn.tally.backs)), house: house / count, kinds };
}
if (process.argv[1]?.endsWith('balance.ts')) {
  const row = (label: string, m: ReturnType<typeof measure>) => console.log(`${label.padEnd(34)} ${String(m.turns).padStart(3)} turns | thrown ${num(m.thrown)} | lands ${pct(m.landed)} | clear ${pct(m.clear)} | no cream ${pct(m.bare)} | pot ${num(m.pot)} | best chef ${num(m.best)} | mean chef ${num(m.share)} | swats ${num(m.backs)} | punched ${pct(m.punched)} | house ${num(m.house)}`);
  console.log(`# ${length} turns, ${seeds} evenings each\n## Wearer skill, five people`);
  for (const [name, skill] of [['a statue', 0], ['a novice', .3], ['middling', .55], ['sharp', .85]] as const) row(name, measure(5, skill));
  console.log('## Room size, middling wearer');
  for (const people of [1, 2, 3, 5, 8, 16, 32]) row(`${people} ${people === 1 ? 'person' : 'people'}${people > 8 ? ', four wear' : ''}`, measure(people, .55, people > 8 ? { wearers: 4 } : {}));
  console.log('## House rules and turns, five people, middling wearer');
  for (const [name, extra] of [['classic', {}], ['rush hour', { rule: 'rush' }], ['golden hour', { rule: 'golden' }], ['gentle turns', { gentle: true }], ['bakery only', { kitchen: 'bakery' }], ['noodle bar only', { kitchen: 'noodle' }], ['sundae parlour only', { kitchen: 'parlour' }]] as const) row(name, measure(5, .55, extra));
  console.log('## Pose delay, five people, middling wearer');
  for (const lag of [0, 60, 120, 250]) row(`${lag} ms`, measure(5, .55, {}, lag));
  console.log('## What each food does (all of the above kitchens, five people, middling wearer)');
  const all = measure(5, .55, {}, 0, seeds * 2);
  for (const [kind, k] of [...all.kinds].sort((a, b) => b[1].thrown - a[1].thrown)) console.log(`${AMMO[kind as keyof typeof AMMO].label.padEnd(16)} thrown ${String(k.thrown).padStart(4)} | lands ${pct(k.landed / Math.max(1, k.thrown))} | swatted ${pct(k.back / Math.max(1, k.thrown))} | chef ${(k.thrower / Math.max(1, k.thrown)).toFixed(2)} a throw | wearer ${(k.wearer / Math.max(1, k.thrown)).toFixed(2)} a throw`);
}
