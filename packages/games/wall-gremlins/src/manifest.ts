import type { GameManifest } from '../../../party-contract/src/index';
/** One headset seat (a device) plus up to eight people on phones. The headset alone is a legal room: computer gremlins fill in. */
export const manifest = {
  contractVersion: '1.0', id: 'wall-gremlins', title: 'Wall Gremlins',
  description: 'XR prototype. One of you wears the glasses and hunts for the way out of a maze. Everyone else is a gremlin in the walls, dropping fake walls, slime and jump scares from their phones.',
  assetBase: '/games/wall-gremlins/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, privatePlayerViews: false, supportsSolo: false,
} as const satisfies GameManifest;
