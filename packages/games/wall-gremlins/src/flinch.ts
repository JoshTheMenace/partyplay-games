/**
 * The flinch meter, retuned for this game. The shared meter in party-xr compares peak head speed before and after a scare,
 * which scores an ordinary quick look round as highly as a jump. This one asks what kind of movement it was:
 *
 * - a startle tips the head (it jerks back or ducks) and moves it bodily; looking round is mostly a turn about the neck;
 * - a head that only turns still moves its eyes, about eleven centimetres from the pivot, so that much speed is discounted;
 * - nothing in the first 120 ms can be a reaction, and whatever the head was already doing is the baseline.
 *
 * Pure, so the server scores it and the tests replay recorded shapes. The floors and the sensitivity are tuning: the defaults
 * are reasoned, and `calibrated` sets them from a minute with a real person (see the README).
 */
import type { XrPose } from '../../../party-xr/src/index';
import { DEFAULT_TUNING, cleanTuning, type Tuning } from './tuning';

export type HeadSample = { t: number; yaw: number; pitch: number; roll: number; /** The headset's own peak-held speeds: degrees and metres a second. */ turn: number; move: number };
export const FLINCH = { fromMs: 120, toMs: 1100, baselineMs: 600, keepMs: 2600, spanMs: 90, neck: .11 } as const;
const DEG = 180 / Math.PI, clamp = (value: number) => Math.max(-1, Math.min(1, value)), wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export function headSample(t: number, pose: Pick<XrPose, 'head' | 'jolt'>): HeadSample {
  const [x, y, z, w] = pose.head.q;
  return { t, yaw: Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)), pitch: Math.asin(clamp(-2 * (y * z - w * x))), roll: Math.asin(clamp(2 * (x * y + w * z))), turn: pose.jolt.turn, move: pose.jolt.move };
}
/** Keep the last few seconds of the wearer's head. */
export function remember(samples: HeadSample[], sample: HeadSample) { samples.push(sample); while (samples.length && sample.t - samples[0].t > FLINCH.keepMs) samples.shift(); }
function rates(samples: readonly HeadSample[], from: number, to: number) {
  let yaw = 0, tilt = 0, recoil = 0, yawSum = 0, tiltSum = 0, recoilSum = 0, count = 0;
  for (let i = 1; i < samples.length; i++) {
    const b = samples[i]; if (b.t <= from || b.t > to) continue;
    // Rates over about a tenth of a second, so coalesced input (two ticks, one pose) does not read as a spike.
    let j = i - 1; while (j > 0 && b.t - samples[j].t < FLINCH.spanMs) j--;
    const a = samples[j], dt = (b.t - a.t) / 1000; if (dt <= 0 || dt > .4) continue;
    const yawRate = Math.abs(wrap(b.yaw - a.yaw)) * Math.cos(b.pitch) / dt * DEG, tiltRate = Math.hypot(b.pitch - a.pitch, wrap(b.roll - a.roll)) / dt * DEG, moved = Math.max(0, b.move - b.turn / DEG * FLINCH.neck);
    yaw = Math.max(yaw, yawRate); tilt = Math.max(tilt, tiltRate); recoil = Math.max(recoil, moved); yawSum += yawRate; tiltSum += tiltRate; recoilSum += moved; count++;
  }
  const n = count || 1; return { yaw, tilt, recoil, meanYaw: yawSum / n, meanTilt: tiltSum / n, meanRecoil: recoilSum / n };
}
type Floors = Pick<Tuning, 'tilt' | 'recoil' | 'yaw' | 'gain'>;
/** How far each kind of movement went past what the head was already doing and past its floor, in the meter's own units. */
function excess(samples: readonly HeadSample[], atMs: number, tuning: Floors) {
  const before = rates(samples, atMs - FLINCH.baselineMs, atMs), after = rates(samples, atMs + FLINCH.fromMs, atMs + FLINCH.toMs);
  return Math.max(0, after.tilt - Math.max(before.meanTilt * 1.25, tuning.tilt)) / 200 + Math.max(0, after.recoil - Math.max(before.meanRecoil * 1.25, tuning.recoil / 100)) / .6 + Math.max(0, after.yaw - Math.max(before.meanYaw * 1.25, tuning.yaw)) / 1000;
}
/**
 * 0–100 for the scare that fired at `atMs`. With the default tuning a still head scores 0; a brisk look round (250°/s of
 * turn) about 12; a twitch (60°/s of tilt, 0.15 m/s of recoil) about a third; a proper jump (220°/s of tilt, half a metre a
 * second) 90.
 */
export const flinchScore = (samples: readonly HeadSample[], atMs: number, tuning: Floors = DEFAULT_TUNING): number => Math.round(100 * (1 - Math.exp(-1.3 * tuning.gain / 100 * excess(samples, atMs, tuning))));
/** The fastest the head tipped, moved and turned in a stretch of time: what calibration measures. */
export function headPeaks(samples: readonly HeadSample[], from: number, to: number) { const found = rates(samples, from, to); return { tilt: found.tilt, recoil: found.recoil, yaw: found.yaw }; }
export type HeadPeaks = ReturnType<typeof headPeaks>;
/**
 * Tuning from a minute with a real person: `look` is how fast their head went while calmly looking about, `jumps` are the
 * moments they were asked to flinch. Looking about should score nothing, and their middling jump should score 75. A lively
 * head raises the floors; a still one never lowers them below the defaults (standing still for ten seconds is not a licence
 * to score every breath), so a meter that reads low is put right by the sensitivity alone.
 */
export function calibrated(samples: readonly HeadSample[], look: HeadPeaks, jumps: readonly number[]): Pick<Tuning, 'tilt' | 'recoil' | 'yaw' | 'gain'> {
  const floors = { ...DEFAULT_TUNING, ...cleanTuning({ tilt: Math.max(DEFAULT_TUNING.tilt, look.tilt * 1.15), recoil: Math.max(DEFAULT_TUNING.recoil, look.recoil * 115), yaw: Math.max(DEFAULT_TUNING.yaw, look.yaw * 1.1) }) };
  const sizes = jumps.map(at => excess(samples, at, floors)).sort((a, b) => a - b), middle = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const { tilt, recoil, yaw, gain } = { ...floors, ...cleanTuning({ gain: middle > .05 ? -Math.log(.25) / 1.3 / middle * 100 : DEFAULT_TUNING.gain }) };
  return { tilt, recoil, yaw, gain };
}
export const flinchWord = (score: number) => score >= 80 ? 'JUMPED A MILE' : score >= 55 ? 'GOT THEM' : score >= 30 ? 'A TWITCH' : score >= 12 ? 'BARELY BLINKED' : 'NERVES OF STEEL';
