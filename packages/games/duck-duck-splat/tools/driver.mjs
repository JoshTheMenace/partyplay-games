/**
 * Drivers for a real Duck Duck Splat room, for the scenarios the XR demo recorder runs (packages/party-xr/tools/record-demo.mjs
 * steps every clock, so nothing here waits on real time): a wearer for the stand-in headset who moves like a person, thumbs
 * for phone pages, and extra seats that are only a socket. Everything goes through the real inputs: the stand-in's pose, a
 * phone's pointer events and the room protocol. Pages are read through `window.__dds` (see src/scene.tsx). Dev only.
 */
import { createRequire } from 'node:module';

/**
 * Runs inside the stand-in headset's page, once: from then on the wearer leans, ducks, swats, catches, sprays, wipes and
 * punches by what is flying at them, with a person's delay. The scenario steers it through `window.__ddsWearer`:
 *   acts    what to do about each kind: 'dodge' | 'swat' | 'take'
 *   by      per thrower (roster index): acts for that chef's next flights, first come first served (a hit or a swat-back on cue)
 *   miss    chance of just standing there
 *   cake    'punch' | 'take';  can, wipe, spray: booleans
 */
export function wearerInPage(seed) {
  const S = window.__ddsWearer = { acts: { pie: 'dodge', tomato: 'dodge', pizza: 'dodge', baguette: 'dodge', balloon: 'swat' }, by: {}, miss: 0, cake: 'punch', can: true, wipe: true, spray: true };
  let state = seed >>> 0 || 1; const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296, clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
  // Critically damped springs: a head and a hand have weight.
  const spring = (omega, start) => { const value = [...start], speed = start.map(() => 0); return { value, to(target, dt) { for (let i = 0; i < value.length; i++) { speed[i] += (omega * omega * (target[i] - value[i]) - 2 * omega * speed[i]) * dt; value[i] += speed[i] * dt; } return value; }, set(target) { for (let i = 0; i < value.length; i++) { speed[i] = 0; value[i] = target[i]; } } }; };
  const REST = { left: [-.22, 1.02, -.12], right: [.22, 1.02, -.12] }, head = spring(9, [0, 1.6, 0]), gaze = spring(7, [0, -.05]), hands = { left: spring(16, REST.left), right: spring(16, REST.right) }, minds = new Map();
  let last = performance.now(), creamSince = 0, shown = { left: 0, right: 0 }, pressed = false; const hosed = new Set();
  const frame = () => {
    requestAnimationFrame(frame);
    const api = window.__partyXrStandIn, hook = window.__dds, view = hook?.view; if (!api || !view) return;
    const wall = performance.now(), dt = clamp((wall - last) / 1000, .001, .05), now = hook.now(), live = view.phase === 'live'; last = wall;
    const sway = [.03 * Math.sin(wall / 1100), 1.6 + .012 * Math.sin(wall / 800), 0]; let lean = sway, look = [.12 * Math.sin(wall / 2300), -.05], soonest = Infinity, spray = false, rooted = false;
    const want = { left: null, right: null }, exact = { left: false, right: false };
    if (live) for (const shot of view.shots) {
      if (shot.by === -2) continue;
      let mind = minds.get(shot.id);
      if (!mind) minds.set(shot.id, mind = { act: shot.kind === 'cake' ? S.cake : shot.kind === 'can' ? S.can ? 'catch' : 'take' : S.by[shot.by]?.shift() ?? (rand() < S.miss ? 'take' : S.acts[shot.kind] ?? 'dodge'), delay: 230 + rand() * 170, side: rand() < .5 ? -1 : 1 });
      const left = shot.t0 + shot.ms - now; if (left < -260 || now < shot.t0 + mind.delay) continue;
      // Eyes go to whatever arrives next.
      if (left < soonest && left > -100) { soonest = left; const at = hook.shotAt(shot, now + 120), dx = at[0] - head.value[0], dy = at[1] - head.value[1], dz = at[2] - head.value[2]; look = [clamp(Math.atan2(-dx, -dz), -.6, .6), clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.35, .45)]; }
      if (shot.kind === 'cake') {
        // Both hands come up as it launches and are thrown at it when it fills the view.
        if (mind.act === 'punch') { const z = left < 820 ? -.25 - .45 * clamp((820 - left) / 200) : -.25; for (const [side, x] of [['left', -.16], ['right', .16]]) { want[side] = [head.value[0] + x, head.value[1] - .14, z]; exact[side] = left < 820; } }
        continue;
      }
      if (shot.kind === 'can') { if (mind.act === 'catch' && left < 1300) want.right = shot.to; continue; }
      if (left > 820) continue;
      // Someone who has decided to take one, or to swat, stands their ground whatever else is coming.
      if (mind.act === 'take') { rooted = true; continue; }
      if (mind.act === 'swat') {
        rooted = true;
        // One clean swipe through the place the thing will be at arm's length, as it gets there.
        const when = shot.t0 + shot.ms * (1 - .45 / Math.hypot(shot.to[0] - shot.from[0], shot.to[2] - shot.from[2])), at = hook.shotAt(shot, when), k = clamp((now - when + 130) / 260);
        if (now < when + 330) { want.right = [at[0] + .36 - .72 * k, at[1], at[2]]; exact.right = k > 0 && k < 1; }
      } else if (shot.kind === 'pizza') lean = [lean[0], Math.min(lean[1], 1.6 - .34), 0];
      // With two things coming, a person ducks one and leans round the other in the same move.
      else { const away = shot.to[0] > .04 ? -1 : shot.to[0] < -.04 ? 1 : mind.side; lean = [clamp(shot.to[0] + away * .47, -.43, .43), Math.min(lean[1], 1.6 - .04), 0]; }
    }
    if (rooted) lean = sway;
    for (const id of minds.keys()) if (!view.shots.some(shot => shot.id === id) && minds.size > 40) minds.delete(id);
    // Cream on the view: after a moment of it, a hand passes in front of the face until it is gone.
    if (view.cream.length && live) { creamSince ||= wall; if (S.wipe && wall - creamSince > 900 && !want.left) { want.left = [head.value[0] + .27 * Math.sin((wall - creamSince) / 115), head.value[1] + .03 + .04 * Math.cos((wall - creamSince) / 190), head.value[2] - .3]; exact.left = wall - creamSince > 1150; } } else creamSince = 0;
    // The cream cannon: look at a chef who is still clean and pinch until they are not. Each chef once: a second soaking scores nothing.
    if (!(view.cannon[0] > now)) hosed.clear();
    if (live && S.spray && view.cannon[0] > now) {
      for (const candidate of view.base.throwers) if (view.th[candidate]?.[7]) hosed.add(candidate);
      const index = view.base.throwers.find(candidate => !hosed.has(candidate)), at = index === undefined ? null : hook.chefAt(index);
      if (at) { const dx = at[0] - head.value[0], dz = at[2] - head.value[2], aim = [Math.atan2(-dx, -dz), Math.atan2(1.15 - head.value[1], Math.hypot(dx, dz))]; look = aim; spray = Math.abs(gaze.value[0] - aim[0]) < .09 && Math.abs(gaze.value[1] - aim[1]) < .09; want.right ??= [head.value[0] + .2, head.value[1] - .25, head.value[2] - .35]; }
    }
    if (spray !== pressed) { pressed = spray; if (spray) api.press(); else api.release(); }
    const at = head.to(live ? lean : [0, 1.6, 0], dt), eyes = gaze.to(live ? look : [0, -.04], dt), out = {};
    for (const side of ['left', 'right']) {
      // A hand that is wanted comes up from the hip; one thrown at something goes exactly where it is thrown.
      const hand = hands[side]; if (want[side]) { shown[side] = wall; if (exact[side]) hand.set(want[side]); else hand.to(want[side], dt); } else hand.to([at[0] + REST[side][0], REST[side][1], REST[side][2]], dt);
      if (wall - shown[side] < 450) out[side] = [...hand.value];
    }
    api.aim(null); api.lean(at[0], at[1], at[2]); api.look(eyes[0], eyes[1]); window.__ddsHands = out;
  };
  requestAnimationFrame(frame);
}
/** Steer the wearer from the scenario: merge `change` into its orders. */
export const steer = (headset, change) => headset.evaluate(patch => { const S = window.__ddsWearer; if (!S) return; for (const [key, value] of Object.entries(patch)) S[key] = key === 'acts' ? { ...S.acts, ...value } : value; }, change);

