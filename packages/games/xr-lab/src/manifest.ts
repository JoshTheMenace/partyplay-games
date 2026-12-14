import type { GameManifest } from '../../../party-contract/src/index';
/** Development fixture for party-xr: the smallest AR game. Registered only in QA builds, like Scene Lab. */
export const manifest = {
  contractVersion: '1.0', xrHeadset: true, id: 'xr-lab', title: 'XR Lab', description: 'Development fixture: one headset pops balloons on an AR stage while phones blow up more.',
  assetBase: '/games/xr-lab/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 30, maxCatchUpSteps: 6 }, privatePlayerViews: true, supportsSolo: false,
} as const satisfies GameManifest;
