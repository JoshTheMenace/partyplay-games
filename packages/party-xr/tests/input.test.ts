import assert from 'node:assert/strict';
import test from 'node:test';
import { XrSessionInput } from '../src/input';
import { StandInInput } from '../src/standin';
import { XrStage } from '../src/stage';
import { XrLink } from '../src/session';
import { ResourceScope } from '../../party-runtime/src/resources';

function trackedSession() {
  const pose = (x: number) => ({ transform: { position: { x, y: 1, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } });
  const hand = (handedness: string, x: number) => ({
    handedness, targetRayMode: 'tracked-pointer', targetRaySpace: x,
    hand: new Map([['index-finger-tip', x], ['thumb-tip', x + .08]]),
  });
  const left = hand('left', -1), right = hand('right', 1);
  const session = Object.assign(new EventTarget(), { inputSources: [left, right], visibilityState: 'visible' });
  const frame = { getViewerPose: () => pose(0), getJointPose: pose, getPose: pose };
  const input = new XrSessionInput(session as unknown as XRSession, {} as XRReferenceSpace, 'ar');
  const send = (type: string, inputSource = left) => session.dispatchEvent(Object.assign(new Event(type), { inputSource }));
  const read = (ms: number) => input.read(frame as unknown as XRFrame, ms, session.visibilityState === 'visible')!;
  return { read, send, left, right, session, frame, input };
}

test('a brief pinch between frames reaches local buttons once, with the correct hand and ray', () => {
  const { read, send, right } = trackedSession();
  assert.equal(read(0).ray.o[0], 1);
  send('selectstart'); send('selectend');
  const tap = read(25);
  assert.ok(tap.select && tap.pressed);
  assert.equal(tap.selectHand, 'left'); assert.equal(tap.ray.o[0], -1);
  assert.equal(read(50).released, true); assert.equal(read(75).released, false);
  send('selectstart', right);
  assert.equal(read(100).selects, 2); assert.equal(read(150).pressed, false);
});

test('a joint-only pinch tracks its own ray and a late browser event cannot count it twice', () => {
  const { read, send, left } = trackedSession();
  left.hand.set('thumb-tip', -.99);
  assert.equal(read(0).pressed, false);
  const pinch = read(130);
  assert.equal(pinch.selectHand, 'left'); assert.equal(pinch.ray.o[0], -1);
  assert.equal(pinch.selects, 1);
  send('selectstart'); assert.equal(read(150).selects, 1);
  send('selectend'); assert.equal(read(175).released, true);
});

test('a joint-only pinch losing the thumb cannot commit a release action', () => {
  const { read, left } = trackedSession();
  left.hand.set('thumb-tip', -.99);
  read(0); assert.ok(read(130).pressed);
  left.hand.delete('thumb-tip');
  const up = read(145);
  assert.ok(up.released && up.cancelled); assert.equal(read(160).released, false);
});

test('closing the same fingers through a tracking interruption cannot trigger another joint select', () => {
  for (const lost of ['thumb-tip', 'index-finger-tip', 'visibility']) {
    const { read, left, session } = trackedSession();
    left.hand.set('thumb-tip', -.99);
    read(0); assert.ok(read(130).pressed);
    if (lost === 'visibility') session.visibilityState = 'hidden'; else left.hand.delete(lost);
    assert.ok(read(140).cancelled, lost);
    session.visibilityState = 'visible'; left.hand.set('thumb-tip', -.99); left.hand.set('index-finger-tip', -1);
    read(170); assert.equal(read(300).selects, 1, lost);
    left.hand.set('thumb-tip', -.94); read(310);
    left.hand.set('thumb-tip', -.99); read(330);
    assert.equal(read(460).selects, 2, lost);
  }
});

test('a left pinch keeps the left ray through release and idle until the other hand takes over', () => {
  for (const native of [true, false]) {
    const { read, send, left, right } = trackedSession();
    if (native) send('selectstart'); else left.hand.set('thumb-tip', -.99);
    read(0); assert.equal(read(130).selectHand, 'left');
    right.hand.set('thumb-tip', 1.01);
    assert.equal(read(140).selectHand, 'left');
    right.hand.set('thumb-tip', 1.08);
    if (native) send('selectend'); else left.hand.set('thumb-tip', -.92);
    const up = read(165);
    assert.ok(up.released && !up.cancelled);
    assert.equal(up.ray.o[0], -1); assert.equal(up.selectHand, 'left'); assert.equal(up.select, false);
    const idle = read(190);
    assert.equal(idle.ray.o[0], -1); assert.equal(idle.selectHand, 'left'); assert.equal(idle.selects, 1);
    if (native) send('selectstart', right); else right.hand.set('thumb-tip', 1.01);
    assert.equal(read(200).ray.o[0], 1);
    assert.equal(read(330).selects, 2);
  }
});

test('an idle but untracked right source cannot hide a valid left ray', () => {
  const { frame, read } = trackedSession(), pose = frame.getPose;
  frame.getPose = frame.getJointPose = x => x < 0 ? pose(x) : null!;
  assert.equal(read(0).ray.o[0], -1);
});

test('a tracked source losing its ray and joints cancels a native hold until a fresh press', () => {
  const { read, send, frame } = trackedSession(), pose = frame.getPose;
  send('selectstart'); assert.equal(read(0).select, true);
  frame.getJointPose = x => x < 0 ? null! : pose(x);
  assert.equal(read(20).select, true, 'the hand ray still works');
  frame.getPose = frame.getJointPose;
  const lost = read(40);
  assert.ok(lost.released && lost.cancelled && !lost.select && !lost.pressed);
  frame.getPose = frame.getJointPose = pose;
  assert.equal(read(60).released, false); assert.equal(read(80).select, false);
  send('selectend'); send('selectstart'); assert.equal(read(100).selects, 2);
});

test('a select source without any poses can still hold and release by gaze', () => {
  const { read, send, frame } = trackedSession();
  frame.getPose = frame.getJointPose = () => null!;
  send('selectstart'); assert.equal(read(0).rayFrom, 'gaze');
  assert.equal(read(300).select, true);
  send('selectend'); const up = read(400);
  assert.ok(up.released && !up.cancelled);
});

test('lost tracking, a removed source or hiding the session releases a held pinch exactly once', () => {
  for (const reason of ['tracking', 'hidden', 'visible-blurred', 'source']) {
    const { read, send, session, frame } = trackedSession(), viewer = frame.getViewerPose;
    send('selectstart'); assert.equal(read(0).pressed, true);
    if (reason === 'tracking') frame.getViewerPose = () => null!;
    if (reason === 'hidden' || reason === 'visible-blurred') { session.visibilityState = reason; send('visibilitychange'); }
    if (reason === 'source') { session.inputSources.shift(); send('inputsourceschange'); }
    const up = read(20);
    assert.ok(up.released && up.cancelled, reason);
    assert.equal(read(40).released, false, reason);
    frame.getViewerPose = viewer; session.visibilityState = 'visible'; send('visibilitychange');
    assert.equal(read(60).select, false, reason);
    assert.equal(read(80).selects, 1);
  }
});

test('a system overlay that suspends frames cannot replay a pinch when it closes', () => {
  const { read, send, session } = trackedSession();
  read(0); send('selectstart');
  session.visibilityState = 'visible-blurred'; send('visibilitychange');
  send('selectstart'); send('selectend');
  session.visibilityState = 'visible'; send('visibilitychange');
  assert.equal(read(800).selects, 0);
});

test('stand-in clicks survive a slow frame, cancellation and blur never leave a press behind', t => {
  const scope = new ResourceScope();
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) });
  Object.assign(globalThis, { window: new EventTarget(), document: Object.assign(new EventTarget(), { visibilityState: 'visible' }) });
  t.after(() => { scope.dispose(); Reflect.deleteProperty(globalThis, 'window'); Reflect.deleteProperty(globalThis, 'document'); });
  const control = new StandInInput(canvas as unknown as HTMLCanvasElement, scope);
  const send = (type: string) => canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 75, clientY: 50 }));
  const read = () => control.read(.016, 70, 1);
  send('pointerdown'); send('pointerup'); send('lostpointercapture');
  const click = read(); assert.ok(click.pressed && click.ray.d[0] > 0);
  assert.ok(read().released); assert.equal(read().selects, 1);
  for (const cancel of ['pointercancel', 'lostpointercapture', 'blur']) {
    send('pointerdown');
    if (cancel === 'blur') window.dispatchEvent(new Event('blur')); else send(cancel);
    assert.equal(read().select, false, cancel);
    send('pointerdown'); assert.equal(read().select, true);
    if (cancel === 'blur') window.dispatchEvent(new Event('blur')); else send(cancel);
    const up = read();
    assert.ok(up.released && up.cancelled, cancel);
    assert.ok(!read().cancelled);
  }
});