/** What a page knows right now, small enough to read every frame. `me` is the page's own roster index (−1 for the TV and the glasses). */
export const look = page => page.evaluate(() => {
  const hook = window.__dds, view = hook?.view; if (!view) return null;
  const me = view.base.roster.findIndex(person => person.id === hook.id), row = view.th[me] ?? [], at = me >= 0 ? hook.chefAt(me) : null;
  return { now: hook.now(), phase: view.phase, phaseAt: view.phaseAt, stage: view.stage, turn: view.turn, left: view.left, me, wearer: view.base.wearer, names: view.base.roster.map(person => person.name), throwers: view.base.throwers, head: hook.head, at, readyAt: row[0] ?? 0, kind: row[1] ?? 0, creamedAt: row[7] ?? 0, volleyAt: view.volleyAt, cannon: view.cannon, cake: view.cake, cream: view.cream.length / 6, clean: view.clean, scores: view.scores, turnScores: view.turnScores, tally: view.tally, results: view.results, shots: view.shots.length, replay: view.replay, skipAt: view.skipAt };
});
const KINDS = ['pie', 'tomato', 'pizza', 'baguette', 'balloon', 'can', 'cake'];
/**
 * A thumb on a phone page, as a generator the scenario steps once a video frame: it drags to aim and lets go to throw, holds
 * its aim through a volley, rubs its screen clean when creamed and hammers the big cake. `orders` is read every frame:
 *   fire      false holds fire
 *   aim       (state) => [u, v] | null: where to throw (default: at the wearer's head, with a little scatter)
 *   think     frames to wait once loaded (default 6–24)
 *   onThrow   (kind) => void, as a throw is let go
 */
