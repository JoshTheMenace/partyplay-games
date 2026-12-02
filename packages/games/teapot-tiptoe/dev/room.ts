/* Dev-only: a whole room in the page. The real rules, a clock, held inputs and actions, as the room server would run them.
 * `clock: 'real'` ticks at 30 Hz by itself; `'manual'` only moves when `step` is called, which is how the demo recorder
 * captures every frame at a fixed simulation step. Pages in iframes share their parent's room (`shared=1`). */
import { packPose, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules, type Input } from '../src/server';
import { lookAt } from '../src/model';

const NAMES = ['Maya', 'Leo', 'Sam', 'Priya', 'Wilhelmina', 'Jo', 'Bartholomew', 'Zed'], COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'];
export type Room = ReturnType<typeof createRoom>;
export function createRoom(q: URLSearchParams, clock: 'real' | 'manual') {
  const count = Number(q.get('phones') ?? 2), players = [{ id: 'specs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: NAMES[i], color: COLORS[i] }))];
  const state = rules.create({ roomId: 'dev', roundId: 'dev-1', players, seed: Number(q.get('seed') ?? 7), nowMs: 0 }, rules.validateSettings({ seconds: Number(q.get('seconds') ?? 90), hiders: Number(q.get('hiders') ?? 3) }));
  const inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()])), listeners = new Set<() => void>(), epoch = performance.now();
  let now = 0, last = 0;
  const serverNowMs = () => clock === 'real' ? performance.now() - epoch : now;
  const tick = (to: number) => { rules.tick(state, inputs, Math.min(.1, (to - last) / 1000), to); last = to; listeners.forEach(listener => listener()); };
  const room = {
    rules, state, players, inputs, listeners, serverNowMs,
    /** Called before each tick of a real clock: a page's scripted seeker or auto-start. */
    before: undefined as undefined | (() => void),
    /** Advance a manual clock by whole simulation steps of 1/30 s. */
    step(frames = 1) { for (let i = 0; i < frames; i++) { now += 1000 / 30; tick(now); } },
    setInput(playerId: string, raw: unknown) { inputs.set(playerId, rules.parseInput(raw)); },
    release(playerId: string) { inputs.set(playerId, rules.neutralInput()); },
    act(playerId: string, raw: unknown) { try { rules.applyAction(state, playerId, rules.parseAction(raw), serverNowMs()); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } },
    /** A seeker with no page behind it: walks a circle and sweeps its gaze, or stares where `at` says. */
    script(at: () => Vec3 | null, pinned?: Vec3) { const t = serverNowMs() / 1000, head: Vec3 = pinned ?? [Math.sin(t / 6) * 1.25, .85 + .25 * Math.sin(t / 2.3), Math.cos(t / 6) * 1.25]; room.setInput('specs', packPose({ ...restPose(), worn: true, head: { p: head, q: lookAt(head, at() ?? [Math.sin(t * .9) * .4, 0, Math.cos(t * .6) * .4]) }, ray: { o: head, d: [0, -.6, -.8] } })); },
  };
  if (clock === 'real') setInterval(() => { room.before?.(); tick(serverNowMs()); }, 33);
  return room;
}
