import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'somethings-off', title: 'Something’s Off', description: 'One of you wears the glasses and memorises a cabinet of curiosities. The lights go out, everyone else secretly changes one thing each, and the hunt is on.',
  assetBase: '/games/somethings-off/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 30, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['roster'] },
  // Every phone draws the cabinet in 3D; the default 20 s is tight for that on a slow phone.
  privatePlayerViews: true, supportsSolo: false, prepareTimeoutMs: 60_000,
} as const satisfies GameManifest;
