/**
 * The wearer's pose: what the headset sends as held input and the TV mirrors. Pure and dependency-free, so server rules,
 * tests and the client share it. Axes are WebXR's: metres, +Y up, −Z forward, right-handed.
 */
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** How the wearer's seat is being played: an immersive session, or an ordinary screen standing in for one. */
export type XrMode = 'vr' | 'ar' | 'standin';
export type XrPose = {
  /** The device is in its session and on someone's head (a stand-in: its page is open and focused). Turns wait for this. */
  worn: boolean;
  mode: XrMode;
  /** Head in the game's mirror frame (its rig or stage, see README). */
  head: { p: Vec3; q: Quat };
  /** Pointing ray in the same frame: the pinching hand when it is tracked, head gaze otherwise. `d` is a unit vector. */
  ray: { o: Vec3; d: Vec3 };
  /** The primary select (pinch, trigger, click or tap) is held now. */
  select: boolean;
  /** Wrapping count of select presses (0–255), so a short pinch survives input coalescing. */
  selects: number;
  /** The tracked hand aiming or pressing. The ray can stay on that hand after release. */
  selectHand?: 'left' | 'right';
  /** Peak head speed over the last quarter second: `turn` in degrees a second, `move` in metres a second. Feeds the flinch meter. */
  jolt: { turn: number; move: number };
  /** Index fingertips, when the device tracks hands. */
  hands?: { left?: Vec3; right?: Vec3 };
  /** Palm centres of the same hands: the honest contact point for a swat or a catch. Present whenever `hands` is. */
  palms?: { left?: Vec3; right?: Vec3 };
  /** The hand is open (fingers extended), measured from the joints. */
  open?: { left?: boolean; right?: boolean };
};

const MODES: readonly XrMode[] = ['vr', 'ar', 'standin'], MM = 1000, UNIT = 10000, LIMIT = 100 * MM;
const mm = (v: Vec3) => v.map(n => Math.round(Math.max(-100, Math.min(100, n)) * MM));
const unit = (v: readonly number[]) => v.map(n => Math.round(Math.max(-1, Math.min(1, n)) * UNIT));

