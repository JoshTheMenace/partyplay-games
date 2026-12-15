/** The same round brush drives the visible stroke and the wipe meter. Work stays constant even on a large screen. */
import type { KitchenId } from './model';

export type Dab = { x: number; y: number; id: number };
const GRID = 20, NEEDED = Math.round(GRID * GRID * .55);

export function wipeStroke(paint: CanvasRenderingContext2D, clean: Set<number>, a: Dab, b: Dab) {
  const { width, height } = paint.canvas, r = Math.min(width, height) * .15;
  paint.globalCompositeOperation = 'destination-out';
  const dx = b.x - a.x, dy = b.y - a.y, square = dx * dx + dy * dy;
  paint.beginPath();
  if (square) {
    paint.lineWidth = r * 2; paint.lineCap = 'round';
    paint.moveTo(a.x, a.y); paint.lineTo(b.x, b.y); paint.stroke();
  } else {
    // A zero-length stroke paints nothing in some browsers. A tap still needs a visible mark.
    paint.fillStyle = '#fff'; paint.arc(a.x, a.y, r, 0, Math.PI * 2); paint.fill();
  }
  // Distance to the segment, including both caps. Sparse touch events still cut a continuous path.
  for (let i = 0; i < GRID * GRID; i++) {
    const x = (i % GRID + .5) * width / GRID - a.x, y = (Math.floor(i / GRID) + .5) * height / GRID - a.y;
    const t = square ? Math.max(0, Math.min(1, (x * dx + y * dy) / square)) : 0;
    if ((x - t * dx) ** 2 + (y - t * dy) ** 2 <= r * r) clean.add(i);
  }
  return Math.min(100, Math.floor(clean.size * 100 / NEEDED));
}

/** Paint once per splat. Each kitchen has its own sauce, garnish and highlights. */
export function frost(ctx: CanvasRenderingContext2D, kitchen: KitchenId) {
  const { width: w, height: h } = ctx.canvas, size = Math.min(w, h);
  const noodle = kitchen === 'noodle', jam = kitchen === 'parlour';
  const syrup = noodle ? '#ea522c' : jam ? '#ee3162' : '#783223', shine = noodle ? '#ffb332' : jam ? '#ff83ba' : '#c16a42';
  const toppings = noodle ? ['#4a8f4b', '#92be39', '#e63321', '#ffa033'] : ['#ee3567', '#ffb515', '#9051d8', '#03c6c4'];
  let seed = 738;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  ctx.fillStyle = '#ffefce'; ctx.fillRect(0, 0, w, h);
  // Overlapping swirls of whipped cream with a warm shadow.
  for (let i = 0; i < 44; i++) {
    const x = rand() * w, y = rand() * h, r = size * (.06 + rand() * .24);
    const puff = ctx.createRadialGradient(x - r * .27, y - r * .3, 0, x, y, r);
    puff.addColorStop(0, '#fffefa'); puff.addColorStop(.83, '#ffefce'); puff.addColorStop(1, '#edbd86');
    ctx.fillStyle = puff; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 72; i++) {
    const x = rand() * w, y = rand() * h, angle = 6.28 * rand(), r = size * (.01 + .01 * rand()), dx = Math.cos(angle) * r, dy = Math.sin(angle) * r;
    ctx.lineWidth = size * .014;
    for (const drop of [1, 0]) {
      ctx.strokeStyle = drop ? '#6436204d' : toppings[i % 4];
      const z = y + drop * size * .006;
      ctx.beginPath(); ctx.moveTo(x - dx, z - dy); ctx.lineTo(x + dx, z + dy); ctx.stroke();
    }
  }
  for (let i = 0; i < 23; i++) {
    const x = w * i / 22, y = size * (.08 + rand() * .11 + (i % 5 === 2 ? rand() * .21 : 0));
    ctx.lineWidth = w / 16; ctx.strokeStyle = syrup;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
    ctx.lineWidth = w * .009; ctx.strokeStyle = shine;
    ctx.beginPath(); ctx.moveTo(x - w * .013, y - size * .025); ctx.lineTo(x - w * .013, y); ctx.stroke();
  }
}
