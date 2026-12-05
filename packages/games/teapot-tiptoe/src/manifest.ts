import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'teapot-tiptoe', title: 'Teapot Tiptoe', description: 'XR hide and seek. One player wears the glasses and searches a whole dollhouse on the floor; everyone else is a mouse on a phone, seen from over its shoulder, disguised as a teapot and tiptoeing for crumbs under a giant.',
  // One seat is the glasses (a device, not a person); up to ten people hide on phones. One seat alone plays against computer mice.
  assetBase: '/games/teapot-tiptoe/', modes: ['shared-display'], players: { min: 1, max: 11 },
  // The phone controller lays itself out for either orientation, and the glasses must never meet a rotate prompt.
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  privatePlayerViews: true, supportsSolo: false, simulation: { stepHz: 30, snapshotHz: 30, maxCatchUpSteps: 4 },
  // The TV and the glasses build the house and compile its shaders before the common start.
  prepareTimeoutMs: 45_000,
} as const satisfies GameManifest;
