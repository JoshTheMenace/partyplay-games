/** Every sound is synthesised at run time from oscillators and filtered noise (party-xr's XrSfx). No files, no music. */
import { rotate, sub, type Vec3 } from '../../../party-xr/src/pose';
import type { SfxRecipe } from '../../../party-xr/src/sfx';
import type { Fx, Head } from './model';

export const RECIPES: Record<string, SfxRecipe> = {
  squeak: (s, { pan, gain }) => { s.tone({ from: 2200, to: 3300, ms: 80, gain: .24 * gain, pan }); s.tone({ from: 2700, to: 3900, ms: 110, at: 120, gain: .22 * gain, pan }); },
  spot: (s, { pan, gain }) => { s.tone({ type: 'square', from: 740, to: 1110, ms: 110, gain: .16 * gain, pan }); s.tone({ type: 'square', from: 1110, to: 1660, ms: 220, at: 100, gain: .16 * gain, pan }); s.noise({ ms: 120, from: 3000, to: 6000, gain: .1 * gain, pan }); },
  catch: (s, { pan, gain }) => { [660, 880, 1100, 1320, 1760].forEach((note, i) => s.tone({ type: 'triangle', from: note, ms: 220, at: i * 80, gain: .22 * gain, pan })); s.noise({ ms: 420, at: 320, from: 5000, to: 9000, filter: 'highpass', gain: .08 * gain, pan }); },
  miss: (s, { pan, gain }) => { s.tone({ from: 330, to: 95, ms: 380, gain: .3 * gain, pan }); s.tone({ type: 'triangle', from: 180, to: 240, ms: 160, at: 200, gain: .16 * gain, pan }); },
  rattle: (s, { pan, gain }) => { for (let i = 0; i < 4; i++) s.noise({ ms: 60, at: i * 70, from: 500 + i * 120, to: 300, gain: .22 * gain, pan }); },
  door: (s, { pan, gain }) => { s.tone({ type: 'sawtooth', from: 190, to: 320, ms: 260, gain: .09 * gain, pan }); s.noise({ ms: 70, at: 250, from: 900, to: 300, gain: .2 * gain, pan }); },
  prank: (s, { pan, gain }) => [988, 1319, 988, 1319].forEach((note, i) => s.tone({ type: 'square', from: note, ms: 90, at: i * 100, gain: .13 * gain, pan })),
  home: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 520, to: 880, ms: 120, gain: .16 * gain, pan }); s.tone({ type: 'triangle', from: 880, to: 1320, ms: 140, at: 110, gain: .14 * gain, pan }); },
  bell: (s, { gain }) => { s.tone({ from: 1568, ms: 900, gain: .22 * gain }); s.tone({ from: 2093, ms: 700, gain: .14 * gain }); s.tone({ from: 3136, ms: 400, gain: .06 * gain }); },
  tick: (s, { gain }) => s.tone({ type: 'square', from: 1050, ms: 40, gain: .1 * gain }),
  over: (s, { gain }) => [784, 659, 523].forEach((note, i) => s.tone({ type: 'triangle', from: note, ms: 300, at: i * 160, gain: .2 * gain })),
};
const NAMES: Partial<Record<Fx['t'], string>> = { squeak: 'squeak', spot: 'spot', catch: 'catch', miss: 'miss', rattle: 'rattle', door: 'door', prank: 'prank', home: 'home', hunt: 'bell', over: 'over' };
/** The recipe for an event and where it is, left to right, for a listener with this head. */
export function cue(fx: Fx, head: Head | null): { name: string; pan: number } | null {
  const name = NAMES[fx.t]; if (!name) return null;
  if (!head || fx.t === 'hunt' || fx.t === 'over') return { name, pan: 0 };
  const to = sub([fx.x, 0, fx.z], head.p), right = rotate(head.q, [1, 0, 0] as Vec3), flat = Math.hypot(to[0], to[2]) || 1;
  return { name, pan: Math.max(-1, Math.min(1, (to[0] * right[0] + to[2] * right[2]) / flat)) };
}