test('a stand-in starts at the intended angle on a tilted phone and can still look down with two fingers', t => {
  const scope = new ResourceScope();
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }) });
  Object.assign(globalThis, { window: new EventTarget(), document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    matchMedia: () => ({ matches: true }), screen: { orientation: { angle: 0 } } });
  t.after(() => { scope.dispose(); for (const key of ['window', 'document', 'matchMedia', 'screen']) Reflect.deleteProperty(globalThis, key); });
  const control = new StandInInput(canvas as unknown as HTMLCanvasElement, scope);
  const tilt = (beta: number) => window.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 125, beta, gamma: 0 }));
  const touch = (pointerId: number, y: number, type = 'pointerdown') => canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType: 'touch', clientX: 200, clientY: y }));
  const read = () => control.read(.016, 70, .5);
  control.api.look(0, -.7); tilt(28);
  assert(Math.abs(read().ray.d[1] - Math.sin(-.7)) < 1e-6);
  tilt(48); assert(read().ray.d[1] > -.4);
  control.api.look(0, 0); tilt(48); assert(Math.abs(read().ray.d[1]) < 1e-6);
  touch(1, 400); touch(2, 400); touch(2, 260, 'pointermove');
  assert.equal(read().select, false); assert(read().ray.d[1] < -.6);
  window.dispatchEvent(new Event('orientationchange')); tilt(14);
  assert(Math.abs(read().ray.d[1] - Math.sin(-.7)) < 1e-6);
});

