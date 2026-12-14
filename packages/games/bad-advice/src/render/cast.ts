/**
 * Who is in the workshop: the wearer as everyone else sees them, the computer advisers and what they say, the flags the
 * advisers plant over things, and the name cards of the accusation. Drawn from what the screen was sent, nothing more.
 */
import { CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, SphereGeometry, SpriteMaterial, Vector3, type BufferGeometry, type Object3D } from 'three';
import { scopedSprite } from '../../../../party-3d/src/index';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import { CARD, PERCH, cardPlace } from '../model';
import { BRASS, CORAL, CREAM, CUSTARD, DARK_BRASS, FONT, INK, IRON, PI, SOOT, STEEL, SUN, at, ball, box, clamp, cone, contactPatch, cyl, dome, ease, lathe, merge, pop, ring, type Part } from './kit';

/** Drawn by third-person cameras only (the TV's wide shot): the wearer's avatar. */
export const THIRD_LAYER = 7;
/** Drawn only by the TV's little first-person view: what is stuck to the wearer's visor. */
export const EYES_LAYER = 8;
export type Mess = 'custard' | 'goo' | 'soot' | 'jam' | 'honey' | null;
const GOO = '#7bd34e', FORWARD = new Vector3(0, 0, -1), BODY = 'Nunito, system-ui, sans-serif';

