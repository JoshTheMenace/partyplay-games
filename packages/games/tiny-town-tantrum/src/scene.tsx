/**
 * One scene component for every seat. The glasses (or a stand-in) mount the giant's side; the TV mounts the news
 * helicopter with the giant's own view in the corner; each phone mounts a chase camera behind its own vehicle.
 * All three draw the same world from the same public view.
 */
import { useEffect, useRef, useState } from 'react';
import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isHeadsetSeat, isStandInSeat, mountXrHeadset, mountXrMirror, setLayer, unpackPose, useSlowed, type XrHeadset } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { chase } from './chase';
import { TvHud } from './hud';
import { DRIVE, FLAT, HELD, W, type Settings, type View } from './model';
import { FAR_LAYER } from './render/giant';
import { SKY } from './render/ground';
import { loadKit, type Kit } from './render/kit';
import { Tracks, buildWorld } from './render/world';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, View, null>;
type Mount = { scope: ResourceScope; canvas: HTMLCanvasElement; scene: Scene; kit: Kit; sfx: XrSfx; tracks: Tracks; props(): Props; ready(): void; fail(error: unknown): void };
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), smooth = (k: number) => k * k * (3 - 2 * k), reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A slow arc on the far side of town, looking back over it at the giant. `wide` is how far back the frame needs. */
function overview(camera: PerspectiveCamera, seconds: number, focus: Vector3, distance: number) {
  const angle = reduced() ? .25 : Math.sin(seconds * .11) * .42 + .1;
  camera.position.set(focus.x + Math.sin(angle) * distance, .7 + (reduced() ? 0 : Math.sin(seconds * .47) * .03), focus.z - Math.cos(angle) * distance); camera.lookAt(focus);
}

/** The TV: the wide shot a news helicopter would have, and the giant's own eyes in the corner. */
function mountTv({ scope, canvas, scene, kit, sfx, tracks, props, ready, fail }: Mount) {
  const world = buildWorld(scope, kit, scene, 'tv', sfx), focus = new Vector3(-.17, .2, .04), want = new Vector3(), forward = new Vector3(); scene.background = new Color(SKY.horizon);
  let seconds = 0, zoom = 0;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 50, near: .03, smoothing: .1,
    view: { place(camera) {
      // The frame leans toward whatever just happened and tightens on it for a moment.
      const fresh = Math.max(0, 1 - (seconds - world.news.at) / 1.6), pull = reduced() ? 0 : smooth(fresh) * .45;
      want.set(-.17 + (world.news.x + .17) * pull, .2 - pull * .08, .04 + (world.news.z - .04) * pull); focus.lerp(want, .08); zoom += (pull - zoom) * .08;
      overview(camera, seconds, focus, 1.56 - zoom * .45);
      if (!reduced()) { camera.position.x += (Math.random() - .5) * world.shake * .02; camera.position.y += (Math.random() - .5) * world.shake * .02; camera.rotateZ(Math.sin(seconds * 1.7) * .005); }
    } },
    // The corner: just in front of the giant's goggles, looking where they look, with their own sleeves in shot.
    outside: { place(camera) { camera.quaternion.copy(world.giant.head.turn); camera.position.copy(world.giant.head.at).addScaledVector(forward.set(0, 0, -1).applyQuaternion(camera.quaternion), .17); } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props(); seconds = nowMs / 1000; if (!view) return;
      const now = serverNowMs(), pose = tracks.pose.sample(now);
      mirror.show(pose, dt); mirror.avatar.visible = false;
      world.update(view, tracks.wires(view, now), pose, -1, null, seconds, dt);
    },
    onReady: ready, onError: fail,
  });
  mirror.outside.fov = 76; mirror.outside.near = .04; mirror.outside.updateProjectionMatrix(); mirror.camera.layers.enable(FAR_LAYER);
}

