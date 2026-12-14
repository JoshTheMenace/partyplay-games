/**
 * Helpers for scripts that drive a Bad Advice room in a browser (tools/qa-room.mjs in real time, tools/demo.mjs on the
 * recorder's stepped clock): read what a screen was sent, move the stand-in headset the way a head and a hand move, and
 * press a phone's controls.
 */
import { createRequire } from 'node:module';
import { KINDS, PREVIEW, cardPlace, optionTargets } from '../src/model.ts';

export const sleep = ms => new Promise(done => setTimeout(done, ms));
/** What a scene page was sent: `{ role, view, secret, shot }`, or null before its first snapshot. */
export const sent = page => page.evaluate(() => { const ba = window.__ba; return ba?.view ? { role: ba.role, view: ba.view, secret: ba.secret, shot: ba.shot } : null; }).catch(() => null);
export const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
/** Where a head at the wearer's spot turns to face a point of the workshop. */
export const bearing = ([x, y, z]) => ({ yaw: Math.atan2(-x, -z), pitch: Math.atan2(y - 1.6, Math.hypot(x, z)) });
/** Names of things a screen must not be sent before the game tells everyone: found anywhere in a public view. */
export function spoilers(view) {
  const found = [], walk = (value, path) => { if (!value || typeof value !== 'object') return; for (const [key, inner] of Object.entries(value)) { if (/^(liar|liars|answer|clues|partners|bluff|prediction|earned|votes|voters|told|plan)$/.test(key)) found.push(`${path}${key}`); walk(inner, `${path}${key}.`); } };
  walk({ ...view, reveal: undefined, result: view.stage === 'result' ? undefined : view.result }, ''); return found;
}
const smooth = k => k * k * (3 - 2 * k);

