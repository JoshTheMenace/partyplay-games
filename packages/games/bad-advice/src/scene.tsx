/**
 * One scene component for every seat. The glasses (or a stand-in) stand at the bench; the TV watches from outside with a
 * camera that cuts with the turn, and shows the wearer's own view in the corner; each adviser's phone gets a view over the
 * wearer's shoulder, fitted round its controls. All three draw the same world from what they were sent: only an adviser's
 * phone is sent a secret, and only it draws the marks that come from one.
 */
import { useEffect, useRef, useState } from 'react';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isHeadsetSeat, isStandInSeat, mountXrHeadset, mountXrMirror, setLayer, unpackPose, useSlowed, type XrHeadset, type XrPose } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { TvHud } from './hud';
import { BENCH, CARD, cardPlace, type Secret, type Settings, type View } from './model';
import { EYES_LAYER, THIRD_LAYER } from './render/cast';
import { buildWorld } from './render/world';
import { playing, seatOf, stageOf, wearerName } from './show';
import { store } from './store';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, View, Secret | null>;
type Mount = { scope: ResourceScope; canvas: HTMLCanvasElement; scene: Scene; sfx: XrSfx; track: PoseTrack; props(): Props; ready(): void; fail(error: unknown): void };
declare global { interface Window { /** For QA scripts and the demo: what this screen was sent. */ __ba?: { role: string; view: View | null; secret: Secret | null; shot: string } } }
/** Where the wearer's own view sits on the TV, as fractions of the canvas. */
const INSET = { right: .014, bottom: .028, width: .23, aspect: 4 / 3 };
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The TV: a camera in the workshop that cuts with the turn, and the wearer's own eyes in the corner. */
function mountTv({ scope, canvas, scene, sfx, track, props, ready, fail }: Mount) {
  const world = buildWorld(scope, scene, 'tv', sfx), eye = new Vector3(1.5, 2.2, 2.4), look = new Vector3(0, 1.4, -1), wantEye = new Vector3(), wantLook = new Vector3(), face = new Vector3(), UP = new Vector3(0, 1, 0);
  let seconds = 0, step = 0, first = true, shot = '';
  // What lands on the visor is drawn for the little first-person view too.
  world.fx.visor.layers.set(EYES_LAYER); world.head.add(world.fx.visor);
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 48, near: .05, smoothing: .1,
    view: { place(camera) {
      const still = reduced(), wide = Math.max(1, 1.7 / camera.aspect), focus = world.focus, drift = still ? 0 : Math.sin(seconds * .17) * .22, head = world.head.position;
      // The deed is watched from the side of the thing in hand, so the wearer never stands in front of it.
      if (world.shot === 'deed') { wantEye.set(focus.x * 1.1 + (focus.x < -.05 ? -.5 : .5), 2.42, head.z + .8); wantLook.copy(focus).lerp(head, .16); }
      // A disaster lands on their face: the camera cuts to in front of it, wherever they were looking, and stays put.
      else if (world.shot === 'react') { if (shot !== 'react') { face.set(0, 0, -1).applyQuaternion(world.head.quaternion).setY(0); if (face.lengthSq() < .01) face.set(0, 0, -1); face.normalize().applyAxisAngle(UP, .45); } wantEye.set(head.x + face.x * .95, head.y + .2, head.z + face.z * .95); wantLook.set(head.x, head.y - .1, head.z); }
      else if (world.shot === 'fall') { wantEye.set(2.5 * wide, 1.35, .9); wantLook.set(0, .75, -.1); }
      // The cards are small: a long lens from beside the wearer's shoulder, closing on the card that is being turned.
      else if (world.shot === 'cards') { wantEye.set(.75 + focus.x * .45, 2.02, .55 * wide).lerp(focus, world.tight ? .28 : 0); wantLook.set(focus.x * (world.tight ? 1 : .8), focus.y - (world.tight ? .04 : .3), focus.z); }
      // While they are told what to do: high over their shoulder, with every thing on the bench clear of their head.
      else if (world.shot === 'over') { wantEye.set(-.55 + drift, 3.06, head.z + 1.28 * wide); wantLook.set(.04, 1.44, -1.15); }
      else { wantEye.set(1.5 * wide + drift, 2.22, 2.42 * wide); wantLook.set(0, 1.42, -1); }
      // A cut, not a pan, when the shot changes; within a shot the camera eases after its subject.
      const cut = first || shot !== world.shot && !still, fov = world.shot === 'cards' ? 36 : 48; first = false; shot = world.shot; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      const k = cut ? 1 : ease(step, world.shot === 'deed' ? .5 : .3); eye.lerp(wantEye, k); look.lerp(wantLook, k);
      camera.position.copy(eye); if (!still) { camera.position.x += (Math.random() - .5) * world.shake * .06; camera.position.y += (Math.random() - .5) * world.shake * .06; }
      camera.lookAt(look);
    } },
    // The corner: the wearer's own eyes.
    outside: { rect: INSET, place(camera) { camera.position.copy(world.head.position); camera.quaternion.copy(world.head.quaternion); } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props(); seconds = nowMs / 1000; step = dt; if (!view) return;
      const now = serverNowMs(), pose = track.sample(now);
      mirror.show(pose, dt); mirror.avatar.visible = false; mirror.inset = !!pose && (playing(view) || view.phase === 'recap');
      world.update({ view, secret: null, me: null, pose, nowMs: now, seconds, dt, camera: mirror.camera });
      scene.background = world.shop.background; if (window.__ba) window.__ba.shot = world.shot;
    },
    onReady: ready, onError: fail,
  });
  mirror.outside.fov = 74; mirror.outside.near = .04; mirror.outside.updateProjectionMatrix(); mirror.camera.layers.enable(THIRD_LAYER); mirror.outside.layers.enable(EYES_LAYER);
}

