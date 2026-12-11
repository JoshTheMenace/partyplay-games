/**
 * Drivers for a real Duck Duck Splat room, for the scenarios the XR demo recorder runs (packages/party-xr/tools/record-demo.mjs
 * steps every clock, so nothing here waits on real time): a wearer for the stand-in headset who moves like a person, thumbs
 * for phone pages, and extra seats that are only a socket. Everything goes through the real inputs: the stand-in's pose, a
 * phone's pointer events and the room protocol. Pages are read through `window.__dds` (see src/scene.tsx). Dev only.
 */
import { createRequire } from 'node:module';

/**
 * Runs inside the stand-in headset's page, once: from then on the wearer leans, ducks, threads, swats, catches, sprays,
 * blocks, rings, wipes, fans and punches by what is flying at them, with a person's delay, and does what the lesson and
 * the swat measurement ask. The scenario steers it through `window.__ddsWearer`:
 *   acts    what to do about a kind, when the default is not wanted: 'dodge' | 'swat' | 'take'
 *   by      per thrower (roster index): acts for that chef's next flights, first come first served (a hit or a swat-back on cue)
 *   miss    chance of just standing there;  swat: chance of swatting a round thing rather than leaning out of its way
 *   cake    'punch' | 'take';  gadget, wipe, use: booleans (catch what the house lobs, wipe and fan, use what was caught)
 *   sit     eye height of somebody playing seated (0: standing);  hands: false hides both hands, as tracking losing them does
 *   point   the name of one of the glasses' buttons to hold the pointing ray on (null: head gaze)
 */
