/** Exercise the real Three objects and clocks without pretending to test GPU rendering, text rasterisation or comfort. */
import assert from 'node:assert/strict';
import test, { before } from 'node:test';
import { MAX_PHONES } from '../src/manifest';
import { InstancedMesh, Mesh, PerspectiveCamera, Raycaster, Scene, Sprite, Vector3 } from 'three';
import { ResourceScope } from '../../../party-runtime/src/resources';
import { XR_LAYERS } from '../../../party-xr/src/layers';
import type { XrHeadset, XrView } from '../../../party-xr/src/headset';
import { XrStage } from '../../../party-xr/src/stage';
import { XrHud, XrUi } from '../../../party-xr/src/ui';
import { packPose, restPose, quatFromYawPitch } from '../../../party-xr/src/pose';
import type { XrSfx } from '../../../party-xr/src/sfx';
import { cardView, gripView, overBench, tvFov } from '../src/render/framing';
import { THIRD_LAYER, buildAvatar } from '../src/render/cast';
import { SOUNDS } from '../src/audio';
import { BENCH, CARD, KINDS, PREVIEW, SIGN, cardPlace, optionName, optionTargets, optionYaw, type View } from '../src/model';
import { buildWorld } from '../src/render/world';
import { mountWearer } from '../src/wearer';
import { game } from './harness';

before(() => {
  const gradient = () => ({ addColorStop() {} });
  const context = new Proxy({ measureText: (text: string) => ({ width: text.length * 20 }), createLinearGradient: gradient, createRadialGradient: gradient }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) });
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), document: { createElement: () => ({ getContext: () => context }) } });
});

test('the label, cursor and highlight follow the current grip through drift, including accusations', t => {
  const g = game(), scope = new ResourceScope();
  Object.assign(globalThis, { window: {} });
  t.after(() => { scope.dispose(); Reflect.deleteProperty(globalThis, 'window'); });
  const camera = new PerspectiveCamera(65, 16 / 9), stage = new XrStage(scope), ui = new XrUi(scope), hud = new XrHud();
  const sfx = { play() {} } as unknown as XrSfx, world = buildWorld(scope, stage.group, 'wearer', sfx);
  const panel = t.mock.method(ui, 'panel'), update = t.mock.method(world, 'update');
  g.start(); g.toAdvice();
  const view = g.view(), pose = restPose('standin');
  pose.worn = true; pose.head.p = [0, BENCH.eye, 0]; camera.position.set(...pose.head.p);
  const logic = mountWearer(scope, { camera, hud, ui } as XrHeadset, stage, world, sfx,
    () => ({ publicView: view, serverNowMs: () => g.now } as ReturnType<Parameters<typeof mountWearer>[5]>));
  const name = panel.mock.calls.find(call => call.result?.width === .76)!.result!;
  let nowMs = g.now;
  const frame = (p: [number, number, number], held = false, ms = 16) => {
    pose.ray = { o: pose.head.p, d: new Vector3(...p).sub(camera.position).normalize().toArray() };
    if (held && !pose.select) pose.selects++;
    pose.select = held; nowMs += ms;
    const xr = { nowMs, dtSeconds: ms / 1000, input: pose, local: pose } as unknown as XrView;
    logic.place(xr); logic.frame(xr, pose);
  };
  frame(g.thing(1)); assert.equal(world.hover, 1);
  frame(g.thing(0), true);
  frame(g.thing(1), true, 57);
  assert.equal(world.hover, 0);
  assert.equal(name.content.title, `#1 · ${optionName(view.rig!.options[0])}`);
  assert.equal(name.content.progress, .05);
  assert.equal(update.mock.calls.at(-1)!.arguments[0].grip?.[1], 7.3);
  assert(ui.cursor.position.distanceTo(new Vector3(...g.thing(0))) < 1e-6);
  view.grip = [1, 13]; view.pose = packPose({ ...pose, selects: pose.selects - 1 });
  frame(g.thing(1), true); assert.equal(world.hover, 0, 'late snapshot from a previous pinch');
  view.pose = packPose(pose);
  frame(g.thing(0), true); assert.equal(world.hover, 1, 'server lock from this pinch');
  assert.equal(name.content.title, `#2 · ${optionName(view.rig!.options[1])}`);
  view.grip = null;
  frame(g.thing(1), false, 100); assert.equal(world.hover, 1);
  view.stage = 'accuse'; view.rig = null;
  const card = (i: number) => cardPlace(view.advisers.length, i).p;
  frame(card(0)); nowMs += 3500;
  frame(card(1), true); frame(card(0), true);
  assert.equal(world.hover, 1);
  assert(name.mesh.visible);
  assert.equal(name.content.title, view.roster.find(seat => seat.id === view.advisers[1])!.name);
  camera.rotation.y = Math.PI; frame(card(1));
  const cue = camera.children.find(node => node.renderOrder === 940)!;
  assert(cue.visible && cue.position.x > 0 && Math.abs(cue.position.y) < .001);
});