/** The wearer: a head in brass goggles on a long coat of their own colour, arms out to wherever the glasses see their hands, a beam along the pointing ray. */
export function buildAvatar(scope: ResourceScope, parent: Object3D) {
  const group = new Group(), skin = scope.own(new MeshLambertMaterial({ color: '#ffd9a8' })), coat = scope.own(new MeshLambertMaterial({ color: '#28c6e7', side: DoubleSide })), shared = scope.own(new MeshLambertMaterial({ vertexColors: true })), light = scope.own(new MeshBasicMaterial({ color: '#ffe58a', transparent: true, opacity: .6, depthWrite: false })), slop = scope.own(new MeshLambertMaterial({ color: CUSTARD }));
  const head = new Group(), skull = new Mesh(scope.own(merge([[ball(.125, 18), '#ffffff'], [at(ball(.036, 8), [-.126, -.012, .01]), '#ffffff'], [at(ball(.036, 8), [.126, -.012, .01]), '#ffffff']])), skin), mouth = new Mesh(scope.own(new SphereGeometry(.022, 10, 8)), scope.own(new MeshBasicMaterial({ color: INK })));
  // The cover's swept white hair, cyan goggles and worried eyebrows read in a reaction close-up.
  const face: Part[] = [
    [at(ball(.14, 14), [0, .055, .048], [0, 0, 0], [1.1, 1, .84]), '#e5cdbf'],
    [at(ball(.028, 10), [0, -.024, -.134]), '#ed965e'],
    [at(box(.258, .032, .018), [0, .022, -.123]), INK],
    [at(box(.28, .04, .18), [0, .02, .014]), DARK_BRASS],
  ];
  for (let i = 0; i < 11; i++) {
    const theta = i / 11 * 2 * PI;
    face.push([at(ball(.065, 9), [.114 * Math.cos(theta), .117 + .024 * Math.cos(3 * theta), .104 * Math.sin(theta)], [-.24, -theta, -.61], [1.15, 1.32, .91]), i % 2 ? '#f5e2d3' : '#fff1de']);
  }
  for (const side of [-1, 1]) {
    const x = side * .06;
    face.push(
      [at(cyl(.061, .061, .045, 18), [x, .02, -.124], [PI / 2, 0, 0]), '#303345'],
      [at(ring(.055, .006, PI * 2, 18), [x, .02, -.147]), '#60ffe3'],
      [at(ball(.04, 12), [x, .02, -.141], [0, 0, 0], [1, 1.1, .41]), CREAM],
      [at(ball(.021, 10), [x * .9, .009, -.157], [0, 0, 0], [.89, 1, .4]), INK],
      [at(ball(.007, 6), [x * .9 + .008, .016, -.164]), '#ffffff'],
      [at(ball(.031, 8), [x, .079, -.146], [0, 0, -side * .26], [1.12, .29, .41]), '#4e251c'],
      [at(cyl(.043, .043, .032, 12), [side * .136, .02, -.016], [0, 0, PI / 2]), BRASS],
      [at(ring(.033, .006, PI * 2, 12), [side * .155, .02, -.016], [0, PI / 2, 0]), '#60ffe3'],
    );
  }
  const goggles = new Mesh(scope.own(merge(face)), shared);
  // Whatever just landed on them: a dollop on the head with drips down the face.
  const cap = new Mesh(scope.own(merge([[at(dome(.197, 14), [0, .085, 0], [0, 0, 0], [1, .75, 1]), '#ffffff'], [at(ball(.05, 8), [-.07, .055, -.175], [0, 0, 0], [1, 1.5, .7]), '#ffffff'], [at(ball(.045, 8), [.06, .016, -.162], [0, 0, 0], [1, 1.9, .7]), '#ffffff'], [at(ball(.04, 8), [.12, .0, -.02], [0, 0, 0], [.7, 1.6, 1]), '#ffffff'], [at(ball(.04, 8), [-.125, -.01, .02], [0, 0, 0], [.7, 1.4, 1]), '#ffffff']])), slop);
  cap.visible = false; mouth.position.set(0, -.068, -.108); head.add(skull, goggles, cap, mouth);
  // The coat stands on the floor under the head and stretches to its height; the collar, buttons, belt and boots are not theirs to colour.
  const figure = new Group(), robe = new Mesh(scope.own(lathe([[0, .1], [.25, .1], [.27, .14], [.19, .62], [.18, .95], [.215, 1.22], [.2, 1.34], [.1, 1.41], [0, 1.41]], 18)), coat);
  const trim = new Mesh(scope.own(merge([[at(ring(.107, .042, PI * 2, 16), [0, 1.41, 0], [PI / 2, 0, 0]), '#b8243b'],
    [at(ring(.098, .031, PI * 2, 16), [0, 1.448, 0], [PI / 2, 0, 0]), '#e9473e'],
    [at(box(.094, .28, .026), [.078, 1.283, .193], [.45, 0, .31]), '#cb2830'],
    [at(box(.08, .235, .032), [-.088, 1.289, -.17], [-.36, 0, -.52]), '#fff2d6'],
    [at(box(.08, .235, .032), [.088, 1.289, -.17], [-.36, 0, .52]), '#fff2d6'], [at(ball(.022, 8), [0, 1.2, -.217]), INK], [at(ball(.022, 8), [0, 1.05, -.197]), INK], [at(ball(.022, 8), [0, .9, -.186]), INK], [at(ring(.184, .013, PI * 2, 18), [0, .78, 0], [PI / 2, 0, 0]), INK], [at(box(.07, .055, .03), [0, .78, -.2]), BRASS],
    [at(ball(.09, 10), [-.1, .06, -.12], [0, 0, 0], [1, .6, 1.5]), IRON], [at(ball(.09, 10), [.1, .06, -.12], [0, 0, 0], [1, .6, 1.5]), IRON]])), shared);
  const bib = new Mesh(scope.own(merge([[at(ball(.085, 9), [-.17, 1.31, -.05], [0, 0, 0], [1, .5, 1]), '#ffffff'], [at(ball(.08, 9), [.13, 1.24, -.16], [0, 0, 0], [1, .8, .5]), '#ffffff'], [at(ball(.06, 9), [-.03, 1.02, -.19], [0, 0, 0], [1, 1.5, .4]), '#ffffff'], [at(ball(.07, 9), [.19, 1.3, .04], [0, 0, 0], [1, .5, 1]), '#ffffff'], [at(ball(.045, 8), [.1, .86, -.185], [0, 0, 0], [1, 1.8, .4]), '#ffffff']])), slop);
  const shade = new Mesh(scope.own(new PlaneGeometry(.74, .6).rotateX(-PI / 2)), scope.own(new MeshBasicMaterial({ map: scope.own(contactPatch()), transparent: true, depthWrite: false })));
  shade.position.set(0, .003, -.06);
  bib.visible = false; figure.add(robe, trim, bib, shade);
  const palm = scope.own(merge([[ball(.056, 10), CREAM], [at(ball(.032, 8), [0, .033, -.034]), CREAM], [at(cyl(.055, .045, .032, 10), [0, -.044, 0]), BRASS]]));
  const limb = scope.own(cyl(.042, .057, 1, 9).translate(0, .5, 0));
  const hands = [new Mesh(palm, shared), new Mesh(palm, shared)], arms = Array.from({ length: 4 }, () => new Mesh(limb, coat));
  const beam = new Mesh(scope.own(box(.012, .012, 1).translate(0, 0, -.5)), light);
  group.add(head, figure, ...hands, ...arms, beam); group.traverse(child => child.layers.set(THIRD_LAYER)); group.visible = false; parent.add(group); scope.defer(() => group.removeFromParent());
  const aim = new Vector3(), turn = new Quaternion(), tint = new Color(), flesh = new Color('#ffd9a8'), soot = new Color(SOOT), mine = new Color(), shoulder = new Vector3(), UP = new Vector3(0, 1, 0);
  const elbow = new Vector3(), bend = new Vector3(), axis = new Vector3();
  const sleeve = (arm: Mesh, start: Vector3, end: Vector3) => {
    arm.position.copy(start); axis.subVectors(end, start); arm.scale.y = Math.max(.02, axis.length() + .015);
    arm.quaternion.setFromUnitVectors(UP, axis.normalize());
  };
  let dirt = 0, capSize = 0, gape = 0;
  return {
    group, head,
    /** `drop` lowers the whole figure through the floor (a trapdoor), `hang` has them hold on to its edge; `mess` is what they are wearing. */
    update(pose: XrPose | null, color: string, mess: Mess, drop: number, hang: boolean, seconds: number, dt: number) {
      group.visible = !!pose; if (!pose) return;
      const k = ease(dt, .08), falling = drop > .05 && !hang; head.position.lerp(aim.set(...pose.head.p), k); head.quaternion.slerp(turn.set(...pose.head.q), k);
      const tall = clamp(head.position.y / 1.6, .55, 1.25), yaw = yawOf(pose.head.q); figure.position.set(head.position.x, 0, head.position.z); figure.scale.y = tall; figure.rotation.y += Math.atan2(Math.sin(yaw - figure.rotation.y), Math.cos(yaw - figure.rotation.y)) * ease(dt, .25);
      group.position.y = -drop; group.rotation.z = falling && drop < 1.6 ? Math.sin(seconds * 30) * .05 : 0;
      dirt += ((mess === 'soot' ? 1 : 0) - dirt) * ease(dt, .15); skin.color.copy(flesh).lerp(soot, dirt * .82); coat.color.copy(mine.set(color)).lerp(flesh, .58).lerp(soot, dirt * .75);
      const slopped = !!mess && mess !== 'soot'; capSize += ((slopped ? 1 : 0) - capSize) * ease(dt, slopped ? .06 : .4); cap.visible = bib.visible = capSize > .03; cap.scale.setScalar(Math.max(.03, pop(capSize))); if (slopped) slop.color.set(tint.set(mess === 'goo' ? GOO : mess === 'honey' ? '#ffa933' : mess === 'jam' ? '#f52966' : CUSTARD));
      // A flat little mouth, or a round one when something has just happened to them.
      gape += ((mess || drop > .05 ? 1 : 0) - gape) * ease(dt, .1); mouth.scale.set(1.9 - gape * .7, .4 + gape * 1.3, .5);
      hands.forEach((mesh, index) => {
        const side = index ? 'right' : 'left', spot = pose.palms?.[side] ?? pose.hands?.[side], across = index ? .2 : -.2, cos = Math.cos(figure.rotation.y), sin = Math.sin(figure.rotation.y);
        shoulder.set(figure.position.x + across * cos, 1.27 * tall, figure.position.z - across * sin);
        // Hands the glasses cannot see hang by the coat; hands go up when the floor goes.
        if (hang) aim.set(shoulder.x + across * .5, drop + .05, figure.position.z - .5); else if (falling) aim.set(shoulder.x + across * .6, head.position.y + .3, shoulder.z); else if (spot) aim.set(...spot); else aim.set(shoulder.x + across * .25, .84 * tall, shoulder.z);
        mesh.position.lerp(aim, spot && drop <= .05 ? 1 : ease(dt, .1)); // Bend down and out in the plane perpendicular to the reach.
        axis.subVectors(mesh.position, shoulder);
        const length = axis.length(); axis.normalize();
        bend.set(across * 1.75, -1, .16); bend.addScaledVector(axis, -axis.dot(bend)).normalize();
        elbow.copy(shoulder).lerp(mesh.position, .5).addScaledVector(bend, Math.sqrt(Math.max(.001, .28 ** 2 - (length / 2) ** 2)));
        sleeve(arms[index], shoulder, elbow); sleeve(arms[index + 2], elbow, mesh.position);
        mesh.quaternion.copy(arms[index + 2].quaternion);
      });
      beam.visible = drop <= .05; beam.position.set(...pose.ray.o); beam.quaternion.setFromUnitVectors(FORWARD, aim.set(...pose.ray.d)); beam.scale.z = pose.select ? 1.25 : .9; light.opacity = pose.select ? .95 : .5;
    },
  };
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []; let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${word}` : word; if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next; }
  return line ? [...lines, line] : lines;
}
// A picture drawn before its font arrived is drawn again when it does.
let fonts = 0; if (typeof document !== 'undefined') document.fonts?.addEventListener('loadingdone', () => { fonts++; });
/** A picture that is redrawn only when what it shows changes. */
class Painted {
  readonly canvas = document.createElement('canvas'); readonly texture: CanvasTexture; private key = '';
  constructor(scope: ResourceScope, width: number, height: number) { this.canvas.width = width; this.canvas.height = height; this.texture = scope.own(new CanvasTexture(this.canvas)); this.texture.colorSpace = SRGBColorSpace; this.texture.anisotropy = 4; }
  paint(what: string, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) { const key = `${fonts}|${what}`; if (key === this.key) return; this.key = key; const g = this.canvas.getContext('2d')!; g.clearRect(0, 0, this.canvas.width, this.canvas.height); draw(g, this.canvas.width, this.canvas.height); this.texture.needsUpdate = true; }
}

/** The computer advisers: little propeller robots at their perches by the machine, and their speech bubbles. */
export function buildBots(scope: ResourceScope, parent: Object3D) {
  const shared = scope.own(new MeshLambertMaterial({ vertexColors: true })), blades = scope.own(merge([[at(box(.3, .008, .045), [0, 0, 0]), STEEL], [at(box(.045, .008, .3), [0, 0, 0]), STEEL], [at(cyl(.02, .02, .03, 8), [0, 0, 0]), DARK_BRASS]])), made: BufferGeometry[] = [], plane = scope.own(new PlaneGeometry(.66, .3));
  const bodyOf = (color: string) => { const geometry = merge([[ball(.115, 16), color], [at(cyl(.118, .118, .03, 16), [0, -.03, 0]), CREAM], [at(cyl(.06, .06, .02, 16), [0, .025, .1], [PI / 2 - .1, 0, 0]), CREAM], [at(cyl(.03, .03, .024, 12), [0, .025, .108], [PI / 2 - .1, 0, 0]), INK], [at(ball(.009, 6), [.012, .036, .12]), CREAM],
    [at(cyl(.008, .008, .08, 6), [0, .15, 0]), DARK_BRASS], [at(ball(.03, 8), [-.13, -.02, .02]), DARK_BRASS], [at(ball(.03, 8), [.13, -.02, .02]), DARK_BRASS], [at(cone(.05, .07, 10), [0, -.14, 0], [PI, 0, 0]), DARK_BRASS], [at(box(.07, .012, .01), [0, -.035, .112]), INK]]); made.push(geometry); return geometry; };
  scope.defer(() => { for (const geometry of made) geometry.dispose(); });
  const bots = PERCH.map((perch, index) => {
    const node = new Group(), body = new Mesh(blades, shared), prop = new Mesh(blades, shared), art = new Painted(scope, 660, 300), bubble = new Mesh(plane, scope.own(new MeshBasicMaterial({ map: art.texture, transparent: true, depthWrite: false, fog: false, toneMapped: false })));
    prop.position.y = .195; node.add(body, prop); node.position.set(...perch); node.visible = false; body.visible = false;
    // The top one talks out of the side of its mouth: its bubble would otherwise be out of sight above it.
    bubble.position.set(perch[0] + (index === 2 ? .6 : 0), perch[1] + (index === 2 ? -.02 : .36), perch[2] + .04); bubble.lookAt(0, 1.55, 0); bubble.visible = false; bubble.renderOrder = 760; parent.add(node, bubble);
    scope.defer(() => { node.removeFromParent(); bubble.removeFromParent(); });
    return { node, body, prop, art, bubble, color: '', said: '', pop: 0, index };
  });
  return {
    bots,
    /** `cast`: each computer adviser on stage, in perch order, with what it has said (or ''). */
    update(cast: readonly { name: string; color: string; says: string; shy?: boolean }[], seconds: number, dt: number, additive = false) {
      bots.forEach((bot, index) => {
        const who = cast[index]; bot.node.visible = !!who; if (!who) { bot.bubble.visible = false; bot.said = ''; return; }
        if (who.color !== bot.color) { bot.color = who.color; bot.body.geometry = bodyOf(who.color); bot.body.visible = true; }
        if (who.says !== bot.said) { bot.said = who.says; bot.pop = 0; }
        bot.pop = Math.min(1, bot.pop + dt / .35); const [x, y, z] = PERCH[index], talk = who.says && bot.pop < 1 ? Math.sin(bot.pop * PI) * .06 : 0;
        bot.node.position.set(x, y + Math.sin(seconds * 2.1 + index * 2) * .025 + talk - (who.shy ? .05 : 0), z); bot.node.lookAt(0, 1.5, 0); bot.node.rotation.z += Math.sin(seconds * 1.3 + index) * .06; bot.prop.rotation.y = seconds * 26;
        bot.bubble.visible = !!who.says; if (!who.says) return;
        bot.bubble.scale.setScalar(Math.max(.02, pop(bot.pop)));
        bot.art.paint(`${additive}|${who.name}|${who.color}|${who.says}`, (g, w, h) => {
          const tail = index === 2 ? 'left' : 'down', x0 = tail === 'left' ? 46 : 10, y1 = tail === 'down' ? h - 50 : h - 10;
          g.lineJoin = 'round'; g.beginPath(); g.roundRect(x0, 10, w - x0 - 10, y1 - 10, 44); if (tail === 'down') { g.moveTo(w / 2 - 34, y1 - 2); g.lineTo(w / 2, h - 6); g.lineTo(w / 2 + 34, y1 - 2); } else { g.moveTo(x0 + 2, h / 2 - 30); g.lineTo(6, h / 2); g.lineTo(x0 + 2, h / 2 + 30); }
          g.fillStyle = additive ? INK : CREAM; g.fill(); g.lineWidth = 10; g.strokeStyle = who.color; g.stroke(); g.beginPath(); g.roundRect(x0 + 8, 18, w - x0 - 26, y1 - 26, 36); g.fillStyle = additive ? INK : CREAM; g.fill();
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 30px ${BODY}`; g.fillStyle = additive ? SUN : '#6b5a7a'; g.fillText(who.name.toUpperCase(), (x0 + w - 10) / 2, 46);
          for (let size = 64; size >= 30; size -= 4) { g.font = `${size}px ${FONT}`; const lines = wrap(g, who.says, w - x0 - 70); if (lines.length * size * 1.05 > y1 - 84 && size > 30) continue; g.fillStyle = additive ? CREAM : INK; lines.forEach((line, i) => g.fillText(line, (x0 + w - 10) / 2, 68 + (y1 - 78) / 2 + (i - (lines.length - 1) / 2) * size * 1.05)); break; }
        });
      });
    },
  };
}

