import type { GameManifest } from '../../../party-contract/src/index';
/** One headset seat (a device) plus up to eight people on phones. The headset alone is a legal room: computer gremlins fill in. */
export const manifest = {
  contractVersion: '1.0', id: 'wall-gremlins', title: 'Wall Gremlins',
  description: 'XR prototype. One of you wears the glasses and explores a crooked old house, hunting three cogs to open its Great Door. Everyone else is a gremlin in its walls: watching through the vents, setting traps and jump scares, and moving the house about from their phones.',
  assetBase: '/games/wall-gremlins/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, privatePlayerViews: false, supportsSolo: false,
} as const satisfies GameManifest;
