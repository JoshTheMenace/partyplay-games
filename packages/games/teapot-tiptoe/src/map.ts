/** The house from above, north up, on a 2D canvas: the small map in the corner of a hider's 3D view, and the whole view on a phone without WebGL. No three.js. */
import type { House } from './houses';
import { CRUMB, GAZE, GOLD, HX, HZ, RULES, TALL, gazeFootprint, gazeSpot, inSight, type Gaze, type Head, type MouseView, type PropView } from './model';

export type MapScene = {
  house: House;
  /** The seeker's head during the hunt, or null: no gaze and no shadows are drawn. `gaze` is the cone as tuned; `torch`: the lights are out. */
  head: Head | null; gaze?: Gaze; torch?: boolean;
  props: readonly PropView[]; mice: readonly MouseView[]; crumbs: readonly { x: number; z: number; gold?: boolean }[];
  /** Slot of this phone's own mouse (−1 for none), each slot's colour, and the gadgets this mouse has set off (a bit each). */
  path?: [number, number][]; me: number; colors: readonly string[]; done: number; watched: boolean; nowMs: number;
  /** The corner map: no labels, bolder marks. */
  mini?: boolean; yaw?: number;
};
const EDGE = .07, W = (HX + EDGE) * 2, H = (HZ + EDGE) * 2, INK = '#0b1030', CREAM = '#fff6e5', CORAL = '#ff5748';
const KIND_TONES = [CREAM, '#28c6e7', '#78d955', '#28c6e7', '#ffd24a', CORAL, CORAL, '#78d955', '#b58aff', '#ffffff', '#ffd24a', '#c9d6e8', CREAM, '#ffa24a', '#ffd24a', '#28c6e7', CORAL, CORAL, '#ffa24a', CREAM];

