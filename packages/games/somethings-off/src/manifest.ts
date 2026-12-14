import { MAX_ROOM_PLAYERS, type GameManifest } from '../../../party-contract/src/index';

export const MAX_PHONES = MAX_ROOM_PLAYERS - 1;
export const manifest = {
  contractVersion: '1.0', id: 'somethings-off', title: 'Something’s Off',
  description: 'Study a magical cabinet in XR. Phones conspire to change the exhibits, then tempt the detective with rattling decoys. Point and pinch to catch them.',
  assetBase: '/games/somethings-off/', modes: ['shared-display'], players: { min: 1, max: MAX_PHONES + 1 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 15, maxCatchUpSteps: 6 },
  snapshotCache: { revisionField: 'rev', fields: ['roster', 'scene', 'scores', 'reveal'] },
  privatePlayerViews: true, xrHeadset: true, supportsSolo: false, prepareTimeoutMs: 60_000,
} as const satisfies GameManifest;