test('all eight machines animate six active parts, crowded flags, success, failure and accusations', t => {
  const source = game({ phones: MAX_PHONES, settings: { rounds: 4 } });
  source.start();
  const base = source.view(), camera = new PerspectiveCamera(70, 1, .03, 60), scene = new Scene();
  camera.position.set(0, 1.6, 0); camera.layers.enable(XR_LAYERS.backdrop);
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const played = new Set<string>(), sfx = { play: (key: string) => played.add(key) } as unknown as XrSfx;
  const world = buildWorld(scope, scene, 'wearer', sfx), pose = restPose('vr');
  let peak = 0, draws = 0, elapsed = 0;
  function frame(view: View, t: number) {
    elapsed += .05;
    world.update({ view: { ...view, t }, pose, nowMs: elapsed * 1000, seconds: elapsed, camera, dt: .05 });
    scene.updateMatrixWorld(true);
    let tris = 0, calls = 0;
    scene.traverseVisible(node => {
      if (!(node instanceof Mesh || node instanceof Sprite) || !camera.layers.test(node.layers)) return;
      assert(node.matrixWorld.elements.every(Number.isFinite), 'invalid transform');
      const geometry = node.geometry;
      tris += (geometry.index?.count ?? geometry.attributes.position.count) / 3 * (node instanceof InstancedMesh ? node.count : 1);
      calls++;
    });
    peak = Math.max(tris, peak); draws = Math.max(calls, draws);
  }
  for (const [kind, name] of KINDS.entries()) {
    const view: View = { ...base, turn: kind + 1, round: 3, rig: { kind, steps: 2, options: source.state.rigs[3].options }, nudges: base.advisers.map((_, i) => [i, i % 6]), stamps: [0, 2, 5] };
    frame(view, 1000); frame({ ...view, stage: 'advice', grip: [3, 92] }, 1500);
    for (const ok of [true, false]) {
      frame({ ...view, stage: 'advice', grip: null }, 2000);
      const result: View = { ...view, stage: 'result', done: ok ? [3, 4] : [3], result: { ok, why: ok ? 'done' : 'wrong', answer: [3, 4], chosen: ok ? 4 : 2 } };
      for (let ms = 0; ms <= 4500; ms += 50) frame(result, ms);
    }
    assert(played.has(name), `missing machine sound for ${name}`);
    frame({ ...view, stage: 'accuse', rig: null, grip: [4, 93] }, 1400);
  }
  for (const sound of played) assert(SOUNDS[sound], `unknown sound ${sound}`);
  t.diagnostic(`Max visible wearer objects per eye, excluding HUD and frustum culling: ${draws} calls, ${Math.ceil(peak)} triangles`);
  assert(peak > 0 && peak < 50000); assert(draws > 0 && draws < 55);
});

test('the TV scientist follows both hands and the AR bench stays independent of the workshop backdrop', () => {
  const g = game({ phones: 0, mode: 'ar' }); g.start(); g.toAdvice(); g.advance(6000);
  const scope = new ResourceScope(), tv = new Scene(), ar = new Scene(), camera = new PerspectiveCamera(65, 16 / 9);
  camera.position.set(0, 1.6, 0);
  const sfx = { play() {} } as unknown as XrSfx;
  const wide = buildWorld(scope, tv, 'tv', sfx), immersive = buildWorld(scope, ar, 'wearer', sfx);
  const pose = restPose('ar'); pose.worn = true; pose.hands = { left: [-.19, 1.2, -.3], right: [.3, 1.4, -.4] };
  const views: View[] = [g.view()];
  g.flunk(); views.push({ ...g.view(), t: 1600 });
  g.play([true, true]); views.push(g.view()); g.accuse(g.liars[0]); views.push(g.view());
  for (const view of views) {
    for (let i = 0; i < 10; i++) {
      const frame = { view, pose, dt: 1 / 20, seconds: i / 20, nowMs: view.phaseAt + 2100 + i * 50, camera };
      wide.update(frame); immersive.update({ ...frame, blend: 'additive' });
    }
    assert.equal(immersive.shop.sign.blend, 'additive');
    assert.equal(wide.shop.sign.blend, 'opaque');
    assert(wide.head.layers.isEnabled(THIRD_LAYER));
    for (const scene of [tv, ar]) {
      scene.updateMatrixWorld(true);
      scene.traverseVisible(node => {
        assert(node.matrixWorld.elements.every(Number.isFinite));
        if (scene === ar) assert(!node.layers.isEnabled(THIRD_LAYER));
      });
    }
  }
  scope.dispose();
  assert.equal(tv.children.length, 0); assert.equal(ar.children.length, 0);
});