/** A phone: third person, above and behind your own vehicle, looking down at about 38 degrees. */
function mountPhone({ scope, canvas, scene, kit, sfx, tracks, props, ready, fail }: Mount) {
  const world = buildWorld(scope, kit, scene, 'phone', sfx), camera = new PerspectiveCamera(64, 1, .02, 90); scene.background = new Color(SKY.horizon); setLayer(camera, 'backdrop', true); camera.layers.enable(FAR_LAYER);
  const eye = new Vector3(), look = new Vector3(), wide = new Vector3(), wideLook = new Vector3(0, .26, .1), at = new Vector3(), face = new Vector3();
  let yaw = 0, close = 0, back = .21, rise = .2, tilt = 0, turn = -1, aspect = 1;
  mountThreeScene(canvas, {
    signal: scope.signal, scene, camera,
    resize(next) { aspect = next; camera.aspect = next; camera.fov = next < 1 ? 66 : 50; camera.updateProjectionMatrix(); },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs, playerId } = props(), seconds = nowMs / 1000; if (!view) return;
      const now = serverNowMs(), pose = tracks.pose.sample(now), me = view.drivers.indexOf(playerId ?? ''), driving = me >= 0 && (view.phase === 'live' || view.phase === 'paused');
      world.update(view, tracks.wires(view, now), pose, me, playerId, seconds, dt);
      // Between turns, and for whoever is the giant: the whole town from the far side, pulled back until it fits this screen.
      wideLook.y += ((aspect < 1 && view.phase !== 'live' && view.phase !== 'paused' ? -.24 : .26) - wideLook.y) * ease(dt, .35);
      const half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * aspect); overview(camera, seconds, wideLook, Math.max(1.15, (W / 2 + .12) / Math.tan(half) + .25)); wide.copy(camera.position);
      if (view.turn !== turn) { turn = view.turn; close = 0; }
      // Swoop down behind the vehicle when the turn starts.
      close = Math.max(0, Math.min(1, close + (driving ? dt / 1.5 : -dt / .8)));
      if (me < 0 || close <= 0) { world.giant.clear(camera.position, dt); chase.yaw = Math.atan2(camera.position.x - wideLook.x, camera.position.z - wideLook.z); return; }
      const car = world.town.looks[me], grounded = car.state === DRIVE, caught = car.state === HELD || car.state === FLAT;
      if (close <= dt / 1.5 + 1e-6) { yaw = car.heading; at.copy(car.at); }
      // The camera swings round behind the vehicle, lazily, and not at all while it drives toward the lens: steering stays readable.
      if (grounded) { const off = Math.atan2(Math.sin(car.heading - yaw), Math.cos(car.heading - yaw)); yaw += off * ease(dt, .75) * Math.max(0, .5 + .5 * Math.cos(off)) ** 2; }
      // Squashed or picked up: it swings to the far side from the giant instead, so the hand and the face behind it are both in shot.
      else if (caught && pose) { const round = Math.atan2(at.x - pose.head.p[0], at.z - pose.head.p[2]) - yaw; yaw += Math.atan2(Math.sin(round), Math.cos(round)) * ease(dt, .4); }
      at.lerp(car.at, ease(dt, .07)); back += ((caught ? .3 : .21) - back) * ease(dt, .25); rise += ((caught ? .23 : .2) - rise) * ease(dt, .25); tilt += ((caught ? 1 : 0) - tilt) * ease(dt, .3);
      eye.set(at.x + Math.sin(yaw) * back, Math.max(.06, at.y * .5 + rise), at.z + Math.cos(yaw) * back); look.set(at.x - Math.sin(yaw) * .05, at.y * .8 + .012, at.z - Math.cos(yaw) * .05);
      // Squashed or picked up: the view tips up to the face that did it.
      if (tilt > .01 && pose) look.lerp(face.set(...pose.head.p), tilt * .42);
      const k = smooth(close), shake = reduced() ? 0 : world.shake;
      camera.position.copy(wide).lerp(eye, k); camera.position.x += (Math.random() - .5) * shake * .03; camera.position.y += (Math.random() - .5) * shake * .03;
      camera.lookAt(wide.copy(wideLook).lerp(look, k)); camera.rotateZ((Math.random() - .5) * shake * .05);
      world.town.fade(camera.position, car.at, dt); world.giant.clear(camera.position, dt); chase.yaw = yaw;
    },
    onReady: ready, onError: fail,
  });
}

