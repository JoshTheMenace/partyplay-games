/**
 * Computer gremlins, so one person with glasses and a TV can play. Server only (the Vite guard keeps this file out of the
 * browser). A bot looks at the wearer's shortest route to what they need next and drops something on it, a few cells ahead.
 */
import { deadEnds, distances, route, same, cellKey, type Cell, type Maze } from './maze';
import { PLAYS, TUNING, type PlayKind, type Trap } from './model';

export type BotSight = {
  maze: Maze; wearer: Cell; objective: Cell; start: Cell; exit: Cell; key: Cell | null; traps: readonly Trap[];
  energy: number; scares: boolean; darkReady: boolean; twistReady: boolean; own: number; random(): number;
};
export function chooseBotPlay(sight: BotSight): { kind: PlayKind; cell: Cell } | null {
  const { maze, wearer, random } = sight, taken = (cell: Cell) => sight.traps.some(trap => trap.cx === cell[0] && trap.cy === cell[1]);
  const legal = (cell: Cell) => Math.max(Math.abs(cell[0] - wearer[0]), Math.abs(cell[1] - wearer[1])) >= TUNING.keepAway && !taken(cell) && !same(cell, sight.start) && !same(cell, sight.exit) && !(sight.key && same(cell, sight.key));
  const path = route(maze, wearer, sight.objective) ?? [], ahead = path.slice(2, 7).filter(legal), pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const options: { kind: PlayKind; weight: number; cell: Cell }[] = [];
  const offer = (kind: PlayKind, weight: number, cell: Cell | undefined) => { if (cell && sight.energy >= PLAYS[kind].cost && (kind === 'twist' || kind === 'dark' || sight.own < TUNING.maxOwn)) options.push({ kind, weight, cell }); };
  if (sight.scares) offer('scare', 3, pick(ahead.slice(0, 3)));
  offer('wall', 3, pick(ahead.slice(0, 4))); offer('slime', 2, pick(ahead.slice(0, 3)));
  if (!sight.traps.some(trap => trap.kind === 'decoy')) { const steps = distances(maze, wearer); offer('decoy', 1.5, pick(deadEnds(maze).filter(cell => legal(cell) && steps[cellKey(maze, cell)] >= 3))); }
  if (sight.twistReady) offer('twist', 1.5, ahead[2] ?? ahead.at(-1));
  if (sight.darkReady && sight.traps.some(trap => trap.kind === 'scare')) offer('dark', 1.5, wearer);
  let roll = random() * options.reduce((sum, option) => sum + option.weight, 0);
  for (const option of options) { roll -= option.weight; if (roll <= 0) return { kind: option.kind, cell: option.cell }; }
  return null;
}
