/**
 * Records the demo video from the dev stage (dev/demo.html): one room on a manual clock and four real client views of it
 * (TV mirror, stand-in headset, two phones). Every video frame is one simulation step (1/30 s) and one screenshot, so
 * software WebGL cannot make it stutter. The stage is served as a static build: a dev server would reload it whenever any
 * imported file changed. Run from the platform root:
 *   npx vite build --config packages/games/teapot-tiptoe/dev/vite.config.mjs --outDir /tmp/teapot-stage --emptyOutDir && cp -r public/fonts /tmp/teapot-stage/
 *   npx vite preview --config packages/games/teapot-tiptoe/dev/vite.config.mjs --outDir /tmp/teapot-stage --port 4425 --host 127.0.0.1 --strictPort &
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --port 4425 --out output/xr-prototypes/teapot-tiptoe
 * The seeker and the two phone mice are scripted with knowledge of where every mouse is: it is choreography to show each
 * rule once, not a player. The pages themselves get exactly what the rules send them. No sound is recorded.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { GL_ARGS, playwright } from '../../../party-xr/tools/room.mjs';
import { route } from '../src/bot.ts';
import { HOLES, KINDS, inSight, standable } from '../src/model.ts';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const port = arg('port', '4425'), out = arg('out', 'output/xr-prototypes/teapot-tiptoe'), seed = arg('seed', '7'), frames = `${out}/demo-frames`, limit = Number(arg('frames', '0'));
// --dry rehearses the script without pictures: the same steps, waiting only for the stand-in (whose pose and pinches feed the rules).
const dry = process.argv.includes('--dry');
rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
const browser = await playwright().chromium.launch({ headless: true, args: GL_ARGS });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, hasTouch: true, reducedMotion: 'reduce' });
// The views are drawn larger than they are shown, so the stage's own downscaling smooths edges: no antialiasing needed.
await context.addInitScript(`try { localStorage.setItem('party.sceneQuality', 'low'); } catch {}`);
const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [], spent = { step: 0, draw: 0, shoot: 0, script: 0 };
page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
await page.goto(`http://127.0.0.1:${port}/demo.html?seed=${seed}`);
const frameOf = part => page.frames().find(frame => frame.url().includes(part)), hs = () => frameOf('view=headset');
await page.waitForFunction(() => window.__demo && [...document.querySelectorAll('iframe')].every(frame => frame.contentDocument?.readyState === 'complete'));
for (const part of ['view=tv', 'view=headset']) await frameOf(part).waitForSelector('[data-ready="true"]', { timeout: 120000 });
const demo = await page.evaluate(() => ({ wearer: window.__demo.wearer, hiders: window.__demo.hiders, names: Object.fromEntries(window.__room.players.map(player => [player.id, player.name])) }));
const [mayaId, leoId] = demo.hiders, who = id => demo.names[id], log = (...parts) => console.log(`[${String(shot).padStart(4)}]`, ...parts);

/* One video frame: pose the stand-in, step the room, let every view draw it (one call into the stage), photograph it. */
let shot = 0, began = Date.now(), pending = null, last = null;
let mark = Date.now(); const lap = key => { const now = Date.now(); spent[key] += now - mark; mark = now; };
/* Frames come from the browser's screencast, far cheaper than a screenshot under software WebGL. Chrome sends one frame and
 * waits for its acknowledgement before capturing the next, so acknowledging only after a step has been drawn yields exactly
 * one picture of each step. */