export function wearerInPage(seed) {
  const S = window.__ddsWearer = { acts: {}, by: {}, miss: 0, swat: .3, cake: 'punch', gadget: true, wipe: true, use: true, sit: 0, hands: true, point: null };
  let state = seed >>> 0 || 1; const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296, clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
  // Critically damped springs: a head and a hand have weight.
  const spring = (omega, start) => { const value = [...start], speed = start.map(() => 0); return { value, to(target, dt) { for (let i = 0; i < value.length; i++) { speed[i] += (omega * omega * (target[i] - value[i]) - 2 * omega * speed[i]) * dt; value[i] += speed[i] * dt; } return value; }, set(target) { for (let i = 0; i < value.length; i++) { speed[i] = 0; value[i] = target[i]; } } }; };
  const REST = { left: [-.22, 1.02, -.12], right: [.22, 1.02, -.12] }, head = spring(9, [0, 1.6, 0]), gaze = spring(7, [0, -.05]), hands = { left: spring(16, REST.left), right: spring(16, REST.right) }, minds = new Map();
  let last = performance.now(), creamSince = 0, shown = { left: 0, right: 0 }, pressed = false, rung = 0, heldSince = 0;
  const frame = () => {
    requestAnimationFrame(frame);
    const api = window.__partyXrStandIn, hook = window.__dds, view = hook?.view; if (!api || !view) return;
    const wall = performance.now(), dt = clamp((wall - last) / 1000, .001, .05), now = hook.now(), live = view.phase === 'live', measuring = view.phase === 'ready' && !!view.calib && !view.calib[2], stand = S.sit || view.stand || 1.6; last = wall;
    const sway = [.03 * Math.sin(wall / 1100), stand + .012 * Math.sin(wall / 800), 0]; let lean = sway, look = [.12 * Math.sin(wall / 2300), -.05], soonest = Infinity, spray = false, rooted = false;
    const want = { left: null, right: null }, exact = { left: false, right: false }, step = live && view.stage === 'lesson' && view.lesson ? view.lesson[0] : -1;
    const [gadgetKind, gadgetUntil] = view.gadget ?? [-1, 0], holding = live && gadgetKind >= 0 && gadgetUntil > now ? hook.kinds[gadgetKind] : null;
    if (live || measuring) for (const shot of view.shots) {
      if (shot.by === -2) continue;
      const ammo = hook.ammo[shot.kind], lobbed = shot.by === -1 && !shot.l && shot.kind !== 'cake';
      let mind = minds.get(shot.id);
      if (!mind) {
        // What a person would do about this one: the lesson and the measurement say; otherwise by its shape, with the scenario's say first.
        const usual = ammo.splash ? 'swat' : ammo.sticky || ammo.shape !== 'ball' ? 'dodge' : rand() < S.swat ? 'swat' : 'dodge';
        const act = shot.kind === 'cake' ? shot.l ? 'punch' : S.cake : lobbed ? S.gadget ? 'catch' : 'take' : shot.l ? measuring || step === 2 ? 'swat' : 'dodge' : S.by[shot.by]?.shift() ?? (rand() < S.miss ? 'take' : S.acts[shot.kind] ?? usual);
        minds.set(shot.id, mind = { act, delay: 230 + rand() * 170, side: rand() < .5 ? -1 : 1 });
      }
      const left = shot.t0 + shot.ms - now; if (left < -260 || now < shot.t0 + mind.delay) continue;
      // Eyes go to whatever arrives next.
      if (left < soonest && left > -100) { soonest = left; const at = hook.shotAt(shot, now + 120), dx = at[0] - head.value[0], dy = at[1] - head.value[1], dz = at[2] - head.value[2]; look = [clamp(Math.atan2(-dx, -dz), -.6, .6), clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.35, .45)]; }
      if (shot.kind === 'cake') {
        // Both hands come up as it launches and are thrown at it when it fills the view.
        if (mind.act === 'punch') { const z = left < 820 ? -.25 - .45 * clamp((820 - left) / 200) : -.25; for (const [side, x] of [['left', -.16], ['right', .16]]) { want[side] = [head.value[0] + x, head.value[1] - .14, z]; exact[side] = left < 820; } }
        continue;
      }
      if (lobbed) { if (mind.act === 'catch' && left < 1300) want.right = shot.to; continue; }
      if (left > 820) continue;
      // Someone who has decided to take one, or to swat, stands their ground whatever else is coming.
      if (mind.act === 'take') { rooted = true; continue; }
      if (mind.act === 'swat') {
        rooted = true;
        // One clean swipe through the place the thing will be at arm's length, as it gets there.
        const when = shot.t0 + shot.ms * (1 - .45 / Math.hypot(shot.to[0] - shot.from[0], shot.to[2] - shot.from[2])), at = hook.shotAt(shot, when), k = clamp((now - when + 130) / 260);
        if (now < when + 330) { want.right = [at[0] + .36 - .72 * k, at[1], at[2]]; exact.right = k > 0 && k < 1; }
      } else if (ammo.shape === 'disc') lean = [lean[0], Math.min(lean[1], shot.to[1] - .3), 0];
      // A ring: the head goes through the hole.
      else if (ammo.shape === 'ring') lean = [clamp(shot.to[0], -.43, .43), clamp(shot.to[1], stand - .3, stand + .1), 0];
      // With two things coming, a person ducks one and leans round the other in the same move.
      else { const away = shot.to[0] > .04 ? -1 : shot.to[0] < -.04 ? 1 : mind.side; lean = [clamp(shot.to[0] + away * .47, -.43, .43), Math.min(lean[1], stand - .04), 0]; }
    }
    if (rooted) lean = sway;
    for (const id of minds.keys()) if (!view.shots.some(shot => shot.id === id) && minds.size > 40) minds.delete(id);
    // Cream on the view, a chili on the face, or the lesson asking: after a moment a hand passes in front of the face until it is gone.
    if ((view.cream.length || view.fire > now || step === 1) && live) { creamSince ||= wall; if (S.wipe && wall - creamSince > (view.fire > now ? 350 : 900) && !want.left) { want.left = [head.value[0] + .27 * Math.sin((wall - creamSince) / 115), head.value[1] + .03 + .04 * Math.cos((wall - creamSince) / 190), head.value[2] - .3]; exact.left = wall - creamSince > 1150; } } else creamSince = 0;
    if (holding) heldSince ||= wall; else heldSince = 0;
    // The cream cannon: look at a chef who is still clean and pinch until they are not. Each chef once: a second soaking scores nothing.
    if (holding === 'can' && S.use) {
      const index = view.base.line.find(candidate => !view.th[candidate]?.[7]), at = index === undefined ? null : hook.chefAt(index);
      if (at) { const dx = at[0] - head.value[0], dz = at[2] - head.value[2], aim = [Math.atan2(-dx, -dz), Math.atan2(1.15 - head.value[1], Math.hypot(dx, dz))]; look = aim; spray = Math.abs(gaze.value[0] - aim[0]) < .09 && Math.abs(gaze.value[1] - aim[1]) < .09; want.right ??= [head.value[0] + .2, head.value[1] - .25, head.value[2] - .35]; }
    }
    // The wok lid is held up in front of the face; the bell is rung once, when the air is busy or the time is nearly up.
    if (holding === 'wok' && S.use && !want.right) want.right = [head.value[0], head.value[1] - .04, head.value[2] - .36];
    if (holding === 'bell' && S.use && rung !== gadgetUntil && (view.shots.filter(shot => shot.by >= 0).length >= 2 || wall - heldSince > 2500)) { rung = gadgetUntil; api.tap(); }
    if (spray !== pressed) { pressed = spray; if (spray) api.press(); else api.release(); }
    const at = head.to(live || measuring ? lean : [0, stand, 0], dt), eyes = gaze.to(live || measuring ? look : [0, -.04], dt), out = {};
    for (const side of ['left', 'right']) {
      // A hand that is wanted comes up from the hip; one thrown at something goes exactly where it is thrown.
      const hand = hands[side]; if (want[side]) { shown[side] = wall; if (exact[side]) hand.set(want[side]); else hand.to(want[side], dt); } else hand.to([at[0] + REST[side][0], REST[side][1], REST[side][2]], dt);
      if (wall - shown[side] < 450) out[side] = [...hand.value];
    }
    // `point` names one of the glasses' buttons: the ray is held on it, as a pointing hand would be, until the scenario lets go.
    const target = S.point ? hook.where?.(S.point) : null; api.aim(target ? target[0] : null, target?.[1]); api.lean(at[0], at[1], at[2]); api.look(eyes[0], eyes[1]); window.__ddsHands = S.hands ? out : {};
  };
  requestAnimationFrame(frame);
}
/** Steer the wearer from the scenario: merge `change` into its orders. */
export const steer = (headset, change) => headset.evaluate(patch => { const S = window.__ddsWearer; if (!S) return; for (const [key, value] of Object.entries(patch)) S[key] = key === 'acts' ? { ...S.acts, ...value } : value; }, change);
/** Press one of the wearer's own buttons inside the glasses by name (see `Button` in src/scene.tsx); false if it is not showing. */
export const press = (headset, button) => headset.evaluate(name => window.__dds?.press?.(name) ?? false, button);