export type Tag = { at: Vector3; text: string; color: string; style: 'flag' | 'mark' | 'cross' };
/** Small signs over things: an adviser's nudge flag, or a mark only this screen shows. */
export function buildTags(scope: ResourceScope, parent: Object3D, size: number) {
  const tags = Array.from({ length: 8 }, () => { const art = new Painted(scope, 320, 104), sprite = scopedSprite(scope, scope.own(new SpriteMaterial({ map: art.texture, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }))); sprite.renderOrder = 820; sprite.visible = false; parent.add(sprite); scope.defer(() => sprite.removeFromParent()); return { art, sprite, shown: 0, key: '' }; });
  return {
    sprites: tags.map(tag => tag.sprite),
    update(list: readonly Tag[], dt: number, scale = 1, additive = false) {
      tags.forEach((tag, index) => {
        const item = list[index]; tag.sprite.visible = !!item; if (!item) { tag.shown = 0; tag.key = ''; return; }
        const key = `${additive}|${item.text}|${item.color}|${item.style}`; if (key !== tag.key) { tag.key = key; tag.shown = 0; } tag.shown = Math.min(1, tag.shown + dt / .3);
        tag.art.paint(key, (g, w) => {
          g.font = `44px ${FONT}`; const text = item.text, width = Math.min(w - 8, g.measureText(text).width + 48), x = (w - width) / 2, flag = item.style === 'flag' && !additive;
          g.lineJoin = 'round'; g.beginPath(); g.roundRect(x, 6, width, 62, 31); g.moveTo(w / 2 - 16, 66); g.lineTo(w / 2, 96); g.lineTo(w / 2 + 16, 66); g.closePath();
          g.fillStyle = flag ? item.color : 'rgba(10,8,26,.9)'; g.fill(); g.lineWidth = 6; g.strokeStyle = flag ? INK : item.color; g.stroke(); g.beginPath(); g.roundRect(x + 4, 10, width - 8, 54, 27); g.fill();
          g.fillStyle = additive ? CREAM : flag ? INK : item.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 38, 264);
        });
        const k = pop(tag.shown) * size * scale; tag.sprite.position.copy(item.at); tag.sprite.center.set(.5, 0); tag.sprite.scale.set(.3 * k, .0975 * k, 1);
      });
    },
  };
}

