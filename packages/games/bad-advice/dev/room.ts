/* Dev-only: a whole room in the page. The real rules, a clock, held inputs and actions, as the room server would run them.
 * Pages in iframes share their parent's room (`shared=1`). With no headset page, a scripted wearer stands at the bench:
 * it looks about, or points and pinches where `script` says, through the same packed pose a headset sends. */
import { normalize, packPose, quatFromYawPitch, restPose, sub, type Vec3 } from '../../../party-xr/src/pose';
import { KINDS, cardTargets, optionTargets } from '../src/model';
import { rules } from '../src/server';

const NAMES = ['Maya', 'Leo', 'Sam', 'Priya', 'Wilhelmina-RoseX', 'Jo', 'Bartholomew Quin', 'Zed'], COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'], EYE: Vec3 = [0, 1.6, 0];
export type Room = ReturnType<typeof createRoom>;
export function createRoom(q: URLSearchParams) {
  const count = Number(q.get('phones') ?? 4), players = [{ id: 'specs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: count > 8 ? `WWWWWWWWWWWWWW${String(i).padStart(2, '0')}` : NAMES[i], color: COLORS[i % COLORS.length] }))];
  const state = rules.create({ roomId: 'dev', roundId: 'dev-1', players, seed: Number(q.get('seed') ?? 7), nowMs: 0 }, rules.validateSettings({ pace: Number(q.get('pace') ?? 30), rounds: Number(q.get('rounds') ?? 3), rotation: q.get('rotation') ?? 'party', xr: q.get('xr') ?? 'vr' }));
  const inputs = new Map<string, ReturnType<typeof rules.neutralInput>>(players.map(player => [player.id, rules.neutralInput()])), listeners = new Set<() => void>(), epoch = performance.now();
  let last = 0, ahead = 0, held: number | null = null, selects = 0, pinching = false;
  const serverNowMs = () => held ?? performance.now() - epoch + ahead;
  const room = {
    rules, state, players, inputs, listeners, serverNowMs,
    /** The glasses have no page: a scripted wearer has them. `mode` is what it claims to be. */
    scripted: false, mode: (q.get('mode') ?? 'standin') as 'vr' | 'ar' | 'standin', autoStart: q.get('auto') !== '0',
    /** Where the scripted wearer points (null: it looks about) and whether it is pinching. */
    script: { aim: null as Vec3 | null, pinch: false },
    thing: (option: number) => optionTargets(KINDS[state.rigs[state.round].kind], state.rigs[state.round].options.length)[option].p,
    card: (index: number) => cardTargets(state.cards.length)[index].p,
    setInput(playerId: string, raw: unknown) { inputs.set(playerId, rules.parseInput(raw)); },
    release(playerId: string) { inputs.set(playerId, rules.neutralInput()); },
    act(playerId: string, raw: unknown) { try { rules.applyAction(state, playerId, rules.parseAction(raw), serverNowMs()); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } },
    step(dt: number) {
      const now = serverNowMs();
      if (room.scripted) {
        const t = now / 1000, { aim, pinch } = room.script, hand: Vec3 = [.17, 1.34, -.3], d = aim ? normalize(sub(aim, hand)) : normalize([Math.sin(t * .5) * .5, Math.sin(t * .8) * .12 - .25, -1]), gaze = aim ? normalize(sub(aim, EYE)) : d;
        if (pinch && !pinching) selects = selects + 1 & 255; pinching = pinch;
        room.setInput('specs', packPose({ ...restPose(), worn: true, mode: room.mode, head: { p: [Math.sin(t * .3) * .04, 1.6, 0], q: quatFromYawPitch(Math.atan2(-gaze[0], -gaze[2]) * .8, Math.asin(gaze[1]) * .7) }, ray: { o: hand, d }, select: pinch, selects, selectHand: 'right', hands: { left: [-.2, 1.1, -.22], right: [hand[0] + d[0] * .08, hand[1] + d[1] * .08, hand[2] + d[2] * .08] }, palms: { left: [-.2, 1.08, -.17], right: hand } }));
      }
      if (room.autoStart && state.turns.phase === 'ready') room.act('specs', { kind: 'start', turn: state.turns.turn });
      rules.tick(state, inputs, dt, now);
    },
    /** Run the room ahead, as fast as it will go, until `done` says so. */
    skipTo(done: () => boolean) { for (let i = 0; i < 60000 && !done(); i++) { if (held === null) ahead += 33; else held += 33; room.step(.033); } last = serverNowMs(); listeners.forEach(listener => listener()); },
    /** For screenshots on a slow machine: `hold(true)` stops the room's clock, `advance(ms)` runs it on by hand, `hold(false)` lets it go. */
    hold(on: boolean) { if (on) held = serverNowMs(); else if (held !== null) { ahead = held - (performance.now() - epoch); held = null; last = serverNowMs(); } },
    advance(ms: number) { const end = serverNowMs() + ms; room.skipTo(() => serverNowMs() >= end); },
    /** The scripted wearer does a thing: points, pinches until the stage moves on (or `ms` pass), lets go. */
    pinch(at: Vec3, ms = 1400) { const stage = state.stage, round = state.round, n = state.done.length, end = serverNowMs() + ms; room.script = { aim: at, pinch: false }; room.advance(200); room.script.pinch = true; room.skipTo(() => state.stage !== stage || state.round !== round || state.done.length !== n || serverNowMs() >= end); room.script.pinch = false; },
  };
  setInterval(() => { if (held !== null) return; const now = serverNowMs(); room.step(Math.min(.1, (now - last) / 1000)); last = now; listeners.forEach(listener => listener()); }, 33);
  return room;
}
