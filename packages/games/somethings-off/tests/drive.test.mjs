/** Exercise the real preview input, camera projection, shared sign hit-test and wearer logic
 * without a browser. Only the canvas drawing and the animation scheduler are replaced. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { ResourceScope } from '../../../party-runtime/src/resources.ts';
import { StandInInput } from '../../../party-xr/src/standin.ts';
import { XrHud, XrPanel, XrUi } from '../../../party-xr/src/ui.ts';
import { XrStage } from '../../../party-xr/src/stage.ts';
import { yawOf } from '../../../party-xr/src/pose.ts';
import { SLOTS, THINGS } from '../src/model.ts';
import { mountWearer } from '../src/wearer.ts';
import { aimAndPinch } from '../tools/drive.mjs';
import { game, STEP } from './harness.ts';

test('a slow stand-in can pinch both signs and every exhibit on a rendered frame', async t => {
  const scope = new ResourceScope();
  t.after(() => {
    scope.dispose();
    for (const key of ['window', 'document', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame']) delete globalThis[key];
  });
  t.mock.method(XrPanel.prototype, 'draw', () => {});
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', createElement: () => ({}) });
  globalThis.matchMedia = () => ({ matches: true });
  const control = new StandInInput(new EventTarget(), scope), camera = new PerspectiveCamera(70, 920 / 440, .03, 80);
  const ui = new XrUi(scope), hud = new XrHud(), stage = new XrStage(scope), g = game(), actions = [];
  const panels = t.mock.method(ui, 'panel');
  const page = { evaluate: (fn, value) => fn(value) };
  const logic = mountWearer(scope, { camera, hud, ui, getState: () => ({ standIn: true }) }, stage, { play() {} }, () => ({
    publicView: g.view(), serverNowMs: () => g.now, connected: true,
    sendAction: async action => { actions.push(action); return { accepted: true }; },
  }));
  const name = panels.mock.calls.find(call => call.result.width === .44).result;
  g.wear(); g.until(() => g.view().phase === 'ready');
  let ticks = 0, shutterFrame = -1;
  const render = () => {
    const local = control.read(.1, camera.fov, camera.aspect);
    camera.position.set(...local.head.p); camera.quaternion.set(...local.head.q); camera.updateMatrixWorld();
    const { hover, used } = ui.update(local.ray, local.pressed, false);
    hud.update(local.head.p, yawOf(local.head.q), .1);
    const xr = { local, input: local, nowMs: g.now, dtSeconds: .1, presenting: false, hover, uiUsed: used };
    logic.place(xr);
    logic.frame(xr, local);
    if (local.pressed && g.view().phase === 'ready') { g.wear(0, 0, true); g.advance(STEP); }
  };
  globalThis.requestAnimationFrame = callback => setImmediate(() => {
    if (++ticks % 4 === 0) {
      if (window.__soWearer.frame === shutterFrame) g.toDark();
      render();
    }
    callback();
  });
  globalThis.cancelAnimationFrame = clearImmediate;
  render();
  const tap = async (target, stage) => {
    const result = await aimAndPinch(page, target, stage);
    assert(result.ok, JSON.stringify(result));
    assert(result.frames >= 3 && result.frames < 7, JSON.stringify(result));
  };
  await tap('start', null);
  assert.equal(g.view().stage, 'study');
  await tap(13, 'study');
  assert.deepEqual(actions.pop(), { kind: 'seal', turn: g.turn, slot: 13 });
  shutterFrame = window.__soWearer.frame + 1;
  const late = await aimAndPinch(page, 5, 'study');
  assert.equal(late.reason, 'stage changed before pinch');
  assert.deepEqual(actions, []);
  g.toHunt();
  await tap('scan', 'hunt');
  assert.deepEqual(actions.pop(), { kind: 'scan', turn: g.turn });
  for (let slot = 0; slot < SLOTS; slot++) {
    await tap(slot, 'hunt');
    assert.deepEqual(actions.pop(), { kind: 'accuse', turn: g.turn, slot });
    assert(name.mesh.visible);
    assert.equal(name.content.title, THINGS[logic.looks[slot][0]].name);
  }
  control.api.look(Math.PI, 0); render();
  const cue = camera.children.find(node => node.renderOrder === 940);
  assert(cue.visible && cue.position.x > 0 && Math.abs(cue.position.y) < .001);
});
