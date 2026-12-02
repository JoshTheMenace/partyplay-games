/** In-process game for rule tests: fake clock, seeded, real parse functions, and the privacy invariants checked on every tick. */
import assert from 'node:assert/strict';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, restPose, unpackPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules, type Input, type State } from '../src/server';
import { TALL, inSight, lookAt, readMice, readProps, type Own, type View } from '../src/model';

export const SPECS = 'specs', STEP = 33, SOUTH: Vec3 = [0, .95, 1.25];
const COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb', '#1dd1a1'];
export type Game = ReturnType<typeof game>;
export function game(options: { phones?: number; settings?: unknown; seed?: number; headset?: boolean } = {}) {
  const players = [...(options.headset === false ? [] : [{ id: SPECS, name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }]), ...Array.from({ length: options.phones ?? 2 }, (_, i) => ({ id: `p${i}`, name: `Player ${i} Longname`.slice(0, 16), color: COLORS[i] }))];
  let now = 1000, eye: Vec3 | null = null;
  const inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()]));
  const state: State = rules.create({ roomId: 'room', roundId: 'round', players, seed: options.seed ?? 7, nowMs: now }, rules.validateSettings(options.settings ?? {}));
  const g = {
    state, players,
    get now() { return now; },
    view: (): View => rules.publicView(state, { nowMs: now, phase: 'playing' }),
    own: (id: string): Own | null => rules.playerView(state, id, { nowMs: now, phase: 'playing' }),
    /** Put the head somewhere and point it at a spot. `null` takes the glasses off (the seat releases its input). */
    look(head: Vec3 | null, at: Vec3 = [0, 0, 0], worn = true) {
      const packed = head && packPose({ ...restPose(), worn, head: { p: head, q: lookAt(head, at) }, ray: { o: head, d: [0, 0, -1] } });
      // The wire carries whole millimetres: the eye the server sees is the rounded one.
      eye = packed && worn ? unpackPose(packed).head.p : null; inputs.set(SPECS, packed ? rules.parseInput(packed) : rules.neutralInput());
    },
    stick(id: string, x: number, y: number) { inputs.set(id, rules.parseInput({ x, y })); },
    act(id: string, action: unknown) { rules.applyAction(state, id, rules.parseAction(action), now); },
    refuses(id: string, action: unknown, why: RegExp) { assert.throws(() => g.act(id, action), why); },
    hider: (id: string) => state.hiders.find(hider => hider.person.id === id)!,
    advance(ms: number) { for (const end = now + ms; now < end;) { now += STEP; rules.tick(state, inputs, STEP / 1000, now); g.check(); } },
    until(done: () => boolean, maxMs = 300000) { for (const end = now + maxMs; !done();) { assert(now < end, 'timed out waiting'); g.advance(STEP); } },
    /** Handoff to the start of the hide: the glasses go on, the wearer rings the bell. */
    start() { g.look(SOUTH); g.until(() => state.turns.phase === 'ready'); g.act(SPECS, { t: 'start', turn: state.turns.turn }); },
    /** …and on to the hunt. */
    hunt() { g.start(); g.until(() => state.sub === 'hunt'); },
    /** Every screen's data is transportable, and the seeker's screens are never told where an unseen mouse is. */
    check() {
      const view = g.view(); assertSerializable(view); assertSerializable(rules.outcome(state));
      for (const player of players) assertSerializable(g.own(player.id));
      const wearer = view.wearer && g.own(view.wearer); if (wearer) assert.deepEqual({ mice: wearer.mice, props: wearer.props, me: wearer.me }, { mice: [], props: [], me: null }, 'the wearer’s phone is a seeker’s screen');
      if (view.sub === 'over') return;
      if (view.sub !== 'hunt') return assert.deepEqual([view.props, view.mice, view.crumbs], [[], [], []], 'nothing about the room before the hunt');
      const listed = [...readProps(view.props), ...readMice(view.mice)];
      for (const hider of state.hiders) {
        const at = listed.filter(item => Math.abs(item.x - hider.x) < 6e-4 && Math.abs(item.z - hider.z) < 6e-4), seen = !!eye && inSight(eye, hider.x, hider.z, hider.kind >= 0 ? TALL.prop : TALL.mouse);
        if (hider.caught || !seen && now >= hider.exposedUntil) assert.equal(at.length, 0, `${hider.person.id} is out of sight but was sent`);
      }
    },
  };
  return g;
}
