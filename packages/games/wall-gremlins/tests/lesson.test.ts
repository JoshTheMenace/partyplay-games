import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { HOUSES } from '../src/houses/index';
import { lessonArrow, lessonTarget } from '../src/lesson';

test('lesson points to an available wisp, the glove target, then the unobstructed practice cog in every house', () => {
  for (const house of HOUSES) {
    const room = house.nodes[house.start].room;
    const reach = house.hops(house.start, house.arrange(1).machines, 2, 4).filter(node => house.nodes[node].room === room);
    assert.equal(reach.length, 2);
    const lesson = { vent: house.vents.findIndex(vent => vent.room === room), node: reach[1], trap: 1, doneAt: 0 };
    const [first, second] = reach.map(index => house.nodes[index]), vent = house.vents[lesson.vent], at = new Vector3();
    assert.deepEqual(lessonTarget(at, house, { ...lesson, step: 0 }, reach).toArray(), [first.x, first.y + 1.05, first.z]);
    assert.deepEqual(lessonTarget(at, house, { ...lesson, step: 1 }, []).toArray(), [vent.x + vent.nx * .2, vent.y, vent.z + vent.nz * .2]);
    assert.deepEqual(lessonTarget(at, house, { ...lesson, step: 2 }, []).toArray(), [second.x, second.y + 1.25, second.z]);
  }
});

test('the arrow indicates a turn for a target behind the wearer, and never covers a visible target', () => {
  for (const [wide, tall] of [[.28, .17], [.6, .35], [1.46, .7]]) {
    for (const x of [-3, -.07, 0, .07, 3]) for (const y of [-2, 0, 2]) for (const z of [-1, 0, 1]) {
      const arrow = lessonArrow(new Vector3(x, y, z), wide, tall);
      assert(Math.abs(arrow.x) < wide && Math.abs(arrow.y) < tall);
      if (z >= 0) { assert.equal(arrow.y, 0); assert.equal(Math.sign(arrow.x), x < 0 ? -1 : 1); }
      else {
        const dx = x - arrow.x, dy = y - arrow.y;
        assert(Math.hypot(dx, dy) > .05);
        assert(dx * Math.cos(arrow.angle) + dy * Math.sin(arrow.angle) > 0);
      }
    }
  }
});
