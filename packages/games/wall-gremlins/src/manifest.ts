import { MAX_ROOM_PLAYERS, type GameManifest } from '../../../party-contract/src/index';
/**
 * The wearer (whoever joined as the glasses) plus up to 63 people on phones. The glasses alone are a legal room: computer gremlins fill in.
 * What changes only between turns (who is in which pack, the table, the honours, the owner's numbers) travels when `rev` moves.
 */
export const manifest = {
  contractVersion: '1.0', xrHeadset: true, id: 'wall-gremlins', title: 'Wall Gremlins',
  description: 'One of you wears the glasses all game and hunts three cogs through a house that will not sit still. Everyone else is a gremlin in its walls: setting traps and jump scares, picking pockets and pulling the levers from their phones.',
  assetBase: '/games/wall-gremlins/', modes: ['shared-display'], players: { min: 1, max: MAX_ROOM_PLAYERS },
  orientation: { controller: 'any', personalView: 'any' }, timing: 'realtime', input: ['state', 'action'],
  simulation: { stepHz: 30, snapshotHz: 20, maxCatchUpSteps: 6 }, snapshotCache: { revisionField: 'rev', fields: ['people', 'standings', 'awards', 'tuning'] },
  privatePlayerViews: false, supportsSolo: false,
} as const satisfies GameManifest;
