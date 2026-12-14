import { BackSide, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { showOnlyTo } from '../../../party-xr/src/layers';

export const DUSK = '#15143d';
function fabric(scope: ResourceScope, width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d')!);
  const map = scope.own(new CanvasTexture(canvas));
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  return scope.own(new MeshBasicMaterial({ map, toneMapped: false, fog: false }));
}

/** One continuous painted panorama. The wire meets itself at the join. */
export function rooftops(scope: ResourceScope) {
  const sky = fabric(scope, 2048, 512, c => {
    let seed = 127;
    const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const dusk = c.createLinearGradient(0, 0, 0, 430);
    [DUSK, '#212055', '#4b3880', '#af5783', '#ff9778'].forEach((color, i) => dusk.addColorStop(i / 4, color));
    c.fillStyle = dusk; c.fillRect(0, 0, 2048, 512);
    for (let i = 0; i < 390; i++) {
      const x = roll() * 2048, y = roll() * 330, r = roll() * 1.5 + .4;
      c.fillStyle = i % 3 ? '#ffefc990' : '#fbc2bf80';
      c.fillRect(x, y, r, r);
      if (i % 15 === 0) { c.fillRect(x - 3, y, 7, 1); c.fillRect(x, y - 5, 1, 11); }
    }
    for (let i = 0; i < 44; i++) {
      const x = roll() * 2048, y = 260 + roll() * 100;
      c.fillStyle = '#ffc7b31a'; c.beginPath(); c.ellipse(x, y, 30 + roll() * 100, 4 + roll() * 8, 0, 0, 2 * Math.PI); c.fill();
    }
    for (const [layer, tint] of ['#704273', '#3d3365', '#282452'].entries()) {
      for (let x = -24; x < 2048;) {
        const w = 34 + Math.floor(roll() * 46), y = 355 + layer * 34 - roll() * 48;
        c.fillStyle = tint; c.fillRect(x, y, w, 512 - y);
        c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x + w * .5, y - 12 - roll() * 20); c.lineTo(x + w + 3, y); c.closePath(); c.fill();
        c.fillRect(x + 5, y - 24, 8, 24); c.fillRect(x + 3, y - 26, 12, 4);
        c.fillStyle = layer === 1 ? '#ffbf77' : '#f68779ad';
        for (let u = 5; u < w - 7; u += 13) for (let v = 5; v < 60; v += 17) if (roll() < .26) c.fillRect(x + u, y + v, 5, 9);
        x += w;
      }
    }
    const wire = (x: number) => 176 - 45 * Math.cos(x * Math.PI / 256);
    c.strokeStyle = '#312254'; c.lineWidth = 3; c.beginPath();
    for (let x = 0; x <= 2048; x += 2) c.lineTo(x, wire(x));
    c.stroke();
    for (let x = 32; x < 2048; x += 64) {
      const y = wire(x) + 10;
      c.fillStyle = '#312254'; c.fillRect(x - 3, y - 10, 6, 8);
      const aura = c.createRadialGradient(x, y, 0, x, y, 31);
      aura.addColorStop(0, '#ffb14bdd'); aura.addColorStop(1, '#ff986b00');
      c.fillStyle = aura; c.fillRect(x - 31, y - 31, 62, 62);
      c.fillStyle = '#ffe4a0'; c.beginPath(); c.arc(x, y, 5, 0, 2 * Math.PI); c.fill();
    }
  });
  sky.side = BackSide;
  const panorama = new Mesh(scope.own(new CylinderGeometry(10, 10, 16, 48, 1, true)), sky);
  panorama.position.y = 4;
  return panorama;
}

/** A velvet tablecloth under the board. See-through glasses keep the real table. */
export function nightStage(scope: ResourceScope, phone = false) {
  const width = phone ? 512 : 1024, size = phone ? 8 : 21;
  const cloth = fabric(scope, width, width, c => {
    c.scale(width / 1024, width / 1024);
    c.translate(512, 512);
    const gradient = c.createRadialGradient(0, 0, 24, 0, 0, 512);
    gradient.addColorStop(0, '#79466e'); gradient.addColorStop(.4, '#463366'); gradient.addColorStop(1, '#211d4c');
    c.fillStyle = gradient; c.fillRect(-512, -512, 1024, 1024);
    c.rotate(Math.PI / 4);
    for (let x = -720; x <= 720; x += 24) for (let y = -720; y <= 720; y += 24) {
      c.fillStyle = '#a978b524'; c.fillRect(x, y, 1, 24); c.fillRect(x, y, 24, 1);
      c.fillStyle = '#efae8673'; c.fillRect(x - 1, y - 1, 3, 3);
    }
    c.strokeStyle = '#e5a678ab';
    for (const radius of [108, 112, 124, 129, 332, 337]) {
      c.lineWidth = radius === 129 ? 2 : 1;
      c.beginPath(); c.arc(0, 0, radius, 0, 2 * Math.PI); c.stroke();
    }
    for (let i = 0; i < 48; i++) {
      c.rotate(Math.PI / 24); c.beginPath(); c.moveTo(0, 112); c.lineTo(3, 118); c.lineTo(0, 124); c.lineTo(-3, 118); c.closePath(); c.stroke();
    }
  });
  const floor = new Mesh(scope.own(new PlaneGeometry(size, size)), cloth);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.045;
  const stage = new Group(); stage.add(rooftops(scope), floor);
  return phone ? stage : showOnlyTo(stage, 'backdrop');
}