/** Where the seeker cannot see, on a coarse grid (8 cm cells) drawn soft. Sight is worked out a few rows a frame, so a phone never stalls on it. */
export class Shade {
  static readonly cell = .08;
  readonly nx = Math.ceil(HX * 2 / Shade.cell); readonly nz = Math.ceil(HZ * 2 / Shade.cell);
  readonly canvas = Object.assign(document.createElement('canvas'), { width: this.nx, height: this.nz });
  private image = new ImageData(this.nx, this.nz); private row = 0; private eye: Head['p'] = [0, 0, 0]; private house: House | null = null;
  /** Work out `rows` more rows for this head in this house. True when a pass over the whole floor has just been finished and the canvas is fresh. */
  step(h: House, head: Head, rows = 7): boolean {
    if (h !== this.house) { this.house = h; this.row = 0; }
    if (!this.row) this.eye = head.p;
    for (const end = Math.min(this.nz, this.row + rows); this.row < end; this.row++) for (let i = 0; i < this.nx; i++) this.image.data[(this.row * this.nx + i) * 4 + 3] = inSight(h, this.eye, -HX + (i + .5) * Shade.cell, -HZ + (this.row + .5) * Shade.cell, TALL.mouse) ? 0 : 150;
    if (this.row < this.nz) return false;
    this.row = 0; this.canvas.getContext('2d')!.putImageData(this.image, 0, 0); return true;
  }
  constructor() { for (let i = 0; i < this.image.data.length; i += 4) this.image.data.set([11, 16, 48, 0], i); }
}
/** Text centred on a spot given in metres, set in whole screen pixels and upright: a canvas font sized in fractions of a pixel under a scale keeps the browser's font loader busy. */
function label(c: CanvasRenderingContext2D, text: string, x: number, z: number, px: number, color: string, weight = 900) {
  const at = new DOMPoint(x, z).matrixTransform(c.getTransform());
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.font = `${weight} ${Math.round(px)}px Nunito, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(text, at.x, at.y); c.restore();
}
export function paintMap(canvas: HTMLCanvasElement, scene: MapScene, shade: Shade | null) {
  const box = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2), width = Math.round(box.width * ratio), height = Math.round(box.height * ratio); if (!width || !height) return;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const c = canvas.getContext('2d')!, h = scene.house, k = Math.min(width / W, height / H), pulse = .5 + .5 * Math.sin(scene.nowMs / 140), mini = !!scene.mini, bold = mini ? 2.2 : 1;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = INK; c.fillRect(0, 0, width, height); c.setTransform(k, 0, 0, k, width / 2, height / 2); c.lineJoin = c.lineCap = 'round';
  // Rooms, holes and gadgets.
  for (const room of h.rooms) { c.fillStyle = room.floor; c.fillRect(room.x0, room.z0, room.x1 - room.x0, room.z1 - room.z0); if (!mini) label(c, room.name.toUpperCase(), (room.x0 + room.x1) / 2, room.z1 - .09, Math.max(9, k * .075), 'rgba(11,16,48,.4)'); }
  for (const hole of h.holes) { c.fillStyle = INK; c.strokeStyle = CRUMB; c.lineWidth = .02 * bold; c.beginPath(); c.arc(hole.x, hole.z, .06 * bold, 0, Math.PI * 2); c.fill(); c.stroke(); }
  if (!mini) h.gadgets.forEach((gadget, i) => { c.globalAlpha = scene.done >> i & 1 ? .3 : 1; c.fillStyle = '#b58aff'; c.strokeStyle = INK; c.lineWidth = .008; c.beginPath(); for (let p = 0; p < 8; p++) { const r = p % 2 ? .022 : .05, a = p * Math.PI / 4; c.lineTo(gadget.x + Math.sin(a) * r, gadget.z - Math.cos(a) * r); } c.closePath(); c.fill(); c.stroke(); c.globalAlpha = 1; });
  if (scene.head) {
    if (shade) { c.imageSmoothingEnabled = true; c.drawImage(shade.canvas, -HX, -HZ, HX * 2, HZ * 2); }
    // The gaze: a warning ring, then the pool of light itself.
    c.save(); c.beginPath(); c.rect(-HX, -HZ, HX * 2, HZ * 2); c.clip();
    for (const [rim, fill, stroke] of [[true, 'rgba(255,255,255,.22)', 'rgba(255,255,255,.5)'], [false, scene.watched ? `rgba(255,87,72,${.45 + pulse * .25})` : 'rgba(255,255,255,.62)', scene.watched ? CORAL : CREAM]] as const) {
      c.beginPath(); gazeFootprint(scene.head, rim, scene.gaze ?? GAZE).forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = stroke; c.lineWidth = .012 * bold; c.stroke();
    }
    // Lights out: all the seeker's screens show is what stands inside the torch.
    const lit = scene.torch && gazeSpot(scene.head); if (lit) { c.strokeStyle = CREAM; c.lineWidth = .014 * bold; c.setLineDash([.05, .04]); c.beginPath(); c.arc(lit[0], lit[1], RULES.torch, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); }
    c.restore();
  }
  for (const crumb of scene.crumbs) { const r = (crumb.gold ? .05 + pulse * .012 : .03) * bold; c.fillStyle = crumb.gold ? GOLD : CRUMB; c.strokeStyle = INK; c.lineWidth = .006; c.beginPath(); c.moveTo(crumb.x - r, crumb.z + r * .7); c.lineTo(crumb.x + r, crumb.z + r * .7); c.lineTo(crumb.x, crumb.z - r); c.closePath(); c.fill(); if (!mini) c.stroke(); }
  for (const item of h.furniture) {
    // A table is see-through with a dashed edge: mice fit under it.
    c.fillStyle = item.tone; c.globalAlpha = item.y0 ? .45 : 1; c.strokeStyle = INK; c.lineWidth = .008; c.setLineDash(item.y0 && !mini ? [.03, .024] : []);
    c.beginPath(); c.roundRect(item.x0, item.z0, item.x1 - item.x0, item.z1 - item.z0, .02); c.fill(); c.globalAlpha = 1; if (!mini) c.stroke(); c.setLineDash([]);
  }
  c.fillStyle = INK; for (const wall of h.walls) c.fillRect(wall.x0 - (mini ? .012 : 0), wall.z0 - (mini ? .012 : 0), wall.x1 - wall.x0 + (mini ? .024 : 0), wall.z1 - wall.z0 + (mini ? .024 : 0));
  if (!mini) { c.strokeStyle = CREAM; c.lineWidth = .008; for (const door of h.doors) { c.beginPath(); c.arc(door.x, door.z, .03, 0, Math.PI * 2); c.stroke(); } }
  if (!mini) for (const item of scene.props) { c.fillStyle = KIND_TONES[item.kind] ?? CREAM; c.strokeStyle = INK; c.lineWidth = .008; c.beginPath(); c.roundRect(item.x - .035, item.z - .035, .07, .07, .018); c.fill(); c.stroke(); if (item.haunted) { c.strokeStyle = '#b58aff'; c.lineWidth = .016; c.beginPath(); c.arc(item.x, item.z, .07 + pulse * .012, 0, Math.PI * 2); c.stroke(); } }
  if (scene.path?.length) {
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
    for (const [x, z] of scene.path) c.lineTo(x, z);
    c.strokeStyle = INK; c.lineWidth = mini ? .085 : .052; c.stroke();
    c.strokeStyle = '#ffef72'; c.lineWidth = mini ? .047 : .031;
    if (!mini) { c.setLineDash([.008, .076]); c.lineDashOffset = -scene.nowMs / 2500; }
    c.stroke(); c.restore();
  }
  for (const mouse of [...scene.mice].sort((a, b) => +(a.slot === scene.me) - +(b.slot === scene.me))) {
    const mine = mouse.slot === scene.me, tone = scene.colors[mouse.slot] ?? CREAM, size = mini ? 1.9 : 1.25;
    c.save(); c.translate(mouse.x, mouse.z); c.globalAlpha = mouse.caught ? mine ? .7 : .35 : 1;
    if (mine) {
      // This phone's own mouse: a pulsing ring (and a tag on the full map), so it is never lost among the props.
      const alarm = mouse.exposed || scene.watched, below = mouse.z < -HZ + .3 ? 1 : -1;
      c.strokeStyle = alarm ? CORAL : CREAM; c.lineWidth = .022 * bold; c.beginPath(); c.arc(0, 0, (.085 + pulse * .015) * bold, 0, Math.PI * 2); c.stroke();
      // The minimap stays north-up while the stick turns with the chase camera.
      if (mini && scene.yaw !== undefined) {
        c.save(); c.rotate(-scene.yaw); c.fillStyle = '#ffef72'; c.strokeStyle = INK; c.lineWidth = .032; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(0, -.38); c.lineTo(.13, -.15); c.lineTo(0, -.2); c.lineTo(-.13, -.15); c.closePath(); c.fill(); c.stroke(); c.restore();
      }
      if (!mini) { c.fillStyle = alarm ? CORAL : INK; c.beginPath(); c.roundRect(-.085, below * .17 - .04, .17, .08, .03); c.fill(); label(c, 'YOU', 0, below * .17 + .003, Math.max(9, k * .065), CREAM); }
    }
    c.scale(size, size);
    if (mouse.kind >= 0 && !mouse.caught) { c.fillStyle = KIND_TONES[mouse.kind] ?? CREAM; c.strokeStyle = INK; c.lineWidth = .006; c.beginPath(); c.roundRect(-.028, -.028, .056, .056, .014); c.fill(); c.stroke(); c.fillStyle = tone; c.beginPath(); c.arc(.03, -.03, .014, 0, Math.PI * 2); c.fill(); c.stroke(); }
    else {
      // A mouse from above: tail, body, ears, nose toward its heading.
      c.rotate(-mouse.heading); c.strokeStyle = tone; c.lineWidth = .007; c.beginPath(); c.moveTo(0, -.022); c.quadraticCurveTo(.02, -.04, 0, -.055); c.stroke();
      c.fillStyle = tone; c.strokeStyle = INK; c.lineWidth = .005; c.beginPath(); c.ellipse(0, 0, .02, .03, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      for (const side of [-1, 1]) { c.beginPath(); c.arc(side * .017, .014, .011, 0, Math.PI * 2); c.fill(); c.stroke(); }
      if (mouse.carry) { c.fillStyle = mouse.carry === 2 ? GOLD : CRUMB; c.beginPath(); c.arc(0, .036, .011, 0, Math.PI * 2); c.fill(); c.stroke(); }
    }
    c.restore();
    if (mouse.exposed && !mouse.caught && !mini) label(c, '!', mouse.x + .1, mouse.z - .02, Math.max(12, k * .16), CORAL);
  }
  if (scene.head) {
    // Where the seeker is, pinned to the edge of the map, with the way they face.
    const [x, , z] = scene.head.p, at = Math.min(1, (HX + EDGE * .4) / Math.max(Math.abs(x), 1e-6), (HZ + EDGE * .4) / Math.max(Math.abs(z), 1e-6)), ex = x * at, ez = z * at, r = .07 * bold;
    c.fillStyle = CREAM; c.strokeStyle = INK; c.lineWidth = .012; c.beginPath(); c.ellipse(ex, ez, r, r * .65, 0, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = scene.watched ? CORAL : INK; c.beginPath(); c.arc(ex, ez, r * .36, 0, Math.PI * 2); c.fill();
  }
}
