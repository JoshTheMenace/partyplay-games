/**
 * The stand-in headset: any ordinary screen playing the wearer's seat, so a game can be tried, tested and filmed with no
 * glasses. It produces the same `XrInput` as a session, from a mouse, a finger, keys or the device's orientation sensor.
 *
 *   Mouse     move = aim the pointing ray (the "hand") · left button = pinch (hold to drag) · right-drag = look
 *   Touch     one finger = aim and pinch · two fingers = look · tilting the phone looks too, where the browser allows it
 *   Keys      arrows = look · W A S D = lean and step · R / F = stand taller / duck · Space or Enter = pinch
 *
 * Scripts (QA drivers, the demo recorder) drive it through `window.__partyXrStandIn`.
 */
import { Euler, Quaternion, Vector3 } from 'three';
import type { ResourceScope } from '../../party-runtime/src/resources';
import { add, multiplyQuat, normalize, quatFromYawPitch, rotate, scale, type Quat, type Vec3 } from './pose';
import type { XrInput } from './input';

export type StandInApi = {
  /** Head heading and elevation in radians (yaw: positive turns left; pitch: positive looks up). */
  look(yaw: number, pitch: number): void;
  /** Head position in the tracking space, metres: x right, y height above the floor, z back. */
  lean(x: number, y: number, z: number): void;
  /** Point the ray through a spot on the view (−1…1, y up), or `null` for head gaze. */
  aim(x: number | null, y?: number): void;
  press(): void; release(): void;
  /** A short pinch: down now, up on the next frame. */
  tap(): void;
  readonly yaw: number; readonly pitch: number; readonly position: Vec3;
};
declare global { interface Window { __partyXrStandIn?: StandInApi } }
const HAND_REACH = .45, LOOK_RATE = 1.6, STEP_RATE = 1.2, clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export class StandInInput {
  yaw = 0; pitch = 0; position: Vec3 = [0, 1.6, 0];
  private pointer: { x: number; y: number } | null = null;
  private select = false; private tapped = false; private was = false; private selects = 0; private cancelled = false;
  private keys = new Set<string>();
  private touches = new Map<number, { x: number; y: number }>();
  private look: { id: number; x: number; y: number } | null = null;
  private pending: ReturnType<typeof setTimeout> | null = null;
  private sensor: Quat | null = null;
  readonly api: StandInApi;
  constructor(private canvas: HTMLCanvasElement, scope: ResourceScope) {
    // Anchor tilt to the device's first reading. A phone lying flat need not look straight at the floor,
    // and a manual look or game camera cut defines the new centre without fighting the sensor.
    let origin: Quaternion | null = null;
    const recenter = () => { origin = null; this.sensor = null; };
    this.api = { look: (yaw, pitch) => { recenter(); this.yaw = yaw; this.pitch = clamp(pitch, -1.48, 1.48); }, lean: (x, y, z) => { this.position = [x, y, z]; }, aim: (x, y = 0) => { this.pointer = x === null ? null : { x, y }; }, press: () => { this.select = true; }, release: () => { this.select = false; }, tap: () => { this.tapped = true; } } as StandInApi;
    Object.defineProperties(this.api, { yaw: { get: () => this.yaw }, pitch: { get: () => this.pitch }, position: { get: () => this.position } });
    const spot = (event: PointerEvent) => { const box = canvas.getBoundingClientRect(); return { x: (event.clientX - box.left) / box.width * 2 - 1, y: 1 - (event.clientY - box.top) / box.height * 2 }; };
    const drag = (event: PointerEvent) => { if (!this.look) return; this.yaw += (event.clientX - this.look.x) * .005; this.pitch = clamp(this.pitch + (event.clientY - this.look.y) * .005, -1.48, 1.48); this.look.x = event.clientX; this.look.y = event.clientY; };
    const settle = () => { if (this.pending) clearTimeout(this.pending); this.pending = null; };
    scope.listen(canvas, 'pointerdown', raw => {
      const event = raw as PointerEvent; canvas.setPointerCapture?.(event.pointerId);
      // iOS hands out the orientation sensor only from a gesture.
      const ask = (globalThis.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)?.requestPermission; if (ask) void ask.call(DeviceOrientationEvent).catch(() => {});
      if (event.pointerType === 'mouse') { if (event.button === 0) { this.pointer = spot(event); this.select = this.tapped = true; } else this.look = { id: event.pointerId, x: event.clientX, y: event.clientY }; return; }
      this.touches.set(event.pointerId, spot(event));
      if (this.touches.size === 1) { this.pointer = spot(event); settle(); this.pending = setTimeout(() => { this.pending = null; this.select = this.tapped = true; }, 90); }
      // A second finger turns the gesture into a look; the pinch that never started is dropped.
      else { settle(); this.cancelled = this.was; this.select = this.tapped = false; this.look = { id: event.pointerId, x: event.clientX, y: event.clientY }; }
    });
    scope.listen(canvas, 'pointermove', raw => {
      const event = raw as PointerEvent;
      if (this.look?.id === event.pointerId) drag(event);
      else if (event.pointerType === 'mouse' ? !this.look : this.touches.size === 1 && this.touches.has(event.pointerId)) this.pointer = spot(event);
    });
    const lift = (raw: Event) => {
      const event = raw as PointerEvent;
      if (this.look?.id === event.pointerId) this.look = null;
      if (event.type !== 'pointerup' && (this.select || this.touches.has(event.pointerId))) { this.tapped = false; this.cancelled = this.was; }
      if (event.pointerType === 'mouse') { if (event.button === 0 || event.type !== 'pointerup') this.select = false; return; }
      // A finger lifted before the pinch began was a quick tap.
      if (this.pending && this.touches.size === 1) { settle(); if (event.type === 'pointerup') this.tapped = true; }
      this.touches.delete(event.pointerId); if (!this.touches.size) { this.select = false; this.look = null; }
    };
    scope.listen(canvas, 'pointerup', lift); scope.listen(canvas, 'pointercancel', lift); scope.listen(canvas, 'lostpointercapture', lift);
    scope.listen(canvas, 'pointerleave', raw => { if ((raw as PointerEvent).pointerType === 'mouse' && !this.select) this.pointer = null; });
    scope.listen(canvas, 'contextmenu', event => event.preventDefault());
    const key = (down: boolean) => (raw: Event) => {
      const event = raw as KeyboardEvent, code = event.code;
      if (!/^(Arrow(Left|Right|Up|Down)|Key[WASDRF]|Space|Enter)$/.test(code)) return;
      if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY)$/.test(event.target.tagName) || event.metaKey || event.ctrlKey || event.altKey) {
        if (!down) { this.keys.delete(code); if (code === 'Space' || code === 'Enter') this.select = false; }
        return;
      }
      event.preventDefault();
      if (code === 'Space' || code === 'Enter') { if (!event.repeat) { this.select = down; if (down) this.tapped = true; } } else if (down) this.keys.add(code); else this.keys.delete(code);
    };
    scope.listen(window, 'keydown', key(true)); scope.listen(window, 'keyup', key(false));
    const reset = () => { this.keys.clear(); this.cancelled = this.was; this.select = this.tapped = false; this.look = null; this.touches.clear(); settle(); };
    scope.listen(window, 'blur', reset); scope.listen(window, 'orientationchange', () => { reset(); recenter(); });
    scope.listen(document, 'visibilitychange', () => { if (document.hidden) reset(); });
    // Tilt to look on a handheld. Browsers deliver this only on https; without it, two fingers look.
    const euler = new Euler(), tilt = new Quaternion(), flat = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), turn = new Quaternion(), up = new Vector3(0, 0, 1);
    scope.listen(window, 'deviceorientation', raw => {
      const event = raw as DeviceOrientationEvent;
      if (event.alpha === null || event.beta === null || event.gamma === null || !matchMedia('(pointer: coarse)').matches) return;
      const rad = Math.PI / 180, screenAngle = (screen.orientation?.angle ?? 0) * rad;
      euler.set(event.beta * rad, event.alpha * rad, -event.gamma * rad, 'YXZ');
      tilt.setFromEuler(euler).multiply(flat).multiply(turn.setFromAxisAngle(up, -screenAngle));
      origin ??= tilt.clone().invert();
      tilt.premultiply(origin);
      this.sensor = [tilt.x, tilt.y, tilt.z, tilt.w];
    });
    window.__partyXrStandIn = this.api;
    scope.defer(() => { settle(); if (window.__partyXrStandIn === this.api) delete window.__partyXrStandIn; });
  }
  /** One frame of input. `fovDeg` and `aspect` are the preview camera's, so the pointer ray passes through the cursor. */
  read(dtSeconds: number, fovDeg: number, aspect: number): XrInput {
    const held = (code: string) => this.keys.has(code) ? 1 : 0, dt = Math.min(dtSeconds, .1);
    this.yaw += (held('ArrowLeft') - held('ArrowRight')) * LOOK_RATE * dt; this.pitch = clamp(this.pitch + (held('ArrowUp') - held('ArrowDown')) * LOOK_RATE * dt, -1.48, 1.48);
    const step = rotate(quatFromYawPitch(this.yaw, 0), [(held('KeyD') - held('KeyA')) * STEP_RATE * dt, 0, (held('KeyS') - held('KeyW')) * STEP_RATE * dt]);
    this.position = [clamp(this.position[0] + step[0], -3, 3), clamp(this.position[1] + (held('KeyR') - held('KeyF')) * STEP_RATE * dt, .3, 2.2), clamp(this.position[2] + step[2], -3, 3)];
    // With a sensor, drags and arrows turn the whole view around the measured tilt.
    const aim = quatFromYawPitch(this.yaw, this.pitch), q = this.sensor ? multiplyQuat(aim, this.sensor) : aim, head = { p: this.position, q };
    const tan = Math.tan(fovDeg * Math.PI / 360), d = this.pointer ? rotate(q, normalize([this.pointer.x * tan * aspect, this.pointer.y * tan, -1])) : rotate(q, [0, 0, -1]);
    const select = this.select || this.tapped; this.tapped = false;
    if (select && !this.was) this.selects = this.selects + 1 & 255;
    const reach = add(head.p, scale(d, HAND_REACH));
    const input: XrInput = { mode: 'standin', worn: document.visibilityState === 'visible', head, ray: { o: head.p, d }, rayFrom: this.pointer ? 'pointer' : 'gaze', select, pressed: select && !this.was, released: !select && this.was, selects: this.selects, selectHand: this.pointer && select ? 'right' : null, hands: this.pointer ? { right: { tip: reach, pinch: reach, pinching: select, palm: add(head.p, scale(d, HAND_REACH - .08)), open: !select } } : {} };
    input.cancelled = input.released && this.cancelled;
    this.cancelled = false; this.was = select; return input;
  }
}
