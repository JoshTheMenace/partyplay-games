/**
 * What a phone's 3D view and the controls drawn over it share. The controls write which thing is tapped and how much of
 * the screen they cover; the view frames the workshop in what is left. One phone, one page, so a module will do.
 */
import type { XrSfx } from '../../../party-xr/src/sfx';

export const store = {
  /** The thing tapped for a nudge but not yet sent, or -1. */
  picked: -1,
  /** How much of the canvas the controls cover on each side, in CSS pixels. */
  pad: { top: 0, right: 0, bottom: 0, left: 0 },
  sfx: null as XrSfx | null,
};
