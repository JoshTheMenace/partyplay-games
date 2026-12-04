import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'tiny-town-tantrum', title: 'Tiny Town Tantrum', description: 'One of you wears the glasses and is a giant having a tantrum over a toy town. Everyone else drives for their lives and charges the Tickle Ray to fight back.',
  assetBase: '/games/tiny-town-tantrum/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 30, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['roster', 'drivers'] },
  // The default 20 s is tight for a 3D scene on a slow phone; the sibling XR games allow 45 to 60.
  privatePlayerViews: false, supportsSolo: false, prepareTimeoutMs: 45_000,
} as const satisfies GameManifest;
