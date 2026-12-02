/**
 * In-process table for rule tests: the real rules, a fake clock at the platform's 60 Hz, and a headset that samples a
 * scripted head, stamps it and delivers it `lagMs` later at the held-input cadence. No sockets.
 */
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/pose';
import type { Input, Settings, View } from '../src/model';
import { rules, type State } from '../src/server';

export type Head = { p: Vec3; yaw?: number; left?: Vec3; right?: Vec3; worn?: boolean };
export const STILL: Vec3 = [0, 1.6, 0];
export class Table {
  now = 1000; state: State; inputs = new Map<string, Input>();
  /** Where the wearer's eyes and hands are at server time `t`; null is a silent headset. */
  head: (t: number) => Head | null = () => ({ p: STILL });
  /** Uplink delay of the pose stream. */
  lagMs = 0;
  selects = 0;
  private nextSend = 0;
  readonly ids: string[];
  constructor(people = 2, settings: Partial<Settings> = { bots: 'none' }, seed = 7, readonly headset = true) {
    const seats = Array.from({ length: people }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, color: '#ff5748' }));
    this.ids = seats.map(seat => seat.id);
    this.state = rules.create({ roomId: 'room', roundId: 'round', seed, nowMs: this.now, players: [...(headset ? [{ id: 'hs', name: 'Glasses', color: '#28c6e7', lobbyChoice: { xr: 'headset', standIn: true } }] : []), ...seats] }, rules.validateSettings(settings));
  }
  step(ms: number, each?: () => void) {
    for (const end = this.now + ms; this.now < end - 1e-6;) {
      this.now += 1000 / 60;
      if (this.now >= this.nextSend) {
        this.nextSend = this.now + 25; const t = this.now - this.lagMs, head = this.head(t);
        this.inputs.set('hs', head ? rules.parseInput(JSON.parse(JSON.stringify({ k: 'h', t, p: packPose({ ...restPose('standin'), worn: head.worn ?? true, selects: this.selects, head: { p: head.p, q: quatFromYawPitch(head.yaw ?? 0, 0) }, ...(head.left || head.right ? { hands: { ...(head.left ? { left: head.left } : {}), ...(head.right ? { right: head.right } : {}) } } : {}) }) }))) : { k: 'n' });
      }
      rules.tick(this.state, this.inputs, 1 / 60, this.now); each?.();
    }
  }
  until(done: () => boolean, maxMs = 200000) { for (let spent = 0; !done(); spent += 50) { if (spent > maxMs) throw new Error(`Timed out in phase ${this.state.turns.phase}`); this.step(50); } }
  /** Wear the glasses and pinch: handoff → ready → live. */
  toLive() { this.until(() => this.state.turns.phase === 'ready'); this.selects++; this.until(() => this.state.turns.phase === 'live'); for (const hand of this.state.hands) hand.readyAt = 0; }
  act(id: string, action: Record<string, unknown>) { rules.applyAction(this.state, id, rules.parseAction(JSON.parse(JSON.stringify({ turn: this.state.turns.turn, ...action }))), this.now); }
  tryAct(id: string, action: Record<string, unknown>) { try { this.act(id, action); return null; } catch (error) { return (error as Error).message; } }
  /** Throw as the person at roster index `by` and return the flight. */
  throw(by: number, u: number, v: number) { this.act(this.state.roster[by].id, { type: 'throw', u, v }); return this.state.flights.at(-1)!; }
  view(): View { const view = rules.publicView(this.state, { nowMs: this.now, phase: 'playing' }); assertSerializable(view); assertSerializable(rules.outcome(this.state)); return view; }
  /** Run until flight `id` is decided and return its verdict. */
  verdict(id: number) { this.until(() => this.state.results.some(result => result.id === id), 6000); return this.state.results.find(result => result.id === id)!; }
  get wearer() { return this.state.wearer; }
  get thrower() { return this.state.throwers[0]; }
}
