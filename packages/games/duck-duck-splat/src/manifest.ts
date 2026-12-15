import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', xrHeadset: true, id: 'duck-duck-splat', title: 'Duck Duck Splat',
  description: 'A food fight you dodge for real. One of you wears the glasses and ducks, swats and wipes; everyone else is a chef flinging dinner from a phone. Three kitchens, one very big cake.',
  // Whoever joins as the glasses wears them all game; up to thirty-two more people hold phones. Alone, computer chefs fill in.
  assetBase: '/games/duck-duck-splat/', modes: ['shared-display'], players: { min: 1, max: 33 },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  privatePlayerViews: false, supportsSolo: false,
  // The head is relayed at the held-input rate (40 Hz); 60 Hz steps keep a flight's sweep to a few centimetres.
  simulation: { stepHz: 60, snapshotHz: 30, maxCatchUpSteps: 6 },
  // The roster, who is at the counter, the tuning table and the clips change a few times a turn, not thirty times a second.
  snapshotCache: { revisionField: 'rev', fields: ['base'] },
  // The glasses compile the scene twice (once per eye) and a software-rendered stand-in is slow to warm up.
  prepareTimeoutMs: 60_000,
} as const satisfies GameManifest;
export default manifest;
