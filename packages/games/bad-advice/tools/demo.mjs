/** A complete public room on the recorder's stepped clock. See README for the capture and composition commands. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { KIND, KINDS, clueText, fitting, optionName } from '../src/model.ts';
import { Puppet, Wearer, sent, spoilers } from './drive.mjs';

const OUT = process.env.XR_OUT ?? 'output/astra-xr/bad-advice';
let leo, priya;
const report = { steps: [], errors: [] };
const note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(step, JSON.stringify(detail)); };
const save = captions => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/captions.json`, JSON.stringify(captions, null, 2));
  writeFileSync(`${OUT}/demo-report.json`, JSON.stringify(report, null, 2));
};

export default {
  game: 'bad-advice', seed: 1708, title: 'Bad Advice', phones: ['Sam', 'Bo'], headsetViewport: { width: 960, height: 540 }, phoneEvery: 2,
  subtitle: 'XR party game · scripted play with a stand-in headset',
  async lobby({ tv, headset, phones, click, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules');
    await tv.getByLabel('Each contraption gets').selectOption('20');
    await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
    await Promise.all([headset, ...phones.map(p => p.page)].map(async page => {
      const button = page.getByRole('button', { name: /Ready$/ }).first();
      await button.click({ timeout: 15000 });
    }));
    leo = await new Puppet(base, code, 'Leo').joined; priya = await new Puppet(base, code, 'Priya').joined;
    leo.ready(); priya.ready(); note('lobby', { code, people: ['Sam', 'Bo', 'Leo', 'Priya'], pace: 20 });
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, [sam, bo] = phones, captions = [];
    let recorded = 0, recording = false;
    const record = on => { recording = on; ctx.record(on); };
    const step = async (count = 1) => { await ctx.frame(count); if (recording) recorded += count; };
    const seconds = s => step(Math.round(s * fps));
    const until = async (test, what, max = 20) => {
      for (let i = 0; i < max * fps; i++) { const value = await test(); if (value) return value; await step(); }
      throw new Error(`Timed out waiting for ${what}.`);
    };
    const caption = text => { captions.push({ frame: recorded, text }); note('caption', { at: +(recorded / fps).toFixed(2), text }); };
    const view = async () => (await sent(tv))?.view;
    const phase = (wanted, max) => until(async () => { const seen = await view(); return seen && wanted.includes(seen.phase) ? seen : null; }, `phase ${wanted}`, max);
    const wearer = new Wearer(headset, () => step(), fps), nameOf = (seen, id) => seen.roster.find(seat => seat.id === id)?.name;
    const check = async label => {
      const [display, glasses, a, b] = await Promise.all([tv, headset, sam.page, bo.page].map(sent));
      for (const screen of [display, glasses]) {
        assert(screen?.view, `${label}: screen missing`); assert(!screen.secret);
        assert.deepEqual(spoilers(screen.view), [], `${label}: spoiler in public view`);
      }
      note(label, { phase: display.view.phase, stage: display.view.stage, phonesWithSecrets: [a, b].filter(screen => screen?.secret).length });
    };
    const tap = async (page, target) => { await until(() => ctx.rect(page, target), JSON.stringify(target), 4); await ctx.tap(page, target); };
    const pass = async seen => {
      const name = nameOf(seen, seen.wearer), phone = phones.find(item => item.name === name), puppet = [leo, priya].find(item => item.name === name);
      if (phone) await tap(phone.page, 'Skip my turn'); else puppet.act({ kind: 'skip', turn: seen.turn });
      await until(async () => { const next = await view(); return next && (next.turn !== seen.turn || next.phase === 'finale'); }, 'turn to pass');
    };
    try {
      record(false);
      await ctx.tap(tv, 'Start game'); let seen = await phase(['handoff', 'ready'], 240);
      // The room shuffles the order and deals the roles. Use whichever bluff it actually dealt.
      for (let passes = 0; seen.wearer !== leo.id; passes++) {
        assert(passes < 4, 'Leo never got the glasses.');
        await pass(seen); seen = await phase(['handoff', 'ready']);
      }
      await wearer.look(0, -.1, 2); seen = await phase(['ready']);
      await until(() => headset.evaluate(() => !!window.__baWearer?.start()), 'in-world Start');
      await check('ready'); await seconds(.55);
      record(true);
      caption('Leo has the glasses. His friends will help him fix three machines. One friend is lying.');
      await wearer.look(.14, .04, 38); await seconds(.9); await wearer.look(-.1, -.15, 35); await seconds(1.05);
      caption('Point and pinch to start. Watch the private clues arrive on the two phones.');
      await wearer.look(0, -.08, 24); await seconds(1.1); assert(await wearer.start(), 'Start was missing');
      await phase(['live']);
      const secrets = async () => [(await sent(sam.page))?.secret, (await sent(bo.page))?.secret, priya.secret];
      const told = await until(async () => { const parts = await secrets(); return parts.every(Boolean) && parts; }, 'all three private roles');
      const liar = told.findIndex(part => part.liar), people = [sam, bo, priya], liarName = people[liar].name;
      const honest = liar === 0 ? 1 : 0;
      note('roles', { liar: liarName, advisers: people.map(p => p.name) });
      if (process.env.BA_TRIAL === '1') { await seconds(6); return; }

      for (let round = 0; round < seen.rounds; round++) {
        const now = await until(async () => { const frame = await view(); return frame?.round === round && frame.rig && frame; }, `machine ${round + 1}`);
        const rig = now.rig, kind = KIND[KINDS[rig.kind]];
        caption(round === 0 ? `${kind.name}. ${kind.task}. Which ${kind.thing} should Leo trust?`
          : round === 1 ? `${kind.name}. This time Leo can scan for one guaranteed clue.` : `${kind.name}. Two picks in order, and a fresh flag for each pick.`);
        await wearer.rest(); await wearer.look(.26, -.28, 36); await wearer.look(-.23, -.28, 39);
        await until(async () => (await view()).stage === 'advice', 'advice');
        await check(`machine ${round + 1}`);
        if (round === 1) {
          assert(await wearer.scan(), 'Scan was missing');
          const clue = await until(async () => (await view()).scan, 'scanner clue', 3);
          caption(`The scanner says “${clue}” Combine it with a friend’s clue.`);
          await seconds(1.65); await wearer.look(0, -.23, 24);
        }
        for (let index = 0; index < rig.steps; index++) {
          const parts = await until(async () => { const got = await secrets(); return got.every(s => s?.nudge === -1) && got[liar].answer && got; }, 'fresh advice');
          const answer = parts[liar].answer, target = answer[index], decoy = fitting(parts[liar].bluff, rig.options, index).find(i => !answer.includes(i));
          assert(decoy !== undefined, 'Bluff needs an unused decoy');
          const wrong = round === 0 || index === 1, chosen = wrong ? decoy : target;
          const choices = people.map((_, i) => i === liar && !(round === 2 && !index) ? decoy : target);
          const stamp = round === 1;
          if (!round) caption(`${people[honest].name} knows “${clueText(parts[honest].clues[index])}” ${liarName} knows the answer and wants Leo to miss.`);
          if (index) caption(`First pick correct. Now ${liarName} is pushing #${decoy + 1}. Will Leo take the bait?`);
          await tap(sam.page, { selector: `.ba-chips button:nth-child(${choices[0] + 1}):enabled` });
          await seconds(.4); await tap(bo.page, { selector: `.ba-chips button:nth-child(${choices[1] + 1}):enabled` });
          await seconds(.65);
          const button = stamp ? 'Stamp' : 'Plant my flag';
          await tap(sam.page, button); await seconds(.35); await tap(bo.page, button);
          priya.act({ kind: 'nudge', turn: now.turn, round, step: index, option: choices[2], stamp });
          await until(async () => (await secrets()).every((part, i) => part?.nudge === choices[i]), 'all three flags accepted', 3);
          note('flags accepted', { round, step: index, choices, stamp });
          if (stamp) caption('A stamp can earn one extra point. Both phones just spent theirs.');
          await wearer.pointAt(now, wrong ? target : decoy, 29); await seconds(.9);
          if (!round) caption(`${liarName} flags #${decoy + 1}, the ${optionName(rig.options[decoy])}. Leo points, pinches and holds…`);
          assert(await wearer.pointAt(now, chosen, 31), 'Headset missed the highlighted part');
          await seconds(.85);
          const done = await wearer.hold(async () => { const got = await view(); return got.stage === 'result' || got.done.length > index; });
          const after = await view();
          assert(done, 'Pinch did not resolve'); await wearer.rest();
          if (wrong || index + 1 === rig.steps) {
            assert.equal(after.result?.chosen, chosen); assert.equal(after.result.ok, !wrong);
            caption(wrong ? `${kind.flop} That flag earned ${liarName} two points for fooling Leo.` : 'It worked! Two points for Leo, plus points for his helpers.');
            await wearer.look(0, .04, 17); await seconds(2.4); await check('result');
          }
        }
      }

      seen = await until(async () => {
        const got = await view();
        return got?.phase === 'live' && got.stage === 'result' && got.round + 1 === got.rounds && got;
      }, 'predictions open');
      const card = seen.advisers.indexOf(seen.roster.find(seat => seat.name === liarName).id), other = seen.advisers.findIndex((_, i) => i !== card);
      caption('Who will Leo accuse? A correct prediction earns two points, even for the liar.');
      await wearer.look(0, -.1, 22); await seconds(.65);
      await tap(sam.page, { selector: `.ba-predict [data-card="${card}"]:enabled` });
      await seconds(.65);
      await tap(bo.page, { selector: `.ba-predict [data-card="${other}"]:enabled` });
      priya.act({ kind: 'predict', card, turn: seen.turn });
      await until(async () => (await view()).ballots === 3, 'all three predictions accepted', 3);
      seen = await until(async () => { const got = await view(); return got?.stage === 'accuse' && got; }, 'accusation');
      await wearer.pointCard(seen, other, 25); await seconds(1.15);
      caption(`Each card shows a record of past flags. Leo suspects ${liarName}.`);
      assert(await wearer.pointCard(seen, card, 29), 'Headset missed the accusation card');
      await seconds(1.25); await check('accuse');
      assert(await wearer.hold(async () => (await view()).phase !== 'live'), 'Accusation did not land');
      await wearer.rest(); seen = await phase(['recap']);
      assert(seen.reveal.caught); note('caught', seen.reveal);
      await wearer.look(0, -.1, 20); await seconds(1);
      caption(`Caught! ${liarName} lied all along. Three points for Leo and two for Sam’s prediction.`);
      await until(() => tv.locator('.ba-sums').count(), 'scores');
      caption('Points come from solving machines, planting good flags, fooling friends and catching a liar.');
      await wearer.look(.1, -.05, 29); await seconds(4.3);
      seen = await until(async () => { const got = await view(); return got && got.phase !== 'recap' && got; }, 'reveal to end');
      caption(seen.phase === 'finale' ? 'Play again to pass the glasses to a new inventor.' : 'Pass the glasses. The new inventor gets a fresh set of machines and clues.');
      await seconds(3.2);
      record(false);
      note('recorded', { fps, seconds: recorded / fps, scores: seen.scores });
      if (process.env.BA_TAIL === '0') return;
      for (let passes = 0; seen.phase !== 'finale'; passes++) {
        assert(passes < 4); await pass(seen); seen = await phase(['handoff', 'ready', 'finale']);
      }
      await until(() => tv.locator('.kp-round-results').count(), 'results', 30);
      note('results', { text: (await tv.locator('.kp-round-results').innerText()).slice(0, 250) });
      await tap(tv, 'Play again'); await until(() => tv.locator('.pxr-lobby').count(), 'new lobby');
      for (const phone of phones) await tap(phone.page, 'I’m on a phone · Ready');
      leo.ready(); priya.ready(); await tap(headset, 'Ready');
      await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again');
      await tap(tv, 'Start game'); const second = await phase(['handoff', 'ready'], 240);
      note('second round started', { turn: second.turn, scores: second.scores });
    } catch (error) {
      report.errors.push(String(error?.stack ?? error));
      if (recording || !recorded) throw error;
      console.error(error);
    } finally {
      for (const [name, page] of [['tv', tv], ['glasses', headset], ['Sam', sam.page], ['Bo', bo.page]]) for (const message of page.errors ?? []) report.errors.push(`${name}: ${message}`);
      if (recording) record(false);
      save(captions); leo?.close(); priya?.close();
      console.log(report.errors.length ? 'DEMO CHECKS FAILED' : 'DEMO CHECKS PASSED');
    }
  },
};
