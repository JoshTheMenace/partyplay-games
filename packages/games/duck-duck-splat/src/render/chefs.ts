/**
 * The throwers. Up to six chefs stand at the counter in their players' colours; everybody else who is throwing this turn is
 * kitchen staff behind them, a crowd drawn in two instanced calls. What a chef does is read off the public view and the
 * clock, so every screen (and a replay) shows the same wind-up: item held at the chest when loaded, raised beside the hat
 * while aiming, a swing that always takes SWING_MS, a pie tin on the face when creamed. Four draws a chef and a name.
 */
import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, type Sprite, SpriteMaterial, Vector3, type BufferGeometry } from 'three';
import { scopedSprite } from '../../../../party-3d/src/index';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { FLAG, KINDS, KITCHENS, KT, MAX_PEOPLE, SWING_MS, TH, place, placeAngles, type Kind, type Place, type Result, type Shot, type View } from '../model';
import { dyed, nameTag, type Kit } from './kit';

const SCALE = 1.22, DOWN = 2.85, READY = 1.05, WIND = -.35, clamp = (n: number) => Math.max(0, Math.min(1, n)), UP = new Vector3(0, 1, 0);
export type Chef = { index: number; from: Place; group: Group; arm: Mesh; item: Mesh; mask: Mesh; tag: Sprite | null; theta: number; winding: boolean; since: number; flags: number };
export type ChefFrame = { view: View; clock: number; wall: number; dt: number; /** Every flight this screen knows of, launched or (in a replay) still to come. */ shots: readonly Shot[]; results: readonly Result[]; onWind?(chef: Chef): void };
/** Where the kitchen's staff stand: two loose rows behind the counter, either side of the hearth, clear of the big one's path. */
export function staffPlace(slot: number): { x: number; z: number; angle: number } {
  const side = slot % 2 ? 1 : -1, k = slot >> 1, row = k % 2, angle = side * (15 + (k >> 1) * 7.5 + row * 3.75), r = 4.45 + row * .8, a = angle * Math.PI / 180;
  return { x: Math.sin(a) * r, z: -Math.cos(a) * r, angle };
}

