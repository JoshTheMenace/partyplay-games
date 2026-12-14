/**
 * The Duck Duck Splat demo, as a scenario for packages/party-xr/tools/record-demo.mjs: a real room with a TV, a stand-in
 * headset, two phones on camera (Sam and Bo) and two more people who are only sockets (Ada and Cy), so that a whole turn can be
 * filmed with both phones throwing. On camera: the lobby; one full turn from "pinch to start" through the lesson, the
 * warm-up, the frenzy, the big one and the replay; a quarter of a minute of the next turn, in the next kitchen; and the show
 * that ends the evening. Off camera: the round loading, turns passed along to get there, the rest of the second turn.
 * Everything goes through the real controls.
 *
 *   npm run build:isolated -- <run>
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/duck-duck-splat/tools/demo.mjs --port 4431 --fps 20 --max-seconds 400 --keep-frames \
 *     --out <work>/raw.mp4          (with DDS_OUT=<work>: the frames are well over a gigabyte, so keep them out of the repository)
 *   node packages/games/duck-duck-splat/tools/compose.mjs --frames <work>/raw.mp4.frames --captions <work>/captions.json --sound <work>/demo-sound.wav
 *                                 # -> output/xr-prototypes/duck-duck-splat/demo.mp4 and shots/
 *
 * The recorder's own raw.mp4 has no captions and knows nothing of the cuts: it is not the deliverable. This scenario writes,
 * beside it, captions.json (captions and stills by video frame, and which recorded frames were off camera) and
 * demo-sound.wav (every sound the TV made while the camera ran, synthesised again at the video time it happened).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { look, press, Puppet, setRule, steer, thumb, wearerInPage } from './driver.mjs';


const OUT = resolve(process.env.DDS_OUT ?? 'output/xr-prototypes/duck-duck-splat'), sleep = ms => new Promise(done => setTimeout(done, ms)), extras = [];
/** What the captions say about each kitchen (the tour decides which one a turn gets). */
const KITCHEN = {
  bakery: { name: 'The Midnight Bakery', foods: 'duck under a pizza, lean round a baguette, swat a water balloon', gadget: 'The house lobs the wearer a cream cannon. Catch it, point, pinch: now the chefs get it.', big: 'The Big One' },
  noodle: { name: 'Neon Noodle Bar', foods: 'duck under a noodle plate, lean round a leek, fan out a hot chili', gadget: 'The house lobs the wearer a wok lid. Catch it and hold it up: whatever hits it bounces back.', big: 'The Big Steamer' },
  parlour: { name: 'Sundae Service', foods: 'head through the sprinkle ring, duck under a waffle, never swat the jelly', gadget: 'The house lobs the wearer the service bell. Catch it, ring it: the whole counter is creamed.', big: 'The Big Sundae' },
};
/** Every sound the TV logged while the camera ran, rendered offline at its video time. `cuts`: page-time spans that are not in the video. */
const soundtrack = (tv, cuts, seconds) => tv.evaluate(async ([gaps, length]) => {
  const live = window.__partyXrSfx; if (!live) return null;
  const at = t => { let gone = 0; for (const [from, to] of gaps) { if (t >= to) gone += to - from; else if (t >= from) return -1; } return (t - gone) / 1000; };
  const events = (window.__partyXrSfxLog ?? []).map(event => ({ ...event, at: at(event.t) })).filter(event => event.at >= 0 && event.at < length); if (!events.length) return null;
  const rate = 44100, offline = new OfflineAudioContext(2, Math.ceil(rate * (length + 1)), rate), sfx = new live.constructor(live.recipes, offline);
  for (const event of events) { sfx.origin = event.at; sfx.recipes[event.name]?.(sfx, { pan: event.pan, gain: event.gain }); }
  const buffer = await offline.startRendering(), frames = buffer.length, data = new DataView(new ArrayBuffer(44 + frames * 4)), text = (offset, value) => { for (let i = 0; i < value.length; i++) data.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); data.setUint32(4, 36 + frames * 4, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, frames * 4, true);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1); for (let i = 0; i < frames; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true); data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true); }
  let binary = ''; const bytes = new Uint8Array(data.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { base64: btoa(binary), events: events.length };
}, [cuts, seconds]);

