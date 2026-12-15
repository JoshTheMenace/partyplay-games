/** CPU-side geometry and input checks. No browser, rasterizer, timing or headset claims. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Group, InstancedMesh, Mesh, PerspectiveCamera, Raycaster, ShaderLib, Sprite, Vector3 } from 'three';
import { ResourceScope } from '../../../party-runtime/src/resources';
import { quatFromYawPitch, restPose, unpackPose, type XrPose } from '../../../party-xr/src/pose';
import { XrStage } from '../../../party-xr/src/stage';
import { XrHud, XrUi } from '../../../party-xr/src/ui';
import type { XrHeadset, XrView } from '../../../party-xr/src/headset';
import { mountWearer } from '../src/wearer';
import { bearing, frameDriver, roadYaw } from '../src/chase';
import { Autopilot, MouseHand } from '../src/hands';
import { TvHud, standings } from '../src/hud';
import { CAR, CHUTE, D, DISTRICTS, FLAT, HELD, LOTS, PLAZA, SKIP_MS, W, keepOnStreet, type CarWire, type District, type Happening } from '../src/model';
import { loadKit } from '../src/render/kit';
import { buildWorld, mixCars } from '../src/render/world';
import { SPECS, STEP, game } from './harness';

test('directions stay relative to the camera and interpolation cannot draw a shortcut across buildings', () => {
  for (const yaw of [0, -.5, .5, Math.PI]) {
    assert(Math.abs(bearing(-Math.sin(yaw), -Math.cos(yaw), yaw)) < .001);
    assert(Math.abs(bearing(Math.cos(yaw), -Math.sin(yaw), yaw) - Math.PI / 2) < .001);
  }
  const car: CarWire = [50, 50, 0, 355, 0, 0, 0, 0], later: CarWire = [75, 50, 0, 5, 0, 1, 23, 72];
  assert.deepEqual(mixCars([car], [later], .5)[0], [62.5, 50, 0, 360, 0, 1, 23, 72]);
  const warped: CarWire = [-250, 140, 0, 0, 0, 0, 4, 33];
  assert.deepEqual(mixCars([car], [warped], .8), [warped]);
});

test('all 31 cars start down an open street and stay visible throughout the camera move on every phone size', () => {
  const g = game({ phones: 32 }); g.start();
  for (const { x, z, h } of g.sim.cars) {
    const dx = x - Math.sin(h) * .082, dz = z - Math.cos(h) * .082;
    assert.deepEqual(keepOnStreet(dx, dz, g.sim.district), [dx, dz]);
    assert(Math.sin(h) * x + Math.cos(h) * z > 0);
    for (const [width, height] of [[296, 452], [366, 770], [627, 250], [804, 318]]) {
      const wide = width > height, camera = new PerspectiveCamera(wide ? 52 : 66, width / height, .02, 90);
      for (const [y, lift, start] of [[0, 0, 1], [0, 0, 0], [.45, 1, 0], [-.21, 0, 0]]) {
        const at = new Vector3(x, y, z);
        frameDriver(camera, at, h, height, lift, start);
        camera.updateMatrixWorld();
        const center = at.clone().add(new Vector3(0, .012, 0)).project(camera);
        assert(Math.abs(center.x) < .001 && Math.abs(center.y) < .18 && center.z < 1);
        for (const side of [-.024, .024]) for (const front of [-.027, .027]) {
          const point = at.clone().add(new Vector3(side, 0, front)).project(camera);
          assert(Math.abs(point.x) < .46 && point.y < .38);
          assert(point.y > (wide ? -.32 : height < 540 ? -.16 : -.29));
        }
      }
    }
  }
});

test('the curb turns the camera back into town and holding up can leave every outer street', () => {
  const x = W / 2 - CAR.radius, z = D / 2 - CAR.radius;
  for (const quiet of [false, true]) for (const [sx, sz] of [[x, z], [x, -z], [-x, z], [-x, -z], [x, 0], [0, -z], [-x, -.14], [.2, z]]) {
    const g = game({ settings: { bots: 'off' } }); g.start();
    const car = g.sim.cars[0];
    car.x = sx; car.z = sz; car.h = Math.atan2(-sx, -sz);
    let yaw = car.h;
    const update = () => { yaw = roadYaw(yaw, car.h, car.x, car.z, STEP / 1000, quiet); };
    for (let n = 0; n < 110; n++) update();
    assert(Math.sin(yaw) * sx + Math.cos(yaw) * sz > 0);
    g.advance(1900, () => { update(); g.stick(car.id, -Math.sin(yaw), -Math.cos(yaw)); });
    assert(Math.hypot(sx - car.x, sz - car.z) > .09, `stuck at ${sx},${sz}, quiet=${quiet}`);
  }
});

test('one frame of stand-in click makes a single pat, even without a hover sample', () => {
  for (const hover of [0, 6]) {
    const g = game({ settings: { bots: 'off' } }); g.start();
    const mouse = new MouseHand(), car = g.sim.cars[0];
    for (let frame = 0; frame < 30; frame++) {
      const hand = mouse.step({ x: car.x, z: car.z }, frame === hover, false, 1 / 15)!;
      g.hands(null, { at: hand.palm, open: hand.open }); g.advance(STEP * 2, undefined, false);
    }
    assert.equal(g.happened('slam').length, 1); assert.equal(car.state, FLAT);
  }
});

test('all 33 names, the giant’s among them, survive a tie and a one-person margin on the public scoreboard', () => {
  const g = game({ phones: 32, settings: { turns: 1 } });
  g.advance(SKIP_MS + 100); g.act('p0', { kind: 'skip', turn: g.view().turn }); const view = g.view();
  const markup = () => renderToStaticMarkup(createElement(TvHud, { view }));
  const tie = markup(); assert.match(tie, /33 share first place/);
  assert.match(tie, /data-columns="3"/); assert.match(tie, /--rows:11/);
  for (const seat of view.roster) assert(tie.includes(seat.name));
  view.scores[31] = 100;
  assert.equal(standings(view)[1].rank, 2); assert(markup().includes(view.roster[31].name + ' wins!'));
});

test('the opening demo gestures land a shield block and a grab at 20, 24 and 30 frames per second', () => {
  for (const fps of [20, 24, 30]) {
    const g = game({ phones: 3 }), pilot = new Autopilot();
    g.start();
    let next = 0;
    for (let elapsed = 0; elapsed < 4800; elapsed += STEP) {
      if (elapsed + .01 >= next) {
        if (next === 0) { g.act(g.sim.cars[0].id, { kind: 'shield', turn: g.view().turn }); pilot.play([{ kind: 'squash', car: 0 }]); }
        if (next >= 1550 && next < 1550 + 1000 / fps) pilot.play([{ kind: 'grab', car: 1 }]);
        const view = g.view(), out = pilot.step(view, view.cars, next / 1000, 1 / fps);
        const [left, right] = out.hands.map(hand => hand && { at: hand.palm, open: hand.open, pinch: hand.pinch });
        g.hands(left, right); next += 1000 / fps;
      }
      g.advance(STEP, undefined, false);
    }
    assert.equal(g.sim.tally.blocked, 1, `block at ${fps} fps`);
    assert(g.sim.tally.tossed || g.sim.cars[1].state === HELD, `grab at ${fps} fps`);
    assert(g.view().scores.find((_, i) => g.view().roster[i].id === g.sim.cars[0].id)! >= 8);
    assert(!g.view().drivers.includes(SPECS));
  }
});

async function loadScene(t: TestContext) {
  const bytes = await readFile(new URL('../../../../public/games/tiny-town-tantrum/models/town.glb', import.meta.url));
  assert(bytes.length < 1024 * 1024);
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(bytes)));
  // Stub only the paint calls that make canvas textures. All GLB parsing, scene, transforms, and counts are real.
  const context = new Proxy({ measureText: () => ({ width: 20 }), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  const doc = { createElement: () => ({ getContext: () => context }) };
  Object.assign(globalThis, { document: doc, matchMedia: () => ({ matches: false }) });
  t.after(() => { Reflect.deleteProperty(globalThis, 'document'); Reflect.deleteProperty(globalThis, 'matchMedia'); });
  const scope = new ResourceScope(); t.after(scope.dispose);
  return { scope, kit: await loadKit(scope) };
}

test('the exported GLB loads all three districts and fits the stereo geometry budget at full capacity', async t => {
  const { scope, kit } = await loadScene(t);
  const shader = { vertexShader: ShaderLib.lambert.vertexShader } as Parameters<typeof kit.mixed.onBeforeCompile>[0];
  kit.mixed.onBeforeCompile(shader, null!);
  assert.notEqual(shader.vertexShader, ShaderLib.lambert.vertexShader, 'Three must apply the white paint mask');
  const scene = new Group(), world = buildWorld(scope, kit, scene, 'giant', null);
  const pose: XrPose = { ...restPose(), worn: true, hands: { left: [-.2, .08, .1], right: [.2, .12, .2] } };
  const events: Happening[] = ['zap', 'squash', 'swat', 'star', 'block', 'flat'].map((k, i) => ({ k: k as Happening['k'], x: -500 + 200 * i, z: 250, a: 1, n: i + 1, t: 0 }));
  let maxCalls = 0, maxTriangles = 0;
  for (let district = 0; district < DISTRICTS.length; district++) {
    const g = game({ phones: 32, settings: { seconds: 120, district } }); g.start();
    const view = g.view(); view.turn = district + 1; view.events = events; view.mark = [110, 150, 100]; view.gaze = [40, 100, 1];
    view.cars.forEach((car, index) => { car[5] = index % 2 ? 19 : 51; if (index % 4 === 3) car[4] = CHUTE; });
    world.update(view, view.cars, pose, -1, null, .3, .05);
    assert.equal(world.town.cars, 32); assert.equal(view.district, district as District);
    let triangles = 0, calls = 0;
    scene.updateMatrixWorld(true);
    scene.traverseVisible(node => {
      assert(node.matrixWorld.elements.every(Number.isFinite));
      if (node instanceof Sprite) { triangles += 2; calls++; }
      if (!(node instanceof Mesh)) return;
      const instances = node instanceof InstancedMesh ? node.count : 1;
      if (node instanceof InstancedMesh) {
        assert(instances <= node.instanceMatrix.count, 'instance pool overflow');
        assert(node.instanceMatrix.array.every(Number.isFinite));
        if (node.material === kit.mixed) {
          assert(node.instanceColor && kit.mixed.vertexColors);
          assert.equal(node.geometry.attributes.color.count, node.geometry.attributes.position.count);
        }
      }
      if (instances === 0) return;
      triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3 * instances; calls++;
    });
    maxCalls = Math.max(maxCalls, calls); maxTriangles = Math.max(maxTriangles, triangles);
  }
  // The stereo scene omits the giant's face and outfit. Load the full avatar too, including a tracking gap.
  const phone = buildWorld(scope, kit, scene, 'phone', null), view = game().view();
  for (const z of [.54, .12, .43]) {
    const lean = { ...pose, hands: z === .12 ? undefined : pose.hands, head: { ...pose.head, p: [0, .66, z] as [number, number, number] } };
    phone.update(view, view.cars, lean, 0, view.drivers[0], 1, .05);
    phone.giant.clear(new Vector3(0, .21, .48), .05);
    phone.giant.avatar.updateMatrixWorld(true);
    phone.giant.avatar.traverseVisible(node => assert(node.matrixWorld.elements.every(Number.isFinite)));
  }
  scope.dispose(); assert.equal(scene.children.length, 0);
  t.diagnostic(`Peak scene mesh submissions ${maxCalls}, triangles ${maxTriangles} before frustum culling and in-world UI`);
  assert(maxCalls <= 48, 'keep trim and player paint in one draw per model'); assert(maxTriangles < 98000);
});

test('phone sight lines through a tower and the ray fade once, then return to opaque in overview', async t => {
  const { scope, kit } = await loadScene(t), { town } = buildWorld(scope, kit, new Group(), 'phone', null);
  const camera = new PerspectiveCamera(66, 366 / 770, .02, 90), g = game({ settings: { district: 0 } }); g.start();
  const view = g.view();
  for (const [index, x, z, yaw] of [[3, .19, -.095, Math.PI], [PLAZA, .135, 0, -Math.PI / 2]]) {
    assert.deepEqual(keepOnStreet(x, z), [x, z]);
    view.cars[0][0] = x * 1000; view.cars[0][1] = z * 1000;
    town.update(view, view.cars, [], null, 0, 0, .016); town.root.updateMatrixWorld(true);
    const at = town.looks[0].at, target = at.clone().setY(.012), lot = LOTS[index];
    frameDriver(camera, at, yaw, 770, 0, 0);
    const ray = new Raycaster(camera.position, target.clone().sub(camera.position).normalize(), camera.near, camera.position.distanceTo(target));
    const obstacle = town.root.children.find(child => child instanceof Group && child.visible && child.position.x === lot.x && child.position.z === lot.z)!;
    const hits = new Set(ray.intersectObject(obstacle).map(hit => (hit.object as Mesh).material));
    assert(hits.size > 0);
    for (let frame = 0; frame < 32; frame++) town.fade(camera.position, at, 1 / 60);
    for (const m of hits) { assert(!Array.isArray(m)); assert(m.transparent && !m.depthWrite && m.opacity < .15); assert.equal(m.version, 1); }
    assert(!kit.paint.transparent);
    town.fade(camera.position, null, 1 / 60);
    for (const m of hits) { assert(!Array.isArray(m)); assert(!m.transparent && m.depthWrite && m.opacity === 1); assert.equal(m.version, 2); }
  }
});

test('current headset sample drives gloves and edge cues while UI and hidden selects stay neutral', async t => {
  const { scope, kit } = await loadScene(t), stage = new XrStage(scope), camera = new PerspectiveCamera(30, 1);
  Object.assign(globalThis, { window: new EventTarget() }); t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  const headset = { ui: new XrUi(scope), hud: new XrHud(), camera, teleported() {}, getState: () => ({ standIn: false }) } as XrHeadset;
  const g = game(); g.start();
  const view = g.view(), world = buildWorld(scope, kit, stage.group, 'giant', null);
  const props = { publicView: view, connected: true } as ReturnType<Parameters<typeof mountWearer>[5]>;
  const logic = mountWearer(scope, headset, stage, world, null!, () => props, () => {});
  const pose: XrPose = { ...restPose(), worn: true, head: { p: [0, .72, .52], q: quatFromYawPitch(0, -.3) }, hands: { right: [.1, .2, .08] } };
  const input = { ...pose, hands: {}, selectHand: null, rayFrom: 'hand' as const, pressed: false, released: false };
  const xr: XrView = { presenting: true, input, local: input, nowMs: 2000, dtSeconds: 1 / 60, resumed: false, blend: 'opaque', passthrough: false, hover: null, uiUsed: false, xrFrame: null };
  const sample = () => {
    logic.frame(xr, view.cars);
    const held = logic.input(pose, xr.nowMs, xr); assert(held?.k === 'h');
    return unpackPose(held.p);
  };
  const cue = camera.children[0];
  for (const phase of ['finale', 'ready'] as const) {
    view.phase = phase;
    pose.head.q = quatFromYawPitch(0, -.3); sample(); assert(!cue.visible);
    for (const side of [-1, 1]) {
      pose.head.q = quatFromYawPitch(side * 3, 0); sample();
      assert(cue.visible && Math.sign(cue.position.x) === side && Math.abs(cue.position.y) < .001);
    }
  }
  pose.select = xr.uiUsed = true; pose.selects = 1; assert(!sample().select);
  view.phase = 'live'; xr.uiUsed = false; assert(!sample().select);
  pose.select = false; assert.equal(sample().selects, 0);
  pose.hands!.right![0] = .25; pose.select = true; pose.selects = 2;
  const sent = sample(); assert(sent.select && sent.selects === 1);
  assert(world.giant.root.children.some(child => child.visible && child.position.equals(new Vector3(...pose.hands!.right!))));
  const release = logic.input({ ...pose, worn: false }, xr.nowMs); assert(release?.k === 'h');
  const hidden = unpackPose(release.p); assert(!hidden.worn && !hidden.select && !hidden.hands);
});
