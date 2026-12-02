import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'thin-air', title: 'Thin Air', description: 'One of you wears the glasses and draws a secret word in mid-air. Everyone else races to guess it.',
  assetBase: '/games/thin-air/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['ink', 'roster'] },
  privatePlayerViews: true, supportsSolo: false,
} as const satisfies GameManifest;
