/**
 * The world every screen draws: the cabinet, the things in it, and what happens to them. It is given the cabinet as this
 * screen is allowed to know it (see `looksFor` in scene.tsx): it never looks for secrets itself.
 */
import { AdditiveBlending, BoxGeometry, CanvasTexture, CapsuleGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, RingGeometry, SRGBColorSpace, SphereGeometry, Sprite, SpriteMaterial, Vector3, type Camera, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import type { XrSfx } from '../../../../party-xr/src/sfx';
import { KIND_SOUNDS } from '../audio';
import { PLACES, SIZES, SLOTS, THINGS, TIME, gazeOff, lookHeight, type Look, type View } from '../model';
import type { Label, Mark } from '../show';
import { THIRD_LAYER, buildRoom } from './room';
import { faceShape, thingShape } from './things';

export type Role = 'wearer' | 'tv' | 'phone';
export type Frame = {
  view: View;
  /** The cabinet as this screen may draw it, or null: blinds down. */
  looks: readonly Look[] | null;
  pose: XrPose | null; nowMs: number; seconds: number; dt: number; camera: Camera;
  marks: readonly Mark[]; labels: readonly Label[];
  /** Colour of the puff when a slot changes in front of this screen (its meddler's, when the screen knows). */
  puff?(slot: number): string;
  /** Lights never go out in see-through glasses: the wearer's own room is lit. */
  passthrough?: boolean;
};
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), PI = Math.PI;

