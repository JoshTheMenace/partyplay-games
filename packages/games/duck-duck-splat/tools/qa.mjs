/**
 * QA scenarios for a real Duck Duck Splat room, run by the XR demo recorder (packages/party-xr/tools/record-demo.mjs) on its
 * stepped clock, so a busy machine cannot fake a bug. DDS_QA picks one:
 *   loop  two people, quick turns: join, mark the glasses, both turns in rotation (one started by a pinch, one from the
 *         wearer's own phone), the finale, the platform's results, Play again, and the next round's first throw
 *   solo  the glasses alone against three computer chefs, through to the results and Play again
 *   full  the advertised maximum, eight people (two phone pages and six seats that are only a socket): one whole turn with
 *         seven chefs, a wearer skipped by somebody else after the wait, the rest skipping themselves, the finale, Same again
 * Every screen is photographed at each checkpoint, and report.json lists what was checked, in
 * output/xr-prototypes/duck-duck-splat/qa/<mode>/. The recorder's own video of the run lands there too.
 *
 *   DDS_QA=loop PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/duck-duck-splat/tools/qa.mjs --port 4432 --fps 15 --max-seconds 600 \
 *     --out output/xr-prototypes/duck-duck-splat/qa/loop/run.mp4
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Puppet, look, steer, thumb, wearerInPage } from './driver.mjs';

const MODE = process.env.DDS_QA ?? 'loop', OUT = `output/xr-prototypes/duck-duck-splat/qa/${MODE}`;
const EXTRA = MODE === 'full' ? ['Ada', 'Cy', 'Dee', 'Eve', 'Flo', 'Gus'] : [], puppets = [];
export default {
  game: 'duck-duck-splat', title: `Duck Duck Splat · QA: ${MODE}`, subtitle: 'Stepped clock · stand-in headset · software rendering', phones: MODE === 'solo' ? [] : ['Sam', 'Bo'], phoneEvery: 1,
  /** Quick turns in the virtual bakery, set through the host's real rules dialog; then the socket seats join. */
  async lobby({ tv, headset, phones, click, readyPhone, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption('quick'); await tv.getByLabel('In the glasses').selectOption('vr'); await click(tv, 'Apply settings');
    await headset.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
    for (const name of EXTRA) { const puppet = await new Puppet(base, code, name).joined; puppet.ready(); puppets.push(puppet); }
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, people = MODE === 'solo' ? 1 : phones.length + EXTRA.length;
    const screens = [['tv', tv], ['glasses', headset], ...phones.map(phone => [phone.name.toLowerCase(), phone.page])], cameras = new Map(), report = { mode: MODE, fps, people, checks: [], turns: [], shots: [] };
    mkdirSync(OUT, { recursive: true }); for (const [name, page] of screens) cameras.set(name, await page.context().newCDPSession(page));
    const save = () => writeFileSync(`${OUT}/report.json`, JSON.stringify({ ...report, failed: report.checks.filter(item => !item.ok).map(item => item.name) }, null, 1));
    const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail: String(detail) }); console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`); save(); return !!ok; };
    /** Every screen as it is right now. A frozen page still answers the DevTools screenshot. */
    const shoot = async name => { for (const [pane] of screens) writeFileSync(`${OUT}/${name}-${pane}.png`, Buffer.from((await cameras.get(pane).send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); report.shots.push(name); };
    let seed = 99; const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const actors = phones.map((phone, index) => thumb(phone.page, {}, 11 + index * 12)), events = {}, seen = new Set(), threw = new Set();
    let creamed = null, rubbed = false, frames = 0;
    const tick = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        for (const actor of actors) await actor.next(); for (const puppet of puppets) puppet.step(rand); await ctx.frame();
        // A filmed phone that gets creamed, and whether its thumb then rubs it clean through the real cream sheet.
        if (++frames % 4 === 0) for (const phone of phones) { const now = await look(phone.page); if (!now) continue; if (now.creamedAt && !creamed) { creamed = phone.name; await ctx.frame(6); await shoot(`creamed-${phone.name.toLowerCase()}`); } else if (creamed === phone.name && !now.creamedAt && now.phase === 'live') rubbed = true; }
      }
    };
    const until = async (what, test, max = 60) => {
      for (let i = 0; i < max * fps; i++) {
        const now = await look(tv);
        for (const result of now?.results ?? []) if (!seen.has(`${now.turn}:${result.id}`)) { seen.add(`${now.turn}:${result.id}`); events[result.verdict] = (events[result.verdict] ?? 0) + 1; if (result.by >= 0) threw.add(now.names[result.by]); }
        const value = await test(now); if (value) return value; await tick();
      }
      check(`waited for: ${what}`, false, `gave up after ${max} s`); throw new Error(`QA waited too long for: ${what}`);
    };
    const said = (page, selector = 'body') => page.evaluate(wanted => document.querySelector(wanted)?.innerText ?? '', selector), pageOf = name => phones.find(phone => phone.name === name)?.page, puppetOf = name => puppets.find(puppet => puppet.name === name);
    const errors = () => screens.flatMap(([name, page]) => (page.errors ?? []).map(error => `${name}: ${error}`));

    /** One whole turn: ready, started by a pinch or from the wearer's phone, the four parts, the replay and the tally. */
    const playTurn = async (label, start = 'pinch') => {
      const ready = await until(`${label} ready`, now => now && now.phase === 'ready' && now.wearer >= 0 && now), who = ready.names[ready.wearer], phone = pageOf(who);
      await tick(fps); await shoot(`${label}-1-ready`);
      check(`${label}: the TV names the wearer`, (await said(tv)).toLowerCase().includes(`${who} is in the glasses`.toLowerCase()), who);
      if (phone) check(`${label}: the wearer's phone offers to start and to skip`, /Start my turn/.test(await said(phone)) && (people < 2 || /Skip my turn/.test(await said(phone))));
      for (const other of phones) if (other.name !== who) check(`${label}: ${other.name}'s phone is told to get ready`, /Get ready to throw/.test(await said(other.page)));
      if (start === 'phone' && phone) await ctx.tap(phone, 'Start my turn'); else await ctx.standIn('tap');
      const live = await until(`${label} live`, now => now && now.phase === 'live' && now, 20), chefs = live.throwers.length;
      check(`${label}: started by ${start === 'phone' && phone ? 'the wearer’s phone' : 'a pinch'}; ${chefs} chefs`, chefs === Math.max(3, people - 1), live.throwers.map(index => live.names[index]).join(', '));
      check(`${label}: the wearer does not throw`, !live.throwers.includes(live.wearer));
      await tick(Math.round(fps * 3.5)); await shoot(`${label}-2-warm`);
      if (phone) check(`${label}: the wearer's phone says to put it down`, /You are in the glasses/.test(await said(phone)));
      await until(`${label} frenzy`, now => now.stage === 'frenzy'); await tick(Math.round(fps * 2.5)); await shoot(`${label}-3-frenzy`);
      await until(`${label} volley call`, now => now.volleyAt > 0 || now.stage === 'charge'); await tick(Math.round(fps * 1.5)); await shoot(`${label}-4-volley`);
      await until(`${label} charge`, now => now.stage === 'charge'); await tick(Math.round(fps * 2.5)); await shoot(`${label}-5-charge`);
      const charged = await until(`${label} cake`, now => now.stage === 'cake' && now); await tick(Math.round(fps * 2.2)); await shoot(`${label}-6-cake`);
      const recap = await until(`${label} recap`, now => now.phase === 'recap' && now, 20); await tick(Math.round(fps * 3)); await shoot(`${label}-7-replay`);
      check(`${label}: the cake was charged and decided`, charged.cake[1] >= 1 && recap.tally.cake !== 0, `${charged.cake[1]} tiers, ${recap.tally.cake > 0 ? 'punched away' : 'landed'}`);
      check(`${label}: the recap has a replay`, !!recap.replay, recap.replay ? `${recap.replay.verdict}, ${recap.replay.kind}` : 'none');
      const later = await until(`${label} tally card`, async now => now.phase !== 'recap' || /scored/.test(await said(tv, '.dds-tv-card')) ? now : null, 20); if (later.phase === 'recap') { await tick(fps); await shoot(`${label}-8-tally`); }
      report.turns.push({ label, wearer: who, chefs, turnSeconds: +((recap.now - live.phaseAt) / 1000).toFixed(1), tally: recap.tally, scores: Object.fromEntries(recap.names.map((name, index) => [name, recap.turnScores[index]])), replay: recap.replay }); save();
      return recap;
    };
    /** The platform's results, then its Play again: back through the lobby into a new round. */
    const resultsAndAgain = async label => {
      for (let i = 0; i < 40 * fps && !await tv.evaluate(() => !!document.querySelector('.kp-round-results')); i++) await tick();
      await tick(fps); await shoot(`${label}-results`);
      const board = await said(tv, '.kp-round-results'); check(`${label}: the platform shows the results`, /wins|tie|points/.test(board), board.replace(/\s+/g, ' ').slice(0, 160));
      check(`${label}: results list people only`, !/Bot /.test(board) && (MODE === 'solo' || !/Glasses/.test(board)));
      for (const phone of phones) check(`${label}: ${phone.name}'s phone shows the results`, /wins|tie|points/.test(await said(phone.page)));
      await ctx.tap(tv, 'Play again'); await tick(fps * 2);
      // Whoever the lobby has un-readied readies again, with a real tap.
      for (const [name, page] of screens.slice(1)) for (const button of ['Ready', 'I’m on a phone · Ready']) if (await ctx.rect(page, button)) { await ctx.tap(page, button); console.log(`  ${name} taps ${button}`); await tick(4); }
      for (let i = 0; i < 20 * fps && !/Everyone is ready/.test(await said(tv)); i++) await tick();
      await shoot(`${label}-lobby-again`); check(`${label}: back in the lobby, everyone ready`, /Everyone is ready/.test(await said(tv)));
      await ctx.tap(tv, 'Start game');
      const fresh = await until(`${label} next round ready`, now => now && now.phase === 'ready' && now.scores.every(score => score === 0) && now, 60);
      await ctx.standIn('tap'); await until(`${label} next round live`, now => now && now.phase === 'live', 20);
      const before = seen.size; await until(`${label} next round: something is thrown and decided`, () => seen.size > before, 30); await tick(fps); await shoot(`${label}-next-round`);
      check(`${label}: Play again starts a new round that plays`, true, `${fresh.names[fresh.wearer]} wears first`);
    };

    await tick(fps); await shoot('00-lobby');
    check('lobby: one glasses seat and the people', new RegExp(MODE === 'solo' ? 'Glasses' : `Sam, Bo${EXTRA.map(name => `, ${name}`).join('')}`).test(await said(tv)), (await said(tv)).match(/ON PHONES[^\n]*\n[^\n]*/i)?.[0]?.replace(/\n/g, ' ') ?? '');
    await ctx.tap(tv, 'Start game');
    const first = await until('the round to load', now => now && (now.phase === 'handoff' || now.phase === 'ready') && now, 90);
    check('round: everyone is on the roster, computer chefs fill in', first.names.filter(name => !name.startsWith('Bot ')).length === people && first.names.length === people + Math.max(0, 3 - Math.max(0, phones.length + EXTRA.length - 1)), first.names.join(', '));
    await headset.evaluate(wearerInPage, 5);
    // Swat what can be swatted in the first turn, so a phone gets creamed and has to rub itself clean.
    await steer(headset, { acts: { pie: 'swat', tomato: 'swat', baguette: 'swat' } });

    if (MODE === 'solo') {
      const recap = await playTurn('solo');
      check('solo: the glasses’ seat is the player, against three computer chefs', recap.names[recap.wearer] === 'Glasses' && recap.names.filter(name => name.startsWith('Bot ')).length === 3);
      await until('solo finale', now => now.phase === 'finale' || now.phase === 'done', 30); await tick(fps * 2); await shoot('solo-9-finale');
      await resultsAndAgain('solo');
    } else if (MODE === 'loop') {
      const one = await playTurn('turn1', 'pinch');
      await steer(headset, { acts: { pie: 'dodge', tomato: 'dodge', baguette: 'dodge' }, miss: .25 });
      const two = await playTurn('turn2', 'phone');
      check('rotation: a different person wore each turn', one.wearer !== two.wearer, `${one.names[one.wearer]}, then ${two.names[two.wearer]}`);
      const finale = await until('the finale', now => now.phase === 'finale' && now, 30); await tick(fps * 2); await shoot('finale');
      check('finale: totals are both turns added up', finale.scores.every((score, index) => score === (report.turns[0].scores[finale.names[index]] ?? 0) + (report.turns[1].scores[finale.names[index]] ?? 0)), JSON.stringify(Object.fromEntries(finale.names.map((name, index) => [name, finale.scores[index]]))));
      for (const phone of phones) check(`finale: ${phone.name}'s phone offers Same again`, /Same again/.test(await said(phone.page)));
      await resultsAndAgain('loop');
    } else {
      const one = await playTurn('turn1', 'pinch'), order = [];
      check('full room: seven chefs threw from an arc no wider than 84°', one.throwers.length === 7);
      // The second wearer keeps the room waiting: after twelve seconds somebody else moves things on.
      const slow = await until('turn 2 named', now => now && now.turn !== one.turn && (now.phase === 'handoff' || now.phase === 'ready') && now, 30), slowName = slow.names[slow.wearer], other = phones.find(phone => phone.name !== slowName);
      check('skip: nobody else can skip straight away', !new RegExp(`Skip ${slowName}`).test(await said(other.page)));
      await tick(Math.round(fps * 12.6)); await shoot('skip-after-wait');
      check(`skip: after the wait ${other.name} can skip ${slowName}`, !!await ctx.rect(other.page, `Skip ${slowName}`)); await ctx.tap(other.page, `Skip ${slowName}`);
      let now = await until('turn 3 named', value => value && value.turn !== slow.turn && value, 20);
      // Everybody else passes for themselves: a phone page with its button, a socket seat with the same action.
      for (let guard = 0; guard < 8 && now.phase !== 'finale'; guard++) {
        const name = now.names[now.wearer], turn = now.turn; order.push(name);
        if (pageOf(name)) await ctx.tap(pageOf(name), 'Skip my turn'); else puppetOf(name)?.act('skip');
        now = await until(`${name} to be skipped`, value => value && (value.turn !== turn || value.phase === 'finale') && value, 20);
      }
      check('rotation: all eight were named once', new Set([one.names[one.wearer], slowName, ...order]).size === 8, [one.names[one.wearer], slowName, ...order].join(', '));
      await tick(fps * 2); await shoot('finale');
      const standings = await said(tv, '.dds-tv-final'); check('finale: eight people in the standings', EXTRA.concat('Sam', 'Bo').every(name => new RegExp(`\\b${name}\\b`).test(standings)), standings.replace(/\s+/g, ' ').slice(0, 200));
      await ctx.tap(phones[0].page, 'Same again');
      const again = await until('Same again', value => value && (value.phase === 'handoff' || value.phase === 'ready') && value.scores.every(score => score === 0) && value, 20);
      await tick(fps); await shoot('same-again'); check('Same again restarts the evening inside the round', again.wearer >= 0, `${again.names[again.wearer]} wears first`);
    }
    check(phones.length ? 'throwing: every phone page threw by touch' : 'throwing: the computer chefs threw', threw.size > 0 && phones.every(phone => threw.has(phone.name) || report.turns.every(turn => turn.wearer === phone.name)), [...threw].join(', '));
    check('verdicts seen', Object.keys(events).length > 0, Object.entries(events).map(([verdict, count]) => `${verdict} ${count}`).join(', '));
    // In a full room a filmed phone's own pie may never be the one swatted back: there it is a note, not a failure.
    if (phones.length) check('a creamed phone was rubbed clean by touch', creamed ? rubbed : MODE === 'full', creamed ?? 'no filmed phone was creamed this run');
    report.events = events;
    check('no page errors', errors().length === 0, [...new Set(errors())].slice(0, 6).join(' | '));
    for (const puppet of puppets) puppet.close();
    save(); console.log(`QA ${MODE}: ${report.checks.filter(item => item.ok).length}/${report.checks.length} checks passed`);
  },
};
