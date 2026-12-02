/** The hider's map: the parlour from above, north up, painted on a 2D canvas. Phones never load three.js. */
import { CRUMB, FLOOR, FURNITURE, GAZE, HALF, HOLES, RUG, TALL, TONES, gazeFootprint, inSight, type Head, type MouseView, type PropView } from './model';

export type MapScene = {
  /** The seeker's head during the hunt, or null: no gaze and no shadows are drawn. */
  head: Head | null;
  props: readonly PropView[]; mice: readonly MouseView[]; crumbs: readonly { x: number; z: number }[];
  /** Slot of this phone's own mouse (−1 for none) and each slot's colour. */
  me: number; colors: readonly string[]; watched: boolean; nowMs: number;
};
const EDGE = .05, SPAN = (HALF + EDGE) * 2, CELLS = 30, INK = '#0b1030', CREAM = '#fff6e5';
let shade: HTMLCanvasElement | null = null;
/** Where the seeker cannot see: one translucent cell per patch of hidden floor, scaled up soft. */
function shadows(head: Head) {
  shade ??= Object.assign(document.createElement('canvas'), { width: CELLS, height: CELLS });
  const context = shade.getContext('2d')!, image = context.createImageData(CELLS, CELLS), cell = HALF * 2 / CELLS;
  for (let i = 0; i < CELLS * CELLS; i++) if (!inSight(head.p, -HALF + (i % CELLS + .5) * cell, -HALF + (Math.floor(i / CELLS) + .5) * cell, TALL.mouse)) image.data.set([11, 16, 48, 150], i * 4);
  context.putImageData(image, 0, 0); return shade;
}
/** Text centred on a spot given in metres, set in whole screen pixels and upright: a canvas font sized in fractions of a pixel under a scale keeps the browser's font loader busy. */
function label(c: CanvasRenderingContext2D, text: string, x: number, z: number, size: number, color: string) {
  const at = new DOMPoint(x, z).matrixTransform(c.getTransform());
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.font = `900 ${Math.round(size * c.canvas.width / SPAN)}px Nunito, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(text, at.x, at.y); c.restore();
}
/** A prop from above, about 7 cm across, drawn around the origin in metres. */
function prop(c: CanvasRenderingContext2D, kind: number) {
  c.lineWidth = .006; c.strokeStyle = INK;
  if (kind === 0) {
    // Teapot: round body, spout, handle, lid.
    c.fillStyle = CREAM; c.beginPath(); c.moveTo(.026, -.008); c.lineTo(.05, -.004); c.lineTo(.05, .006); c.lineTo(.026, .01); c.fill(); c.stroke();
    c.beginPath(); c.arc(-.03, 0, .014, Math.PI * .5, Math.PI * 1.5); c.stroke();
    c.beginPath(); c.arc(0, 0, .03, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = '#ff5748'; c.beginPath(); c.arc(0, 0, .011, 0, Math.PI * 2); c.fill();
  } else if (kind === 1) {
    // Books: three covers, fanned.
    for (const [tone, turn, size] of [['#78d955', -.25, .034], ['#28c6e7', .2, .03], ['#ff5748', -.05, .025]] as const) { c.save(); c.rotate(turn); c.fillStyle = tone; c.beginPath(); c.rect(-size, -size * .75, size * 2, size * 1.5); c.fill(); c.stroke(); c.restore(); }
  } else {
    // Plant: a pot under five leaves.
    c.fillStyle = '#ffa24a'; c.beginPath(); c.arc(0, 0, .02, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = '#78d955';
    for (let leaf = 0; leaf < 5; leaf++) { c.save(); c.rotate(leaf * Math.PI * .4); c.beginPath(); c.ellipse(0, -.026, .011, .02, 0, 0, Math.PI * 2); c.fill(); c.stroke(); c.restore(); }
  }
}
export function paintMap(canvas: HTMLCanvasElement, scene: MapScene) {
  const box = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2), size = Math.round(Math.min(box.width, box.height) * ratio); if (!size) return;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!, k = size / SPAN, pulse = .5 + .5 * Math.sin(scene.nowMs / 140);
  c.setTransform(k, 0, 0, k, size / 2, size / 2); c.lineJoin = c.lineCap = 'round';
  // Walls, floorboards, rug.
  c.fillStyle = INK; c.fillRect(-SPAN / 2, -SPAN / 2, SPAN, SPAN); c.fillStyle = FLOOR; c.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
  c.strokeStyle = 'rgba(11,16,48,.1)'; c.lineWidth = .004; for (let z = -HALF + .1; z < HALF; z += .1) { c.beginPath(); c.moveTo(-HALF, z); c.lineTo(HALF, z); c.stroke(); }
  c.fillStyle = RUG; c.beginPath(); c.ellipse(.04, .1, .3, .2, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = CREAM; c.lineWidth = .012; c.beginPath(); c.ellipse(.04, .1, .26, .16, 0, 0, Math.PI * 2); c.stroke();
  for (const hole of HOLES) { c.fillStyle = INK; c.strokeStyle = CRUMB; c.lineWidth = .014; c.beginPath(); c.arc(hole.x, hole.z, .05, 0, Math.PI * 2); c.fill(); c.stroke(); }
  if (scene.head) {
    c.imageSmoothingEnabled = true; c.drawImage(shadows(scene.head), -HALF, -HALF, HALF * 2, HALF * 2);
    // The gaze: a warning ring, then the pool of light itself.
    c.save(); c.beginPath(); c.rect(-HALF, -HALF, HALF * 2, HALF * 2); c.clip();
    for (const [angle, fill, stroke] of [[GAZE.near, 'rgba(255,255,255,.22)', 'rgba(255,255,255,.5)'], [GAZE.watch, scene.watched ? `rgba(255,87,72,${.45 + pulse * .25})` : 'rgba(255,255,255,.62)', scene.watched ? '#ff5748' : CREAM]] as const) {
      c.beginPath(); gazeFootprint(scene.head, angle).forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = stroke; c.lineWidth = .008; c.stroke();
    }
    c.restore();
  }
  for (const crumb of scene.crumbs) { c.fillStyle = CRUMB; c.strokeStyle = INK; c.lineWidth = .005; c.beginPath(); c.moveTo(crumb.x - .024, crumb.z + .016); c.lineTo(crumb.x + .024, crumb.z + .016); c.lineTo(crumb.x, crumb.z - .024); c.closePath(); c.fill(); c.stroke(); }
  for (const item of FURNITURE) {
    // A table is see-through with a dashed edge: mice fit under it.
    c.fillStyle = TONES[item.kind]; c.globalAlpha = item.y0 ? .5 : 1; c.strokeStyle = INK; c.lineWidth = .008; c.setLineDash(item.y0 ? [.02, .016] : []);
    c.beginPath(); c.roundRect(item.x0, item.z0, item.x1 - item.x0, item.z1 - item.z0, .02); c.fill(); c.globalAlpha = 1; c.stroke(); c.setLineDash([]);
  }
  for (const item of scene.props) { c.save(); c.translate(item.x, item.z); c.rotate(-item.turn); prop(c, item.kind); c.restore(); }
  for (const mouse of [...scene.mice].sort((a, b) => +(a.slot === scene.me) - +(b.slot === scene.me))) {
    const mine = mouse.slot === scene.me, tone = scene.colors[mouse.slot] ?? CREAM;
    c.save(); c.translate(mouse.x, mouse.z); c.globalAlpha = mouse.caught ? .35 : 1;
    if (mine && !mouse.caught) {
      // This phone's own mouse: a pulsing ring and a tag, so it is never lost among the props.
      const alarm = mouse.exposed || scene.watched, below = mouse.z < -HALF + .16 ? 1 : -1;
      c.strokeStyle = alarm ? '#ff5748' : CREAM; c.lineWidth = .014; c.beginPath(); c.arc(0, 0, .066 + pulse * .01, 0, Math.PI * 2); c.stroke();
      c.fillStyle = alarm ? '#ff5748' : INK; c.beginPath(); c.roundRect(-.055, below * .115 - .026, .11, .052, .02); c.fill();
      label(c, 'YOU', 0, below * .115 + .002, .042, CREAM);
    }
    if (mouse.kind >= 0 && !mouse.caught) { prop(c, mouse.kind); c.fillStyle = tone; c.strokeStyle = INK; c.lineWidth = .005; c.beginPath(); c.arc(.03, -.03, .013, 0, Math.PI * 2); c.fill(); c.stroke(); }
    else {
      // A mouse from above: tail, body, ears, nose toward its heading.
      c.rotate(-mouse.heading); c.strokeStyle = tone; c.lineWidth = .007; c.beginPath(); c.moveTo(0, -.022); c.quadraticCurveTo(.02, -.04, 0, -.055); c.stroke();
      c.fillStyle = tone; c.strokeStyle = INK; c.lineWidth = .005; c.beginPath(); c.ellipse(0, 0, .02, .03, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      for (const side of [-1, 1]) { c.beginPath(); c.arc(side * .017, .014, .011, 0, Math.PI * 2); c.fill(); c.stroke(); }
      if (mouse.carry) { c.fillStyle = CRUMB; c.beginPath(); c.arc(0, .036, .011, 0, Math.PI * 2); c.fill(); c.stroke(); }
    }
    if (mouse.exposed && !mouse.caught) { c.rotate(mouse.kind >= 0 ? 0 : mouse.heading); label(c, '!', .06, -.01, .1, '#ff5748'); }
    c.restore();
  }
  if (scene.head) {
    // Where the seeker stands, pinned to the edge of the map.
    const [x, , z] = scene.head.p, reach = Math.max(Math.abs(x), Math.abs(z), 1e-6), at = Math.min(1, (HALF + EDGE * .45) / reach), ex = x * at, ez = z * at;
    c.fillStyle = CREAM; c.strokeStyle = INK; c.lineWidth = .006; c.beginPath(); c.ellipse(ex, ez, .04, .026, 0, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = INK; c.beginPath(); c.arc(ex, ez, .014, 0, Math.PI * 2); c.fill();
  }
}
