import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { ResourceScope } from '../../party-runtime/src/resources';
import { XrUi, type XrRay } from '../src/ui';

function scene(t: TestContext) {
  const scope = new ResourceScope();
  const lines: { text: string; y: number; width: number; max: number }[] = [];
  const ctx = {
    font: '',
    clearRect() { lines.length = 0; }, beginPath() {}, roundRect() {}, fill() {}, stroke() {},
    measureText(text: string) { return { width: text.length * Number(/([\d.]+)px/.exec(this.font)![1]) * .75 }; },
    fillText(text: string, _x: number, y: number, max: number) { lines.push({ text, y, width: this.measureText(text).width, max }); },
  };
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ctx }) } });
  t.after(() => { scope.dispose(); Reflect.deleteProperty(globalThis, 'document'); });
  return { ui: new XrUi(scope), lines };
}

test('aiming through a nearer target releases the button behind it for both hover and press', t => {
  const { ui } = scene(t);
  let presses = 0, depth = 1.5;
  const button = ui.button(.2, .08, { title: 'Tune' }, () => presses++);
  button.mesh.position.z = -1;
  ui.root.add(button.mesh);
  const ray: XrRay = { o: [0, 0, 0], d: [0, 0, -1] };
  ui.blockedByScene = (aim, distance) => { assert.equal(aim, ray); assert.equal(distance, 1); return depth < distance; };
  assert.equal(ui.update(ray, false, true).hover, button);
  depth = .8;
  assert.deepEqual(ui.update(ray, true, true), { hover: null, used: false });
  assert.equal(presses, 0);
  depth = 1.5;
  assert.equal(ui.update(ray, true, true).used, true);
  assert.equal(presses, 1);
});

test('additive panels wrap long labels and fit an unbroken clue inside the padding', t => {
  const { ui, lines } = scene(t);
  const label = 'Alexandria and the visitors to the Grand Macaron in the final round';
  ui.panel(.8, .3).set({ eyebrow: label, title: 'Bioluminescence', lines: ['One more clue'], progress: .5 }, 'additive');
  assert.equal(lines.slice(0, -2).map(l => l.text).join(' '), label.toUpperCase());
  assert.ok(lines.length > 3);
  assert.ok(lines.every(l => l.y > 27 && l.y < 273 && l.max === 746 && l.width <= l.max));
});
