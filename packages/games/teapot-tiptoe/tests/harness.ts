/** In-process game for rule tests: fake clock, seeded, real parse functions, and the information rule checked on every tick. */
import assert from 'node:assert/strict';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, restPose, unpackPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules, type Input, type State } from '../src/server';
import { TALL, inSight, inTorch, lookAt, readCrumbs, readDust, readMice, readProps, type Head, type Own, type View } from '../src/model';

/** The glasses' seat, a tick, and a wearer sitting south of the house: at the size the house starts at, a seated head is about 2.4 m up in the house's own measure. */
export const SPECS = 'specs', STEP = 33, SOUTH: Vec3 = [0, 2.4, 2.6], NORTH: Vec3 = [0, 2.4, -2.6];
const COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb', '#1dd1a1', '#ffa24a', '#5b8cff'];
/** Tests that stand mice on known spots play in the dollhouse; a test of the tour or another house says so. */
const HOME = { house: 'dollhouse' };
export type Game = ReturnType<typeof game>;
export function game(options: { phones?: number; settings?: unknown; seed?: number; headset?: boolean } = {}) {
  const players = [...(options.headset === false ? [] : [{ id: SPECS, name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }]), ...Array.from({ length: options.phones ?? 2 }, (_, i) => ({ id: `p${i}`, name: `Player ${i} Longname`.slice(0, 16), color: COLORS[i % COLORS.length] }))];
  let now = 1000, eye: Head | null = null; const kept = new Map<string, number[]>();
  const inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()]));
  const state: State = rules.create({ roomId: 'room', roundId: 'round', players, seed: options.seed ?? 7, nowMs: now }, rules.validateSettings({ ...HOME, ...(options.settings as object) }));
  const g = {
    state, players,
    get now() { return now; },
    view: (): View => rules.publicView(state, { nowMs: now, phase: 'playing' }),
    /** A phone keeps the props it was last sent: they come about once a second. */
    own: (id: string): Own | null => { const own = rules.playerView(state, id, { nowMs: now, phase: 'playing' }); if (own?.props) kept.set(id, own.props); return own && { ...own, props: kept.get(id) ?? [] }; },
    /** Put the head somewhere in the house's frame and point it at a spot. `null` takes the glasses off (the seat releases its input). `on` with `worn` false: on a head, the house not yet put down. */
    look(head: Vec3 | null, at: Vec3 = [0, 0, 0], worn = true, scale = .45, on = false) {
      const packed = head && packPose({ ...restPose(), worn, head: { p: head, q: lookAt(head, at) }, ray: { o: head, d: [0, 0, -1] } });
      // The wire carries whole millimetres: the eye the server sees is the rounded one.
      eye = packed && worn ? unpackPose(packed).head : null; inputs.set(SPECS, packed ? rules.parseInput({ pose: packed, scale, on }) : rules.neutralInput());
    },
    stick(id: string, x: number, y: number) { inputs.set(id, rules.parseInput({ x, y })); },
    act(id: string, action: unknown) { rules.applyAction(state, id, rules.parseAction(action), now); },
    refuses(id: string, action: unknown, why: RegExp) { assert.throws(() => g.act(id, action), why); },
    hider: (id: string) => state.hiders.find(hider => hider.person.id === id)!,
    advance(ms: number) { for (const end = now + ms; now < end;) { now += STEP; rules.tick(state, inputs, STEP / 1000, now); g.check(); } },
    until(done: () => boolean, maxMs = 400000) { for (const end = now + maxMs; !done();) { assert(now < end, 'timed out waiting'); g.advance(STEP); } },
    /** Handoff to the start of the hide: the glasses go on, the wearer starts the turn. */
    start() { g.look(SOUTH); g.until(() => state.turns.phase === 'ready'); g.act(SPECS, { t: 'start', turn: state.turns.turn }); },
    /** …and on to the hunt. */
    hunt() { g.start(); g.until(() => state.sub === 'hunt'); },
    /** Every screen's data is transportable, and the seeker's screens are never told where anything the head cannot see is: a mouse, a prop, a crumb or dust. A ghost is never sent at all, and with the lights out nothing beyond the torch is. */
    check() {
      const view = g.view(); assertSerializable(view); assertSerializable(rules.outcome(state));
      // Whoever joined as the glasses is the giant until the final standings; nobody on a phone ever is, on any screen.
      assert.equal(view.wearer, view.phase === 'finale' || view.phase === 'done' ? null : state.headset); assert.deepEqual(players.filter(player => player.id !== state.headset && view.tally[state.cast.findIndex(person => person.id === player.id) * 4 + 2] & 2), [], 'a phone is shown as the seeker');
      for (const player of players) { const own = g.own(player.id); assertSerializable(own); assert.equal(own === null, player.id === state.headset, 'the glasses alone have no private view'); assert.notEqual(own?.role, 'seek', 'a phone was told it seeks'); }
      if (view.sub === 'over') return;
      if (view.sub !== 'hunt') return assert.deepEqual([view.props, view.mice, view.crumbs, view.dust], [[], [], [], []], 'nothing about the house before the hunt');
      assert.deepEqual(view.drill, [], 'the warm-up is over');
      const sent = (list: readonly { x: number; z: number }[], item: { x: number; z: number }) => list.some(other => Math.abs(other.x - item.x) < 6e-4 && Math.abs(other.z - item.z) < 6e-4), torch = state.settings.rule === 'torch';
      const unseen = (item: { x: number; z: number }, tall: number) => !eye || !inSight(state.house, eye.p, item.x, item.z, tall) || torch && !inTorch(eye, item.x, item.z);
      const props = readProps(view.props), mice = readMice(view.mice);
      for (const hider of state.hiders) if (hider.caught) assert(!mice.some(mouse => mouse.slot === hider.slot) && hider.kind < 0, `${hider.person.id} is a ghost but was sent`); else if (unseen(hider, hider.kind >= 0 ? TALL.prop : TALL.mouse) && now >= hider.exposedUntil) assert(!sent([...props, ...mice], hider), `${hider.person.id} is out of sight but was sent`);
      for (const prop of state.props) if (unseen(prop, TALL.prop) && !state.hiders.some(hider => !hider.caught && sent([hider], prop))) assert(!sent(props, prop), 'a prop out of sight was sent');
      assert(props.every(prop => !prop.haunted), 'the seeker is never told a ghost is moving a prop');
      for (const [list, all] of [[readCrumbs(view.crumbs), state.crumbs], [readDust(view.dust), state.dust]] as const) for (const item of all) if (unseen(item, TALL.dust)) assert(!sent(list, item), 'a crumb or dust out of sight was sent');
    },
  };
  return g;
}
