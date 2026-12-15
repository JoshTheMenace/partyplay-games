/** In-process game for rule tests: a fake 30 Hz clock, a seed, the real parse functions, and every view checked for transport on every tick. */
import assert from 'node:assert/strict';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { rules, type Input, type State } from '../src/server';
import type { View } from '../src/model';

export const SPECS = 'specs', STEP = 1000 / 30;
const COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'];
/** A hand as a test places it: palm centre, and whether it is open or pinching. The fingertip sits 8 cm ahead of the palm. */
export type Hand = { at: Vec3; open?: boolean; pinch?: boolean };
export type Game = ReturnType<typeof game>;
/** `phoneFirst` seats the phones before the glasses, as when someone joins on a phone before the glasses arrive. */
export function game(options: { phones?: number; settings?: unknown; seed?: number; phoneFirst?: boolean } = {}) {
  const specs = { id: SPECS, name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, phones = Array.from({ length: options.phones ?? 1 }, (_, i) => ({ id: `p${i}`, name: String(i).padStart(2, '0') + (i % 2 ? 'M' : 'W').repeat(14), color: COLORS[i % COLORS.length] }));
  const players = options.phoneFirst ? [...phones, specs] : [specs, ...phones];
  let now = 1000, lag = 40, selects = 0, was = false, head: { p: Vec3; yaw: number; pitch: number } = { p: [0, .72, .55], yaw: 0, pitch: -.9 };
  const inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()]));
  const state: State = rules.create({ roomId: 'room', roundId: 'round', players, seed: options.seed ?? 7, nowMs: now }, rules.validateSettings(options.settings ?? {}));
  const g = {
    state, players, inputs,
    get now() { return now; },
    get sim() { return state.sim; },
    view: (): View => rules.publicView(state, { nowMs: now, phase: 'playing' }),
    /** How late the headset's stamps are, in milliseconds. */
    set lag(ms: number) { lag = ms; },
    /** Move the giant's head (the next `hands` call sends it). By default it is over the near edge, looking down at the middle of town. */
    look(p: Vec3, yaw: number, pitch: number) { head = { p, yaw, pitch }; },
    /** The glasses' held input: the head, and whichever hands are given. `null` takes them off. */
    hands(left: Hand | null = null, right: Hand | null = null, worn = true) {
      const pinch = right?.pinch ? 'right' : left?.pinch ? 'left' : null; if (pinch && !was) selects = selects + 1 & 255; was = !!pinch;
      const tip = (hand: Hand): Vec3 => [hand.at[0], hand.at[1], hand.at[2] - .08], sides = <T,>(pick: (hand: Hand) => T) => ({ ...(left ? { left: pick(left) } : {}), ...(right ? { right: pick(right) } : {}) });
      const pose = { ...restPose(), worn, head: { p: head.p, q: quatFromYawPitch(head.yaw, head.pitch) }, ray: { o: head.p, d: [0, -.78, -.62] as Vec3 }, select: !!pinch, selects, ...(pinch ? { selectHand: pinch } as const : {}), ...(left || right ? { hands: sides(tip), palms: sides(hand => hand.at), open: sides(hand => hand.open ?? !hand.pinch) } : {}) };
      inputs.set(SPECS, rules.parseInput({ k: 'h', t: Math.round(now - lag), p: packPose(pose) }));
    },
    off() { inputs.set(SPECS, rules.neutralInput()); },
    pinchAt(x: number, z: number) {
      const pose = { ...restPose(), worn: true, head: { p: head.p, q: quatFromYawPitch(head.yaw, head.pitch) }, ray: { o: head.p, d: [x - head.p[0], -head.p[1], z - head.p[2]] as Vec3 }, selects: ++selects & 255 };
      inputs.set(SPECS, rules.parseInput({ k: 'h', t: Math.round(now - lag), p: packPose(pose) })); g.advance(STEP);
    },
    route(id: string) { inputs.set(id, rules.parseInput({ k: 'd', x: 0, z: 0, b: 0, route: true })); },
    stick(id: string, x: number, z: number, presses = 0) { inputs.set(id, rules.parseInput({ k: 'd', x: Math.round(x * 100), z: Math.round(z * 100), b: presses })); },
    act(id: string, action: unknown) { rules.applyAction(state, id, rules.parseAction(action), now); },
    refuses(id: string, action: unknown, why: RegExp) { assert.throws(() => g.act(id, action), why); },
    car: (id: string) => state.sim.cars.find(car => car.id === id)!,
    happened: (kind: string) => state.sim.events.filter(event => event.k === kind),
    /** Advance the clock, re-sending the last hands with a fresh stamp each tick, as a headset does (`restamp` false leaves the held pose as it was sent). */
    advance(ms: number, each?: (elapsedMs: number) => void, restamp = true) {
      for (let elapsed = 0; elapsed < ms - 1e-6; elapsed += STEP) {
        now += STEP; each?.(elapsed + STEP);
        const held = inputs.get(SPECS); if (restamp && held?.k === 'h') inputs.set(SPECS, { ...held, t: Math.round(now - lag) });
        rules.tick(state, inputs, STEP / 1000, now); g.check();
      }
    },
    until(done: () => boolean, maxMs = 300000) { for (const end = now + maxMs; !done();) { assert(now < end, 'timed out waiting'); g.advance(STEP); } },
    /** Handoff to a live turn: the glasses go on and the giant pinches Start. */
    start() { g.hands(); g.until(() => state.turns.phase === 'ready'); g.act(SPECS, { kind: 'start', turn: state.turns.turn }); assert.equal(state.turns.phase, 'live'); },
    /** Move a hand from a to b over `ms`, one stamped sample a tick. */
    sweep(side: 'left' | 'right', a: Vec3, b: Vec3, ms: number, shape: Omit<Hand, 'at'> = {}) {
      g.advance(ms, elapsed => { const k = Math.min(1, elapsed / ms), hand: Hand = { ...shape, at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] }; g.hands(side === 'left' ? hand : null, side === 'right' ? hand : null); });
    },
    /** Lift the right hand over a spot and bring it down flat and fast. */
    slam(x: number, z: number, shape: Omit<Hand, 'at'> = {}) { g.sweep('right', [x, .3, z], [x, .3, z], 100, shape); g.sweep('right', [x, .3, z], [x, .03, z], 170, shape); g.advance(STEP * 2); },
    check() {
      const view = g.view(); assertSerializable(view); assertSerializable(rules.outcome(state));
      for (const player of players) assert.equal(rules.playerView(state, player.id, { nowMs: now, phase: 'playing' }), null);
      assert.equal(view.cars.length, view.drivers.length); assert.equal(view.scores.length, view.roster.length);
      // One wearer: the glasses seat is the giant for every turn, and never drives.
      assert.equal(view.wearer, view.phase === 'finale' || view.phase === 'done' ? null : SPECS); assert.equal(view.roster[0].id, SPECS); assert(!view.drivers.includes(SPECS));
    },
  };
  return g;
}