/** One rule in the host's own rules dialog, set the way a person's tap would: the real control, with its real change event. */
export const setRule = (tv, key, value) => tv.evaluate(([name, wanted]) => {
  const at = ['kitchen', 'rule', 'length', 'wearers', 'bots', 'world'].indexOf(name), select = document.querySelectorAll('.dds-settings select')[at], box = document.querySelectorAll('.dds-check input')[['gentle', 'lesson', 'music'].indexOf(name)];
  if (select) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, String(wanted)); select.dispatchEvent(new Event('change', { bubbles: true })); } else if (box && box.checked !== wanted) box.click();
  return !!(select || box);
}, [key, value]);
/** What a page knows right now, small enough to read every frame. `me` is the page's own roster index (−1 for the TV and the glasses). */
/**
 * The room server hangs up on a socket that leaves a ping unanswered for ten seconds of real time. On the recorder's stepped clock
 * a page can take twice that to draw one step on this machine, and a screen that is cut off shows "Connection lost" in the middle
 * of a turn. A late pong is not a lost screen when time is stepped, so in this process the server's sockets (the ones with no url
 * of their own) are not cut off for one. Call it once, before the room opens.
 */
export function patientHeartbeat() {
  const { WebSocket } = createRequire(import.meta.url)('ws'), terminate = WebSocket.prototype.terminate;
  if (!terminate.patient) WebSocket.prototype.terminate = Object.assign(function () { if (this.url) terminate.call(this); }, { patient: true });
}
/**
 * Call for every page in the scenario's `lobby`, before the clocks freeze. The page then says on its console when one of its
 * sockets closes, and ignores a clock answer that cannot be true. The recorder stops each page's clock at an instant 400 ms ahead
 * and only then moves the server's clock there; a page whose five-second clock ping falls in that gap is answered from its own
 * past, measures no round trip (its clock stands still), and keeps a server clock up to 400 ms slow for the whole recording: the
 * stand-in headset then sees every pie late. Here the page and the server share one clock, so an answer stamped before its
 * question, or after this page's present, is that race and nothing else.
 */
