/**
 * A socket phone for big rooms. From the platform root:
 *   node --import tsx scripts/qa/room-bots.ts --port 4421 --code ABCDEF --players 8 --hook packages/games/teapot-tiptoe/tools/room-bot.ts
 * or `joinBots({ ..., hook })` from the QA flow. Each one plays its mouse with the game's own computer-mouse brain, but over
 * the wire as a phone does: a held stick worked out from its own private view, and Disguise, Squeak and (once caught) Haunt as
 * actions. It never takes the glasses' seat; when its turn to seek comes, whoever drives the glasses' page does the seeking.
 */
import type { BotHook } from '../../../../../scripts/qa/room-bots';
import { unpackPose } from '../../../party-xr/src/pose';
import { newMind, spook, think, type Mind } from '../src/bot';
import { HOUSES } from '../src/houses';
import { readCrumbs, readMice, readProps, type Own, type View } from '../src/model';

const minds = new WeakMap<object, { mind: Mind; turn: number; next: number; props: number[] }>(), told = new WeakMap<object, number>(), clamp = (n: number) => Math.max(-1, Math.min(1, n));
const hook: BotHook = {
  lobbyChoice: () => ({ xr: 'phone' }),
  input(bot) {
    const snapshot = bot.snapshot, view = snapshot?.publicView as View | undefined, own = snapshot?.privateView as Own | null | undefined, me = own?.me, mouse = me && readMice(own.mice).find(item => item.slot === me.slot);
    // One push per server instant. The runner asks on a real-time timer; a room on a stepped clock (tools/rig.mjs) would count that as a flood.
    if (!snapshot || told.get(bot) === snapshot.serverTime) return undefined;
    told.set(bot, snapshot.serverTime);
    if (!view || !me || !mouse || view.phase !== 'live' || view.sub !== 'hide' && view.sub !== 'hunt') return { x: 0, y: 0 };
    let state = minds.get(bot); if (!state || state.turn !== view.turn) minds.set(bot, state = { mind: newMind(Math.random), turn: view.turn, next: 0, props: [] });
    if (own.props) state.props = own.props;
    const hunt = view.sub === 'hunt', pose = hunt && view.pose ? unpackPose(view.pose) : null, now = snapshot.serverTime;
    // Caught: a ghost that floats to a prop and haunts it.
    if (me.caught) { const ghost = spook(state.mind, { x: mouse.x, z: mouse.z, riding: me.ride > 0, ready: hunt && me.rest === 0 }, { now, props: readProps(state.props), random: Math.random }); if (ghost.haunt && me.haunt >= 0 && now >= state.next) { state.next = now + 400; void bot.act({ t: 'haunt', turn: view.turn }); } return { x: clamp(ghost.x), y: clamp(ghost.y) }; }
    const move = think(state.mind, { x: mouse.x, z: mouse.z, kind: me.kind, carry: me.carry > 0, exposed: me.exposed > 0, watch: me.watch, squeakReady: me.squeak === 0, done: me.done }, { now, hunt, house: HOUSES[view.house], hideLeft: view.hide, quake: view.quake, eye: pose?.worn ? pose.head.p : null, crumbs: hunt ? readCrumbs(own.crumbs) : [], random: Math.random });
    // One thumb: an action at most every 400 ms.
    const wish = move.disguise !== me.kind >= 0 ? { t: 'disguise', turn: view.turn, on: move.disguise } : move.squeak ? { t: 'squeak', turn: view.turn } : null;
    if (wish && now >= state.next) { state.next = now + 400; void bot.act(wish); }
    return { x: clamp(move.x), y: clamp(move.y) };
  },
};
export default hook;
