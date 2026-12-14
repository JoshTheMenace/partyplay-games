import { MAX_ROOM_PLAYERS, type GameManifest } from '../../../party-contract/src/index';

export const MAX_PHONES = MAX_ROOM_PLAYERS - 1;
export const manifest = {
  contractVersion: '1.0', id: 'bad-advice', title: 'Bad Advice', description: 'Point, pinch and trust the wrong friends. Solve a mad inventor’s machines, plant flags from your phone and catch the liars.',
  assetBase: '/games/bad-advice/', modes: ['shared-display'], players: { min: 1, max: MAX_ROOM_PLAYERS },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'], xrHeadset: true,
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['roster', 'advisers', 'crew'] },
  privatePlayerViews: true, supportsSolo: false, prepareTimeoutMs: 40_000,
} as const satisfies GameManifest;