export const watchSockets = page => page.evaluate(() => {
  const send = WebSocket.prototype.send, known = new WeakSet();
  WebSocket.prototype.send = function (data) {
    if (!known.has(this)) {
      known.add(this); this.addEventListener('close', event => console.log(`socket closed, code ${event.code}, at ${Date.now()}`));
      const heard = this.onmessage;
      if (heard) this.onmessage = event => { const pong = typeof event.data === 'string' && event.data.includes('"clock.pong"') ? JSON.parse(event.data) : null; if (pong && (pong.serverTime < pong.clientTime - 5 || pong.serverTime > Date.now() + 100)) console.log(`clock answer ignored: ${Math.round(pong.serverTime - Date.now())} ms off this page's clock`); else heard.call(this, event); };
    }
    return send.call(this, data);
  };
});
export const look = page => page.evaluate(() => {
  const hook = window.__dds, view = hook?.view; if (!view) return null;
  const me = view.base.roster.findIndex(person => person.id === hook.id), row = view.th[me] ?? [], kt = view.kt.slice(me * 6, me * 6 + 6), at = me >= 0 ? hook.chefAt(me) : null, now = hook.now();
  return { now, phase: view.phase, phaseAt: view.phaseAt, stage: view.stage, turn: view.turn, left: view.left, me, wearer: view.base.wearer, kitchen: view.base.kitchen, gentle: view.base.gentle, teach: view.base.teach, names: view.base.roster.map(person => person.name), bots: view.base.roster.map(person => !!person.bot), order: view.base.order, throwers: view.base.throwers, line: view.base.line, head: hook.head, at,
    readyAt: row[0] ?? 0, kind: hook.kinds[row[1]] ?? null, next: hook.kinds[row[2]] ?? null, creamed: row[7] > 0 && now >= row[7], flags: row[8] ?? 0, special: view.base.line.some(index => (view.th[index]?.[8] ?? 0) & 2), cards: kt[0] ?? 0, ordered: kt[1] ?? 0, pumps: kt[4] ?? 0, stars: kt[5] ?? 0,
    volleyAt: view.volleyAt, shiftAt: view.shiftAt, gadget: view.gadget[0] >= 0 && view.gadget[1] > now ? hook.kinds[view.gadget[0]] : null, cake: view.cake, cream: view.cream.length, marks: view.marks.length, air: view.shots.filter(shot => shot.by >= 0).length, kt: view.kt, stand: view.stand, rule: view.base.rule, fire: view.fire > now, stuck: view.stuck[0] > now || view.stuck[1] > now, lesson: view.lesson, calib: view.calib, clean: view.clean, scores: view.scores, turnScores: view.turnScores, tally: view.tally, results: view.results, shots: view.shots.length,
    clip: view.base.clip ? view.base.clip.replay : null, show: view.base.show ? { clips: view.base.show.clips.length, awards: view.base.show.awards.map(award => award.id), house: view.base.show.house } : null, tune: view.base.tune, skipAt: view.skipAt };
});
/**
 * A thumb on a phone page, as a generator the scenario steps once a video frame: at the counter it drags to aim and lets go
 * to throw, swaps its tray now and then, holds its aim through a volley and rubs its screen clean when creamed; in the
 * kitchen it sends orders to the pass; everybody hammers the big one. `orders` is read every frame:
 *   fire      false holds fire
 *   aim       (state) => [u, v] | null: where to throw (default: at the wearer's head, with a little scatter)
 *   think     frames to wait once loaded (default 6–24);  swap: chance of swapping the tray before a throw (default .12)
 *   onThrow   (kind) => void, as a throw is let go
 */
