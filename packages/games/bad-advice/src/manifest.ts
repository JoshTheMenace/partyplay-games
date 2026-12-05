import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'bad-advice', title: 'Bad Advice', description: 'One of you wears the glasses at a mad inventor’s contraption. Everyone else knows which lever to pull and shouts it. One of them is lying.',
  assetBase: '/games/bad-advice/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 30, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['roster'] },
  // Every phone draws the workshop in 3D; the default 20 s is tight for that on a slow phone.
  privatePlayerViews: true, supportsSolo: false, prepareTimeoutMs: 60_000,
} as const satisfies GameManifest;
