/**
 * The throwers: a chef for every phone, behind the counter in their player's colour. What a chef does is read off the public
 * view and the clock, so every screen (and the replay) shows the same wind-up: item held at the chest when loaded, raised
 * beside the hat while aiming, a swing that always takes SWING_MS, a pie tin on the face when creamed. Four draws a chef.
 */
import { Group, Mesh, MeshLambertMaterial, Sprite, SpriteMaterial, Vector3, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { KINDS, SWING_MS, TH, place, placeAngles, type Kind, type Place, type Result, type Shot, type View } from '../model';
import { dyed, nameTag, type Kit } from './kit';

const SCALE = 1.22, DOWN = 2.85, READY = 1.05, WIND = -.35, clamp = (n: number) => Math.max(0, Math.min(1, n));
export type Chef = { index: number; from: Place; group: Group; arm: Mesh; item: Mesh; mask: Mesh; tag: Sprite; theta: number; pumps: number; bounceAt: number; winding: boolean };
export type ChefFrame = { view: View; clock: number; wall: number; dt: number; /** Every flight this screen knows of, launched or (in a replay) still to come. */ shots: readonly Shot[]; results: readonly Result[]; onWind?(chef: Chef): void };

export function buildChefs(scope: ResourceScope, kit: Kit, stage: Group, lit: MeshLambertMaterial) {
  const chefs: Chef[] = [], bodies = new Map<number, [BufferGeometry, BufferGeometry, SpriteMaterial]>(), root = new Group(); stage.add(root);
  scope.defer(() => root.removeFromParent());
  return {
    chefs,
    /** Stand this turn's throwers along the arc. `hide` is the roster index whose own eyes this screen looks through (a phone). */
    seat(view: View, hide = -1) {
      root.clear(); chefs.length = 0;
      const angles = placeAngles(view.base.throwers.length);
      view.base.throwers.forEach((index, slot) => {
        const person = view.base.roster[index], from = place(angles[slot]);
        let made = bodies.get(index);
        if (!made) { const tag = scope.own(new SpriteMaterial({ map: nameTag(scope, person.name, person.color), fog: false, toneMapped: false })); bodies.set(index, made = [dyed(scope, kit.chef, person.color), dyed(scope, kit.arm, person.color), tag]); }
        const group = new Group(), body = new Mesh(made[0], lit), arm = new Mesh(made[1], lit), item = new Mesh(kit.ammo.pie, lit), mask = new Mesh(kit.ammo.pie, lit), tag = new Sprite(made[2]);
        // Half a step to their own left, so the throwing hand is over the spot the rules launch from.
        group.position.set(from.at[0] - from.right[0] * .25, 0, from.at[2] - from.right[2] * .25); group.rotation.order = 'YXZ'; group.rotation.y = -angles[slot] * Math.PI / 180;
        body.scale.setScalar(SCALE); arm.scale.setScalar(SCALE); arm.position.set(-.25 * SCALE, .74 * SCALE, 0); item.position.set(0, .5, .02); item.scale.setScalar(.85 / SCALE); arm.add(item);
        mask.position.set(0, 1.02 * SCALE, .27 * SCALE); mask.rotation.x = -Math.PI / 2; mask.visible = false; tag.position.set(0, 2.12, 0); tag.scale.set(.62, .155, 1);
        group.add(body, arm, mask, tag); group.visible = index !== hide; root.add(group);
        chefs.push({ index, from, group, arm, item, mask, tag, theta: DOWN, pumps: view.th[index]?.[TH.pumps] ?? 0, bounceAt: -1e9, winding: false });
      });
    },
    /** Where a chef's face is, in the stage frame. */
    face(index: number, out: Vector3) { const chef = chefs.find(item => item.index === index); return chef ? out.set(chef.from.at[0], 1.25, chef.from.at[2]) : null; },
    update({ view, clock, wall, dt, shots, results, onWind }: ChefFrame) {
      const live = view.phase === 'live', throwing = live && (view.stage === 'warm' || view.stage === 'frenzy');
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
        // The cake: everyone pumps while it charges and throws their arms up as it goes.
        const pumps = row[TH.pumps] ?? 0; if (pumps > chef.pumps) chef.bounceAt = wall; chef.pumps = pumps;
        const bounce = Math.max(0, 1 - (wall - chef.bounceAt) / 170);
        if (live && view.stage === 'charge') { target = .9 - bounce * 1.1; lift = bounce * .07; tau = .03; } else if (live && view.stage === 'cake') { target = -.25 + Math.sin(wall / 120 + chef.index) * .2; lift = Math.abs(Math.sin(wall / 160 + chef.index)) * .05; }
        // A hit is worth a hop; cream in the face is worth a stagger; the cannon makes them cower.
        const hit = results.find(result => result.by === chef.index && (result.verdict === 'hit' || result.verdict === 'soak') && clock >= result.at && clock - result.at < 600);
        if (hit) { lift = Math.abs(Math.sin((clock - hit.at) / 600 * Math.PI * 2)) * .13; target = -.3; }
        if (creamed) { target = DOWN; lean = -.12; }
        chef.theta += (target - chef.theta) * (1 - Math.exp(-dt / tau)); chef.arm.rotation.x = chef.theta;
        chef.group.rotation.x = lean; chef.group.rotation.z = creamed ? Math.sin(wall / 170 + chef.index) * .1 : 0; chef.group.position.y = lift;
        chef.group.rotation.y = -chef.from.angle * Math.PI / 180 + (view.cannon[1] === chef.index ? Math.sin(wall / 28) * .12 : 0);
        const kind: Kind = coming?.kind ?? (view.volleyAt ? 'pie' : KINDS[row[TH.kind]] ?? 'pie');
        chef.item.visible = !creamed && (loaded || winding || !!fireAt && swing < 1) && kind !== 'can' && kind !== 'cake'; if (chef.item.visible) chef.item.geometry = kit.ammo[kind as Exclude<Kind, 'cake'>];
        chef.mask.visible = creamed;
      }
    },
  };
}
export type Chefs = ReturnType<typeof buildChefs>;
