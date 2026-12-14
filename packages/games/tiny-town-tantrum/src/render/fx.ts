/**
 * Toy effects: dust puffs and confetti that swell and shrink (nothing fades, so nothing needs sorting), shock rings on the
 * ground, and comic words that pop where something happened. Pools of instances; three draw calls and a few sprites.
 */
import { AdditiveBlending, CanvasTexture, Color, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, RingGeometry, SRGBColorSpace, SpriteMaterial, type Object3D } from 'three';
import { scopedSprite } from '../../../../party-3d/src/index';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { place } from './kit';

type Puff = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; gravity: number; color: Color };
type Ring = { x: number; z: number; age: number; life: number; reach: number; color: Color };
export const WORDS = {
  splat: ['SPLAT!', '#ff5748'], bonk: ['BONK!', '#ffd24a'], whee: ['WHEEE!', '#28c6e7'], yoink: ['YOINK!', '#b58aff'],
  zap: ['ZAP!', '#ffe14a'], pop: ['POP!', '#78d955'], ouch: ['OUCH!', '#ff9f43'], crunch: ['CRUNCH!', '#ff7eb6'],
  charge: ['+1', '#ffe14a'], phew: ['PHEW!', '#78d955'], mega: ['MEGA!', '#ff7943'], block: ['BLOCK!', '#40d6aa'],
  warp: ['WARP!', '#bd82ff'], double: ['+2', '#ffd24a'], star: ['STAR!', '#ffd24a'],
} as const;
export type Word = keyof typeof WORDS;
const DUST = new Color('#fff3dc'), CONFETTI = ['#ff5748', '#28c6e7', '#ffd24a', '#b58aff', '#78d955', '#fff6e5'].map(value => new Color(value)), MAX_PUFFS = 220, MAX_RINGS = 14;

