/**
 * Emulated-WebXR check: the real WebXR code path with no hardware.
 *
 * Starts a real room on a running build (TV page, phone page, headset page), and gives the headset page an emulated XR
 * device: Meta's Immersive Web Emulation Runtime (IWER), fetched from a CDN when this script runs and injected before the
 * page loads. It is never a dependency and never part of a build. The check then walks the foundation's session path and
 * writes report.json plus screenshots.
 *
 *   PLAYWRIGHT_CORE=<dir containing playwright-core> node packages/party-xr/tools/emulated-xr.mjs \
 *     --port 4410 --game xr-lab --via-picker "XR Lab" [--https-port 4411] [--out output/xr-prototypes/emulated/xr-lab]
 *     [--probe "<expression>"]   evaluated on the headset page once two eyes are drawing; its value goes into report.json
 *
 * What it proves: support detection, the lobby's one-tap "These are the glasses", a refused permission, session start from
 * the Enter button, stereo frames, head pose into the game and on to the TV mirror, hand pinch as select with the hand's
 * ray and fingertips, a controller trigger as select, hidden/visible, session end and re-entry.
 * What it cannot prove: anything about a real device (see README "What is unverified without hardware").
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep } from './room.mjs';

import { IWER_URL, xrInit } from './iwer.mjs';
const { values: args } = parseArgs({ options: { port: { type: 'string' }, 'https-port': { type: 'string' }, game: { type: 'string' }, 'via-picker': { type: 'string' }, out: { type: 'string' }, device: { type: 'string', default: 'metaQuest3' }, probe: { type: 'string' } } });
if (!args.port || !args.game) throw new Error('Usage: node packages/party-xr/tools/emulated-xr.mjs --port <port> --game <id> [--via-picker "<Title>"] [--https-port <port>] [--out <dir>]');
const out = args.out ?? `output/xr-prototypes/emulated/${args.game}`, base = `http://127.0.0.1:${args.port}`, headsetBase = args['https-port'] ? `https://127.0.0.1:${args['https-port']}` : base;
mkdirSync(out, { recursive: true });
const init = await xrInit(args.device);

const report = { runtime: IWER_URL, device: args.device, game: args.game, headsetOrigin: headsetBase, checks: [], errors: {} };
const check = (name, pass, detail) => { report.checks.push({ name, pass: !!pass, ...(detail === undefined ? {} : { detail }) }); console.log(pass ? 'ok  ' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail)); };
const browser = await launch();
try {
  const tv = await openPage(browser, { viewport: { width: 1024, height: 576 } }), glasses = await openPage(browser, { viewport: { width: 960, height: 540 }, https: true, init }), phone = await openPage(browser, { viewport: { width: 390, height: 844 }, mobile: true });
  // `input` is what the device reported, in its own tracking space (a game may have moved the wearer's rig in the world).
  const headset = () => glasses.evaluate(() => { const peek = window.__partyXrHeadset; return peek ? { state: peek.state, input: peek.local, pose: peek.pose, frames: peek.frames } : null; });
  const mirror = () => tv.evaluate(() => window.__partyXrMirror?.pose ?? null);
  const until = async (label, read, test, ms = 20000) => { let value; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { value = await read(); if (value && test(value)) return value; } throw new Error(`Timed out: ${label}. Last value: ${JSON.stringify(value)?.slice(0, 600)}`); };
  const device = (body, ...values) => glasses.evaluate(new Function('values', `const device = window.__xrDevice; ${body}`), values);

  const lookDown = () => device('device.quaternion.set(Math.sin(-.43), 0, 0, Math.cos(-.43));');
  const code = await hostGame(tv, base, args.game, { viaPicker: args['via-picker'] });
  await joinSeat(glasses, headsetBase, code, 'Glasses'); await joinSeat(phone, base, code, 'Sam');
  check('the headset page is a secure context with navigator.xr', await glasses.evaluate(() => isSecureContext && !!navigator.xr), { origin: headsetBase });
  const offered = await glasses.getByRole('button', { name: 'These are the glasses', exact: true }).waitFor({ timeout: 15000 }).then(() => true, () => false);
  check('lobby offers "These are the glasses" on a device with immersive support', offered);
  await captureStill(glasses, `${out}/01-lobby-glasses.png`);
  await claimHeadset(glasses, { standIn: false }); await readyPhone(phone);
  await tv.getByText('Everyone is ready').waitFor(); await captureStill(tv, `${out}/02-lobby-tv.png`);
  await click(tv, 'Start game');
  const idle = await until('headset mounted', headset, value => !!value.state.enters && value.frames > 2, 90000);
  check('before Enter: the 2D page previews, offers a session and is not worn', idle.state.link.status === 'idle' && !idle.state.standIn && idle.pose?.worn === false, { enters: idle.state.enters, support: idle.state.support });
  await captureStill(glasses, `${out}/03-before-enter.png`);

  // A refused permission is a message, not an exception; a second tap works.
  await glasses.evaluate(() => { const real = navigator.xr.requestSession.bind(navigator.xr); navigator.xr.requestSession = () => { navigator.xr.requestSession = real; return Promise.reject(new DOMException('Denied for the test', 'NotAllowedError')); }; });
  await glasses.getByRole('button', { name: /^Enter (VR|AR)$/ }).click();
  const refused = await until('refusal shown', headset, value => !!value.state.link.error);
  check('a refused permission leaves the page idle with a message', refused.state.link.status === 'idle', refused.state.link.error);
  await captureStill(glasses, `${out}/04-refused.png`);

  await glasses.getByRole('button', { name: /^Enter (VR|AR)$/ }).click();
  const started = await until('session presenting', headset, value => value.state.link.status === 'presenting' && value.input?.mode !== 'standin');
  check('Enter starts an immersive session', true, { mode: started.state.link.mode, blend: started.state.link.blend, features: started.state.link.features });
  // Liveness only: software WebGL on a busy box draws a few frames a second, which says nothing about a headset.
  const a = await headset(); await sleep(2000); const b = await headset();
  check('the session frame loop is running', b.frames - a.frames >= 2, { framesInTwoSeconds: b.frames - a.frames });
  const eyes = await device('const views = []; const session = device.activeSession; return { stereo: device.stereoEnabled, canvas: [device.appCanvas?.width, device.appCanvas?.height] };');
  check('the emulated device draws two eyes', eyes.stereo === true, eyes);
  // Optional: a game's own reading of the headset page while two eyes are being drawn (say, its draw calls), kept in the report.
  if (args.probe) { report.probe = await glasses.evaluate(new Function(`return (${args.probe});`)); console.log('probe', JSON.stringify(report.probe)); }
  await sleep(500); await captureStill(glasses, `${out}/05-in-session-stereo.png`);

  if (args.game === 'teapot-tiptoe') {
    // Stay level for longer than the default dwell, then deliberately pick a floor spot.
    await sleep(1400);
    check('looking straight ahead never places the house', (await headset()).pose.worn === false);
    await lookDown();
    const placed = await until('house placed by a steady look down', headset, value => value.pose.worn);
    check('looking down places the house without a pinch', placed.input.selects === a.input.selects);
    await captureStill(glasses, `${out}/05b-house-placed.png`);
  }
  await device('device.position.set(values[0], values[1], values[2]); device.quaternion.set(0, Math.sin(values[3] / 2), 0, Math.cos(values[3] / 2));', .3, 1.45, -.2, .6);
  const moved = await until('head pose follows the device', headset, value => Math.abs(value.input.head.p[0] - .3) < .02 && Math.abs(value.input.head.p[1] - 1.45) < .02);
  check('head pose from the XR frame reaches the game', true, { head: moved.input.head, worn: moved.pose.worn, mode: moved.pose.mode });
  const mirrored = await until('TV mirror shows the same pose', async () => ({ sent: (await headset()).pose, shown: await mirror() }), value => !!value.shown && value.shown.worn && value.shown.head.p.every((n, i) => Math.abs(n - value.sent.head.p[i]) < .03), 40000);
  check('the TV mirrors the head pose through the room server', true, { sent: mirrored.sent.head.p, shown: mirrored.shown.head.p });
  await captureStill(tv, `${out}/06-tv-mirror.png`);

  // A slow software device can spend an entire turn on the tracking checks. Menu pinches never count as pats.
  const town = args.game === 'tiny-town-tantrum';
  async function liveGiant() {
    const status = () => glasses.evaluate(() => { const v = window.__tttView; return v && { phase: v.phase, left: v.remainingMs, turn: v.turn }; });
    const ready = await until('giant ready for a gameplay pinch', status, v => v.phase === 'ready' || v.phase === 'live' && v.left > 20000, 50000);
    // The glasses start their own turn, without a pinch that the town would count as a pat. No phone can.
    if (ready.phase === 'ready') await glasses.evaluate(() => window.__tttStart());
    await phone.locator('.ttt-phone[data-phase="live"]').waitFor();
    await until('giant sees the live turn', status, v => v.phase === 'live');
    await until('hands open in town', headset, value => !!value.input.hands.right && !value.input.select);
    // Only the live, armed pose carries hand joints. A final ready-screen pose can still be on the TV.
    const before = await until('open right hand reaches the TV', mirror, value => value?.worn && !!value.hands?.right && !value.select);
    check('the giant is ready for hand actions', true, { turn: ready.turn, priorCount: before.selects });
    return before.selects;
  }
  if (town) await liveGiant();
  // Hands only: a pinch is the select, the ray comes from the hand, fingertips arrive.
  const hands = await until('hand tracked', headset, value => !!value.input.hands.right && value.input.rayFrom === 'hand');
  check('tracked hand: fingertip joints and a hand ray', true, { tip: hands.input.hands.right.tip, rayFrom: hands.input.rayFrom });
  const before = hands.input.selects; await device("device.hands.right.updatePinchValue(1);");
  const pinched = await until('pinch selects', headset, value => value.input.select && value.input.selects !== before);
  check('a pinch is the select, attributed to the pinching hand', pinched.input.selectHand === 'right', { selects: [before, pinched.input.selects], selectHand: pinched.input.selectHand, pinching: pinched.input.hands.right?.pinching });
  await until('TV sees the select', mirror, value => value.selects === pinched.input.selects); check('the select count reaches the TV', true);
  await device("device.hands.right.updatePinchValue(0);"); await until('pinch released', headset, value => !value.input.select); check('releasing the pinch releases the select', true);

  await device("device.hands.left.updatePinchValue(1);");
  const left = await until('left pinch selects', headset, value => value.input.select && value.input.selects !== pinched.input.selects);
  check('the other hand takes over without a second press', left.input.selectHand === 'left' && left.input.selects === (pinched.input.selects + 1) % 256);
  await device("device.hands.left.updatePinchValue(0);");
  const up = await until('left pinch released', headset, value => !value.input.select);
  check('the open left hand keeps the ray without another press', up.input.selectHand === 'left' && up.input.selects === left.input.selects);
  await device("device.primaryInputMode = 'controller';");
  const stick = await until('controller present', headset, value => !value.input.hands.right && !value.input.hands.left);
  const count = stick.input.selects; await device("device.controllers.right.updateButtonValue('trigger', 1);");
  const pulled = await until('trigger selects', headset, value => value.input.select && value.input.selects !== count);
  check('a controller, if one appears, also selects', pulled.input.selectHand === null && pulled.input.rayFrom === 'hand', { rayFrom: pulled.input.rayFrom });
  // Hide during a held selection. No animation frame or release event is guaranteed before the device sleeps.
  await device("device.updateVisibilityState('hidden');");
  const hidden = await until('hidden session is not worn', async () => ({ sent: (await headset()).pose, shown: await mirror() }), value => value.sent.worn === false && value.shown?.worn === false);
  check('glasses off (session hidden): the pose says not worn, on the headset and on the TV', true, { worn: hidden.sent.worn });
  check('hiding releases held input on both screens', !hidden.sent.select && !hidden.shown.select);
  await device("device.controllers.right.updateButtonValue('trigger', 0); device.primaryInputMode = 'hand';");
  if (args.game === 'teapot-tiptoe') await lookDown();
  await device("device.updateVisibilityState('visible');"); await until('visible again', headset, value => value.pose.worn === true); check('glasses back on: worn again', true);

  await until('hands restored', headset, value => !!value.input.hands.right && !value.input.select);
  const prior = town ? await liveGiant() : 0;
  await device("device.hands.right.updatePinchValue(1);");
  const last = await until('hold during direct end', headset, value => value.input.select);
  // The town publishes only active gameplay presses. Verify that final press before checking its release.
  const mirrorCount = town ? (prior + 1) % 256 : last.input.selects;
  if (town) await until('last pat held on TV', mirror, v => v?.worn && v.select && v.selects === mirrorCount);
  await device('return device.activeSession.end();');
  const ended = await until('session ended', headset, value => value.state.link.status === 'idle' && value.pose.worn === false);
  check('session end returns to the 2D page, idle and not worn', !!ended.state.enters);
  const released = await until('mirror releases on direct end', mirror, value => value && !value.worn && !value.select);
  check('ending mid-pinch stops the old press and keeps the count', !ended.pose.select && ended.pose.selects === last.input.selects && released.selects === mirrorCount, { raw: last.input.selects, after: ended.pose.selects, expected: mirrorCount, mirrored: released.selects });
  await device("device.hands.right.updatePinchValue(0);");
  await captureStill(glasses, `${out}/07-after-exit.png`);
  await glasses.getByRole('button', { name: /^Enter (VR|AR)$/ }).click();
  if (args.game === 'teapot-tiptoe') await lookDown();
  await until('re-entered', headset, value => value.state.link.status === 'presenting' && value.pose.worn === true); check('re-entry on the same page works', true);
  await sleep(400);
  const resumed = await headset();
  check('re-entering with open hands produces no extra pinch', !resumed.pose.select && resumed.pose.selects === last.input.selects);
  await captureStill(glasses, `${out}/08-re-entered.png`); await captureStill(tv, `${out}/09-tv-after-re-entry.png`);
  report.errors = { tv: tv.errors, glasses: glasses.errors, phone: phone.errors };
  check('no page errors', !tv.errors.length && !glasses.errors.length && !phone.errors.length, report.errors);
} catch (error) { check('run completed', false, String(error?.message ?? error).slice(0, 900)); }
finally { await browser.close(); }
report.passed = report.checks.every(item => item.pass);
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
console.log(`\n${report.checks.filter(item => item.pass).length}/${report.checks.length} checks passed. Report: ${out}/report.json`);
process.exitCode = report.passed ? 0 : 1;
