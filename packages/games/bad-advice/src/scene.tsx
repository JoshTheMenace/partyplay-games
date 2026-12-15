/** Only the glasses and TV load Three. Their scene reads public state exclusively. */
import { useEffect, useRef, useState } from 'react';
import { Scene, Vector3 } from 'three';
import type { SceneMetrics } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isStandInSeat, mountXrHeadset, mountXrMirror, unpackPose, useSlowed, type XrHeadset } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { MUSIC, passage } from './music';
import { TvHud } from './hud';
import { PREVIEW, type Secret, type Settings, type View } from './model';
import { EYES_LAYER, THIRD_LAYER } from './render/cast';
import { cardView, gripView, overBench, tvFov } from './render/framing';
import { buildWorld } from './render/world';
import { playing, revealNow, seatOf, wearerName } from './show';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, View, Secret | null>;
type Mount = { scope: ResourceScope; canvas: HTMLCanvasElement; scene: Scene; sfx: XrSfx; track: PoseTrack; props(): Props; ready(): void; fail(error: unknown): void };
declare global { interface Window { __baMetrics?: SceneMetrics; /** For QA scripts and the demo: what this screen was sent. */ __ba?: { role: string; view: View | null; secret: Secret | null; shot: string } } }
const onMetrics = (metrics: SceneMetrics) => { window.__baMetrics = metrics; };
const showInset = (view: View, now: number) => !!view.pose && (view.phase === 'live' || view.phase === 'recap' && revealNow(view, now)?.beat !== 'sums');
/** Where the wearer's own view sits on the TV, as fractions of the canvas. */
const INSET = { right: .014, bottom: .028, width: .23, aspect: 4 / 3 };
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The TV: a camera in the workshop that cuts with the turn, and the wearer's own eyes in the corner. */
function mountTv({ scope, canvas, scene, sfx, track, props, ready, fail }: Mount) {
  const conduct = MUSIC.conductor(sfx);
  const world = buildWorld(scope, scene, 'tv', sfx), eye = new Vector3(1.5, 2.2, 2.4), look = new Vector3(0, 1.4, -1), wantEye = new Vector3(), wantLook = new Vector3(), face = new Vector3(), UP = new Vector3(0, 1, 0);
  let seconds = 0, step = 0, first = true, shot = '';
  // What lands on the visor is drawn for the little first-person view too.
  world.fx.visor.layers.set(EYES_LAYER); world.head.add(world.fx.visor);
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, onMetrics, fov: 48, near: .05, smoothing: .1,
    view: { place(camera) {
      const still = reduced(), wide = Math.max(1, 1.7 / camera.aspect), focus = world.focus, drift = still ? 0 : Math.sin(seconds * .17) * .22, head = world.head.position;
      if (world.shot === 'deed') gripView(wantEye, wantLook, focus, head);
      // A disaster lands on their face: the camera cuts to in front of it, wherever they were looking, and stays put.
      else if (world.shot === 'react') { if (shot !== 'react') { face.set(0, 0, -1).applyQuaternion(world.head.quaternion).setY(0); if (face.lengthSq() < .01) face.set(0, 0, -1); face.normalize().applyAxisAngle(UP, .45); } wantEye.set(head.x + face.x * .95, head.y + .2, head.z + face.z * .95); wantLook.set(head.x, head.y - .1, head.z); }
      else if (world.shot === 'fall') { wantEye.set(2.5 * wide, 1.35, .9); wantLook.set(0, .75, -.1); }
      else if (world.shot === 'cards') cardView(wantEye, wantLook, focus, world.tight, props().publicView?.advisers.length ?? 7);
      else if (world.shot === 'over') overBench(wantEye, wantLook, head, drift);
      else { wantEye.set(1.5 * wide + drift, 2.22, 2.42 * wide); wantLook.set(0, 1.42, -1); }
      // A cut, not a pan, when the shot changes; within a shot the camera eases after its subject.
      if (world.shot === 'cards' || (world.shot === 'over' || world.shot === 'deed') && (head.z < -.22 || head.y > 2)) camera.layers.disable(THIRD_LAYER);
      else camera.layers.enable(THIRD_LAYER);
      const cut = first || shot !== world.shot, fov = tvFov(world.shot, camera.aspect); first = false; shot = world.shot; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      const k = cut || still ? 1 : ease(step, world.shot === 'deed' ? .5 : .3); eye.lerp(wantEye, k); look.lerp(wantLook, k);
      camera.position.copy(eye); if (!still) { camera.position.x += (Math.random() - .5) * world.shake * .06; camera.position.y += (Math.random() - .5) * world.shake * .06; }
      camera.lookAt(look);
    } },
    // The corner: the wearer's own eyes.
    outside: { rect: INSET, place(camera) { camera.position.copy(world.head.position); camera.quaternion.copy(world.head.quaternion); } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props(); seconds = nowMs / 1000; step = dt; if (!view) return;
      conduct(nowMs, passage(view));
      const now = serverNowMs(), pose = track.sample(now);
      mirror.show(pose, dt); mirror.avatar.visible = false; mirror.inset = !!pose && showInset(view, now);
      world.update({ view, pose, nowMs: now, seconds, dt, camera: mirror.camera });
      scene.background = world.shop.background; if (window.__ba) window.__ba.shot = world.shot;
    },
    onReady: ready, onError: fail,
  });
  mirror.outside.fov = 74; mirror.outside.near = .04; mirror.outside.updateProjectionMatrix(); mirror.outside.layers.enable(EYES_LAYER);
}