export async function* thumb(page, orders = {}, seed = 1) {
  let state = seed >>> 0 || 1; const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296, mouse = page.mouse, size = page.viewportSize();
  const screen = (u, v) => page.evaluate(([x, y]) => window.__dds?.screenOf?.(x, y) ?? null, [u, v]);
  /** A finger on a button: where it is on the screen, then a real press there. */
  const poke = async selector => { const at = await page.evaluate(query => { const el = document.querySelector(query); if (!el || el.disabled) return null; const box = el.getBoundingClientRect(); return box.width ? [box.left + box.width / 2, box.top + box.height / 2] : null; }, selector); if (!at) return false; await mouse.move(at[0], at[1]); await mouse.down(); await mouse.up(); return true; };
  /** Where the wearer's head is on this chef's aim window. */
  const target = now => { if (!now.at || !now.head) return [0, 1.6]; const r = Math.hypot(now.at[0], now.at[2]) || 1; return [(-now.at[2] * now.head[0] + now.at[0] * now.head[2]) / -r, now.head[1]]; };
  const drag = async function* (to, frames) { const from = [to[0] + (rand() - .5) * 90, Math.min(size.height - 230, to[1] + 110 + rand() * 60)]; await mouse.move(from[0], from[1]); await mouse.down(); for (let i = 1; i <= frames; i++) { const k = i / frames, e = k * k * (3 - 2 * k); await mouse.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e); yield; } };
  let idle = 0;
  for (;;) {
    const now = await look(page);
    if (!now || now.phase !== 'live' || now.me < 0 || !now.throwers.includes(now.me)) { yield; continue; }
    if (now.creamed) {
      // Creamed: a beat of dismay, then rub it off in a zigzag.
      for (let i = 0; i < 14; i++) yield;
      await mouse.move(size.width * .2, size.height * .3); await mouse.down();
      for (let i = 1; i <= 26; i++) { await mouse.move(size.width * (.5 + .36 * Math.sin(i * 1.25)), size.height * (.22 + .55 * i / 26)); yield; }
      await mouse.up(); for (let i = 0; i < 6; i++) yield; continue;
    }
    if (now.stage === 'charge') { await mouse.move(size.width * (.3 + rand() * .4), size.height * (.4 + rand() * .2)); await mouse.down(); await mouse.up(); yield; if (rand() < .5) yield; continue; }
    if (now.stage !== 'warm' && now.stage !== 'frenzy') { yield; continue; }
    if (!now.line.includes(now.me)) {
      // In the kitchen: read the three cards, pick one, and wait for it to go out.
      if (!now.ordered && now.cards && idle++ > 20 + Math.floor(rand() * 40)) { idle = 0; await poke(`.dds-cards button:nth-child(${1 + Math.floor(rand() * 3)})`); }
      yield; continue;
    }
    const aim = orders.aim?.(now) ?? (() => { const [u, v] = target(now); return [u + (rand() - .5) * .16, v + (rand() - .5) * .14]; })();
    if (now.volleyAt) {
      // A volley: aim at the head and hold until GO.
      const to = await screen(...target(now)); if (!to) { yield; continue; }
      yield* drag(to, 9); for (let held = await look(page); held?.volleyAt; held = await look(page)) { const spot = await screen(...target(held)); if (spot) await mouse.move(spot[0], spot[1]); yield; }
      for (let i = 0; i < 4; i++) yield; await mouse.up(); continue;
    }
    if (orders.fire === false || now.now < now.readyAt - 120) { idle = 0; yield; continue; }
    if (idle++ < (orders.think ?? 6 + Math.floor(rand() * 18))) { yield; continue; }
    if (rand() < (orders.swap ?? .12) && await poke('.dds-next button')) { for (let i = 0; i < 8; i++) yield; continue; }
    const to = await screen(...aim); if (!to) { yield; continue; }
    // Drag up to the aim, hold it a moment (the chef's arm is up: the wearer's tell), let go.
    yield* drag(to, 8); for (let i = 0, hold = 7 + Math.floor(rand() * 8); i < hold; i++) yield;
    orders.onThrow?.(now.kind); await mouse.up(); idle = 0; for (let i = 0; i < 10; i++) yield;
  }
}

