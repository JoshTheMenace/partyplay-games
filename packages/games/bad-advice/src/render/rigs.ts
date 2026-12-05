/**
 * The contraptions: a row of levers, ropes, bottles or snapping plants on the bench, each thing in its paint with its
 * badge, and what each does when it is taken hold of, done, or done wrongly. Also the machine's hazards that go with them:
 * its nose (the custard cannon) and the trapdoor. Given only what its screen may know: it never looks for the answer.
 */
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3, type BufferGeometry, type Camera, type MeshLambertMaterial, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { BENCH, GRAB, KINDS, PAINT, optionYaw, type Kind, type Option } from '../model';
import { BRASS, CORAL, CREAM, DARK_BRASS, DARK_LEAF, DARK_WOOD, INK, IRON, LEAF, LIME, PI, STEEL, SUN, WOOD, arc, at, badge, ball, box, clamp, cone, cyl, dome, ease, lathe, merge, pop, ring, shade, smooth, tint, type Part, type V3 } from './kit';

type Built = { base: Part[]; a: Part[]; b: Part[]; pa: V3; pb: V3 };
const LIP = BENCH.radius - BENCH.inner - .075;
/** The plate at the front of the bench that says what a thing is, whatever it is: tilted up at the wearer. */
const plate = (paint: string, sym: number): Part[] => badge(paint, sym, .074).map(([geometry, color]): Part => [at(geometry, [0, .05, LIP], [-.85, 0, 0]), color]);
const BUILD: Record<Kind, (paint: string, sym: number) => Built> = {
  levers: (paint, sym) => ({
    base: [...plate(paint, sym), [at(box(.13, .09, .2), [0, .045, -.1]), IRON], [at(box(.15, .014, .22), [0, .094, -.1]), BRASS], [at(box(.135, .03, .205), [0, .03, -.1]), paint], [at(box(.03, .016, .16), [0, .1, -.1]), INK]],
    a: [[at(cyl(.014, .014, .3, 8), [0, .15, 0]), STEEL], [at(ball(.052, 14), [0, .31, 0]), paint], [at(cyl(.02, .02, .03, 8), [0, .012, 0], [0, 0, PI / 2]), DARK_BRASS], ...badge(paint, sym, .036).map(([geometry, color]): Part => [at(geometry, [0, .31, .05]), color])],
    b: [], pa: [0, .085, -.1], pb: [0, 0, 0],
  }),
  ropes: (paint, sym) => ({
    base: [...plate(paint, sym), [at(cyl(.05, .06, .03, 12), [0, .015, -.12]), BRASS], [at(ring(.03, .008), [0, .045, -.12]), DARK_BRASS], [at(cyl(.04, .04, .024, 12), [0, .585, -.12], [0, 0, PI / 2]), DARK_BRASS]],
    a: [[at(cyl(.017, .017, .27, 8), [0, .135, 0]), paint], ...[.05, .13, .21].map((y): Part => [at(cyl(.019, .019, .016, 8), [0, y, 0]), shade(paint, .62)]), ...badge(paint, sym, .058).map(([geometry, color]): Part => [at(geometry, [0, .19, .03]), color])],
    b: [[at(cyl(.017, .017, .28, 8), [0, -.14, 0]), paint], ...[-.06, -.14, -.22].map((y): Part => [at(cyl(.019, .019, .016, 8), [0, y, 0]), shade(paint, .62)])],
    pa: [0, .03, -.12], pb: [0, .58, -.12],
  }),
  bottles: (paint, sym) => ({
    base: [...plate(paint, sym), [at(cyl(.07, .076, .014, 14), [0, .007, 0]), DARK_WOOD], [at(lathe([[.014, 0], [.014, .05], [.062, .12], [.068, .124]], 12), [.125, .014, 0]), BRASS], [at(cyl(.05, .06, .014, 12), [.125, .007, 0]), DARK_BRASS]],
    a: [[lathe([[0, 0], [.05, 0], [.056, .02], [.056, .11], [.03, .16], [.02, .18], [.02, .22], [.027, .226], [0, .226]], 14), paint], [at(cyl(.018, .016, .04, 8), [0, .245, 0]), WOOD], [at(cyl(.0575, .0575, .066, 14), [0, .068, 0]), CREAM], [at(ball(.02, 8), [.03, .13, .03]), tint(paint, .6)],
      ...badge(paint, sym, .03).map(([geometry, color]): Part => [at(geometry, [0, .068, .056]), color])],
    b: [[at(cyl(.009, .009, .13, 6), [0, .065, 0]), tint(paint, .25)]], pa: [0, .014, 0], pb: [.125, .1, 0],
  }),
  plants: (paint, sym) => ({
    base: [...plate(paint, sym), [at(lathe([[0, 0], [.05, 0], [.07, .1], [.078, .112], [0, .112]], 14), [0, 0, -.04]), paint], [at(cyl(.079, .079, .016, 14), [0, .106, -.04]), shade(paint, .7)], [at(cyl(.066, .066, .01, 12), [0, .114, -.04]), '#4a2f1f']],
    a: [[at(cyl(.014, .019, .13, 8), [0, .06, 0], [.12, 0, 0]), DARK_LEAF], [at(ball(.05, 8), [-.06, .05, .01], [0, 0, .6], [1, .25, .55]), LEAF], [at(ball(.05, 8), [.06, .07, .01], [0, 0, -.6], [1, .25, .55]), LEAF],
      [at(dome(.074, 14), [0, .17, .03], [PI, 0, 0]), LEAF], [at(ring(.072, .013, PI * 2, 20), [0, .17, .03], [PI / 2, 0, 0]), paint], [at(ball(.045, 8), [0, .15, .04], [0, 0, 0], [1, .35, 1.2]), CORAL],
      ...[-.045, -.015, .015, .045].map((x): Part => [at(cone(.011, .03, 5), [x, .185, .03 + Math.sqrt(.074 ** 2 - x * x) - .008]), CREAM])],
    b: [[at(dome(.076, 14), [0, 0, .074]), LEAF], [at(ring(.074, .013, PI * 2, 20), [0, 0, .074], [PI / 2, 0, 0]), paint], ...[-.03, 0, .03].map((x): Part => [at(cone(.011, .03, 5), [x, -.013, .074 + Math.sqrt(.074 ** 2 - x * x) - .008], [PI, 0, 0]), CREAM]),
      ...[-.032, .032].flatMap((x): Part[] => [[at(ball(.024, 8), [x, .062, .1]), CREAM], [at(ball(.011, 6), [x, .066, .12]), INK]]), [at(ball(.02, 6), [0, .08, .05], [0, 0, 0], [.6, 1.6, .6]), paint]],
    // The top jaw is hinged on the bottom one: `pb` is measured from the stem's foot.
    pa: [0, .112, -.04], pb: [0, .17, -.044],
  }),
};
/** A rope rack's rail and posts, for a row of `count`. */
function rail(count: number): Part[] {
  const r = BENCH.radius + .12, y = BENCH.top + .6, end = optionYaw(count, 0) + .14, post = (yaw: number): Part => [at(cyl(.022, .026, .62, 8), [-Math.sin(yaw) * r, BENCH.top + .31, -Math.cos(yaw) * r]), DARK_BRASS];
  return [[at(arc(r - .014, r + .014, -end, end, 20, .028), [0, y, 0]), BRASS], post(end), post(-end), [at(ball(.03, 8), [-Math.sin(end) * r, y + .02, -Math.cos(end) * r]), BRASS], [at(ball(.03, 8), [Math.sin(end) * r, y + .02, -Math.cos(end) * r]), BRASS]];
}
/** One trapdoor flap, hinged along its outer edge at x = 0 and reaching toward +x, in hazard stripes. */
const flap = (): Part[] => [[at(box(.52, .03, 1.04), [.26, 0, 0]), IRON], ...Array.from({ length: 5 }, (_, i): Part => [at(box(.5, .006, .1), [.26, .018, -.42 + i * .21], [0, .5, 0]), i % 2 ? INK : SUN]), [at(box(.52, .034, .04), [.26, 0, .5]), SUN], [at(box(.52, .034, .04), [.26, 0, -.5]), SUN]];

