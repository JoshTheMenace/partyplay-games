/**
 * The maze: a grid of cells with walls on lattice segments. Pure and shared by the server (rules, bots) and the client
 * (drawing, hop previews). A cell is (cx, cy); cx grows along world +X and cy along world +Z.
 * `h[y]` is a bitmask of the wall segments along the top edge of row y (y = 0…H); `v[y]` of the segments on the left edge of
 * each cell in row y (bit x = 0…W). Nothing here is secret.
 */
export type Maze = { w: number; h: number; hWalls: number[]; vWalls: number[] };
export type Cell = readonly [number, number];
export const DIRS: readonly Cell[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];
export const inside = (maze: Maze, [cx, cy]: Cell) => cx >= 0 && cy >= 0 && cx < maze.w && cy < maze.h;
export const cellKey = (maze: Maze, [cx, cy]: Cell) => cy * maze.w + cx;
export function random(seed: number) { let state = seed >>> 0 || 1; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }

const hWall = (maze: Maze, x: number, y: number) => !!(maze.hWalls[y] >> x & 1), vWall = (maze: Maze, x: number, y: number) => !!(maze.vWalls[y] >> x & 1);
/** Is there a wall between a cell and its neighbour in direction `dir` (0 north, 1 east, 2 south, 3 west)? */
export function walled(maze: Maze, [cx, cy]: Cell, dir: number): boolean {
  return dir === 0 ? hWall(maze, cx, cy) : dir === 2 ? hWall(maze, cx, cy + 1) : dir === 3 ? vWall(maze, cx, cy) : vWall(maze, cx + 1, cy);
}
function setWall(maze: Maze, [cx, cy]: Cell, dir: number, on: boolean) {
  const horizontal = dir === 0 || dir === 2, y = dir === 2 ? cy + 1 : cy, x = dir === 1 ? cx + 1 : cx, rows = horizontal ? maze.hWalls : maze.vWalls;
  rows[y] = on ? rows[y] | 1 << x : rows[y] & ~(1 << x);
}
/** Every wall segment as lattice points, for drawing: [x, y, horizontal]. */
export function wallSegments(maze: Maze): [number, number, boolean][] {
  const out: [number, number, boolean][] = [];
  for (let y = 0; y <= maze.h; y++) for (let x = 0; x < maze.w; x++) if (hWall(maze, x, y)) out.push([x, y, true]);
  for (let y = 0; y < maze.h; y++) for (let x = 0; x <= maze.w; x++) if (vWall(maze, x, y)) out.push([x, y, false]);
  return out;
}
/** Steps from `from` to every reachable cell (−1: unreachable). `blocked` cells cannot be entered. */
export function distances(maze: Maze, from: Cell, blocked: (cell: Cell) => boolean = () => false): Int16Array {
  const out = new Int16Array(maze.w * maze.h).fill(-1), queue: Cell[] = [from]; out[cellKey(maze, from)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    DIRS.forEach(([dx, dy], dir) => { const next: Cell = [cell[0] + dx, cell[1] + dy]; if (inside(maze, next) && !walled(maze, cell, dir) && out[cellKey(maze, next)] < 0 && !blocked(next)) { out[cellKey(maze, next)] = out[cellKey(maze, cell)] + 1; queue.push(next); } });
  }
  return out;
}
/** Shortest route between two cells, both ends included, or null. */
export function route(maze: Maze, from: Cell, to: Cell, blocked?: (cell: Cell) => boolean): Cell[] | null {
  const steps = distances(maze, to, blocked); if (steps[cellKey(maze, from)] < 0) return null;
  const path: Cell[] = [from];
  for (let cell = from; !same(cell, to);) {
    const index = DIRS.findIndex(([dx, dy], dir) => { const next: Cell = [cell[0] + dx, cell[1] + dy]; return inside(maze, next) && !walled(maze, cell, dir) && steps[cellKey(maze, next)] === steps[cellKey(maze, cell)] - 1; });
    cell = [cell[0] + DIRS[index][0], cell[1] + DIRS[index][1]]; path.push(cell);
  }
  return path;
}
/**
 * The cells a straight hop passes through from `from` towards `to` (target included), or null when it is not a legal hop:
 * the same row or column, 1 to `range` cells, no wall on the way and no blocked cell.
 */
export function hopPath(maze: Maze, from: Cell, to: Cell, range: number, blocked: (cell: Cell) => boolean = () => false): Cell[] | null {
  const dx = Math.sign(to[0] - from[0]), dy = Math.sign(to[1] - from[1]), count = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);
  if (!inside(maze, to) || dx !== 0 && dy !== 0 || count < 1 || count > range) return null;
  const dir = DIRS.findIndex(([x, y]) => x === dx && y === dy), path: Cell[] = [];
  for (let cell = from, i = 0; i < count; i++) { if (walled(maze, cell, dir)) return null; cell = [cell[0] + dx, cell[1] + dy]; if (blocked(cell)) return null; path.push(cell); }
  return path;
}
/** The first blocked cell in a straight open line from `from` in direction `dir`, within `range`, or null. A wall ends the search. */
export function firstBlocked(maze: Maze, from: Cell, dir: number, range: number, blocked: (cell: Cell) => boolean): Cell | null {
  for (let cell = from, i = 0; i < range; i++) { if (walled(maze, cell, dir)) return null; cell = [cell[0] + DIRS[dir][0], cell[1] + DIRS[dir][1]]; if (blocked(cell)) return cell; }
  return null;
}
/** Dead ends: cells with exactly one open side. */
export const deadEnds = (maze: Maze): Cell[] => Array.from({ length: maze.w * maze.h }, (_, i): Cell => [i % maze.w, Math.floor(i / maze.w)]).filter(cell => DIRS.filter((_, dir) => !walled(maze, cell, dir)).length === 1);

