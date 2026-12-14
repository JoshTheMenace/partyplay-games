/* Dev-only: a whole room in the page. The real rules, a clock, held inputs and actions, as the room server would run them.
 * Pages in iframes share their parent's room (`shared=1`). With no headset page, a scripted head looks slowly along the
 * cabinet, through the same packed pose a headset sends. */
import { forward, packPose, quatFromYawPitch, restPose } from '../../../party-xr/src/pose';
import { MAX_PHONES } from '../src/manifest';
import { rules } from '../src/server';

const NAMES = ['Maya', 'Leo', 'Sam', 'Priya', 'Wilhelmina-RoseX', 'Jo', 'Bartholomew Quin', 'Zed'], COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'];
export type Room = ReturnType<typeof createRoom>;
export function createRoom(q: URLSearchParams) {
  const count = Math.min(MAX_PHONES, Number(q.get('phones') ?? 2)), players = [{ id: 'specs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: NAMES[i] ?? 'WWWWWWWWWWWWWW' + String(i).padStart(2, '0'), color: COLORS[i % COLORS.length] }))];
  const state = rules.create({ roomId: 'dev', roundId: 'dev-1', players, seed: Number(q.get('seed') ?? 7), nowMs: 0 }, rules.validateSettings({ hunt: Number(q.get('hunt') ?? 45), bots: q.get('bots') ?? 'auto', length: q.get('length') ?? 'tour', collection: Number(q.get('collection') ?? -1), xr: q.get('xr') ?? 'vr' }));
  const inputs = new Map<string, ReturnType<typeof rules.neutralInput>>(players.map(player => [player.id, rules.neutralInput()])), listeners = new Set<() => void>(), epoch = performance.now();
  let last = 0, ahead = 0, held: number | null = null;
  const serverNowMs = () => held ?? performance.now() - epoch + ahead;
  const room = {
    rules, state, players, inputs, listeners, serverNowMs,
    /** The glasses have no page: a scripted head wears them. `mode` is what it claims to be. */
    scripted: false, mode: (q.get('mode') ?? 'standin') as 'vr' | 'ar' | 'standin', autoStart: q.get('auto') !== '0',
    setInput(playerId: string, raw: unknown) { inputs.set(playerId, rules.parseInput(raw)); },
    release(playerId: string) { inputs.set(playerId, rules.neutralInput()); },
    act(playerId: string, raw: unknown) { try { rules.applyAction(state, playerId, rules.parseAction(raw), serverNowMs()); return { accepted: true }; } catch (error) { return { accepted: false, reason: (error as Error).message }; } },
    step(dt: number) {
      const now = serverNowMs();
      if (room.scripted) { const t = now / 1000, q = quatFromYawPitch(Math.sin(t * .5) * .8, Math.sin(t * .8) * .22 - .08); room.setInput('specs', packPose({ ...restPose(), worn: true, mode: room.mode, head: { p: [Math.sin(t * .3) * .05, 1.6, 0], q }, ray: { o: [.16, 1.32, -.2], d: forward(q) }, hands: { left: [-.2, 1.1, -.25], right: [.18, 1.3, -.32] }, palms: { left: [-.2, 1.08, -.2], right: [.18, 1.28, -.27] } })); }
      if (room.autoStart && state.turns.phase === 'ready') room.act('specs', { kind: 'start', turn: state.turns.turn });
      rules.tick(state, inputs, dt, now);
    },
    /** Run the room ahead, as fast as it will go, until `done` says so (dev query `to=dark|hunt|recap|finale`). */
    skipTo(done: () => boolean) { for (let i = 0; i < 60000 && !done(); i++) { if (held === null) ahead += 33; else held += 33; room.step(.033); } last = serverNowMs(); listeners.forEach(listener => listener()); },
    /** For screenshots on a slow machine: `hold(true)` stops the room's clock, `advance(ms)` runs it on by hand, `hold(false)` lets it go. */
    hold(on: boolean) { if (on) held = serverNowMs(); else if (held !== null) { ahead = held - (performance.now() - epoch); held = null; last = serverNowMs(); } },
    advance(ms: number) { const end = serverNowMs() + ms; room.skipTo(() => serverNowMs() >= end); },
  };
  setInterval(() => { if (held !== null) return; const now = serverNowMs(); room.step(Math.min(.1, (now - last) / 1000)); last = now; listeners.forEach(listener => listener()); }, 33);
  return room;
}