export default function Town(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), tracks = useRef(new Tracks()), [headset, setHeadset] = useState<XrHeadset | null>(null), [auto, setAuto] = useState(false);
  latest.current = props;
  const me = props.players.find(player => player.id === props.playerId), role = props.viewRole === 'display' ? 'tv' : me && isHeadsetSeat(me) ? 'giant' : 'phone', view = useSlowed(props.publicView, 120);
  useEffect(() => { const next = props.publicView; if (next && props.snapshotTime !== null) tracks.current.push(next, props.snapshotTime, performance.now(), unpackPose); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(SOUNDS), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scope.defer(() => { sfx.dispose(); scene.clear(); tracks.current.clear(); });
    void loadKit(scope).then(kit => {
      if (scope.signal.aborted) return;
      const mount: Mount = { scope, canvas: canvas.current!, scene, kit, sfx, tracks: tracks.current, props: () => latest.current, ready: () => latest.current.onReady(), fail };
      if (role === 'tv') return mountTv(mount);
      if (role === 'phone') return mountPhone(mount);
      // The giant. The town hangs off a stage in the wearer's tracking space; the pose travels relative to it, so every other screen draws the town at its origin.
      const stage = new XrStage(scope), backdrop = new Color(SKY.horizon), standIn = isStandInSeat(me ?? {}); scene.add(stage.group);
      // On a screen that is not see-through the floor is a deck of cloud at the wearer's feet, wherever the town was put.
      const world = buildWorld(scope, kit, stage.group, 'giant', sfx, 0), sky = world.sky.group; scene.add(sky);
      let logic: ReturnType<typeof mountWearer> | null = null, drawn: Parameters<typeof world.update>[2] = null;
      const mounted = mountXrHeadset(mount.canvas, {
        signal: scope.signal, scene, session: { prefer: 'ar', fallback: true, features: ['hand-tracking'], framebufferScale: .85 }, standIn, frameOf: stage.group, fov: 60, near: .03, clock: () => latest.current.serverNowMs(),
        frame(xr) {
          scene.background = xr.passthrough ? null : backdrop; const next = latest.current.publicView; if (!next) return;
          const wires = tracks.current.wires(next, latest.current.serverNowMs()); logic?.setWires(wires); logic?.frame(xr);
          // The wearer's own hands are drawn from the pose just sent, not from the echo: no lag between a hand and its glove.
          world.update(next, wires, drawn, -1, null, xr.nowMs / 1000, xr.dtSeconds, !xr.passthrough);
        },
        onPose(_packed, pose, sampledAtMs) { if (!logic) return; const out = logic.input(pose, sampledAtMs); drawn = out.pose; latest.current.setInput(out.held); },
        onReady: mount.ready, onError: fail,
      });
      mounted.rig.add(stage.group); logic = mountWearer(scope, mounted, stage, world, sfx, () => latest.current, setAuto); setHeadset(mounted);
    }).catch(fail);
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  const name = view?.roster.find(seat => seat.id === view.wearer)?.name;
  return <><canvas ref={canvas} aria-label={role === 'giant' ? 'The town in front of you' : role === 'tv' ? 'The giant over the town, from a helicopter' : 'Your vehicle, from behind'}/>{role === 'giant'
    ? <><XrHeadsetPanel headset={headset} title="Tiny Town Tantrum"/>{headset?.getState().standIn && <div className="ttt-standin">{!auto && <p><b>Click</b> slams. <b>Drag</b> while down swats. <b>Shift + click</b> pinches: lift, then let go to throw.</p>}<label><input type="checkbox" checked={auto} onChange={event => window.__tttGiant?.auto(event.target.checked)}/> Let the computer be the giant</label></div>}</>
    : role === 'tv' ? <XrMirrorFrame label={view?.phase === 'live' && name ? `Live: ${name} is the giant` : 'Tiny Town Tantrum'} insetLabel="Giant cam" live={!!view?.pose}>{view && <TvHud view={view}/>}</XrMirrorFrame> : null}</>;
}
