/**
 * A gremlin's view, on its phone: the room its vent looks into, from a perch above the grille with the ceiling off, and a
 * ring on each hop spot it can reach into. While it runs the ducts the camera follows it over the house; while its
 * clatterbug is out the camera rides behind the bug. Loaded on demand, so a phone that never plays gremlin never downloads three.js.
 */
import { useEffect, useRef, useState } from 'react';
import { xrQuality } from '../../../party-xr/src/quality';
import { Color, Fog, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { XR_LAYERS, unpackPose, yawOf } from '../../../party-xr/src/client';
import { crawlAt } from './house';
import { houseOf } from './houses/index';
import type { TrapKind, View } from './model';
import { createWorld, type Who } from './world';
import { heldToys } from './hands';
import { projectRings } from './rings';

export type VentCamProps = {
  view: View;
  /** The gremlin this phone plays or belongs to. */
  gremlin: string; scout?: number; canPlace: boolean; serverNowMs(): number;
  /** Hop spots the held trap may be dropped on; the rest of the room's spots are shown but shut. */
  open: readonly number[]; holding: TrapKind | null;
  onDrop(node: number): void; onFail(): void;
};
const NIGHT = new Color('#0b0916');
export default function VentCam(props: VentCamProps) {
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), rings = useRef(new Map<number, HTMLButtonElement>()), latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const scope = new ResourceScope(), scene = new Scene(), fog = new Fog(NIGHT, 4, 22), world = createWorld(scope), camera = new PerspectiveCamera(70, 1, .05, 120);
    scene.background = NIGHT; scene.fog = fog; scene.add(world.group); camera.layers.enable(XR_LAYERS.outside);
    const head = new Vector3(), fit = heldToys(), look = new Quaternion(), eye = new Vector3(), perch = new Vector3(), focus = new Vector3(), want = new Vector3(), spot = new Vector3(), at = { x: 0, y: 0, z: 0, yaw: 0 }, who: Who = { head: null, yaw: 0, hand: null, aim: null, lamp: null, target: -1, reveal: true };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let seen = false, mode = '', width = 0, height = 0;
    mountThreeScene(canvas.current!, {
      signal: scope.signal, scene, camera, quality: xrQuality(),
      resize(aspect) { width = canvas.current!.clientWidth; height = canvas.current!.clientHeight; camera.aspect = aspect; camera.updateProjectionMatrix(); },
      frame(_nowMs, dt) {
        const { view, serverNowMs, scout } = latest.current, now = serverNowMs(), house = houseOf(view.turn.house), gremlin = view.gremlins.find(item => item.id === latest.current.gremlin), k = 1 - Math.exp(-dt * 6);
        const pose = view.pose && unpackPose(view.pose), node = house.nodes[view.wearer.node] ?? house.nodes[house.start];
        // The wearer, a little smoothed: phones get the pose at snapshot rate.
        if (pose) {
          want.set(pose.head.p[0], pose.head.p[1], pose.head.p[2]); if (who.head) head.lerp(want, Math.min(1, dt * 14)); else head.copy(want);
          who.head = head; who.yaw = yawOf(pose.head.q);
          Object.assign(who, fit(head, look.set(...pose.head.q), pose.ray.d, pose.selectHand, pose.palms?.left, pose.palms?.right));
        } else who.head = who.hand = who.aim = who.lamp = null;
        // Keep a reduced-motion phone at the old grille until arrival, without revealing the destination early.
        const travelling = gremlin && scout === undefined && now < gremlin.arriveAt;
        const perchAt = scout ?? (travelling && reduced.matches ? gremlin.from : gremlin?.vent);
        const vent = perchAt === undefined ? null : house.vents[perchAt];
        if (gremlin && vent) {
          const bug = scout === undefined && view.bugs.find(item => item.by === gremlin.id), running = travelling && !reduced.matches, next = bug ? 'bug' : running ? 'run' : `vent-${perchAt}`, cut = next !== mode || !seen; mode = next; seen = true;
          if (bug) { want.set(bug.x + Math.sin(bug.yaw) * 1.7, bug.y + 1.15, bug.z + Math.cos(bug.yaw) * 1.7); spot.set(bug.x - Math.sin(bug.yaw) * 2.2, bug.y + .35, bug.z - Math.cos(bug.yaw) * 2.2); }
          else if (running) { crawlAt(house.crawl(gremlin.from, gremlin.vent), (now - gremlin.leftAt) / Math.max(1, gremlin.arriveAt - gremlin.leftAt), at); want.set(at.x, at.y + 7, at.z + 6.4); spot.set(at.x, at.y, at.z); }
          else {
            // The perch: over the grille, above where the ceiling would be, looking down into the room. It leans toward the wearer when they are in it.
            const room = house.room[vent.room], deep = Math.min(9, Math.max(...room.poly.map(([x, z]) => (x - vent.x) * vent.nx + (z - vent.z) * vent.nz)));
            want.set(vent.x + vent.nx * .2, room.y + room.h + 1.3, vent.z + vent.nz * .2); spot.set(vent.x + vent.nx * deep * .46, room.y + .3, vent.z + vent.nz * deep * .46);
            if (!reduced.matches && node.room === vent.room) spot.lerp(eye.set(node.x, node.y + 1, node.z), .4);
          }
          if (cut) { perch.copy(want); focus.copy(spot); } else { perch.lerp(want, bug ? Math.min(1, dt * 9) : k); focus.lerp(spot, bug ? Math.min(1, dt * 9) : k); }
          camera.position.copy(perch); camera.lookAt(focus); const fov = bug ? 74 : running ? 46 : 70; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
          if (!travelling && !bug && width && height) for (const ring of projectRings(camera, house, vent.room, width, height, gremlin.size > 1)) {
            const element = rings.current.get(ring.node); if (!element) continue;
            const dx = ring.floorX - ring.x, dy = ring.floorY - ring.y, length = Math.hypot(dx, dy);
            element.style.transform = `translate(-50%, -50%) translate(${ring.x.toFixed(1)}px, ${ring.y.toFixed(1)}px)`;
            element.style.setProperty('--leader', length > 18 ? `${length.toFixed(1)}px` : '0px');
            element.style.setProperty('--angle', `${Math.atan2(dy, dx).toFixed(3)}rad`);
          }
        }
        world.update(view, now, dt, who);
        const lid = mode !== 'bug'; fog.near = lid ? 60 : 4; fog.far = lid ? 160 : 22 - world.dark * 10;
      },
      onReady: () => setReady(true), onError: () => latest.current.onFail(),
    });
    return () => scope.dispose();
  }, []);
  const { view, open, holding } = props, house = houseOf(view.turn.house), gremlin = view.gremlins.find(item => item.id === props.gremlin), room = gremlin ? house.vents[gremlin.vent]?.room : null;
  return <>
    <canvas ref={canvas} aria-label="The room your vent looks into"/>
    {!ready && <p className="wg-vent-off wg-opening">Opening the vent…</p>}
    {props.canPlace && <div className="wg-rings" data-holding={!!holding}>{house.nodes.map((node, index) => node.room !== room ? null : <button key={`${house.id}${index}`} type="button" data-node={index} data-shut={!open.includes(index)} disabled={!open.includes(index)} aria-label={`Hop spot ${node.id}`} ref={element => { if (element) rings.current.set(index, element); else rings.current.delete(index); }} onClick={() => props.onDrop(index)}><span/></button>)}</div>}
  </>;
}