const arrived = [], waiting = []; let held = null;
cdp.on('Page.screencastFrame', frame => { const next = waiting.shift(); if (next) next(frame); else arrived.push(frame); });
const picture = () => arrived.length ? Promise.resolve(arrived.shift()) : new Promise(resolve => waiting.push(resolve));
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, everyNthFrame: 1 }); held = await picture();
async function snap() {
  lap('script'); last = await page.evaluate(([pose, only]) => window.__demo.frame(pose, only), [pending, dry]); pending = null; lap('draw');
  if (dry) shot++; else { await cdp.send('Page.screencastFrameAck', { sessionId: held.sessionId }); held = await picture(); writeFileSync(`${frames}/f${String(shot++).padStart(5, '0')}.jpg`, Buffer.from(held.data, 'base64')); } lap('shoot');
  if (limit && shot >= limit) throw new Error('frame limit');
}
/** Play `seconds`, calling `each(progress 0…1, world)` before every frame. `each` may return true to stop early. */
const noted = new Set(), timeline = [];
async function play(seconds, each) {
  const count = Math.round(seconds * 30);
  for (let i = 0; i < count; i++) {
    const now = await world();
    for (const [n, t] of now.fx) if (!noted.has(`${now.turn}:${n}`)) { noted.add(`${now.turn}:${n}`); timeline.push({ frame: shot, second: +(shot / 30).toFixed(1), event: t }); log('event', t); }
    if (each && await each((i + 1) / count, now) === true) break; await snap();
  }
}
const caption = text => page.evaluate(value => window.__demo.caption.set(value), text);
/** The room as of the last frame. */
const world = async () => last ?? (last = await page.evaluate(() => window.__demo.world()));
const ease = t => (1 - Math.cos(Math.min(1, Math.max(0, t)) * Math.PI)) / 2, mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/* The seeker: a head position and a point being looked at, both in the parlour's frame, pushed to the stand-in each frame. */
let stage = [0, 0, 0, 0]; const seeker = { head: [0, 1.15, 1.23], at: [0, 0, 0] };
const toRig = ([x, y, z]) => [stage[0] + x * Math.cos(stage[3]) + z * Math.sin(stage[3]), stage[1] + y, stage[2] - x * Math.sin(stage[3]) + z * Math.cos(stage[3])];
const standIn = (method, ...args) => hs().evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
function look() { const h = toRig(seeker.head), t = toRig(seeker.at), d = [t[0] - h[0], t[1] - h[1], t[2] - h[2]]; pending = { lean: h, yaw: Math.atan2(-d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])) }; }
/** Move the head and the gaze smoothly over `seconds`; `at` may be a function of the world, to follow something. */
async function glide(seconds, head, at, each) { const from = [...seeker.head], was = [...seeker.at]; await play(seconds, async (t, w) => { seeker.head = mix(from, head ?? from, ease(t)); seeker.at = mix(was, typeof at === 'function' ? at(w) : at ?? was, ease(Math.min(1, t * 1.6))); await look(); return each?.(t, w); }); }
/** Point the hand ray down the middle of the view (where the seeker is staring) and pinch. */
async function pinch() { await standIn('aim', 0, 0); await snap(); await snap(); await standIn('tap'); await snap(); await snap(); await standIn('aim', null); }
/** A head position with a clear line of sight to a spot, preferring where the seeker already stands. */
const STATIONS = [[0, 1.05, 1.3], [.95, 1.0, 1.0], [-.95, 1.0, 1.0], [1.3, .95, .1], [-1.3, .95, .1], [.9, 1.0, -1.0], [-.9, 1.0, -1.0], [0, 1.2, -1.3]];
const vantage = (x, z, tall = .09) => [seeker.head, ...STATIONS].find(head => inSight(head, x, z, tall)) ?? [x * .4, 1.7, z * .4 + .5];

