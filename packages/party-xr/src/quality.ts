import type { Quality } from '../../party-3d/src/index';

// The setting belongs to this screen. Fall back to the existing platform preference.
const KEY = 'party.xr.quality';
let temporary: Quality | undefined;
export function xrQuality(): Quality {
  if (temporary) return temporary;
  try { return (localStorage.getItem(KEY) ?? localStorage.getItem('party.sceneQuality')) === 'low' ? 'low' : 'balanced'; }
  catch { return 'balanced'; }
}
export function setXrQuality(quality: Quality) {
  try { localStorage.setItem(KEY, quality); temporary = undefined; }
  catch { temporary = quality; }
}
