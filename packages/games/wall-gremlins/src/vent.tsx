/**
 * A gremlin's eye view, on its phone: the room through the grille it is hiding behind, with a ring on each hop spot it can
 * reach into. While it runs the ducts the camera lifts the lid and follows it; while its clatterbug is out the camera rides
 * behind the bug. Loaded on demand, so a phone that never plays gremlin never downloads three.js.
 */
import { useEffect, useRef } from 'react';
import { Color, Fog, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { XR_LAYERS, unpackPose, yawOf } from '../../../party-xr/src/client';
import { NODES, ROOMS, VENTS, crawl, crawlAt, type RoomId } from './house';
import type { TrapKind, View } from './model';
import { createWorld, type Who } from './world';

export type VentCamProps = {
  view: View; me: string; serverNowMs(): number;
  /** Hop spots this gremlin may drop the held trap on; the rest of its room's spots are shown but shut. */
  open: readonly number[]; holding: TrapKind | null;
  onDrop(node: number): void; onFail(): void;
};
const NIGHT = new Color('#0b0916');
/** The middle of each room's hop spots: where a vent camera looks when the wearer is elsewhere. */
const MIDDLE = Object.fromEntries(ROOMS.map(room => { const mine = NODES.filter(node => node.room === room.id); return [room.id, [mine.reduce((sum, node) => sum + node.x, 0) / mine.length, mine.reduce((sum, node) => sum + node.z, 0) / mine.length]]; })) as unknown as Record<RoomId, readonly [number, number]>;
export default function VentCam(props: VentCamProps) {
  const canvas = useRef<HTMLCanvasElement>(null), rings = useRef(new Map<number, HTMLButtonElement>()), latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const scope = new ResourceScope(), scene = new Scene(), fog = new Fog(NIGHT, 4, 22), world = createWorld(scope), camera = new PerspectiveCamera(74, 1, .05, 120);
    scene.background = NIGHT; scene.fog = fog; scene.add(world.group); camera.layers.enable(XR_LAYERS.outside);
    const head = new Vector3(), hand = new Vector3(), aim = new Vector3(), look = new Quaternion(), eye = new Vector3(), focus = new Vector3(), want = new Vector3(), spot = new Vector3(), at = { x: 0, y: 0, z: 0, yaw: 0 }, who: Who = { head: null, yaw: 0, hand, aim, lamp: null, target: -1, reveal: true };
    let quality: 'low' | 'balanced' = 'balanced', seen = false, mode = ''; try { if (localStorage.getItem('party.sceneQuality') === 'low') quality = 'low'; } catch { /* Storage unavailable. */ }
    mountThreeScene(canvas.current!, {
      signal: scope.signal, scene, camera, quality,
      resize(aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); },
      frame(_nowMs, dt) {
        const { view, me, serverNowMs } = latest.current, now = serverNowMs(), gremlin = view.gremlins.find(item => item.id === me), k = 1 - Math.exp(-dt * 6);
        const pose = view.pose && unpackPose(view.pose), node = NODES[view.wearer.node];
        // The wearer, a little smoothed: phones get the pose at snapshot rate.
        if (pose) {
          want.set(pose.head.p[0], pose.head.p[1], pose.head.p[2]); if (who.head) head.lerp(want, Math.min(1, dt * 14)); else head.copy(want);
          who.head = head; who.yaw = yawOf(pose.head.q); look.set(pose.head.q[0], pose.head.q[1], pose.head.q[2], pose.head.q[3]); aim.set(pose.ray.d[0], pose.ray.d[1], pose.ray.d[2]);
          const right = pose.palms?.right; if (right) hand.set(right[0], right[1], right[2]); else hand.set(.34, -.34, -.62).applyQuaternion(look).add(head);
        } else who.head = null;
        if (gremlin) {
          const vent = VENTS[gremlin.vent], bug = view.bugs.find(item => item.by === me), running = now < gremlin.arriveAt, next = bug ? 'bug' : running ? 'run' : 'vent', cut = next !== mode || !seen; mode = next; seen = true;
          if (bug) { want.set(bug.x + Math.sin(bug.yaw) * 1.7, bug.y + 1.15, bug.z + Math.cos(bug.yaw) * 1.7); spot.set(bug.x - Math.sin(bug.yaw) * 2.2, bug.y + .35, bug.z - Math.cos(bug.yaw) * 2.2); }
          else if (running) { crawlAt(crawl(gremlin.from, gremlin.vent), (now - gremlin.leftAt) / Math.max(1, gremlin.arriveAt - gremlin.leftAt), at); want.set(at.x, at.y + 8.5, at.z + 5.2); spot.set(at.x, at.y, at.z); }
          else {
            // Through the grille: mostly the room, leaning toward the wearer when they are in it.
            want.set(vent.x + vent.nx * .5, vent.y - .04, vent.z + vent.nz * .5); spot.set(MIDDLE[vent.room][0], NODES[vent.node].y + .7, MIDDLE[vent.room][1]);
            if (node.room === vent.room) spot.lerp(eye.set(node.x, node.y + 1.3, node.z), .45);
          }
          if (cut) { camera.position.copy(want); focus.copy(spot); } else { camera.position.lerp(want, bug ? Math.min(1, dt * 9) : k); focus.lerp(spot, bug ? Math.min(1, dt * 9) : k); }
          camera.lookAt(focus); const fov = running && !bug ? 46 : 74; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
        }
        world.update(view, now, dt, who);
        const lid = mode === 'run'; fog.near = lid ? 60 : 4; fog.far = lid ? 160 : 22 - world.dark * 10;
        // Rings ride on the hop spots: placed by hand each frame, so they stay glued to the floor as the camera leans.
        for (const [index, element] of rings.current) {
          const item = NODES[index]; spot.set(item.x, item.y + .06, item.z).project(camera);
          const behind = spot.z > 1, x = Math.max(.1, Math.min(.9, ((behind ? -spot.x : spot.x) + 1) / 2)), y = Math.max(.2, Math.min(.86, behind ? .86 : (1 - spot.y) / 2));
          element.style.transform = `translate(-50%, -50%) translate(${(x * canvas.current!.clientWidth).toFixed(1)}px, ${(y * canvas.current!.clientHeight).toFixed(1)}px)`;
        }
      },
      onReady() {}, onError: () => latest.current.onFail(),
    });
    return () => scope.dispose();
  }, []);
  const { view, me, open, holding } = props, gremlin = view.gremlins.find(item => item.id === me), room = gremlin ? VENTS[gremlin.vent].room : null;
  return <>
    <canvas ref={canvas} aria-label="The room through your vent"/>
    <div className="wg-rings" data-holding={!!holding}>{NODES.map((node, index) => node.room !== room ? null : <button key={index} type="button" data-node={index} data-shut={!open.includes(index)} aria-label={`Hop spot ${node.id}`} ref={element => { if (element) rings.current.set(index, element); else rings.current.delete(index); }} onClick={() => props.onDrop(index)}><span/></button>)}</div>
  </>;
}
