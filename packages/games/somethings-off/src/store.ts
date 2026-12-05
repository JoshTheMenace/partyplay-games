/**
 * What a phone's 3D view and the controls drawn over it share. The view writes where each thing is on screen; the
 * controls write what is selected and how much of the screen they cover. One phone, one page, so a module will do.
 */
import type { XrSfx } from '../../../party-xr/src/sfx';
import { SLOTS } from './model';

export const store = {
  /** The thing tapped, or -1; `swap` while the next tap chooses what it trades places with. */
  selected: -1, swap: false,
  /** The case the camera has moved in on, or -1 for the whole cabinet. */
  zoom: -1,
  /** Where each slot is on the canvas, in CSS pixels from its top left (x, y pairs), and the canvas's size. */
  screen: new Float32Array(SLOTS * 2), width: 0, height: 0,
  /** How much of the canvas the controls cover on each side, in CSS pixels: the camera frames the cabinet in what is left. */
  pad: { top: 0, right: 0, bottom: 0, left: 0 },
  /** The slot the wearer's ray points at and the one their head faces, or -1: the phone sweats when either is its own change. */
  aimed: -1, gazed: -1,
  sfx: null as XrSfx | null,
};
/** The slot nearest a point on the canvas, within `reach` pixels; -1 for none. */
export function slotAt(x: number, y: number, reach = 64): number {
  let best = -1, near = reach;
  for (let slot = 0; slot < SLOTS; slot++) { const far = Math.hypot(store.screen[slot * 2] - x, store.screen[slot * 2 + 1] - y); if (far < near) { near = far; best = slot; } }
  return best;
}
