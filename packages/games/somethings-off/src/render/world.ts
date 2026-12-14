/** Cabinet, exhibits and public effects shared by the TV and glasses. */
import { AdditiveBlending, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Quaternion, RingGeometry, SpriteMaterial, type Camera } from 'three';
import { scopedSprite } from '../../../../party-3d/src/index';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import type { XrSfx } from '../../../../party-xr/src/sfx';
import { XrPanel } from '../../../../party-xr/src/ui';
import { COLS, KINDS, PLACES, SEALS, SIZES, SLOTS, TIME, lookHeight, sameLook, type Look, type View } from '../model';
import { revealNow, sealText, type Mark } from '../show';
import { buildRoom } from './room';
import { GOLD, WHITE, at, ball, box, faceShape, merge, releaseShapes, ring, thingShape, type Part } from './things';

type Frame = {
  view: View; looks: readonly Look[] | null; pose: XrPose | null;
  nowMs: number; seconds: number; dt: number; camera: Camera; marks: Mark[];
  passthrough?: boolean;
};
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), PI = Math.PI;
function burstTexture(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128; const g = canvas.getContext('2d')!, glow = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(.35, 'rgba(255,255,255,.55)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 18 : 62, a = i / 16 * PI * 2; g[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill();
  return scope.own(new CanvasTexture(canvas));
}

/** Each accessory costs at most one draw call, however many exhibits wear it. */
function accessories(scope: ResourceScope, group: Group, material: MeshLambertMaterial) {
  const halo = scope.own(merge([
    [at(ring(.065, .007), [0, 0, 0], [1.32, 0, -.12]), '#ffdd49'],
    [at(ball(.012, 7), [.045, .008, -.04], [0, 0, -.3], [.6, 1.65, .6]), WHITE],
  ]));
  const wings = scope.own(merge([-1, 1].flatMap((side): Part[] => [0, 1, 2].map((i): Part => [
    at(ball(.028, 8), [side * (.099 - i * .006), .028 - i * .023, .009], [0, 0, side * (-.64 - i * .26)], [.56, 1.96 - i * .2, .42]),
    i === 1 ? '#ffda86' : WHITE,
  ]))));
  const attachments = [faceShape(), halo, wings].map(shape => {
    const mesh = scope.own(new InstancedMesh(shape, material, SLOTS));
    mesh.frustumCulled = false; group.add(mesh);
    return mesh;
  });
  const matrix = new Matrix4(), dummy = new Object3D();
  return {
    reset() { for (const mesh of attachments) mesh.count = 0; },
    attach(trim: number, node: Group, pivot: Group, h: number, front: [number, number], size: number, t: number) {
      const mesh = attachments[trim - 1];
      dummy.rotation.set(0, 0, 0);
      if (trim === 1) {
        dummy.position.set(0, front[0] - h / 2, front[1] + .006);
        dummy.scale.setScalar(h < .16 ? .78 : 1);
        pivot.updateMatrix();
        matrix.multiplyMatrices(node.matrix, pivot.matrix);
      } else {
        matrix.copy(node.matrix);
        dummy.position.set(0, pivot.position.y + (trim === 2 ? h * size / 2 + .03 + .005 * Math.sin(t * 3) : h * .09), 0);
        dummy.rotation.set(trim === 2 ? .05 : Math.sin(t * 4) * .14, pivot.rotation.y, (trim === 2 ? .08 : .035) * Math.sin(t * 2));
        dummy.scale.setScalar(trim === 2 ? Math.min(1.16, size) : Math.min(1.02, .87 + size * .14));
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++, matrix.multiply(dummy.matrix));
    },
    finish() { for (const mesh of attachments) { mesh.visible = mesh.count > 0; if (mesh.visible) mesh.instanceMatrix.needsUpdate = true; } },
  };
}

export function buildWorld(scope: ResourceScope, parent: Object3D, role: 'wearer' | 'tv', sfx: XrSfx) {
  const shared = scope.own(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  const room = buildRoom(scope, parent, shared), group = room.group, trim = accessories(scope, group, shared);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  scope.defer(releaseShapes);
  const slots = PLACES.map(place => {
    const node = new Group(), pivot = new Group(), mesh = new Mesh(thingShape(0, 0).geometry, shared);
    node.position.set(...place.p); node.rotation.y = place.yaw; node.updateMatrix(); node.matrixAutoUpdate = false;
    node.visible = false; pivot.add(mesh); node.add(pivot); group.add(node);
    return { node, pivot, mesh, look: null as Look | null, h: .2, face: [0, 0] as [number, number], flip: 0, size: 1, pop: 0, shake: 0, nope: 0 };
  });
  const seals = Array.from({ length: SEALS }, () => {
    const material = scope.own(new MeshBasicMaterial({ color: GOLD }));
    const rail = new Mesh(scope.own(box(.966, .021, .014)), material), panel = scope.own(new XrPanel(.252, .096, { overlay: false, density: 1850 }));
    const node = new Group();
    panel.mesh.position.set(0, -.012, .012); node.add(rail, panel.mesh); group.add(node);
    return { node, material, panel };
  });
  const checks = scope.own(new InstancedMesh(scope.own(box(.165, .021, .017)), scope.own(new MeshBasicMaterial()), SLOTS));
  checks.frustumCulled = false;
  group.add(checks);
  const tint = new Color(), pin = new Object3D();
  const flag = (slot: number, color: string) => {
    const place = PLACES[slot];
    pin.position.set(...place.p); pin.rotation.y = place.yaw;
    pin.translateZ(.13); pin.translateY(-.014); pin.updateMatrix();
    checks.setMatrixAt(checks.count, pin.matrix); checks.setColorAt(checks.count++, tint.set(color));
  };
  const hoop = scope.own(new RingGeometry(.86, 1, 40)), rings = Array.from({ length: 6 }, () => { const mesh = new Mesh(hoop, scope.own(new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide }))); mesh.renderOrder = 800; mesh.visible = false; group.add(mesh); return mesh; });
  const spark = burstTexture(scope), bursts = Array.from({ length: 10 }, () => { const sprite = scopedSprite(scope, scope.own(new SpriteMaterial({ map: spark, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, fog: false, toneMapped: false }))); sprite.visible = false; sprite.renderOrder = 810; group.add(sprite); return { sprite, age: 1, life: .6, size: .5 }; });
  const burst = (slot: number, color: string, size = .55, life = .6) => { const item = bursts.reduce((oldest, next) => next.age / next.life > oldest.age / oldest.life ? next : oldest), [x, y, z] = PLACES[slot].p; item.age = 0; item.life = life; item.size = size; item.sprite.material.color.set(color); item.sprite.position.set(x, y + (slots[slot].look ? lookHeight(slots[slot].look!) / 2 : .1), z); item.sprite.visible = true; };
  const turn = new Quaternion(), mine = new Quaternion();
  let seen = 0, turnId = -1, stage: View['stage'] = null, phase = '', ticked = 0, shown = -1, lastRattle = -Infinity;
  const world = {
    room, thump: 0,
    update(frame: Frame) {
      const { view, looks, pose, seconds, nowMs, dt, camera, marks } = frame, still = reduced.matches;
      const dark = view.stage === 'dark' && !frame.passthrough;
      room.update(looks ? 0 : 1, dark ? 1 : 0, role === 'tv', seconds, dt, view.collection, still);
      world.thump = Math.max(0, world.thump - dt * 2.4);
      if (view.turn !== turnId) {
        turnId = view.turn; seen = ticked = 0; shown = -1;
        for (const slot of slots) slot.shake = slot.nope = slot.pop = 0;
      }

      // Never pop a changed piece when the shutters open. The reveal animates each trick in turn.
      trim.reset();
      slots.forEach((slot, index) => {
        // While the cloth rolls down, keep the last *public* look in place behind it.
        const before = slot.look, look = looks?.[index] ?? (view.stage === 'dark' && !room.covered ? before : null);
        slot.node.visible = !!look;
        slot.shake = Math.max(0, slot.shake - dt);
        slot.nope = Math.max(0, slot.nope - dt);
        slot.pop = Math.max(0, slot.pop - dt / .44);
        if (!look) { slot.look = null; return; }
        if (!before || !sameLook(before, look)) {
          if (!before || before[0] !== look[0] || before[1] !== look[1]) {
            const shape = thingShape(look[0], look[1]);
            slot.mesh.geometry = shape.geometry; slot.h = shape.h;
            slot.mesh.position.y = -shape.h / 2;
            slot.face = shape.face;
          }
          if (!before || phase !== 'recap' || still) { slot.flip = look[3] * PI; slot.size = SIZES[look[2]]; }
          else { slot.pop = 1; burst(index, '#ffefaf'); }
          slot.look = look;
        }
        slot.flip += (look[3] * PI - slot.flip) * ease(dt, .11);
        slot.size += (SIZES[look[2]] - slot.size) * ease(dt, .12);
        const jolt = slot.shake && !still ? Math.min(1, slot.shake * 2.5) : 0;
        const wobble = Math.sin(seconds * 36 + index) * .22 * jolt, hop = Math.abs(Math.sin(seconds * 18 + index)) * .016 * jolt;
        const bounce = still ? 1 : 1 + Math.sin(slot.pop * PI) * .19;
        slot.pivot.position.y = slot.h * slot.size / 2 + hop;
        slot.pivot.rotation.set(0, still ? 0 : Math.sin(seconds * 30) * .55 * slot.nope, slot.flip + wobble);
        slot.pivot.scale.setScalar(slot.size * bounce);
        if (look[4]) trim.attach(look[4], slot.node, slot.pivot, slot.h, slot.face, slot.size, still ? 0 : seconds + index);
      });
      trim.finish();

      seals.forEach(({ node, material, panel }, index) => {
        const seal = view.seals[index];
        node.visible = !!seal && (view.stage === 'study' || view.stage === 'hunt');
        if (!node.visible) return;
        const [row, count] = seal, place = PLACES[row * COLS + 1];
        node.position.set(...place.p); node.rotation.y = place.yaw; node.translateZ(.116); node.translateY(-.018);
        material.color.set(count === 0 ? '#99f9aa' : '#ffda62');
        // While pointing, the wearer reads one combined label instead of two overlapping cards.
        panel.mesh.visible = role === 'tv' || !marks.some(mark => Math.floor(mark.slot / COLS) === row);
        panel.set({ title: sealText(count), tone: count === 0 ? 'lime' : 'sun' }, frame.passthrough ? 'additive' : 'opaque');
      });
      checks.count = 0;
      if (view.stage === 'hunt') {
        for (const item of view.found) {
          flag(item.a, '#96ffac');
          if (item.b !== undefined) flag(item.b, '#96ffac');
        }
        for (const slot of view.accused) flag(slot, '#ff655b');
        // A visible cue is needed even with sound and motion turned off.
        for (let slot = 0; slot < slots.length; slot++) if (slots[slot].shake > 0 && !view.accused.includes(slot) && !view.found.some(item => item.a === slot || item.b === slot)) flag(slot, '#fff0bd');
      }
      checks.visible = !!checks.count;
      if (checks.count) { checks.instanceMatrix.needsUpdate = true; checks.instanceColor!.needsUpdate = true; }
const heading = pose ? yawOf(pose.head.q) : 0;
      const pan = (slot: number) => Math.max(-1, Math.min(1, -Math.sin(PLACES[slot].yaw + (PLACES[slot].col - 1) * -.2 - (role === 'wearer' ? heading : 0)) * 1.25));
      for (const event of view.events) {
        if (event.n <= seen) continue;
        seen = event.n;
        if (nowMs - event.t > 1900) continue;
        const slot = event.s ?? 0;
        if (event.k === 'rattle') {
          slots[slot].shake = TIME.rattleShake / 1000;
          if (nowMs - lastRattle > 300) {
            lastRattle = nowMs;
            sfx.play('rattle', { pan: pan(slot) });
          }
        } else if (event.k === 'meddle') {
          if (!still) room.shudder();
          sfx.play(KINDS[event.kind!]);
        } else {
          if (event.k === 'found') { burst(slot, '#78d955', .63, .66); slots[slot].pop = 1; }
          if (event.k === 'wrong') { burst(slot, '#ff5748', .57, .5); slots[slot].nope = .7; world.thump = 1; }
          sfx.play(event.k, { pan: event.s === undefined ? 0 : pan(slot) });
        }
      }
      if (stage !== view.stage) {
        if (view.stage === 'dark') sfx.play('lightsOut');
        if (view.stage === 'study' || view.stage === 'hunt') sfx.play('lightsOn');
        stage = view.stage;
      }
      if (view.phase === 'finale' && phase !== 'finale') sfx.play('fanfare');
      phase = view.phase;
      if (stage === 'hunt' && phase === 'live' && view.left <= 5000 && view.left > 0 && Math.ceil(view.left / 1000) !== ticked) {
        ticked = Math.ceil(view.left / 1000);
        if (view.tally.found < view.saboteurs) sfx.play('tick');
      }
      const reveal = revealNow(view, nowMs);
      if (reveal) {
        const item = view.reveal!.items[reveal.index];
        if (item) {
          const color = item.found ? '#78d955' : '#ffae65';
          marks.push({ slot: item.a, color, pulse: true });
          if (item.b !== undefined) marks.push({ slot: item.b, color, pulse: true });
        }
        if (shown !== reveal.made && reveal.made > 0) {
          const changed = view.reveal!.items[reveal.made - 1];
          sfx.play('poof', { pan: pan(changed.a) });
          sfx.play(changed.found ? 'caught' : 'survived');
        }
        shown = reveal.made;
      }
      group.getWorldQuaternion(mine).invert();
      camera.getWorldQuaternion(turn); turn.premultiply(mine);
      rings.forEach((hoop, index) => {
        const mark = marks[index];
        hoop.visible = !!mark;
        if (!mark) return;
        const [x, y, z] = PLACES[mark.slot].p, slot = slots[mark.slot], tall = slot.h * slot.size;
        const pulse = mark.pulse && !still ? Math.sin(seconds * 6) : 0;
        hoop.position.set(x, y + tall / 2, z);
        hoop.quaternion.copy(turn);
        hoop.scale.setScalar(Math.max(.135, tall * .53 + .035) * (1 + pulse * .045));
        hoop.material.color.set(mark.color);
        hoop.material.opacity = .85 + pulse * .12;
      });
      for (const item of bursts) {
        if (!item.sprite.visible) continue;
        item.age += dt;
        const k = item.age / item.life;
        if (k >= 1) { item.sprite.visible = false; continue; }
        item.sprite.scale.setScalar(item.size * (still ? .6 : .25 + k * .9));
        item.sprite.material.opacity = (1 - k) ** 1.5;
        item.sprite.material.rotation = still ? 0 : k * 1.2;
      }
    },
  };
  return world;
}
