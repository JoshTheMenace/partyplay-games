/* Dev-only: a whole room in the page. The real rules, a clock, held inputs and actions, as the room server would run them.
 * Pages in iframes share their parent's room (`shared=1`). With no headset page, the scripted giant from src/hands.ts plays
 * the glasses, through the same stamped held input a headset sends. */
import { packPose, quatFromYawPitch, restPose } from '../../../party-xr/src/pose';
import { Autopilot } from '../src/hands';
import { rules, type Input } from '../src/server';

const NAMES = ['Maya', 'Leo', 'Sam', 'Priya', 'Wilhelmina', 'Jo', 'Bartholomew', 'Zed'], COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'];
export type Room = ReturnType<typeof createRoom>;
export function createRoom(q: URLSearchParams) {
  const count = Number(q.get('phones') ?? 2), players = [{ id: 'specs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: NAMES[i], color: COLORS[i] }))];
  const state = rules.create({ roomId: 'dev', roundId: 'dev-1', players, seed: Number(q.get('seed') ?? 7), nowMs: 0 }, rules.validateSettings({ seconds: Number(q.get('seconds') ?? 90), ...(q.get('bots') === 'off' ? { bots: 'off' } : {}) }));
  const inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()])), listeners = new Set<() => void>(), epoch = performance.now(), pilot = new Autopilot();
  let last = 0, selects = 0, pinched = false;
  const serverNowMs = () => performance.now() - epoch;
  const room = {
    rules, state, players, inputs, listeners, serverNowMs, pilot,
    /** The glasses have no page: the scripted giant wears them. */
    scripted: false, autoStart: q.get('auto') !== '0',
    setInput(playerId: string, raw: unknown) { inputs.set(playerId, rules.parseInput(raw)); },
    release(playerId: string) { inputs.set(playerId, rules.neutralInput()); },
    act(playerId: string, raw: unknown) { try { rules.applyAction(state, playerId, rules.parseAction(raw), serverNowMs()); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } },
  };
  setInterval(() => {
    const now = serverNowMs(), dt = Math.min(.1, (now - last) / 1000);
    if (room.scripted) {
      const view = rules.publicView(state, { nowMs: now, phase: 'playing' }), out = pilot.step(view, view.cars, now / 1000, dt), [left, right] = out.hands, d = [out.look[0] - out.head[0], out.look[1] - out.head[1], out.look[2] - out.head[2]];
      const pinching = right?.pinch ? 'right' : left?.pinch ? 'left' : null; if (pinching && !pinched) selects = selects + 1 & 255; pinched = !!pinching;
      room.setInput('specs', { k: 'h', t: Math.round(now), p: packPose({ ...restPose(), worn: true, head: { p: out.head, q: quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))) }, ray: { o: out.head, d: [0, -.78, -.62] }, select: !!pinching, selects, ...(pinching ? { selectHand: pinching } : {}), hands: { left: left!.tip, right: right!.tip }, palms: { left: left!.palm, right: right!.palm }, open: { left: left!.open, right: right!.open } }) });
    }
    if (room.autoStart && state.turns.phase === 'ready') room.act('specs', { kind: 'start', turn: state.turns.turn });
    rules.tick(state, inputs, dt, now); last = now; listeners.forEach(listener => listener());
  }, 33);
  return room;
}
