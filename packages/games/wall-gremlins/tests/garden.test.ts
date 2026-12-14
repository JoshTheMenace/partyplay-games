import assert from 'node:assert/strict';
import test from 'node:test';
import { SILL, WINDOW_H, WINDOW_W, WINDOWS } from '../src/garden';
import { wallSpot } from '../src/house';
import { HOUSES } from '../src/houses/index';

test('Moonwick windows fit their wall without covering a vent or doorway', () => {
  const house = HOUSES.find(h => h.id === 'moonwick')!;
  const half = WINDOW_W / 2 + .105;
  for (const [id, at] of WINDOWS) {
    const room = house.room[id], w = wallSpot(room, at);
    assert(w.along >= half && w.along + half <= w.length && room.h > SILL + WINDOW_H, `${id} wall ${at}`);
    for (const vent of house.vents.filter(v => v.room === id))
      assert(Math.hypot(w.x - vent.x, w.z - vent.z) > half + .4, `${id} vent ${at}`);
    house.doors.forEach((door, i) => {
      const doorSide = door.a === id ? 'a' : door.b === id ? 'b' : null;
      if (!doorSide) return;
      const frame = house.portals[i][doorSide];
      if (frame.edge === w.edge) assert(Math.abs(frame.along - w.along) > door.w / 2 + .2 + half, `${id} door ${at}`);
    });
  }
});
