/**
 * A gremlin's view, on its phone: the room its vent looks into, from a perch above the grille with the ceiling off, and a
 * ring on each hop spot it can reach into. While it runs the ducts the camera follows it over the house; while its
 * clatterbug is out the camera rides behind the bug. Loaded on demand, so a phone that never plays gremlin never downloads three.js.
 */
import { useEffect, useRef } from 'react';
import { Color, Fog, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { XR_LAYERS, unpackPose, yawOf } from '../../../party-xr/src/client';
import { crawlAt } from './house';
import { houseOf } from './houses/index';
import type { TrapKind, View } from './model';
import { createWorld, type Who } from './world';

export type VentCamProps = {
  view: View;
  /** The gremlin this phone plays or belongs to. */
  gremlin: string; serverNowMs(): number;
  /** Hop spots the held trap may be dropped on; the rest of the room's spots are shown but shut. */
  open: readonly number[]; holding: TrapKind | null;
  onDrop(node: number): void; onFail(): void;
};
const NIGHT = new Color('#0b0916');
export default function VentCam(props: VentCamProps) {
  const canvas = useRef<HTMLCanvasElement>(null), rings = useRef(new Map<number, HTMLButtonElement>()), latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const scope = new ResourceScope(), scene = new Scene(), fog = new Fog(NIGHT, 4, 22), world = createWorld(scope), camera = new PerspectiveCamera(70, 1, .05, 120);
    scene.background = NIGHT; scene.fog = fog; scene.add(world.group); camera.layers.enable(XR_LAYERS.outside);
    const head = new Vector3(), hand = new Vector3(), aim = new Vector3(), look = new Quaternion(), eye = new Vector3(), focus = new Vector3(), want = new Vector3(), spot = new Vector3(), at = { x: 0, y: 0, z: 0, yaw: 0 }, who: Who = { head: null, yaw: 0, hand, aim, lamp: null, target: -1, reveal: true };
    let quality: 'low' | 'balanced' = 'balanced', seen = false, mode = ''; try { if (localStorage.getItem('party.sceneQuality') === 'low') quality = 'low'; } catch { /* Storage unavailable. */ }
    mountThreeScene(canvas.current!, {
      signal: scope.signal, scene, camera, quality,
      resize(aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); },
      frame(_nowMs, dt) {
        const { view, serverNowMs } = latest.current, now = serverNowMs(), house = houseOf(view.turn.house), gremlin = view.gremlins.find(item => item.id === latest.current.gremlin), k = 1 - Math.exp(-dt * 6);
        const pose = view.pose && unpackPose(view.pose), node = house.nodes[view.wearer.node] ?? house.nodes[house.start];
        // The wearer, a little smoothed: phones get the pose at snapshot rate.
        if (pose) {
          want.set(pose.head.p[0], pose.head.p[1], pose.head.p[2]); if (who.head) head.lerp(want, Math.min(1, dt * 14)); else head.copy(want);
          who.head = head; who.yaw = yawOf(pose.head.q); look.set(pose.head.q[0], pose.head.q[1], pose.head.q[2], pose.head.q[3]); aim.set(pose.ray.d[0], pose.ray.d[1], pose.ray.d[2]);
          const right = pose.palms?.right; if (right) hand.set(right[0], right[1], right[2]); else hand.set(.34, -.34, -.62).applyQuaternion(look).add(head);
        } else who.head = null;
        const vent = gremlin && house.vents[gremlin.vent];
        if (gremlin && vent) {
          const bug = view.bugs.find(item => item.by === gremlin.id), running = now < gremlin.arriveAt, next = bug ? 'bug' : running ? 'run' : 'vent', cut = next !== mode || !seen; mode = next; seen = true;
          if (bug) { want.set(bug.x + Math.sin(bug.yaw) * 1.7, bug.y + 1.15, bug.z + Math.cos(bug.yaw) * 1.7); spot.set(bug.x - Math.sin(bug.yaw) * 2.2, bug.y + .35, bug.z - Math.cos(bug.yaw) * 2.2); }
          else if (running) { crawlAt(house.crawl(gremlin.from, gremlin.vent), (now - gremlin.leftAt) / Math.max(1, gremlin.arriveAt - gremlin.leftAt), at); want.set(at.x, at.y + 7, at.z + 6.4); spot.set(at.x, at.y, at.z); }
          else {
            // The perch: over the grille, above where the ceiling would be, looking down into the room. It leans toward the wearer when they are in it.
            const room = house.room[vent.room], deep = Math.min(9, Math.max(...room.poly.map(([x, z]) => (x - vent.x) * vent.nx + (z - vent.z) * vent.nz)));
            want.set(vent.x + vent.nx * .2, room.y + room.h + 1.3, vent.z + vent.nz * .2); spot.set(vent.x + vent.nx * deep * .46, room.y + .3, vent.z + vent.nz * deep * .46);
            if (node.room === vent.room) spot.lerp(eye.set(node.x, node.y + 1, node.z), .4);
          }
          if (cut) { camera.position.copy(want); focus.copy(spot); } else { camera.position.lerp(want, bug ? Math.min(1, dt * 9) : k); focus.lerp(spot, bug ? Math.min(1, dt * 9) : k); }
          camera.lookAt(focus); const fov = bug ? 74 : running ? 46 : 70; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
        }
        world.update(view, now, dt, who);
        const lid = mode !== 'bug'; fog.near = lid ? 60 : 4; fog.far = lid ? 160 : 22 - world.dark * 10;
        // Rings ride on the hop spots: placed by hand each frame, so they stay glued to the floor as the camera leans.
        for (const [index, element] of rings.current) {
          const item = house.nodes[index]; if (!item) continue; spot.set(item.x, item.y + .06, item.z).project(camera);
          const behind = spot.z > 1, x = Math.max(.1, Math.min(.9, ((behind ? -spot.x : spot.x) + 1) / 2)), y = Math.max(.16, Math.min(.86, behind ? .86 : (1 - spot.y) / 2));
          element.style.transform = `translate(-50%, -50%) translate(${(x * canvas.current!.clientWidth).toFixed(1)}px, ${(y * canvas.current!.clientHeight).toFixed(1)}px)`;
        }
      },
      onReady() {}, onError: () => latest.current.onFail(),
    });
    return () => scope.dispose();
  }, []);
  const { view, open, holding } = props, house = houseOf(view.turn.house), gremlin = view.gremlins.find(item => item.id === props.gremlin), room = gremlin ? house.vents[gremlin.vent]?.room : null;
  return <>
    <canvas ref={canvas} aria-label="The room your vent looks into"/>
    <div className="wg-rings" data-holding={!!holding}>{house.nodes.map((node, index) => node.room !== room ? null : <button key={`${house.id}${index}`} type="button" data-node={index} data-shut={!open.includes(index)} aria-label={`Hop spot ${node.id}`} ref={element => { if (element) rings.current.set(index, element); else rings.current.delete(index); }} onClick={() => props.onDrop(index)}><span/></button>)}</div>
  </>;
}