/** Compact wire form: 17 integers, plus 6 per tracked hand (fingertip, palm). Millimetres, 1/10000 for unit components. */
export function packPose(pose: XrPose): number[] {
  const { left, right } = pose.hands ?? {};
  return [
    (pose.worn ? 1 : 0) | (pose.select ? 2 : 0) | MODES.indexOf(pose.mode) << 2 | (left ? 16 : 0) | (right ? 32 : 0) | (pose.selectHand === 'left' ? 64 : pose.selectHand === 'right' ? 128 : 0) | (left && pose.open?.left ? 256 : 0) | (right && pose.open?.right ? 512 : 0), pose.selects & 255,
    ...mm(pose.head.p), ...unit(normalizeQuat(pose.head.q)), ...mm(pose.ray.o), ...unit(normalize(pose.ray.d)),
    Math.round(Math.max(0, Math.min(2000, pose.jolt.turn))), Math.round(Math.max(0, Math.min(20, pose.jolt.move)) * 100),
    ...(left ? [...mm(left), ...mm(pose.palms?.left ?? left)] : []), ...(right ? [...mm(right), ...mm(pose.palms?.right ?? right)] : []),
  ];
}
/** Validates untrusted held input and returns a pose. Throws on anything malformed; use in `rules.parseInput`. */
export function unpackPose(raw: unknown): XrPose {
  if (!Array.isArray(raw) || raw.length < 17 || raw.length > 29 || raw.some(n => !Number.isInteger(n))) throw new Error('Invalid headset pose.');
  const a = raw as number[], flags = a[0], mode = MODES[flags >> 2 & 3], hands = (flags & 16 ? 6 : 0) + (flags & 32 ? 6 : 0);
  if (flags < 0 || flags > 1023 || (flags & 192) === 192 || flags & 256 && !(flags & 16) || flags & 512 && !(flags & 32) || !mode || a.length !== 17 + hands || a[1] < 0 || a[1] > 255 || a[15] < 0 || a[15] > 2000 || a[16] < 0 || a[16] > 2000) throw new Error('Invalid headset pose.');
  const point = (i: number): Vec3 => { const v = a.slice(i, i + 3); if (v.some(n => Math.abs(n) > LIMIT)) throw new Error('Headset pose is out of range.'); return [v[0] / MM, v[1] / MM, v[2] / MM]; };
  const part = (i: number, n: number) => { const v = a.slice(i, i + n); if (v.some(c => Math.abs(c) > UNIT) || v.every(c => c === 0)) throw new Error('Invalid headset rotation.'); return v.map(c => c / UNIT); };
  const pose: XrPose = { worn: !!(flags & 1), select: !!(flags & 2), mode, selects: a[1], head: { p: point(2), q: normalizeQuat(part(5, 4) as Quat) }, ray: { o: point(9), d: normalize(part(12, 3) as Vec3) }, jolt: { turn: a[15], move: a[16] / 100 } };
  if (flags & 192) pose.selectHand = flags & 64 ? 'left' : 'right';
  if (hands) {
    const right = flags & 16 ? 23 : 17;
    pose.hands = { ...(flags & 16 ? { left: point(17) } : {}), ...(flags & 32 ? { right: point(right) } : {}) };
    pose.palms = { ...(flags & 16 ? { left: point(20) } : {}), ...(flags & 32 ? { right: point(right + 3) } : {}) };
    pose.open = { ...(flags & 16 ? { left: !!(flags & 256) } : {}), ...(flags & 32 ? { right: !!(flags & 512) } : {}) };
  }
  return pose;
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export function normalize(v: Vec3): Vec3 { const l = length(v); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, -1]; }
export function normalizeQuat(q: Quat): Quat { const l = Math.hypot(q[0], q[1], q[2], q[3]); return l > 1e-9 ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [0, 0, 0, 1]; }
export function multiplyQuat(a: Quat, b: Quat): Quat {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
/** Rotate a vector by a unit quaternion. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
/** Where a head with this rotation is looking. */
export const forward = (q: Quat): Vec3 => rotate(q, [0, 0, -1]);
/** Heading in radians about +Y: 0 looks down −Z, positive turns left (counter-clockwise from above). */
export const yawOf = (q: Quat) => { const f = forward(q); return Math.atan2(-f[0], -f[2]); };
/** Head rotation from heading and elevation (radians; positive pitch looks up). */
export function quatFromYawPitch(yaw: number, pitch: number): Quat {
  return multiplyQuat([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)]);
}
/** Angle between two rotations, in degrees. */
export function angleBetween(a: Quat, b: Quat) { return 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180 / Math.PI; }

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Shortest-arc blend of two rotations (normalised lerp: exact enough between neighbouring snapshots). */
export function mixQuat(a: Quat, b: Quat, t: number): Quat {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  return normalizeQuat([a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t]);
}
/** Blend two poses for the mirror. Positions and rotations interpolate; flags and counters come from the later pose. */
export function mixPose(a: XrPose, b: XrPose, t: number): XrPose {
  const hand = (key: 'hands' | 'palms', side: 'left' | 'right') => { const from = a[key]?.[side], to = b[key]?.[side]; return to ? { [side]: from ? mix(from, to, t) : to } : {}; };
  return { ...b, head: { p: mix(a.head.p, b.head.p, t), q: mixQuat(a.head.q, b.head.q, t) }, ray: { o: mix(a.ray.o, b.ray.o, t), d: normalize(mix(a.ray.d, b.ray.d, t)) }, ...(b.hands ? { hands: { ...hand('hands', 'left'), ...hand('hands', 'right') } } : {}), ...(b.palms ? { palms: { ...hand('palms', 'left'), ...hand('palms', 'right') } } : {}) };
}
/** A head standing at the origin of its frame, looking forward. Useful as a starting pose and in tests. */
export const restPose = (mode: XrMode = 'standin', height = 1.6): XrPose => ({ worn: false, mode, head: { p: [0, height, 0], q: [0, 0, 0, 1] }, ray: { o: [0, height, 0], d: [0, 0, -1] }, select: false, selects: 0, jolt: { turn: 0, move: 0 } });
