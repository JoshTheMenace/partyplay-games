/**
 * Who sees what. The headset and the TV build the same scene; three.js layers decide which camera draws an object.
 * Layer 0 is everyone. Layers 1 and 2 belong to three.js (left and right eye), so the audiences start at 3.
 * This hides pixels only: a secret must also be absent from `publicView` and travel in the headset seat's private view.
 */
import type { Camera, Object3D } from 'three';

export const XR_LAYERS = {
  /** Only the wearer's eyes: the headset, and a stand-in playing its seat. */
  wearer: 3,
  /** Only the TV. */
  room: 4,
  /** A neutral stage where there is no real room to see: the TV, a stand-in, an AR game running in VR. Hidden in see-through AR. */
  backdrop: 5,
  /** Only the TV's outside camera: the wearer's avatar. */
  outside: 6,
} as const;
export type XrAudience = keyof typeof XR_LAYERS;
/** Tag an object and everything under it, after building it: children added later are not tagged. */
export function showOnlyTo<T extends Object3D>(object: T, audience: XrAudience): T { object.traverse(child => child.layers.set(XR_LAYERS[audience])); return object; }
export function setLayer(camera: Camera, audience: XrAudience, on: boolean) { if (on) camera.layers.enable(XR_LAYERS[audience]); else camera.layers.disable(XR_LAYERS[audience]); }
/** The TV's outside view as fractions of the mirror canvas. `mountXrMirror` draws into it; `XrMirrorFrame` draws its border. */
export const XR_INSET = { right: .02, bottom: .035, width: .25, aspect: 4 / 3 } as const;