/**
 * A seat that is only a socket: it joins by room code, readies, answers the round's prepare, and throws, orders, taps and
 * wipes through the same held counters a phone sends. Used for the person whose phone is face down because they are wearing
 * the glasses, and to fill the room to its advertised thirty-two people without thirty-two browser pages.
 */
export class Puppet {
  view = null; base = null; id = null; roundId = null; lobbyId = null; seq = 0; actions = 0; held = { k: 'p', n: 0, f: [0, 1.6], m: 0, w: 0, s: 0, o: 0, c: 0 }; synced = null; threw = 0; ordered = 0; taps = 0;
  constructor(url, code, name) {
    const { WebSocket } = createRequire(import.meta.url)('ws'); this.name = name; this.socket = new WebSocket(url.replace(/^http/, 'ws') + '/ws'); this.socket.on('error', () => {});
    this.joined = new Promise((done, fail) => {
      this.socket.on('open', () => this.send('room.join', { code, name })); this.socket.on('close', () => { this.gone = true; fail(new Error(`${name} was dropped`)); });
      this.socket.on('message', data => {
        const packet = JSON.parse(data.toString());
        if (packet.type === 'room.welcome') { this.id = packet.playerId; this.lobbyId = packet.room?.lobbyId ?? this.lobbyId; done(this); }
        else if (packet.type === 'room.state') this.lobbyId = packet.room.lobbyId ?? this.lobbyId;
        else if (packet.type === 'round.prepare') { this.roundId = packet.roundId; this.synced = null; this.send('round.ready', { roundId: packet.roundId }); }
        else if (packet.type === 'game.snapshot') { this.base = packet.publicView.base ?? this.base; this.view = { ...packet.publicView, base: this.base }; this.now = packet.serverTime; }
        else if (packet.type === 'error') this.error = packet.reason;
      });
    });
    this.joined.catch(() => {});
  }
  send(type, payload = {}) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  ready() { this.send('room.ready', { ready: true, lobbyId: this.lobbyId }); }
  get me() { return this.base?.roster.findIndex(person => person.id === this.id) ?? -1; }
  hold(change) { Object.assign(this.held, change); if (this.roundId) this.send('input.state', { roundId: this.roundId, seq: ++this.seq, payload: this.held }); }
  act(type) { if (this.roundId && this.view) this.send('game.action', { roundId: this.roundId, actionId: String(++this.actions), retireThrough: this.actions - 1, payload: { type, turn: this.view.turn } }); }
  /** One frame of an eager chef: at the counter throw at the head when loaded and hold an aim in a volley; in the kitchen send an order; tap the big one; wipe when creamed. */
  step(rand = Math.random) {
    const view = this.view, me = this.me, row = view?.th[me]; if (!view || !row || view.phase !== 'live' || !view.base.throwers.includes(me)) return;
    // A phone that has just arrived takes up the counters the room already holds for it, so nothing is thrown by joining.
    if (this.synced !== view.turn) { this.synced = view.turn; this.hold({ n: view.kt[me * 6 + 3] ?? 0 }); }
    const aim = [(rand() - .5) * .5, 1.6 + (rand() - .5) * .4], counter = view.base.line.includes(me), flying = view.stage === 'warm' || view.stage === 'frenzy';
    if (row[7] && this.now >= row[7]) { if (this.now - row[7] > 1500) this.hold({ w: this.held.w + 1 }); }
    else if (view.stage === 'charge') { if (rand() < .25) { this.taps++; this.hold({ m: this.held.m + 1 }); } }
    else if (flying && !counter) { if (!view.kt[me * 6 + 1] && view.kt[me * 6] && rand() < .03) { this.ordered++; this.hold({ o: this.held.o + 1, c: Math.floor(rand() * 3) }); } }
    else if (view.volleyAt) this.hold({ a: aim });
    else if (flying && this.now >= row[0] && rand() < .06) { delete this.held.a; this.threw++; this.hold({ n: this.held.n + 1, f: aim }); }
    else if (this.held.a) { delete this.held.a; this.hold({}); }
  }
  close() { this.socket.close(); }
}
