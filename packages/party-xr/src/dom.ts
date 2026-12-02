/**
 * The light half for a game's `client.tsx`, which every seat downloads: the pure exports plus the DOM pieces (lobby, the
 * headset's 2D panel, the TV's visor frame). No three.js at run time. Import the 3D half (`client.ts`) only from files a
 * phone never loads, such as a lazily imported scene.
 */
export * from './index';
export * from './react';
export { XR_INSET, XR_LAYERS } from './layers';
export { xrSupport, xrModeFor, type XrSupport, type XrLinkState, type XrStartOptions, type XrFeature } from './session';
