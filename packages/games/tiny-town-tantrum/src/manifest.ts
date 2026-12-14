import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'tiny-town-tantrum', title: 'Tiny Town Tantrum', description: 'A giant in XR glasses takes on a fleet of tiny cars. Swat the traffic or race a star battery to the Tickle Ray. Three zaps save the town!',
  assetBase: '/games/tiny-town-tantrum/', modes: ['shared-display'], players: { min: 1, max: 33 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['roster', 'drivers'] },
  // The default 20 s is tight for a 3D scene on a slow phone; the sibling XR games allow 45 to 60.
  xrHeadset: true, privatePlayerViews: false, supportsSolo: false, prepareTimeoutMs: 45_000,
} as const satisfies GameManifest;
