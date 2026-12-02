/**
 * The flinch meter: how hard a head jolted after something happened. Pure, so the server scores it and tests replay it.
 * The headset reduces its own samples (display rate, exact timestamps) to a peak-held `jolt` channel in the pose; the
 * server only compares that channel before and after a moment, which survives network jitter and input coalescing.
 */
import { angleBetween, length, sub, type Quat, type Vec3 } from './pose';

export type Jolt = { turn: number; move: number };
/** Headset side. Feed every tracked frame; `jolt` is the peak speed over the last `holdMs`. */
export class HeadMotion {
  private last: { t: number; p: Vec3; q: Quat } | null = null;
  private turn = 0;
  private move = 0;
  private peaks: { t: number; turn: number; move: number }[] = [];
  jolt: Jolt = { turn: 0, move: 0 };
  /** `gapMs`: a pause in tracking longer than this carries no speed. Generous, so a page drawing only a few frames a second still measures. */
  constructor(readonly holdMs = 250, readonly smoothMs = 40, readonly gapMs = 600) {}
  sample(tMs: number, p: Vec3, q: Quat): Jolt {
    const last = this.last, dt = last ? tMs - last.t : 0;
    // A tracking gap or a repeated frame carries no speed.
    if (!last || dt > this.gapMs || dt < 0) { this.turn = this.move = 0; this.last = { t: tMs, p, q }; }
    else if (dt >= 4) {
      const k = 1 - Math.exp(-dt / this.smoothMs);
      this.turn += (angleBetween(last.q, q) / dt * 1000 - this.turn) * k; this.move += (length(sub(p, last.p)) / dt * 1000 - this.move) * k;
      this.last = { t: tMs, p, q };
    }
    this.peaks.push({ t: tMs, turn: this.turn, move: this.move });
    while (this.peaks.length && tMs - this.peaks[0].t > this.holdMs) this.peaks.shift();
    return this.jolt = { turn: Math.max(...this.peaks.map(peak => peak.turn)), move: Math.max(...this.peaks.map(peak => peak.move)) };
  }
  /** A teleport or recentre moves the head without the wearer moving. */
  reset() { this.last = null; this.peaks = []; this.turn = this.move = 0; this.jolt = { turn: 0, move: 0 }; }
}

/** One measured moment: the calm before it and the peak after it. Plain data, safe to keep in game state. */
export type Flinch = { at: number; until: number; base: Jolt; peak: Jolt };
/** Server side. Feed the wearer's jolt every tick, `open` a window when the scare fires, and read `flinchScore` once it has closed. */
export class FlinchMeter {
  private recent: { t: number; jolt: Jolt }[] = [];
  constructor(readonly baselineMs = 600, readonly windowMs = 1600) {}
  feed(nowMs: number, jolt: Jolt | null, open: readonly Flinch[] = []) {
    const value = jolt ?? { turn: 0, move: 0 };
    this.recent.push({ t: nowMs, jolt: value });
    while (this.recent.length && nowMs - this.recent[0].t > this.baselineMs) this.recent.shift();
    for (const flinch of open) if (nowMs <= flinch.until) { flinch.peak.turn = Math.max(flinch.peak.turn, value.turn); flinch.peak.move = Math.max(flinch.peak.move, value.move); }
  }
  /** Start measuring. The baseline is the average of the recent jolt channel, so a wearer already whipping their head earns less. */
  open(nowMs: number): Flinch {
    const n = this.recent.length || 1, base = { turn: this.recent.reduce((sum, item) => sum + item.jolt.turn, 0) / n, move: this.recent.reduce((sum, item) => sum + item.jolt.move, 0) / n };
    return { at: nowMs, until: nowMs + this.windowMs, base, peak: { turn: 0, move: 0 } };
  }
}
/** 0–100. About 60°/s over the baseline scores a third, a proper jump (250°/s, or half a metre a second of recoil) scores 80 and up. */
export function flinchScore(flinch: Pick<Flinch, 'base' | 'peak'>): number {
  const turn = Math.max(0, flinch.peak.turn - Math.max(flinch.base.turn * 1.25, 25)), move = Math.max(0, flinch.peak.move - Math.max(flinch.base.move * 1.25, .12));
  return Math.round(100 * (1 - Math.exp(-1.6 * (turn / 240 + move / .9))));
}
