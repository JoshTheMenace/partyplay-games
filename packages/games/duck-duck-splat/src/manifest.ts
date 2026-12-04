import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', id: 'duck-duck-splat', title: 'Duck Duck Splat',
  description: 'XR prototype. One of you wears the glasses and dodges for real; everyone else is a chef throwing food from their phone. Swat it back, wipe the cream off, punch the big cake away.',
  // One seat is the glasses (a device, not a person); one to eight people hold phones. Alone, computer chefs fill in.
  assetBase: '/games/duck-duck-splat/', modes: ['shared-display'], players: { min: 1, max: 9 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  privatePlayerViews: false, supportsSolo: false,
  // The head is relayed at the held-input rate (40 Hz); 60 Hz steps keep a flight's sweep to a few centimetres.
  simulation: { stepHz: 60, snapshotHz: 30, maxCatchUpSteps: 6 },
  // The roster and who stands where change once a turn, not thirty times a second.
  snapshotCache: { revisionField: 'rev', fields: ['base'] },
  // The glasses compile the scene twice (once per eye) and a software-rendered stand-in is slow to warm up.
  prepareTimeoutMs: 60_000,
} as const satisfies GameManifest;
export default manifest;
