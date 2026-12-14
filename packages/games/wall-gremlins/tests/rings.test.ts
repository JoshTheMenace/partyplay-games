import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { HOUSES } from '../src/houses/index';
import { projectRings } from '../src/rings';

test('every vent has distinct finger targets on the first frame and as the camera leans towards any wearer', () => {
  for (const [width, height] of [[290, 116], [360, 211], [139, 242], [360, 280], [211, 320], [230, 270]]) {
    const camera = new PerspectiveCamera(70, width / height, .05, 120);
    for (const house of HOUSES) for (const [index, vent] of house.vents.entries()) {
      const room = house.room[vent.room], deep = Math.min(9, Math.max(...room.poly.map(([x, z]) => (x - vent.x) * vent.nx + (z - vent.z) * vent.nz)));
      const nodes = house.nodes.filter(node => node.room === vent.room);
      for (const wearer of [null, ...nodes]) for (const shared of [false, true]) {
        const label = `${house.id} vent ${index}, ${width}×${height}, ${wearer?.id ?? 'empty'}, shared ${shared}`;
        camera.position.set(vent.x + vent.nx * .2, room.y + room.h + 1.3, vent.z + vent.nz * .2);
        const target = new Vector3(vent.x + vent.nx * deep * .46, room.y + .3, vent.z + vent.nz * deep * .46);
        if (wearer) target.lerp(new Vector3(wearer.x, wearer.y + 1, wearer.z), .4);
        camera.lookAt(target);
        const rings = projectRings(camera, house, vent.room, width, height, shared);
        camera.updateMatrixWorld();
        assert.equal(rings.length, nodes.length, label);
        for (const [i, ring] of rings.entries()) {
          const spot = house.nodes[ring.node], drawn = new Vector3(spot.x, spot.y + .06, spot.z).project(camera);
          assert(drawn.z < 1 && Math.abs(drawn.x) < 1 && Math.abs(drawn.y) < 1, label);
          assert.equal(ring.floorX, (drawn.x + 1) * width / 2, label);
          assert.equal(ring.floorY, (1 - drawn.y) * height / 2, label);
          assert(ring.x >= 22 && ring.x <= width - 22 && ring.y >= 22 && ring.y <= height - 22, label);
          if (shared) assert(ring.y - 22 >= (width < 220 ? 78 : 56), label);
          for (const b of rings.slice(i + 1)) assert(Math.max(Math.abs(ring.x - b.x), Math.abs(ring.y - b.y)) >= 44, `${label}: ${spot.id} and ${house.nodes[b.node].id}`);
        }
      }
    }
  }
});