export async function* thumb(page, orders = {}, seed = 1) {
  let state = seed >>> 0 || 1; const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296, mouse = page.mouse, size = page.viewportSize();
  const screen = (u, v) => page.evaluate(([x, y]) => window.__dds?.screenOf?.(x, y) ?? null, [u, v]);
  /** Where the wearer's head is on this chef's aim window. */
  const target = now => { if (!now.at || !now.head) return [0, 1.6]; const r = Math.hypot(now.at[0], now.at[2]) || 1; return [(-now.at[2] * now.head[0] + now.at[0] * now.head[2]) / -r, now.head[1]]; };
  const drag = async function* (to, frames) { const from = [to[0] + (rand() - .5) * 90, Math.min(size.height - 190, to[1] + 110 + rand() * 60)]; await mouse.move(from[0], from[1]); await mouse.down(); for (let i = 1; i <= frames; i++) { const k = i / frames, e = k * k * (3 - 2 * k); await mouse.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e); yield; } };
  let idle = 0;
  for (;;) {
    const now = await look(page);
    if (!now || now.phase !== 'live' || now.me < 0 || !now.throwers.includes(now.me)) { yield; continue; }
    if (now.creamedAt) {
      // Creamed: a beat of dismay, then rub it off in a zigzag.
      for (let i = 0; i < 14; i++) yield;
      await mouse.move(size.width * .2, size.height * .3); await mouse.down();
      for (let i = 1; i <= 26; i++) { await mouse.move(size.width * (.5 + .36 * Math.sin(i * 1.25)), size.height * (.22 + .55 * i / 26)); yield; }
      await mouse.up(); for (let i = 0; i < 6; i++) yield; continue;
    }
    if (now.stage === 'charge') { await mouse.move(size.width * (.3 + rand() * .4), size.height * (.4 + rand() * .2)); await mouse.down(); await mouse.up(); yield; if (rand() < .5) yield; continue; }
    if (now.stage !== 'warm' && now.stage !== 'frenzy') { yield; continue; }
    const aim = orders.aim?.(now) ?? (() => { const [u, v] = target(now); return [u + (rand() - .5) * .16, v + (rand() - .5) * .14]; })();
    if (now.volleyAt) {
      // A volley: aim at the head and hold until GO.
      const to = await screen(...target(now)); if (!to) { yield; continue; }
      yield* drag(to, 9); for (let held = await look(page); held?.volleyAt; held = await look(page)) { const spot = await screen(...target(held)); if (spot) await mouse.move(spot[0], spot[1]); yield; }
      for (let i = 0; i < 4; i++) yield; await mouse.up(); continue;
    }
    if (orders.fire === false || now.now < now.readyAt - 120) { idle = 0; yield; continue; }
    if (idle++ < (orders.think ?? 6 + Math.floor(rand() * 18))) { yield; continue; }
    const to = await screen(...aim); if (!to) { yield; continue; }
    // Drag up to the aim, hold it a moment (the chef's arm is up: the wearer's tell), let go.
    yield* drag(to, 8); for (let i = 0, hold = 7 + Math.floor(rand() * 8); i < hold; i++) yield;
    orders.onThrow?.(KINDS[now.kind]); await mouse.up(); idle = 0; for (let i = 0; i < 10; i++) yield;
  }
}

