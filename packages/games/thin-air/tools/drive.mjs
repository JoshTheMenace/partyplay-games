/**
 * Drives the wearer's seat on a stand-in headset page, for QA and the demo. Everything goes through the stand-in's own
 * scripting hook (`window.__partyXrStandIn`: look, aim, press, release, tap), the aim targets Thin Air publishes for its
 * in-world controls (`window.__thinAirTargets`) and the stand-in's pen depth (`window.__thinAirPen.depth`, the scripted
 * mouse wheel), so a scripted pinch travels the same path as a hand.
 */
export const sleep = ms => new Promise(done => setTimeout(done, ms));
/** Wait at least `ms` and at least one rendered frame of the page, so a slow page never misses a scripted press. */
export const frames = page => ms => page.evaluate(wanted => new Promise(done => { const end = performance.now() + wanted, tick = () => performance.now() >= end ? done() : requestAnimationFrame(tick); requestAnimationFrame(tick); }), ms);
const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
/** What the glasses publish for scripts: the secret word and cards of this seat, which panel is up, and where every control is. */
export const targets = page => page.evaluate(() => window.__thinAirTargets?.() ?? null);
const DESK = ['colors', 'undo', 'clear', 'done'];
/** How far down the palette is with the default tuning (radians). */
export const DOWN = -.72;
/** The stand-in camera, to turn a point in front of the head into a spot on the view. */
export const VIEW = { fov: 56, aspect: 16 / 9 };
/** A point `[right, up, forward]` in metres from the wearer's eyes, as `[x, y, depth]` for `draw`. */
export function ahead([right, up, forward], view = VIEW) { const tan = Math.tan(view.fov * Math.PI / 360); return [right / (forward * tan * view.aspect), up / (forward * tan), Math.hypot(right, up, forward)]; }
/** Turn the head's pitch smoothly, as a person glancing down at the palette would. */
export async function nod(page, pitch, wait = frames(page)) {
  const from = await page.evaluate(() => window.__partyXrStandIn.pitch), yaw = await page.evaluate(() => window.__partyXrStandIn.yaw);
  for (let step = 1; step <= 8; step++) { const t = step / 8, eased = t * t * (3 - 2 * t); await standIn(page, 'look', yaw, from + (pitch - from) * eased); await wait(33); }
}
/**
 * Aim at a named in-world control and pinch it. `pick` is `unlock`, `card`, `other`, `skip`, `again`, `tune`, `undo`,
 * `clear`, `done`, or `colors` / `tuneKeys` with an index. The palette answers only while the wearer looks down at it, so
 * those glance down first and back to where the head was afterwards.
 */
export async function pinch(page, pick, index, wait = frames(page)) {
  const desk = DESK.includes(pick), pitch = await page.evaluate(() => window.__partyXrStandIn.pitch);
  if (desk) await nod(page, DOWN, wait);
  for (let attempt = 0; attempt < 40; attempt++) {
    const at = await page.evaluate(([name, i, needsDesk]) => { const all = window.__thinAirTargets?.(); if (!all || needsDesk && !all.desk) return null; return (i === null ? all[name] : all[name][i]) ?? null; }, [pick, index ?? null, desk]);
    if (at) { await standIn(page, 'aim', at[0], at[1]); await wait(200); await standIn(page, 'tap'); await wait(260); if (desk) await nod(page, pitch, wait); return; }
    await wait(150);
  }
  throw new Error(`The in-world control ${pick}${index ?? ''} never appeared.`);
}
/**
 * Draw strokes (see shapes.mjs) with the pinch held. A point is `[x, y]` on the view (−1…1, y up) or `[x, y, depth]` with
 * the pen that many metres from the eye. `speed` is view units a second; `wait(ms)` defaults to waiting for rendered
 * frames, and a recorder passes one that steps its own clock. `scale` and `shift` place the drawing on the view;
 * `color: false` keeps the current pen.
 */
export async function draw(page, strokes, { speed = 1.1, step = 33, wait = frames(page), scale = 1, shift = [0, 0], color = true } = {}) {
  let current = -1;
  const aim = ([x, y, depth]) => page.evaluate(([px, py, pd]) => { window.__partyXrStandIn?.aim(px, py); if (pd !== null) window.__thinAirPen?.depth(pd); }, [x * scale + shift[0], y * scale + shift[1], depth ?? null]);
  for (const [tint, points] of strokes) {
    if (color && tint !== current) { current = tint; await pinch(page, 'colors', tint, wait); }
    await aim(points[0]); await wait(step * 3); await standIn(page, 'press');
    // Whatever interrupts a stroke, the pinch is let go: a held pinch would swallow the next press.
    try {
      await wait(step * 2);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], steps = Math.max(1, Math.round(Math.hypot((b[0] - a[0]) * scale, (b[1] - a[1]) * scale, ((b[2] ?? 0) - (a[2] ?? 0)) * 2) / speed * 1000 / step));
        for (let s = 1; s <= steps; s++) { const t = s / steps; await aim([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, b[2] === undefined ? undefined : (a[2] ?? b[2]) + (b[2] - (a[2] ?? b[2])) * t]); await wait(step); }
      }
      await wait(step * 2);
    } finally { await standIn(page, 'release'); }
    await wait(step * 5);
  }
}
/** The first-time lesson, by doing what it asks: a line, a colour, Undo, Done. Returns once the cards are up. */
export async function lesson(page, wait = frames(page)) {
  const step = async n => { for (let i = 0; i < 60; i++) { const now = await targets(page); if (!now || now.lesson === null || now.lesson >= n) return; await wait(100); } throw new Error(`The lesson never reached step ${n + 1}.`); };
  await step(0); await draw(page, [[1, [[-.3, .0, .5], [-.1, .16, .5], [.1, -.02, .5], [.3, .14, .5]]]], { wait, color: false, speed: .9 }); await step(1);
  await pinch(page, 'colors', 2, wait); await step(2); await pinch(page, 'undo', undefined, wait); await step(3); await pinch(page, 'done', undefined, wait);
  for (let i = 0; i < 60; i++) { const now = await targets(page); if (now?.choices) return; await wait(100); }
  throw new Error('The cards never came up after the lesson.');
}
/** Flip through the cards (one is shown at a time) to the one `want(word, index)` accepts, and pinch it. Returns the word. */
export async function pickCard(page, want = () => true, wait = frames(page)) {
  for (let flips = 0; flips < 8; flips++) {
    const now = await targets(page); if (!now?.choices) { await wait(150); continue; }
    const word = now.choices[now.shown]; if (want(word, now.shown) || flips >= now.choices.length) { await pinch(page, 'card', undefined, wait); return word; }
    await pinch(page, 'other', undefined, wait);
  }
  throw new Error('No card to pick.');
}
/** Type a guess on a phone page (or a phone pane of the sandbox) and send it. */
export async function guess(scope, text) {
  await scope.getByPlaceholder('Type a guess').fill(text); await scope.getByRole('button', { name: 'Guess', exact: true }).click();
}