export type CardFace = { name: string; color: string; bot: boolean; /** The wearer pointed at this one. */ accused: boolean; /** Once it is told, the card turns over to show it. */ verdict: 'liar' | 'honest' | null; /** How far a pinch on it has got, 0–1. */ fill: number; gain: number | null; /** The wearer is choosing: say how. */ ask: boolean; hot: boolean; drum: boolean; record: string };
type Shown = 'plain' | 'accused' | 'liar' | 'honest';
/** The accusation: a name card for every adviser, floating in front of the wearer. */
export function buildCards(scope: ResourceScope, parent: Object3D) {
  const plane = scope.own(new PlaneGeometry(CARD.w, CARD.h)), cards = Array.from({ length: 7 }, () => { const art = new Painted(scope, 340, 280), mesh = new Mesh(plane, scope.own(new MeshBasicMaterial({ map: art.texture, transparent: true, fog: false, toneMapped: false }))); mesh.visible = false; mesh.renderOrder = 780; parent.add(mesh); scope.defer(() => mesh.removeFromParent()); return { art, mesh, up: 0, flip: 0, hot: 0 }; });
  const draw = (g: CanvasRenderingContext2D, w: number, h: number, face: CardFace, state: Shown, additive: boolean) => {
    const textColor = additive ? CREAM : INK, verdict = state === 'liar' || state === 'honest', paper = additive ? INK : state === 'liar' ? '#ff5748' : state === 'honest' ? '#78d955' : CREAM;
    g.lineJoin = 'round'; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 34); g.fillStyle = paper; g.fill(); g.lineWidth = 12; g.strokeStyle = face.hot && !verdict ? SUN : additive ? face.color : INK; g.stroke();
    g.save(); g.beginPath(); g.roundRect(14, 14, w - 28, h - 28, 28); g.clip(); g.fillStyle = face.color; g.fillRect(0, 0, w, 96); g.fillStyle = 'rgba(26,23,48,.16)'; for (let x = -20; x < w; x += 44) g.fillRect(x, 0, 18, 96); g.restore();
    // A little portrait: a round head on shoulders, or a robot's eye.
    g.fillStyle = INK; g.beginPath(); g.arc(w / 2, 92, 52, 0, PI * 2); g.fill(); g.fillStyle = face.bot ? '#dfe7f5' : '#ffd9a8'; g.beginPath(); g.arc(w / 2, 92, 44, 0, PI * 2); g.fill();
    if (face.bot) { g.fillStyle = INK; g.beginPath(); g.arc(w / 2, 92, 20, 0, PI * 2); g.fill(); g.fillStyle = CREAM; g.beginPath(); g.arc(w / 2 + 7, 85, 6, 0, PI * 2); g.fill(); }
    else { g.fillStyle = INK; for (const side of [-1, 1]) { g.beginPath(); g.arc(w / 2 + side * 16, 86, 6, 0, PI * 2); g.fill(); } g.lineWidth = 6; g.strokeStyle = INK; g.beginPath(); if (state === 'liar') g.arc(w / 2, 118, 16, PI * 1.15, PI * 1.85); else g.arc(w / 2, 100, 18, PI * .15, PI * .85); g.stroke(); }
    if (state === 'liar') { g.fillStyle = INK; for (const side of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + side * 30, 56); g.lineTo(w / 2 + side * 52, 26); g.lineTo(w / 2 + side * 46, 66); g.fill(); } }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = textColor;
    for (let size = 58; size >= 26; size -= 4) { g.font = `${size}px ${FONT}`; if (g.measureText(face.name).width <= w - 50 || size === 26) { g.fillText(face.name, w / 2, 176, w - 43); break; } }
    if (verdict) { g.font = `58px ${FONT}`; g.fillStyle = textColor; g.fillText(state === 'liar' ? 'LIAR!' : 'HONEST', w / 2, 232); if (face.gain) { g.beginPath(); g.arc(w - 58, 58, 42, 0, PI * 2); g.fillStyle = INK; g.fill(); g.fillStyle = SUN; g.font = `44px ${FONT}`; g.fillText(`+${face.gain}`, w - 58, 60); } }
    else if (state === 'accused') { g.save(); g.translate(w / 2, 230); g.rotate(-.1); g.lineWidth = 7; g.strokeStyle = CORAL; g.beginPath(); g.roundRect(-118, -30, 236, 60, 12); g.stroke(); g.fillStyle = CORAL; g.font = `46px ${FONT}`; g.fillText('ACCUSED', 0, 3); g.restore(); }
    else if (face.ask) { g.fillStyle = 'rgba(26,23,48,.16)'; g.beginPath(); g.roundRect(34, 214, w - 68, 34, 17); g.fill(); if (face.fill > 0) { g.fillStyle = face.fill > .66 ? CORAL : '#e5a100'; g.beginPath(); g.roundRect(34, 214, Math.max(34, (w - 68) * face.fill), 34, 17); g.fill(); } g.fillStyle = textColor; g.font = `800 26px ${BODY}`; g.fillText(face.fill > 0 ? 'HOLD…' : face.record, w / 2, 232); }
  };
  return {
    cards,
    /** `faces`: one per adviser, or empty for no cards. `rise` 0–1 brings them up. */
    update(faces: readonly CardFace[], rise: number, seconds: number, dt: number, additive = false) {
      cards.forEach((card, index) => {
        const face = faces[index]; if (!face) { card.mesh.visible = false; card.up = card.flip = 0; return; }
        const place = cardPlace(faces.length, index), turned = !!face.verdict;
        card.up = clamp(rise * (1 + faces.length * .1) - index * .1); card.mesh.visible = card.up > .01; card.hot += ((face.hot ? 1 : 0) - card.hot) * ease(dt, .1);
        // A verdict turns the card over: it closes edge-on, changes face, and opens again.
        card.flip += ((turned ? 1 : 0) - card.flip) * ease(dt, .11); const shown: Shown = face.verdict && card.flip > .5 ? face.verdict : face.accused ? 'accused' : 'plain';
        card.art.paint(`${additive}|${face.name}|${face.color}|${shown}|${Math.round(face.fill * 20)}|${face.gain}|${face.hot}|${face.record}|${face.ask}`, (g, w, h) => draw(g, w, h, face, shown, additive));
        const k = pop(card.up) * (1 + card.hot * .1) * (turned && card.flip > .5 ? 1 + Math.sin(clamp((card.flip - .5) * 2) * PI) * .12 : 1), shake = face.drum ? Math.sin(seconds * 34 + index) * .012 : 0;
        card.mesh.position.set(place.p[0] + shake, place.p[1] + Math.sin(seconds * 1.4 + index * 1.7) * .012 + (1 - card.up) * -.3, place.p[2]); card.mesh.rotation.set(0, place.yaw, face.drum ? Math.sin(seconds * 29) * .05 : 0);
        card.mesh.scale.set(k * Math.max(.04, Math.abs(Math.cos(card.flip * PI))), k, 1);
      });
    },
  };
}
