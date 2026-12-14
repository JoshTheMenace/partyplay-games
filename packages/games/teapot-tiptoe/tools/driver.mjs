/**
 * Browser drivers shared by the QA flow and the demo recorder (run under `node --import tsx`: the routes are the game's own).
 * A seeker who plays the stand-in headset the way a seated person would (turn the head toward something, point, pinch, pull
 * the house past) and a phone whose stick is dragged with a real pointer, relative to its camera.
 * They read the pages' own read-only peeks (`__teapotTiptoe`, `__teapotTiptoePhone`, `__partyXrStandIn`); nothing here
 * reaches into the server. Both move a little every frame: call `tick()` on each, then let a frame pass.
 */
import { standIn } from '../../../party-xr/tools/room.mjs';
import { HOUSES, route } from '../src/houses.ts';
import { TALL, readMice as mice, readProps as props } from '../src/model.ts';

/** The seeker's view as suspects: what is in it, with how tall each stands. */
export const readProps = flat => props(flat).map(prop => ({ ...prop, tall: TALL.prop }));
export const readMice = flat => mice(flat).map(mouse => ({ ...mouse, tall: TALL.mouse }));

export class Seeker {
  /**
   * What the wearer attends to, eased toward a little each frame. `gaze`: a point of the house, a button's name, or null to
   * hold the head still. `hand`: the same, or a spot on the screen `[x, y]`, or null for a hand in the lap. `head`: where
   * the head is in the room (metres; seated is about 1.15 up).
   */
  gaze = [0, 0, -1.2]; hand = null; head = [0, 1.15, 0]; seen = null; follow = null;
  /** `frame(n)` lets n frames pass, ticking every driver. `drawn(n)` waits until the stand-in has drawn n more times: the same thing on a stepped clock, a wait of its own on a real one, where a busy machine draws a frame or two a second. */
  constructor(page, frame, drawn = frame) { this.page = page; this.frame = frame; this.drawn = drawn; }
  async tick() {
    // Follow a running mouse only as long as it is in the glasses' public view.
    if (this.follow !== null) {
      const target = readMice(this.view?.mice ?? []).find(m => m.id === this.follow);
      if (target) this.hand = this.gaze = [target.x, target.tall / 2, target.z];
      else this.follow = null;
    }
    this.seen = await this.page.evaluate(({ gaze, hand, head }) => {
      const game = window.__teapotTiptoe, head0 = window.__partyXrStandIn; if (!game || !head0) return null;
      const mix = (a, b, k) => a + (b - a) * k, at = head0.position.map((value, i) => mix(value, head[i], .1)); head0.lean(...at);
      // Before the house is put down there is nothing to look at but the floor ahead.
      if (gaze && (game.placed || typeof gaze !== 'string')) { const [x, y, z] = game.placed ? game.at(gaze) : gaze, dx = x - at[0], dy = y - at[1], dz = z - at[2], yaw = Math.atan2(-dx, -dz); head0.look(head0.yaw + Math.atan2(Math.sin(yaw - head0.yaw), Math.cos(yaw - head0.yaw)) * .14, mix(head0.pitch, Math.atan2(dy, Math.hypot(dx, dz)), .14)); }
      const to = !hand ? null : typeof hand === 'string' ? game.button(hand) : hand.length === 3 ? game.project(hand) : hand, was = window.__teapotHand; window.__teapotHand = to && (was ? [mix(was[0], to[0], .35), mix(was[1], to[1], .35)] : to);
      if (window.__teapotHand) head0.aim(...window.__teapotHand); else head0.aim(null);
      return { placed: game.placed, view: game.view, hold: game.hold, aimed: game.aimed, dwell: game.dwell, tune: game.tune };
    }, { gaze: this.gaze, hand: this.hand, head: this.head }).catch(error => { this.error = String(error).split('\n')[0]; return null; });
    return this.seen;
  }
  get view() { return this.seen?.view ?? null; }
  /** A pinch held until the stand-in has drawn it, so a page drawing slowly still sees both edges. */
  async pinch(frames = 3) { await standIn(this.page, 'press'); try { await this.drawn(frames); } finally { await standIn(this.page, 'release'); } await this.drawn(2); }
  /** Look at one of the in-world buttons (or keep the eyes on `look`), point at it and pinch. */
  async press(name, look = name) { this.hand = name; this.gaze = look; for (let i = 0; i < 4; i++) { await this.frame(4); await this.drawn(1); } await standIn(this.page, 'tap'); await this.drawn(3); await this.frame(); this.hand = null; }
  /** Look and point at a suspect; pinch once its ring is lit. Says whether the pinch was made. */
  async poke(suspect, patience = 36) {
    const moving = suspect.slot !== undefined;
    if (moving) this.follow = suspect.id;
    this.gaze = this.hand = [suspect.x, (suspect.y ?? 0) + suspect.tall / 2, suspect.z];
    let lit = 0;
    try {
      for (let i = 0; i < patience && lit < 3; i++) {
        await this.drawn(1); if (!moving) await this.frame();
        if (moving && this.follow === null) break;
        lit = this.seen?.aimed === suspect.id ? lit + 1 : 0;
      }
      if (lit >= 3) await this.pinch();
      return lit >= 3;
    } finally { this.hand = this.follow = null; }
  }
  /** Pinch the floor at a point of the house `[x, z]` and pull it to a place on the screen: the house slides under the hand. Gives up if a ringed suspect is in the way (that pinch would be a poke). */
  async drag(from, to, frames = 30) {
    this.hand = [from[0], 0, from[1]]; await this.frame(10); await this.drawn(2); await this.frame(); if (this.seen?.aimed != null) { this.hand = null; return false; }
    const start = await this.page.evaluate(point => window.__teapotTiptoe.project(point), this.hand), gaze = this.gaze; this.hand = start; this.gaze = null;
    await standIn(this.page, 'press');
    try { await this.drawn(1); for (let i = 1; i <= frames; i++) { const k = (1 - Math.cos(i / frames * Math.PI)) / 2; this.hand = [start[0] + (to[0] - start[0]) * k, start[1] + (to[1] - start[1]) * k]; await this.frame(); } await this.drawn(3); } finally { await standIn(this.page, 'release'); }
    await this.drawn(2); this.hand = null; this.gaze = gaze; return true;
  }
}