/**
 * A seat that is only a socket: it joins by room code, readies, answers the round's prepare, and can throw, tap and wipe
 * through the same held counters a phone sends. Used for the person whose phone is face down because they are wearing the
 * glasses, and to fill the room to its advertised eight people without eight browser pages.
 */
export class Puppet {
  view = null; base = null; id = null; roundId = null; lobbyId = null; seq = 0; actions = 0; held = { k: 'p', n: 0, f: [0, 1.6], m: 0, w: 0 }; synced = false;
  constructor(url, code, name) {
    const { WebSocket } = createRequire(import.meta.url)('ws'); this.name = name; this.socket = new WebSocket(url.replace(/^http/, 'ws') + '/ws'); this.socket.on('error', () => {});
    this.joined = new Promise((done, fail) => {
      this.socket.on('open', () => this.send('room.join', { code, name })); this.socket.on('close', () => fail(new Error(`${name} was dropped`)));
      this.socket.on('message', data => {
        const packet = JSON.parse(data.toString());
        if (packet.type === 'room.welcome') { this.id = packet.playerId; this.lobbyId = packet.room?.lobbyId ?? this.lobbyId; done(this); }
        else if (packet.type === 'room.state') this.lobbyId = packet.room.lobbyId ?? this.lobbyId;
        else if (packet.type === 'round.prepare') { this.roundId = packet.roundId; this.send('round.ready', { roundId: packet.roundId }); }
        else if (packet.type === 'game.snapshot') { this.base = packet.publicView.base ?? this.base; this.view = { ...packet.publicView, base: this.base }; this.now = packet.serverTime; }
        else if (packet.type === 'error') this.error = packet.reason;
      });
    });
  }
  send(type, payload = {}) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  ready() { this.send('room.ready', { ready: true, lobbyId: this.lobbyId }); }
  get me() { return this.base?.roster.findIndex(person => person.id === this.id) ?? -1; }
  hold(change) { Object.assign(this.held, change); if (this.roundId) this.send('input.state', { roundId: this.roundId, seq: ++this.seq, payload: this.held }); }
  act(type) { if (this.roundId && this.view) this.send('game.action', { roundId: this.roundId, actionId: String(++this.actions), retireThrough: this.actions - 1, payload: { type, turn: this.view.turn } }); }
  /** One frame of an eager chef: throw at the head when loaded, hold an aim in a volley, tap the cake, wipe when creamed. */
  step(rand = Math.random) {
    const view = this.view, row = view?.th[this.me]; if (!view || !row || view.phase !== 'live' || !view.base.throwers.includes(this.me)) return;
    if (!this.synced) { this.synced = true; this.hold({ n: row[9] }); }
    const aim = [(rand() - .5) * .5, 1.6 + (rand() - .5) * .4];
    if (row[7]) { if (this.now - row[7] > 1500) this.hold({ w: this.held.w + 1 }); }
    else if (view.stage === 'charge') { if (rand() < .25) this.hold({ m: this.held.m + 1 }); }
    else if (view.volleyAt) this.hold({ a: aim });
    else if ((view.stage === 'warm' || view.stage === 'frenzy') && this.now >= row[0] && rand() < .06) { delete this.held.a; this.hold({ n: this.held.n + 1, f: aim }); }
    else if (this.held.a) { delete this.held.a; this.hold({}); }
  }
  close() { this.socket.close(); }
}