/** The stand-in headset as a person: eased head turns, the ray brought onto a thing or a card, a pinch that is held. `step` advances one frame. */
export class Wearer {
  yaw = 0; pitch = PREVIEW.pitch; aim = null; trace = null;
  constructor(page, step, fps = 30) { this.page = page; this.step = step; this.fps = fps; }
  async look(yaw, pitch, frames = 24) {
    frames = Math.max(1, Math.round(frames * this.fps / 30));
    const fromYaw = this.yaw, fromPitch = this.pitch;
    for (let i = 1; i <= frames; i++) { const k = smooth(i / frames); this.yaw = fromYaw + (yaw - fromYaw) * k; this.pitch = fromPitch + (pitch - fromPitch) * k; await standIn(this.page, 'look', this.yaw, this.pitch); await this.step(); }
  }
  /** Turn most of the way toward a point (people point with a hand, not a nose), then bring the ray onto where the game drew it. */
  async reach(at, method, index, frames = 20, settle = 10) {
    settle = Math.max(1, Math.round(settle * this.fps / 30));
    const to = bearing(at); await this.look(to.yaw * .8, to.pitch * .8, frames);
    let sampled = -1;
    for (let i = 1; i <= settle; i++) {
      const spot = await this.page.evaluate(([key, target]) => window.__baWearer?.[key](target), [method, index]);
      if (spot) {
        const from = this.aim ?? [0, 0], k = smooth(i / settle);
        this.aim = [from[0] + (spot[0] - from[0]) * k, from[1] + (spot[1] - from[1]) * k];
        sampled = await this.page.evaluate(aim => { window.__partyXrStandIn.aim(...aim); return window.__baWearer.frames; }, this.aim);
      }
      await this.step();
    }
    // Wait until the game has sampled this aim and drawn its hover. A RAF callback alone can precede that frame.
    for (let i = 0; i < 5; i++) {
      await this.step();
      this.trace = await this.page.evaluate(([key, target, rayFrame]) => {
        const hook = window.__baWearer, view = window.__ba?.view, hand = window.__partyXrStandIn;
        return { key, target, rayFrame, frame: hook?.frames, hover: hook?.hover, projected: hook?.[key](target),
          yaw: hand?.yaw, pitch: hand?.pitch, stage: view?.stage, phase: view?.phase, ms: view?.left };
      }, [method, index, sampled]);
      if (sampled < 0 || this.trace.frame > sampled) break;
    }
    return sampled >= 0 && this.trace.frame > sampled && this.trace.hover === index;
  }
  async pointAt(view, option, frames, settle) { return this.reach(optionTargets(KINDS[view.rig.kind], view.rig.options.length)[option].p, 'spot', option, frames, settle); }
  async pointCard(view, index, frames, settle) { return this.reach(cardPlace(view.advisers.length, index).p, 'card', index, frames, settle); }
  /** Pinch and hold until `done()` says so (or `frames` pass), then let go: the pinch is always released. */
  async hold(done, frames = 80) { let ok = false; try { await standIn(this.page, 'press'); for (let i = 0; i < frames && !ok; i++) { await this.step(); ok = !!(await done()); } } finally { await standIn(this.page, 'release'); await this.step(); } return ok; }
  /** A short pinch, and a few frames for it to be seen. */
  async pinch(frames = 4) { await standIn(this.page, 'tap'); for (let i = 0; i < frames; i++) await this.step(); }
  /** Hand down: the ray follows the head again. */
  async rest() { this.aim = null; await standIn(this.page, 'aim', null); }
  async scan(frames = 18, settle = 8) {
    await this.reach([-.6, 1.94, -1.23], 'scan', -1, frames, settle);
    const spot = await this.page.evaluate(() => window.__baWearer?.scan());
    if (!spot) return false;
    await standIn(this.page, 'aim', ...spot); await this.step(); await this.pinch(); await this.rest();
    return true;
  }
  /** Pinch the in-world Start button. False when it never came up. */
  async start(tries = 40) {
    for (let i = 0; i < tries; i++) {
      const spot = await this.page.evaluate(() => window.__baWearer?.start() ?? null);
      if (spot) { await standIn(this.page, 'aim', spot[0], spot[1]); await this.step(); await this.step(); await this.pinch(); await this.rest(); return true; }
      await this.step();
    }
    return false;
  }
}
/** Press an enabled button by the start of its text, with a pointer event and no waiting on animation frames. False when there is none. */
export async function press(page, text) {
  const at = await page.evaluate(wanted => { const found = [...document.querySelectorAll('button')].find(node => node.textContent.trim().startsWith(wanted) && !node.disabled); if (!found) return null; const box = found.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; }, text);
  if (!at) return false; await page.mouse.click(at[0], at[1]); return true;
}
/** An adviser plants their flag through the phone's own controls: tap the thing's chip, then the button once the phone has drawn it (`pause` waits between looks). */
export async function plant(page, option, pause = () => sleep(150), tries = 25, stamp = false) {
  // A slow phone may still be drawing the last contraption when the TV shows the next: wait for this one's chips.
  let at = null; for (let i = 0; i < tries && !at; i++) { at = await page.evaluate(index => { const chip = document.querySelectorAll('.ba-chips button')[index]; if (!chip || chip.disabled) return null; const box = chip.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; }, option); if (!at) await pause(); }
  if (!at) return false; await page.mouse.click(at[0], at[1]);
  for (let i = 0; i < tries; i++) { await pause(); if (await press(page, stamp ? 'Stamp' : 'Plant my flag')) return true; }
  return false;
}
/**
 * A person with no browser: joins the room over a socket, says ready, and can send an action. Used for whoever wears the
 * glasses in the demo (their phone is in their pocket) and for advisers who are in the room but not on screen.
 */
export class Puppet {
  acks = []; id = null; view = null; secret = null; roundId = null; lobbyId = null; actions = 0;
  constructor(base, code, name) {
    const { WebSocket } = createRequire(import.meta.url)('ws'); this.name = name; this.socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`); this.socket.on('error', () => {});
    this.joined = new Promise((done, fail) => {
      this.socket.on('open', () => this.send('room.join', { code, name })); this.socket.on('close', () => fail(new Error(`${name} was dropped`)));
      this.socket.on('message', data => {
        const packet = JSON.parse(data.toString());
        if (packet.type === 'room.welcome') { this.id = packet.playerId; this.lobbyId = packet.room?.lobbyId ?? this.lobbyId; done(this); }
        else if (packet.type === 'room.state') this.lobbyId = packet.room.lobbyId ?? this.lobbyId;
        else if (packet.type === 'round.prepare') { this.actions = 0; this.roundId = packet.roundId; this.send('round.ready', { roundId: packet.roundId }); }
        else if (packet.type === 'action.ack') this.acks.push(packet);
        else if (packet.type === 'game.snapshot') { this.view = { roster: this.view?.roster, advisers: this.view?.advisers, crew: this.view?.crew, ...packet.publicView }; this.secret = packet.privateView ?? null; }
      });
    });
  }
  send(type, payload = {}) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  ready() { this.send('room.ready', { ready: true, lobbyId: this.lobbyId }); }
  act(payload) { if (this.roundId) this.send('game.action', { roundId: this.roundId, actionId: String(++this.actions), retireThrough: this.actions - 1, payload }); }
  close() { this.socket.close(); }
}