function wordTexture(text: string, color: string) {
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 160; const c = canvas.getContext('2d')!;
  c.font = `${text.length > 6 ? 78 : 96}px "Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.translate(192, 84); c.rotate(-.07); c.lineWidth = 22; c.strokeStyle = '#1a1f52'; c.strokeText(text, 0, 0, 346); c.lineWidth = 9; c.strokeStyle = '#ffffff'; c.strokeText(text, 0, 0, 346); c.fillStyle = color; c.fillText(text, 0, 0, 346);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; return texture;
}
/** `words` scales the comic words: a phone's lens sits a hand's width from the action, where a full-size word would not fit the screen. */
export function buildFx(scope: ResourceScope, parent: Object3D, words = 1, slots = 6) {
  const puffs = new InstancedMesh(scope.own(new IcosahedronGeometry(1)), scope.own(new MeshLambertMaterial({ color: '#ffffff', flatShading: true })), MAX_PUFFS);
  const rings = new InstancedMesh(scope.own(new RingGeometry(.84, 1, 44).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#ffffff', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false })), MAX_RINGS);
  for (const mesh of [puffs, rings]) { mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; parent.add(mesh); scope.defer(() => { mesh.removeFromParent(); mesh.dispose(); }); }
  rings.renderOrder = 4;
  const livePuffs: Puff[] = [], liveRings: Ring[] = [], faded = new Color(), textures = new Map<Word, CanvasTexture>();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sprites = Array.from({ length: slots }, () => { const sprite = scopedSprite(scope, scope.own(new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false }))); sprite.visible = false; sprite.renderOrder = 30; parent.add(sprite); return { sprite, age: 9, size: .1, x: 0, y: 0, z: 0 }; });
  scope.defer(() => { for (const item of sprites) item.sprite.removeFromParent(); for (const texture of textures.values()) texture.dispose(); });
  // The display font may arrive after the first word was drawn: redraw then.
  void document.fonts?.ready.then(() => { for (const texture of textures.values()) texture.dispose(); textures.clear(); });
  let seed = 7; const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  return {
    /** Dust thrown outward along the ground. */
    dust(x: number, z: number, count: number, speed: number, size = .012, y = .004, color = DUST) {
      if (reduced) return;
      for (let i = 0; i < count; i++) { const angle = (i + random()) / count * Math.PI * 2, push = speed * (.6 + random() * .6); livePuffs.push({ x: x + Math.sin(angle) * .02, y, z: z + Math.cos(angle) * .02, vx: Math.sin(angle) * push, vy: .05 + random() * .12, vz: Math.cos(angle) * push, age: 0, life: .45 + random() * .35, size: size * (.7 + random() * .7), gravity: 0, color }); }
    },
    /** Bits flung up and out, falling back: confetti, stars, splinters. */
    burst(x: number, y: number, z: number, count: number, speed = .5, size = .006, colors: readonly Color[] = CONFETTI) {
      if (reduced) return;
      for (let i = 0; i < count; i++) { const angle = random() * Math.PI * 2, push = speed * (.3 + random() * .7); livePuffs.push({ x, y, z, vx: Math.sin(angle) * push * .6, vy: push * (.7 + random() * .9), vz: Math.cos(angle) * push * .6, age: 0, life: .7 + random() * .5, size: size * (.7 + random() * .6), gravity: 2.4, color: colors[i % colors.length] }); }
    },
    ring(x: number, z: number, reach: number, color: string, life = .45) { liveRings.push({ x, z, age: 0, life, reach, color: new Color(color) }); },
    word(word: Word, x: number, y: number, z: number, size = .1) {
      if (sprites.some(item => item.age < .29 && Math.hypot(item.x - x, item.z - z) < .17 && item.size >= size * words)) return;
      const slot = sprites.reduce((oldest, item) => item.age > oldest.age ? item : oldest);
      let texture = textures.get(word); if (!texture) { const [text, color] = WORDS[word]; texture = wordTexture(text, color); textures.set(word, texture); }
      slot.sprite.material.map = texture; slot.sprite.material.needsUpdate = true; Object.assign(slot, { age: 0, size: size * words, x, y, z });
    },
    update(dt: number) {
      while (livePuffs.length > MAX_PUFFS) livePuffs.shift();
      let count = 0;
      for (let i = livePuffs.length - 1; i >= 0; i--) {
        const puff = livePuffs[i]; puff.age += dt; if (puff.age >= puff.life) { livePuffs.splice(i, 1); continue; }
        const drag = puff.gravity ? 1 : Math.exp(-dt * 4.5); puff.vx *= drag; puff.vz *= drag; puff.vy = puff.gravity ? puff.vy - puff.gravity * dt : puff.vy * drag;
        puff.x += puff.vx * dt; puff.y = Math.max(.002, puff.y + puff.vy * dt); puff.z += puff.vz * dt;
        const k = puff.age / puff.life, swell = Math.min(1, k * 7) * (1 - k * k);
        puffs.setMatrixAt(count, place(puff.x, puff.y, puff.z, puff.age * 5, puff.size * swell, puff.size * swell, puff.size * swell, puff.age * 7)); puffs.setColorAt(count++, puff.color);
      }
      puffs.count = count; puffs.instanceMatrix.needsUpdate = true; if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
      count = 0;
      for (let i = liveRings.length - 1; i >= 0; i--) {
        const ring = liveRings[i]; ring.age += dt; if (ring.age >= ring.life || count >= MAX_RINGS) { liveRings.splice(i, 1); continue; }
        const k = ring.age / ring.life, out = 1 - (1 - k) ** 3;
        rings.setMatrixAt(count, place(ring.x, .004, ring.z, 0, ring.reach * (.25 + out * .75))); rings.setColorAt(count++, faded.copy(ring.color).multiplyScalar((1 - k) ** 1.5));
      }
      rings.count = count; rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      for (const item of sprites) {
        item.age += dt; const k = item.age / 1.1; item.sprite.visible = k < 1; if (k >= 1) continue;
        // In with a bounce, drifting up, out with a shrink.
        const scale = item.size * (reduced ? 1 : k < .16 ? 1.25 * Math.sin(k / .16 * Math.PI / 2) : k < .28 ? 1.25 - (k - .16) / .12 * .25 : k > .8 ? (1 - k) / .2 : 1);
        item.sprite.position.set(item.x, item.y + (reduced ? 0 : k * .05), item.z); item.sprite.scale.set(scale * 2.4, scale, 1);
      }
    },
  };
}
export type Fx = ReturnType<typeof buildFx>;
