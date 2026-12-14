/**
 * Hands for a wearer's seat that has none: the stand-in's mouse, and a scripted giant for demos, QA and a phone-only
 * try-out. Both produce what real glasses would send (palms and fingertips in the town's space), so the server judges
 * them exactly as it judges a real hand. Not a server file: computer drivers live in bot.ts.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { D, DRIVE, LOTS, RAY, SHOPS, W, type CarWire, type View } from './model';

export type Hand = { palm: Vec3; tip: Vec3; open: boolean; pinch: boolean };
export type Hands = [left: Hand | null, right: Hand | null];
const HOVER = .22, clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** Fingertip of a hand whose fingers point away from the giant: forward for an open hand, forward and down for a pinch. */
const tipOf = (palm: Vec3, shut: boolean): Vec3 => shut ? [palm[0], palm[1] - .02, palm[2] - .078] : [palm[0], palm[1] - .005, palm[2] - .085];

/**
 * The stand-in's mouse as a right hand: it hovers over the cursor; the button brings it down flat and fast (a slam) and a
 * drag while down sweeps it (a swat); with Shift the button lowers it gently into a pinch that lifts, carries and, on
 * release, throws.
 */
export class MouseHand {
  private at: Vec3 | null = null;
  private mode: 'hover' | 'slam' | 'pinch' = 'hover';
  private held = 0;
  private pat = 0;
  step(cursor: { x: number; z: number } | null, down: boolean, shift: boolean, dt: number): Hand | null {
    if (!cursor) { this.at = null; this.mode = 'hover'; this.held = this.pat = 0; return null; }
    const x = clamp(cursor.x, -W / 2 - .12, W / 2 + .12), z = clamp(cursor.z, -D / 2 - .12, D / 2 + .12);
    // A cold touch has no preceding hover. Send a raised sample before descending at low frame rates.
    if (!this.at) { this.at = [x, HOVER, z]; dt = 0; }
    if (down && this.mode === 'hover') { this.mode = shift ? 'pinch' : 'slam'; this.pat = shift ? 0 : .16; }
    if (!down && this.pat <= 0) { this.mode = 'hover'; this.held = 0; }
    this.pat = Math.max(0, this.pat - dt);
    const pinching = this.mode === 'pinch' && (this.at[1] <= .08 || this.held > 0); if (pinching) this.held += dt;
    // A pinch that has closed lifts what it holds.
    const want = this.mode === 'slam' ? .03 : this.mode === 'pinch' ? this.held > .16 ? .2 : .056 : HOVER, speed = this.mode === 'slam' ? 1.7 : this.mode === 'pinch' ? .5 : .9, k = 1 - Math.exp(-dt / .035);
    this.at = [this.at[0] + (x - this.at[0]) * k, this.at[1] + clamp(want - this.at[1], -speed * dt, speed * dt), this.at[2] + (z - this.at[2]) * k];
    // The cursor is where the fingertip of a pinch goes, and where the palm of a slam lands.
    const shut = this.mode === 'pinch', palm: Vec3 = shut ? [this.at[0], this.at[1], this.at[2] + .078] : this.at;
    return { palm, tip: tipOf(palm, shut), open: !shut, pinch: pinching };
  }
}

type Key = { ms: number; to: Vec3; open?: boolean; pinch?: boolean; ease?: 'in' | 'out' };
type Limb = { at: Vec3; from: Vec3; keys: Key[]; t: number; open: boolean; pinch: boolean };
/** `squash` and `sweep` aim a slam or a swat at a vehicle (its index among the drivers), leading it the way `auto` does. */
export type Move = { kind: 'slam'; x: number; z: number } | { kind: 'swat'; ax: number; az: number; bx: number; bz: number } | { kind: 'grab' | 'squash' | 'sweep'; car: number } | { kind: 'peer'; x: number; z: number; ms?: number } | { kind: 'rest'; ms: number };
/** A swat through a spot, toward the nearest edge of town. */
const sweepThrough = (x: number, z: number): Extract<Move, { kind: 'swat' }> => { const sideways = W / 2 - Math.abs(x) < D / 2 - Math.abs(z), ux = sideways ? Math.sign(x || 1) : 0, uz = sideways ? 0 : Math.sign(z || 1); return { kind: 'swat', ax: x - ux * .17, az: z - uz * .17, bx: x + ux * .16, bz: z + uz * .16 }; };
const REST: [Vec3, Vec3] = [[-.27, .25, .37], [.27, .25, .37]], HOME: { p: Vec3; look: Vec3 } = { p: [0, .72, .56], look: [0, 0, -.03] };
const limb = (side: 0 | 1): Limb => ({ at: [...REST[side]], from: [...REST[side]], keys: [], t: 0, open: true, pinch: false });
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Minimum-jerk reach: how an arm moves between two points. */
const reach = (k: number, ease?: 'in' | 'out') => ease === 'in' ? k * k : ease === 'out' ? 1 - (1 - k) * (1 - k) : k * k * k * (10 + k * (-15 + 6 * k));