export default function Workshop(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const me = props.players.find(player => player.id === props.playerId), role = props.viewRole === 'display' ? 'tv' : 'wearer', view = useSlowed(props.publicView, 120);
  window.__ba = { role, view: props.publicView, secret: props.privateView, shot: window.__ba?.shot ?? '' };
  useEffect(() => { const next = props.publicView; if (next && props.snapshotTime !== null) track.current.push(props.snapshotTime, next.pose ? unpackPose(next.pose) : null, performance.now()); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(role === 'tv' ? { ...SOUNDS, ...MUSIC.recipes } : SOUNDS), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scope.defer(() => { delete window.__ba; delete window.__baMetrics; sfx.dispose(); scene.clear(); track.current.clear(); });
    const mount: Mount = { scope, canvas: canvas.current!, scene, sfx, track: track.current, props: () => latest.current, ready: () => latest.current.onReady(), fail };
    try {
      if (role === 'tv') mountTv(mount);
      else {
        // The wearer. The workshop hangs off a stage in their tracking space and the pose travels relative to it, so every other screen draws the workshop at its origin.
        const stage = new XrStage(scope), world = buildWorld(scope, stage.group, 'wearer', sfx);
        let logic: ReturnType<typeof mountWearer> | null = null;
        const mounted = mountXrHeadset(mount.canvas, {
          signal: scope.signal, scene, onMetrics, session: { prefer: props.settings.xr ?? 'vr', fallback: true, features: ['hand-tracking'], framebufferScale: .85 }, standIn: isStandInSeat(me ?? {}), frameOf: stage.group, fov: PREVIEW.fov, near: .03, clock: () => latest.current.serverNowMs(),
          frame(xr) { scene.background = xr.passthrough ? null : world.shop.background; logic?.place(xr); },
          onPose(packed, pose, _sampledAt, xr) { if (xr) logic?.frame(xr, pose); latest.current.setInput(packed); },
          onReady: mount.ready, onError: fail,
        });
        mounted.standIn.look(0, PREVIEW.pitch);
        mounted.rig.add(stage.group); logic = mountWearer(scope, mounted, stage, world, sfx, () => latest.current); setHeadset(mounted);
      }
    } catch (error) { fail(error); }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  const who = view ? wearerName(view) : '', color = view ? seatOf(view, view.headsetId)?.color : undefined;
  return <><canvas ref={canvas} aria-label={role === 'wearer' ? 'The workshop bench in front of you' : 'The workshop, with whoever wears the glasses at the bench'}/>{role === 'wearer'
    ? <XrHeadsetPanel headset={headset} title="Bad Advice"/>
    : <XrMirrorFrame label={view && playing(view) ? `Live: ${who} has the glasses` : 'Bad Advice'} inset={false} live={!!view?.pose}>{view && showInset(view, props.serverNowMs()) && <div className="pxr-inset" style={{ right: `${INSET.right * 100}%`, bottom: `${INSET.bottom * 100}%`, width: `${INSET.width * 100}%`, aspectRatio: String(INSET.aspect) }}><span>{who}’s eyes</span></div>}{view && <TvHud view={view} color={color} serverNowMs={props.serverNowMs}/>}</XrMirrorFrame>}</>;
}
