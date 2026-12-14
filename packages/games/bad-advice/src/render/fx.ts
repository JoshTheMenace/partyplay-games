/**
 * What flies about: confetti when it works; a blob of custard (or whatever a plant spits), smoke, dust and steam when it
 * does not; and the splat on the wearer's visor. All pooled: nothing is created after the scene is built.
 */
import { AdditiveBlending, BoxGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, SphereGeometry, SpriteMaterial, Vector3 } from 'three';
import { scopedSprite } from '../../../../party-3d/src/index';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { CORAL, CREAM, GRAPE, LIME, PI, SUN, clamp, paintTexture } from './kit';

const PIECES = 64, PUFFS = 7, PARTY = [SUN, CORAL, LIME, '#3f8cff', GRAPE, CREAM];
export type Fx = ReturnType<typeof buildFx>;
export function buildFx(scope: ResourceScope, parent: Object3D, reduced: boolean, wearer: boolean) {
  const group = new Group(); parent.add(group); scope.defer(() => group.removeFromParent());
  // Confetti: one instanced mesh.
  const confetti = scope.own(new InstancedMesh(scope.own(new BoxGeometry(.045, .004, .028)), scope.own(new MeshBasicMaterial({ toneMapped: false })), PIECES)), dummy = new Object3D(), tone = new Color();
  const bits = Array.from({ length: PIECES }, () => ({ p: new Vector3(), v: new Vector3(), spin: new Vector3(), age: 9, life: 1 }));
  confetti.instanceMatrix.setUsage(DynamicDrawUsage); confetti.frustumCulled = false; confetti.visible = false; group.add(confetti);
  for (let i = 0; i < PIECES; i++) confetti.setColorAt(i, tone.set(PARTY[i % PARTY.length]));
  // Puffs: soft round sprites for steam, smoke, dust and splatter.
  const soft = scope.own(paintTexture(64, 64, g => { const glow = g.createRadialGradient(32, 32, 2, 32, 32, 31); glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(.55, 'rgba(255,255,255,.7)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, 64, 64); }));
  const puffs = Array.from({ length: PUFFS }, () => { const sprite = scopedSprite(scope, scope.own(new SpriteMaterial({ map: soft, transparent: true, depthWrite: false, fog: false, toneMapped: false }))); sprite.visible = false; sprite.renderOrder = 700; group.add(sprite); return { sprite, v: new Vector3(), age: 1, life: 1, size: .3, grow: 1, fade: 1 }; });
  const burst = scopedSprite(scope, scope.own(new SpriteMaterial({ map: soft, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, fog: false, toneMapped: false }))); burst.visible = false; burst.renderOrder = 720; group.add(burst);
  // The blob: something thrown at the wearer.
  const blob = new Mesh(scope.own(new SphereGeometry(.09, 12, 9)), scope.own(new MeshBasicMaterial({ color: SUN, toneMapped: false }))), from = new Vector3(), to = new Vector3(); blob.visible = false; group.add(blob);
  // The splat on the visor: a blotch with drips, tinted, that slides down and fades. Whoever owns the eyes parents it to them.
  const visor = new Mesh(scope.own(new PlaneGeometry(1, 1)), scope.own(new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, map: scope.own(paintTexture(256, 256, g => {
    g.fillStyle = '#fff'; const dots: [number, number, number][] = [[128, 104, 68], [78, 92, 40], [178, 90, 44], [112, 152, 46], [160, 150, 38], [56, 140, 22], [204, 136, 20], [132, 52, 30], [90, 46, 16], [182, 44, 14]];
    for (const [x, y, r] of dots) { g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); }
    for (const [x, len, w] of [[92, 78, 13], [128, 62, 16], [166, 88, 12], [58, 44, 9], [200, 50, 8]]) { g.beginPath(); g.roundRect(x - w / 2, 150, w, len, w / 2); g.fill(); g.beginPath(); g.arc(x, 150 + len, w * .8, 0, PI * 2); g.fill(); }
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.35)'; for (const [x, y, r] of [[110, 92, 16], [150, 118, 10], [86, 120, 8]]) { g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); }
  })) })));
  visor.renderOrder = 950; visor.visible = false; visor.position.set(.35, -.15, -1.21); visor.scale.setScalar(.62);
  let splatAge = 9, splatLife = 4, flying = 9, flight = .3, landed: (() => void) | null = null, flash = 9;
  const fx = {
    visor,
    /** A handful of paper thrown up from a point. */
    confetti(at: Vector3) { if (reduced) return; confetti.visible = true; for (const bit of bits) { bit.p.copy(at); bit.v.set((Math.random() - .5) * 3.2, 2.2 + Math.random() * 2.6, (Math.random() - .2) * 2.4); bit.spin.set(Math.random() * 9, Math.random() * 9, Math.random() * 9); bit.age = 0; bit.life = 1.8 + Math.random() * 1.2; } },
    /** `count` puffs from a point: `spread` is how far they scatter, `rise` how fast they climb. */
    puff(at: Vector3, color: string, count = 1, size = .4, life = 1.2, spread = .3, rise = .5) {
      if (reduced) return;
      for (let n = 0; n < Math.min(PUFFS, count); n++) {
        const item = puffs.reduce((oldest, next) => next.age / next.life > oldest.age / oldest.life ? next : oldest); item.age = 0; item.life = life * (.7 + Math.random() * .6); item.size = size * (.7 + Math.random() * .6); item.grow = 1.6; item.fade = .85;
        item.sprite.position.copy(at); item.v.set((Math.random() - .5) * spread * 2, rise * (.5 + Math.random()), (Math.random() - .5) * spread * 2); item.sprite.material.color.set(color); item.sprite.visible = true;
      }
    },
    /** A bright pop of light at a point. */
    flash(at: Vector3, color: string, size = 2.4) { if (reduced) return; burst.position.copy(at); burst.material.color.set(color); burst.scale.setScalar(Math.min(1.2, size)); burst.visible = true; flash = 0; },
    /** Throw a blob from one point to another; `onLand` when it gets there. */
    throw(a: Vector3, b: Vector3, color: string, seconds: number, onLand: () => void) { from.copy(a); to.copy(b); blob.material.color.set(color); blob.visible = true; flying = 0; flight = seconds; landed = onLand; },
    /** Cover the visor. */
    splat(color: string, life = 4) { if (reduced) return; visor.material.color.set(color); splatAge = 0; splatLife = Math.min(1.9, life); },
    clear() { splatAge = 9; visor.visible = blob.visible = burst.visible = confetti.visible = false; landed = null; for (const p of puffs) p.sprite.visible = false; },
    update(dt: number) {
      if (confetti.visible) {
        let alive = false;
        bits.forEach((bit, i) => {
          bit.age += dt; const on = bit.age < bit.life; alive ||= on;
          if (on) { bit.v.y -= 5.2 * dt; bit.v.multiplyScalar(1 - 1.4 * dt); bit.p.addScaledVector(bit.v, dt); if (bit.p.y < .02) { bit.p.y = .02; bit.v.set(0, 0, 0); } dummy.position.copy(bit.p); dummy.rotation.set(bit.spin.x * bit.age, bit.spin.y * bit.age, bit.spin.z * bit.age); dummy.scale.setScalar(clamp((bit.life - bit.age) * 3)); }
          else dummy.scale.setScalar(0);
          dummy.updateMatrix(); confetti.setMatrixAt(i, dummy.matrix);
        });
        confetti.instanceMatrix.needsUpdate = true; confetti.visible = alive;
      }
      for (const item of puffs) { if (!item.sprite.visible) continue; item.age += dt; const k = item.age / item.life; if (k >= 1) { item.sprite.visible = false; continue; } item.sprite.position.addScaledVector(item.v, dt); item.v.multiplyScalar(1 - 1.2 * dt); item.sprite.scale.setScalar(item.size * (.5 + k * item.grow)); item.sprite.material.opacity = item.fade * (1 - k) ** 1.3; }
      if (burst.visible) { flash += dt; burst.material.opacity = Math.max(0, 1 - flash / .35); if (flash > .35) burst.visible = false; }
      if (blob.visible) { flying += dt; const k = clamp(flying / flight); blob.position.lerpVectors(from, to, k); blob.position.y += Math.sin(k * PI) * .18; // Only the third-person camera sees the last half metre of the flight.
        blob.scale.setScalar((.7 + k * .9) * (wearer ? clamp((blob.position.distanceTo(to) - .48) * 5) : 1)); if (k >= 1) { blob.visible = false; landed?.(); landed = null; } }
      splatAge += dt; visor.visible = splatAge < splatLife;
      if (visor.visible) { const k = splatAge / splatLife; visor.position.y = -.13 - k * k * .32; visor.scale.set(.83 * (1 + Math.min(1, splatAge / .12) * .1), .83 * (1 + k * .35), 1); visor.material.opacity = clamp(splatAge / .06) * (1 - clamp((k - .55) / .45)) * .68; }
    },
  };
  return fx;
}
