/** A full detective turn on the shared stepped recorder. Sam and Bo's phones are pages.
 * Mira has the glasses so her pocket phone is a socket. The real lobby, buttons, ray,
 * private receipts, final scores and platform replay are used throughout. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { KINDS, PER_BAY, THINGS, deed, lookName, whyNot } from '../src/model.ts';
import { Puppet, Wearer, bearing, forecast, press, sent, tapKind, tapSlot } from './drive.mjs';

const OUT = process.env.XR_OUT ?? 'output/astra-xr/somethings-off';
const trial = process.env.SO_TRIAL === '1', tail = process.env.SO_TAIL !== '0';
let mira;
const report = { steps: [], errors: [] };
const note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(step, JSON.stringify(detail)); };
const save = captions => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/captions.json`, JSON.stringify(captions, null, 1));
  writeFileSync(`${OUT}/demo-report.json`, JSON.stringify(report, null, 2));
};
const ready = page => page.getByRole('button', { name: /Ready$/ }).first().click({ timeout: 8000 });
const bay = index => [4, 3, 5, 1, 0, 2, 7, 6, 8].map(slot => index * PER_BAY + slot);
const choose = (secret, slots, kind) => slots.find(slot =>
  !secret.changes.some(change => change.a === slot || change.b === slot) && !whyNot(kind, secret.base[slot]));

export default {
  game: 'somethings-off', title: 'Something’s Off', phones: ['Sam', 'Bo'],
  headsetViewport: { width: 960, height: 540 }, phoneEvery: 2,
  subtitle: 'One detective in a stand-in headset · Everyone else meddles on phones',
  async lobby({ tv, headset, phones, click, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules');
    await tv.getByLabel('The hunt lasts').selectOption('30');
    await tv.getByLabel('Exhibition').selectOption('3');
    await click(tv, 'Apply settings');
    await tv.locator('.pxr-lobby').waitFor();
    await ready(headset);
    for (const phone of phones) await ready(phone.page);
    mira = await new Puppet(base, code, 'Mira').joined;
    mira.ready(); note('lobby', { code, people: ['Sam', 'Bo', 'Mira'], hunt: 30 });
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, [sam, bo] = phones, captions = [];
    let recorded = 0, recording = false, frame = 0;
    const record = on => { recording = on; ctx.record(on); };
    const f = s => Math.max(0, Math.round(s * fps));
    const step = async (count = 1) => {
      if (count < 1) return;
      await ctx.frame(count);
      frame += count;
      if (recording) recorded += count;
    };
    const seconds = s => step(f(s)), until = async (test, what, max = 10) => {
      for (let i = 0; i < max * fps; i++) {
        const value = await test();
        if (value) return value;
        await step();
      }
      throw Error(`Timed out waiting for ${what}`);
    };
    const caption = text => { captions.push({ frame: recorded, text }); note('caption', { at: (recorded / fps).toFixed(1), text }); };
    const view = async () => (await sent(tv))?.view;
    const wait = (test, what, max) => until(async () => { const seen = await view(); return seen && test(seen) ? seen : null; }, what, max);
    const stage = name => wait(seen => seen.phase === 'live' && seen.stage === name, name, 40);
    const wearer = new Wearer(headset, step);
    const secrets = async label => {
      const [display, glasses, a, b] = await Promise.all([tv, headset, sam.page, bo.page].map(sent));
      assert.equal(glasses?.secret, null); assert.equal(display?.secret, null); assert.equal(mira.secret, null);
      assert.equal(!!a?.secret, label !== 'ready'); assert.equal(!!b?.secret, label !== 'ready');
      note(`private projections checked · ${label}`);
    };
    const pass = async seen => {
      const name = seen.roster.find(seat => seat.id === seen.wearer)?.name, phone = phones.find(item => item.name === name);
      assert(phone, 'Only Sam and Bo pass');
      await until(() => press(phone.page, 'Skip my turn'), 'Skip');
      note('passed', { name, turn: seen.turn });
      return wait(next => next.turn !== seen.turn || next.phase === 'finale', 'next wearer');
    };
    const meddle = async (phone, index, kind) => {
      const { secret } = await sent(phone.page), slot = choose(secret, bay(index), kind);
      await tapSlot(phone.page, slot); await seconds(1.54);
      assert(await tapKind(phone.page, kind), `${phone.name} could not choose ${kind}`);
      await until(async () => (await sent(phone.page))?.secret?.pick?.a === slot, 'accepted trick');
      note('picked', { player: phone.name, kind, slot, object: lookName(secret.base[slot]) });
      return slot;
    };
    const point = async (slot, pause = .45) => {
      assert(await wearer.pointAt(slot, f(.73)), `Aim missed ${slot}`);
      await seconds(pause); await wearer.pinch(); await wearer.rest();
    };
    try {
      record(false);
      await ctx.tap(tv, 'Start game');
      let seen = await wait(v => ['ready', 'handoff'].includes(v.phase), 'round start', 240);
      for (let i = 0; seen.wearer !== mira.id; i++) {
        assert(i < 2, 'Mira never wore the glasses');
        seen = await pass(seen);
      }
      await wearer.look(0, 0, 2);
      await wait(v => v.phase === 'ready', 'ready');
      await until(() => headset.evaluate(() => !!window.__soWearer?.start()), 'in-world start');
      await seconds(.65); await secrets('ready');

      record(true);
      caption('Mira is the detective. Sam and Bo will secretly change the exhibits on their phones.');
      await seconds(trial ? 1 : 4.5);
      assert(await wearer.start(), 'Start sign missing');
      await stage('study');
      await until(async () => (await sent(sam.page))?.secret, 'Sam’s cabinet');
      const began = frame;
      caption('Mira has 20 seconds to study three cases. A pinch marks a shelf to count changes later.');
      await seconds(.32);
      const flip = await meddle(sam, 1, 'flip');
      await point(flip);
      await wait(v => v.seals.length === 1, 'first shelf mark');
      if (trial) { await seconds(2); return; }
      await wearer.look(.72, .03, f(1.35));
      await seconds(.85); await point(7, .65);
      await wait(v => v.seals.length === 2, 'second shelf mark');
      caption('A bold trick pays more if it goes unnoticed. Sam has turned something upside down.');
      await wearer.look(.26, .03, f(1.65)); await wearer.look(0, -.32, f(1.2));
      await wearer.look(-.75, -.13, f(1.45));
      // The computer always chooses by 13.5 seconds, so it cannot take Bo’s target mid-tap.
      await step(began + f(13.65) - frame);
      caption('Bo goes for a replacement. The TV can follow Mira without giving away the answers.');
      const prank = await meddle(bo, 2, 'prank');
      await wearer.pointAt(prank, f(.65)); await seconds(.5);
      await wearer.rest(); await wearer.look(0, 0, f(1.35)); await secrets('study');

      seen = await stage('dark');
      assert.equal(seen.locked, 3); assert.equal(seen.scene, null);
      caption('Shutters down! Listen for each trick. Phones predict how many Mira will catch.');
      await seconds(.9); assert(await forecast(sam.page, 1)); await seconds(1.25); assert(await forecast(bo.page, 2));
      await seconds(.8); await secrets('dark');
      assert.equal((await sent(sam.page)).secret.forecast, 1);
      assert.equal((await sent(bo.page)).secret.forecast, 2);

      await stage('hunt'); await seconds(.65);
      const { secret } = await sent(bo.page), trick = secret.changes.find(change => change.a === flip);
      const bait = choose(secret, bay(0), 'paint');
      assert.equal(trick.kind, KINDS.indexOf('flip'));
      caption('An open hand or a pinch on Scan counts the changed objects still in each case.');
      assert(await wearer.scan()); await wait(v => v.scan, 'scan');
      await wearer.look(.42, -.14, f(1.3));
      await tapSlot(bo.page, bait); await seconds(.84);
      caption(`Bo rattles the ${THINGS[secret.now[bait][0]].name} as bait. Will Mira fall for it?`);
      assert(await press(bo.page, 'Bait')); await wait(v => v.events.some(e => e.k === 'rattle' && e.s === bait), 'rattle');
      await seconds(.7); await point(bait, .65); await wait(v => v.tally.wrong === 1, 'wrong accusation');
      await seconds(.44); assert.equal((await sent(bo.page)).secret.bait, 3);
      caption('A miss costs Mira four seconds and a point. Bo earns three points for the decoy.');
      await wearer.look(.24, -.25, f(1.05)); await seconds(.9);
      await point(flip, .72);
      await wait(v => v.found.some(found => found.a === flip), 'Sam caught');
      caption(`Caught! Sam ${deed('flip', secret.base[flip], secret.now[flip])}. Mira’s marked shelf updates as she catches it.`);
      await seconds(1.1); await wearer.look(-.48, .04, f(1.18));
      await tapSlot(bo.page, prank); await seconds(.65);
      assert(await press(bo.page, 'Dare')); await until(async () => (await sent(bo.page))?.secret.dared, 'dare');
      caption('Now Bo dares Mira by rattling the replacement itself. A surviving dare earns an extra point.');
      const target = bearing(prank);
      await wearer.look(target.yaw, target.pitch, f(.96)); await seconds(2.5);
      assert.equal(await bo.page.locator('.so-phone').getAttribute('data-hot'), 'true');
      await secrets('hunt');
      caption('Bo’s phone warned that Mira was looking straight at the trick. She lets it slide.');
      await wearer.look(target.yaw + .25, target.pitch - .23, f(1.06));
      await wearer.look(.63, -.18, f(1.98)); await seconds(.95);
      await wearer.look(.13, .04, f(1.5));
      await wearer.look(-.14, -.27, f(1.1)); await seconds(.85);
      await wearer.look(0, 0, f(1.3));
      seen = await wait(v => v.phase === 'recap', 'recap', 20);
      const items = seen.reveal.items;
      assert.equal(seen.tally.found, 1); assert.equal(seen.reveal.wrongs, 1);
      note('reveal', { items, receipts: seen.reveal.receipts, gains: seen.reveal.gains });
      caption('Time! The cabinet rewinds. Each trick plays again, with its culprit and their reward.');
      const recapAt = frame;
      for (const [index, item] of items.entries()) {
        await step(recapAt + f(2.2 + 3.2 * index) - frame);
        const where = bearing(item.a);
        await wearer.look(where.yaw * .9, where.pitch * .8, f(.9));
      }
      await step(recapAt + f(12.1) - frame);
      caption('The reveal breaks down points for the hunt, hidden tricks, bait, dares and predictions.');
      await wearer.look(0, 0, f(1.1));
      seen = await wait(v => v.phase !== 'recap', 'sums');
      record(false);
      for (let i = 0; seen.phase !== 'finale'; i++) {
        assert(i < 2, 'Unexpected extra turns');
        seen = await pass(seen);
      }
      await seconds(.32);
      record(true);
      caption('Final scores! Play again to pass the glasses on and explore another collection.');
      await seconds(4.5); record(false);
      note('recorded', { fps, seconds: recorded / fps, scores: seen.scores });
      if (!tail) return;
      await until(() => tv.locator('.kp-round-results').count(), 'platform results', 40);
      await ctx.tap(tv, 'Play again');
      await until(() => tv.locator('.pxr-lobby').count(), 'return to lobby');
      for (const phone of phones) {
        await until(() => ctx.rect(phone.page, 'I’m on a phone · Ready'), 'phone ready');
        await ctx.tap(phone.page, 'I’m on a phone · Ready');
      }
      mira.ready();
      await until(() => ctx.rect(headset, 'Ready'), 'glasses ready'); await ctx.tap(headset, 'Ready');
      await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'start enabled');
      await ctx.tap(tv, 'Start game');
      const second = await wait(v => v.phase === 'ready', 'replay', 240);
      assert(second.scores.every(n => n === 0)); note('replayed', { phase: second.phase, scores: second.scores });
    } catch (error) {
      report.errors.push(String(error?.stack ?? error));
      throw error;
    } finally {
      record(false);
      for (const page of [tv, headset, sam.page, bo.page]) report.errors.push(...(page.errors ?? []));
      report.errors.push(...mira.errors);
      save(captions); mira.close();
    }
    assert.deepEqual(report.errors, []);
  },
};
