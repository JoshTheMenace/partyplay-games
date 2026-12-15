import type { GameManifest } from '../../../party-contract/src/index';
export const manifest = {
  contractVersion: '1.0', xrHeadset: true, id: 'teapot-tiptoe', title: 'Teapot Tiptoe', description: 'Hide and seek for XR glasses. One giant hunts through four toy houses. Up to 32 mice disguise themselves, steal crumbs and come back as ghosts.',
  // Whoever joins as the glasses is the giant all game; up to 32 people play on phones (MAX_PEOPLE in server.ts). The glasses alone play against computer mice.
  assetBase: '/games/teapot-tiptoe/', modes: ['shared-display'], players: { min: 1, max: 33 },
  // The phone controller lays itself out for either orientation, and the glasses must never meet a rotate prompt.
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  privatePlayerViews: true, supportsSolo: false, simulation: { stepHz: 30, snapshotHz: 30, maxCatchUpSteps: 4 },
  // Who is playing and the tuning numbers change rarely: they are sent when `rev` changes, not thirty times a second.
  snapshotCache: { revisionField: 'rev', fields: ['cast', 'tune'] },
  // The TV and the glasses build the house and compile its shaders before the common start.
  prepareTimeoutMs: 45_000,
} as const satisfies GameManifest;
