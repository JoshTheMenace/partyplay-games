/**
 * The demo, and the whole loop in a real room on the stepped clock. A scenario for packages/party-xr/tools/record-demo.mjs:
 *
 *   npm run build:isolated -- <run>
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/somethings-off/tools/demo.mjs --port 4452 --max-seconds 125 --keep-frames \
 *     --out output/xr-prototypes/somethings-off/raw.mp4
 *   node packages/games/somethings-off/tools/compose.mjs --phone-every 2      # raw.mp4.frames + captions.json -> demo.mp4
 *
 * The room: the stand-in glasses, Sam's and Bo's phones (on screen) and a third person, Mira, who has no screen at all
 * (a socket: the phone stays in a pocket). The scenario passes turns until Mira wears the glasses, so both phones on screen
 * are meddling. The hunt is set to 30 seconds and the TV to "always shows who changed what" through the host's real
 * settings sheet: a stand-in is not a VR headset, and that is what a TV does in VR, where the wearer cannot see it.
 *
 * Recorded: Mira's ready card, the whole turn (study, dark, hunt, reveal) and what follows it. Sam flips a thing and Bo
 * repaints one through their phones' real 3D views; a computer meddler makes the third change. In the hunt Bo rattles an
 * innocent thing as bait and the wearer falls for it, finds Sam's change by pointing and pinching, and stares straight at
 * Bo's without accusing it. Not recorded but still played on the same stepped clock, and checked: every other turn passed,
 * the final scores, the platform's results, Play again and a second round reaching its first turn (SO_TAIL=0 skips that;
 * SO_TRIAL=1 records a few seconds only). Every time it looks, the script also checks that the glasses' page was never
 * sent the secret. What happened is written to demo-report.json beside the video.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { KIND, KINDS, PER_BAY, THINGS, deed, lookName, whyNot } from '../src/model.ts';
import { Puppet, Wearer, bearing, press, sent, tapSlot } from './drive.mjs';

const OUT = 'output/xr-prototypes/somethings-off', TRIAL = Number(process.env.SO_TRIAL ?? 0), TAIL = process.env.SO_TAIL !== '0';
let mira = null;
const report = { steps: [], errors: [] }, note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const save = captions => { mkdirSync(OUT, { recursive: true }); if (captions) writeFileSync(`${OUT}/captions.json`, JSON.stringify(captions, null, 1)); writeFileSync(`${OUT}/demo-report.json`, JSON.stringify(report, null, 2)); };
const readyUp = page => page.getByRole('button', { name: /Ready$/ }).first().click({ timeout: 8000 }).catch(() => {});

export default {
  game: 'somethings-off', title: 'Something’s Off', phones: ['Sam', 'Bo'], headsetViewport: { width: 960, height: 540 }, phoneEvery: 2,
  subtitle: 'XR prototype · scripted demo · stand-in headset',
  /** Real time, in the lobby: the host's settings sheet, then Mira joins without a screen. */
  async lobby({ tv, headset, phones, click, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('The hunt lasts').selectOption('30'); await tv.getByLabel('This TV shows who changed what').selectOption('all'); await click(tv, 'Apply settings');
    // New rules ask everyone to say ready again.
    await tv.locator('.pxr-lobby').waitFor(); await readyUp(headset); for (const phone of phones) await readyUp(phone.page);
    mira = await new Puppet(base, code, 'Mira').joined; mira.ready(); note('lobby', { code, people: ['Sam', 'Bo', 'Mira'], hunt: 30, tv: 'all' });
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
    const stage = (wanted, max) => until(async () => { const seen = await view(); return seen && (seen.phase !== 'live' || seen.stage === wanted) ? seen : null; }, `the ${wanted}`, max);
    const wearer = new Wearer(headset, () => step()), nameOf = (seen, id) => seen.roster.find(seat => seat.id === id)?.name ?? '?';
    /** The rule the game stands on, checked every time the script looks: the glasses' page is never sent the secret. */
    const secrets = async label => { const told = { glasses: !!(await sent(headset))?.secret, tv: !!(await sent(tv))?.secret, sam: !!(await sent(sam.page))?.secret, bo: !!(await sent(bo.page))?.secret }; note(`secrets: ${label}`, told); if (told.glasses) report.errors.push(`${label}: the glasses were sent the secret`); return told; };
    /** Whoever has the glasses passes: from their own phone, or over Mira's socket. */
    const pass = async seen => { const name = nameOf(seen, seen.wearer), phone = phones.find(item => item.name === name);
      if (phone) { await until(() => ctx.rect(phone.page, 'Skip my turn'), `${name}’s Skip button`, 20); await ctx.tap(phone.page, 'Skip my turn'); } else mira.act({ kind: 'skip', turn: seen.turn });
      await until(async () => { const next = await view(); return !next || next.turn !== seen.turn || next.phase === 'finale'; }, 'the turn to pass', 20); note('passed', { name, turn: seen.turn }); };
    /**
     * A phone picks: tap a thing in its 3D view, tap what to do, then back out to the whole cabinet. Three moments on the
     * clock, so the wearer keeps moving meanwhile. The thing is chosen from what the phone was sent, when it taps.
     */
    const bay = index => Array.from({ length: PER_BAY }, (_, i) => index * PER_BAY + i), mid = slot => slot % PER_BAY >= 3 && slot % PER_BAY < 6;
    const choose = (secret, slots, kind) => [...slots.filter(mid), ...slots].find(slot => !secret.changes.some(change => change.a === slot || change.b === slot) && !whyNot(kind, secret.now[slot]) && !THINGS[secret.now[slot][0]].silly);
    const meddle = (delay, phone, slots, kind) => {
      at(delay, async () => { const secret = (await sent(phone.page)).secret, slot = choose(secret, slots, kind); note('tapped', { name: phone.name, slot, thing: lookName(secret.now[slot]) }); await tapSlot(phone.page, slot); });
      at(delay + 1.6, async () => note('chose', { name: phone.name, kind, pressed: await press(phone.page, KIND[kind].label) }));
      at(delay + 3, () => press(phone.page, '‹'));
    };

    try {
      record(false);
      await ctx.tap(tv, 'Start game'); let seen = await phase(['handoff', 'ready'], 240); note('round started', { turns: seen.turns });
      // Pass the glasses along until Mira has them: Sam and Bo both meddle in what is recorded.
      for (let passes = 0; seen.wearer !== mira.id; passes++) { if (passes > 3) throw new Error('Mira never got the glasses.'); await pass(seen); seen = await phase(['handoff', 'ready'], 30); }
      await wearer.look(0, 0, 2); seen = await phase(['ready'], 30); await until(() => headset.evaluate(() => !!window.__soWearer?.start()), 'the Start button in the glasses', 20);
      const idOf = name => seen.roster.find(seat => seat.name === name).id, samId = idOf('Sam'), boId = idOf('Bo');
      note('Mira has the glasses', { turn: seen.turn, of: seen.turns, meddlers: seen.saboteurs }); await secrets('ready'); await seconds(1);

      // ---- Recorded from here.
      record(true);
      caption('One player wears the XR glasses. A cabinet of 27 curiosities stands around them, behind blinds.');
      await seconds(TRIAL ? 1 : 4.5);
      caption('Pinch to start. They get 20 seconds to memorise it: point at a thing to see its name.');
      await seconds(1.2); if (!(await wearer.start())) throw new Error('The Start button never came up in the glasses.');
      await phase(['live'], 20); await until(async () => (await sent(sam.page))?.secret, 'Sam’s phone to be sent the cabinet', 10); note('study', { turn: (await view()).turn });
      if (TRIAL) { meddle(1.5, sam, bay(1), 'flip'); await wearer.look(.6, -.05, 45); await seconds(4); record(false); save(captions); mira.close(); return; }
      at(2.2, () => caption('Meanwhile each phone secretly picks one thing and what to do to it. Bold changes are worth 1, subtle ones 3.'));
      meddle(3, sam, bay(1), 'flip'); meddle(8.6, bo, bay(2), 'paint');
      at(10.5, () => caption('The phones see the room from above and behind the wearer: their head, their hands, where they are looking.'));
      // The wearer reads the shelves: left case, a thing or two pointed at, the middle, the right.
      await wearer.look(.72, .04, 40); await seconds(.8); await wearer.pointAt(1, 16); await seconds(1.2); await wearer.pointAt(7, 16); await seconds(1); await wearer.rest();
      await wearer.look(.1, .05, 36); await seconds(1); await wearer.pointAt(13, 14); await seconds(1.2); await wearer.rest(); await wearer.look(-.1, -.3, 26); await seconds(.8);
      await wearer.look(-.72, .02, 40); await seconds(1); await wearer.pointAt(22, 14); await seconds(1); await wearer.rest(); await wearer.look(-.6, -.3, 26); await wearer.look(0, -.05, 40);
      await secrets('study');

      seen = await stage('dark', 25); note('dark', { locked: seen.locked, of: seen.saboteurs }); cues.length = 0;
      caption('Lights out. Every change makes its own noise, so the wearer hears what kind of mischief: not where.');
      at(3.2, () => caption('This TV is in on it, because in VR the wearer cannot see it. With see-through glasses it keeps the secrets.'));
      await wearer.look(.25, 0, 30); await wearer.look(-.2, .05, 40); await wearer.look(0, 0, 30); await secrets('dark');

      seen = await stage('hunt', 25); const secret = (await sent(bo.page)).secret, made = secret.changes, busy = new Set(made.flatMap(change => [change.a, change.b]));
      const sams = made.find(change => change.by === samId), bos = made.find(change => change.by === boId), bait = [...bay(0).filter(mid), ...bay(0)].find(slot => !busy.has(slot));
      note('hunt', { heard: seen.heard.map(kind => KINDS[kind]), changes: made.map(change => `${nameOf(seen, change.by)} ${KINDS[change.kind]} ${change.a}`), bait: THINGS[secret.now[bait][0]].name });
      caption('Lights on. The wearer hunts: point at what changed, and pinch to accuse it.');
      // Bo sets bait: an innocent thing rattles, and the wearer falls for it.
      at(3.6, async () => { await tapSlot(bo.page, bait); caption('The phones stay busy: Bo rattles an innocent thing as bait…'); });
      at(5.2, async () => note('bait', { rattled: await press(bo.page, 'Bait') }));
      await wearer.look(-.5, -.05, 40); await wearer.look(-.15, -.25, 34); await wearer.look(.3, .05, 40);
      await until(async () => (await view()).events.some(event => event.k === 'rattle'), 'the rattle', 6); await seconds(.5);
      await wearer.pointAt(bait, 20); await seconds(.4); await wearer.pinch(6); await wearer.rest();
      seen = await until(async () => { const now = await view(); return now.tally.wrong ? now : null; }, 'the wrong accusation', 4); note('wrong', { event: seen.events.at(-1), left: seen.left });
      caption('…and the wearer falls for it. A wrong guess costs 4 seconds and pays every phone; Bo’s bait pays extra.');
      await press(bo.page, '‹'); await seconds(3.4);
      // Sam's change is found.
      await wearer.look(bearing(sams.a).yaw * .7, -.05, 30); await seconds(.5); const aimed = await wearer.pointAt(sams.a, 18); await seconds(.7); await wearer.pinch(6); await wearer.rest();
      seen = await until(async () => { const now = await view(); return now.tally.found ? now : null; }, 'the find', 4).catch(() => null); note('found', { aimed, found: seen?.tally.found ?? 0 }); if (!seen) report.errors.push('Pointing and pinching at Sam’s change did not find it.');
      caption(`Got one! Sam ${deed(KINDS[sams.kind], secret.base[sams.a], secret.now[sams.a], sams.b === undefined ? undefined : secret.base[sams.b])}. Points to the wearer, none to Sam.`);
      await seconds(3.6);
      // Bo's change is stared at, and survives.
      caption('A phone knows when the wearer is looking right at its change. Bo keeps a straight face…');
      const to = bearing(bos.a); await wearer.look(to.yaw, to.pitch, 34); await seconds(2.4);
      note('stare', { hot: await bo.page.evaluate(() => document.querySelector('.so-phone')?.dataset.hot ?? null) }); await secrets('hunt');
      await wearer.look(to.yaw + .25, to.pitch - .2, 24); await wearer.look(.55, -.2, 44); await seconds(1); await wearer.look(.2, .05, 40);

      seen = await phase(['recap'], 30); const items = seen.reveal.items; note('recap', { items: items.map(item => `${nameOf(seen, item.by)} ${KINDS[item.kind]} ${item.found ? 'found' : 'survived'} +${item.pay}`), gains: seen.reveal.gains, wrongs: seen.reveal.wrongs });
      caption('Time! The cabinet goes back to how it was, then every change happens again: who did it, and whether it got away.');
      // The wearer turns to each change as it is replayed.
      await wearer.look(0, -.05, 30); await seconds(2.2 - 30 / fps);
      for (const [index, item] of items.entries()) { const where = bearing(item.a); if (index && index === items.length - 2) caption('The glasses get the same reveal: what was caught, and what the wearer walked right past.'); await wearer.look(where.yaw * .9, where.pitch * .8, 28); await seconds(3.2 - 28 / fps); }
      caption('The sums: subtle changes that survive pay the most, and so does a wrong guess you baited.');
      await wearer.look(0, -.05, 36); seen = await until(async () => { const now = await view(); return now && now.phase !== 'recap' ? now : null; }, 'the reveal to end', 20);
      caption(seen.phase === 'finale' ? 'Everyone has worn the glasses: final scores, then play again.' : 'Then the glasses pass to the next player, with a new cabinet.');
      await seconds(4.5); note('after the turn', { phase: seen.phase, turn: seen.turn, scores: seen.scores });
      record(false); save(captions); note('recording stopped', { seconds: (recorded / fps).toFixed(1) });
    } catch (error) { report.errors.push(String(error?.stack ?? error)); save(captions); throw error; }

    // ---- Not recorded: the rest of the evening, on the same clock.
    if (!TAIL) { mira.close(); return; }
    try {
      for (let passes = 0; passes < 4; passes++) { const seen = await phase(['handoff', 'ready', 'finale'], 30); if (seen.phase === 'finale') break; await pass(seen); }
      const finale = await phase(['finale'], 30); note('finale', { scores: finale.scores, names: finale.roster.map(seat => seat.name) });
      await until(results, 'the platform results', 40); note('results', { text: (await tv.locator('.kp-round-results').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
      await ctx.tap(tv, 'Play again'); await until(() => tv.locator('.pxr-lobby').count(), 'the lobby again', 30);
      for (const phone of phones) { await until(() => ctx.rect(phone.page, 'I’m on a phone · Ready'), 'a phone’s Ready button', 20); await ctx.tap(phone.page, 'I’m on a phone · Ready'); }
      mira.ready(); await until(() => ctx.rect(headset, 'Ready'), 'the glasses’ Ready button', 20); await ctx.tap(headset, 'Ready');
      await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again', 30); await ctx.tap(tv, 'Start game');
      const second = await phase(['handoff', 'ready'], 240); note('second round started', { phase: second.phase, turn: second.turn, scores: second.scores });
    } catch (error) { report.errors.push(String(error?.stack ?? error)); console.error('AFTER THE RECORDING:', error); }
    finally { for (const [name, page] of [['tv', tv], ['glasses', headset], ['Sam', sam.page], ['Bo', bo.page]]) for (const message of page.errors ?? []) report.errors.push(`${name}: ${message}`); save(null); mira.close(); console.log(report.errors.length ? `DEMO CHECKS FAILED\n${report.errors.join('\n')}` : 'DEMO CHECKS PASSED'); }
  },
};
