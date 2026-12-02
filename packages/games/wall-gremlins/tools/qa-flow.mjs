/**
 * Wall Gremlins end to end in real browser pages on a running build: a TV, a stand-in headset and phones.
 * join → mark the headset → start → the wearer enters → a full turn with every kind of gremlin mischief → the next person →
 * the finale → the platform's results → play again. Screenshots and report.json go to --out.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/wall-gremlins/tools/qa-flow.mjs --port 4410 \
 *     [--phones 2] [--https-port 4411] [--out output/xr-prototypes/wall-gremlins/qa] [--seconds 120]
 *
 * --phones 0 is the solo evening with computer gremlins (and tests "Play again" from inside the glasses).
 * --https-port puts the headset page on the https listener, as real glasses would be.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep, standIn } from '../../../party-xr/tools/room.mjs';
import { flinch, gremlinPlay, readView, squareNear, wearerMove } from './driver.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string' }, 'https-port': { type: 'string' }, phones: { type: 'string', default: '2' }, out: { type: 'string' }, seconds: { type: 'string', default: '180' } } });
if (!args.port) throw new Error('Usage: node packages/games/wall-gremlins/tools/qa-flow.mjs --port <port> [--phones 0|1|2] [--https-port <port>] [--out <dir>]');
const phonesWanted = Number(args.phones), out = args.out ?? `output/xr-prototypes/wall-gremlins/qa-${phonesWanted ? `${phonesWanted}-phones` : 'solo'}${args['https-port'] ? '-https' : ''}`, base = `http://127.0.0.1:${args.port}`, headsetBase = args['https-port'] ? `https://127.0.0.1:${args['https-port']}` : base;
mkdirSync(out, { recursive: true });
const report = { base, headsetBase, phones: phonesWanted, steps: [], seen: {}, errors: {} }, t0 = Date.now();
const step = (name, detail) => { report.steps.push({ at: Math.round((Date.now() - t0) / 100) / 10, name, ...(detail === undefined ? {} : { detail }) }); console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), name, detail === undefined ? '' : JSON.stringify(detail)); };
const browser = await launch();
let shots = 0;
const shot = async (page, name) => { const file = `${String(++shots).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: `${out}/${file}` }).catch(error => step(`screenshot ${name} failed`, error.message.split('\n')[0])); return file; };
try {
  const tv = await openPage(browser), glasses = await openPage(browser, { viewport: { width: 960, height: 540 }, https: true });
  const phones = []; for (const [index, name] of ['Sam', 'Bo'].slice(0, phonesWanted).entries()) phones.push({ name, page: await openPage(browser, { viewport: index ? { width: 320, height: 568 } : { width: 390, height: 844 }, mobile: true }) });
  const phase = name => tv.locator(`.wg-tv[data-phase=${name}]`).waitFor({ timeout: 240000 }), view = () => readView(tv);
  const until = async (label, test, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { const value = await view(); if (value && test(value)) return value; } throw new Error(`Timed out waiting for ${label}`); };
  const everyone = [['tv', tv], ['glasses', glasses], ...phones.map(phone => [phone.name.toLowerCase(), phone.page])];

  // Lobby: empty, then a stand-in headset and the phones.
  const code = await hostGame(tv, base, 'wall-gremlins'); step('room', code); await shot(tv, 'tv-lobby-empty');
  await joinSeat(glasses, headsetBase, code, 'Glasses'); for (const phone of phones) await joinSeat(phone.page, base, code, phone.name);
  await shot(glasses, 'headset-lobby-before-claim'); if (phones[0]) await shot(phones[0].page, 'phone-lobby');
  const startDisabled = await tv.getByRole('button', { name: 'Start game', exact: true }).isDisabled(); step('before anyone is the glasses, Start is disabled', { disabled: startDisabled, says: await tv.locator('.kp-lobby-launch p').last().textContent().catch(() => null) });
  await claimHeadset(glasses, { standIn: true }); for (const phone of phones) await readyPhone(phone.page);
  await tv.getByText('Everyone is ready').waitFor(); await shot(tv, 'tv-lobby-ready'); await shot(glasses, 'headset-lobby-claimed');
  // Host settings: a shorter turn through the real rules dialog.
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption(String(args.seconds)); await shot(tv, 'tv-settings'); await click(tv, 'Apply settings');
  await glasses.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
  await tv.getByText('Everyone is ready').waitFor(); await click(tv, 'Start game'); step('started');

  /** One turn. `tour` lists the mischief the wearer walks into on purpose before going for the key and the door. */
  async function turn(number, { tour = [], startFromPhone }) {
    await tv.locator('.wg-tv').waitFor({ timeout: 240000 }); await glasses.locator('.pxr-headset').waitFor({ timeout: 240000 });
    // On a slow box the turn may already be under way when the script gets here: take it from wherever it is.
    let game = await until(`turn ${number}`, value => value.turn.id >= number && ['handoff', 'ready', 'live'].includes(value.turn.phase), 240000);
    const wearer = phones.find(phone => phone.name === game.turn.wearerName), gremlins = phones.filter(phone => phone !== wearer); step(`turn ${number}: wearer`, game.turn.wearerName);
    game = await until('ready', value => value.turn.id === number && ['ready', 'live'].includes(value.turn.phase), 240000);
    if (game.turn.phase === 'ready') { await shot(tv, `t${number}-tv-ready`); await shot(glasses, `t${number}-wearer-ready`); if (wearer) await shot(wearer.page, `t${number}-phone-you-are-up`); if (gremlins[0]) await shot(gremlins[0].page, `t${number}-phone-gremlin-waiting`); }
    // The turn starts itself thirty seconds after the glasses are on; on a slow box the script may get here after that.
    if ((await view()).turn.phase === 'ready') { if (startFromPhone && wearer) await wearer.page.getByRole('button', { name: 'Start my turn', exact: true }).click({ timeout: 8000 }).then(() => step(`turn ${number}: started from the wearer's phone`), () => step(`turn ${number}: started by itself before the tap`)); else await standIn(glasses, 'tap'); }
    await until('live', value => value.turn.id === number && value.turn.phase === 'live', 120000); step(`turn ${number}: live`); await sleep(500);
    await shot(tv, `t${number}-tv-live`); await shot(glasses, `t${number}-wearer-live`); if (gremlins[0]) await shot(gremlins[0].page, `t${number}-phone-map`);
    const gremlin = gremlins[0]?.page;
    /** Drop something from the gremlin's phone a few walking steps from the wearer; retries while the phone says no. Returns the square. */
    const drop = async (name, steps = 3) => {
      if (!gremlin) return null;
      for (let attempt = 0; attempt < 6; attempt++) {
        game = await view(); if (game.turn.phase !== 'live') return null; const cell = squareNear(game, steps) ?? [0, 0];
        const before = game.traps.length; await gremlinPlay(gremlin, name, cell, game.maze); await sleep(700);
        const note = await gremlin.locator('.wg-toast').textContent().catch(() => ''); game = await view();
        if (game.traps.length > before || /set\.|done\.|Lights out/.test(note)) { step(`gremlin: ${name}`, { cell, note }); return cell; }
        step(`gremlin: ${name} refused`, note); await sleep(1500);
      }
      return null;
    };
    /** Walk the wearer towards a square (default: the key, then the door) until `stop` says so. */
    const walk = async (stop, limit = 14, goal, settle = 0) => { for (let i = 0; i < limit; i++) { game = await view(); if (game.turn.phase !== 'live' || await stop(game)) return true; await wearerMove(glasses, { steps: 5, goal, settle }); await sleep(450); } return false; };
    const beside = (value, cell) => Math.abs(cell[0] - value.wearer.cx) + Math.abs(cell[1] - value.wearer.cy) <= 1, has = (value, kind) => value.events.some(event => event.kind === kind);
    let cell = null;
    if (gremlin && tour.includes('wall')) {
      // Fake wall: the wearer's way is blocked until they poke it.
      cell = await drop('Fake wall', 3);
      if (cell) {
        await walk(value => beside(value, cell) || !value.traps.some(trap => trap.kind === 'wall'), 8, cell); await sleep(600); await shot(glasses, `t${number}-wearer-facing-fake-wall`); await shot(tv, `t${number}-tv-fake-wall-is-pink`); await shot(gremlin, `t${number}-phone-fake-wall`);
        await sleep(1500); await wearerMove(glasses, { goal: cell }); await sleep(900); report.seen.pop = has(await view(), 'pop'); await shot(glasses, `t${number}-wearer-popped-it`); step('fake wall popped', report.seen.pop);
      }
    }
    if (gremlin && tour.includes('slime')) {
      cell = await drop('Slime', 3);
      if (cell) { await sleep(300); await shot(glasses, `t${number}-wearer-slime-ahead`); await walk(value => has(value, 'slimed'), 8, cell); await sleep(500); report.seen.slimed = has(await view(), 'slimed'); await shot(glasses, `t${number}-wearer-slimed`); await shot(tv, `t${number}-tv-slimed`); step('slimed', report.seen.slimed); await sleep(1200); }
    }
    if (gremlin && tour.includes('scare')) {
      // Scare boxes until one of each kind has sprung, or the tries run out.
      report.seen.scares ??= [];
      for (let tries = 0; tries < 5 && report.seen.scares.length < 3 && (await view()).turn.phase === 'live'; tries++) {
        cell = await drop('Scare box', 3); if (!cell) break;
        if (tries === 0) { await sleep(400); await shot(gremlin, `t${number}-phone-scare-box`); await shot(glasses, `t${number}-wearer-scare-box-ahead`); }
        const boxId = (await view()).traps.find(trap => trap.kind === 'scare' && trap.cx === cell[0] && trap.cy === cell[1])?.id;
        // The flinch window is 1.6 s from the spring: jolt the stand-in's head the moment the script sees it, then take pictures.
        let jolted = false; await walk(async value => { if (value.sprung?.id === boxId && !jolted) { jolted = true; await flinch(glasses, { size: tries % 2 ? .35 : .9, pause: () => sleep(140) }); } return value.sprung?.id === boxId || !value.traps.some(trap => trap.id === boxId); }, 10, cell, 12);
        const sprung = (await view()).sprung; if (!sprung) continue;
        await shot(glasses, `t${number}-wearer-scare-${sprung.kind}`); await shot(tv, `t${number}-tv-scare-${sprung.kind}`);
        const measured = await until('flinch measured', value => value.flinch?.id === sprung.id, 15000).catch(() => null);
        if (measured) { await sleep(300); await shot(tv, `t${number}-tv-flinch-${measured.flinch.score}`); step('flinch', { scare: sprung.kind, score: measured.flinch.score, points: measured.flinch.points, by: measured.gremlins.find(item => item.id === measured.flinch.by)?.name }); }
        if (!report.seen.scares.includes(sprung.kind)) report.seen.scares.push(sprung.kind);
      }
    }
    if (gremlin && tour.includes('dark')) {
      if (await drop('Lights out')) { await sleep(900); report.seen.dark = (await view()).darkUntil > 0; await shot(glasses, `t${number}-wearer-lights-out`); await shot(tv, `t${number}-tv-lights-out`); await shot(gremlin, `t${number}-phone-lights-out`); }
    }
    if (gremlin && tour.includes('decoy')) {
      cell = await drop('Decoy door', 3);
      if (cell) { await walk(value => beside(value, cell) || has(value, 'decoy'), 8, cell); await sleep(500); await shot(glasses, `t${number}-wearer-decoy-door`); await walk(value => has(value, 'decoy'), 4, cell); await sleep(400); report.seen.decoy = has(await view(), 'decoy'); await shot(glasses, `t${number}-wearer-wrong-door`); step('decoy sprung', report.seen.decoy); }
    }
    if (gremlin && tour.includes('twist')) {
      // A twist somewhere the wearer is not standing: try a few squares until the server takes one.
      for (const tap of [[1, 1], [5, 5], [1, 5], [5, 1], [3, 3]]) { game = await view(); if (game.turn.phase !== 'live' || game.twist) break; const rev = game.rev; await gremlinPlay(gremlin, 'Twist', tap, game.maze); await sleep(350); await shot(tv, `t${number}-tv-twist`); const after = await view(); if (after.rev !== rev) { report.seen.twist = true; await shot(gremlin, `t${number}-phone-twist`); step('twist', tap); break; } await sleep(1500); }
    }
    // Now play it straight: the key, then the door.
    await walk(value => value.wearer.hasKey || value.turn.phase !== 'live', 40); game = await view(); if (game.wearer.hasKey) { await sleep(500); await shot(glasses, `t${number}-wearer-has-key`); step(`turn ${number}: key`); }
    await walk(async value => { const d = Math.abs(value.exit[0] - value.wearer.cx) + Math.abs(value.exit[1] - value.wearer.cy); if (d === 1 && !report.seen[`exit${number}`]) { report.seen[`exit${number}`] = true; await sleep(300); await shot(glasses, `t${number}-wearer-exit-door`); } return value.turn.phase !== 'live'; }, 40);
    // The recap lasts eight seconds; on a slow box the script may arrive late, so take whatever came of the turn.
    game = await until('the turn to end', value => value.turn.id > number || ['recap', 'finale', 'done'].includes(value.turn.phase), 400000); step(`turn ${number}: over`, game.recap ?? game.standings); await sleep(300);
    await shot(tv, `t${number}-tv-recap`); await shot(glasses, `t${number}-wearer-recap`); if (phones[0]) await shot(phones[0].page, `t${number}-phone-recap`);
    return game.recap;
  }
  const first = await turn(1, { tour: phones.length > 1 ? ['scare', 'wall', 'dark'] : ['scare'], startFromPhone: false });
  // A stand-in is always "worn", so the handover is brief: the next person is named on the TV and on their phone, then it is their start.
  if (phones.length > 1) { const next = await until('turn 2', value => value.turn.id === 2, 60000); await shot(tv, 't2-tv-next-person'); await shot(phones.find(phone => phone.name === next.turn.wearerName).page, 't2-phone-put-on-the-glasses'); await turn(2, { tour: ['slime', 'decoy', 'twist'], startFromPhone: true }); }
  // Finale inside the round, on every screen.
  const finale = await until('the finale', value => value.turn.phase === 'finale', 400000); await sleep(800); step('finale', finale.standings);
  await shot(tv, 'finale-tv-1280x720'); await shot(glasses, 'finale-wearer'); for (const phone of phones) await shot(phone.page, `finale-phone-${phone.name.toLowerCase()}`);
  if (!phones.length) {
    // Alone: "Play again" is a button in the maze, 0.5 m below eye level and 1.5 m ahead. Look at it and pinch; a new evening
    // starts in the same round. The finale lasts a minute, so this comes before any slow picture-taking.
    const turnId = finale.turn.id, yaw = await glasses.evaluate(() => window.__partyXrStandIn.yaw);
    for (const pitch of [-.33, -.36, -.3, -.39, -.27]) { await standIn(glasses, 'aim', null); await standIn(glasses, 'look', yaw, pitch); await sleep(1200); if (pitch === -.33) await shot(glasses, 'finale-wearer-aiming-at-play-again'); await standIn(glasses, 'tap'); await sleep(1200); const now = await view(); if (!now || now.turn.id !== turnId) break; }
    const again = await until('a new evening', value => value.turn.id > turnId, 20000); report.seen.inRoundAgain = again.turn.phase !== 'finale'; step('play again from inside the glasses', { turn: again.turn.id, phase: again.turn.phase });
    await until('ready', value => value.turn.phase === 'ready', 60000); await standIn(glasses, 'look', yaw, 0); await standIn(glasses, 'tap'); await until('live', value => value.turn.phase === 'live', 60000); for (let i = 0; i < 3; i++) { await wearerMove(glasses); await sleep(400); } await shot(tv, 'again-tv-live');
    await tv.setViewportSize({ width: 1920, height: 1080 }); await sleep(4000); await shot(tv, 'again-tv-live-1920x1080'); await tv.setViewportSize({ width: 1280, height: 720 }); await sleep(1500);
    step('second evening is live in the same round'); await click(tv, 'Room menu'); await click(tv, 'End round'); await click(tv, 'Confirm'); await tv.getByText('Round ended by the host').waitFor(); step('host ended the round');
  } else {
    // The platform's results after the finale, then Play again: seats and the headset's choice are kept.
    await tv.getByRole('button', { name: 'Play again', exact: true }).waitFor({ timeout: 90000 }); await sleep(700); step('platform results');
    // Big-TV pictures here, where nothing is on a clock: the platform's results, then the live game after Play again.
    await shot(tv, 'results-tv-1280x720'); await tv.setViewportSize({ width: 1920, height: 1080 }); await sleep(1200); await shot(tv, 'results-tv-1920x1080'); await tv.setViewportSize({ width: 1280, height: 720 });
    await shot(phones[0].page, 'results-phone'); await shot(glasses, 'results-headset-page');
    report.results = await tv.locator('.wg-standings li').allTextContents(); step('results rows', report.results);
    await click(tv, 'Play again'); await glasses.locator('.pxr-lobby-seat').waitFor(); await shot(glasses, 'again-headset-lobby'); await glasses.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
    await tv.getByText('Everyone is ready').waitFor(); await click(tv, 'Start game'); await phase('ready'); const again = await view(); report.seen.replay = again.turn.id === 1 && again.standings.every(row => row.total === 0); await shot(tv, 'again-tv-ready'); step('play again: a fresh evening', report.seen.replay);
    await standIn(glasses, 'tap'); await until('live again', value => value.turn.phase === 'live', 60000); await tv.setViewportSize({ width: 1920, height: 1080 }); await sleep(4000); await shot(tv, 'again-tv-live-1920x1080'); await tv.setViewportSize({ width: 1280, height: 720 }); await sleep(1500);
    for (const [size, name] of [[{ width: 844, height: 390 }, '844x390'], [{ width: 667, height: 375 }, '667x375']]) { const gremlinPhone = phones.find(phone => phone.name !== again.turn.wearerName).page; await gremlinPhone.setViewportSize(size); await sleep(1200); await shot(gremlinPhone, `again-phone-map-landscape-${name}`); }
  }
  report.first = first; report.passed = true;
  for (const [name, page] of everyone) report.errors[name] = page.errors;
} catch (error) { report.passed = false; step('FAILED', String(error?.message ?? error).split('\n').slice(0, 3).join(' | ')); }
finally { await browser.close(); }
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); console.log(`\n${report.passed ? 'Flow completed' : 'Flow FAILED'}. ${shots} screenshots and report.json in ${out}`);
process.exitCode = report.passed ? 0 : 1;
