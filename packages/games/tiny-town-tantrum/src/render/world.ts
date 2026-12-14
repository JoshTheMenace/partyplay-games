/**
 * One world for all three kinds of screen: the town, the giant, the sky, and the effects and sounds that answer what the
 * public view says happened. A screen builds it once, pushes snapshots into `tracks`, and calls `update` every frame.
 */
import { Color, Group, type Object3D } from 'three';
import { SnapshotBuffer } from '../../../../party-runtime/src/metrics';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import type { XrPose } from '../../../../party-xr/src/pose';
import type { XrSfx } from '../../../../party-xr/src/sfx';
import { PoseTrack } from '../../../../party-xr/src/track';
import { HAND, HEIGHT, LOTS, MEGA, RAY, W, type CarWire, type View } from '../model';
import { buildFx } from './fx';
import { buildGiant } from './giant';
import { buildLights, buildSky } from './ground';
import type { Kit } from './kit';
import { buildTown } from './town';

export type Role = 'giant' | 'tv' | 'phone';
/** Where the floor is under the island on a screen that cannot see the real one. */
export const FLOOR = -.88;
const STARS = ['#ffe14a', '#fff6e5', '#ffb21f'].map(value => new Color(value)), SPARKS = ['#5fe1ff', '#fff6e5', '#ffe14a'].map(value => new Color(value)), RUBBLE = ['#fff1d0', '#ff5748', '#1fb8a6', '#fff6e5'].map(value => new Color(value));
const turnTo = (a: number, b: number, k: number) => a + (((b - a + 540) % 360) - 180) * k;
export const mixCars = (a: CarWire[], b: CarWire[], k: number): CarWire[] => a.length !== b.length ? b : b.map((car, index) => {
  const from = a[index];
  if (Math.hypot(car[0] - from[0], car[1] - from[1]) > 155) return k < .5 ? from : car;
  if (from[4] !== car[4] && k < .5) return from;
  return [from[0] + (car[0] - from[0]) * k, from[1] + (car[1] - from[1]) * k, from[2] + (car[2] - from[2]) * k, turnTo(from[3], car[3], k), car[4], car[5], car[6], car[7]];
});

/** The snapshot streams a screen plays back a moment late and smoothly: the giant's pose and the vehicles. */
export class Tracks {
  readonly pose = new PoseTrack();
  private cars = new SnapshotBuffer<CarWire[]>(100, 32, { adaptive: {}, monotonic: true, resetGapMs: 2000 });
  private turn = -1;
  push(view: View, serverTimeMs: number, arrivalMs: number, unpack: (packed: number[]) => XrPose) {
    if (view.turn !== this.turn) { this.turn = view.turn; this.cars.clear(); }
    this.pose.push(serverTimeMs, view.pose ? unpack(view.pose) : null, arrivalMs); this.cars.push(serverTimeMs, view.cars, arrivalMs);
  }
  wires(view: View, serverNowMs: number) { const cars = this.cars.sample(serverNowMs, mixCars); return cars && cars.length === view.cars.length ? cars : view.cars; }
  clear() { this.pose.clear(); this.cars.clear(); }
}

