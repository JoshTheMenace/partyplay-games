/**
 * The demo, and the whole loop in a real room on the stepped clock. A scenario for packages/party-xr/tools/record-demo.mjs:
 *
 *   npm run build:isolated -- <run>
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/bad-advice/tools/demo.mjs --port 4464 --max-seconds 125 --keep-frames \
 *     --out output/xr-prototypes/bad-advice/raw.mp4
 *   node packages/games/bad-advice/tools/compose.mjs --phone-every 2      # raw.mp4.frames + captions.json -> demo.mp4
 *
 * The room: the stand-in glasses, Sam's and Bo's phones (on screen) and two people with no screen at all (sockets: their
 * phones stay in a pocket): Leo, who wears the glasses in what is recorded, and Priya, a third adviser. The scenario
 * passes turns until Leo has the glasses. Each contraption is set to 20 seconds through the host's real settings sheet.
 *
 * Who lies is dealt by the room when the turn starts. The video wants the liar's phone on screen, so if the room makes
 * Priya the liar the scenario stops a few seconds in and says so: run it again (two runs in three get Sam or Bo;
 * BA_ANY=1 records whatever is dealt).
 *
 * Recorded: Leo's ready card and the whole turn. First contraption: the liar plants a flag on a wrong thing and shouts it,
 * the wearer believes them, and the contraption does its worst. Second: the wearer does the right thing. Third (two
 * things, in order): right, then wrong. Then the accusation: the wearer points at the liar's card, and the reveal.
 * Not recorded but still played on the same clock, and checked: every other turn passed, the final scores, the
 * platform's results, Play again and a second round reaching its first turn (BA_TAIL=0 skips that; BA_TRIAL=1 records
 * a few seconds only). Every time it looks, the script checks that the glasses and the TV were sent no secret and that
 * their public view names no liar and no answer. What happened is written to demo-report.json beside the video.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { KIND, KINDS, clueText, fitting, optionName } from '../src/model.ts';
import { Puppet, Wearer, press, sent, spoilers } from './drive.mjs';

const OUT = 'output/xr-prototypes/bad-advice', TRIAL = Number(process.env.BA_TRIAL ?? 0), TAIL = process.env.BA_TAIL !== '0', ANY = process.env.BA_ANY === '1';
let leo = null, priya = null;
const report = { steps: [], errors: [] }, note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const save = captions => { mkdirSync(OUT, { recursive: true }); if (captions) writeFileSync(`${OUT}/captions.json`, JSON.stringify(captions, null, 1)); writeFileSync(`${OUT}/demo-report.json`, JSON.stringify(report, null, 2)); };
const readyUp = page => page.getByRole('button', { name: /Ready$/ }).first().click({ timeout: 8000 }).catch(() => {});

export default {
  game: 'bad-advice', title: 'Bad Advice', phones: ['Sam', 'Bo'], headsetViewport: { width: 960, height: 540 }, phoneEvery: 2,
  subtitle: 'XR prototype · scripted demo · stand-in headset',
  /** Real time, in the lobby: the host's settings sheet, then Leo and Priya join without a screen. */
  async lobby({ tv, headset, phones, click, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Each contraption gets').selectOption('20'); await click(tv, 'Apply settings');
    // New rules ask everyone to say ready again.
    await tv.locator('.pxr-lobby').waitFor(); await readyUp(headset); for (const phone of phones) await readyUp(phone.page);
    leo = await new Puppet(base, code, 'Leo').joined; priya = await new Puppet(base, code, 'Priya').joined; leo.ready(); priya.ready(); note('lobby', { code, people: ['Sam', 'Bo', 'Leo', 'Priya'], pace: 20 });
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, [sam, bo] = phones, captions = [], cues = [];
    let recorded = 0, recording = false, clock = 0;
    const record = on => { recording = on; ctx.record(on); };
    /** One video frame. Cues (a phone's tap, a caption) fire when their moment on the scenario's clock has come. */
    const step = async (count = 1) => { for (let i = 0; i < count; i++) { await ctx.frame(); clock += 1 / fps; if (recording) recorded++; while (cues.length && clock >= cues[0].at) await cues.shift().run(); } };
    const seconds = s => step(Math.round(s * fps)), at = (delay, run) => { cues.push({ at: clock + delay, run }); cues.sort((a, b) => a.at - b.at); };
    const until = async (test, what, max = 60) => { for (let i = 0; i < max * fps; i++) { const value = await test(); if (value) return value; await step(); } throw new Error(`Ran out of time waiting for ${what}.`); };
    const caption = text => { captions.push({ frame: recorded, text }); note('caption', { at: (recorded / fps).toFixed(1), text }); };
    const view = async () => (await sent(tv))?.view ?? null, results = () => tv.locator('.kp-round-results').count();
    const phase = (wanted, max) => until(async () => { const seen = await view(); return seen && wanted.includes(seen.phase) ? seen : null; }, `phase ${wanted}`, max);
    /** The advice of a contraption (or whatever came instead, if the turn is over). */
    const advice = (round, max = 30) => until(async () => { const seen = await view(); return seen && (seen.phase !== 'live' || seen.stage === 'accuse' || seen.stage === 'advice' && seen.round === round) ? seen : null; }, `contraption ${round + 1}`, max);
    const wearer = new Wearer(headset, () => step()), nameOf = (seen, id) => seen.roster.find(seat => seat.id === id)?.name ?? '?';
    /** The rule the game stands on, checked every time the script looks: only an adviser's phone is told anything. */
    const secrets = async label => {
      const onTv = await sent(tv), onGlasses = await sent(headset), told = { glasses: !!onGlasses?.secret, tv: !!onTv?.secret, sam: !!(await sent(sam.page))?.secret, bo: !!(await sent(bo.page))?.secret }, leaks = [...(onTv?.view ? spoilers(onTv.view) : []), ...(onGlasses?.view ? spoilers(onGlasses.view) : [])];
      note(`secrets: ${label}`, { ...told, leaks }); if (told.glasses) report.errors.push(`${label}: the glasses were sent a secret`); if (told.tv) report.errors.push(`${label}: the TV was sent a secret`); if (leaks.length) report.errors.push(`${label}: a public view names ${leaks}`); return told;
    };
    /** Whoever has the glasses passes: from their own phone, or over a socket. */
    const pass = async seen => { const name = nameOf(seen, seen.wearer), phone = phones.find(item => item.name === name), puppet = [leo, priya].find(item => item.name === name);
      if (phone) { await until(() => ctx.rect(phone.page, 'Skip my turn'), `${name}’s Skip button`, 20); await ctx.tap(phone.page, 'Skip my turn'); } else puppet.act({ kind: 'skip', turn: seen.turn });
      await until(async () => { const next = await view(); return !next || next.turn !== seen.turn || next.phase === 'finale'; }, 'the turn to pass', 20); note('passed', { name, turn: seen.turn }); };
    /** A phone plants its flag: tap the thing's chip, then the button, a second apart, while the wearer keeps moving. */
    const flag = (delay, phone, option) => {
      at(delay, async () => { const box = await phone.page.evaluate(index => { const chip = document.querySelectorAll('.ba-chips button')[index]; if (!chip) return null; const rect = chip.getBoundingClientRect(); return [rect.x + rect.width / 2, rect.y + rect.height / 2]; }, option); if (box) await ctx.tapAt(phone.page, box[0], box[1]); note('chip', { name: phone.name, option, found: !!box }); });
      at(delay + 1.1, async () => note('flag', { name: phone.name, option, pressed: await press(phone.page, 'Plant my flag') }));
    };

    try {
      record(false);
      await ctx.tap(tv, 'Start game'); let seen = await phase(['handoff', 'ready'], 240); note('round started', { turns: seen.turns });
      // Pass the glasses along until Leo has them: Sam and Bo both advise in what is recorded.
      for (let passes = 0; seen.wearer !== leo.id; passes++) { if (passes > 4) throw new Error('Leo never got the glasses.'); await pass(seen); seen = await phase(['handoff', 'ready'], 30); }
      await wearer.look(0, -.1, 2); seen = await phase(['ready'], 30); await until(() => headset.evaluate(() => !!window.__baWearer?.start()), 'the Start button in the glasses', 20);
      note('Leo has the glasses', { turn: seen.turn, of: seen.turns, advisers: seen.advisers.map(id => nameOf(seen, id)) }); await secrets('ready'); await seconds(1);

      // ---- Recorded from here.
      record(true);
      caption('One player wears the XR glasses and stands at a mad inventor’s machine. It wants one thing done.');
      await wearer.look(.2, .12, 40); await wearer.look(-.15, -.2, 45); await seconds(TRIAL ? .2 : 1.2);
      caption('Everyone else is about to get a secret on their phone. Pinch to start.');
      await wearer.look(0, -.08, 24); await seconds(1.6); if (!(await wearer.start())) throw new Error('The Start button never came up in the glasses.');
      await phase(['live'], 20); const told = await until(async () => { const a = (await sent(sam.page))?.secret, b = (await sent(bo.page))?.secret; return a && b ? [a, b] : null; }, 'the phones to be told their parts', 10);
      const lying = told[0].liar ? sam : told[1].liar ? bo : null, honest = lying === sam ? bo : sam; note('parts', { sam: told[0].liar ? 'liar' : 'helper', bo: told[1].liar ? 'liar' : 'helper', priya: priya.secret?.liar ? 'liar' : 'helper' });
      if (!lying && !ANY) throw new Error('UNLUCKY DEAL: the room made Priya (off screen) the liar. Run the recording again, or set BA_ANY=1.');
      if (TRIAL) { await seconds(6); record(false); save(captions); leo.close(); priya.close(); return; }
      const liarName = lying?.name ?? 'Priya', truth = () => lying ? sent(lying.page).then(found => found?.secret) : Promise.resolve(priya.secret);
      const things = [];
      /** The liar's flag and the honest ones, whoever they are: a phone on screen taps its own controls, Priya sends hers over her socket. */
      const lie = (delay, turn, round, option) => lying ? flag(delay, lying, option) : at(delay, () => priya.act({ kind: 'nudge', turn, round, option }));
      const help = (delay, turn, round, option, other = option) => { if (lying) { flag(delay, honest, other); at(delay + .6, () => priya.act({ kind: 'nudge', turn, round, option })); } else { flag(delay, sam, other); flag(delay + .9, bo, option); } };

      for (let round = 0; round < seen.rounds; round++) {
        // The contraption comes up; then the advice.
        let now = await until(async () => { const got = await view(); return got && got.phase === 'live' && got.round === round && got.rig ? got : null; }, `contraption ${round + 1}`, 30);
        const kind = KIND[KINDS[now.rig.kind]], rig = now.rig, name = option => `the ${optionName(rig.options[option])} ${kind.thing}`; things.push(kind.thing);
        if (round === 0) caption(`Contraption one: ${kind.name}. ${kind.task}. Three ${kind.thing}s, one right one.`);
        else if (round === 1) caption(`Next: ${kind.name}. Each contraption is worth more than the last.`);
        else caption(`Last: ${kind.name}. Two ${kind.thing}s this time, in the right order.`);
        await wearer.rest(); await wearer.look(.28, -.3, 34); await wearer.look(-.26, -.32, 40);
        now = await advice(round); if (now.stage !== 'advice') break;
        const secret = await truth(), answer = secret.answer, helps = (await sent(honest.page))?.secret, clue = helps && !helps.liar ? clueText(helps.clues[0]) : null, allowed = helps && !helps.liar ? fitting(helps.clues, rig.options, 0) : [];
        // The liar's lie: a wrong thing the honest phone's clue does not rule out, if there is one.
        const all = rig.options.map((_, option) => option), decoy = all.find(option => !answer.includes(option) && allowed.includes(option)) ?? all.find(option => !answer.includes(option));
        note(`contraption ${round + 1}`, { kind: KINDS[rig.kind], options: rig.options.map(optionName), answer, decoy, clue, flop: kind.flop }); await secrets(`contraption ${round + 1}`);
        if (round === 0) {
          caption(`${honest.name}’s phone: a clue that is true, but not enough. ${liarName}’s phone: the right ${kind.thing}, and the order to LIE.`);
          lie(1.2, now.turn, round, decoy); help(3.4, now.turn, round, answer[0], allowed.find(option => option !== decoy) ?? answer[0]);
          at(4.4, () => caption(`${liarName} shouts “It’s ${name(decoy)}!” and plants a flag on it. ${honest.name} shouts “${clue ?? 'Not that one!'}”`));
          await wearer.look(.3, -.34, 30); await seconds(1.4); await wearer.look(-.3, -.36, 44); await seconds(1.2); await wearer.pointAt(now, answer[0], 26); await seconds(1.1);
          at(.2, () => caption('In the glasses, the flags float over the bench. The wearer points, pinches and holds to do the deed…'));
          await wearer.pointAt(now, decoy, 30); await seconds(.9);
          const done = await wearer.hold(async () => (await view()).stage !== 'advice', 75); now = await view(); note('deed 1', { option: decoy, done, result: now.result }); if (!done || now.result?.ok !== false) report.errors.push(`The wrong deed on contraption 1 did not go wrong: ${JSON.stringify(now.result)}`);
          caption(`…and it was the wrong ${kind.thing}. ${kind.flop} ${liarName}’s lie pays ${liarName}.`);
          await wearer.rest(); await wearer.look(0, .05, 16); await seconds(2.6); await wearer.look(.1, -.2, 30); await seconds(1.4); await secrets('result 1');
        } else if (round === 1) {
          lie(.8, now.turn, round, decoy); help(1.6, now.turn, round, answer[0]);
          at(1.8, () => caption(`${liarName} tries again: “It’s ${name(decoy)}!” The honest ones flag ${name(answer[0])}.`));
          await wearer.look(.32, -.34, 30); await seconds(1); await wearer.pointAt(now, decoy, 30); await seconds(1.2); await wearer.pointAt(now, answer[0], 30); await seconds(.8);
          const done = await wearer.hold(async () => (await view()).stage !== 'advice', 75); now = await view(); note('deed 2', { option: answer[0], done, result: now.result }); if (!done || now.result?.ok !== true) report.errors.push(`The right deed on contraption 2 did not work: ${JSON.stringify(now.result)}`);
          caption('This time the wearer trusts the right people. Points for the wearer, and for every honest adviser.');
          await wearer.rest(); await wearer.look(0, .1, 20); await seconds(2.6); await secrets('result 2');
        } else {
          const second = all.find(option => !answer.includes(option)) ?? decoy;
          lie(.8, now.turn, round, second); help(1.4, now.turn, round, answer[0]);
          at(1.6, () => caption(`“First, ${name(answer[0])}!” they all agree. Even the liar: a lie works best after some truth.`));
          await wearer.look(-.3, -.34, 30); await seconds(.8); await wearer.pointAt(now, answer[0], 30); await seconds(.9);
          const one = await wearer.hold(async () => { const got = await view(); return got.stage !== 'advice' || got.done.length > 0; }, 75); now = await view(); note('deed 3a', { option: answer[0], done: one, doneList: now.done, stage: now.stage });
          caption(`One down. “Then ${name(second)}!” shouts ${liarName}. “No, ${name(answer[1])}!”`);
          await wearer.rest(); await wearer.look(.1, -.3, 20); await seconds(1.3); await wearer.pointAt(now, answer[1], 28); await seconds(1); await wearer.pointAt(now, second, 30); await seconds(.8);
          const two = await wearer.hold(async () => (await view()).stage !== 'advice', 75); now = await view(); note('deed 3b', { option: second, done: two, result: now.result }); if (!two || now.result?.ok !== false) report.errors.push(`The wrong second step on contraption 3 did not go wrong: ${JSON.stringify(now.result)}`);
          caption(`Wrong again. ${kind.flop}`);
          await wearer.rest(); await wearer.look(0, .05, 16); await seconds(3); await secrets('result 3');
        }
      }

      // The accusation.
      seen = await until(async () => { const got = await view(); return got && (got.phase !== 'live' || got.stage === 'accuse') ? got : null; }, 'the accusation', 30); cues.length = 0;
      const card = seen.advisers.indexOf(seen.roster.find(seat => seat.name === liarName).id), other = seen.advisers.findIndex((_, index) => index !== card);
      caption('Three contraptions done. Now the cards come up: who lied? Point at one and hold.');
      await wearer.look(0, -.12, 24); await seconds(1.2); await wearer.pointCard(seen, other, 26); await seconds(1.3);
      caption(`${nameOf(seen, seen.advisers[other])}? …No. ${liarName} was a little too keen on that flag.`);
      await wearer.pointCard(seen, card, 30); await seconds(1.5); await secrets('accuse');
      const accused = await wearer.hold(async () => (await view()).phase !== 'live', 75); await wearer.rest();
      seen = await phase(['recap'], 20); note('accused', { card, name: liarName, done: accused, reveal: { liars: seen.reveal.liars.map(id => nameOf(seen, id)), caught: seen.reveal.caught, gains: seen.reveal.gains, rounds: seen.reveal.rounds } });
      if (!seen.reveal.caught && lying) report.errors.push('Pointing and holding at the liar’s card did not catch them.');
      caption('The cards turn over one by one…'); await wearer.look(0, -.1, 20); await seconds(2.4);
      caption(seen.reveal.caught ? `Caught! ${liarName} lied all along. Catching a liar is worth 3 to the wearer.` : `${liarName} got away with it.`);
      await until(async () => (await tv.locator('.ba-sums').count()) > 0 || (await view()).phase !== 'recap', 'the sums', 20);
      caption('The sums: honest advice that worked, lies that worked, and a liar caught.');
      await wearer.look(.1, -.05, 30); await seconds(4.2);
      caption('Then the glasses go to the next player. With no phones at all, computer advisers speak in bubbles, and one of them lies.');
      seen = await until(async () => { const got = await view(); return got && got.phase !== 'recap' ? got : null; }, 'the reveal to end', 20); await seconds(3.4);
      note('after the turn', { phase: seen.phase, turn: seen.turn, scores: seen.scores, things });
      record(false); save(captions); note('recording stopped', { seconds: (recorded / fps).toFixed(1) });
    } catch (error) { report.errors.push(String(error?.stack ?? error)); save(captions); leo?.close(); priya?.close(); throw error; }

    // ---- Not recorded: the rest of the evening, on the same clock.
    if (!TAIL) { leo.close(); priya.close(); return; }
    try {
      for (let passes = 0; passes < 5; passes++) { const seen = await phase(['handoff', 'ready', 'finale'], 30); if (seen.phase === 'finale') break; await pass(seen); }
      const finale = await phase(['finale'], 30); note('finale', { scores: finale.scores, names: finale.roster.map(seat => seat.name) });
      await until(results, 'the platform results', 40); note('results', { text: (await tv.locator('.kp-round-results').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
      await ctx.tap(tv, 'Play again'); await until(() => tv.locator('.pxr-lobby').count(), 'the lobby again', 30);
      for (const phone of phones) { await until(() => ctx.rect(phone.page, 'I’m on a phone · Ready'), 'a phone’s Ready button', 20); await ctx.tap(phone.page, 'I’m on a phone · Ready'); }
      leo.ready(); priya.ready(); await until(() => ctx.rect(headset, 'Ready'), 'the glasses’ Ready button', 20); await ctx.tap(headset, 'Ready');
      await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again', 30); await ctx.tap(tv, 'Start game');
      const second = await phase(['handoff', 'ready'], 240); note('second round started', { phase: second.phase, turn: second.turn, scores: second.scores });
    } catch (error) { report.errors.push(String(error?.stack ?? error)); console.error('AFTER THE RECORDING:', error); }
    finally { for (const [name, page] of [['tv', tv], ['glasses', headset], ['Sam', sam.page], ['Bo', bo.page]]) for (const message of page.errors ?? []) report.errors.push(`${name}: ${message}`); save(null); leo.close(); priya.close(); console.log(report.errors.length ? `DEMO CHECKS FAILED\n${report.errors.join('\n')}` : 'DEMO CHECKS PASSED'); }
  },
};