test('the default stand-in sees the sign, scan and every grip and number plate without turning', () => {
  const view = new PerspectiveCamera(PREVIEW.fov, 16 / 9, .03, 80);
  view.position.y = BENCH.eye; view.rotation.x = PREVIEW.pitch;
  view.updateMatrixWorld();
  const visible = (p: readonly number[]) => {
    const { x, y, z } = new Vector3().fromArray(p).project(view);
    assert(z < 1 && Math.abs(x) < .94 && Math.abs(y) < .94, `${p} offscreen, ${x} ${y}`);
  };
  visible(SIGN); visible([-.6, 1.94, -1.23]);
  for (const kind of KINDS) for (const count of [3, 4, 5, 6])
    for (const target of optionTargets(kind, count)) { visible(target.p); visible(target.plate!); }
});

test('the TV sees the numbered plates past the actual inventor model and keeps all cards clear of the overlay', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const avatar = buildAvatar(scope, new Scene()), pose = restPose('standin'), camera = new PerspectiveCamera();
  const sight = new Raycaster(), look = new Vector3(), point = new Vector3();
  sight.layers.enable(THIRD_LAYER); pose.worn = true;
  const place = () => { camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
  for (const drift of [-.22, .22]) for (const depth of [0, -.12]) {
    camera.aspect = 16 / 9; camera.fov = tvFov('over', camera.aspect);
    pose.head.p = [0, 1.6, depth];
    for (const yaw of [-.58, 0, .58]) for (const pitch of [0, -.38, -.61]) {
      pose.head.q = quatFromYawPitch(yaw, pitch);
      avatar.update(pose, '#ffa46b', null, 0, false, 1, 2);
      avatar.group.updateMatrixWorld(true);
      overBench(camera.position, look, avatar.head.position, drift); place();
      for (const count of [3, 4, 5, 6]) for (let i = 0; i < count; i++) {
        const a = optionYaw(count, i);
        for (const x of [-.11, -.05, .035, .096]) {
          point.set(x, .05 + BENCH.top, -BENCH.inner - .075).applyAxisAngle(new Vector3(0, 1, 0), a);
          sight.set(camera.position, point.clone().sub(camera.position).normalize());
          sight.far = camera.position.distanceTo(point);
          const blockers = sight.intersectObject(avatar.group).filter(hit => hit.object.visible && !(hit.object instanceof Mesh && hit.object.material.transparent));
          assert.equal(blockers.length, 0, `inventor ${blockers[0]?.point.toArray()} at ${x} blocks plate ${i + 1} of ${count} at ${depth}, ${yaw}, ${pitch}`);
          point.project(camera);
          assert(Math.abs(point.x) < .54 && point.y > -.67, `plate outside clear area ${point.toArray()}`);
        }
      }
    }
  }
  // Mirror the stand-in's extended palm and head turn as it reaches to each edge.
  camera.fov = tvFov('deed', camera.aspect);
  for (const depth of [0, -.12]) for (const kind of KINDS) for (const count of [3, 4, 5, 6]) {
    const targets = optionTargets(kind, count);
    for (const { p } of targets) {
      const centre = new Vector3(0, 1.6, depth), focus = new Vector3(...p), d = focus.clone().sub(centre).normalize();
      pose.head = { p: centre.toArray(), q: quatFromYawPitch(.8 * Math.atan2(-d.x, -d.z), .8 * Math.asin(d.y)) };
      pose.ray = { o: pose.head.p, d: d.toArray() }; pose.palms = { right: centre.addScaledVector(d, .37).toArray() };
      avatar.update(pose, '#ffa46b', 'jam', 0, false, 1, 2); avatar.group.updateMatrixWorld(true);
      gripView(camera.position, look, focus, avatar.head.position); place();
      const locked = focus.clone().project(camera);
      assert(Math.abs(locked.x) < .26 && Math.abs(locked.y) < .34, `grip outside focus ${kind} ${p}`);
      for (const target of targets) for (const part of [target.p, target.plate!]) {
        point.fromArray(part);
        sight.set(camera.position, point.clone().sub(camera.position).normalize()); sight.far = camera.position.distanceTo(point);
        const blocked = sight.intersectObject(avatar.group).some(hit => hit.object.visible && !(hit.object instanceof Mesh && hit.object.material.transparent));
        assert(!blocked, `inventor blocks ${kind} ${part} during grip ${p} at ${depth}`);
        point.project(camera);
        assert(point.x > -.57 && (point.x < .51 || point.y > -.21), `${kind} behind TV overlay ${point.toArray()}`);
      }
    }
  }
  for (const aspect of [4 / 3, 16 / 9, 2.1]) for (const count of [3, 4, 5, 6, 7]) {
    camera.aspect = aspect; camera.fov = tvFov('cards', aspect);
    cardView(camera.position, look, point, false, count); place();
    for (let i = 0; i < count; i++) {
      const { p, yaw } = cardPlace(count, i);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        point.set(dx * CARD.w * .55, dy * (CARD.h * .55 + .012), 0).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(new Vector3(...p)).project(camera);
        assert(point.x > -.56 && point.x < .51 && point.y > -.5 && point.y < .8, `card ${i} crosses TV overlay ${point.toArray()}`);
      }
    }
  }
});
