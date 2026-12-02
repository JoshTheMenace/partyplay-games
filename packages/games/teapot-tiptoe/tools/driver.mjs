/**
 * Browser drivers shared by the QA flow and the demo recorder: a seeker that plays the stand-in headset the way a person
 * would (stand somewhere, stare at a spot, point and pinch) and a phone whose stick is dragged with a real pointer.
 * They read the pages' own read-only peeks (`__teapotTiptoe`, `__teapotTiptoePhone`, `__partyXrStandIn`); nothing here
 * reaches into the server or sees more than its page was sent.
 */
import { sleep, standIn } from '../../../party-xr/tools/room.mjs';

export const readProps = flat => Array.from({ length: flat.length / 5 }, (_, i) => ({ id: flat[i * 5], kind: flat[i * 5 + 1], x: flat[i * 5 + 2] / 1000, z: flat[i * 5 + 3] / 1000, tall: .09 }));
export const readMice = flat => Array.from({ length: flat.length / 6 }, (_, i) => ({ id: flat[i * 6], slot: flat[i * 6 + 1], x: flat[i * 6 + 2] / 1000, z: flat[i * 6 + 3] / 1000, exposed: !!(flat[i * 6 + 5] & 1), caught: !!(flat[i * 6 + 5] & 4), tall: .055 }));

export class Seeker {
  /** Head position in the parlour's own frame (metres; the floor is y 0, north is −z). */
  head = [0, 1.15, 1.4];
  constructor(page) { this.page = page; this.seen = false; }
  view = () => this.page.evaluate(() => window.__teapotTiptoe?.view ?? null);
  placed = () => this.page.evaluate(() => !!window.__teapotTiptoe?.placed);
  /** Wait until the seeker's view satisfies a test; returns it, or null once the scene has gone (the platform's results are up). */
  async until(test, timeout = 180000) { for (const end = Date.now() + timeout; ;) { const view = await this.view(); if (view) this.seen = true; if (view && test(view)) return view; if (this.seen && !view) return null; if (Date.now() > end) throw new Error(`Timed out waiting on the seeker's view (${view?.phase}/${view?.sub}).`); await sleep(150); } }
  /** Let the stand-in draw a couple of frames so its camera has caught up with the last look or lean. */
  /** Gives up quietly when the scene has gone (the turn ended under it) or the page is too busy to draw. */
  async settle(frames = 2) { const from = await this.page.evaluate(() => window.__partyXrHeadset?.frames ?? 0); await this.page.waitForFunction(n => !window.__partyXrHeadset || window.__partyXrHeadset.frames >= n, from + frames, { timeout: 10000 }).catch(() => {}); }
  /** A parlour-frame point in the stand-in's tracking space. */
  async toRig([x, y, z]) { const [sx, sy, sz, yaw] = await this.page.evaluate(() => window.__teapotTiptoe?.stage ?? [0, 0, 0, 0]); return [sx + x * Math.cos(yaw) + z * Math.sin(yaw), sy + y, sz - x * Math.sin(yaw) + z * Math.cos(yaw)]; }
  /** Put the head at a parlour-frame point. */
  async stand(point) { this.head = point; const [x, y, z] = await this.toRig(point); await standIn(this.page, 'lean', x, Math.max(.3, y), z); }
  /** Turn the head to look straight at a parlour-frame point. */
  async stare([x, y, z]) {
    const [hx, hy, hz] = await this.toRig(this.head), [tx, ty, tz] = await this.toRig([x, y, z]), dx = tx - hx, dy = ty - hy, dz = tz - hz;
    await standIn(this.page, 'look', Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  }
  /** Glide the head and the gaze over `ms`, a step every 60 ms, as a person would move. */
  async glide(to, at, ms, from = this.head, was = at) {
    for (let t = 60; t <= ms; t += 60) { const k = (1 - Math.cos(Math.min(1, t / ms) * Math.PI)) / 2, mix = (a, b) => a.map((value, i) => value + (b[i] - value) * k); await this.stand(mix(from, to)); await this.stare(mix(was, at)); await sleep(60); }
    await this.stand(to); await this.stare(at);
  }
  pinch = () => standIn(this.page, 'tap');
  /** Point the hand ray at one of the in-world buttons and pinch it. */
  async press(name) { await this.settle(); const [x, y] = await this.page.evaluate(button => window.__teapotTiptoe.button(button), name); await standIn(this.page, 'aim', x, y); await this.settle(3); await this.pinch(); await this.settle(); await standIn(this.page, 'aim', null); }
  /** Look at a suspect, point at it and pinch. The gaze goes with the hand, so this also puts the light on it. */
  async poke(suspect, linger = 250) {
    await this.stare([suspect.x, suspect.tall / 2, suspect.z]); await this.settle(); const at = await this.page.evaluate(point => window.__teapotTiptoe?.project(point) ?? null, [suspect.x, suspect.tall / 2, suspect.z]); if (!at) return; const [x, y] = at;
    await standIn(this.page, 'aim', x, y); await this.settle(3); await sleep(linger); await this.pinch(); await this.settle(2); await standIn(this.page, 'aim', null);
  }
}

export class Phone {
  constructor(page, name) { this.page = page; this.name = name; this.held = false; }
  mouse = () => this.page.evaluate(() => window.__teapotTiptoePhone?.mouse ?? null);
  me = () => this.page.evaluate(() => window.__teapotTiptoePhone?.me ?? null);
  level = () => this.page.evaluate(() => document.querySelector('.tt-phone')?.dataset.level ?? null);
  /** Drag the stick: x right, y down (south on the map), each −1…1. `0, 0` lets go. */
  async stick(x, y) {
    const pad = this.page.locator('.kp-steer-pad'), box = await pad.count() ? await pad.boundingBox({ timeout: 3000 }).catch(() => null) : null;
    // No pad on screen (caught, or between turns): just make sure nothing is held.
    if (!box) { if (this.held) await this.page.mouse.up(); this.held = false; return; }
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2, reach = (Math.min(box.width, box.height) - 56) / 2;
    if (!x && !y) { if (this.held) await this.page.mouse.up(); this.held = false; return; }
    if (!this.held) { await this.page.mouse.move(cx, cy); await this.page.mouse.down(); this.held = true; }
    await this.page.mouse.move(cx + x * reach, cy + y * reach);
  }
  /** Scurry to a spot on the floor and let go. Stops early if the way is blocked. */
  async runTo(x, z, timeout = 9000) {
    let last = null, stuck = 0;
    for (const end = Date.now() + timeout; Date.now() < end;) {
      const at = await this.mouse(); if (!at) break;
      const dx = x - at.x, dz = z - at.z, far = Math.hypot(dx, dz); if (far < .03) break;
      stuck = last && Math.hypot(at.x - last.x, at.z - last.z) < .002 ? stuck + 1 : 0; if (stuck > 12) break; last = at;
      await this.stick(dx / far, dz / far); await sleep(90);
    }
    await this.stick(0, 0);
  }
  button = pattern => this.page.getByRole('button', { name: pattern }).first();
  async disguise(on = true) { const button = this.button(on ? /^Disguise$/ : /^Drop the/); if (await button.count() && await button.isEnabled()) { await button.click(); return true; } return false; }
  async squeak() { const button = this.button(/^Squeak \+/); if (await button.count() && await button.isEnabled()) { await button.click(); return true; } return false; }
}
