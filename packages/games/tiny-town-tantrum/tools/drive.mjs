/**
 * Drives Tiny Town Tantrum's seats in a real room, for QA and the demo. Run with `node --import tsx` (it borrows the
 * computer driver's brain from src/bot.ts to steer a phone the way a competent person would).
 *
 * The giant: `window.__tttGiant` on a stand-in headset page turns the scripted giant on, or lines up exact moves
 * (see `Move` in src/hands.ts). Its hands and head travel the same path a real headset's do: a stamped pose, judged on
 * the server. The Start button is pressed like any in-world button: aim the stand-in's ray at it and pinch.
 *
 * A phone: reads `window.__tttPhone` (the public view and where the chase camera faces), asks the bot brain where to go,
 * and holds the mouse on the real stick in that direction, turned into the camera's frame. Boost and Wriggle are touches
 * on the real button. Nothing here reaches past the page's own controls.
 */
import { driveBot, newMind } from '../src/bot.ts';
import { DRIVE, HELD } from '../src/model.ts';
import { unpackPose } from '../../../party-xr/src/pose.ts';

export const sleep = ms => new Promise(done => setTimeout(done, ms));
/** Wait at least `ms` and at least one rendered frame of the page. */
export const frames = page => ms => page.evaluate(wanted => new Promise(done => { const end = performance.now() + wanted, tick = () => performance.now() >= end ? done() : requestAnimationFrame(tick); requestAnimationFrame(tick); }), ms);
export const giant = (page, method, ...args) => page.evaluate(([name, values]) => window.__tttGiant?.[name](...values), [method, args]);
const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
/** Aim at one of the wearer's in-world buttons (`start`, `move`, `higher`, `lower`, `again`) and pinch it. */
export async function pinch(page, name, wait = frames(page), tries = 60) {
  for (let attempt = 0; attempt < tries; attempt++) {
    const at = await page.evaluate(key => window.__tttGiant?.targets[key] ?? null, name);
    if (at) { await standIn(page, 'aim', at[0], at[1]); await wait(260); await standIn(page, 'tap'); await wait(200); await standIn(page, 'aim', null); return; }
    await wait(150);
  }
  throw new Error(`The in-world button "${name}" never appeared.`);
}
/** What the TV says: phase, turn, clock and the standings. */
export const tvState = page => page.evaluate(() => { const hud = document.querySelector('.ttt-hud'); return hud ? { phase: hud.getAttribute('data-phase'), turn: Number(hud.getAttribute('data-turn')), clock: hud.querySelector('.ttt-clock')?.textContent ?? null, scores: [...hud.querySelectorAll('.ttt-scores li')].map(row => row.textContent), news: hud.querySelector('.ttt-news p')?.textContent ?? null } : null; });

/** One phone, steered through its own stick. Call `step()` several times a second while a turn is live. */
export class PhoneDriver {
  constructor(page, seed = 1) { this.page = page; this.seed = seed >>> 0 || 1; this.mind = newMind(this.random); this.down = false; this.lastPress = 0; this.log = { seen: 0, moved: 0, stickSamples: 0, stickMm: 0, pickups: 0, boosts: 0, wriggles: 0, states: new Set() }; }
  stats() { return { ...this.log, states: [...this.log.states] }; }
  random = () => { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; };
  async release() { if (this.down) { this.down = false; await this.page.mouse.up().catch(() => {}); } }
  /** `fearless` ignores the hands; `freeze` lets go of the stick (a driver who stops to look up); `wriggle: false` goes limp when caught. `nowMs` is any steady clock. */
  async step(nowMs, { fearless = false, freeze = false, wriggle = true } = {}) {
    const seen = await this.page.evaluate(() => {
      const hook = window.__tttPhone, pad = document.querySelector('.ttt-controls .kp-steer-pad');
      if (!hook || !pad || pad.disabled) return null;
      const box = pad.getBoundingClientRect(), knob = pad.querySelector('.kp-steer-knob')?.getBoundingClientRect();
      const x = box.x + box.width / 2, y = box.y + box.height / 2, button = document.querySelector('.ttt-boost')?.getBoundingClientRect();
      return { id: hook.id, yaw: hook.yaw, view: hook.view, pad: { x, y, r: (Math.min(box.width, box.height) - 56) / 2 },
        steering: !!knob && Math.hypot(knob.x + knob.width / 2 - x, knob.y + knob.height / 2 - y) > 2,
        button: button ? { x: button.x + button.width / 2, y: button.y + button.height / 2 } : null };
    });
    if (!seen || seen.view.phase !== 'live') { await this.release(); return null; }
    const { view, yaw, pad } = seen, me = view.drivers.indexOf(seen.id), wire = view.cars[me]; if (!wire) { await this.release(); return null; }
    const car = { x: wire[0] / 1000, z: wire[1] / 1000, state: wire[4], cargo: !!(wire[5] & 1) }, pose = view.pose && !fearless ? unpackPose(view.pose) : null;
    const mm = this.was && this.turn === view.turn ? Math.round(Math.hypot(car.x - this.was.x, car.z - this.was.z) * 1000) : 0;
    if (mm > 2) this.log.moved++;
    // A thrown, jostled or respawning car can move with no driver input. Require the phone's knob to deflect.
    if (this.down && seen.steering && this.was?.state === DRIVE && car.state === DRIVE) {
      this.log.stickSamples++; this.log.stickMm += mm;
    }
    if (car.cargo && !this.was?.cargo) this.log.pickups++;
    this.was = car; this.turn = view.turn; this.log.seen++; this.log.states.add(car.state);
    const want = driveBot(this.mind, car, { flat: view.flat, stock: view.stock.map(full => full ? 0 : 1), palms: [pose?.palms?.left ?? null, pose?.palms?.right ?? null], others: [] }, nowMs, this.random);
    // Held in the giant's fingers: mash the button. Stared at, or when the brain says so: boost.
    if (car.state === HELD ? wriggle && nowMs - this.lastPress > 160 : car.state === DRIVE && !wire[6] && (want.boost || wire[5] & 8) && !freeze && nowMs - this.lastPress > 600) {
      // A thumb on the button: a touch, with the other thumb lifted off the stick for a moment (a key press would leave a keyboard focus ring on the page).
      this.lastPress = nowMs; this.log[car.state === HELD ? 'wriggles' : 'boosts']++; await this.release();
      if (seen.button) await this.page.touchscreen.tap(seen.button.x, seen.button.y).catch(() => this.page.keyboard.press('Space').catch(() => {})); else await this.page.keyboard.press('Space').catch(() => {});
    }
    if (car.state !== DRIVE || freeze || !want.x && !want.z) { await this.release(); return car; }
    // Town axes into the stick's: the stick steers the way the camera faces.
    const cos = Math.cos(yaw), sin = Math.sin(yaw), sx = cos * want.x - sin * want.z, sy = sin * want.x + cos * want.z;
    await this.page.mouse.move(pad.x + sx * pad.r * .96, pad.y + sy * pad.r * .96); if (!this.down) { this.down = true; await this.page.mouse.down(); }
    return car;
  }
}
