/**
 * Play a real game with one simulated hand, no controller and no game-action injection.
 * node --import tsx packages/party-xr/tools/one-hand.mjs --port 4410 --https-port 4411 --game thin-air --hand left
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Euler, Quaternion, Vector3 } from 'three';
import { IWER_URL, xrInit } from './iwer.mjs';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep } from './room.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string' }, 'https-port': { type: 'string' }, game: { type: 'string' }, out: { type: 'string' }, hand: { type: 'string', default: 'right' } } });
const { game, port, hand } = args;
if (hand !== 'left' && hand !== 'right') throw new Error('Supply --hand left or --hand right.');
const other = hand === 'left' ? 'right' : 'left';
if (!port || !game || !/^[a-z0-9-]+$/.test(game)) throw new Error('Supply --port and --game.');
const { default: play, people = ['Oskar', 'Mira'] } = await import(`../../games/${game}/tools/qa-hand.mjs`);
const out = args.out ?? `output/xr-prototypes/${hand === 'left' ? 'hand-left' : 'hand'}/${game}`, base = `http://127.0.0.1:${port}`, secure = args['https-port'] ? `https://127.0.0.1:${args['https-port']}` : base;
mkdirSync(out, { recursive: true });
const init = await xrInit('metaQuest3', true, hand);
const report = { game, runtime: IWER_URL, device: 'metaQuest3', hand, checks: [], samples: [] };
function check(name, value, detail) {
  report.checks.push({ name, ok: !!value, detail });
  console.log(value ? 'PASS' : 'FAIL', name, JSON.stringify(detail ?? ''));
  assert(value, name);
}
async function until(label, read, accept, limit = 34000) {
  let value;
  const end = Date.now() + limit;
  do {
    value = await read();
    if (value != null && accept(value)) return value;
    await sleep(75);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + label + ' ' + JSON.stringify(value)?.slice(0, 650));
}
const browser = await launch(), pages = [];
const open = async config => { const p = await openPage(browser, config); pages.push(p); return p; };
const photo = (page, name) => captureStill(page, join(out, name + '.png'));
try {
  const tv = await open({ viewport: { width: 960, height: 540 } }), eye = await open({ viewport: { width: 800, height: 450 }, https: true, init });
  const phones = await Promise.all(people.map(async (name, i) => ({ name, p: await open({ viewport: i ? { width: 320, height: 568 } : { width: 390, height: 844 }, mobile: true }) })));
  const code = report.code = await hostGame(tv, base, game);
  await joinSeat(eye, secure, code, 'Glasses'); await claimHeadset(eye, { standIn: false });
  for (const seat of phones) { await joinSeat(seat.p, base, code, seat.name); await readyPhone(seat.p); }
  const headset = () => eye.evaluate(() => {
    const h = window.__partyXrHeadset;
    return h?.local && { frames: h.frames, status: h.state.link.status, input: h.local, pose: h.pose };
  });
  const seen = async (n = 1) => {
    const before = await headset();
    return until('another headset frame', headset, h => h.frames >= before.frames + n);
  };
  async function turn(pitch, yaw = 0, frames = 2) {
    const before = await eye.evaluate(q => {
      window.__xrDevice.quaternion.set(...q);
      return window.__partyXrHeadset.frames;
    }, new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ')).toArray());
    return until('head motion', headset, h => h.frames >= before + frames);
  }
  async function move(where, at, frames = 2) {
    // Scenarios describe a right-hand path. Mirror the hand, keeping the target in game space.
    if (hand === 'left') where = [-where[0], where[1], where[2]];
    const dir = new Vector3(...at).sub(new Vector3(...where)).normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), dir).toArray();
    const before = await eye.evaluate(({ hand, where, q }) => {
      const tracked = window.__xrDevice.hands[hand];
      tracked.position.set(...where); tracked.quaternion.set(...q);
      return window.__partyXrHeadset.frames;
    }, { hand, where, q });
    return until('hand motion', headset, h => h.frames >= before + frames);
  }
  const onlyHand = h => h.input.rayFrom === 'hand' && [h.input, h.pose].every(({ hands }) => hands?.[hand] && !hands[other]);
  async function pinch(down) {
    await eye.evaluate(({ hand, down }) => window.__xrDevice.hands[hand].updatePinchValue(Number(down)), { hand, down });
    const h = await until(down ? 'pinch' : 'release', headset, h => h.input.select === down);
    if (down) selects = (selects + 1) & 255;
    assert(onlyHand(h) && h.input.selects === selects && h.pose.selects === selects &&
      (!down || h.input.selectHand === hand && h.pose.selectHand === hand), 'Expected one ' + hand + '-hand pinch');
    return h;
  }
  async function point(label, at, where = [.108, 1.32, -.33]) {
    const before = await move(where, at), { o, d } = before.input.ray;
    const distance = new Vector3(...at).sub(new Vector3(...o)).cross(new Vector3(...d)).length();
    report.samples.push({ label, at, distance, o, d });
    check(label + ' ray aligned', distance < .028, Math.round(distance * 1000) + ' mm');
    const on = await pinch(true); await pinch(false); const after = await seen();
    check(label + ' selected once', on.input.selects === ((before.input.selects + 1) & 255) && after.input.selects === on.input.selects, on.input.selects);
    return after;
  }
  await tv.getByText('Everyone is ready').waitFor();
  await click(tv, 'Start game');
  await eye.getByRole('button', { name: /^Enter (AR|VR)$/ }).click();
  const first = await until('one tracked hand', headset, h => h.status === 'presenting' && h.input.worn && h.input.hands[hand] && !h.input.select, 90000);
  check((hand === 'left' ? 'Left' : 'Right') + ' hand is the only tracked input', onlyHand(first), first.input.mode);
  let selects = first.input.selects;
  await play({ tv, eye, phones, hand, other, check, until, sleep, photo, seen, turn, move, pinch, point, click });
  await eye.evaluate(() => window.__xrDevice.activeSession.end());
  const end = await until('released', headset, h => h.status === 'idle' && !h.input.select && !h.pose.worn);
  check('Immersive exit clears the held hand', !end.pose.select);
} catch (error) {
  report.failure = error.stack; console.error(report.failure);
  for (const [index, page] of pages.entries()) await photo(page, 'failure-' + index).catch(() => {});
  process.exitCode = 1;
} finally {
  report.errors = pages.map(p => p.errors); report.drops = pages.map(p => p.drops);
  if ([...report.errors, ...report.drops].some(list => list.length)) process.exitCode = 1;
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
