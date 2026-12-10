// A house on its own, on the real rules with nobody playing. Query: ?house=<id>&at=<hop spot id>&yaw=<degrees, 0 = north,
// clockwise>&pitch=<degrees>&fov=72&seed=7, or ?view=cutaway. `window.__look` drives it from a script: stand(id, yaw, pitch),
// put(x, y, z, yaw, pitch), cutaway(metres), tick(ms), and `state`, the rules' own state (edit it freely; `now()` is its clock).
import { Color, Fog, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { ResourceScope } from '../../../party-runtime/src/index';
import { packPose, restPose } from '../../../party-xr/src/index';
import { HOUSES } from '../src/houses/index';
import type { Held } from '../src/model';
import { rules } from '../src/server';
import { createWorld, type Who } from '../src/world';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!, query = new URLSearchParams(location.search), scope = new ResourceScope();
const renderer = new WebGLRenderer({ canvas, antialias: true }), scene = new Scene(), camera = new PerspectiveCamera(72, 1, .05, 120);
const NIGHT = new Color('#0b0916'), fog = new Fog(NIGHT, 4, 22); scene.background = NIGHT; scene.fog = fog;
const world = createWorld(scope); scene.add(world.group); camera.rotation.order = 'YXZ';
let skipped = 0;
const house = HOUSES.find(item => item.id === query.get('house')) ?? HOUSES[0], now = () => performance.now() + skipped;
const players = [{ id: 'headset', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } }, ...[['a', 'Ada', '#ffd24a'], ['b', 'Bo', '#ff5d8f'], ['c', 'Cy', '#35d0ba'], ['d', 'Di', '#ffb000']].map(([id, name, color]) => ({ id, name, color }))];
const state = rules.create({ roomId: `look-${Math.random()}`, roundId: 'look', players, seed: Number(query.get('seed') ?? 7), nowMs: now() }, rules.validateSettings({ house: house.id, bots: 'off' }));
const worn = new Map<string, Held>([['headset', packPose({ ...restPose('standin'), worn: true })]]);
/** Run the rules forward: the page's clock jumps with them. */
const tick = (ms: number) => { for (let t = 0; t < ms; t += 33) { skipped += 33; rules.tick(state, worn, .033, now()); } };
tick(1200); if (query.get('phase') !== 'ready') { rules.applyAction(state, 'headset', { k: 'skip', turn: 1 }, now()); rules.applyAction(state, 'headset', { k: 'start', turn: 1, charm: 'galoshes' }, now()); for (const gremlin of state.gremlins) gremlin.nextBotAt = Infinity; }
const head = new Vector3(), hand = new Vector3(), aim = new Vector3(), who: Who = { head, yaw: 0, hand, aim, lamp: null, target: -1, reveal: false };
let outside = false, follow = 0;
const look = {
  state, house, now, tick, who,
  put(x: number, y: number, z: number, yaw = 0, pitch = 0) { camera.position.set(x, y, z); camera.rotation.set(pitch * Math.PI / 180, -yaw * Math.PI / 180, 0); camera.fov = Number(query.get('fov') ?? 72); camera.updateProjectionMatrix(); fog.near = 4; fog.far = 22; outside = false; camera.layers.disable(6); head.copy(camera.position); who.yaw = camera.rotation.y; },
  stand(id: string, yaw = 0, pitch = 0) { const node = house.nodes[house.nodeIndex(id)]; state.wearer.node = house.nodeIndex(id); look.put(node.x, node.y + 1.6, node.z, yaw, pitch); },
  /** The TV's view of the whole house, or of `metres` round the wearer. */
  cutaway(metres = 0) { outside = true; follow = metres; fog.near = 200; fog.far = 400; camera.layers.enable(6); },
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
};
if (query.get('view') === 'cutaway') { look.stand(query.get('at') ?? house.nodes[house.start].id); look.cutaway(Number(query.get('follow') ?? 0)); } else look.stand(query.get('at') ?? house.nodes[house.start].id, Number(query.get('yaw') ?? 0), Number(query.get('pitch') ?? 0));
let last = now();
function frame() {
  const width = canvas.clientWidth, height = canvas.clientHeight, at = now(), dt = Math.min(.1, (at - last) / 1000), plan = house.plan; last = at;
  if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
  if (outside) {
    const cx = follow ? head.x : (plan.x0 + plan.x1) / 2, cz = follow ? head.z : (plan.z0 + plan.z1) / 2 - 1, span = follow || 30;
    camera.fov = 26; camera.position.set(cx, span * 1.55, cz + span * .9); camera.lookAt(cx, 0, cz);
  } else { hand.set(.26, -.3, -.45).applyQuaternion(camera.quaternion).add(head); aim.set(0, 0, -1).applyQuaternion(camera.quaternion); }
  camera.aspect = width / height; camera.updateProjectionMatrix();
  world.update(rules.publicView(state, { nowMs: at, phase: 'playing' }), at, dt, who); fog.far = outside ? 400 : 22 - world.dark * 12;
  renderer.render(scene, camera); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
Object.assign(window, { __look: look });
