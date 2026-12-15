import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { ResourceScope } from '../../../party-runtime/src/resources';
import type { XrHeadset } from '../../../party-xr/src/headset';
import type { XrSfx } from '../../../party-xr/src/sfx';
import { XrStage } from '../../../party-xr/src/stage';
import { StandInInput } from '../../../party-xr/src/standin';
import { XrPanel, XrUi } from '../../../party-xr/src/ui';
import { Ribbon, inkMaterials } from '../src/ribbon';
import { rules } from '../src/server';
import { mountWearer } from '../src/wearer';

test('a practice line survives until Undo and the hand beam yields to the pen away from buttons', t => {
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); for (const key of ['window', 'document']) Reflect.deleteProperty(globalThis, key); });
  Object.assign(globalThis, { window: new EventTarget(), document: Object.assign(new EventTarget(), { visibilityState: 'visible', createElement: () => ({}) }) });
  t.mock.method(XrPanel.prototype, 'draw', () => {});
  const players = [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, { id: 'p1', name: 'Lin', color: '#ff5748' }];
  const state = rules.create({ roomId: 'lesson', roundId: 'round', players, seed: 1, nowMs: 0 }, rules.validateSettings({}));
  state.turns.phase = 'ready';
  const camera = new PerspectiveCamera(56, 16 / 9), stage = new XrStage(scope), ui = new XrUi(scope);
  const materials = inkMaterials(scope, 0), open = new Ribbon(scope, materials);
  const control = new StandInInput(new EventTarget() as HTMLCanvasElement, scope), hand = control.api;
  const ctx = { nowMs: 0, phase: 'playing' as const };
  const logic = mountWearer(scope, { camera, ui } as XrHeadset, stage, { materials, open, closed: new Ribbon(scope, materials) },
    { play() {} } as unknown as XrSfx, () => ({
      publicView: rules.publicView(state, ctx), privateView: rules.playerView(state, 'hs', ctx),
      sendAction(action: unknown) { rules.applyAction(state, 'hs', rules.parseAction(action), ctx.nowMs); return Promise.resolve({ accepted: true }); },
    } as ReturnType<Parameters<typeof mountWearer>[5]>));
  type Spot = [number, number] | null;
  const targets = (window as unknown as { __thinAirTargets(): { colors: Spot[]; undo: Spot; clear: Spot; done: Spot; card: Spot } }).__thinAirTargets;
  function frame() {
    ctx.nowMs += 40;
    const input = control.read(.04, camera.fov, camera.aspect);
    input.rayFrom = 'hand';
    camera.position.set(...input.head.p); camera.quaternion.set(...input.head.q); camera.updateMatrixWorld();
    const { hover, used } = ui.update(input.ray, input.pressed, true);
    logic.frame({ local: input, input, nowMs: ctx.nowMs, dtSeconds: .04, presenting: false, resumed: false, blend: 'opaque', passthrough: false, hover, uiUsed: used, xrFrame: null });
  }
  function tap(spot: Spot) {
    assert(spot); hand.aim(...spot); frame(); assert(ui.beam.visible);
    hand.tap(); frame(); frame();
  }
  // Glasses on, a new wearer: the lesson is up at once, with nothing to pinch first.
  frame(); frame();
  hand.press();
  for (let i = 0; i <= 20; i++) { hand.aim(-.4 + i * .04, 0); frame(); assert(!ui.beam.visible); }
  hand.release(); hand.look(0, -.72);
  for (let i = 0; i < 10; i++) frame();
  assert.equal(state.turn.step, 1); assert(open.points >= 8);
  assert.equal(targets().undo, null); assert.equal(targets().clear, null);
  tap(targets().colors[2]);
  assert.equal(state.turn.step, 2); assert.equal(targets().clear, null);
  tap(targets().undo);
  assert.equal(state.turn.step, 3); assert.equal(open.points, 0);
  tap(targets().done);
  assert(targets().card);
});
