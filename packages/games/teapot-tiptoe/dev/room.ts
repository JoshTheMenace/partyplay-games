/* Dev-only: a whole room in the page. The real rules, a clock, held inputs and actions, as the room server would run them.
 * `clock: 'real'` ticks at 30 Hz by itself; `'manual'` only moves when `step` is called. */
import { packPose, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules, type Input } from '../src/server';
import { lookAt } from '../src/model';

const NAMES = ['Maya', 'Leo', 'Sam', 'Priya', 'Wilhelmina', 'Jo', 'Bartholomew', 'Zed', 'Ana', 'Kit'], COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb', '#1dd1a1', '#ffa24a'];
export type Room = ReturnType<typeof createRoom>;
export function createRoom(q: URLSearchParams, clock: 'real' | 'manual') {
  const count = Number(q.get('phones') ?? 2), players = [{ id: 'specs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: i < NAMES.length ? NAMES[i] : `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}`, color: COLORS[i % COLORS.length] }))];
  const state = rules.create({ roomId: 'dev', roundId: 'dev-1', players, seed: Number(q.get('seed') ?? 7), nowMs: 0 }, rules.validateSettings({ seconds: Number(q.get('seconds') ?? 90), hide: Number(q.get('hide') ?? 45), hiders: Number(q.get('hiders') ?? 4), house: q.get('house') ?? 'tour', rule: q.get('rule') ?? 'classic', seekers: Number(q.get('seekers') ?? 8) }));
  const inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()])), listeners = new Set<() => void>();
  let now = 0, last = 0, epoch = performance.now();
  const serverNowMs = () => clock === 'real' ? performance.now() - epoch : now;
  const tick = (to: number) => { rules.tick(state, inputs, Math.min(.1, (to - last) / 1000), to); last = to; listeners.forEach(listener => listener()); };
  const room = {
    rules, state, players, inputs, listeners, serverNowMs,
    /** Called before each tick of a real clock: a page's scripted seeker or auto-start. */
    before: undefined as undefined | (() => void),
    /** Jump a real clock ahead, in steps the rules can follow: for a look at the hunt without sitting through the 45-second hide. */
    jump(ms: number) { for (let left = ms; left > 0; left -= 100) { epoch -= Math.min(100, left); tick(serverNowMs()); } },
    /** Advance a manual clock by whole simulation steps of 1/30 s. */
    step(frames = 1) { for (let i = 0; i < frames; i++) { now += 1000 / 30; tick(now); } },
    setInput(playerId: string, raw: unknown) { inputs.set(playerId, rules.parseInput(raw)); },
    release(playerId: string) { inputs.set(playerId, rules.neutralInput()); },
    act(playerId: string, raw: unknown) { try { rules.applyAction(state, playerId, rules.parseAction(raw), serverNowMs()); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } },
    /** A seeker with no page behind it, in the house's own measure: sits to the south and leans about, sweeping its gaze, or stares where `at` says. */
    script(at: () => Vec3 | null, pinned?: Vec3) {
      const t = serverNowMs() / 1000, head: Vec3 = pinned ?? [Math.sin(t / 6) * 1.4, 2.3 + .3 * Math.sin(t / 2.3), 2.5 + Math.cos(t / 5) * .4], gaze = at() ?? [Math.sin(t * .5) * 1.6, 0, Math.cos(t * .37) * 1.1], d = [gaze[0] - head[0], gaze[1] - head[1], gaze[2] - head[2]], far = Math.hypot(...d);
      const hand: Vec3 = [head[0] + .5 + d[0] / far * .9, head[1] - .7 + d[1] / far * .9, head[2] + d[2] / far * .9];
      room.setInput('specs', { pose: packPose({ ...restPose(), worn: true, head: { p: head, q: lookAt(head, gaze) }, ray: { o: hand, d: [d[0] / far, d[1] / far, d[2] / far] }, hands: { right: hand }, palms: { right: hand } }), scale: .45 });
    },
  };
  if (clock === 'real') setInterval(() => { room.before?.(); tick(serverNowMs()); }, 33);
  return room;
}
