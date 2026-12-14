/**
 * One scene component for every seat. The glasses (or a stand-in) mount the giant's side; the TV mounts the news
 * helicopter with the giant's own view in the corner; each phone mounts a chase camera behind its own vehicle.
 * All three draw the same world from the same public view.
 */
import { useEffect, useRef, useState } from 'react';
import { xrQuality } from '../../../party-xr/src/quality';
import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import { mountThreeScene, type Quality, type SceneMetrics } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isHeadsetSeat, isStandInSeat, mountXrHeadset, mountXrMirror, setLayer, unpackPose, useSlowed, type XrHeadset } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { MUSIC, passage } from './music';
import { chase, frameDriver, roadYaw } from './chase';
import { TvHud } from './hud';
import { DISTRICTS, DRIVE, FLAT, HELD, W, type Settings, type View } from './model';
import { FAR_LAYER } from './render/giant';
import { SKY } from './render/ground';
import { loadKit, type Kit } from './render/kit';
import { Tracks, buildWorld } from './render/world';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, View, null>;
declare global { interface Window { __tttView?: View; __tttMetrics?: SceneMetrics } }
type Mount = { scope: ResourceScope; canvas: HTMLCanvasElement; scene: Scene; kit: Kit; sfx: XrSfx; tracks: Tracks; props(): Props; ready(): void; fail(error: unknown): void; quality: Quality };
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), smooth = (k: number) => k * k * (3 - 2 * k), reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const onMetrics = (metrics: SceneMetrics) => { window.__tttMetrics = metrics; };
/** Keep the giant over the streets. A lower news camera brings the foreground fleet closer. */
function overview(camera: PerspectiveCamera, seconds: number, focus: Vector3, distance: number, news = false) {
  const angle = reduced() ? .095 : Math.sin(seconds * .14) * (news ? .134 : .27) - .014;
  const height = (news ? .585 : .82) + (reduced() ? 0 : Math.sin(seconds * .47) * .012);
  camera.position.set(focus.x + Math.sin(angle) * distance, height, focus.z - Math.cos(angle) * distance); camera.lookAt(focus);
}

/** The TV: the wide shot a news helicopter would have, and the giant's own eyes in the corner. */
function mountTv({ scope, canvas, scene, kit, sfx, tracks, props, ready, fail, quality }: Mount) {
  const conduct = MUSIC.conductor(sfx);
  const world = buildWorld(scope, kit, scene, 'tv', sfx), focus = new Vector3(.244, .282, -.065), want = new Vector3(), forward = new Vector3(); scene.background = new Color(SKY.horizon);
  let seconds = 0, zoom = 0, follow = 1;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, quality, onMetrics, fov: 62, near: .03, smoothing: .1,
    view: { place(camera) {
      // Make room for the intro card on the left, then the live inset on the right.
      const live = props().publicView?.phase === 'live';
      const fresh = Math.max(0, 1 - (seconds - world.news.at) / 1.6), pull = reduced() || !live ? 0 : smooth(fresh) * .085;
      const head = world.giant.head.at, tall = Math.max(0, head.y - .72), lean = Math.max(0, .4 - head.z);
      want.set((live ? -.087 : .244) + world.news.x * pull, .282 - pull * .06 + tall * .46, -.065 + world.news.z * pull);
      focus.lerp(want, follow); zoom += (pull - zoom) * follow;
      overview(camera, seconds, focus, Math.max(1.052 - zoom * .18, 1.93 / camera.aspect) + tall * .84 + lean * .34, true);
      if (!reduced()) { camera.position.x += Math.sin(seconds * 67) * world.shake * .01; camera.position.y += Math.sin(seconds * 83) * world.shake * .01; }
    } },
    // The corner: just in front of the giant's goggles, looking where they look, with their own sleeves in shot.
    outside: { place(camera) { camera.quaternion.copy(world.giant.head.turn); camera.position.copy(world.giant.head.at).addScaledVector(forward.set(0, 0, -1).applyQuaternion(camera.quaternion), .17); } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props(); seconds = nowMs / 1000; follow = reduced() ? 1 : ease(dt, .32); if (!view) return;
      conduct(nowMs, passage(view));
      const now = serverNowMs(), pose = tracks.pose.sample(now);
      mirror.show(pose, dt); mirror.avatar.visible = false; mirror.inset = !!pose && view.phase === 'live';
      world.update(view, tracks.wires(view, now), pose, -1, null, seconds, dt);
    },
    onReady: ready, onError: fail,
  });
  mirror.outside.fov = 76; mirror.outside.near = .04; mirror.outside.updateProjectionMatrix(); mirror.camera.layers.enable(FAR_LAYER);
}