export class Phone {
  /** Floor points still to run through, how hard the stick is pushed (1 runs and raises dust; .6 tiptoes), and the house this turn is played in. */
  path = []; pace = 1; seen = null; held = false; house = HOUSES[0];
  constructor(page, name) { this.page = page; this.name = name; }
  get mouse() { return this.seen?.mouse ?? null; }
  get me() { return this.seen?.me ?? null; }
  get arrived() { return !this.path.length; }
  /** Head for a spot on the floor by the game's own route through the doorways (a ghost floats straight there, through the walls). */
  go(x, z, pace = 1) { const at = this.mouse; this.path = !at ? [] : at.caught ? [[x, z]] : route(this.house, at.x, at.z, x, z); this.pace = pace; }
  stop() { this.path = []; }
  async tick() {
    this.seen = await this.page.evaluate(() => {
      const phone = window.__teapotTiptoePhone, pad = document.querySelector('.kp-steer-pad')?.getBoundingClientRect(), view = document.querySelector('.tt-view')?.getBoundingClientRect();
      return phone ? { mouse: phone.mouse, me: phone.me, mice: phone.mice, crumbs: phone.crumbs, props: phone.props, yaw: phone.yaw, flat: phone.flat, level: document.querySelector('.tt-phone')?.dataset.level ?? null, pad: pad ? [pad.x, pad.y, pad.width, pad.height] : null, view: view ? [view.x, view.y, view.width, view.height] : null } : null;
    }).catch(() => null);
    const at = this.mouse; if (!at) return this.stick(0, 0);
    while (this.path.length && Math.hypot(this.path[0][0] - at.x, this.path[0][1] - at.z) < (this.path.length > 1 ? .07 : .025)) this.path.shift();
    if (!this.path.length) return this.stick(0, 0);
    // The stick is relative to the camera: turn the wanted push in the house into the push on the screen.
    const [x, z] = this.path[0], far = Math.hypot(x - at.x, z - at.z), hx = (x - at.x) / far * this.pace, hz = (z - at.z) / far * this.pace, yaw = this.seen.flat ? 0 : this.seen.yaw, cos = Math.cos(yaw), sin = Math.sin(yaw);
    await this.stick(hx * cos - hz * sin, hx * sin + hz * cos);
  }
  /** Drag the stick: x right, y down the screen, each −1…1. `0, 0` lets go. */
  async stick(x, y) {
    const pad = this.seen?.pad;
    if (!pad || !x && !y) { if (this.held) await this.page.mouse.up(); this.held = false; return; }
    const cx = pad[0] + pad[2] / 2, cy = pad[1] + pad[3] / 2, reach = (Math.min(pad[2], pad[3]) - 56) / 2;
    if (!this.held) { await this.page.mouse.move(cx, cy); await this.page.mouse.down(); this.held = true; }
    await this.page.mouse.move(cx + x * reach, cy + y * reach);
  }
  /** Drag across the 3D view to turn the camera (the stick is let go first: one pointer). `frame(n)` lets frames pass. */
  async swing(dx, dy, frame, frames = 20) {
    const view = this.seen?.view; if (!view) return; this.stop(); await this.stick(0, 0);
    const x = view[0] + view[2] * .5, y = view[1] + view[3] * .45; await this.page.mouse.move(x, y); await this.page.mouse.down();
    try { for (let i = 1; i <= frames; i++) { await this.page.mouse.move(x + dx * i / frames, y + dy * i / frames); await frame(); } } finally { await this.page.mouse.up(); }
  }
  /** Tap one of the phone's buttons (the stick is let go first: one pointer). */
  async tap(label) { if (this.held) { await this.page.mouse.up(); this.held = false; } return tap(this.page, label); }
}
/** Tap a button by its label, or failing that the start of it, with a real pointer and no waiting on animation frames. False when it is absent or disabled. */
export async function tap(page, label) {
  const at = await page.evaluate(text => {
    const buttons = [...document.querySelectorAll('button')].filter(node => !node.disabled && node.getClientRects().length);
    const button = buttons.find(node => node.textContent.trim() === text) ?? buttons.find(node => node.textContent.trim().startsWith(text));
    if (!button) return null;
    button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const box = button.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  }, label).catch(() => null);
  if (at) await page.mouse.click(...at); return !!at;
}