const UP = new Vector3(0, 1, 0), BENCH_POINTS = [[-1.02, BENCH.top, -.62], [1.02, BENCH.top, -.62], [-.8, 1.55, -1.3], [.8, 1.55, -1.3], [0, 2.3, -1.4], [0, 1.82, .05], [0, 1.0, .25]].map(([x, y, z]) => new Vector3(x, y, z));
/** A phone: over the wearer's shoulder, with the bench and the machine fitted into whatever the controls leave free. */
function mountPhone({ scope, canvas, scene, sfx, track, props, ready, fail }: Mount) {
  const world = buildWorld(scope, scene, 'phone', sfx), camera = new PerspectiveCamera(50, 1, .05, 60); setLayer(camera, 'backdrop', true); camera.layers.enable(THIRD_LAYER);
  const eye = new Vector3(1.2, 3, 3), look = new Vector3(0, 1.4, -.9), focus = new Vector3(), away = new Vector3(), right = new Vector3(), up = new Vector3(), rel = new Vector3(), at = new Vector3(), points: Vector3[] = [], spare = Array.from({ length: 16 }, () => new Vector3());
  let aspect = 1, first = true;
  store.sfx = sfx; store.picked = -1; scope.defer(() => { if (store.sfx === sfx) store.sfx = null; });
  mountThreeScene(canvas, {
    signal: scope.signal, scene, camera,
    resize(next) { aspect = next; camera.fov = next < 1 ? 58 : 42; },
    frame(nowMs, dt) {
      const { publicView: view, privateView: secret, playerId, serverNowMs } = props(), seconds = nowMs / 1000; if (!view) return;
      const now = serverNowMs(), pose = track.sample(now), width = canvas.clientWidth || 1, height = canvas.clientHeight || 1, { pad } = store, stage = stageOf(view);
      world.update({ view, secret, me: playerId, pose, nowMs: now, seconds, dt, camera, picked: stage === 'intro' || stage === 'advice' ? store.picked : -1 });
      scene.background = world.shop.background;
      // Frame what matters in the part of the screen the controls leave free: the principal point moves to its middle.
      const freeX = Math.max(.2, 1 - (pad.left + pad.right) / width), freeY = Math.max(.2, 1 - (pad.top + pad.bottom) / height), tanV = Math.tan(camera.fov * Math.PI / 360) * freeY * .94, tanH = Math.tan(camera.fov * Math.PI / 360) * aspect * freeX * .94;
      camera.setViewOffset(width, height, (pad.right - pad.left) / 2, (pad.bottom - pad.top) / 2, width, height);
      // The cards, when they are up; the wearer and the hole in the floor when the trapdoor goes; otherwise the bench, the machine's face and the wearer
      // (a phone is too narrow to get in front of them for a close-up: it watches the custard arrive from where it is).
      points.length = 0; let yaw = -.3, tilt = .7;
      if (world.shot === 'cards') { const count = view.advisers.length; for (let i = 0; i < count; i++) { const place = cardPlace(count, i).p; points.push(spare[i * 2].set(place[0] - CARD.w / 2, place[1] + CARD.h / 2, place[2]), spare[i * 2 + 1].set(place[0] + CARD.w / 2, place[1] - CARD.h / 2, place[2])); } points.push(spare[14].set(0, 1.75, 0)); yaw = .55; tilt = .32; focus.set(0, 1.5, -1); }
      else if (world.shot === 'fall') { points.push(spare[0].set(-.7, 0, -.6), spare[1].set(.7, 0, .6), spare[2].set(0, 1.85, 0), spare[3].set(0, .95, -1.1)); yaw = .9; tilt = .36; focus.set(0, .8, -.2); }
      else { points.push(...BENCH_POINTS); focus.set(0, 1.4, -.75); }
      away.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)); right.crossVectors(UP, away).normalize(); up.crossVectors(away, right);
      let far = 1; for (const point of points) { rel.copy(point).sub(focus); far = Math.max(far, Math.max(Math.abs(rel.dot(right)) / tanH, Math.abs(rel.dot(up)) / tanV) + rel.dot(away)); }
      const k = first ? 1 : ease(dt, .22); first = false; eye.lerp(at.copy(focus).addScaledVector(away, far), k); look.lerp(focus, k);
      camera.position.copy(eye); if (!reduced()) { camera.position.x += (Math.random() - .5) * world.shake * .05; camera.position.y += (Math.random() - .5) * world.shake * .05; }
      camera.lookAt(look); camera.updateMatrixWorld();
    },
    onReady: ready, onError: fail,
  });
}

