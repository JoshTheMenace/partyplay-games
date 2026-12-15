import assert from 'node:assert/strict';
import test from 'node:test';
import { wipeStroke } from '../src/wipe';

test('a fast wipe clears the same path as many touch samples, without credit for retracing it', () => {
  for (const [width, height] of [[320, 568], [844, 390], [500, 500]]) {
    let dots = 0;
    const paint = { canvas: { width, height }, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() { dots++; } } as unknown as CanvasRenderingContext2D;
    const run = (cells: Set<number>, across: number, steps: number) => {
      const point = (t: number) => width > height ? { id: 1, x: t * width, y: across * height } : { id: 1, x: across * width, y: t * height };
      let percent = 0;
      for (let i = 0; i < steps; i++) percent = wipeStroke(paint, cells, point(i / steps), point((i + 1) / steps));
      return percent;
    };
    const cells = new Set<number>(), first = run(cells, .25, 1);
    assert(first > 40 && first < 70);
    assert.equal(run(new Set(), .25, 23), first);
    assert.equal(run(cells, .25, 35), first);
    assert.equal(run(cells, .75, 1), 100);
    const tap = { id: 2, x: width / 2, y: height / 2 };
    const dot = wipeStroke(paint, new Set(), tap, tap);
    assert.equal(dots, 1);
    assert(dot > 0 && dot < 20);
  }
});
