/** The mirror's side of the pose stream: buffer the poses that arrive in snapshots and present them smoothly a moment later. Pure. */
import { SnapshotBuffer } from '../../party-runtime/src/metrics';
import { mixPose, type XrPose } from './pose';

/** Cut rather than fly through the scenery on a blink or a change of tracking space.
 * A 1.5 m step between adjacent samples is larger than a normal head movement. */
export function mirrorCut(a: XrPose | null, b: XrPose) {
  if (!a || a.worn !== b.worn || a.mode !== b.mode) return true;
  const from = a.head.p, to = b.head.p;
  return Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) > 1.5;
}
export class PoseTrack {
  private buffer: SnapshotBuffer<XrPose>;
  private latest: XrPose | null = null;
  /** `delayMs` is the starting presentation delay; it then adapts to the arrival gaps this screen sees (75–150 ms). */
  constructor(delayMs = 100) { this.buffer = new SnapshotBuffer<XrPose>(delayMs, 32, { adaptive: {}, monotonic: true, resetGapMs: 2000 }); }
  /** Push the pose from one snapshot with its server time. `null` (headset gone) clears the track. */
  push(serverTimeMs: number, pose: XrPose | null, arrivalMs?: number) {
    if (!pose) { this.latest = null; this.buffer.clear(); return; }
    if (mirrorCut(this.latest, pose)) this.buffer.clear();
    this.latest = pose; this.buffer.push(serverTimeMs, pose, arrivalMs);
  }
  /** The pose to draw now, on the server clock: interpolated between snapshots, never extrapolated. */
  sample(serverNowMs: number): XrPose | null { return this.latest ? this.buffer.sample(serverNowMs, mixPose) ?? this.latest : null; }
  clear() { this.latest = null; this.buffer.clear(); }
}

/**
 * Server side: where was the head at time t? The pose reaches the server 20 to 150 ms after it was sampled, so a hit that
 * depends on the head (a pie arriving, a beam crossing) should be judged against the pose at that moment, not the newest one.
 * Have the headset stamp each pose (`mountXrHeadset({ clock: props.serverNowMs })` hands the stamp to `onPose`), send the
 * stamp beside the packed pose in held input, and `push` both here from `tick`.
 */
export class PoseHistory {
  private samples: { t: number; pose: XrPose }[] = [];
  constructor(readonly keepMs = 1000, readonly maxLagMs = 300) {}
  /** `sampledAtMs` is the headset's claim, clamped to the last `maxLagMs` before `nowMs` so a wrong clock cannot rewrite the past. */
  push(sampledAtMs: number, pose: XrPose | null, nowMs: number) {
    if (!pose) { this.samples = []; return; }
    const t = Math.min(nowMs, Math.max(nowMs - this.maxLagMs, Number.isFinite(sampledAtMs) ? sampledAtMs : nowMs)), last = this.samples.at(-1);
    if (last && t <= last.t) return;
    this.samples.push({ t, pose }); while (this.samples.length && nowMs - this.samples[0].t > this.keepMs) this.samples.shift();
  }
  /** The pose at `tMs`, interpolated; the nearest end when `tMs` is outside what is remembered; null with no samples. */
  at(tMs: number): XrPose | null {
    const samples = this.samples; if (!samples.length) return null;
    if (tMs <= samples[0].t) return samples[0].pose;
    for (let i = 1; i < samples.length; i++) if (tMs <= samples[i].t) return mixPose(samples[i - 1].pose, samples[i].pose, (tMs - samples[i - 1].t) / (samples[i].t - samples[i - 1].t));
    return samples.at(-1)!.pose;
  }
  /** Time of the newest sample, or null: wait until this passes the moment you want to judge. */
  get latestMs() { return this.samples.at(-1)?.t ?? null; }
}
