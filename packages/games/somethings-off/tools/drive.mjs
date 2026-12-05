/**
 * Helpers for scripts that drive a Something's Off room in a browser (tools/qa-room.mjs in real time, tools/demo.mjs on the
 * recorder's stepped clock): read what a screen was sent, move the stand-in headset the way a head and a hand move, and tap
 * a phone's 3D view where that phone drew a thing.
 */
import { createRequire } from 'node:module';
import { PLACES } from '../src/model.ts';

export const sleep = ms => new Promise(done => setTimeout(done, ms));
/** What a scene page was sent: `{ role, view, secret }`, or null before its first snapshot. Every screen of this game is a scene page. */
export const sent = page => page.evaluate(() => { const so = window.__so; return so?.view ? { role: so.role, view: so.view, secret: so.secret } : null; }).catch(() => null);
export const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
/** Where a head at the wearer's spot turns to face a slot. */
export const bearing = slot => { const [x, y, z] = PLACES[slot].p; return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y + .1 - 1.6, Math.hypot(x, z)) }; };
const smooth = k => k * k * (3 - 2 * k);

/** The stand-in headset as a person: eased head turns, the ray brought onto a thing, a pinch. `step` advances one frame. */
export class Wearer {
  yaw = 0; pitch = 0; aim = null;
  constructor(page, step) { this.page = page; this.step = step; }
  async look(yaw, pitch, frames = 24) {
    const fromYaw = this.yaw, fromPitch = this.pitch;
    for (let i = 1; i <= frames; i++) { const k = smooth(i / frames); this.yaw = fromYaw + (yaw - fromYaw) * k; this.pitch = fromPitch + (pitch - fromPitch) * k; await standIn(this.page, 'look', this.yaw, this.pitch); await this.step(); }
  }
  /** Turn most of the way toward a slot (people point with a hand, not a nose), then bring the ray onto it. True once the game says it is under the ray. */
  async pointAt(slot, frames = 22) {
    const to = bearing(slot); await this.look(to.yaw * .8, to.pitch * .6, frames);
    for (let i = 1; i <= 10; i++) {
      const spot = await this.page.evaluate(wanted => window.__soWearer?.spot(wanted) ?? null, slot);
      if (spot) { const from = this.aim ?? [0, 0], k = smooth(i / 10); this.aim = [from[0] + (spot[0] - from[0]) * k, from[1] + (spot[1] - from[1]) * k]; await standIn(this.page, 'aim', ...this.aim); }
      await this.step();
    }
    await this.step(); return (await this.page.evaluate(() => window.__soWearer?.hover ?? -1)) === slot;
  }
  /** A short pinch, and a few frames for it to be seen. */
  async pinch(frames = 4) { await standIn(this.page, 'tap'); for (let i = 0; i < frames; i++) await this.step(); }
  /** Hand down: the ray follows the head again. */
  async rest() { this.aim = null; await standIn(this.page, 'aim', null); }
  /** Pinch the in-world Start button. False when it never came up. */
  async start(tries = 40) {
    for (let i = 0; i < tries; i++) {
      const spot = await this.page.evaluate(() => window.__soWearer?.start() ?? null);
      if (spot) { await standIn(this.page, 'aim', spot[0], spot[1]); await this.step(); await this.step(); await this.pinch(); await this.rest(); return true; }
      await this.step();
    }
    return false;
  }
}
/** Tap a thing in a phone's 3D view, where that phone has drawn it. */
export async function tapSlot(page, slot) {
  const at = await page.evaluate(wanted => { const so = window.__so, box = document.querySelector('.so-touch')?.getBoundingClientRect(); return so && box ? [box.left + so.store.screen[wanted * 2], box.top + so.store.screen[wanted * 2 + 1]] : null; }, slot);
  if (!at) throw new Error('This phone has no cabinet to tap.'); await page.mouse.click(at[0], at[1]);
}
/** Press an enabled button by the start of its text, with a pointer event and no waiting on animation frames. False when there is none. */
export async function press(page, text) {
  const at = await page.evaluate(wanted => { const found = [...document.querySelectorAll('button')].find(node => node.textContent.trim().startsWith(wanted) && !node.disabled); if (!found) return null; const box = found.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; }, text);
  if (!at) return false; await page.mouse.click(at[0], at[1]); return true;
}
/**
 * A person with no browser: joins the room over a socket, says ready, and can send an action. Used for whoever wears the
 * glasses in the demo (their phone is in their pocket), so both phones on screen are meddling.
 */
export class Puppet {
  id = null; view = null; roundId = null; lobbyId = null; actions = 0;
  constructor(base, code, name) {
    const { WebSocket } = createRequire(import.meta.url)('ws'); this.name = name; this.socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`); this.socket.on('error', () => {});
    this.joined = new Promise((done, fail) => {
      this.socket.on('open', () => this.send('room.join', { code, name })); this.socket.on('close', () => fail(new Error(`${name} was dropped`)));
      this.socket.on('message', data => {
        const packet = JSON.parse(data.toString());
        if (packet.type === 'room.welcome') { this.id = packet.playerId; this.lobbyId = packet.room?.lobbyId ?? this.lobbyId; done(this); }
        else if (packet.type === 'room.state') this.lobbyId = packet.room.lobbyId ?? this.lobbyId;
        else if (packet.type === 'round.prepare') { this.roundId = packet.roundId; this.send('round.ready', { roundId: packet.roundId }); }
        else if (packet.type === 'game.snapshot') this.view = { ...this.view, ...packet.publicView };
      });
    });
  }
  send(type, payload = {}) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  ready() { this.send('room.ready', { ready: true, lobbyId: this.lobbyId }); }
  act(payload) { if (this.roundId) this.send('game.action', { roundId: this.roundId, actionId: String(++this.actions), retireThrough: this.actions - 1, payload }); }
  close() { this.socket.close(); }
}