/* A phone mouse: its stick is dragged and its buttons tapped with real touch points, so the thumbs can overlap. */
const touches = new Map();
async function touch(id, point) {
  const before = touches.size, was = touches.get(id); if (point && was && Math.hypot(point.x - was.x, point.y - was.y) < .5 || !point && !was) return;
  if (point) touches.set(id, point); else touches.delete(id);
  const touchPoints = [...touches].map(([key, { x, y }]) => ({ x, y, id: key, radiusX: 3, radiusY: 3, force: 1 }));
  await cdp.send('Input.dispatchTouchEvent', { type: !touches.size ? 'touchEnd' : touches.size > before ? 'touchStart' : 'touchMove', touchPoints });
}
function phone(id, finger) {
  const frame = () => frameOf(`as=${id}`), self = {
    id, path: [], still: 0, hot: 0, pad: null,
    async stick(x, y) {
      if (!x && !y) return touch(finger, null);
      // The pad does not move during a turn: measure it once, on the stage's scale.
      if (!self.pad) { const pad = frame().locator('.kp-steer-pad'), box = await pad.count() ? await pad.boundingBox() : null; if (!box) return; const scale = box.width / await pad.evaluate(node => node.getBoundingClientRect().width); self.pad = { x: box.x + box.width / 2, y: box.y + box.height / 2, reach: (Math.min(box.width, box.height) - 56 * scale) / 2 * .97 }; }
      if (!touches.has(finger)) await touch(finger, { x: self.pad.x, y: self.pad.y });
      await touch(finger, { x: self.pad.x + x * self.pad.reach, y: self.pad.y + y * self.pad.reach });
    },
    async tap(pattern) { const button = frame().getByRole('button', { name: pattern }).first(); if (!await button.count() || !await button.isEnabled()) return false; const box = await button.boundingBox(); await touch(finger + 10, { x: box.x + box.width / 2, y: box.y + box.height / 2 }); await touch(finger + 10, null); return true; },
    /** Head for a spot along the floor grid. `asProp` refuses a way that passes under a table, where a disguise does not fit. */
    go(me, x, z, asProp = false) { const path = route(me.x, me.z, x, z); if (asProp && path.slice(0, -1).some(([px, pz]) => !standable(px, pz, true))) return false; self.path = path; return true; },
    /** One frame of scurrying along the path. `freeze` lets go of the stick. */
    async step(me, freeze = false) {
      while (self.path.length > 1 && Math.hypot(self.path[0][0] - me.x, self.path[0][1] - me.z) < .035) self.path.shift();
      const [x, z] = self.path[0] ?? [me.x, me.z], dx = x - me.x, dz = z - me.z, far = Math.hypot(dx, dz);
      if (freeze || far < .02 || me.caught) return self.stick(0, 0);
      return self.stick(dx / far, dz / far);
    },
    arrived: me => !self.path.length || Math.hypot(self.path.at(-1)[0] - me.x, self.path.at(-1)[1] - me.z) < .03,
  };
  return self;
}
const maya = phone(mayaId, 1), leo = phone(leoId, 2);
/** Maya plays like a careful person: fetch crumbs as a prop, and let go of the stick a beat after the light comes near. */
async function mayaPlays(w, hunt = true) {
  const me = w.hiders[mayaId]; if (!me || me.caught) return maya.stick(0, 0);
  maya.hot = me.watch >= 2 ? maya.hot + 1 : 0; maya.still = me.watch >= 2 ? 24 : Math.max(0, maya.still - 1);
  if (maya.arrived(me)) {
    const reach = spot => route(me.x, me.z, spot.x, spot.z).length, targets = (me.carry ? HOLES.map(hole => ({ x: hole.x, z: hole.z })) : w.crumbs).sort((a, b) => reach(a) - reach(b));
    if (!targets.some(target => maya.go(me, target.x, target.z, hunt))) maya.go(me, me.x, me.z);
  }
  // A person needs about a quarter of a second to let go.
  await maya.step(me, hunt && (maya.hot > 7 || me.watch < 2 && maya.still > 0));
}

