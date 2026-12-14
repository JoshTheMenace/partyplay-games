/**
 * Helpers for scripts that drive a Something's Off room in a browser (tools/qa-room.mjs in real time, tools/demo.mjs on the
 * recorder's stepped clock): read what a screen was sent, move the stand-in headset the way a head and a hand move, and tap
 * a real phone control without animation-frame waits.
 */
import { createRequire } from 'node:module';
import { PLACES } from '../src/model.ts';

export const sleep = ms => new Promise(done => setTimeout(done, ms));
/** What a scene page was sent: `{ role, view, secret }`, or null before its first snapshot. */
export const sent = page => page.evaluate(() => { const so = window.__so; return so?.view ? { role: so.role, view: so.view, secret: so.secret } : null; }).catch(() => null);
export const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
/** Where a head at the wearer's spot turns to face a slot. */
export const bearing = slot => { const [x, y, z] = PLACES[slot].p; return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y + .1 - 1.6, Math.hypot(x, z)) }; };
const smooth = k => k * k * (3 - 2 * k);

/** Real-time QA uses actual rendered frames. Give the head turn a frame, then aim until
 * the game's own hit test agrees. Keep the ray on the target through the press frame. */
export function aimAndPinch(page, target, stage) {
  const to = typeof target === 'number' ? bearing(target) : { yaw: 0, pitch: 0 };
  return page.evaluate(({ target, stage, to }) => new Promise(resolve => {
    const api = window.__partyXrStandIn, start = performance.now(), initial = window.__soWearer?.frame ?? 0;
    let raf, previous = initial, spot = null, aimed = false, tapped = false;
    const finish = reason => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      api?.aim(null);
      const hook = window.__soWearer;
      resolve({ target, stage, ok: !reason, reason, phase: hook?.phase, rendered: hook?.stage,
        frames: (hook?.frame ?? 0) - initial, ms: Math.round(performance.now() - start),
        spot, hover: hook?.hover, button: hook?.button, left: window.__so?.view?.left });
    };
    const timer = setTimeout(() => finish('render timeout'), 6500);
    if (!api) return finish('stand-in unavailable');
    api.aim(null);
    api.look(to.yaw * .8, to.pitch * .6);
    const update = () => {
      const hook = window.__soWearer;
      if (hook && previous !== hook.frame) {
        previous = hook.frame;
        if (tapped) return finish(null);
        if (stage === hook.stage && hook.phase === (stage ? 'live' : 'ready')) {
          const item = typeof target === 'number';
          if (aimed && (item ? hook.hover : hook.button) === target) {
            api.tap();
            tapped = true;
          } else {
            spot = item ? hook.spot(target) : hook[target]();
            if (spot) { api.aim(...spot); aimed = true; }
          }
        } else if (aimed) return finish('stage changed before pinch');
      }
      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);
  }), { target, stage, to });
}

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
  async scan() {
    await this.look(0, 0, 8);
    await this.rest();
    for (let i = 0; i < 10; i++) {
      const spot = await this.page.evaluate(() => window.__soWearer?.scan() ?? null);
      if (spot) {
        await standIn(this.page, 'aim', ...spot); await this.step(); await this.pinch(); await this.rest();
        return true;
      }
      await this.step();
    }
    return false;
  }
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

/** Press by selector or text. Works under both the stepped recorder and a real-time clock. */
export async function press(page, text, selector = null) {
  const spot = await page.evaluate(([wanted, query]) => {
    const found = query ? document.querySelector(query) :
      [...document.querySelectorAll('button')].find(node => node.textContent.trim().startsWith(wanted) && !node.matches(':disabled'));
    if (!found || found.matches(':disabled')) return null;
    found.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const box = found.getBoundingClientRect();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    return found.contains(document.elementFromPoint(x, y)) ? [x, y] : null;
  }, [text, selector]);
  if (!spot) return false;
  await page.mouse.click(...spot);
  return true;
}
export async function tapSlot(page, slot) {
  const selector = `button[data-slot="${slot}"]`;
  if (!await page.locator(selector).count()) await press(page, '', `button[data-bay="${Math.floor(slot / 9)}"]`);
  if (!await press(page, '', selector)) throw Error(`No enabled target at ${slot}.`);
}
export function tapKind(page, kind) { return press(page, '', `button[data-kind="${kind}"]`); }
export function forecast(page, n) { return press(page, '', `button[data-forecast="${n}"]`); }

/** A real socket seat for the detective’s pocket phone or the rest of the full roster. */
export class Puppet {
  id = null; view = null; secret = null; roundId = null; lobbyId = null; actions = 0;
  acks = []; errors = [];
  constructor(base, code, name) {
    const { WebSocket } = createRequire(import.meta.url)('ws');
    this.name = name;
    this.socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`);
    this.joined = new Promise((done, fail) => {
      this.socket.on('open', () => this.send('room.join', { code, name }));
      this.socket.on('close', () => fail(new Error(`${name} was dropped`)));
      this.socket.on('error', fail);
      this.socket.on('message', data => {
        const packet = JSON.parse(data.toString());
        if (packet.type === 'room.welcome') {
          this.id = packet.playerId; this.lobbyId = packet.room.lobbyId; done(this);
        } else if (packet.type === 'room.state') this.lobbyId = packet.room.lobbyId ?? this.lobbyId;
        else if (packet.type === 'round.prepare') {
          this.view = this.secret = null;
          this.roundId = packet.roundId;
          this.send('round.ready', { roundId: packet.roundId });
        } else if (packet.type === 'game.snapshot') {
          this.view = { ...this.view, ...packet.publicView };
          this.secret = packet.privateView;
        } else if (packet.type === 'action.ack') this.acks.push(packet);
        else if (packet.type === 'error') {
          this.errors.push(packet); fail(Error(JSON.stringify(packet)));
        }
      });
    });
  }
  send(type, payload = {}) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  ready() { this.send('room.ready', { ready: true, lobbyId: this.lobbyId }); }
  act(payload) {
    if (!this.roundId) throw Error('Wait for a round');
    this.send('game.action', { roundId: this.roundId, actionId: String(++this.actions), retireThrough: this.actions - 1, payload });
  }
  close() { this.socket.close(); }
}
