/* Dev-only: the catalogue cover, drawn by the game itself. A real room is played to a moment of the hunt (the rules, six
 * mice and a scripted giant), then one frame is drawn from a camera no screen of the game has: the giant looming over the
 * house, its gaze on a teapot that is not a teapot. tools/cover.mjs takes the picture.
 * Query: house, seed, at (seconds into the hunt), head, spot (where the teapot stands), cam, look (x,y,z each), fov. */
import { Color, PerspectiveCamera, Scene } from 'three';
import { ResourceScope } from '../../../party-runtime/src/index';
import { mountThreeScene } from '../../../party-3d/src/index';
import { neutralStage } from '../../../party-xr/src/client';
import { unpackPose, type Vec3 } from '../../../party-xr/src/pose';
import { buildGiant } from '../src/giant';
import { buildHouse } from '../src/house';
import { route } from '../src/houses';
import { GAZE, readCrumbs, readMice, readProps } from '../src/model';
import { createRoom } from './room';

const q = new URLSearchParams(location.search), list = (key: string, fallback: number[]) => q.get(key)?.split(',').map(Number) ?? fallback;
const room = createRoom(new URLSearchParams({ phones: '2', hiders: '6', house: q.get('house') ?? 'dollhouse', seed: q.get('seed') ?? '7' }), 'manual'), { rules, state } = room;
const me = state.turns.order[0] === 'p0' ? 'p1' : 'p0', head = list('head', [.3, 1.6, -2.4]) as Vec3, spot = list('spot', [.05, -.75]), mine = () => state.hiders.find(hider => hider.person.id === me);
let props: number[] = [], frames = 0;
const step = () => {
  // The giant stares at the player's mouse; the mouse runs to its mark by the game's own route and stops there.
  const at = mine(); room.script(() => at ? [at.x, 0, at.z] : null, head);
  if (at) { const [next] = route(state.house, at.x, at.z, spot[0], spot[1]), far = next ? Math.hypot(next[0] - at.x, next[1] - at.z) : 0; if (far > .03) room.setInput(me, { x: (next[0] - at.x) / far, y: (next[1] - at.z) / far }); else room.release(me); }
  room.step(); props = rules.playerView(state, me, { nowMs: room.serverNowMs(), phase: 'playing' })?.props ?? props;
};
while (state.turns.phase !== 'ready') step();
room.act('specs', { t: 'start', turn: state.turns.turn }); while (state.sub !== 'hunt') step();
// In the open, in the light, as a teapot. (The room deals a disguise from what belongs in the room: the cover wants the teapot.)
room.act(me, { t: 'disguise', turn: state.turns.turn, on: true }); for (let i = 0; i < Number(q.get('at') ?? 12) * 30; i++) step(); mine()!.kind = 0;

const canvas = document.getElementById('cover') as HTMLCanvasElement, scope = new ResourceScope(new AbortController().signal), scene = new Scene(), camera = new PerspectiveCamera(Number(q.get('fov') ?? 40), 1.6, .05, 80);
const house = buildHouse(scope), giant = buildGiant(scope), backdrop = neutralStage(scope, 5), now = room.serverNowMs(), ctx = { nowMs: now, phase: 'playing' as const };
scene.background = new Color(backdrop.color); backdrop.floor.position.y = -.045; scene.add(house.group, giant.group, backdrop.floor);
camera.position.set(...(list('cam', [.6, 3.5, 5.2]) as Vec3)); camera.lookAt(...(list('look', [.1, .5, -.6]) as Vec3)); camera.layers.enableAll();
mountThreeScene(canvas, {
  signal: scope.signal, scene, camera, quality: 'balanced',
  // Twice the size the cover is kept at: the tool scales it down for clean edges.
  configure(renderer) { renderer.setPixelRatio(devicePixelRatio); renderer.setSize(1280, 800, false); }, resize() {},
  frame(_, dt) {
    const view = rules.publicView(state, ctx), own = rules.playerView(state, me, ctx)!, pose = unpackPose(view.pose!), colors: string[] = [];
    view.cast.forEach((person, i) => { const slot = view.tally[i * 4 + 3] ?? -1; if (slot >= 0) colors[slot] = person.color; });
    house.show(view.house); house.light({});
    house.draw({ props: readProps(props), mice: readMice(own.mice), crumbs: readCrumbs(own.crumbs), dust: state.dust.map(puff => ({ x: puff.x, z: puff.z, age: (now - puff.at) / 1000 })), colors, me: own.me!.slot, rings: true }, now, dt);
    house.gaze(pose.head, GAZE, 1, .72); giant.show(pose, state.scale, '#ff5748', 1, true, 1.4);
  },
  // One picture: a few frames to settle, then the canvas is left alone.
  render(renderer, drawScene, drawCamera) { if (frames++ < 3) renderer.render(drawScene, drawCamera); },
  onReady() { requestAnimationFrame(() => requestAnimationFrame(() => { (window as unknown as { __coverReady: boolean }).__coverReady = true; })); }, onError: error => console.error(error),
});