test('placement can ignore vertical or out-of-range hits and choose a horizontal surface', async () => {
  const scope = new ResourceScope(), stage = new XrStage(scope);
  const surface = (z: number, x = 0) => ({ getPose: () => ({ transform: { position: { x: 0, y: 0, z }, orientation: { x, z: 0 } } }) });
  const wall = surface(-1, Math.SQRT1_2), far = surface(-6), near = surface(-1.3);
  const frame = { getHitTestResults: () => [wall, far, near] } as unknown as XRFrame;
  const session = { requestReferenceSpace: async () => ({}), requestHitTestSource: async () => ({ cancel() {} }) };
  const link = { session, space: {}, state: { features: ['hit-test'] } } as unknown as XrLink;
  assert.equal(stage.surface(link, frame), null);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stage.surface(link, frame)?.hit, wall);
  assert.equal(stage.surface(link, frame, (p, up) => up > .9 && p[2] > -2)?.hit, near);
  assert.equal(stage.surface(link, frame, () => false), null);
  scope.dispose();
});

test('an anchor resolved after moving the table or leaving the round cannot move it back', async () => {
  const scope = new ResourceScope(), stage = new XrStage(scope);
  let deleted = 0;
  const hit = { createAnchor: async () => ({ delete() { deleted++; } }) } as unknown as XRHitTestResult;
  const place = () => stage.placeOn({ p: [0, 0, 0], hit }, { p: [0, 1.65, 0], q: [0, 0, 0, 1] });
  place(); stage.placeAt([1, 0, 1], 0);
  await Promise.resolve(); assert.equal(deleted, 1);
  place(); await Promise.resolve(); assert.equal(deleted, 1);
  place(); scope.dispose(); await Promise.resolve(); assert.equal(deleted, 3);
});

test('closing a round while the user is answering the WebXR permission prompt ends the late session', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let ended = false;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { xr: { requestSession: async () => ({ end() { ended = true; } }) } } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'navigator', previous); else Reflect.deleteProperty(globalThis, 'navigator'); });
  const scope = new ResourceScope();
  const link = new XrLink({} as never, { prefer: 'ar' }, scope.signal);
  link.support.ar = true;
  const request = link.start();
  scope.dispose();
  assert.equal(await request, false);
  assert.equal(ended, true); assert.equal(link.session, null);
});

test('direct session end delivers the unworn pose before the shell stops accepting hidden-page input', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), scope = new ResourceScope();
  const session = Object.assign(new EventTarget(), { visibilityState: 'visible', requestReferenceSpace: async () => ({}) });
  Object.assign(globalThis, { window: new EventTarget() });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { xr: { requestSession: async () => session } } });
  t.after(() => { scope.dispose(); Reflect.deleteProperty(globalThis, 'window'); if (previous) Object.defineProperty(globalThis, 'navigator', previous); else Reflect.deleteProperty(globalThis, 'navigator'); });
  const xr = { setReferenceSpaceType() {}, setFramebufferScaleFactor() {}, setSession() {}, setReferenceSpace() {} };
  const link = new XrLink({ xr } as never, { prefer: 'ar' }, scope.signal);
  let immersive = false, visible = false, accepted = false;
  const released: boolean[] = [];
  window.addEventListener('party-immersive', event => {
    const next = (event as CustomEvent).detail;
    if (next.visible === false) released.push(!visible && accepted);
    immersive = next.active;
  });
  link.subscribe(() => { if (visible && !link.state.visible) accepted = immersive; visible = link.state.visible; });
  link.support.ar = true;
  assert.equal(await link.start(), true);
  session.visibilityState = 'visible-blurred'; session.dispatchEvent(new Event('visibilitychange'));
  assert.ok(immersive); assert.deepEqual(released, [true]);
  session.visibilityState = 'visible'; session.dispatchEvent(new Event('visibilitychange')); accepted = false;
  session.dispatchEvent(new Event('end'));
  assert.ok(accepted); assert.equal(immersive, false); assert.deepEqual(released, [true, true]);
});