/**
 * A scripted giant. Each hand follows a queue of reaches (minimum-jerk, like an arm), the head follows whatever the hands
 * are doing with a little lag and sway, and `auto` picks its own targets from the public view the way a person would:
 * mostly slams, some swats and pinches, the odd lean in to stare.
 */
export class Autopilot {
  auto = false;
  /** Set by `play`: the scripted hands stay up between moves, so a script's giant never drops its arms. */
  hold = false;
  private limbs: [Limb, Limb] = [limb(0), limb(1)];
  private queue: Move[] = [];
  private head = { p: [...HOME.p] as Vec3, look: [...HOME.look] as Vec3 };
  private want = { p: HOME.p, look: HOME.look, until: 0 };
  private idleUntil = 0; private restUntil = 0; private seed = 4242; private was: number[][] = []; private speed: [number, number][] = [];
  private random = () => { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; };
  /** Line up moves; they run one after another, before anything `auto` would choose. */
  play(moves: readonly Move[]) { this.queue.push(...moves); this.hold = true; }
  get busy() { return this.queue.length > 0 || this.limbs.some(limb => limb.keys.length > 0); }
  private attend(x: number, z: number, seconds: number, ms: number, lean = 0) { this.want = { p: [x * (.36 + lean * .4), .72 - lean * .29, .56 + z * .3 - lean * (.26 - z * .7)], look: [x, 0, z], until: seconds + ms / 1000 }; }
  private plan(move: Move, wires: readonly CarWire[], seconds: number) {
    if (move.kind === 'rest') { this.restUntil = seconds + move.ms / 1000; return; }
    if (move.kind === 'peer') { this.attend(move.x, move.z, seconds, move.ms ?? 1700, 1); this.restUntil = seconds + (move.ms ?? 1700) / 1000; return; }
    if (move.kind === 'slam') {
      const { x, z } = move, limb = this.limbs[x < 0 ? 0 : 1];
      // Up over the spot, a beat to let the shadow land first, then down flat and fast.
      limb.keys.push({ ms: 400, to: [x, .31, z + .02] }, { ms: 160, to: [x, .315, z + .02] }, { ms: 120, to: [x, .028, z] }, { ms: 240, to: [x, .03, z] }, { ms: 340, to: [x * .9, .2, z + .07] });
      this.attend(x, z, seconds, 1250); return;
    }
    if (move.kind === 'swat') {
      const { ax, az, bx, bz } = move, limb = this.limbs[(ax + bx) / 2 < 0 ? 0 : 1], ms = Math.max(130, Math.hypot(bx - ax, bz - az) / 1.7 * 1000);
      // Lowered edge-on (a closed hand coming down slowly is no slam), then opened into the sweep.
      limb.keys.push({ ms: 540, to: [ax, .06, az], open: false }, { ms: 100, to: [ax, .055, az], open: false }, { ms, to: [bx, .05, bz] }, { ms: 340, to: [bx * .8, .22, bz * .8 + .08] });
      this.attend((ax + bx) / 2, (az + bz) / 2, seconds, 1300); return;
    }
    const car = wires[move.car]; if (!car) return;
    const [vx, vz] = this.speed[move.car] ?? [0, 0], x = clamp(car[0] / 1000 + vx * .6, -W / 2, W / 2), z = clamp(car[1] / 1000 + vz * .6, -D / 2, D / 2), side = x < 0 ? 0 : 1, out = side ? 1 : -1, limb = this.limbs[side];
    if (move.kind !== 'grab') { this.plan(move.kind === 'squash' ? { kind: 'slam', x, z } : sweepThrough(x, z), wires, seconds); return; }
    // A pinch: reach for where the vehicle will be, close, lift it up for a look, then fling it over the edge.
    const carry: Vec3 = [x * .55, .33, z * .4 + .12], swing: Vec3 = [carry[0] + out * .22, .37, carry[2] - .05];
    limb.keys.push({ ms: 430, to: [x, .13, z + .078], open: false }, { ms: 210, to: [x, .056, z + .078], open: false }, { ms: 150, to: [x, .056, z + .078], open: false, pinch: true }, { ms: 480, to: carry, open: false, pinch: true }, { ms: 620, to: [carry[0], .34, carry[2]], open: false, pinch: true },
      { ms: 170, to: swing, open: false, pinch: true, ease: 'in' }, { ms: 230, to: [swing[0] + out * .2, .33, swing[2] - .05], ease: 'out' }, { ms: 360, to: REST[side] });
    this.attend(x, z, seconds, 900); this.want = { ...this.want, until: seconds + 2.3 };
  }
  /** Choose something a person would go for. */
  private choose(view: View, wires: readonly CarWire[]): Move {
    const roll = this.random(), cars = wires.flatMap(([x, z, , , state, flags], index) => state === DRIVE ? [{ index, x: x / 1000 + (this.speed[index]?.[0] ?? 0) * .62, z: z / 1000 + (this.speed[index]?.[1] ?? 0) * .62, cargo: !!(flags & 1) }] : [])
      // The ray stings: leave alone whatever shelters beside it.
      .filter(car => Math.hypot(car.x - RAY.x, car.z - RAY.z) > RAY.keepOut + .09 && Math.abs(car.x) < W / 2 - .01 && Math.abs(car.z) < D / 2 - .01);
    if (!cars.length) return { kind: 'rest', ms: 500 };
    const car = cars.map(item => ({ item, score: (item.cargo ? 1.3 : 0) + this.random() })).sort((a, b) => b.score - a.score)[0].item, miss = () => (this.random() - .5) * .05;
    if (roll < .1) { const stocked = SHOPS.filter((lot, shop) => view.stock[shop] && !view.flat[lot]); if (stocked.length) { const lot = LOTS[stocked[Math.floor(this.random() * stocked.length)]]; return { kind: 'slam', x: lot.x, z: lot.z }; } }
    if (roll < .2) return { kind: 'peer', x: car.x, z: car.z, ms: 1500 };
    if (roll < .38) return { kind: 'grab', car: car.index };
    if (roll < .56) { const swat = sweepThrough(car.x, car.z); if (Math.hypot(swat.ax - RAY.x, swat.az - RAY.z) > RAY.keepOut + .1) return swat; }
    return { kind: 'slam', x: car.x + miss(), z: car.z + miss() };
  }
  /** One frame. Returns both hands and the head (where it is, and the point it looks at), all in the town's space. */
  step(view: View | null, wires: readonly CarWire[], seconds: number, dt: number): { hands: Hands; head: Vec3; look: Vec3 } {
    const live = view?.phase === 'live';
    // Vehicle speeds, to lead a target.
    wires.forEach((car, index) => { const was = this.was[index]; if (was && dt > 0) { const speed = this.speed[index] ?? [0, 0], k = Math.min(1, dt * 6); this.speed[index] = [speed[0] + ((car[0] - was[0]) / 1000 / dt - speed[0]) * k, speed[1] + ((car[1] - was[1]) / 1000 / dt - speed[1]) * k]; } this.was[index] = [car[0], car[1]]; });
    if (!live) { this.queue = []; for (const limb of this.limbs) limb.keys = []; this.idleUntil = seconds + 1.2; }
    // Tickled: whatever the hands were doing, they let go and flail.
    const tickled = !!view?.limp && live;
    if (tickled) { for (const limb of this.limbs) limb.keys = []; this.idleUntil = Math.max(this.idleUntil, seconds + .5); }
    else if (live && !this.limbs.some(limb => limb.keys.length) && seconds >= this.restUntil) {
      const next = this.queue.shift() ?? (this.auto && seconds >= this.idleUntil ? this.choose(view!, wires) : null);
      if (next) { this.plan(next, wires, seconds); this.idleUntil = seconds + 1.5 + this.random() * .9; }
    }
    this.limbs.forEach((limb, side) => {
      const key = limb.keys[0];
      if (key) {
        limb.t += dt * 1000; limb.open = key.open ?? true; limb.pinch = key.pinch ?? false; limb.at = mix(limb.from, key.to, reach(Math.min(1, limb.t / key.ms), key.ease));
        if (limb.t >= key.ms) { limb.t -= key.ms; limb.from = key.to; limb.keys.shift(); if (!limb.keys.length) limb.t = 0; }
      } else {
        // At rest: hovering by the near edge, breathing. Tickled: up and shaking.
        const out = side ? 1 : -1, home: Vec3 = tickled ? [out * (.3 + Math.sin(seconds * 19 + side) * .03), .36 + Math.sin(seconds * 23 + side * 2) * .035, .4] : [REST[side][0] + Math.sin(seconds * .8 + side * 2) * .012, REST[side][1] + Math.sin(seconds * 1.1 + side) * .01, REST[side][2]];
        limb.at = mix(limb.at, home, 1 - Math.exp(-dt / .22)); limb.from = limb.at; limb.open = true; limb.pinch = false;
      }
    });
    // The head: toward whatever the hands are busy with, home again afterwards, never quite still.
    const want = seconds < this.want.until ? this.want : HOME;
    this.head.p = mix(this.head.p, want.p, 1 - Math.exp(-dt / .38)); this.head.look = mix(this.head.look, want.look, 1 - Math.exp(-dt / .26));
    const sway: Vec3 = [Math.sin(seconds * .9) * .014, Math.sin(seconds * 1.3) * .006, Math.sin(seconds * .7) * .01];
    return { hands: this.limbs.map(limb => ({ palm: limb.at, tip: tipOf(limb.at, !limb.open || limb.pinch), open: limb.open && !limb.pinch, pinch: limb.pinch })) as Hands, head: [this.head.p[0] + sway[0], this.head.p[1] + sway[1], this.head.p[2] + sway[2]], look: this.head.look };
  }
}