export type RigFrame = {
  /** The contraption on the bench, or null. `key` changes when it does. */
  rig: { kind: number; options: readonly Option[] } | null; key: string;
  /** How far it has come up out of the bench, 0–1. */
  rise: number;
  hover: number; grip: readonly [target: number, percent: number] | null;
  /** Things done: the right ones so far, and (in the result) whatever the wearer did last. */
  done: readonly number[];
  /** Seconds since the contraption's own disaster began, or -1; and the thing it happens to. */
  fail: number; victim: number;
  /** Rings a screen may draw: the answer once it is public, or what this phone was told. */
  rings: readonly { option: number; color: string }[];
  seconds: number; dt: number; camera: Camera;
};
export type Rigs = ReturnType<typeof buildRigs>;
export function buildRigs(scope: ResourceScope, parent: Object3D, shared: MeshLambertMaterial) {
  const group = new Group(), made: BufferGeometry[] = [], empty = scope.own(merge([[box(.001), INK]]));
  parent.add(group); scope.defer(() => { group.removeFromParent(); for (const geometry of made) geometry.dispose(); });
  const slots = Array.from({ length: 6 }, () => {
    const node = new Group(), body = new Group(), base = new Mesh(empty, shared), a = new Mesh(empty, shared), b = new Mesh(empty, shared), halo = new Mesh(scope.own(new RingGeometry(.118, .146, 40, 1)), scope.own(new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide })));
    halo.renderOrder = 800; halo.visible = false; body.add(base, a, b); node.add(body); node.visible = false; group.add(node, halo);
    return { node, body, base, a, b, halo, yaw: 0, p: 0, d: 0, doneAt: -1, hot: 0, grab: new Vector3(), turned: 0 };
  });
  const fixture = new Mesh(empty, shared); fixture.visible = false; group.add(fixture);
  // The machine's nose is the custard cannon: it is always on its face, and comes out when a lever goes wrong.
  const nose = new Mesh(scope.own(merge([[at(cyl(.085, .1, .34, 14), [0, 0, .17], [PI / 2, 0, 0]), BRASS], [at(cyl(.11, .11, .05, 14), [0, 0, .33], [PI / 2, 0, 0]), DARK_BRASS], [at(cyl(.07, .07, .02, 14), [0, 0, .352], [PI / 2, 0, 0]), INK], [at(cyl(.12, .12, .04, 14), [0, 0, .02], [PI / 2, 0, 0]), DARK_BRASS]])), shared);
  nose.position.set(0, 2.0, -1.5); group.add(nose);
  // The trapdoor under the wearer: only there (and only a worry) while the ropes are up.
  const hatch = new Group(), flaps = [-1, 1].map(side => { const mesh = new Mesh(scope.own(merge(flap())), shared); mesh.position.set(side * .52, .02, 0); mesh.rotation.y = side > 0 ? PI : 0; hatch.add(mesh); return mesh; }), pit = new Mesh(scope.own(box(1.04, .004, 1.04)), scope.own(new MeshBasicMaterial({ color: '#05030a' })));
  pit.position.y = .006; hatch.add(pit); hatch.visible = false; group.add(hatch);

  const face = new Quaternion(), mine = new Quaternion(); let key = '', kind: Kind = 'levers', count = 0, hatchUp = 0;
  const build = (rig: NonNullable<RigFrame['rig']>) => {
    for (const geometry of made.splice(0)) geometry.dispose();
    kind = KINDS[rig.kind]; count = rig.options.length; const use = (parts: Part[]) => { if (!parts.length) return empty; const geometry = merge(parts); made.push(geometry); return geometry; };
    slots.forEach((slot, i) => {
      slot.node.visible = i < count; slot.p = slot.d = slot.hot = slot.turned = 0; slot.doneAt = -1; if (i >= count) { slot.halo.visible = false; return; }
      const [color, sym] = rig.options[i], made_ = BUILD[kind](PAINT[color], sym), yaw = optionYaw(count, i);
      slot.yaw = yaw; slot.node.position.set(-Math.sin(yaw) * BENCH.radius, BENCH.top, -Math.cos(yaw) * BENCH.radius); slot.node.rotation.set(0, yaw, 0);
      slot.base.geometry = use(made_.base); slot.a.geometry = use(made_.a); slot.b.geometry = use(made_.b); slot.a.position.set(...made_.pa); slot.b.position.set(...made_.pb); slot.b.visible = made_.b.length > 0; (kind === 'plants' ? slot.a : slot.body).add(slot.b);
      for (const part of [slot.a, slot.b, slot.body]) { part.rotation.set(0, 0, 0); part.scale.setScalar(1); }
      slot.grab.set(-Math.sin(yaw) * (BENCH.radius + GRAB[kind][2]), GRAB[kind][0], -Math.cos(yaw) * (BENCH.radius + GRAB[kind][2]));
    });
    fixture.geometry = kind === 'ropes' ? use(rail(count)) : empty; fixture.visible = kind === 'ropes';
  };
  return {
    group, nose,
    /** Where thing `option` is taken hold of, in stage space. */
    grab: (option: number) => slots[Math.max(0, Math.min(5, option))].grab,
    get kind() { return key ? kind : null; },
    update(frame: RigFrame) {
      const { rig, seconds, dt, fail } = frame;
      if (!rig) { key = ''; for (const slot of slots) { slot.node.visible = false; slot.halo.visible = false; } fixture.visible = false; }
      else if (frame.key !== key) { key = frame.key; build(rig); }
      const up = rig ? clamp(frame.rise) : 0, ropes = !!rig && kind === 'ropes', levers = !!rig && kind === 'levers';
      // The nose: a little sniff when idle; out, back and bang when the levers go wrong.
      const out = levers && fail >= 0 ? smooth(fail / .45) * .3 - (fail > .5 && fail < .75 ? Math.sin((fail - .5) / .25 * PI) * .16 : 0) : 0; nose.position.z = -1.5 + out; nose.rotation.x = levers && fail >= 0 ? -smooth(fail / .45) * .2 : Math.sin(seconds * 1.3) * .03;
      hatchUp += ((ropes ? 1 : 0) - hatchUp) * ease(dt, .25); hatch.visible = hatchUp > .02; hatch.scale.setScalar(Math.max(.02, hatchUp));
      const open = ropes && fail >= 0 ? smooth(fail / .28) * 1.5 - (fail > .28 && fail < .7 ? Math.sin((fail - .28) / .42 * PI) * .16 : 0) : 0; flaps[0].rotation.z = -open; flaps[1].rotation.z = -open;
      if (!rig) return;
      fixture.scale.set(1, Math.max(.001, pop(up * 1.2)), 1); group.getWorldQuaternion(mine).invert(); frame.camera.getWorldQuaternion(face).premultiply(mine);
      const gripAt = frame.grip ? frame.grip[0] : -1, gripK = frame.grip ? frame.grip[1] / 100 : 0;
      slots.forEach((slot, i) => {
        if (i >= count) return;
        // Up out of the bench, one after another.
        const rise = pop(clamp(up * (1 + count * .12) - i * .12)); slot.node.scale.setScalar(Math.max(.001, rise));
        const isDone = frame.done.includes(i); if (isDone && slot.doneAt < 0) slot.doneAt = seconds; if (!isDone) slot.doneAt = -1;
        const since = slot.doneAt < 0 ? -1 : seconds - slot.doneAt, wantP = i === gripAt ? gripK : 0, hot = i === frame.hover || i === gripAt, victim = fail >= 0 && i === frame.victim;
        slot.p += (wantP - slot.p) * ease(dt, .07); slot.d += ((isDone ? 1 : 0) - slot.d) * ease(dt, .09); slot.hot += ((hot ? 1 : 0) - slot.hot) * ease(dt, .1);
        const p = smooth(slot.p), d = slot.d, shake = Math.sin(seconds * 43 + i * 2) * slot.p, a = slot.a, b = slot.b;
        slot.body.position.y = slot.hot * .012; slot.body.rotation.y = 0; slot.body.scale.setScalar(1 + slot.hot * .06);
        if (kind === 'levers') a.rotation.x = -.5 + Math.max(p * .9, d) * 1.4 + (since >= 0 && since < .3 ? Math.sin(since / .3 * PI) * .12 : 0) + shake * .02;
        else if (kind === 'ropes') {
          // Taut and trembling under the pinch; cut, the bottom half flops over and the top whips away.
          a.rotation.set(d * 1.45 * (since >= 0 && since < .5 ? 1 + Math.sin(since / .5 * PI) * .12 : 1), 0, shake * .05 * (1 - d)); b.rotation.z = shake * .05 + (since >= 0 ? Math.sin(since * 16) * .5 * Math.exp(-since * 3) : 0);
          b.scale.y = 1 - d * .55; a.scale.set(1 - p * .25 * (1 - d), 1, 1 - p * .25 * (1 - d));
        } else if (kind === 'bottles') {
          // Up and over into its funnel; it pours for a moment and stands back up empty.
          const pour = since < 0 ? p : since < 1.1 ? 1 : Math.max(0, 1 - (since - 1.1) / .4), rattle = fail >= 0 && fail < .7 ? Math.sin(seconds * 50 + i) * .09 * Math.min(1, fail * 3) : 0, over = fail >= .7 ? smooth((fail - .7) / .25) * (i % 2 ? 1.35 : -1.35) : 0;
          a.position.y = .014 + pour * .11; a.rotation.z = -pour * 1.95 + rattle + over; b.visible = pour > .62 && (since < 0 || since < 1.2); b.scale.y = b.visible ? .6 + Math.sin(seconds * 30) * .08 : 1;
        } else {
          // A snapper: it sways, turns to whoever points at it and opens wide for a pinch; fed, it snaps shut and wriggles. Fed wrongly, see below.
          const idle = Math.max(0, Math.sin(seconds * 1.7 + i * 1.9)) ** 6, chomp = since >= 0 && since < .14, wriggle = since >= .14 && since < 1.4 ? Math.sin((since - .14) * 22) * .22 * (1 - (since - .14) / 1.26) : 0;
          const swell = victim ? 1 + smooth(fail / .6) * 1.15 - smooth((fail - 1.5) / .4) * .7 : 1, spit = victim && fail > .62 && fail < .9;
          a.rotation.set(.1 + p * .35 + (chomp ? .25 : 0) + (spit ? -.4 : 0), Math.sin(seconds * 1.1 + i) * .18 * (1 - slot.hot) + wriggle, victim ? Math.sin(seconds * 38) * .06 * clamp(fail * 2) : 0);
          b.rotation.x = -(chomp ? 0 : Math.max(idle * .35, slot.hot * .3, p * 1.15, spit ? 1.2 : 0));
          slot.turned += ((victim && fail > 1.5 ? 1 : 0) - slot.turned) * ease(dt, .12); slot.body.rotation.y = slot.turned * PI; slot.body.scale.setScalar((1 + slot.hot * .06) * swell);
          if (since >= 0 && since < .3) slot.body.scale.y *= 1 - Math.sin(since / .3 * PI) * .18;
        }
        // The ring: what the wearer is pointing at, how far the deed has got, and anything this screen may ring.
        const mark = frame.rings.find(item => item.option === i), halo = slot.halo; halo.visible = rise > .9 && (hot || !!mark);
        if (halo.visible) {
          halo.position.copy(slot.grab); halo.quaternion.copy(face); halo.rotateZ(PI / 2); halo.scale.set(-1, 1, 1).multiplyScalar((kind === 'ropes' ? 1.25 : 1) * (mark && !hot ? 1.08 + Math.sin(seconds * 6) * .06 : 1));
          const gripping = i === gripAt && gripK > 0; halo.geometry.setDrawRange(0, gripping ? Math.max(6, Math.round(40 * gripK) * 6) : 240); halo.material.color.set(gripping ? gripK > .66 ? CORAL : SUN : mark ? mark.color : CREAM); halo.material.opacity = gripping ? 1 : mark ? .9 : .55;
        }
      });
    },
  };
}
export const RING = { answer: LIME, told: SUN };
