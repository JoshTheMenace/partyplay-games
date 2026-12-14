/** A live two-screen solo room. Use an isolated server, set PLAYWRIGHT_CORE and run with node --import tsx. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage } from '../../../party-xr/tools/room.mjs';
import { unpackPose } from '../../../party-xr/src/pose.ts';

const { values: { port, out } } = parseArgs({ options: { port: { type: 'string' }, out: { type: 'string' } } });
if (!port || !out) throw Error('Use --port and --out for an isolated test room.');
mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:' + port, browser = await launch(), report = { moved: [], sizes: [] };
const tv = await openPage(browser), hand = await openPage(browser, { mobile: true, viewport: { width: 844, height: 390 } });
// Observe the room's own input and snapshots. A slow compositor can skip a whole punch between draws.
const strokes = { sent: [], received: [] };
for (const [page, event, pipe] of [[hand, 'framesent', 'sent'], [tv, 'framereceived', 'received']]) {
  page.on('websocket', socket => socket.on(event, ({ payload }) => {
    if (typeof payload !== 'string' || payload[0] !== '{') return;
    const message = JSON.parse(payload);
    const [stamp, packed] = message.type === 'input.state' ? [message.payload?.t, message.payload?.p]
      : message.type === 'game.snapshot' ? [message.publicView?.poseAt, message.publicView?.pose] : [];
    if (!packed || strokes[pipe].at(-1)?.stamp === stamp) return;
    const { hands, head } = unpackPose(packed);
    const reach = hands?.left && hands.right ? Math.round((head.p[2] - hands.left[2]) * 1000) : 0;
    strokes[pipe].push({ stamp, reach });
  }));
}
try {
  const code = report.code = await hostGame(tv, base, 'duck-duck-splat');
  await joinSeat(hand, base, code, 'Dee'); await claimHeadset(hand); await click(tv, 'Start game');
  await hand.waitForFunction(() => window.__dds?.view?.phase === 'ready');
  await captureStill(hand, out + '/ready.png');
  const box = await hand.locator('canvas[data-role=wearer]').boundingBox();
  await hand.touchscreen.tap(box.x + box.width / 2, box.y + box.height * .25);
  await hand.locator('.dds-pad').waitFor({ timeout: 10000 });
  const session = await hand.context().newCDPSession(hand);
  const input = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const point = async label => {
    const b = await hand.locator('[data-move="' + label + '"]').boundingBox();
    assert(b && b.width >= 44 && b.height >= 44);
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    assert.equal(await hand.evaluate(([x, y]) => document.elementFromPoint(x, y)?.dataset.move, [x, y]), label);
    return { id: 1, x, y };
  };
  const neutral = () => tv.waitForFunction(() => {
    const h = window.__dds.head;
    return h && Math.abs(h[0]) < .02 && Math.abs(h[1] - 1.6) < .02;
  }, null, { timeout: 5500 });
  for (const [label, axis, sign] of [['Left', 0, -1], ['Right', 0, 1], ['Duck', 1, -1]]) {
    await input('touchStart', [await point(label)]);
    await tv.waitForFunction(([axis, sign]) => sign * (window.__dds.head[axis] - (axis ? 1.6 : 0)) > .27, [axis, sign], { timeout: 5500 });
    report.moved.push([label, await tv.evaluate(() => window.__dds.head)]);
    await input(label === 'Right' ? 'touchCancel' : 'touchEnd', []); await neutral();
  }
  const punch = await point('Punch');
  for (const list of Object.values(strokes)) list.length = 0;
  await hand.touchscreen.tap(punch.x, punch.y);
  await hand.waitForTimeout(1400);
  report.punch = structuredClone(strokes);
  for (const [width, height] of [[844, 390], [568, 320], [320, 568], [390, 844]]) {
    await hand.setViewportSize({ width, height });
    for (const label of ['Left', 'Right', 'Duck', 'Punch']) await point(label);
    await captureStill(hand, out + '/live-' + width + '.png');
    report.sizes.push([width, height]);
  }
  for (const [pipe, samples] of Object.entries(report.punch)) {
    const peak = Math.max(...samples.map(s => s.reach));
    assert(peak > 520 && samples.some(s => s.reach > 0 && s.reach < peak - 100), 'Two hands must move forward on ' + pipe);
    assert.equal(samples.at(-1).reach, 0, 'Return to the normal pointer after punching');
  }
  assert.deepEqual([...tv.errors, ...hand.errors, ...tv.drops, ...hand.drops], []);
  console.log('Touch stand-in moves, cancels, springs back and punches with both hands. Four viewports fit.');
  report.passed = true;
} catch (error) {
  await captureStill(hand, out + '/failure.png').catch(() => {});
  report.error = error.message; throw error;
} finally {
  writeFileSync(out + '/report.json', JSON.stringify(report, null, 2));
  await browser.close();
}
