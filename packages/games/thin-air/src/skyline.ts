import { BackSide, CanvasTexture, Mesh, MeshBasicMaterial, SphereGeometry, SRGBColorSpace } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import { showOnlyTo } from '../../../party-xr/src/layers';

/** One continuous night sky below the drawing platform. A single unlit draw, never in the passthrough layer. */
export function skyline(scope: ResourceScope) {
  const page = document.createElement('canvas'), w = page.width = 2048, h = page.height = 1024;
  const g = page.getContext('2d')!;
  let seed = 420;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const gradient = g.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of [[0, '#070819'], [.35, '#0f1030'], [.5, '#141d4a'], [.6, '#2b3173'], [.66, '#8e487f'], [.72, '#16264a'], [1, '#080d28']] as const) gradient.addColorStop(at, color);
  g.fillStyle = gradient; g.fillRect(0, 0, w, h);
  const sine = (x: number, cycles: number) => Math.sin(2 * Math.PI * x * cycles / w);
  // Translucent ribbons of aurora. Both ends of the texture have the same height and colour.
  for (let x = 0; x < w; x += 2) {
    const crest = 501 + 84 * sine(x, 3) + 29 * sine(x, 8), band = g.createLinearGradient(0, crest - 154, 0, crest + 12);
    g.globalAlpha = .14 + .07 * sine(x, 7) + .05 * rand();
    band.addColorStop(0, '#743da000'); band.addColorStop(.53, '#7446bd'); band.addColorStop(.93, '#31d4ed'); band.addColorStop(1, '#31d4ed00');
    g.fillStyle = band; g.fillRect(x, crest - 154, 2, 166);
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 2350; i++) {
    const x = rand() * w, y = 55 + rand() * 589, r = .3 + Math.pow(rand(), 6) * .85;
    g.globalAlpha = .25 + rand() * .54;
    g.fillStyle = i % 4 ? '#b1c8ff' : '#ffe3a2';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    if (i % 39 === 0) { g.fillRect(x - 2, y - .25, 4, .5); g.fillRect(x - .25, y - 2.8, .5, 5.6); }
  }
  g.globalAlpha = 1;
  for (let row = 0; row < 3; row++) {
    const hill = (x: number) => 626 + 17 * row + sine(x, row + 5) * 13 + sine(x, 14 - row) * 8 + sine(x, 26 + row) * 5;
    g.fillStyle = ['#35346e', '#232456', '#131b43'][row];
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, hill(x));
    g.lineTo(w, h); g.fill();
    if (row === 0) continue;
    for (let x = 0; x < w; x += 7 + rand() * 9) {
      const y = hill(x), top = y - 4 - rand() * 12;
      g.fillStyle = row === 1 ? '#232456' : '#131b43';
      g.fillRect(x, top, 9, y - top + 8);
      g.beginPath(); g.moveTo(x - 1, top); g.lineTo(x + 4, top - 4 - rand() * 6); g.lineTo(x + 10, top); g.fill();
      g.fillStyle = rand() > .4 ? '#fdae83' : '#66b6f5';
      for (let wy = top + 2; wy < y; wy += 4) for (let dx = 2; dx <= 6; dx += 4) if (rand() > .45) g.fillRect(x + dx, wy, 1.4, 1.7);
    }
  }
  const map = scope.own(new CanvasTexture(page)); map.colorSpace = SRGBColorSpace;
  const dome = new Mesh(scope.own(new SphereGeometry(32, 48, 28)), scope.own(new MeshBasicMaterial({ map, side: BackSide, depthWrite: false, toneMapped: false, fog: false })));
  dome.renderOrder = -10;
  return showOnlyTo(dome, 'backdrop');
}