try {
  /* 1 · Handoff: the TV names the wearer; the stand-in looks at the floor and puts the parlour down. */
  await caption(`${who(demo.wearer)} puts on the glasses and looks at the floor`);
  await play(1.2);
  await play(2.2, t => standIn('aim', -.55 + .55 * ease(t), -.3 + .3 * ease(t)));
  await caption('A pinch puts the dollhouse parlour down'); await play(.5); await pinch();
  await hs().waitForFunction(() => window.__teapotTiptoe?.placed); stage = await hs().evaluate(() => window.__teapotTiptoe.stage);
  await play(1.4); await page.waitForFunction(() => window.__room.state.turns.phase === 'ready').catch(() => {});
  /* 2 · Ring the bell. */
  await caption('Pinch Start to ring the bell'); await play(.6);
  const [bx, by] = await hs().evaluate(() => window.__teapotTiptoe.button('start')); await play(.7, t => standIn('aim', bx * ease(t), by * ease(t))); await standIn('tap'); await snap(); await snap(); await standIn('aim', null);
  let w = await world(); if (w.sub !== 'hide') throw new Error(`the bell did not start the turn (${w.phase}/${w.sub})`);
  /* 3 · Seven seconds to hide: Leo runs to stand beside a real teapot, Maya grabs a crumb. */
  await caption('Seven seconds to hide. The seeker sees only a dust sheet');
  const teapot = w.props.filter(prop => prop.kind === 0).map(prop => ({ ...prop, far: route(w.hiders[leoId].x, w.hiders[leoId].z, prop.x, prop.z).length })).filter(prop => inSight(STATIONS[0], prop.x, prop.z, .09)).sort((a, b) => a.far - b.far)[0] ?? w.props[0];
  const beside = [[.085, 0], [-.085, 0], [0, .085], [0, -.085]].map(([dx, dz]) => [teapot.x + dx, teapot.z + dz]).filter(([x, z]) => standable(x, z, true, .04)).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0] ?? [teapot.x, teapot.z + .09];
  leo.go(w.hiders[leoId], ...beside); log('Leo heads for the teapot at', teapot.x.toFixed(2), teapot.z.toFixed(2));
  await play(8, async (t, now) => {
    if (now.sub === 'hunt') return true;
    await mayaPlays(now, false); await leo.step(now.hiders[leoId]);
    // Both are in disguise before the sheet comes off.
    if (now.hiders[leoId].kind < 0 && (leo.arrived(now.hiders[leoId]) || t > .78)) await leo.tap(/^Disguise$/);
    if (now.hiders[mayaId].kind < 0 && t > .8) await maya.tap(/^Disguise$/);
  });
  w = await world(); log('hunt begins; Leo is a', KINDS[w.hiders[leoId].kind], 'Maya is a', KINDS[w.hiders[mayaId].kind]);
  const kindOf = id => { const kind = KINDS[w.hiders[id].kind] ?? 'prop'; return kind === 'books' ? 'stack of books' : kind; };

  /* 4 · Freeze when watched: the light sweeps onto Maya; she lets go of the stick until it has passed. */
  await caption(`The hunt is on. On the phones, dark floor is hidden from the seeker`);
  await glide(2.4, STATIONS[0], [0, 0, -.1], (t, now) => mayaPlays(now));
  await caption(`Freeze when watched: Maya’s ${kindOf(mayaId)} holds still while the light is on it`);
  await glide(1.6, vantage(w.hiders[mayaId].x, w.hiders[mayaId].z), now => [now.hiders[mayaId].x, .03, now.hiders[mayaId].z], (t, now) => mayaPlays(now));
  await glide(2.6, null, now => [now.hiders[mayaId].x, .03, now.hiders[mayaId].z], (t, now) => mayaPlays(now));
  /* 5 · A teapot that keeps sliding is spotted. */
  w = await world(); const across = [-Math.sign(w.hiders[leoId].x || 1) * .12, w.hiders[leoId].z > 0 ? -.1 : .12]; if (!leo.go(w.hiders[leoId], ...across, true)) leo.go(w.hiders[leoId], ...across);
  await caption(`Leo’s ${kindOf(leoId)} keeps sliding…`);
  await glide(1.8, vantage(w.hiders[leoId].x, w.hiders[leoId].z), now => [now.hiders[leoId].x, .04, now.hiders[leoId].z], async (t, now) => { await mayaPlays(now); await leo.step(now.hiders[leoId]); });
  await play(4, async (t, now) => { seeker.at = [now.hiders[leoId].x, .04, now.hiders[leoId].z]; await look(); await mayaPlays(now); await leo.step(now.hiders[leoId]); if (now.fx.some(([, t]) => t === 'spot')) return true; });
  await caption('…and a prop that moves under the stare is spotted'); log('spotted:', (await world()).fx.some(([, t]) => t === 'spot'));
  // Leo bolts for the nearest wall; the seeker's eyes follow.
  w = await world(); leo.go(w.hiders[leoId], w.hiders[leoId].x + (w.hiders[leoId].x > 0 ? -.3 : .3), w.hiders[leoId].z + .12);
  await play(1.5, async (t, now) => { seeker.at = mix(seeker.at, [now.hiders[leoId].x, .03, now.hiders[leoId].z], .35); await look(); await mayaPlays(now); await leo.step(now.hiders[leoId]); });
  /* 6 · Point and pinch: caught. */
  await caption('Point and pinch: caught!');
  await play(.4, async (t, now) => { seeker.at = [now.hiders[leoId].x, .03, now.hiders[leoId].z]; await look(); await leo.stick(0, 0); await mayaPlays(now); });
  await pinch(); log('caught:', (await world()).hiders[leoId].caught);
  await play(2.4, (t, now) => mayaPlays(now));
  /* 7 · A wrong poke costs time. */
  w = await world(); const others = Object.values(w.hiders).filter(h => !h.caught), decoy = w.props.filter(prop => inSight(seeker.head, prop.x, prop.z, .09) && others.every(h => Math.hypot(h.x - prop.x, h.z - prop.z) > .22)).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] ?? w.props[0];
  await caption('A real prop is just a prop…'); await glide(1.6, null, [decoy.x, .045, decoy.z], (t, now) => mayaPlays(now)); await pinch();
  await caption('…and a wrong poke costs six seconds'); await play(2.2, (t, now) => mayaPlays(now));
  /* 8 · Lean and crouch: what is under a table shows only from down low. */
  await caption('Tables hide what is under them, until the seeker crouches');
  await glide(3, [1.05, .3, .5], [-.06, .03, -.05], (t, now) => mayaPlays(now)); await play(1.6, (t, now) => mayaPlays(now));
  await glide(2.6, [1.25, .95, -.5], [0, 0, 0], (t, now) => mayaPlays(now));
  /* 9 · A squeak pays, and gives the mouse away. */
  w = await world(); await caption(`Maya squeaks for points. The seeker hears where it came from`);
  await maya.tap(/^Squeak \+/); await play(.8, (t, now) => mayaPlays(now));
  await glide(1.8, vantage(w.hiders[mayaId].x, w.hiders[mayaId].z), now => [now.hiders[mayaId].x, .03, now.hiders[mayaId].z], (t, now) => mayaPlays(now)); await play(1.6, (t, now) => mayaPlays(now));
  /* 10 · The rest of the clock: walk round the room after the last mouse. */
  await caption('Everyone else keeps carrying crumbs to the mouse holes');
  for (let lap = 0; (w = await world()).sub === 'hunt'; lap++) {
    const bot = Object.values(w.hiders).find(h => h.bot && !h.caught), station = STATIONS[[5, 7, 6, 4, 2, 0][lap % 6]];
    await glide(3.2, station, now => { const b = bot && now.hiders[bot.id]; return b ? [b.x, .03, b.z] : [0, 0, 0]; }, async (t, now) => { await mayaPlays(now); return now.sub !== 'hunt'; });
  }
  /* 11 · Recap, then the next wearer. */
  await caption(`Time! Survivors are revealed and everyone scores`); await maya.stick(0, 0); await leo.stick(0, 0);
  await glide(3.5, [0, 1.25, 1.35], [0, 0, 0]); await play(3.2);
  await caption('Then the glasses go to the next person'); await play(1.4, (t, now) => now.phase === 'handoff'); await play(2.6);
} catch (error) { if (error.message !== 'frame limit') { console.error(error); process.exitCode = 1; } }
finally {
  log(`captured in ${Math.round((Date.now() - began) / 1000)} s`, JSON.stringify(spent), errors.length ? errors.slice(0, 5) : 'no page errors');
  if (!dry) writeFileSync(`${out}/demo-capture.json`, JSON.stringify({ timeline, frames: shot, seconds: +(shot / 30).toFixed(1), seed, errors, captureSeconds: Math.round((Date.now() - began) / 1000), final: last }, null, 2));
  await browser.close();
  if (shot > 30 && !dry) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${frames}/f%05d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', `${out}/demo.mp4`], { stdio: 'inherit' });
}
