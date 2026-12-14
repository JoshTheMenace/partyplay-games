import type { Vector3 } from 'three';
import type { House } from './house';
import type { Lesson } from './model';

/** Point out a reachable wisp, then the straw gremlin, then the practice cog. */
export function lessonTarget(out: Vector3, house: House, lesson: Lesson, reach: readonly number[]) {
  if (lesson.step === 1) {
    const vent = house.vents[lesson.vent];
    return out.set(vent.x + vent.nx * .2, vent.y, vent.z + vent.nz * .2);
  }
  const spot = house.nodes[lesson.step === 0 ? reach[0] : lesson.node];
  return spot && out.set(spot.x, spot.y + (lesson.step === 0 ? 1.05 : 1.25), spot.z);
}

/** In camera space. An arrow sits beside a visible target or at the lens edge when
 * the wearer must turn. Behind, always cue a lateral turn even for a low target. */
export function lessonArrow(at: Vector3, wide: number, tall: number) {
  const w = wide * .8, h = tall * .78;
  if (at.z >= 0) return { x: at.x < 0 ? -w : w, y: 0, angle: at.x < 0 ? Math.PI : 0 };
  const x = at.x / -at.z, y = at.y / -at.z, over = Math.max(Math.abs(x) / w, Math.abs(y) / h);
  if (over > 1) return { x: x / over, y: y / over, angle: Math.atan2(y, x) };
  const left = x < -w * .5;
  return { x: x + (left ? 1 : -1) * Math.min(.17, w / 2), y, angle: left ? Math.PI : 0 };
}