/** Keep both thumb pads inside the usable screen when the room bar wraps, loads its font or rotates. */
function fitDriver(scope: ResourceScope, canvas: HTMLCanvasElement) {
  const stage = canvas.closest<HTMLElement>('.kp-scene-stage');
  if (!stage) return;
  const fit = () => stage.style.setProperty('--ttt-header', `${Math.ceil(stage.getBoundingClientRect().top + scrollY)}px`);
  const header = stage.closest('.kp-shell')?.querySelector('.kp-header'), observer = new ResizeObserver(fit);
  if (header) observer.observe(header);
  scope.listen(window, 'resize', fit); fit();
  scope.defer(() => { observer.disconnect(); stage.style.removeProperty('--ttt-header'); });
}

/** A phone sees over the driver's roof. At a curb keep the playable streets in front of the driver. */
function mountPhone({ scope, canvas, scene, kit, sfx, tracks, props, ready, fail, quality }: Mount) {
  fitDriver(scope, canvas);
  const world = buildWorld(scope, kit, scene, 'phone', sfx), camera = new PerspectiveCamera(64, 1, .02, 90); scene.background = new Color(SKY.horizon); setLayer(camera, 'backdrop', true); camera.layers.enable(FAR_LAYER);
  const projected = new Vector3(), wideLook = new Vector3(0, .26, .1);
  let yaw = 0, close = 0, tilt = 0, turn = -1, aspect = 1, height = 600;
  mountThreeScene(canvas, {
    signal: scope.signal, scene, camera, quality, onMetrics,
    minFrameIntervalMs() {
      const { publicView: view, playerId } = props();
      return view?.phase === 'live' && view.drivers.includes(playerId ?? '') ? 0 : 80;
    },
    resize(next) { height = canvas.clientHeight; aspect = next; camera.aspect = next; camera.fov = next < 1 ? 66 : 52; camera.updateProjectionMatrix(); },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs, playerId } = props(), seconds = nowMs / 1000; if (!view) return;
      const now = serverNowMs(), pose = tracks.pose.sample(now), me = view.drivers.indexOf(playerId ?? ''), driving = me >= 0 && (view.phase === 'live' || view.phase === 'paused');
      world.update(view, tracks.wires(view, now), pose, me, playerId, seconds, dt);
      // Between turns, and for whoever is the giant: the whole town from the far side, pulled back until it fits this screen.
      if (!driving) {
        wideLook.y = aspect < 1 ? -.16 : .32;
        const half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * aspect);
        overview(camera, seconds, wideLook, Math.max(1.25, (W / 2 + .12) / Math.tan(half) + .25));
        world.town.fade(camera.position, null, dt); world.giant.clear(camera.position, dt); return;
      }
      const car = world.town.looks[me], { x, z } = car.at, quiet = reduced(), caught = !quiet && (car.state === HELD || car.state === FLAT);
      if (view.turn !== turn) {
        turn = view.turn; close = tilt = 0;
        yaw = Math.sin(car.heading) * x + Math.cos(car.heading) * z > 0 ? car.heading : Math.atan2(x, z);
      }
      close = quiet ? 1 : Math.min(1, close + dt / .86);
      if (car.state === DRIVE) yaw = roadYaw(yaw, car.heading, x, z, dt, quiet);
      else if (caught && pose) {
        const round = Math.atan2(x - pose.head.p[0], z - pose.head.p[2]) - yaw;
        yaw += Math.atan2(Math.sin(round), Math.cos(round)) * ease(dt, .6);
      }
      tilt += ((caught ? 1 : 0) - tilt) * ease(dt, .25);
      frameDriver(camera, car.at, yaw, height, tilt, 1 - smooth(close));
      if (!quiet) camera.rotateZ(Math.sin(seconds * 59) * world.shake * .023);
      world.town.fade(camera.position, car.at, dt); world.giant.clear(camera.position, dt); chase.yaw = yaw;
      camera.updateMatrixWorld(); projected.copy(car.at); projected.y += .012; projected.project(camera);
      chase.x = .5 + projected.x / 2; chase.y = .5 - projected.y / 2; chase.aspect = aspect;
      chase.inward = (Math.sin(yaw) * x + Math.cos(yaw) * z) / (Math.hypot(x, z) || 1);
    },
    onReady: ready, onError: fail,
  });
}

