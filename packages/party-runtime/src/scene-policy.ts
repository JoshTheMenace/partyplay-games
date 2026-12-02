/** Heavy controller scenes are opt-in; late players stay spectators until the next round. `sceneSeat` decides per seat instead of per role. */
export type SceneSeat = { viewRole: 'display' | 'controller'; playerId: string | null; lobbyChoice?: unknown };
export function usesScene(module: { SceneView?: unknown; sceneRoles?: readonly ('display' | 'controller')[]; sceneSeat?(seat: SceneSeat): boolean }, role: 'display' | 'controller', active: boolean, seat?: Omit<SceneSeat, 'viewRole'>) {
  return !!module.SceneView && active && (module.sceneSeat && seat ? module.sceneSeat({ viewRole: role, ...seat }) : (module.sceneRoles ?? ['display']).includes(role));
}
