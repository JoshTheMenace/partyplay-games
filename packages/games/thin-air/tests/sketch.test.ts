import assert from 'node:assert/strict';
import test from 'node:test';
import type { Mesh } from 'three';
import { ResourceScope } from '../../../party-runtime/src/resources';
import { INK, packPoints, simplify, tailOf, type P3 } from '../src/ink';
import { Ribbon, inkMaterials } from '../src/ribbon';
import { frameSketch, GalleryInk, lines, LiveLine } from '../src/sketch';
import { finaleBeat, FINALE } from '../src/show';
import { finalePanel } from '../src/wearer';

test('the TV and glasses replay the same strokes, keep depth in a stable frame and reveal scores after the awards', () => {
  const ink = ['2' + packPoints([[1, 1, -.2], [1.3, 1, -.3], [1.3, 1.8, -.3]]), '0' + packPoints([[1.1, 1.4, -.4], [1.4, 1.4, -.1]])];
  const view = {
    gallery: [{ word: 'kite', by: 0, of: 1, got: 1, ink }],
    awards: [{ title: 'Lightning thumbs', to: 1, note: '4 seconds' }, { title: 'Clearest hand', to: 0, note: '1 of 1 got it' }],
    roster: ['Ada', 'Sam'].map(name => ({ name, id: name, bot: false, color: '#ffc000' })), scores: [60, 110],
  };
  const at = (ms: number) => finaleBeat(view, ms), tv = new GalleryInk(false), glasses = new GalleryInk(true);
  assert.deepEqual(glasses.read(view, at(0)), []);
  assert.equal(finalePanel(view, at(0))?.title, 'The gallery');
  const start = at(FINALE.intro + FINALE.item * .25), end = at(FINALE.intro + FINALE.item * .8);
  assert.equal(finalePanel(view, start), null);
  const first = glasses.read(view, start)!;
  assert.equal(first[0].pts.length, 3); assert.equal(glasses.read(view, start), null);
  assert.deepEqual(tv.read(view, start), lines(ink).slice(0, 1)); assert.deepEqual(tv.read(view, end), lines(ink));
  const picture = glasses.read(view, end)!;
  assert.deepEqual(picture[0], first[0]);
  const points = picture.flatMap(line => line.pts);
  assert(points.every(([x, y, z]) => Math.hypot(x, z) < .33 && Math.abs(y) < .18));
  assert(new Set(points.map(p => p[2])).size > 1);
  const awards = FINALE.intro + FINALE.item;
  assert.deepEqual(glasses.read(view, at(awards)), []);
  assert.equal(finalePanel(view, at(awards))?.title, 'Sam');
  assert.equal(finalePanel(view, at(awards + FINALE.award))?.title, 'Ada');
  const scores = at(60000);
  assert.deepEqual(finalePanel(view, scores)?.lines, ['Sam  110', 'Ada  60']);
  assert.equal(finalePanel({ ...view, teams: [60, 110] }, scores)?.title, 'Team Sky wins!');
  glasses.reset(); assert.deepEqual(glasses.read(view, end), picture);
});

test('phone and mirror keep a growing line through overlaps, dropped tails, reset and the next pencil', () => {
  const packed = packPoints(Array.from({ length: 180 }, (_, n) => [n * .01, 1, -.4]));
  const live = new LiveLine(), part = (at: number, t = 2, k = 1) => ({ t, k, c: 2, ...tailOf(packed.slice(0, at * 6)) });
  const a = live.read(part(28));
  assert.equal(a?.pts.length, 28);
  assert.equal(live.read(part(28)), a);
  assert.equal(live.read(part(48))?.pts.length, 48);
  assert.equal(live.read(part(124))?.pts.length, 48 + INK.tail);
  assert.equal(live.read(part(4, 2, 2))?.pts.length, 4);
  assert.equal(live.read(null), null);
  assert.equal(live.read(part(125))?.pts.length, INK.tail);
  assert.equal(live.read(part(6, 3))?.pts.length, 6);
  assert.deepEqual(lines(['2' + packed.slice(0, 36)])[0], live.read(part(6, 3)));
});

test('the ink frame preserves all points at extreme angles, including a full 2400-point drawing and a lone dot', () => {
  assert.equal(frameSketch([], 250, 96, 0), null);
  for (const n of [1, 2, INK.points]) {
    const pts: P3[] = Array.from({ length: n }, (_, i) => [Math.sin(i) * 3, 1 + Math.cos(i * .6), -1 + Math.sin(i * 3)]);
    for (let angle = -180; angle <= 180; angle += 10) {
      const frame = frameSketch([{ c: 1, pts }], 205, 107, angle)!;
      assert.equal(frame.count, n);
      for (const point of pts) {
        const [x, y, depth] = frame.project(point);
        assert(x >= 0 && x <= 205 && y >= 0 && y <= 107 && Math.abs(depth) < .501);
      }
    }
  }
});

test('dots do not displace the end of a full 2400-point drawing on the glasses or TV', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const dots = 112;
  const drawing = lines([
    ...Array.from({ length: dots }, (_, i) => [[i * .006, 1, -.8]]),
    ...Array.from({ length: 8 }, (_, j) => Array.from({ length: 286 }, (_, i) => [i * .006, 1.12 + j * .02 + (i % 2) * .012, -.8])),
  ].map(pts => '0' + simplify(packPoints(pts))));
  assert.equal(drawing.length, INK.strokes);
  assert.equal(drawing.reduce((n, line) => n + line.pts.length, 0), INK.points);
  const ribbon = new Ribbon(scope, inkMaterials(scope, .5));
  ribbon.set(drawing);
  assert.equal(ribbon.points, INK.points + dots);
  const position = (ribbon.group.children[0] as Mesh).geometry.getAttribute('position');
  assert(Math.abs(position.getX(ribbon.points * 5 - 1) - drawing.at(-1)!.pts.at(-1)![0]) < 1e-6);
});

test('dragging a quarter turn separates strokes that overlap when seen head-on', () => {
  const pts: P3[] = [[0, 1.4, -.4], [0, 1.4, -.8]], ink = [{ c: 2, pts }];
  const front = frameSketch(ink, 320, 200, 0)!, side = frameSketch(ink, 320, 200, 90)!;
  assert.equal(front.project(pts[0])[0], front.project(pts[1])[0]);
  assert(Math.abs(side.project(pts[0])[0] - side.project(pts[1])[0]) > 200);
});
