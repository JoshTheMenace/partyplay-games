import { CylinderGeometry, Group, Mesh, MeshLambertMaterial, type Scene } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/index';
import { XR_LAYERS, type XrSfx } from '../../../../party-xr/src/client';
import type { View } from '../model';
import { awardFrame, clipFrame, type showMoment } from '../replay';
import { merged, part, type Kit } from './kit';
import { buildWorld } from './world';

type Highlight = Extract<ReturnType<typeof showMoment>, { part: 'clip' | 'award' }>;

/** The show takes place on a dessert stand under the card. The wearer's camera never leaves their head. */
export function buildPlatter(scope: ResourceScope, scene: Scene, kit: Kit, sfx: XrSfx, hud: Group) {
  const scale = .102, mini = buildWorld(scope, scene, kit, { role: 'phone', sfx, miniature: scale });
  mini.avatar!.group.traverse(node => node.layers.set(XR_LAYERS.wearer));
  const root = new Group(), turn = new Group(), dish = new Mesh(merged(scope, [
    part(new CylinderGeometry(.29, .225, .031, 48), '#49204e', 0, -.025),
    part(new CylinderGeometry(.31, .285, .014, 48), '#e04566', 0, -.015),
    part(new CylinderGeometry(.31, .31, .009, 48), '#ffbc42', 0, -.006),
    part(new CylinderGeometry(.297, .297, .005, 48), '#fff3d3', 0, -.003),
  ]), scope.own(new MeshLambertMaterial({ vertexColors: true })));
  hud.add(root); root.add(dish, turn); turn.add(mini.stage); root.visible = false;
  scope.defer(() => root.removeFromParent());
  root.position.y = -.147; root.rotation.x = .18; turn.rotation.y = -1.17;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let last = '';
  return { root, draw(view: View, at: Highlight, now: number, dt: number) {
    const stamp = at.part + at.index + still.matches;
    if (last !== stamp) { mini.reset(); last = stamp; }
    else if (still.matches) return;
    if (at.part === 'clip') {
      const t = still.matches ? at.clip.replay.at - 1 : at.time;
      turn.scale.setScalar(scale); mini.stage.position.z = 1.55; dish.scale.setScalar(1);
      mini.update({ ...clipFrame(view, at.clip, t, at.index + 1), clock: t, dt: dt * at.speed });
    } else {
      const frame = awardFrame(view, still.matches ? 0 : now, at.award.who);
      turn.scale.setScalar(.127); mini.stage.position.z = 0; dish.scale.setScalar(.54);
      frame.view.base.line = frame.view.base.throwers = [];
      mini.update({ ...frame, clock: now, dt, cream: [] });
    }
  } };
}
