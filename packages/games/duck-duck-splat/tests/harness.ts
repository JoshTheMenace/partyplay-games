/**
 * In-process table for rule tests: the real rules, a fake clock at the platform's 60 Hz, a headset that samples a scripted
 * wearer, stamps it and delivers it `lagMs` later at the held-input cadence, and phones that hold their counters. No sockets.
 */
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { KT, TH, type Input, type Kind, type PhoneInput, type Settings, type View } from '../src/model';
import { rules, type State } from '../src/server';

export type Head = { p: Vec3; yaw?: number; pitch?: number; left?: Vec3; right?: Vec3; worn?: boolean; select?: boolean; ray?: Vec3 };
export const STILL: Vec3 = [0, 1.6, 0];
/** Rule tests start in the thick of it: no computer chefs and no lesson unless a test asks for them. */
export const PLAIN = { bots: 'none', lesson: false, kitchen: 'bakery' } as const;
export class Table {
  now = 1000; state: State; inputs = new Map<string, Input>();
  /** Where the wearer's eyes and hands are at server time `t`; null is a silent headset. */
  head: (t: number) => Head | null = () => ({ p: STILL });
  /** Uplink delay of the pose stream. */
  lagMs = 0;
  selects = 0;
  /** The wearer has a panel open. */
  busy = false;
  /** A frozen uplink: nothing new arrives, and the last pose stays as the held input. */
  frozen = false;
  private nextSend = 0;
  private phones = new Map<string, PhoneInput>();
  /** The phone seats' ids. */
  readonly ids: string[];
  /** `people` is everybody playing: the wearer (seat `hs`, joined as the glasses) and `people - 1` phones (`p0`, `p1`, …). */
  constructor(people = 2, settings: Partial<Settings> = PLAIN, seed = 7, readonly headset = true) {
    const seats = Array.from({ length: headset ? people - 1 : people }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, color: '#ff5748' }));
    this.ids = seats.map(seat => seat.id);
    this.state = rules.create({ roomId: 'room', roundId: 'round', seed, nowMs: this.now, players: [...(headset ? [{ id: 'hs', name: 'Wearer', color: '#28c6e7', lobbyChoice: { xr: 'headset', standIn: true } }] : []), ...seats] }, rules.validateSettings(settings));
  }
  step(ms: number, each?: () => void) {
    for (const end = this.now + ms; this.now < end - 1e-6;) {
      this.now += 1000 / 60;
      if (!this.frozen && this.now >= this.nextSend) {
        this.nextSend = this.now + 25; const t = this.now - this.lagMs, head = this.head(t);
        const hands = head && (head.left || head.right) ? { ...(head.left ? { left: head.left } : {}), ...(head.right ? { right: head.right } : {}) } : null;
        this.inputs.set('hs', head ? rules.parseInput(JSON.parse(JSON.stringify({ k: 'h', t, ...(this.busy ? { b: 1 } : {}), p: packPose({ ...restPose('standin'), worn: head.worn ?? true, selects: this.selects, select: !!head.select, head: { p: head.p, q: quatFromYawPitch(head.yaw ?? 0, head.pitch ?? 0) }, ray: { o: head.p, d: head.ray ?? [0, 0, -1] }, ...(hands ? { hands, palms: hands } : {}) }) }))) : { k: 'n' });
      }
      rules.tick(this.state, this.inputs, 1 / 60, this.now); each?.();
    }
  }
  until(done: () => boolean, maxMs = 200000) { for (let spent = 0; !done(); spent += 50) { if (spent > maxMs) throw new Error(`Timed out in phase ${this.state.turns.phase}, stage ${this.state.stage}`); this.step(50); } }
  /** Wear the glasses and pinch: handoff → ready → live, with everyone loaded. */
  toLive() { this.until(() => this.state.turns.phase === 'ready'); this.selects++; this.until(() => this.state.turns.phase === 'live'); this.load(); }
  /** Everyone may throw now. */
  load() { for (const chef of this.state.th) chef.readyAt = 0; }
  /** Play on to a stage of the turn. */
  toStage(stage: State['stage']) { this.until(() => this.state.stage === stage); this.load(); }
  /** Play a whole turn out, to the recap or (with `on`) through it. */
  turn(on = false) { this.toLive(); this.until(() => this.state.turns.phase === 'recap'); if (on) this.until(() => this.state.turns.phase !== 'recap'); }
  /** A phone's held state: merge `change` into what that phone last sent. */
  phone(id: string, change: Partial<PhoneInput> & { a?: [number, number] | null } = {}) {
    const next = { k: 'p' as const, n: 0, f: [0, 1.6] as [number, number], m: 0, w: 0, s: 0, o: 0, c: 0, ...this.phones.get(id), ...change };
    if (change.a === null || !('a' in change)) delete (next as Partial<PhoneInput>).a;
    this.phones.set(id, next as PhoneInput); this.inputs.set(id, rules.parseInput(JSON.parse(JSON.stringify(next)))); return next as PhoneInput;
  }
  act(id: string, action: Record<string, unknown>) { rules.applyAction(this.state, id, rules.parseAction(JSON.parse(JSON.stringify({ turn: this.state.turns.turn, ...action }))), this.now); }
  tryAct(id: string, action: Record<string, unknown>) { try { this.act(id, action); return null; } catch (error) { return (error as Error).message; } }
  /** Put `kind` in a chef's hand. */
  deal(by: number, kind: Kind, more: { g?: 1; o?: number } = {}) { this.state.th[by].tray = [{ kind, ...more }, { kind: 'pie' }]; }
  /** Throw as the person at roster index `by` through their phone, wait out the swing and return the flight (the first of a special), or null if it was refused. */
  throw(by: number, u: number, v: number) {
    const id = this.state.roster[by].id, before = this.state.nextId; if (!this.phones.has(id)) { this.phone(id); this.step(20); }
    this.phone(id, { n: this.phones.get(id)!.n + 1, f: [u, v] }); this.step(20);
    if (!this.state.th[by].fire) return null;
    this.until(() => !this.state.th[by].fire, 2000);
    return this.state.flights.find(flight => flight.id >= before && flight.by === by) ?? null;
  }
  view(): View { const view = rules.publicView(this.state, { nowMs: this.now, phase: 'playing' }); assertSerializable(view); assertSerializable(rules.outcome(this.state)); return view; }
  /** Run until flight `id` is decided and return its verdict. */
  verdict(id: number) { this.until(() => this.state.results.some(result => result.id === id), 8000); return this.state.results.find(result => result.id === id)!; }
  th(index: number, field: keyof typeof TH) { return this.view().th[index][TH[field]]; }
  kt(index: number, field: Exclude<keyof typeof KT, 'size'>) { return this.view().kt[index * KT.size + KT[field]]; }
  get wearer() { return this.state.wearer; }
  get thrower() { return this.state.line[0]; }
}