export function buildWorld(scope: ResourceScope, kit: Kit, parent: Object3D, role: Role, sfx: XrSfx | null, floorY = FLOOR) {
  const root = new Group(); parent.add(root); scope.defer(() => root.removeFromParent()); buildLights(root);
  const town = buildTown(scope, kit, root, { fades: role === 'phone', markers: role === 'phone' ? 'mine' : 'all' });
  const fx = buildFx(scope, root, role === 'phone' ? .5 : role === 'giant' ? .68 : 1, role === 'giant' ? 2 : role === 'phone' ? 3 : 6);
  const giant = buildGiant(scope, kit, root, { body: role !== 'giant', wearer: role === 'giant' }), sky = buildSky(scope, kit, root, floorY);
  let seen = 0, turn = -1, zapAt = -1e9, phase = '', ticked = 99;
  const sounds = new Map<string, number>(), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const world = {
    root, town, fx, giant, sky,
    /** Screen shake, 0 to 1: set by slams, eaten by whoever moves the camera. */
    shake: 0,
    /** The newest thing worth pointing a camera at, in metres, and when (seconds). */
    news: { x: 0, z: 0, at: -1e9 },
    /**
     * `me` is this screen's own vehicle index (−1 for the TV and the giant) and `mine` its player id: a phone hears and
     * feels only what happens to its own vehicle. `gloves` false leaves the hands undrawn.
     */
    update(view: View, wires: readonly CarWire[], pose: XrPose | null, me: number, mine: string | null, seconds: number, dt: number, gloves = true) {
      if (view.turn !== turn) { turn = view.turn; seen = 0; zapAt = -1e9; sounds.clear(); }
      const hear = (name: string, x: number, by: string | undefined, gain = 1) => {
        if (role === 'phone' && (!by || by !== mine)) return;
        // A whole convoy can arrive or be flattened on one tick. Keep the highest-priority cues audible.
        if (seconds - (sounds.get(name) ?? -1) < (view.cars.length > 10 ? .2 : .08)) return;
        sounds.set(name, seconds);
        sfx?.play(name, { pan: (role === 'tv' ? -x : x) / (W / 2) * .8, gain });
      };
      const self = me >= 0 ? town.looks[me].at : null;
      for (const event of view.events) {
        if (event.n <= seen) continue; seen = event.n;
        const x = event.x / 1000, z = event.z / 1000, near = self ? Math.max(0, 1 - Math.hypot(self.x - x, self.z - z) / .5) : .45, own = !!event.by && event.by === mine;
        switch (event.k) {
          case 'warning': if (role !== 'phone' || near > .58) sfx?.play('warning', { gain: .7 }); break;
          case 'slam': case 'mega': {
            const power = Math.min(1, .45 + (event.a ?? 100) / 250), range = event.k === 'mega' ? MEGA : 1;
            fx.dust(x, z, 14, .32 + power * .2, .015); fx.ring(x, z, HAND.bump * range, '#fff6e5'); fx.ring(x, z, HAND.squash * range, '#ffd24a', .3);
            if (event.k === 'mega') { fx.word('mega', x, .14, z, .15); fx.burst(x, .05, z, 20, .58, .007, STARS); }
            world.shake = Math.max(world.shake, near * power); hear(event.k, x, undefined, power);
            if (role === 'phone' && near > .1) sfx?.play(event.k, { gain: near * power });
            break;
          }
          case 'boost': fx.dust(x, z, 5, .15, .005); hear('boost', x, event.by); break;
          case 'shield': fx.ring(x, z, .046, '#5affde'); hear('shield', x, event.by); break;
          case 'block': fx.word('block', x, .095, z, .11); fx.burst(x, .036, z, 12, .43, .005, SPARKS); hear('block', x, event.by); if (own) navigator.vibrate?.([32, 30, 32]); break;
          case 'warp': fx.word('warp', x, .075, z, .11); fx.ring(x, z, .09, '#c080fc'); fx.burst(x, .02, z, 10); hear('warp', x, event.by); break;
          case 'squash': fx.word('splat', x, .07, z, .1); fx.burst(x, .012, z, 9, .45, .0055, STARS); hear('squash', x, event.by); world.news = { x, z, at: seconds }; if (own) navigator.vibrate?.([90, 40, 60]); break;
          case 'bump': fx.word('bonk', x, .06, z, .07); fx.dust(x, z, 5, .18, .008); hear('bump', x, event.by); break;
          case 'swat': fx.word('whee', x, .09, z, .1); fx.dust(x, z, 7, .3, .01); hear('swat', x, event.by); world.news = { x, z, at: seconds }; if (own) navigator.vibrate?.(70); break;
          case 'grab': fx.word('yoink', x, .1, z, .1); hear('grab', x, event.by); world.news = { x, z, at: seconds }; if (own) navigator.vibrate?.(50); break;
          case 'toss': hear('toss', x, event.by); break;
          case 'free': fx.word('phew', x, .12, z, .08); fx.burst(x, .08, z, 6, .3, .005); hear('free', x, event.by); break;
          case 'over': hear('over', x, event.by); break;
          case 'land': fx.dust(x, z, 6, .2, .009); hear('land', x, event.by, .7); break;
          case 'back': fx.ring(x, z, .05, '#fff6e5', .35); town.kick(event.a ?? -1, 8); hear('back', x, event.by, .6); break;
          case 'pickup': case 'star':
            if (event.k === 'star') { fx.word('star', x, .085, z, .083); fx.burst(x, .03, z, 8, .37, .006, STARS); }
            fx.ring(x, z, .05, '#ffd24a', .4); town.kick(event.a ?? -1, 5); hear(event.k, x, event.by, .7); break;
          case 'deliver': case 'double':
            fx.word(event.k === 'double' ? 'double' : 'charge', RAY.x, .2, RAY.z, .075);
            fx.ring(RAY.x, RAY.z, .1, '#5fe1ff'); fx.burst(RAY.x, .17, RAY.z, 6, .3, .005, SPARKS); town.kickRay(); hear(event.k, x, event.by); break;
          case 'zap': zapAt = seconds; fx.word('zap', RAY.x, .3, RAY.z, .2); fx.burst(RAY.x, .2, RAY.z, 30, .8, .008); fx.ring(RAY.x, RAY.z, .3, '#ffe14a', .7); town.kickRing((event.a ?? 1) - 1); town.kickRay(); sfx?.play('zap'); world.news = { x: 0, z: .35, at: seconds }; break;
          case 'flat': { const lot = LOTS[event.a ?? 0]; fx.word('crunch', x, HEIGHT[lot.kind] * .5 + .05, z, .1); fx.dust(x, z, 12, .34, .017, .01); fx.burst(x, .03, z, 8, .5, .006, RUBBLE); hear('flat', x, undefined); break; }
          case 'pop': fx.word('pop', x, HEIGHT[LOTS[event.a ?? 0].kind] + .04, z, .09); fx.ring(x, z, .11, '#78d955'); fx.burst(x, .06, z, 10, .45, .0055); hear('pop', x, undefined, .8); break;
          case 'sting': fx.word('ouch', x, .14, z, .1); fx.burst(x, .09, z, 12, .5, .005, SPARKS); fx.ring(RAY.x, RAY.z, RAY.keepOut + .02, '#5fe1ff', .35); hear('sting', x, undefined); break;
        }
      }
      // The turn's opening horn, its closing jingle and the last ten seconds, on the screens that carry the room's sound.
      if (view.phase !== phase) { if (role !== 'phone') { if (view.phase === 'live' && phase === 'ready') sfx?.play('start'); if (view.phase === 'recap' && view.won) sfx?.play(view.won); } phase = view.phase; }
      const seconds10 = Math.ceil(view.remainingMs / 1000); if (role === 'tv' && view.phase === 'live' && seconds10 <= 10 && seconds10 !== ticked) { ticked = seconds10; sfx?.play('tick'); }
      const palms = (['left', 'right'] as const).map(side => pose?.palms?.[side] ?? pose?.hands?.[side] ?? null);
      const motion = reduced ? 0 : seconds;
      town.update(view, wires, palms, pose ? pose.head.p : null, me, motion, dt);
      giant.update(pose, view.limp, view.gaze, seconds - zapAt, motion, dt, gloves, view.chain);
      fx.update(dt); sky.update(motion, view.district);
      world.shake *= Math.exp(-dt * 7);
    },
  };
  return world;
}
export type World = ReturnType<typeof buildWorld>;
