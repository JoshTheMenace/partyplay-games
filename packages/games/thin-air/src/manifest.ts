import { MAX_ROOM_PLAYERS, type GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', xrHeadset: true, id: 'thin-air', title: 'Thin Air', description: 'One of you wears the glasses and draws a secret word in mid-air. Everyone else races to type what it is.',
  assetBase: '/games/thin-air/', modes: ['shared-display'], players: { min: 1, max: MAX_ROOM_PLAYERS },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['ink', 'roster', 'gallery', 'tuning'] },
  privatePlayerViews: true, supportsSolo: false,
} as const satisfies GameManifest;