export default function Workshop(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const me = props.players.find(player => player.id === props.playerId), role = props.viewRole === 'display' ? 'tv' : me && isHeadsetSeat(me) ? 'wearer' : 'phone', view = useSlowed(props.publicView, 120);
  window.__ba = { role, view: props.publicView, secret: props.privateView, shot: window.__ba?.shot ?? '' };
  useEffect(() => { const next = props.publicView; if (next && props.snapshotTime !== null) track.current.push(props.snapshotTime, next.pose ? unpackPose(next.pose) : null, performance.now()); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(SOUNDS), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scope.defer(() => { sfx.dispose(); scene.clear(); track.current.clear(); });
    const mount: Mount = { scope, canvas: canvas.current!, scene, sfx, track: track.current, props: () => latest.current, ready: () => latest.current.onReady(), fail };
    try {
      if (role === 'tv') mountTv(mount);
      else if (role === 'phone') mountPhone(mount);
      else {
        // The wearer. The workshop hangs off a stage in their tracking space and the pose travels relative to it, so every other screen draws the workshop at its origin.
        const stage = new XrStage(scope), world = buildWorld(scope, stage.group, 'wearer', sfx);
        let logic: ReturnType<typeof mountWearer> | null = null, drawn: XrPose | null = null;
        const mounted = mountXrHeadset(mount.canvas, {
          signal: scope.signal, scene, session: { prefer: props.settings.xr ?? 'vr', fallback: true, features: ['hand-tracking'], framebufferScale: .85 }, standIn: isStandInSeat(me ?? {}), frameOf: stage.group, fov: 70, near: .03, clock: () => latest.current.serverNowMs(),
          frame(xr) {
            scene.background = xr.passthrough ? null : world.shop.background; const next = latest.current.publicView; if (!next || !logic) return;
            logic.frame(xr, drawn);
            world.update({ view: next, secret: null, me: null, pose: drawn, nowMs: latest.current.serverNowMs(), seconds: xr.nowMs / 1000, dt: xr.dtSeconds, camera: mounted.camera, grip: stageOf(next) === 'advice' || stageOf(next) === 'accuse' ? logic.grip : undefined, blend: xr.blend });
          },
          onPose(packed, pose) { drawn = pose; latest.current.setInput(packed); },
          onReady: mount.ready, onError: fail,
        });
        mounted.rig.add(stage.group); logic = mountWearer(scope, mounted, stage, world, sfx, () => latest.current); setHeadset(mounted);
      }
    } catch (error) { fail(error); }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  const who = view ? wearerName(view) : '', color = view ? seatOf(view, view.wearer)?.color : undefined;
  return <><canvas ref={canvas} aria-label={role === 'wearer' ? 'The workshop bench in front of you' : 'The workshop, with whoever wears the glasses at the bench'}/>{role === 'wearer'
    ? <XrHeadsetPanel headset={headset} title="Bad Advice"/>
    : role === 'tv' ? <XrMirrorFrame label={view && playing(view) ? `Live: ${who} has the glasses` : 'Bad Advice'} inset={false} live={!!view?.pose}>{!!view?.pose && (playing(view) || view.phase === 'recap') && <div className="pxr-inset" style={{ right: `${INSET.right * 100}%`, bottom: `${INSET.bottom * 100}%`, width: `${INSET.width * 100}%`, aspectRatio: String(INSET.aspect) }}><span>{who}’s eyes</span></div>}{view && <TvHud view={view} color={color} serverNowMs={props.serverNowMs}/>}</XrMirrorFrame> : null}</>;
}
