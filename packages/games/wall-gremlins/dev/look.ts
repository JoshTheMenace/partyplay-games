// The house on its own, with a made-up game state. Query: ?at=<hop spot id>&yaw=<degrees, 0 = north, clockwise>&pitch=<degrees>&fov=72,
// or ?view=cutaway. `window.__look` drives it from a script: stand(id, yaw, pitch), put(x, y, z, yaw, pitch), cutaway(),
// follow(metres), and `view`, the state object the world draws (edit it freely; `now()` is its clock).
import { Color, Fog, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { ResourceScope } from '../../../party-runtime/src/index';
import { NODES, PLAN, arrange, nodeIndex } from '../src/house';
import type { View } from '../src/model';
import { createWorld, type Who } from '../src/world';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!, query = new URLSearchParams(location.search), scope = new ResourceScope();
const renderer = new WebGLRenderer({ canvas, antialias: true }), scene = new Scene(), camera = new PerspectiveCamera(72, 1, .05, 120);
const NIGHT = new Color('#0b0916'), fog = new Fog(NIGHT, 4, 22); scene.background = NIGHT; scene.fog = fog;
const world = createWorld(scope); scene.add(world.group); camera.rotation.order = 'YXZ';
const start = arrange(7), now = () => performance.now();
const view: View = {
  headsetId: 'headset', pose: null, turn: { id: 1, phase: 'live', wearer: 'a', wearerName: 'Ada', remainingMs: 90000, totalMs: 150000, index: 0, count: 3 }, people: [],
  gremlins: [
    { id: 'b', name: 'Bo', color: '#ff5d8f', bot: false, energy: 60, points: 0, total: 0, vent: 0, from: 0, leftAt: 0, arriveAt: 0, dazedUntil: 0, safeUntil: 0, peekUntil: 0 },
    { id: 'c', name: 'Cy', color: '#35d0ba', bot: false, energy: 60, points: 0, total: 0, vent: 2, from: 2, leftAt: 0, arriveAt: 0, dazedUntil: 0, safeUntil: 0, peekUntil: 0 },
    { id: 'd', name: 'Di', color: '#ffb000', bot: true, energy: 60, points: 0, total: 0, vent: 9, from: 9, leftAt: 0, arriveAt: 0, dazedUntil: 0, safeUntil: 0, peekUntil: 0 },
  ],
  machines: start.machines, moved: { bookcase: 0, bridge: 0, drum: 0, trap: 0 }, drumFrom: start.machines.drum, cogs: start.cogs,
  wearer: { node: nodeIndex('f0'), from: nodeIndex('f0'), hopAt: 0, hopReadyAt: 0, cogs: 0, score: 0, gooUntil: 0, tiedUntil: 0, bonkReadyAt: 0 },
  traps: [], bugs: [], darkUntil: 0, darkReadyAt: 0, awake: false, openAt: 0, sprung: null, flinch: null, bonk: null, events: [], recap: null, standings: [], settings: { scares: true, comfort: 'blink', tvMap: true },
};
const head = new Vector3(), hand = new Vector3(), aim = new Vector3(), who: Who = { head, yaw: 0, hand, aim, lamp: null, target: -1, reveal: false };
let outside = false, follow = 0;
const look = {
  view, now,
  put(x: number, y: number, z: number, yaw = 0, pitch = 0) { camera.position.set(x, y, z); camera.rotation.set(pitch * Math.PI / 180, -yaw * Math.PI / 180, 0); camera.fov = Number(query.get('fov') ?? 72); camera.updateProjectionMatrix(); fog.near = 4; fog.far = 22; outside = false; camera.layers.disable(6); head.copy(camera.position); who.yaw = camera.rotation.y; },
  stand(id: string, yaw = 0, pitch = 0) { const node = NODES[nodeIndex(id)]; view.wearer.node = nodeIndex(id); look.put(node.x, node.y + 1.6, node.z, yaw, pitch); },
  /** The TV's view of the whole house, or of `metres` round the wearer. */
  cutaway(metres = 0) { outside = true; follow = metres; fog.near = 200; fog.far = 400; camera.layers.enable(6); },
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
};
if (query.get('view') === 'cutaway') { look.stand(query.get('at') ?? 'f0'); look.cutaway(Number(query.get('follow') ?? 0)); } else look.stand(query.get('at') ?? 'f0', Number(query.get('yaw') ?? 0), Number(query.get('pitch') ?? 0));
let last = now();
function frame() {
  const width = canvas.clientWidth, height = canvas.clientHeight, at = now(), dt = Math.min(.1, (at - last) / 1000); last = at;
  if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
  if (outside) {
    const cx = follow ? head.x : (PLAN.x0 + PLAN.x1) / 2, cz = follow ? head.z : (PLAN.z0 + PLAN.z1) / 2 - 1, span = follow || 30;
    camera.fov = 26; camera.position.set(cx, span * 1.55, cz + span * .9); camera.lookAt(cx, 0, cz);
  } else { hand.set(.26, -.3, -.45).applyQuaternion(camera.quaternion).add(head); aim.set(0, 0, -1).applyQuaternion(camera.quaternion); }
  camera.aspect = width / height; camera.updateProjectionMatrix();
  world.update(view, at, dt, who); fog.far = outside ? 400 : 22 - world.dark * 12;
  renderer.render(scene, camera); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
Object.assign(window, { __look: look });
