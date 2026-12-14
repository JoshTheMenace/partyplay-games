/**
 * In-world UI. An immersive session shows no DOM, so everything the wearer must read or press is drawn in the scene:
 * text panels, large forgiving buttons, a cursor on the pointing ray, a head-following HUD and transient banners.
 * Panels are canvas textures on unlit quads: one draw call each, redrawn only when their content changes.
 */
import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SRGBColorSpace, Vector3, type Object3D } from 'three';
import type { ResourceScope } from '../../party-runtime/src/resources';
import type { XrLinkState } from './session';

export type XrBlend = XrLinkState['blend'];
export type XrTone = 'sun' | 'coral' | 'sky' | 'lime' | 'grape' | 'cream';
export const XR_TONES: Record<XrTone, string> = { sun: '#ffd24a', coral: '#ff5748', sky: '#28c6e7', lime: '#78d955', grape: '#b58aff', cream: '#fff6e5' };
export type XrPanelContent = {
  /** Small capitals above the title. */
  eyebrow?: string;
  title?: string;
  /** Body text; each entry is a paragraph and wraps. */
  lines?: readonly string[];
  /** Small print under the body. */
  footer?: string;
  tone?: XrTone;
  /** A 0–1 bar along the bottom edge (a clock, a meter). */
  progress?: number;
};
export type XrPanelOptions = {
  /** Draw over the world regardless of depth (HUD and banners). World-anchored signs leave it off. Default true. */
  overlay?: boolean;
  /** Canvas pixels per metre; default 1000, capped so no side exceeds 1024. */
  density?: number;
};
const FONT_TITLE = '"Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif', FONT_BODY = 'Nunito, system-ui, sans-serif';
function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []; let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${word}` : word; if (line && context.measureText(next).width > width) { lines.push(line); line = word; } else line = next; }
  return line ? [...lines, line] : lines;
}

export class XrPanel {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private canvas = document.createElement('canvas');
  private texture: CanvasTexture;
  private key = '';
  content: XrPanelContent = {};
  blend: XrBlend = 'opaque';
  /** Buttons brighten while the ray is on them. */
  protected lit = false;
  constructor(readonly width: number, readonly height: number, options: XrPanelOptions = {}) {
    const density = Math.min(options.density ?? 1000, 1024 / Math.max(width, height));
    this.canvas.width = Math.round(width * density); this.canvas.height = Math.round(height * density);
    this.texture = new CanvasTexture(this.canvas); this.texture.colorSpace = SRGBColorSpace; this.texture.anisotropy = 4;
    const overlay = options.overlay !== false;
    this.mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: this.texture, transparent: true, fog: false, toneMapped: false, depthTest: !overlay, depthWrite: false }));
    if (overlay) this.mesh.renderOrder = 900;
  }
  /**
   * Replace the content. Cheap when nothing changed: the canvas is redrawn and re-uploaded only when what it shows differs,
   * and a progress bar moves in whole percent, so a clock that changes every frame still costs one upload a second or so.
   */
  set(content: XrPanelContent, blend: XrBlend = this.blend) { this.content = content.progress === undefined ? content : { ...content, progress: Math.round(Math.max(0, Math.min(1, content.progress)) * 100) / 100 }; this.blend = blend; this.draw(); return this; }
  draw(force = false) {
    const key = JSON.stringify([this.content, this.blend, this.lit]); if (key === this.key && !force) return; this.key = key;
    const { width: w, height: h } = this.canvas, context = this.canvas.getContext('2d')!, { eyebrow, title, lines = [], footer, progress } = this.content, tone = XR_TONES[this.content.tone ?? 'sun'];
    // Additive see-through optics cannot show dark: no fill there, only bright ink and a bright outline.
    const additive = this.blend === 'additive', pad = Math.round(Math.min(w, h) * .09), edge = Math.max(6, Math.round(h * .025)), ink = '#fff6e5';
    context.clearRect(0, 0, w, h); context.lineJoin = 'round';
    context.beginPath(); context.roundRect(edge / 2, edge / 2, w - edge, h - edge, Math.min(w, h) * .14);
    if (!additive) { context.fillStyle = this.lit ? 'rgba(28,38,96,.94)' : 'rgba(11,16,48,.9)'; context.fill(); }
    context.lineWidth = this.lit ? edge * 1.6 : edge; context.strokeStyle = tone; context.stroke();
    // Budget the small capitals too. A name plus a location or recap can easily span two lines.
    const label = eyebrow?.toUpperCase(), inner = w - pad * 2, room = h - pad * 2 - (progress === undefined ? 0 : edge * 2.5);
    for (let size = Math.min(h * .34, w * .16), tries = 0; ; size *= .9, tries++) {
      const small = Math.max(18, size * .42), body = Math.max(20, size * .52);
      context.font = `${size}px ${FONT_TITLE}`; const titleLines = title ? wrap(context, title, inner) : [];
      context.font = `800 ${body}px ${FONT_BODY}`; const bodyLines = lines.flatMap(line => wrap(context, line, inner));
      context.font = `700 ${small}px ${FONT_BODY}`; const footLines = footer ? wrap(context, footer, inner) : [];
      context.font = `800 ${small}px ${FONT_BODY}`; const labels = label ? wrap(context, label, inner) : [];
      if (small > 18 && labels.some(line => context.measureText(line).width > inner)) continue;
      const total = labels.length * small * 1.5 + titleLines.length * size * 1.08 + bodyLines.length * body * 1.25 + footLines.length * small * 1.3;
      context.font = `${size}px ${FONT_TITLE}`;
      if (tries < 14 && (total > room || titleLines.some(line => context.measureText(line).width > inner))) continue;
      let y = pad + Math.max(0, (room - total) / 2);
      const write = (text: string, font: string, color: string, line: number) => { context.font = font; context.fillStyle = color; if (additive) { context.shadowColor = color; context.shadowBlur = line * .25; } context.fillText(text, w / 2, y + line * .78, inner); context.shadowBlur = 0; y += line; };
      context.textAlign = 'center';
      for (const line of labels) write(line, `800 ${small}px ${FONT_BODY}`, tone, small * 1.5);
      for (const line of titleLines) write(line, `${size}px ${FONT_TITLE}`, ink, size * 1.08);
      for (const line of bodyLines) write(line, `800 ${body}px ${FONT_BODY}`, ink, body * 1.25);
      for (const line of footLines) write(line, `700 ${small}px ${FONT_BODY}`, additive ? ink : 'rgba(255,246,229,.72)', small * 1.3);
      break;
    }
    if (progress !== undefined) {
      const bar = edge * 1.3, y = h - pad * .55 - bar, x = pad, full = w - pad * 2;
      context.fillStyle = additive ? 'rgba(255,246,229,.25)' : 'rgba(255,246,229,.16)'; context.beginPath(); context.roundRect(x, y, full, bar, bar / 2); context.fill();
      context.fillStyle = tone; context.beginPath(); context.roundRect(x, y, Math.max(bar, full * Math.max(0, Math.min(1, progress))), bar, bar / 2); context.fill();
    }
    this.texture.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.texture.dispose(); }
}
/** A panel the wearer can select. Make it large: at least 0.3 m tall at 1.4 m is comfortable for a pinch. */
export class XrButton extends XrPanel {
  enabled = true;
  constructor(width: number, height: number, public onSelect: () => void, options?: XrPanelOptions) { super(width, height, options); }
  hover(on: boolean) { if (this.lit === on) return; this.lit = on; this.draw(); }
}

const tmpA = new Vector3(), tmpB = new Vector3(), tmpC = new Vector3(), FORWARD = new Vector3(0, 0, 1);
export type XrRay = { o: readonly [number, number, number]; d: readonly [number, number, number] };
/** Where a world-space ray meets a panel, in the panel's own metres, or null when it points away. */
export function rayOnPanel(ray: XrRay, mesh: Object3D): { x: number; y: number; distance: number } | null {
  mesh.updateWorldMatrix(true, false);
  const normal = tmpA.setFromMatrixColumn(mesh.matrixWorld, 2).normalize(), origin = tmpB.setFromMatrixPosition(mesh.matrixWorld);
  const facing = normal.x * ray.d[0] + normal.y * ray.d[1] + normal.z * ray.d[2];
  if (Math.abs(facing) < 1e-5) return null;
  const distance = (normal.x * (origin.x - ray.o[0]) + normal.y * (origin.y - ray.o[1]) + normal.z * (origin.z - ray.o[2])) / facing;
  if (distance <= 0) return null;
  const local = mesh.worldToLocal(tmpC.set(ray.o[0] + ray.d[0] * distance, ray.o[1] + ray.d[1] * distance, ray.o[2] + ray.d[2] * distance));
  return { x: local.x, y: local.y, distance };
}

export type XrCursorState = 'idle' | 'hover' | 'valid' | 'invalid';
const CURSOR_COLORS: Record<XrCursorState, string> = { idle: '#fff6e5', hover: '#ffd24a', valid: '#78d955', invalid: '#ff5748' };
/**
 * Owns the panels, buttons, cursor and hand beam of one scene. Add `root` to the scene (it is already wearer-only when
 * created by `mountXrHeadset`). Call `update` once per frame with the world-space ray.
 */
export class XrUi {
  readonly root = new Group();
  readonly cursor: Mesh<RingGeometry, MeshBasicMaterial>;
  readonly beam: Mesh<CylinderGeometry, MeshBasicMaterial>;
  blend: XrBlend = 'opaque';
  /** three.js layer for everything this UI creates; `mountXrHeadset` sets the wearer-only layer. */
  layer = 0;
  /** A game can give the ray to a closer playfield target in front of a button. */
  blockedByScene?: (ray: XrRay, distance: number) => boolean;
  private panels = new Set<XrPanel>();
  private buttons = new Set<XrButton>();
  private hovered: XrButton | null = null;
  constructor(scope: ResourceScope) {
    this.cursor = new Mesh(new RingGeometry(.55, 1, 28), new MeshBasicMaterial({ color: CURSOR_COLORS.idle, transparent: true, opacity: .95, fog: false, toneMapped: false, depthTest: false, depthWrite: false }));
    this.cursor.renderOrder = 950; this.cursor.visible = false;
    this.beam = new Mesh(new CylinderGeometry(.5, .5, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, -.5), new MeshBasicMaterial({ color: '#fff6e5', transparent: true, opacity: .35, fog: false, toneMapped: false, depthWrite: false }));
    this.beam.visible = false; this.root.add(this.cursor, this.beam);
    scope.defer(() => { for (const panel of this.panels) panel.dispose(); this.panels.clear(); this.buttons.clear(); this.cursor.geometry.dispose(); this.cursor.material.dispose(); this.beam.geometry.dispose(); this.beam.material.dispose(); this.root.removeFromParent(); });
    // Panels drawn before the web fonts arrive redraw once they have.
    void document.fonts?.ready.then(() => { if (!scope.signal.aborted) for (const panel of this.panels) panel.draw(true); });
  }
  /** Set once, before creating panels. */
  setLayer(layer: number) { this.layer = layer; this.cursor.layers.set(layer); this.beam.layers.set(layer); }
  panel(width: number, height: number, content: XrPanelContent = {}, options?: XrPanelOptions) { const panel = new XrPanel(width, height, options).set(content, this.blend); panel.mesh.layers.set(this.layer); this.panels.add(panel); return panel; }
  button(width: number, height: number, content: XrPanelContent, onSelect: () => void, options?: XrPanelOptions) { const button = new XrButton(width, height, onSelect, options); button.set(content, this.blend); button.mesh.layers.set(this.layer); this.panels.add(button); this.buttons.add(button); return button; }
  remove(panel: XrPanel) { this.panels.delete(panel); this.buttons.delete(panel as XrButton); if (this.hovered === panel) this.hovered = null; panel.dispose(); }
  /** Restyle for the display: `additive` drops dark fills. */
  setBlend(blend: XrBlend) { if (blend === this.blend) return; this.blend = blend; for (const panel of this.panels) panel.set(panel.content, blend); }
  /**
   * Hover and select buttons, and place the cursor. A button is hit when the ray passes within its rectangle grown by about
   * four degrees, so a wobbly pinch still lands. Returns the hovered button and whether this frame's press was used by one;
   * a game ignores a used press. A hand aiming between buttons has a neutral ray until a game overrides it with `point`.
   */
  update(ray: XrRay, pressed: boolean, fromHand: boolean): { hover: XrButton | null; used: boolean } {
    let best: XrButton | null = null, bestDistance = Infinity, bestOutside = Infinity, bestOff = Infinity, aimable = false;
    for (const button of this.buttons) {
      if (!button.enabled || !button.mesh.visible || !button.mesh.parent) continue;
      let shown = true; button.mesh.traverseAncestors(parent => { if (!parent.visible) shown = false; }); if (!shown) continue;
      aimable = true;
      const hit = rayOnPanel(ray, button.mesh); if (!hit) continue;
      // How far outside the button's own rectangle the ray lands (0 inside), then how far from its centre: with several
      // buttons in reach of the slack, the one actually pointed at wins, whatever order they were created in.
      const slack = Math.max(.03, hit.distance * .07), outside = Math.max(0, Math.abs(hit.x) - button.width / 2, Math.abs(hit.y) - button.height / 2), off = Math.hypot(hit.x, hit.y);
      if (outside <= slack && (outside < bestOutside - 1e-6 || Math.abs(outside - bestOutside) <= 1e-6 && (off < bestOff - 1e-6 || Math.abs(off - bestOff) <= 1e-6 && hit.distance < bestDistance))) { best = button; bestDistance = hit.distance; bestOutside = outside; bestOff = off; }
    }
    if (best && this.blockedByScene?.(ray, bestDistance)) best = null;
    if (best !== this.hovered) { this.hovered?.hover(false); best?.hover(true); this.hovered = best; }
    if (best) this.point(ray, bestDistance, 'hover', fromHand);
    else this.point(ray, aimable && fromHand ? 1.5 : null, 'idle', fromHand);
    if (best && pressed) { best.onSelect(); return { hover: best, used: true }; }
    return { hover: best, used: false };
  }
  /** Put the cursor `distance` metres along the ray (null hides it). It keeps a constant apparent size and faces the ray's origin. */
  point(ray: XrRay, distance: number | null, state: XrCursorState = 'idle', fromHand = false) {
    this.cursor.visible = distance !== null; this.beam.visible = distance !== null && fromHand;
    if (distance === null) return;
    this.cursor.position.set(ray.o[0] + ray.d[0] * distance, ray.o[1] + ray.d[1] * distance, ray.o[2] + ray.d[2] * distance);
    this.cursor.quaternion.setFromUnitVectors(FORWARD, tmpA.set(-ray.d[0], -ray.d[1], -ray.d[2])); this.cursor.scale.setScalar(distance * .014);
    this.cursor.material.color.set(CURSOR_COLORS[state]);
    this.beam.position.set(ray.o[0], ray.o[1], ray.o[2]); this.beam.quaternion.setFromUnitVectors(FORWARD, tmpA.set(-ray.d[0], -ray.d[1], -ray.d[2])); this.beam.scale.set(.004, .004, distance);
  }
}

/**
 * A group that tags along with the wearer's head: it stays level, floats `distance` ahead, and turns to follow only once
 * the head has turned well away, which is easier on the eyes than a display glued to the face. Put status panels in it at
 * small offsets (x right, y up, in metres). For something truly glued to the visor (a splat), parent it to the camera.
 */
export class XrHud {
  readonly group = new Group();
  private yaw: number | null = null;
  private pitch = 0;
  private chasing = false;
  private tilting = false;
  constructor(readonly distance = 1.5, readonly height = -.12) {}
  /**
   * `head` and `yaw` are world space; pass `snap` after a teleport. `pitch` (radians, positive up) lets the HUD drift up or
   * down after a wearer who keeps looking at the floor or the sky, so a card is never left out of sight.
   */
  update(head: readonly [number, number, number], yaw: number, dtSeconds: number, snap = false, pitch = 0) {
    if (this.yaw === null || snap) { this.yaw = yaw; this.pitch = Math.abs(pitch) > .5 ? pitch : 0; }
    const away = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)), follow = 1 - Math.exp(-dtSeconds / .22), rise = pitch - this.pitch;
    if (Math.abs(away) > .5) this.chasing = true; else if (Math.abs(away) < .05) this.chasing = false;
    if (this.chasing) this.yaw += away * follow;
    // Level is home: tilt only when the gaze has left by more than about 25 degrees, and come back when it returns.
    if (Math.abs(rise) > .45) this.tilting = true; else if (Math.abs(rise) < .08) this.tilting = false;
    if (this.tilting) this.pitch += rise * follow; else if (Math.abs(pitch) < .2) this.pitch += -this.pitch * follow;
    const reach = Math.cos(this.pitch) * this.distance, target = tmpA.set(-Math.sin(this.yaw) * reach, Math.sin(this.pitch) * this.distance + this.height, -Math.cos(this.yaw) * reach).add(tmpB.set(head[0], head[1], head[2]));
    if (snap || this.group.position.distanceToSquared(target) > 9) this.group.position.copy(target); else this.group.position.lerp(target, 1 - Math.exp(-dtSeconds / .12));
    // Face the wearer: turned to their heading and leaned back by the same tilt.
    this.group.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
/** One line of news in front of the wearer for a few seconds ("Key found!", "Connection lost"). Lives in a HUD group. */
export class XrBanner {
  private until = 0;
  constructor(readonly panel: XrPanel) { panel.mesh.visible = false; panel.mesh.renderOrder = 920; }
  show(content: XrPanelContent, nowMs: number, ms = 2600) { this.panel.set(content); this.until = nowMs + ms; this.panel.mesh.visible = true; }
  /** Keep a banner up until `hide` (a pause, a lost connection). */
  hold(content: XrPanelContent) { this.panel.set(content); this.until = Infinity; this.panel.mesh.visible = true; this.panel.mesh.material.opacity = 1; }
  hide() { this.until = 0; this.panel.mesh.visible = false; }
  update(nowMs: number) { if (!this.panel.mesh.visible) return; const left = this.until - nowMs; if (left <= 0) this.hide(); else this.panel.mesh.material.opacity = Math.min(1, left / 400); }
}
