/**
 * The Thin Air demo, as a scenario for packages/party-xr/tools/record-demo.mjs: a real room with a TV, a stand-in headset
 * and three people. Ada wears the glasses (her phone is in her pocket, so her seat is only a socket), which leaves both
 * phones on camera guessing: Sam and Bo, with one computer guesser to make three. One whole turn at the game's real pace
 * (the lesson by doing, the cards, a word written for the hat, a tricky word drawn with depth, the guesses, the last call and the reveal) and the
 * end-of-evening show. Everything goes through the real controls.
 *
 *   npm run build:isolated -- <run>
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/thin-air/tools/demo.mjs --port 4403 --max-seconds 150 --keep-frames \
 *     --out output/xr-prototypes/thin-air/raw.mp4
 *   node packages/games/thin-air/tools/compose.mjs      # raw.mp4.frames + captions.json -> demo.mp4 and shots/
 *
 * The recorder's own raw.mp4 has no captions or music and is not the deliverable. This scenario writes captions.json
 * beside it: captions and stills by video frame, the stretch of game time that was not filmed (the round loading and two
 * people passing the glasses on), which the soundtrack has to skip, and when a drawing and its reveal were on, which is when the game
 * turns its music down.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DOWN, ahead, draw, nod, pinch, targets } from './drive.mjs';
import { SOLIDS } from './shapes.mjs';

const OUT = process.env.XR_OUT ?? 'output/xr-prototypes/thin-air', WORD = 'parachute';
/** A seat that is only a socket: it joins, says Ready and stays. */
function pocket(base, code, name) {
  const { WebSocket } = createRequire(import.meta.url)('ws'), socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`), send = (type, payload = {}) => { if (socket.readyState === 1) socket.send(JSON.stringify({ v: '1.0', type, ...payload })); };
  let lobbyId; socket.on('error', () => {});
  return new Promise((done, fail) => {
    socket.on('open', () => send('room.join', { code, name })); socket.on('close', () => fail(new Error(`${name} was dropped`)));
    socket.on('message', data => {
      const packet = JSON.parse(data.toString());
      if (packet.type === 'room.welcome') { lobbyId = packet.room?.lobbyId ?? lobbyId; done({ ready: () => send('room.ready', { ready: true, lobbyId }) }); }
      else if (packet.type === 'room.state') lobbyId = packet.room.lobbyId ?? lobbyId;
      else if (packet.type === 'round.prepare') send('round.ready', { roundId: packet.roundId });
    });
  });
}

export default {
  game: 'thin-air', title: 'Thin Air', phones: ['Sam', 'Bo'], phoneEvery: 1,
  /** A quick evening from the travel pack, set through the host's real rules dialog; then Ada joins with her phone in her pocket. */
  async lobby({ tv, headset, phones, click, readyPhone, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules');
    await tv.locator('.ta-settings select').nth(1).selectOption('quick'); await tv.locator('.ta-settings select').nth(3).selectOption('travel');
    await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
    await headset.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
    (await pocket(base, code, 'Ada')).ready();
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, [sam, bo] = phones, stepMs = 1000 / fps, letter = Math.max(1, Math.round(fps / 6)), captions = [], stills = [], quiet = [], typing = [], report = { events: [] };
    let recorded = 0, filming = true, skipped = null;
    const note = (kind, extra = {}) => { report.events.push({ at: +(recorded / fps).toFixed(2), kind, ...extra }); console.log(`  ${(recorded / fps).toFixed(1).padStart(5)}s  ${kind}${extra.text ? `: ${extra.text}` : ''}`); };
    /** One video frame: every thumb that is typing moves on (about six letters a second), then every clock. */
    const tick = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        for (const line of typing.slice()) {
          const since = recorded - line.from, drop = () => typing.splice(typing.indexOf(line), 1);
          if (line.typed < 0) { if (!await ctx.rect(line.phone.page, { selector: line.box })) { drop(); continue; } await ctx.tap(line.phone.page, { selector: line.box }); line.typed = 0; }
          while (line.typed < Math.min(line.text.length, Math.floor(since / letter))) await line.phone.page.keyboard.type(line.text[line.typed++]);
          if (since >= (line.text.length + 2) * letter) { await line.phone.page.keyboard.press('Enter'); drop(); note(line.box === '#ta-hat' ? 'hat' : 'guess', { text: `${line.phone.name}: ${line.text}` }); line.after?.(); }
        }
        await ctx.frame(); if (filming) recorded++;
      }
    };
    const wait = ms => tick(Math.max(1, Math.round(ms / stepMs))), seconds = s => tick(Math.round(s * fps));
    const until = async (test, max = 40) => { for (let i = 0; i < max * fps; i++) { const value = await test(); if (value) return value; await tick(); } throw new Error('The demo waited too long for something.'); };
    const view = () => tv.evaluate(() => window.__thinAirView?.() ?? null), phase = (test, max) => until(async () => { const now = await view(); return now && test(now) ? now : null; }, max);
    const glasses = (test, max) => until(async () => { const now = await targets(headset); return now && test(now) ? now : null; }, max), has = (page, selector) => page.evaluate(wanted => !!document.querySelector(wanted), selector);
    const caption = text => { captions.push({ frame: recorded, text }); note('caption', { text }); }, still = (name, inFrames = 0) => { stills.push({ frame: recorded + inFrames, name }); };
    const film = on => { ctx.record(on); filming = on; };
    const save = () => { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/captions.json`, JSON.stringify({ fps, frames: recorded, skipped, quiet, captions, stills, report }, null, 1)); };
    /** A phone types letter by letter while the game goes on, and sends it: a guess, or (in `#ta-hat`) a word for the hat. One at a time per phone. */
    const say = async (phone, text, after, box = '#ta-guess') => { await until(() => !typing.some(line => line.phone === phone), 20); typing.push({ phone, text, from: recorded, typed: -1, after, box }); };
    /** The wearer turns their head, the way nobody in glasses ever stands still: the TV's view of them follows. */
    const glance = async yaw => { const [from, pitch] = await headset.evaluate(() => [window.__partyXrStandIn.yaw, window.__partyXrStandIn.pitch]); for (let n = 1; n <= 24; n++) { const t = n / 24; await ctx.standIn('look', from + (yaw - from) * t * t * (3 - 2 * t), pitch); await tick(); } };

    caption('One device is the XR glasses. Everyone else joins on a phone, and the TV shows the room what the wearer draws.');
    await seconds(5.4); still('lobby', -40);
    // Not filmed: the round loading, and Bo and Sam passing the glasses on, so that the one who draws is the one whose phone is away.
    film(false); const cutAt = await tv.evaluate(() => performance.now());
    await ctx.tap(tv, 'Start game');
    for (let passes = 0; ; passes++) {
      const now = await phase(value => value.phase === 'handoff' || value.phase === 'ready', 120), name = now.roster.find(seat => seat.id === now.wearer)?.name; if (name === 'Ada') break;
      const phone = phones.find(item => item.name === name); if (!phone || passes > 3) throw new Error(`Sam, Bo or Ada should be up, not ${name}.`);
      await until(() => ctx.rect(phone.page, 'Not this time'), 20); await ctx.tap(phone.page, 'Not this time'); await phase(value => value.turn !== now.turn, 20);
    }
    await glasses(now => now.locked && now.unlock, 30); await seconds(.6);
    skipped = { atFrame: recorded, ms: Math.round(await tv.evaluate(() => performance.now()) - cutAt) }; film(true);

    caption('Ada’s turn. She looks around, then pinches “I am Ada”, so the last wearer never sees her cards.');
    await seconds(.8); await glance(.32); await glance(-.26); await glance(0); await seconds(1);
    await pinch(headset, 'unlock', undefined, wait); await glasses(now => now.lesson === 0, 10);
    caption('First time in the glasses, so she learns by doing: pinch, hold and move draws a line in the air.');
    await seconds(2.2);
    await draw(headset, [[1, [[-.3, 0, .5], [-.1, .16, .5], [.1, -.02, .5], [.3, .14, .5]]]], { wait, step: stepMs, color: false, speed: .55 }); await glasses(now => now.lesson !== 0, 10); await seconds(1);
    caption('Look down for the palette: a colour, Undo, then Done. The TV ticks each step off, so the room learns too.');
    still('lesson', 40); await nod(headset, DOWN, wait); await seconds(1.1);
    await pinch(headset, 'colors', 2, wait); await glasses(now => now.lesson !== 1, 10); await seconds(1); await pinch(headset, 'undo', undefined, wait); await glasses(now => now.lesson !== 2, 10); await seconds(1); await pinch(headset, 'done', undefined, wait);
    const dealt = await glasses(now => now.choices, 10); await nod(headset, 0, wait);
    if (!dealt.choices.includes(WORD)) throw new Error(`No “${WORD}” in this deal: ${dealt.choices.join(', ')}.`);
    note('deal', { text: dealt.choices.join(' · ') });

    caption('Her cards come one at a time: medium, tricky, fiendish. Only the glasses are ever sent the words.');
    for (let flips = 0; flips < 3; flips++) { const now = await targets(headset); if (now.choices[now.shown] === WORD) break; await seconds(flips ? 1.6 : 4.4); await pinch(headset, 'other', undefined, wait); }
    await seconds(2.4);
    caption('While she chooses, Sam writes a word for the hat. Sooner or later somebody will have to draw it.');
    await say(sam, 'bo\'s parallel parking', undefined, '#ta-hat'); await seconds(5.2); still('card', -30); await pinch(headset, 'card', undefined, wait);
    await phase(now => now.phase === 'live', 10); const from = recorded;

    // The drawing: the canopy first, so the room guesses everything it is not, then the lines and the figure that give it away.
    caption('She takes the tricky one and draws it in the air, in 3D. No video is sent: the TV redraws her ink and sways around it to show the depth.');
    const aspect = await headset.evaluate(() => innerWidth / innerHeight), strokes = SOLIDS[WORD].map(([color, points]) => [color, points.map(point => ahead(point, { fov: 56, aspect }))]);
    let tint = 2;
    const pen = async (begin, end) => { for (const [color, points] of strokes.slice(begin, end)) { if (color !== tint) { await pinch(headset, 'colors', tint = color, wait); await seconds(.25); } await draw(headset, [[color, points]], { wait, step: stepMs, speed: .68, color: false }); } };
    await nod(headset, -.14, wait); await seconds(.5);
    await pen(0, 2); await say(sam, 'an umbrella');
    await pen(2, 4); still('drawing', -15);
    caption('Sam turns the drawing on his phone to see it from the side. Nobody else’s view moves.');
    const paper = await ctx.rect(sam.page, { selector: '.ta-paper canvas' });
    if (!paper) throw Error('The live sketch is missing.');
    await sam.page.mouse.move(paper.x, paper.y); await sam.page.mouse.down();
    for (let i = 1; i <= fps; i++) { await sam.page.mouse.move(paper.x + paper.width * .28 * i / fps, paper.y); await tick(); }
    await sam.page.mouse.up(); await seconds(1); still('turn-the-sketch');
    await ctx.tap(sam.page, { selector: '.ta-reset' }); await seconds(1);
    caption('Sam and Bo race to type their guesses. Wrong answers appear on the TV and in front of the artist.');
    await say(bo, 'a lampshade'); await pen(4, 6); await say(sam, 'jellyfish');
    await pen(6, 8); still('guesses', 20);
    caption('A near miss is told it is close, without giving the word away.');
    await say(bo, 'skydiving'); await pen(8, 10); await seconds(.8);
    await say(bo, WORD, () => caption('Bo gets it! Faster guesses are worth more, and the artist scores for everyone who gets there.'));
    await until(() => !typing.length, 10); await seconds(4.6);
    let now = await view();
    if (now.phase === 'live' && !now.lastCall) {
      caption('Ada looks down and pinches Done: a last ten seconds for everybody still guessing.');
      await seconds(.6); await pinch(headset, 'done', undefined, wait); await seconds(2.4); await say(sam, WORD);
    }
    now = await phase(value => value.phase === 'recap', 20); await nod(headset, 0, wait);
    note('reveal', { text: `${now.got.length} of ${now.of} got it` });

    caption('The reveal: the word, who got it and what it was worth, while the drawing takes a turn.');
    await seconds(4.8); still('reveal', -20);
    caption('Then every phone votes for the wrong guess that made it laugh.');
    for (const [phone, pick] of [[sam, '“a lampshade”'], [bo, '“an umbrella”']]) { await seconds(.9); if (await ctx.rect(phone.page, pick)) await ctx.tap(phone.page, pick); }
    await phase(value => value.phase === 'finale', 15); quiet.push([from, recorded]);

    caption('Replay the best sketches. Drag to turn any drawing and save it from your favourite angle.');
    await until(() => has(tv, '.ta-caption'), 10); await seconds(5.2); still('gallery', -30);
    await until(() => has(tv, '.ta-awards'), 10); caption('…then awards for the people in the room…');
    await until(() => has(tv, '.ta-finale'), 20); caption('…and the final scores. Play again deals a new evening.');
    await seconds(5.5); still('scores', -40);
    save();
    console.log(`  ${captions.length} captions, ${stills.length} stills, ${(recorded / fps).toFixed(1)} s`);
  },
};
