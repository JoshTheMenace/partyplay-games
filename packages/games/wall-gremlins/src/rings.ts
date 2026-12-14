import { Vector3, type PerspectiveCamera } from 'three';
import type { House } from './house';

const point = new Vector3(), gap = 46, pad = gap / 2;
type Ring = { node: number; x: number; y: number; floorX: number; floorY: number };

/** Keep the whole row of floor spots in shot, including the ends of the long Playhouse rooms.
 * The camera may slide across the grille and back, but keeps the vent's heading. */
export function projectRings(camera: PerspectiveCamera, house: House, room: string, width: number, height: number, shared: boolean) {
  const rings: Ring[] = [];
  camera.updateMatrixWorld();
  const lens = camera.projectionMatrix.elements, sx = .84 / lens[0], sy = .74 / lens[5];
  let left = -Infinity, right = -Infinity, up = -Infinity, down = -Infinity;
  for (const [node, spot] of house.nodes.entries()) {
    if (spot.room !== room) continue;
    const { x, y, z } = point.set(spot.x, spot.y + .06, spot.z).applyMatrix4(camera.matrixWorldInverse);
    left = Math.max(left, z - x / sx); right = Math.max(right, z + x / sx);
    up = Math.max(up, z + y / sy); down = Math.max(down, z - y / sy);
    rings.push({ node, x: 0, y: 0, floorX: 0, floorY: 0 });
  }
  // Each pair of opposite frustum planes bounds the camera's travel along one axis.
  const back = Math.max(0, (left + right) / 2, (up + down) / 2);
  camera.translateX(sx * Math.max(right - back, Math.min(0, back - left)));
  camera.translateY(sy * Math.max(up - back, Math.min(0, back - down)));
  camera.translateZ(back); camera.updateMatrixWorld();

  // Leave the room name, pack shortcut and short-screen toast clear. Up to four 44px buttons.
  const wide = width >= gap * rings.length, rows = wide ? 1 : Math.ceil(rings.length / 2);
  const top = Math.min(shared ? width < 220 ? 78 : 56 : 32, Math.max(0, height - rows * gap));
  const bottom = Math.max(top + rows * gap, height - (width < 220 ? 62 : height < 160 ? 36 : 8));
  for (const ring of rings) {
    const spot = house.nodes[ring.node];
    point.set(spot.x, spot.y + .06, spot.z).project(camera);
    ring.floorX = (1 + point.x) * width / 2; ring.floorY = (1 - point.y) * height / 2;
    ring.x = Math.max(pad, Math.min(width - pad, ring.floorX));
    ring.y = Math.max(top + pad, Math.min(bottom - pad, ring.floorY));
  }
  // A narrow pane has room for two per row. Split along the room's longer axis
  // first so adjacent spots don't trade sides and cross their lines.
  if (!wide && bottom - top < gap * rings.length) {
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    const across = spread(rings.map(r => r.floorX)) >= spread(rings.map(r => r.floorY));
    rings.sort((a, b) => across ? a.floorX - b.floorX : a.floorY - b.floorY);
    for (let i = 0; i < rings.length; i += 2) {
      const a = rings[i], b = rings[i + 1];
      if (across) {
        a.x = i ? width * .75 : width / 4;
        if (b) { b.x = a.x; a.y = a.floorY < b.floorY ? top + pad : bottom - pad; b.y = top + bottom - a.y; }
      } else {
        a.y = i ? bottom - pad : top + pad;
        if (b) { b.y = a.y; a.x = a.floorX < b.floorX ? width / 4 : width * .75; b.x = width - a.x; }
      }
    }
  } else {
    // Share each displacement, then sweep back from the far edge to stay inside the pane.
    const axis = wide ? 'x' : 'y', cross = wide ? 'y' : 'x';
    rings.sort((a, b) => wide ? a.floorX - b.floorX : a.floorY - b.floorY);
    for (let i = rings.length - 2; i >= 0; i--) {
      const a = rings[i], b = rings[i + 1];
      if (Math.abs(a[cross] - b[cross]) < gap) a[axis] = Math.max((wide ? 0 : top) + pad, Math.min(a[axis], (a[axis] + b[axis] - gap) / 2));
    }
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      for (let j = 0; j < i; j++) if (Math.abs(ring[cross] - rings[j][cross]) < gap) ring[axis] = Math.max(ring[axis], rings[j][axis] + gap);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring[axis] = Math.min(ring[axis], (wide ? width : bottom) - pad);
      for (let j = i + 1; j < rings.length; j++) if (Math.abs(ring[cross] - rings[j][cross]) < gap) ring[axis] = Math.min(ring[axis], rings[j][axis] - gap);
    }
  }
  return rings;
}
