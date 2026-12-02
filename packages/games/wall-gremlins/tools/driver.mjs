/**
 * A scripted wearer and scripted gremlins for Wall Gremlins, used by the QA flow and the demo recorder. They play through
 * the real UI: the wearer turns the stand-in headset's head towards a hop spot and pinches; a gremlin taps its phone's map.
 * Plain JavaScript on purpose (no imports from src): it reads the public view the scene exposes as `window.__wallGremlins`.
 */
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]], CELL = 2;
const walled = (maze, [cx, cy], dir) => dir === 0 ? !!(maze.hWalls[cy] >> cx & 1) : dir === 2 ? !!(maze.hWalls[cy + 1] >> cx & 1) : dir === 3 ? !!(maze.vWalls[cy] >> cx & 1) : !!(maze.vWalls[cy] >> cx + 1 & 1);
/** Shortest route between two cells, both ends included, or null. */
export function route(maze, from, to) {
  const key = ([x, y]) => y * maze.w + x, seen = new Map([[key(to), null]]), queue = [to];
  for (let head = 0; head < queue.length; head++) { const cell = queue[head]; DIRS.forEach(([dx, dy], dir) => { const next = [cell[0] + dx, cell[1] + dy]; if (next[0] >= 0 && next[1] >= 0 && next[0] < maze.w && next[1] < maze.h && !walled(maze, cell, dir) && !seen.has(key(next))) { seen.set(key(next), cell); queue.push(next); } }); }
  if (!seen.has(key(from))) return null;
  const path = []; for (let cell = from; cell; cell = seen.get(key(cell))) path.push(cell); return path;
}
export const readView = page => page.evaluate(() => window.__wallGremlins?.view ?? null);
const yawOf = q => { const x = q[0], y = q[1], z = q[2], w = q[3]; return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x)); };
/**
 * The wearer's next move towards the key, then the exit: the farthest straight hop along the route (up to `reach` squares),
 * or a poke when a fake wall is next. Returns { kind, cell } or null when there is nothing to do.
 */
export function plan(view, nowMs = Infinity, reach = 3, goal = view.key ?? view.exit) {
  const from = [view.wearer.cx, view.wearer.cy], path = route(view.maze, from, goal); if (!path || path.length < 2) return null;
  const fake = cell => view.traps.some(trap => trap.kind === 'wall' && trap.cx === cell[0] && trap.cy === cell[1]), range = nowMs < view.wearer.slimedUntil ? 1 : reach;
  if (fake(path[1])) return { kind: 'poke', cell: path[1] };
  let target = path[1]; const dx = path[1][0] - from[0], dy = path[1][1] - from[1];
  for (let i = 2; i <= range && i < path.length && path[i][0] - path[i - 1][0] === dx && path[i][1] - path[i - 1][1] === dy && !fake(path[i]); i++) target = path[i];
  return { kind: 'hop', cell: target };
}
/** Where the stand-in's head must turn to look at a move: local yaw and pitch for `standIn.look`. */
export async function aimAt(page, view, move) {
  const state = await page.evaluate(() => { const peek = window.__partyXrHeadset, standIn = window.__partyXrStandIn; return peek?.input && standIn ? { q: peek.input.head.q, p: peek.input.head.p, yaw: standIn.yaw } : null; });
  if (!state) return null;
  const from = [view.wearer.cx, view.wearer.cy], dx = (move.cell[0] - from[0]) * CELL, dz = (move.cell[1] - from[1]) * CELL, distance = Math.hypot(dx, dz);
  // A poke aims at the fake panel on the near edge of its square, chest high; a hop at the glowing ball over its square.
  const reach = move.kind === 'poke' ? distance - CELL / 2 : distance, height = move.kind === 'poke' ? 1.25 : 1, rigYaw = yawOf(state.q) - state.yaw;
  return { yaw: Math.atan2(-dx, -dz) - rigYaw, pitch: Math.atan2(height - state.p[1], Math.max(.3, reach)) };
}
const shortest = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
/**
 * One scripted move through the real controls: turn the head towards the target over `steps` small looks (calling `pause`
 * between them, so a recorder can capture the turn), then pinch with the gaze ray. Returns the move made, or null.
 */
