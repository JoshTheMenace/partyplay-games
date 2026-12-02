/**
 * Drives the wearer's seat on a stand-in headset page, for QA and the demo. Everything goes through the stand-in's own
 * scripting hook (`window.__partyXrStandIn`: look, aim, press, release) and the aim targets Thin Air publishes for its
 * in-world controls (`window.__thinAirTargets`), so a scripted pinch travels the same path as a mouse.
 */
export const sleep = ms => new Promise(done => setTimeout(done, ms));
/** Wait at least `ms` and at least one rendered frame of the page, so a slow page never misses a scripted press. */
export const frames = page => ms => page.evaluate(wanted => new Promise(done => { const end = performance.now() + wanted, tick = () => performance.now() >= end ? done() : requestAnimationFrame(tick); requestAnimationFrame(tick); }), ms);
const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
const PALETTE = ['colors', 'undo', 'clear', 'done'];
/** Turn the head's pitch smoothly, as a person glancing down at the palette would. */
async function nod(page, pitch, wait) {
  const from = await page.evaluate(() => window.__partyXrStandIn.pitch), yaw = await page.evaluate(() => window.__partyXrStandIn.yaw);
  for (let step = 1; step <= 8; step++) { const t = step / 8, eased = t * t * (3 - 2 * t); await standIn(page, 'look', yaw, from + (pitch - from) * eased); await wait(33); }
}
/**
 * Aim at a named in-world control and pinch it. `pick` is `unlock`, `undo`, `clear`, `done`, or `cards` / `colors` with an
 * index. The palette answers only while the wearer looks down at it, so those glance down first and back up afterwards.
 */
export async function pinch(page, pick, index, wait = frames(page)) {
  const palette = PALETTE.includes(pick);
  if (palette) await nod(page, -.5, wait);
  for (let attempt = 0; attempt < 40; attempt++) {
    const at = await page.evaluate(([name, i, needsDesk]) => { const all = window.__thinAirTargets?.(); if (!all || needsDesk && !all.desk) return null; return (i === null ? all[name] : all[name][i]) ?? null; }, [pick, index ?? null, palette]);
    if (at) { await standIn(page, 'aim', at[0], at[1]); await wait(200); await standIn(page, 'tap'); await wait(260); if (palette) await nod(page, 0, wait); return; }
    await wait(150);
  }
  throw new Error(`The in-world control ${pick}${index ?? ''} never appeared.`);
}
/**
 * Draw strokes (see shapes.mjs) with the pinch held. `speed` is view units a second; `wait(ms)` defaults to waiting for
 * rendered frames, and a recorder passes one that steps its own clock. `scale` and `shift` place the drawing on the view; `color: false` keeps the current pen.
 */
export async function draw(page, strokes, { speed = 1.1, step = 33, wait = frames(page), scale = 1, shift = [0, 0], color = true } = {}) {
  let current = -1;
  for (const [tint, points] of strokes) {
    if (color && tint !== current) { current = tint; await pinch(page, 'colors', tint, wait); }
    const at = point => [point[0] * scale + shift[0], point[1] * scale + shift[1]];
    await standIn(page, 'aim', ...at(points[0])); await wait(step * 3); await standIn(page, 'press');
    // Whatever interrupts a stroke, the pinch is let go: a held pinch would swallow the next press.
    try {
      await wait(step * 2);
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = at(points[i - 1]), [bx, by] = at(points[i]), steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / speed * 1000 / step));
        for (let s = 1; s <= steps; s++) { await standIn(page, 'aim', ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps); await wait(step); }
      }
      await wait(step * 2);
    } finally { await standIn(page, 'release'); }
    await wait(step * 5);
  }
}
/** Type a guess on a phone page (or a phone pane of the sandbox) and send it. */
export async function guess(scope, text) {
  await scope.getByPlaceholder('Type a guess').fill(text); await scope.getByRole('button', { name: 'Guess', exact: true }).click();
}
