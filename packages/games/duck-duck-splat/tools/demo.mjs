/**
 * The Duck Duck Splat demo, as a scenario for packages/party-xr/tools/record-demo.mjs: a real room with a TV, a stand-in
 * headset and three people. Ada wears the glasses first (her phone is face down, so her seat is only a socket), which leaves
 * both phones on camera throwing: Sam and Bo, with one computer chef to make three. One whole turn at the game's real pace,
 * the replay, and the glasses changing hands. Everything goes through the real controls.
 *
 *   npm run build:isolated -- <run>
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/duck-duck-splat/tools/demo.mjs --port 4431 --max-seconds 150 --keep-frames \
 *     --out output/xr-prototypes/duck-duck-splat/raw.mp4
 *   node packages/games/duck-duck-splat/tools/compose.mjs      # raw.mp4.frames + captions.json -> demo.mp4 and shots/
 *
 * The recorder's own raw.mp4 has no captions and is not the deliverable. This scenario writes captions.json beside it: the
 * captions and stills by video frame, and the stretch of game time that was not filmed (the round loading), which the
 * soundtrack has to skip.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Puppet, look, steer, thumb, wearerInPage } from './driver.mjs';

const OUT = 'output/xr-prototypes/duck-duck-splat';
let ada = null;
export default {
  game: 'duck-duck-splat', title: 'Duck Duck Splat · XR prototype', phones: ['Sam', 'Bo'], phoneEvery: 1,
  /** The virtual bakery, set through the host's real rules dialog; then Ada joins with her phone face down. */
  async lobby({ tv, headset, phones, click, readyPhone, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('In the glasses').selectOption('vr'); await click(tv, 'Apply settings');
    await headset.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
    ada = await new Puppet(base, code, 'Ada').joined; ada.ready();
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, [sam, bo] = phones, captions = [], stills = [], report = { events: [] };
    let recorded = 0, filming = true, skipped = null;
    const orders = { Sam: { fire: false, think: 0 }, Bo: { fire: false, think: 0 } }, actors = [thumb(sam.page, orders.Sam, 11), thumb(bo.page, orders.Bo, 23)];
    /** One video frame: every thumb moves, then every clock. */
    const tick = async (count = 1) => { for (let i = 0; i < count; i++) { for (const actor of actors) await actor.next(); await ctx.frame(); if (filming) recorded++; } };
    const seconds = s => tick(Math.round(s * fps)), until = async (test, max = 40) => { for (let i = 0; i < max * fps; i++) { const value = await test(await look(tv)); if (value) return value; await tick(); } throw new Error('The demo waited too long for something.'); };
    const note = (kind, extra = {}) => { report.events.push({ at: +(recorded / fps).toFixed(2), kind, ...extra }); console.log(`  ${(recorded / fps).toFixed(1).padStart(5)}s  ${kind}${extra.text ? `: ${extra.text}` : ''}`); };
    const caption = text => { captions.push({ frame: recorded, text }); note('caption', { text }); }, still = (name, inFrames = 0) => { stills.push({ frame: recorded + inFrames, name }); };
    const film = on => { ctx.record(on); filming = on; };
    const save = () => { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/captions.json`, JSON.stringify({ fps, frames: recorded, skipped, captions, stills, report }, null, 1)); };
    const throwNow = (name, act, aim) => { const order = orders[name]; order.aim = aim ? () => aim : undefined; order.fire = true; order.onThrow = kind => { order.fire = false; note('throw', { text: `${name} throws a ${kind}${act ? ` (wearer will ${act})` : ''}` }); }; return act; };

    // The lobby: who is the glasses, who is on a phone.
    caption('One device is the XR glasses. Everyone else joins the room on their phone.');
    await seconds(3);
    // Not filmed: the round loading, and passing the glasses along until it is Ada's turn (the wearer's phone is the one face down).
    film(false); const cutAt = await tv.evaluate(() => performance.now());
    await ctx.tap(tv, 'Start game'); await until(now => now && (now.phase === 'handoff' || now.phase === 'ready'), 60);
    await headset.evaluate(wearerInPage, 5);
    for (let passes = 0; passes < 3; passes++) {
      const now = await until(value => value && value.wearer >= 0 && value); if (now.names[now.wearer] === 'Ada') break;
      const phone = phones.find(item => item.name === now.names[now.wearer]); await ctx.tap(phone.page, 'Skip my turn'); await until(value => value && value.turn !== now.turn);
    }
    const start = await until(now => now && now.phase === 'ready' && now, 30); if (start.names[start.wearer] !== 'Ada') throw new Error('Ada never got the glasses.');
    const index = name => start.names.indexOf(name); await seconds(.6);
    skipped = { atFrame: recorded, ms: Math.round(await tv.evaluate(() => performance.now()) - cutAt) }; film(true);

    caption('Ada wears the glasses and stands on the spot. Sam and Bo are chefs behind the counter, and a computer chef makes three.');
    await seconds(3.6); still('ready', -20);
    await ctx.standIn('tap'); const live = await until(now => now && now.phase === 'live' && now, 20), played = now => now.now - live.phaseAt;
    caption('On a phone you look out from your own chef. Drag to aim, let go to throw. The chef winds up first, so the wearer can read it.');

    // The turn, by what has happened so far. Each cue fires once, in order, when its test passes.
    // A cue with a deadline (milliseconds of play) fires then at the latest, so one thing that does not happen cannot stall the rest.
    let stage = 'warm', cue = 0; const seen = new Set();
    const cues = [
      [now => played(now) > 1300, () => steer(headset, { by: { [index('Sam')]: [throwNow('Sam', 'dodge', [0, 1.62])] } })],
      [now => played(now) > 3900, () => steer(headset, { by: { [index('Bo')]: [throwNow('Bo', 'take', [0, 1.6])] } })],
      [now => now.cream > 0, () => { caption('A hit smears cream across the wearer’s view and costs a spotless point. They wipe it off by passing a hand in front of their face.'); still('splat', 12); }, 9000],
      [now => played(now) > 8200 && now.cream === 0, () => steer(headset, { by: { [index('Sam')]: [throwNow('Sam', 'swat', [0, 1.6])] } }), 10500],
      [now => now.results.some(result => result.verdict === 'back' && result.by === index('Sam')), () => { caption('Swat a pie with an open hand and it flies back. That chef’s phone is creamed until they rub it clean with a finger.'); still('creamed', 38); }, 13200],
      [now => now.stage === 'frenzy', () => { caption('Then the frenzy. Each food asks a different move: duck under a pizza, lean round a baguette, swat a water balloon.'); for (const order of Object.values(orders)) Object.assign(order, { fire: true, think: undefined, aim: undefined, onThrow: undefined }); return steer(headset, { miss: .2, by: {} }); }],
      [now => now.volleyAt > 0, () => { caption('Volley! Every chef holds an aim and they all fire together on GO.'); still('volley', 111); }],
      [now => played(now) > 28500, () => caption('The house lobs the wearer a cream cannon. Catch it, point, pinch: now it is the chefs’ turn to duck.')],
      [now => played(now) > 41500 && now.cannon[0] === 0, () => caption('The TV shows the wearer as an avatar that gets messier with every splat. The inset is their own view, cream and all.'), 44000],
      [now => now.stage === 'charge', () => { caption('The finale: the whole room taps to charge one enormous cake.'); }],
      [now => now.stage === 'cake', () => { caption('Here it comes. Punch it away with both hands!'); still('cake', 62); }],
      [now => now.phase === 'recap', () => caption('Time! The TV replays the best moment of the turn in slow motion.')],
    ];
    await until(async now => {
      if (!now) return false;
      if (now.stage !== stage) { stage = now.stage; note('stage', { text: stage }); }
      for (const result of now.results) if (!seen.has(result.id)) { seen.add(result.id); if (!['wide', 'lost', 'void'].includes(result.verdict)) note('verdict', { text: `${result.verdict} ${result.kind} by ${now.names[result.by] ?? (result.by === -2 ? 'the wearer' : 'the house')}` }); }
      while (cue < cues.length && (cues[cue][0](now) || played(now) > (cues[cue][2] ?? Infinity))) await cues[cue++][1](now);
      return now.phase === 'recap';
    }, 90);
    const recap = await look(tv); Object.assign(report, { turnSeconds: +((recap.now - live.phaseAt) / 1000).toFixed(1), tally: recap.tally, scores: Object.fromEntries(recap.names.map((name, i) => [name, recap.turnScores[i]])), replay: recap.replay }); note('recap', { text: JSON.stringify(report.scores) });
    await seconds(4.5); still('replay');
    const next = await until(now => now && now.turn !== recap.turn && now, 30);
    caption(`Then the glasses go to ${next.names[next.wearer]}. Everyone takes a turn; the best total of dodging and throwing wins.`);
    await seconds(4.2); save();
    // Filmed but cut again by compose.mjs: the soundtrack is rendered for as long as the video, and has to reach the last frame after the skip.
    await seconds(skipped.ms / 1000 + .5); ada?.close();
    const errors = [tv, headset, sam.page, bo.page].flatMap(page => page.errors ?? []); if (errors.length) { report.pageErrors = [...new Set(errors)].slice(0, 20); save(); console.log('page errors:', report.pageErrors); }
  },
};