export default function Town(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), tracks = useRef(new Tracks()), [headset, setHeadset] = useState<XrHeadset | null>(null), [auto, setAuto] = useState(false);
  latest.current = props;
  const me = props.players.find(player => player.id === props.playerId), role = props.viewRole === 'display' ? 'tv' : me && isHeadsetSeat(me) ? 'giant' : 'phone', view = useSlowed(props.publicView, 120);
  useEffect(() => {
    const next = props.publicView;
    if (next && props.snapshotTime !== null) { window.__tttView = next; tracks.current.push(next, props.snapshotTime, performance.now(), unpackPose); }
  }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(role === 'tv' ? { ...SOUNDS, ...MUSIC.recipes } : SOUNDS), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    const quality = xrQuality();
    scope.defer(() => { sfx.dispose(); scene.clear(); tracks.current.clear(); delete window.__tttView; delete window.__tttMetrics; });
    void loadKit(scope).then(kit => {
      if (scope.signal.aborted) return;
      const mount: Mount = { scope, canvas: canvas.current!, scene, kit, sfx, quality, tracks: tracks.current, props: () => latest.current, ready: () => latest.current.onReady(), fail };
      if (role === 'tv') return mountTv(mount);
      if (role === 'phone') return mountPhone(mount);
      // The giant. The town hangs off a stage in the wearer's tracking space; the pose travels relative to it, so every other screen draws the town at its origin.
      const stage = new XrStage(scope), backdrop = new Color(SKY.horizon), standIn = isStandInSeat(me ?? {}); scene.add(stage.group);
      // On a screen that is not see-through the floor is a deck of cloud at the wearer's feet, wherever the town was put.
      const world = buildWorld(scope, kit, stage.group, 'giant', sfx, 0), sky = world.sky.group; scene.add(sky);
      let logic: ReturnType<typeof mountWearer> | null = null;
      const mounted = mountXrHeadset(mount.canvas, {
        signal: scope.signal, scene, quality, onMetrics, session: { prefer: 'ar', fallback: true, features: ['hand-tracking'] }, standIn, frameOf: stage.group, fov: 67, near: .03, clock: () => latest.current.serverNowMs(),
        frame(xr) {
          scene.background = xr.passthrough ? null : backdrop; const next = latest.current.publicView; if (!next) return;
          logic?.frame(xr, tracks.current.wires(next, latest.current.serverNowMs()));
        },
        onPose(_packed, pose, sampledAtMs, xr) { if (logic) latest.current.setInput(logic.input(pose, sampledAtMs, xr)); },
        onReady: mount.ready, onError: fail,
      });
      mounted.rig.add(stage.group); logic = mountWearer(scope, mounted, stage, world, sfx, () => latest.current, setAuto); setHeadset(mounted);
    }).catch(fail);
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  return <><canvas ref={canvas} aria-label={role === 'giant' ? 'The town in front of you' : role === 'tv' ? 'The giant over the town, from a helicopter' : 'Your vehicle, from behind'}/>{role === 'giant'
    ? <><XrHeadsetPanel headset={headset} title="Tiny Town Tantrum"/>{headset?.getState().standIn && <div className="ttt-standin">{!auto && view?.phase === 'live' && <p><b>Click</b> to pat. <b>Drag</b> to swat. <b>Shift + hold</b> to grab a car.</p>}<label><input type="checkbox" checked={auto} onChange={event => window.__tttGiant?.auto(event.target.checked)}/> Auto giant</label></div>}</>
    : role === 'tv' && props.phase !== 'results' ? <XrMirrorFrame label={view ? DISTRICTS[view.district].name : 'Tiny Town Tantrum'} inset={!!view?.pose && view.phase === 'live'} insetLabel="Giant cam" live={!!view?.pose}>{view && <TvHud view={view}/>}</XrMirrorFrame> : null}</>;
}
