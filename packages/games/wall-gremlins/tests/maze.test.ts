import assert from 'node:assert/strict';
import test from 'node:test';
import { DIRS, deadEnds, distances, firstBlocked, generateMaze, hopPath, inBlock, placeGoals, route, twist, twistBlock, wallSegments, walled, type Cell, type Maze } from '../src/maze';

const every = (maze: Maze) => Array.from({ length: maze.w * maze.h }, (_, i): Cell => [i % maze.w, Math.floor(i / maze.w)]);
test('every generated maze is closed, fully connected, has loops and far-apart goals', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const maze = generateMaze(seed), steps = distances(maze, [0, 0]);
    assert(steps.every(value => value >= 0), `seed ${seed} is connected`);
    for (const [cx, cy] of every(maze)) { if (cx === 0) assert(walled(maze, [cx, cy], 3)); if (cy === 0) assert(walled(maze, [cx, cy], 0)); if (cx === maze.w - 1) assert(walled(maze, [cx, cy], 1)); if (cy === maze.h - 1) assert(walled(maze, [cx, cy], 2)); }
    // Walls are symmetric: the east side of a cell is the west side of its neighbour.
    for (const cell of every(maze)) DIRS.forEach(([dx, dy], dir) => { const next: Cell = [cell[0] + dx, cell[1] + dy]; if (next[0] >= 0 && next[1] >= 0 && next[0] < maze.w && next[1] < maze.h) assert.equal(walled(maze, cell, dir), walled(maze, next, (dir + 2) % 4)); });
    const open = every(maze).reduce((sum, cell) => sum + DIRS.filter((_, dir) => !walled(maze, cell, dir)).length, 0) / 2;
    assert(open >= maze.w * maze.h - 1 + 6, `seed ${seed} has loops (${open} passages)`);
    const { start, exit, key } = placeGoals(maze, seed), fromStart = distances(maze, start);
    assert(fromStart[exit[1] * maze.w + exit[0]] >= 6, `seed ${seed}: the exit is far`); assert(fromStart[key[1] * maze.w + key[0]] >= 3, `seed ${seed}: the key is not next to the start`);
    assert.notDeepEqual(key, exit); assert.deepEqual(generateMaze(seed), maze, 'deterministic');
  }
});
test('routes are shortest and respect blocked cells', () => {
  const maze = generateMaze(11), { start, exit } = placeGoals(maze, 11), path = route(maze, start, exit)!;
  assert.deepEqual(path[0], start); assert.deepEqual(path.at(-1), exit); assert.equal(path.length - 1, distances(maze, start)[exit[1] * maze.w + exit[0]]);
  for (let i = 1; i < path.length; i++) assert.equal(Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]), 1);
  const wall = path[2], around = route(maze, start, exit, cell => cell[0] === wall[0] && cell[1] === wall[1]);
  assert(around === null || around.length >= path.length && !around.some(cell => cell[0] === wall[0] && cell[1] === wall[1]));
});
test('hops are straight, in range, never through a wall or a blocked cell', () => {
  // A hand-made 3×3: open top row, a wall under the middle of it.
  const maze: Maze = { w: 3, h: 3, hWalls: [0b111, 0b010, 0b000, 0b111], vWalls: [0b1001, 0b1001, 0b1001] };
  assert.deepEqual(hopPath(maze, [0, 0], [2, 0], 3), [[1, 0], [2, 0]]); assert.equal(hopPath(maze, [0, 0], [2, 0], 1), null, 'out of range');
  assert.equal(hopPath(maze, [0, 0], [1, 1], 3), null, 'diagonal'); assert.equal(hopPath(maze, [0, 0], [0, 0], 3), null, 'no hop to yourself');
  assert.equal(hopPath(maze, [1, 0], [1, 1], 3), null, 'through a wall'); assert.deepEqual(hopPath(maze, [0, 0], [0, 2], 3), [[0, 1], [0, 2]]);
  assert.equal(hopPath(maze, [0, 0], [2, 0], 3, cell => cell[0] === 1 && cell[1] === 0), null, 'a fake wall blocks the hop'); assert.equal(hopPath(maze, [0, 0], [3, 0], 3), null, 'outside');
  assert.deepEqual(firstBlocked(maze, [0, 0], 1, 3, cell => cell[0] === 2 && cell[1] === 0), [2, 0]); assert.equal(firstBlocked(maze, [1, 0], 2, 3, () => true), null, 'a real wall hides what is behind it');
  assert.equal(deadEnds(maze).length, 0); const pocket: Maze = { ...maze, hWalls: [0b111, 0b010, 0b010, 0b111], vWalls: [0b1001, 0b1011, 0b1001] }; assert.deepEqual(deadEnds(pocket), [[1, 1]]);
});
test('a twist is a quarter turn: four of them restore the maze, the outer wall never moves, the wall count is kept', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const maze = generateMaze(seed), block = twistBlock(maze, [seed % 7, (seed * 3) % 7]);
    assert(block.bx >= 1 && block.by >= 1 && block.bx + block.size <= maze.w - 1 && block.by + block.size <= maze.h - 1, 'the block stays inside the outer wall');
    const once = twist(maze, block); assert.equal(wallSegments(once).length, wallSegments(maze).length); assert.notDeepEqual(once, maze);
    assert.deepEqual(twist(twist(twist(once, block), block), block), maze);
    for (let x = 0; x < maze.w; x++) { assert(walled(once, [x, 0], 0)); assert(walled(once, [x, maze.h - 1], 2)); } for (let y = 0; y < maze.h; y++) { assert(walled(once, [0, y], 3)); assert(walled(once, [maze.w - 1, y], 1)); }
    // Walls far from the block are untouched.
    for (const cell of every(maze)) if (Math.abs(cell[0] - (block.bx + 1)) > 2 && Math.abs(cell[1] - (block.by + 1)) > 2) DIRS.forEach((_, dir) => assert.equal(walled(once, cell, dir), walled(maze, cell, dir)));
  }
  assert.equal(inBlock({ bx: 1, by: 1, size: 3 }, [3, 3]), true); assert.equal(inBlock({ bx: 1, by: 1, size: 3 }, [4, 3]), false);
});
test('a twist turns clockwise seen from above', () => {
  // One wall on the top edge of the block's top-left cell must end on the right edge of its top-right cell.
  const maze: Maze = { w: 5, h: 5, hWalls: [0b11111, 0b00010, 0, 0, 0, 0b11111], vWalls: [0b100001, 0b100001, 0b100001, 0b100001, 0b100001] }, turned = twist(maze, { bx: 1, by: 1, size: 3 });
  assert.equal(walled(turned, [1, 1], 0), false); assert.equal(walled(turned, [3, 1], 1), true); assert.equal(wallSegments(turned).length, wallSegments(maze).length);
});