class Tag {
  readonly sprite: Sprite; private canvas = document.createElement('canvas'); private texture: CanvasTexture; private key = '';
  constructor(scope: ResourceScope) {
    this.canvas.width = 320; this.canvas.height = 80; this.texture = scope.own(new CanvasTexture(this.canvas)); this.texture.colorSpace = SRGBColorSpace;
    this.sprite = new Sprite(scope.own(new SpriteMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }))); this.sprite.scale.set(.36, .09, 1); this.sprite.renderOrder = 820; this.sprite.visible = false;
  }
  set(label: Label) {
    const key = `${label.text}|${label.color}|${label.style}`; if (key === this.key) return; this.key = key;
    const g = this.canvas.getContext('2d')!, claim = label.style === 'claim', mark = label.style === 'found' ? '✔ ' : ''; g.clearRect(0, 0, 320, 80);
    g.font = '900 40px "Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif'; let text = `${mark}${label.text}`; while (g.measureText(text).width > 270 && text.length > 4) text = `${text.slice(0, -2)}…`;
    const width = Math.min(312, g.measureText(text).width + 44), x = (320 - width) / 2;
    g.beginPath(); g.roundRect(x, 8, width, 60, 30); g.fillStyle = claim ? 'rgba(5,7,26,.72)' : label.color; g.fill(); g.lineWidth = 6; g.strokeStyle = claim ? label.color : '#05071a'; if (claim) g.setLineDash([12, 8]); else g.setLineDash([]); g.stroke();
    g.fillStyle = claim ? label.color : '#05071a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 160, 40); this.texture.needsUpdate = true; this.sprite.material.opacity = label.style === 'found' ? .78 : 1;
  }
}
function burstTexture(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128; const g = canvas.getContext('2d')!, glow = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(.35, 'rgba(255,255,255,.55)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 18 : 62, a = i / 16 * PI * 2; g[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill();
  return scope.own(new CanvasTexture(canvas));
}

export type World = ReturnType<typeof buildWorld>;
export function buildWorld(scope: ResourceScope, parent: Object3D, role: Role, sfx: XrSfx) {
  const shared = scope.own(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })), room = buildRoom(scope, parent, shared), group = room.group, loud = role !== 'phone';
  const eyes = faceShape();
  const slots = PLACES.map(place => {
    const node = new Group(), pivot = new Group(), mesh = new Mesh(thingShape(0, 0).geometry, shared), face = new Mesh(eyes, shared);
    node.position.set(...place.p); node.rotation.y = place.yaw; node.visible = false; pivot.add(mesh, face); node.add(pivot); group.add(node);
    return { node, pivot, mesh, face, look: null as Look | null, h: .2, flip: 0, size: 1, grin: 0, pop: 0, shake: 0, nope: 0 };
  });
  // Names read from across a room on the TV: drawn larger there.
  const tags = Array.from({ length: 18 }, () => { const tag = new Tag(scope); group.add(tag.sprite); return tag; }), tagSize = role === 'tv' ? 1.4 : role === 'phone' ? 1.2 : 1;
  const hoop = scope.own(new RingGeometry(.86, 1, 40)), rings = Array.from({ length: 6 }, () => { const mesh = new Mesh(hoop, scope.own(new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide }))); mesh.renderOrder = 800; mesh.visible = false; group.add(mesh); return mesh; });
  // Names and rings are for whoever stands outside the wearer: the TV's small first-person view leaves them out.
  if (role !== 'wearer') for (const item of [...tags.map(tag => tag.sprite), ...rings]) item.layers.set(THIRD_LAYER);
  const spark = burstTexture(scope), bursts = Array.from({ length: 10 }, () => { const sprite = new Sprite(scope.own(new SpriteMaterial({ map: spark, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, fog: false, toneMapped: false }))); sprite.visible = false; sprite.renderOrder = 810; group.add(sprite); return { sprite, age: 1, life: .6, size: .5 }; });
  const burst = (slot: number, color: string, size = .55, life = .6) => { const item = bursts.reduce((oldest, next) => next.age / next.life > oldest.age / oldest.life ? next : oldest), [x, y, z] = PLACES[slot].p; item.age = 0; item.life = life; item.size = size; item.sprite.material.color.set(color); item.sprite.position.set(x, y + (slots[slot].look ? lookHeight(slots[slot].look!) / 2 : .1), z); item.sprite.visible = true; };

  // The wearer as everyone else sees them: head and glasses, shoulders in their own colour, hands, and a beam along the pointing ray.
  const avatar = new Group(), skin = scope.own(new MeshLambertMaterial({ color: '#ffd9a8' })), coat = scope.own(new MeshLambertMaterial({ color: '#28c6e7' })), lens = scope.own(new MeshBasicMaterial({ color: '#05071a' })), light = scope.own(new MeshBasicMaterial({ color: '#ffe58a', transparent: true, opacity: .6, depthWrite: false }));
  const head = new Group(), skull = new Mesh(scope.own(new SphereGeometry(.125, 18, 14)), skin), visor = new Mesh(scope.own(new BoxGeometry(.25, .075, .1)), lens), shine = new Mesh(scope.own(new BoxGeometry(.2, .02, .012)), light);
  visor.position.set(0, .02, -.085); shine.position.set(0, .03, -.138); head.add(skull, visor, shine);
  const body = new Mesh(scope.own(new CapsuleGeometry(.18, .5, 4, 12)), coat), palm = scope.own(new SphereGeometry(.05, 10, 8)), hands = [new Mesh(palm, skin), new Mesh(palm, skin)], beam = new Mesh(scope.own(new BoxGeometry(.022, .022, 1).translate(0, 0, -.5)), light);
  avatar.add(head, body, ...hands, beam); avatar.traverse(child => child.layers.set(THIRD_LAYER)); avatar.visible = false; if (role !== 'wearer') group.add(avatar);

  const aim = new Vector3(), FORWARD = new Vector3(0, 0, -1), turn = new Quaternion(), mine = new Quaternion(), tint = new Color();
  let seen = 0, turnId = -1, stage: View['stage'] | 'none' = 'none', phase = '', ticked = 0, wasShut = true;
  const world = {
    group, room, slots, avatar, head,
    /** The slot the wearer's head points at (within 12 degrees), or -1. */
    gaze: -1,
    /** How hard this screen should shake its camera: a wrong accusation thumps. */
    thump: 0,
    update(frame: Frame) {
      const { view, looks, pose, seconds, dt, camera } = frame, playing = view.phase === 'live' || view.phase === 'paused';
      if (view.turn !== turnId) { turnId = view.turn; seen = 0; for (const slot of slots) slot.shake = slot.nope = 0; }
      const dark = playing && view.stage === 'dark' && !frame.passthrough;
      room.update(looks ? 0 : 1, dark ? 1 : 0, role !== 'wearer', seconds, dt); world.thump = Math.max(0, world.thump - dt * 2.4);

      // Things. A slot that changes while it is on show puffs and pops; one that appears as the blinds go up just appears.
      const shut = !looks;
      slots.forEach((slot, index) => {
        const look = looks?.[index] ?? null, before = slot.look; slot.node.visible = !!look; slot.shake = Math.max(0, slot.shake - dt); slot.nope = Math.max(0, slot.nope - dt); slot.pop = Math.max(0, slot.pop - dt / .45);
        if (!look) { slot.look = null; return; }
        const changed = !before || before.some((value, i) => value !== look[i]);
        if (changed) {
          if (!before || before[0] !== look[0] || before[1] !== look[1]) { const shape = thingShape(look[0], look[1]); slot.mesh.geometry = shape.geometry; slot.h = shape.h; slot.mesh.position.y = -shape.h / 2; slot.face.position.set(0, shape.face[0] - shape.h / 2, shape.face[1] + .004); }
          if (!before || wasShut) { slot.flip = look[3] * PI; slot.size = SIZES[look[2]]; slot.grin = look[4]; }
          else { slot.pop = 1; burst(index, frame.puff?.(index) ?? '#fff6e5'); }
          slot.look = [...look] as Look;
        }
        slot.flip += (look[3] * PI - slot.flip) * ease(dt, .12); slot.size += (SIZES[look[2]] - slot.size) * ease(dt, .11); slot.grin += (look[4] - slot.grin) * ease(dt, .08);
        const wobble = slot.shake > 0 ? Math.sin(seconds * 36 + index) * .2 * Math.min(1, slot.shake * 2.5) : 0, hop = slot.shake > 0 ? Math.abs(Math.sin(seconds * 18 + index)) * .018 : 0, bounce = 1 + Math.sin(slot.pop * PI) * .3;
        slot.pivot.position.y = slot.h * slot.size / 2 + hop; slot.pivot.rotation.set(0, slot.nope > 0 ? Math.sin(seconds * 30) * .5 * slot.nope : 0, slot.flip + wobble); slot.pivot.scale.setScalar(slot.size * bounce);
        slot.face.visible = slot.grin > .02; slot.face.scale.setScalar(Math.max(.02, slot.grin) * (THINGS[look[0]].h < .16 ? .8 : 1));
      });
      wasShut = shut;

      // What just happened: noises for the screens that make them, and what a thing does about it.
      const heading = pose ? yawOf(pose.head.q) : 0, pan = (slot: number) => role === 'wearer' ? Math.max(-1, Math.min(1, -Math.sin(PLACES[slot].yaw + (PLACES[slot].col - 1) * -.2 - heading) * 1.4)) : 0;
      for (const event of view.events) {
        if (event.n <= seen) continue; seen = event.n; const slot = event.s ?? 0;
        if (frame.nowMs - event.t > 2500) continue;
        if (event.k === 'rattle') { slots[slot].shake = TIME.rattleShake / 1000; if (loud) sfx.play('rattle', { pan: pan(slot) }); }
        else if (event.k === 'found') { burst(slot, '#78d955', .8, .8); slots[slot].pop = 1; if (loud) sfx.play('found', { pan: pan(slot) }); }
        else if (event.k === 'wrong') { burst(slot, '#ff5748', .7, .5); slots[slot].nope = .7; world.thump = 1; if (loud) sfx.play('wrong', { pan: pan(slot) }); }
        else if (event.k === 'meddle') { if (shut) room.shudder(); if (loud) sfx.play(KIND_SOUNDS[event.kind ?? 0]); }
      }
      const now = playing ? view.stage : null;
      if (now !== stage || view.phase !== phase) {
        if (loud && now === 'dark' && stage === 'study') sfx.play('lightsOut'); if (loud && (now === 'hunt' && stage === 'dark' || now === 'study' && stage !== 'study')) sfx.play('lightsOn'); if (loud && view.phase === 'finale' && phase && phase !== 'finale') sfx.play('fanfare');
        stage = now; phase = view.phase;
      }
      if (loud && now === 'hunt' && view.phase === 'live' && view.left <= 5000 && view.left > 0 && Math.ceil(view.left / 1000) !== ticked) { ticked = Math.ceil(view.left / 1000); sfx.play('tick'); }

      // Names, rings and puffs.
      tags.forEach((tag, index) => { const label = frame.labels[index]; tag.sprite.visible = !!label; if (!label) return; tag.set(label); const [x, y, z] = PLACES[label.slot].p, slot = slots[label.slot];
        // In a busy cabinet only the thing being talked about keeps a full-size name.
        tag.sprite.scale.set(.36, .09, 1).multiplyScalar(tagSize * (frame.labels.length > 3 && !frame.marks.some(mark => mark.slot === label.slot) ? .7 : 1)); tag.sprite.position.set(x, y + (slot.look ? slot.h * slot.size : .2) + .075, z); });
      group.getWorldQuaternion(mine).invert(); camera.getWorldQuaternion(turn); turn.premultiply(mine);
      rings.forEach((ring, index) => {
        const mark = frame.marks[index]; ring.visible = !!mark; if (!mark) return;
        const [x, y, z] = PLACES[mark.slot].p, slot = slots[mark.slot], tall = slot.look ? slot.h * slot.size : .2;
        ring.position.set(x, y + tall / 2, z); ring.quaternion.copy(turn); ring.scale.setScalar((mark.size ?? 1) * Math.max(.15, tall * .62 + .05) * (mark.pulse ? 1 + Math.sin(seconds * 6) * .07 : 1)); ring.material.color.set(mark.color); ring.material.opacity = mark.pulse ? .75 + Math.sin(seconds * 6) * .2 : .95;
      });
      for (const item of bursts) { if (!item.sprite.visible) continue; item.age += dt; const k = item.age / item.life; if (k >= 1) { item.sprite.visible = false; continue; } item.sprite.scale.setScalar(item.size * (.25 + k * .9)); item.sprite.material.opacity = (1 - k) ** 1.5; item.sprite.material.rotation = k * 1.2; }

      // The wearer, for cameras that stand outside them.
      world.gaze = -1; avatar.visible = !!pose && role !== 'wearer';
      if (pose) {
        let off = 12; if (looks) for (let slot = 0; slot < SLOTS; slot++) { const angle = gazeOff(pose.head, slot, looks[slot] ? lookHeight(looks[slot]) / 2 : .1); if (angle < off) { off = angle; world.gaze = slot; } }
        if (avatar.visible) {
          const k = ease(dt, .08); head.position.lerp(aim.set(...pose.head.p), k); head.quaternion.slerp(turn.set(...pose.head.q), k); body.position.set(head.position.x, Math.max(.4, head.position.y - .55), head.position.z);
          tint.set(view.roster.find(seat => seat.id === view.wearer)?.color ?? '#28c6e7'); if (!coat.color.equals(tint)) coat.color.copy(tint);
          hands.forEach((mesh, index) => { const side = index ? 'right' : 'left', at = pose.palms?.[side] ?? pose.hands?.[side]; mesh.visible = !!at; if (at) mesh.position.set(...at); });
          beam.position.set(...pose.ray.o); beam.quaternion.setFromUnitVectors(FORWARD, aim.set(...pose.ray.d)); beam.scale.z = pose.select ? 2.2 : 1.5; light.opacity = pose.select ? 1 : .7;
        }
      }
    },
  };
  return world;
}