export function buildChefs(scope: ResourceScope, kit: Kit, stage: Group, lit: MeshLambertMaterial, gold: MeshLambertMaterial, names: boolean) {
  const chefs: Chef[] = [], bodies = new Map<string, [BufferGeometry, BufferGeometry]>(), tags = names ? new Map<number, SpriteMaterial>() : null, root = new Group(), was = new Set<number>(); stage.add(root);
  // The crowd: cloth takes each instance's colour, the rest is drawn as it is.
  const cloth = new InstancedMesh(kit.staff[0], lit, MAX_PEOPLE), rest = new InstancedMesh(kit.staff[1], lit, MAX_PEOPLE), crowd: number[] = [], pumps = new Map<number, [number, number]>(), m = new Matrix4(), q = new Quaternion(), at = new Vector3(), size = new Vector3(), shade = new Color();
  for (const mesh of [cloth, rest]) { mesh.count = 0; mesh.frustumCulled = false; stage.add(mesh); }
  scope.defer(() => { root.removeFromParent(); cloth.removeFromParent(); rest.removeFromParent(); cloth.dispose(); rest.dispose(); });
  let seated = '';
  return {
    chefs, crowd,
    /** Stand this turn's line at the counter and everybody else in the kitchen. Whoever has just come to the counter pops up from behind it. */
    seat(view: View, wall: number) {
      const key = `${view.turn}:${view.base.line.join()}:${view.base.throwers.join()}`; if (key === seated) return; seated = key;
      root.clear(); chefs.length = 0;
      const angles = placeAngles(view.base.line.length), line = new Set(view.base.line);
      view.base.line.forEach((index, slot) => {
        const person = view.base.roster[index], from = place(angles[slot]); if (!person) return;
        const variant = index % kit.chefs.length, costume = `${variant}-${person.color}`;
        let made = bodies.get(costume), tagPaint = tags?.get(index);
        if (!made) bodies.set(costume, made = [dyed(scope, kit.chefs[variant], person.color), dyed(scope, kit.arm, person.color)]);
        if (tags && !tagPaint) tags.set(index, tagPaint = scope.own(new SpriteMaterial({ map: nameTag(scope, person.name, person.color), fog: false, toneMapped: false })));
        const group = new Group(), body = new Mesh(made[0], lit), arm = new Mesh(made[1], lit), item = new Mesh(kit.ammo.pie, lit), mask = new Mesh(kit.ammo.pie, lit), tag = tagPaint ? scopedSprite(scope, tagPaint) : null;
        // Half a step to their own left, so the throwing hand is over the spot the rules launch from.
        group.position.set(from.at[0] - from.right[0] * .25, 0, from.at[2] - from.right[2] * .25); group.rotation.order = 'YXZ'; group.rotation.y = -angles[slot] * Math.PI / 180;
        body.scale.setScalar(SCALE); arm.scale.setScalar(SCALE); arm.position.set(-.25 * SCALE, .74 * SCALE, 0); item.position.set(0, .5, .02); item.scale.setScalar(.85 / SCALE); arm.add(item);
        mask.position.set(0, 1.02 * SCALE, .27 * SCALE); mask.rotation.x = -Math.PI / 2; mask.visible = false;
        group.add(body, arm, mask); root.add(group);
        if (tag) { tag.position.set(0, 2.12, 0); tag.scale.set(.62, .155, 1); group.add(tag); }
        chefs.push({ index, from, group, arm, item, mask, tag, theta: DOWN, winding: false, since: was.size && !was.has(index) ? wall : -1e9, flags: 0 });
      });
      was.clear(); for (const index of view.base.line) was.add(index);
      crowd.length = 0; for (const index of view.base.throwers) if (!line.has(index)) crowd.push(index);
      crowd.forEach((index, slot) => { cloth.setColorAt(slot, shade.set(view.base.roster[index]?.color ?? '#ffffff')); }); cloth.count = rest.count = crowd.length; if (cloth.instanceColor) cloth.instanceColor.needsUpdate = true;
    },
    /** Where somebody's face is, in the stage frame: at the counter, or in the kitchen. */
    face(index: number, out: Vector3) {
      const chef = chefs.find(item => item.index === index); if (chef) return out.set(chef.from.at[0], 1.25, chef.from.at[2]);
      const slot = crowd.indexOf(index); if (slot < 0) return null; const spot = staffPlace(slot); return out.set(spot.x, 1.2, spot.z);
    },
    update({ view, clock, wall, dt, shots, results, onWind }: ChefFrame) {
      const live = view.phase === 'live', throwing = live && (view.stage === 'warm' || view.stage === 'frenzy'), warm = KITCHENS[view.base.kitchen].warm, charging = live && view.stage === 'charge', cheering = live && view.stage === 'cake';
      const bounce = (index: number) => { const count = view.kt[index * KT.size + KT.pumps] ?? 0, seen = pumps.get(index); if (!seen || count !== seen[0]) pumps.set(index, [count, seen && count > seen[0] ? wall : -1e9]); return Math.max(0, 1 - (wall - (pumps.get(index)?.[1] ?? -1e9)) / 170); };
      for (const chef of chefs) {
        const row = view.th[chef.index] ?? [], coming = shots.find(shot => shot.by === chef.index && shot.t0 > clock), thrown = shots.find(shot => shot.by === chef.index && shot.t0 <= clock && clock - shot.t0 < 260);
        const creamed = row[TH.creamedAt] > 0 && clock >= row[TH.creamedAt], fireAt = coming?.t0 ?? (row[TH.fireAt] || 0), winding = !creamed && throwing && (row[TH.windAt] > 0 || !!coming && clock >= coming.t0 - 900);
        const loaded = !creamed && throwing && clock >= row[TH.readyAt], swing = fireAt ? clamp((clock - (fireAt - SWING_MS)) / SWING_MS) : 0;
        let target = DOWN, tau = .09, lean = Math.sin(wall / 700 + chef.index) * .02, lift = 0;
        if (fireAt && swing > 0) { target = WIND + (1.3 - WIND) * swing * swing; tau = .015; lean = -.18 + .45 * swing; }
        else if (thrown) { target = 2.2; tau = .05; lean = .22; }
        else if (winding) { target = WIND + Math.sin(wall / 70) * .07; lean = -.18; tau = .07; }
        else if (loaded) target = READY;
        if (winding && !chef.winding) onWind?.(chef); chef.winding = winding;
        // The big one: everyone pumps while it charges and throws their arms up as it goes.
        const pump = bounce(chef.index);
        if (charging) { target = .9 - pump * 1.1; lift = pump * .07; tau = .03; } else if (cheering) { target = -.25 + Math.sin(wall / 120 + chef.index) * .2; lift = Math.abs(Math.sin(wall / 160 + chef.index)) * .05; }
        // A hit is worth a hop; cream in the face is worth a stagger; the cannon makes them cower.
        const hit = results.find(result => result.by === chef.index && (result.verdict === 'hit' || result.verdict === 'soak' || result.verdict === 'out') && clock >= result.at && clock - result.at < 600);
        if (hit) { lift = Math.abs(Math.sin((clock - hit.at) / 600 * Math.PI * 2)) * .13; target = -.3; }
        if (creamed) { target = DOWN; lean = -.12; }
        chef.theta += (target - chef.theta) * (1 - Math.exp(-dt / tau)); chef.arm.rotation.x = chef.theta;
        // New to the counter: up from behind it.
        const rise = clamp((wall - chef.since) / 450); lift -= (1 - rise) * (1 - rise) * .9;
        // Compress before release, stretch through the follow-through, then settle back onto the counter.
        const snap = thrown ? Math.sin(clamp((clock - thrown.t0) / 380) * Math.PI) : 0;
        const squash = 1 - (winding ? .045 * (1 - swing) : 0) + snap * .065 + Math.sin(wall / 420 + chef.index) * .007;
        chef.group.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
        chef.group.rotation.x = lean; chef.group.rotation.z = creamed ? Math.sin(wall / 170 + chef.index) * .1 : winding ? .08 * (1 - swing) : -.1 * snap; chef.group.position.y = lift;
        chef.group.rotation.y = -chef.from.angle * Math.PI / 180 + (view.gadget[2] === chef.index ? Math.sin(wall / 28) * .12 : 0);
        const kind: Kind = coming?.kind ?? (view.volleyAt ? warm : KINDS[row[TH.kind]] ?? warm), flags = coming ? (coming.g ? FLAG.gold : 0) | (coming.s ? FLAG.special : 0) : row[TH.flags] ?? 0; chef.flags = loaded || winding ? flags : 0;
        chef.item.visible = !creamed && (loaded || winding || !!fireAt && swing < 1) && kind !== 'cake'; if (chef.item.visible) { chef.item.geometry = kit.ammo[kind as Exclude<Kind, 'cake'>]; chef.item.material = flags & FLAG.gold ? gold : lit; chef.item.scale.setScalar((flags & FLAG.special ? 1.1 + Math.sin(wall / 90) * .08 : .85) / SCALE); }
        chef.mask.visible = creamed;
      }
      // The kitchen: a bob while they work, a hop when their order pays, a pump for the big one, a stagger when the bell or the big one creams them.
      crowd.forEach((index, slot) => {
        const spot = staffPlace(slot), paid = results.find(result => result.o === index && clock >= result.at && clock - result.at < 600), creamed = (view.th[index]?.[TH.creamedAt] ?? 0) > 0, busy = (view.kt[index * KT.size + KT.order] ?? 0) > 0;
        const lift = paid ? Math.abs(Math.sin((clock - paid.at) / 600 * Math.PI * 2)) * .18 : charging ? bounce(index) * .1 : cheering ? Math.abs(Math.sin(wall / 160 + index)) * .06 : Math.abs(Math.sin(wall / (busy ? 240 : 520) + index * 1.7)) * (busy ? .035 : .015);
        q.setFromAxisAngle(UP, -spot.angle * Math.PI / 180 + Math.sin(wall / 900 + index) * .12 + (creamed ? Math.sin(wall / 150 + index) * .3 : 0)); m.compose(at.set(spot.x, lift, spot.z), q, size.setScalar(1.08));
        cloth.setMatrixAt(slot, m); rest.setMatrixAt(slot, m);
      });
      if (crowd.length) cloth.instanceMatrix.needsUpdate = rest.instanceMatrix.needsUpdate = true;
    },
  };
}
export type Chefs = ReturnType<typeof buildChefs>;
