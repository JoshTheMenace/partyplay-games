/**
 * The Wall Gremlins demo, as a scenario for packages/party-xr/tools/record-demo.mjs. Two people (Sam and Bo), a stand-in
 * headset and the TV: two turns that between them show all six kinds of mischief, the handover and the final scores, in
 * about a hundred seconds. Everything goes through the real controls.
 */
import { flinch, readView, squareNear, wearerMove } from './driver.mjs';

export default {
  game: 'wall-gremlins', title: 'Wall Gremlins · XR prototype', phones: ['Sam', 'Bo'],
  subtitle: 'One in the glasses, the rest in the walls · scripted demo with a stand-in headset',
  /** A two-minute turn, set through the host's real rules dialog; everyone taps Ready again. */
  async lobby({ tv, headset, phones, click, readyPhone }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption('120'); await click(tv, 'Apply settings');
    await headset.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
  },
  async play(ctx) {
    const { tv, headset, phones } = ctx, view = () => readView(tv), pause = () => ctx.frame(2), move = options => wearerMove(headset, { pause, steps: 7, ...options });
    const phase = name => ctx.until(async () => (await view())?.turn.phase === name, 40);
    /** Tap a play on a gremlin's phone and a square on its map, through real pointer events. */
    const drop = async (page, name, cell) => {
      await ctx.tap(page, name); await ctx.frame(6); if (name === 'Lights out') return;
      const game = await view(), box = await ctx.rect(page, { selector: '.wg-phone-map' }), pad = box.width * .04, size = (box.width - pad * 2) / game.maze.w, x = box.left + pad + (cell[0] + .5) * size, y = box.top + pad + (cell[1] + .5) * size;
      await ctx.tapAt(page, x, y); await ctx.frame(5); if (name === 'Twist') { await ctx.tapAt(page, x, y); await ctx.frame(4); }
    };
    /** Walk towards a square (default: the key, then the door) until `stop` says so. */
    const walkUntil = async (stop, limit = 12, goal, settle = 0) => { for (let i = 0; i < limit; i++) { const game = await view(); if (game.turn.phase !== 'live' || stop(game)) return; await move({ goal, settle }); await ctx.frame(5); } };
    const beside = (value, cell) => Math.abs(cell[0] - value.wearer.cx) + Math.abs(cell[1] - value.wearer.cy) <= 1, has = (value, kind) => value.events.some(event => event.kind === kind);

    const COST = { 'Fake wall': 3, Slime: 2, 'Scare box': 3, 'Decoy door': 4, Twist: 5, 'Lights out': 4 };
    /** While a gremlin saves up for a play, the wearer looks about: a slow sweep of the head, as someone choosing a way does. */
    const afford = async (gremlin, play) => {
      const from = await headset.evaluate(() => ({ yaw: window.__partyXrStandIn.yaw, pitch: window.__partyXrStandIn.pitch })); let sweep = 0;
      await ctx.until(async () => { const game = await view(); if (game.turn.phase !== 'live' || (game.gremlins.find(item => item.name === gremlin.name)?.energy ?? 0) >= COST[play] * 10) return true; sweep++; await ctx.standIn('aim', null); await ctx.standIn('look', from.yaw + Math.sin(sweep / 14) * .55, from.pitch * .5); return false; }, 16);
    };
    const play = async (gremlin, name, cell) => { await afford(gremlin, name); await drop(gremlin.page, name, cell); };

    await ctx.seconds(2.5);                                           // the lobby: who is the glasses, who is on a phone
    await ctx.tap(tv, 'Start game'); await phase('ready'); await ctx.seconds(3);
    const first = await view(), gremlin = phones.find(phone => phone.name !== first.turn.wearerName);
    await ctx.standIn('tap'); await phase('live'); await ctx.seconds(1);

    // Turn one. A fake wall in the way: it fools them for a moment, then they poke it.
    let cell = squareNear(await view(), 3); if (cell) { await play(gremlin, 'Fake wall', cell); await walkUntil(value => beside(value, cell) || !value.traps.some(trap => trap.kind === 'wall'), 6, cell); await ctx.seconds(1.8); await move({ goal: cell }); await ctx.seconds(.7); }
    // A scare box: it springs when they come beside it, and the stand-in's head jolts like a startled wearer's.
    cell = squareNear(await view(), 3); if (cell) { await play(gremlin, 'Scare box', cell); await walkUntil(value => !!value.sprung, 8, cell, 12); await ctx.frame(7); await flinch(headset, { pause: () => ctx.frame(2), size: .75 }); await ctx.seconds(3); }
    // Lights out: a few hops in the dark, by the glow of the hop balls.
    await play(gremlin, 'Lights out'); await ctx.seconds(1); for (let i = 0; i < 3; i++) { await move(); await ctx.frame(9); }
    // The key, then the door with the same shape.
    await walkUntil(value => value.wearer.hasKey, 30); await ctx.seconds(.8);
    await walkUntil(value => value.turn.phase !== 'live', 30);
    await phase('recap'); await ctx.seconds(4);

    // Turn two. The glasses change hands; the second wearer starts from their phone.
    await ctx.until(async () => { const value = await view(); return value.turn.id === 2 && value.turn.phase === 'ready'; }, 30); await ctx.seconds(2.2);
    const second = await view(), wearerPhone = phones.find(phone => phone.name === second.turn.wearerName).page, other = phones.find(phone => phone.name !== second.turn.wearerName);
    await ctx.tap(wearerPhone, 'Start my turn'); await phase('live'); await ctx.seconds(.8);
    // Slime underfoot, a twist of the walls, and a decoy door.
    cell = squareNear(await view(), 3); if (cell) { await play(other, 'Slime', cell); await walkUntil(value => has(value, 'slimed'), 6, cell); await ctx.seconds(1); }
    await afford(other, 'Twist'); for (const tap of [[1, 1], [5, 5], [5, 1], [1, 5], [3, 3]]) { const game = await view(); if (game.turn.phase !== 'live') break; if (Math.abs(tap[0] - game.wearer.cx) > 2 || Math.abs(tap[1] - game.wearer.cy) > 2) { const rev = game.rev; await drop(other.page, 'Twist', tap); if ((await view()).rev !== rev) break; } }
    await ctx.seconds(1.8);
    cell = squareNear(await view(), 3); if (cell) { await play(other, 'Decoy door', cell); await walkUntil(value => has(value, 'decoy'), 6, cell); await ctx.seconds(1.4); }
    await walkUntil(value => value.wearer.hasKey, 30);
    await walkUntil(value => value.turn.phase !== 'live', 30);
    await ctx.until(async () => ['recap', 'finale'].includes((await view()).turn.phase), 70); await ctx.seconds(3);
    await ctx.until(async () => (await view()).turn.phase === 'finale', 20); await ctx.seconds(5.5);
  },
};