/** A maze with one route between any two cells, then `loops` interior walls removed so that a blocked corridor has a way round. */
export function generateMaze(seed: number, w = 7, h = 7, loops = 9): Maze {
  const rand = random(seed), maze: Maze = { w, h, hWalls: Array.from({ length: h + 1 }, () => (1 << w) - 1), vWalls: Array.from({ length: h }, () => (1 << w + 1) - 1) };
  const seen = new Uint8Array(w * h), stack: Cell[] = [[Math.floor(rand() * w), Math.floor(rand() * h)]]; seen[cellKey(maze, stack[0])] = 1;
  while (stack.length) {
    const cell = stack[stack.length - 1], options = DIRS.map((step, dir) => ({ dir, next: [cell[0] + step[0], cell[1] + step[1]] as Cell })).filter(option => inside(maze, option.next) && !seen[cellKey(maze, option.next)]);
    if (!options.length) { stack.pop(); continue; }
    const pick = options[Math.floor(rand() * options.length)]; setWall(maze, cell, pick.dir, false); seen[cellKey(maze, pick.next)] = 1; stack.push(pick.next);
  }
  for (let made = 0, tries = 0; made < loops && tries < 400; tries++) {
    const cell: Cell = [Math.floor(rand() * w), Math.floor(rand() * h)], dir = Math.floor(rand() * 4), next: Cell = [cell[0] + DIRS[dir][0], cell[1] + DIRS[dir][1]];
    if (inside(maze, next) && walled(maze, cell, dir)) { setWall(maze, cell, dir, false); made++; }
  }
  return maze;
}
/** Where a turn begins and ends: start in a corner, the exit as far away as the maze allows, the key well off the direct line. */
export function placeGoals(maze: Maze, seed: number): { start: Cell; exit: Cell; key: Cell } {
  const rand = random(seed ^ 0x9e3779b9), corners: Cell[] = [[0, 0], [maze.w - 1, 0], [0, maze.h - 1], [maze.w - 1, maze.h - 1]], start = corners[Math.floor(rand() * 4)];
  const fromStart = distances(maze, start), cells = Array.from({ length: maze.w * maze.h }, (_, i): Cell => [i % maze.w, Math.floor(i / maze.w)]);
  const exit = cells.reduce((best, cell) => fromStart[cellKey(maze, cell)] > fromStart[cellKey(maze, best)] ? cell : best, start), fromExit = distances(maze, exit);
  const key = cells.filter(cell => !same(cell, start) && !same(cell, exit)).reduce((best, cell) => Math.min(fromStart[cellKey(maze, cell)], fromExit[cellKey(maze, cell)]) > Math.min(fromStart[cellKey(maze, best)], fromExit[cellKey(maze, best)]) ? cell : best);
  return { start, exit, key };
}
/** The block a twist turns: `size` cells square, centred on the tapped cell and pulled inside the outer wall. */
export function twistBlock(maze: Maze, [cx, cy]: Cell, size = 3): { bx: number; by: number; size: number } {
  const clamp = (n: number, max: number) => Math.max(1, Math.min(max - size - 1, n - Math.floor(size / 2)));
  return { bx: clamp(cx, maze.w), by: clamp(cy, maze.h), size };
}
export const inBlock = (block: { bx: number; by: number; size: number }, [cx, cy]: Cell) => cx >= block.bx && cx < block.bx + block.size && cy >= block.by && cy < block.by + block.size;
/** Turn every wall segment of a block a quarter turn clockwise (seen from above) about its centre. Returns a new maze. */
export function twist(maze: Maze, block: { bx: number; by: number; size: number }): Maze {
  const { bx, by, size: n } = block, out: Maze = { ...maze, hWalls: [...maze.hWalls], vWalls: [...maze.vWalls] }, moved: [number, number, boolean][] = [];
  const put = (x: number, y: number, horizontal: boolean, on: boolean) => { const rows = horizontal ? out.hWalls : out.vWalls; rows[y] = on ? rows[y] | 1 << x : rows[y] & ~(1 << x); };
  for (let v = 0; v <= n; v++) for (let u = 0; u < n; u++) {
    // A horizontal segment (u,v)→(u+1,v) lands on the vertical segment at x = n − v, from y = u.
    if (hWall(maze, bx + u, by + v)) moved.push([bx + n - v, by + u, false]); put(bx + u, by + v, true, false);
    // A vertical segment (v,u)→(v,u+1) lands on the horizontal segment at y = v, from x = n − u − 1.
    if (vWall(maze, bx + v, by + u)) moved.push([bx + n - u - 1, by + v, true]); put(bx + v, by + u, false, false);
  }
  for (const [x, y, horizontal] of moved) put(x, y, horizontal, true);
  return out;
}