export async function wearerMove(page, { pause = () => new Promise(done => setTimeout(done, 60)), steps = 8, reach = 3, goal, settle = 0 } = {}) {
  const view = await readView(page); if (!view || view.turn.phase !== 'live') return null;
  const move = plan(view, Date.now(), reach, goal ?? view.key ?? view.exit); if (!move) return null;
  const target = await aimAt(page, view, move); if (!target) return null;
  const start = await page.evaluate(() => ({ yaw: window.__partyXrStandIn.yaw, pitch: window.__partyXrStandIn.pitch })), turn = shortest(target.yaw - start.yaw);
  for (let i = 1; i <= steps; i++) { const t = i / steps, eased = t * t * (3 - 2 * t); await page.evaluate(([yaw, pitch]) => { window.__partyXrStandIn.aim(null); window.__partyXrStandIn.look(yaw, pitch); }, [start.yaw + turn * eased, start.pitch + (target.pitch - start.pitch) * eased]); await pause(); }
  // `settle` pauses hold the head still before the pinch, as a person does; the flinch meter compares against this calm.
  for (let i = 0; i < settle; i++) await pause();
  await page.evaluate(() => window.__partyXrStandIn.tap()); await pause();
  return move;
}
/** A sudden head jolt on the stand-in, as a startled wearer makes: used to give the flinch meter something to read. */
export async function flinch(page, { pause = () => new Promise(done => setTimeout(done, 40)), size = .5 } = {}) {
  const start = await page.evaluate(() => ({ yaw: window.__partyXrStandIn.yaw, pitch: window.__partyXrStandIn.pitch }));
  for (const [dy, dp] of [[size * .5, size * .3], [size, size * .45], [size * .7, size * .2], [size * .2, 0], [0, 0]]) { await page.evaluate(([yaw, pitch]) => window.__partyXrStandIn.look(yaw, pitch), [start.yaw + dy, start.pitch + dp]); await pause(); }
}
/** Tap a square on a gremlin phone's map after choosing a play. `kind` is the button's name ("Fake wall", "Slime", …). */
export async function gremlinPlay(page, name, cell, maze = { w: 7 }) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  if (name === 'Lights out') return;
  const box = await page.locator('.wg-phone-map').boundingBox(); if (!box) return;
  const pad = box.width * .04, size = (box.width - pad * 2) / maze.w, x = box.x + pad + (cell[0] + .5) * size, y = box.y + pad + (cell[1] + .5) * size;
  await page.mouse.click(x, y); if (name === 'Twist') await page.mouse.click(x, y);
}
/**
 * A square `steps` (or a little more) walking steps from the wearer that the placement rules allow, wherever it is. Pair it
 * with `wearerMove(page, { goal })` to walk the wearer into something on purpose.
 */
export function squareNear(view, steps = 3) {
  const from = [view.wearer.cx, view.wearer.cy], key = ([x, y]) => y * view.maze.w + x, seen = new Map([[key(from), 0]]), queue = [from], found = [];
  const free = cell => Math.max(Math.abs(cell[0] - from[0]), Math.abs(cell[1] - from[1])) >= 2 && !view.traps.some(trap => trap.cx === cell[0] && trap.cy === cell[1]) && !(cell[0] === view.exit[0] && cell[1] === view.exit[1]) && !(view.key && cell[0] === view.key[0] && cell[1] === view.key[1]) && !(cell[0] === view.start[0] && cell[1] === view.start[1]);
  for (let head = 0; head < queue.length; head++) { const cell = queue[head], d = seen.get(key(cell)); if (d >= steps && free(cell)) found.push([cell, d]); DIRS.forEach(([dx, dy], dir) => { const next = [cell[0] + dx, cell[1] + dy]; if (next[0] >= 0 && next[1] >= 0 && next[0] < view.maze.w && next[1] < view.maze.h && !walled(view.maze, cell, dir) && !seen.has(key(next)) && !view.traps.some(trap => trap.kind === 'wall' && trap.cx === next[0] && trap.cy === next[1])) { seen.set(key(next), d + 1); queue.push(next); } }); }
  return found.sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
}
/** A square on the wearer's route, `ahead` steps on, that the placement rules allow: at least two king moves away and free. */
export function squareAhead(view, ahead = 3) {
  const from = [view.wearer.cx, view.wearer.cy], path = route(view.maze, from, view.key ?? view.exit) ?? [];
  const free = cell => Math.max(Math.abs(cell[0] - from[0]), Math.abs(cell[1] - from[1])) >= 2 && !view.traps.some(trap => trap.cx === cell[0] && trap.cy === cell[1]) && !(cell[0] === view.exit[0] && cell[1] === view.exit[1]) && !(view.key && cell[0] === view.key[0] && cell[1] === view.key[1]) && !(cell[0] === view.start[0] && cell[1] === view.start[1]);
  return path.slice(ahead).find(free) ?? path.slice(2).find(free) ?? null;
}
