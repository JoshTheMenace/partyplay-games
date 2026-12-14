/** Scenario for party-xr/tools/record-demo.mjs. The same room, uninterrupted simulation and ordinary inputs
 * power the video and the QA run. Two pages drive, one socket seat takes its turn in the stand-in glasses. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { DISTRICTS, DRIVE, LOTS, SHOPS } from '../src/model.ts';
import { PhoneDriver, giant, pinch } from './drive.mjs';
import { joinDriver } from './seat.ts';

const OUT = process.env.XR_OUT || 'output/astra-xr/tiny-town-tantrum', TRIAL = process.env.TTT_TRIAL === '1', TAIL = process.env.TTT_TAIL === '1';
const report = { steps: [], errors: [] }, captions = [];
const note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(step, detail); };
let mira;
export default {
  game: 'tiny-town-tantrum', title: 'Tiny Town Tantrum', phones: ['Sam', 'Bo'], headsetViewport: { width: 960, height: 540 }, phoneEvery: 1,
  subtitle: 'One giant in the glasses · up to 32 phone players · stand-in recording',
  note: 'The TV follows the giant from above. The inset follows their head. Two phone players steer, shield and boost while the stand-in sends hand poses.',
  async lobby(ctx) {
    mira = await joinDriver(ctx.base, ctx.code, 'Mira', error => report.errors.push(error));
    note('lobby', { code: ctx.code, people: ['Sam', 'Bo', 'Mira'] });
  },
  async play(ctx) {
    const { tv, headset, fps } = ctx;
    const drivers = ctx.phones.map((phone, i) => ({ ...phone, driver: new PhoneDriver(phone.page, 17 + i * 31), mode: { freeze: true, wriggle: false } }));
    let frames = 0, recording = false, ticks = 0;
    const record = on => { recording = on; ctx.record(on); };
    const caption = text => { captions.push({ frame: frames, text }); note('caption', { t: frames / fps, text }); };
    const view = () => tv.evaluate(() => window.__tttView);
    const step = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        await ctx.frame(); if (recording) frames++;
        if (!(++ticks % 3)) await Promise.all(drivers.map(phone => phone.driver.step(ticks * 1000 / fps, phone.mode)));
      }
    };
    const seconds = s => step(Math.round(s * fps)), wait = ms => seconds(ms / 1000);
    const until = async (test, label, max = 24) => {
      for (let i = 0; i < max * fps; i++) { const found = await test(); if (found) return found; await step(); }
      throw Error(`Timed out waiting for ${label}`);
    };
    const phase = (...wanted) => until(async () => { const state = await view(); return state && wanted.includes(state.phase) ? state : null; }, wanted.join('/'), 50);
    const pass = async state => {
      const name = state.roster.find(row => row.id === state.wearer)?.name, driver = drivers.find(item => item.name === name);
      assert(driver, `Unexpected person passing: ${name}`);
      await until(() => ctx.rect(driver.page, 'Skip my turn'), `${name} to pass`);
      await ctx.tap(driver.page, 'Skip my turn');
      await until(async () => { const now = await view(); return now.turn !== state.turn || now.phase === 'finale'; }, 'turn change');
      note('pass', { name, turn: state.turn });
    };
    const play = moves => giant(headset, 'play', moves);
    try {
      record(false); await ctx.tap(tv, 'Start game');
      for (let passes = 0; ; passes++) {
        const ready = await phase('handoff', 'ready');
        if (ready.wearer === mira.id) break;
        assert(passes < 2, 'The tour must visit each player'); await pass(ready);
      }
      const ready = await phase('ready'), district = DISTRICTS[ready.district];
      await until(() => headset.evaluate(() => window.__tttGiant?.targets.start), 'in-world Start');
      await play([]); await seconds(.65); note('ready', { district: district.name, giant: 'Mira', turn: ready.turn });
      record(true); caption('Mira is the giant. She clears her reach, stays still and pinches Start in the glasses.');
      await seconds(TRIAL ? .7 : 5.2); await pinch(headset, 'start', wait); await phase('live');
      caption('Sam sees a shadow and taps Shield. A bubble can block one hit.');
      await seconds(1.4);
      const shield = { selector: '.ttt-shield:not(:disabled)' };
      await until(() => ctx.rect(drivers[0].page, shield), 'Sam’s shield', 4);
      await play([{ kind: 'squash', car: 0 }]); await ctx.tap(drivers[0].page, shield);
      await seconds(1.65); note('shield', { blocked: (await view()).tally.blocked });
      drivers[0].mode = {};
      if (TRIAL) return;
      caption('A low pinch picks Bo up. Wriggle to break free or enjoy the flight back!');
      await play([{ kind: 'grab', car: 1 }]); await seconds(4.3); drivers[1].mode = {};
      const at = await view(), shop = LOTS[SHOPS[at.star]];
      caption('Both drivers race batteries from yellow shops to the center ray. A star gives double charge.');
      await play([{ kind: 'slam', x: shop.x, z: shop.z }]); await seconds(5.5);
      caption('Park beside a flattened shop to help rebuild it. Every car returns to the race.');
      const open = (await view()).cars.findIndex(car => car[4] === DRIVE && Math.hypot(car[0], car[1]) > 155);
      if (open >= 0) await play([{ kind: 'sweep', car: open }]);
      await seconds(4.2); await giant(headset, 'auto', true);
      caption(`${district.name} has two shortcuts. ${district.rule}.`);
      const tips = [
        'The giant can swat sideways or pat from afar with a high pinch. Three hits charge a wider mega pat.',
        'Three zaps win it for the town. Each zap makes the giant drop every car.',
        'Sam and Bo can hold Route for steering help, then time their own boosts and shields.',
        'A delivery earns 20 points. A star earns 30. A well-timed shield earns eight.',
        'The giant scores extra for catching loaded cars. Survive to the buzzer for a 40-point bonus.',
      ];
      let free = frames + 4.5 * fps, zaps = (await view()).zaps;
      await until(async () => {
        const now = await view(); if (now.phase === 'recap') return true;
        if (frames >= free && zaps < now.zaps) { zaps = now.zaps; caption(`Zap ${zaps} of three! The drivers are closing in.`); free = frames + 4 * fps; }
        else if (frames >= free && tips.length) { caption(tips.shift()); free = frames + 6 * fps; }
        return false;
      }, 'turn recap', 65);
      const recap = await view();
      caption(recap.won === 'town' ? 'Three zaps! The town wins the turn. Each driver earns a 40-point bonus.' : 'Time’s up! Mira holds off the drivers and takes the survival bonus.');
      note('recap', { won: recap.won, tally: recap.tally, scores: recap.scores, drivers: drivers.map(({ name, driver }) => ({ name, ...driver.stats() })) });
      await seconds(5.7); record(false);
      for (let i = 0; i < 2; i++) {
        const state = await phase('ready', 'handoff', 'finale'); if (state.phase === 'finale') break;
        await pass(state);
      }
      const finale = await phase('finale');
      await until(async () => (await Promise.all([tv, ...drivers.map(driver => driver.page)].map(page =>
        page.getByText('Final standings', { exact: true }).isVisible()))).every(Boolean), 'visible final standings', 5);
      await seconds(.55); record(true);
      caption('Final standings. Score as a driver and a giant, then pass the glasses for a rematch.');
      await seconds(Math.min(9, Math.max(4.5, 55 - frames / fps))); record(false);
      note('finale', { scores: finale.scores, metrics: await headset.evaluate(() => window.__tttMetrics) });
      assert(recap.tally.blocked > 0, 'No shield block'); assert(recap.tally.delivered > 0, 'No deliveries');
      for (const { name, driver } of drivers) assert(driver.log.moved > 3 && driver.log.stickMm > 36, `No verified steering for ${name}`);
      if (TAIL) {
        await until(() => tv.locator('.kp-round-results').count(), 'platform results');
        await ctx.tap(tv, 'Play again');
        for (const phone of drivers) {
          await until(() => ctx.rect(phone.page, 'I’m on a phone · Ready'), 'new phone lobby');
          await ctx.tap(phone.page, 'I’m on a phone · Ready');
        }
        await until(() => ctx.rect(headset, 'Ready'), 'glasses lobby'); await ctx.tap(headset, 'Ready');
        await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'game enabled');
        await ctx.tap(tv, 'Start game'); const second = await phase('ready');
        assert(second.scores.every(n => !n)); note('platform replay', { phase: second.phase, turn: second.turn });
      }
      assert.equal(report.errors.length, 0, report.errors.join('\n'));
    } catch (error) { report.errors.push(String(error.stack ?? error)); throw error; }
    finally {
      record(false); mira.close(); mkdirSync(OUT, { recursive: true }); note('cut', { frames, seconds: frames / fps, fps });
      writeFileSync(`${OUT}/captions.json`, JSON.stringify(captions, null, 2));
      writeFileSync(`${OUT}/demo-report.json`, JSON.stringify(report, null, 2));
    }
  },
};