export default {
  game: 'duck-duck-splat', title: 'Duck Duck Splat', phones: ['Sam', 'Bo'], phoneEvery: 1,
  /** A virtual kitchen in the stand-in's view, set through the host's real rules dialog; then two people join who are only sockets. */
  async lobby({ tv, headset, phones, click, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); if (!await setRule(tv, 'world', 'vr')) throw new Error('No control for the world.'); await sleep(120); await click(tv, 'Apply settings'); await sleep(800);
    for (const [page, name] of [[headset, 'Ready'], ...phones.map(phone => [phone.page, 'I’m on a phone · Ready'])]) { const button = page.getByRole('button', { name, exact: true }); if (await button.count()) await button.first().click(); }
    for (const name of ['Ada', 'Cy']) { const puppet = await new Puppet(base, code, name).joined; puppet.ready(); extras.push(puppet); }
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, captions = [], stills = [], report = { events: [] }, onCamera = name => phones.find(phone => phone.name === name), pageNow = () => tv.evaluate(() => performance.now());
    // `video` counts the frames of the finished film, `raw` the frames the recorder photographed; `cuts` are the TV's own clock off camera, `drops` the photographed frames that are.
    let video = 0, raw = 0, paced = 0, filming = true, cutFrom = 0, dropFrom = 0, seed = 5; const cuts = [[0, await pageNow()]], drops = [], rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const actors = phones.map((phone, index) => thumb(phone.page, {}, 11 + index * 12));
    /**
     * One step of every clock: thumbs and socket seats move first. Off camera every third frame is still photographed (and
     * dropped by compose.mjs): the recorder waits for each screen to have drawn a photographed frame, and without that wait
     * the 3D pages fall seconds behind their own drawing and the room server's real-time heartbeat drops them.
     */
    const tick = async (count = 1) => { for (let i = 0; i < count; i++) { for (const actor of actors) await actor.next(); for (const puppet of extras) puppet.step(rand); const shot = filming || paced++ % 3 === 0; ctx.record(shot); await ctx.frame(); if (shot) raw++; if (filming) video++; } };
    const seconds = s => tick(Math.round(s * fps));
    const until = async (what, test, max = 40) => { for (let i = 0; i < max * fps; i++) { const now = await look(tv), value = now && await test(now); if (value) return value === true ? now : value; await tick(); } throw new Error(`The demo waited too long for ${what}.`); };
    const note = (kind, text = '') => { report.events.push({ at: +(video / fps).toFixed(2), kind, text }); console.log(`  ${(video / fps).toFixed(1).padStart(6)}s  ${filming ? '   ' : 'off'} ${kind}${text ? `: ${text}` : ''}`); };
    // A screen dropped by the server's real-time heartbeat reconnects by itself; the report says that it happened.
    for (const [name, page] of [['tv', tv], ['glasses', headset], ...phones.map(phone => [phone.name, phone.page])]) page.on('console', said => { if (/socket closed|clock answer/.test(said.text())) note('socket', `${name}: ${said.text()}`); });
    const caption = text => { captions.push({ frame: video, text }); note('caption', text); }, still = (name, inFrames = 0) => stills.push({ frame: video + inFrames, name });
    const film = async on => { if (on === filming) return; filming = on; if (on) { cuts.push([cutFrom, await pageNow()]); drops.push([dropFrom, raw]); } else { cutFrom = await pageNow(); dropFrom = raw; } note(on ? 'camera on' : 'camera off'); };
    const save = () => { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/captions.json`, JSON.stringify({ fps, frames: video, drops, phones: phones.map(phone => phone.name), captions, stills, report }, null, 1)); };
    /** Pass the glasses on: the person named skips their own turn, from their phone or their socket. */
    const pass = async now => { const name = now.names[now.wearer], phone = onCamera(name); note('skip', name); if (phone) await ctx.tap(phone.page, 'Skip my turn'); else extras.find(puppet => puppet.name === name)?.act('skip'); await until(`${name} to pass the glasses on`, value => value.turn !== now.turn || value.phase === 'finale', 20); };
    const named = () => until('somebody to be named', now => now.phase === 'finale' || now.phase === 'ready' && now.wearer >= 0, 60);

    // The lobby: which device is the glasses, who is on a phone.
    caption('One device is the XR glasses. Everyone else joins the room on a phone.');
    await seconds(3.6);
    // Off camera: the round loads, and the glasses are passed along until somebody who is not holding a filmed phone has them.
    await film(false); await ctx.tap(tv, 'Start game'); await until('the round', now => now.phase === 'handoff' || now.phase === 'ready', 90); await headset.evaluate(wearerInPage, 5);
    let ready = await named(); while (ready.phase === 'ready' && onCamera(ready.names[ready.wearer])) { await pass(ready); ready = await named(); }
    if (ready.phase !== 'ready') throw new Error('Nobody off camera got the glasses.');
    const who = ready.names[ready.wearer], kitchen = KITCHEN[ready.kitchen], index = name => ready.names.indexOf(name); await seconds(.6);

    // The featured turn. Ready: the card, the buttons, the pinch.
    await film(true); caption(`${who} wears the glasses and stands on the spot. The card in their view says to clear a space; a pinch starts the turn.`);
    await seconds(4.4); still('ready', -30); await ctx.standIn('tap');
    const live = await until('the turn to start', now => now.phase === 'live', 20);
    if (live.stage === 'lesson') {
      caption('First time in the glasses: a lesson, by doing. Lean out of the way, then wipe the cream off with a real hand.');
      let step = -1; await until('the lesson to end', now => { if (now.lesson && now.lesson[0] !== step) { step = now.lesson[0]; note('lesson', `step ${step + 1}`); if (step === 2) { caption('Swat one back with an open hand, then punch the little big one with both.'); still('lesson', 24); } } return now.stage !== 'lesson'; }, 45);
    }
    // The turn, by what has happened so far. Each cue fires once, in order, when its test passes or its deadline (milliseconds of play) comes, so one thing that does not happen cannot stall the rest.
    const clockAt = (await look(tv)).now, played = now => now.now - clockAt, seen = new Set(); let cue = 0, stage = '';
    const cues = [
      [() => true, () => { caption('On a phone you look out from behind your own chef. Drag to aim, let go to throw: the chef winds up first, so the wearer can read it.'); return steer(headset, { by: { [index('Bo')]: ['swat'] } }); }],
      [now => played(now) > 6200 && now.results.some(result => result.verdict === 'back'), () => { caption('Swatted with an open hand, it flies back: that chef’s phone is creamed until a finger rubs it clean.'); still('swat-back', 30); }, 7600],
      [now => now.stage === 'frenzy', () => { caption(`Then the frenzy. Each food asks its own move: ${kitchen.foods}.`); still('frenzy', 70); return steer(headset, { miss: .3, by: {} }); }],
      [now => now.volleyAt > 0, () => caption('VOLLEY! Every chef holds an aim, and they all throw together.'), 19800],
      [now => played(now) > 24600 && !now.volleyAt, () => caption('On the TV the wearer is an avatar that gets messier with every splat. The inset is their own view, cream and all.'), 25600],
      [now => played(now) > 30300, () => { caption(kitchen.gadget); still('gadget', 50); }],
      [now => played(now) > 37200 && !now.gadget, () => caption('Nothing is aimed lower than a bob or wider than a lean: feet stay on the spot, and an arrow warns of anything outside the view.'), 38200],
      [now => played(now) > 41500 && now.special, () => caption('Three splats earn a chef’s special: three at once. In a big room, whoever is not at the counter cooks orders for the chefs.'), 45800],
      [now => now.stage === 'charge', () => caption(`Nobody throws now. Every phone hammers to charge ${kitchen.big}.`)],
      [now => now.stage === 'cake', () => { caption('Here it comes. Both hands: punch it away, or wear it.'); still('big-one', 44); }],
      [now => now.phase === 'recap', () => caption('Time! The tally is on every screen, and the TV replays the turn’s best moment in slow motion.')],
    ];
    const recap = await until('the turn to end', async now => {
      if (now.stage !== stage) { stage = now.stage; note('stage', stage); }
      for (const result of now.results) if (!seen.has(result.id)) { seen.add(result.id); if (!['wide', 'lost', 'void'].includes(result.verdict)) note('verdict', `${result.verdict} ${result.kind} by ${now.names[result.by] ?? (result.by === -2 ? 'the wearer' : 'the house')}`); }
      while (cue < cues.length && (cues[cue][0](now) || played(now) > (cues[cue][2] ?? Infinity))) await cues[cue++][1](now);
      return now.phase === 'recap';
    }, 110);
    Object.assign(report, { wearer: who, kitchen: kitchen.name, turnSeconds: +(played(recap) / 1000).toFixed(1), tally: recap.tally, scores: Object.fromEntries(recap.names.map((name, i) => [name, recap.turnScores[i]])), replay: recap.clip }); note('recap', JSON.stringify(report.scores));
    await seconds(1.65);
    if (recap.clip) {
      await ctx.tap(phones[0].page, 'Splat Cam'); await seconds(1.1);
      caption('Try Splat Cam on your own phone. Freeze the impact, swap angles and save your favourite mess.');
      await seconds(3.9); await ctx.tap(phones[0].page, 'Impact'); still('splat-cam', 8);
      await seconds(.75); await ctx.tap(phones[0].page, 'Side'); await seconds(1.25);
    } else await seconds(5.75);
    save();

    // The next turn somebody off camera wears, in another kitchen: off camera until its gadget is on its way, then a quarter of a minute of it.
    await film(false); let next = await named(); while (next.phase === 'ready' && onCamera(next.names[next.wearer])) { await pass(next); next = await named(); }
    if (next.phase === 'ready') {
      const who2 = next.names[next.wearer], kitchen2 = KITCHEN[next.kitchen]; if (next.teach) { await press(headset, 'lesson'); await seconds(.4); }
      await ctx.standIn('tap'); const live2 = await until('the second turn to start', now => now.phase === 'live' && now.stage !== 'lesson', 60), played2 = now => now.now - live2.now;
      await steer(headset, { miss: .3, by: {} }); await until('the second turn’s frenzy', now => played2(now) > 26500 || now.phase !== 'live', 60);
      await film(true); caption(`Then the glasses go to ${who2}, and the kitchen changes: ${kitchen2.name}. New food, new moves: ${kitchen2.foods}.`); still('next-kitchen', 50);
      await until('the second gadget', now => played2(now) > 32600 || now.phase !== 'live', 30); caption(kitchen2.gadget);
      await until('the end of the second clip', now => played2(now) > 39800 || now.phase !== 'live', 30); Object.assign(report, { second: { wearer: who2, kitchen: kitchen2.name } });
      await film(false); await until('the second turn to end', now => now.phase !== 'live', 90);
    }
    // Whoever is left passes, and the evening ends.
    for (let now = await named(); now.phase !== 'finale'; now = await named()) await pass(now);
    const part = () => tv.evaluate(() => document.querySelector('.dds-tv')?.dataset.show ?? ''), finale = await until('the show', async now => now.phase === 'finale' && now.show && await part() !== '' && now, 60);
    note('show', `${finale.show.clips} clips; awards: ${finale.show.awards.join(', ')}`);
    // The show: its title and first replay, two of its awards, the scores.
    if (finale.show.clips) { await film(true); caption('After the last turn, the show: the night’s best splats again, in slow motion…'); await until('the first replay', async () => await part() === 'clip', 20); await seconds(7.4); await film(false); }
    await until('the awards', async () => ['award', 'scores'].includes(await part()), 60);
    if (await part() === 'award') { await film(true); caption('…then awards for what people actually did…'); still('the-show', 30); await seconds(Math.min(2, finale.show.awards.length) * 3.6 - .2); await film(false); }
    await until('the scores', async () => await part() === 'scores', 60); await film(true);
    caption('…and the scores: your turn in the glasses plus everything you landed on the others. Same again keeps the room.'); await seconds(5.6);
    const scored = await look(tv); Object.assign(report, { final: Object.fromEntries(scored.names.map((name, i) => [name, scored.scores[i]])) });
    // The soundtrack, the plan for compose.mjs, and anything a page complained about.
    const sound = await soundtrack(tv, cuts, video / fps).catch(error => { note('no soundtrack', String(error).split('\n')[0]); return null; });
    if (sound) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/demo-sound.wav`, Buffer.from(sound.base64, 'base64')); note('soundtrack', `${sound.events} sounds`); }
    const errors = [tv, headset, ...phones.map(phone => phone.page)].flatMap(page => page.errors ?? []); if (errors.length) { report.pageErrors = [...new Set(errors)].slice(0, 20); console.log('page errors:', report.pageErrors); }
    save(); for (const puppet of extras) puppet.close();
  },
};
