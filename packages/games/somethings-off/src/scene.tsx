/** A steady outside shot for the room, plus the same cabinet from the detective’s eyes. */
import { useEffect, useRef, useState } from 'react';
import { Scene, Vector3 } from 'three';
import type { SceneMetrics } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isStandInSeat, mountXrHeadset, mountXrMirror, setLayer, unpackPose, useSlowed, type XrHeadset } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { MUSIC, passage } from './music';
import { TvHud } from './hud';
import { PLACES, slotOnRay, type Secret, type Settings, type View } from './model';
import { buildWorld } from './render/world';
import { cabinet, playing, revealNow, wearerName, type Mark } from './show';
import { useScreen } from './store';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, View, Secret | null>;
const INSET = { right: .015, bottom: .028, width: .185, aspect: 1.5 };
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const onMetrics = (metrics: SceneMetrics) => { window.__soMetrics = metrics; };

function mountTv(scope: ResourceScope, canvas: HTMLCanvasElement, scene: Scene, sfx: XrSfx, track: PoseTrack, props: () => Props) {
  const conduct = MUSIC.conductor(sfx);
  const world = buildWorld(scope, scene, 'tv', sfx), home = new Vector3(0, 1.34, -1.05), focus = home.clone();
  const want = new Vector3(), back = new Vector3(0, 1.96, 2.64), looksFor = cabinet();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let seconds = 0, step = 0, close = 0, target = -1;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 42, near: .05, smoothing: .09, onMetrics,
    view: { place(camera) {
      const wide = Math.max(1, 1.68 / camera.aspect);
      if (target >= 0) { want.set(...PLACES[target].p).lerp(home, .3); want.y += .1; }
      else want.copy(home);
      close += ((target >= 0 ? 1 : 0) - close) * ease(step, .36);
      focus.lerp(want, ease(step, .28));
      camera.position.copy(focus).addScaledVector(back, wide * (1 - close * .41));
      if (!reduced.matches) {
        camera.position.x += Math.sin(seconds * .19) * .14 + Math.cos(seconds * 49) * world.thump * .012;
        camera.position.y += Math.sin(seconds * 42) * world.thump * .012;
      }
      camera.lookAt(focus);
    } },
    outside: { rect: INSET, place(camera) {
      camera.position.copy(mirror.parts.head.position);
      camera.quaternion.copy(mirror.parts.head.quaternion);
    } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props();
      seconds = nowMs / 1000; step = dt;
      if (!view) return;
      conduct(nowMs, passage(view));
      const now = serverNowMs(), pose = track.sample(now), looks = looksFor(view, now), told = revealNow(view, now);
      const item = told ? view.reveal!.items[told.index] : undefined, marks: Mark[] = [];
      mirror.show(pose, dt);
      mirror.inset = !!pose && view.phase === 'live' && !!looks;
      mirror.avatar.visible = mirror.inset;
      target = !reduced.matches && item ? item.a : -1;
      const aim = pose && mirror.inset ? slotOnRay(pose.ray, looks) : -1;
      if (aim >= 0) marks.push({ slot: aim, color: view.frozen ? '#ff5748' : view.stage === 'study' ? '#6ef5db' : '#ffd24a', pulse: true });
      world.update({ view, looks, pose, nowMs: now, seconds, dt, camera: mirror.camera, marks });
      scene.background = world.room.background;
    },
    onReady: () => props().onReady(), onError: error => props().onError(error),
  });
  setLayer(mirror.outside, 'outside', false);
  mirror.outside.fov = 70;
  mirror.outside.updateProjectionMatrix();
}

export default function Cabinet(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack());
  const [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const role = props.viewRole === 'display' ? 'tv' : 'wearer', view = useSlowed(props.publicView, 100);
  useScreen(role, props.publicView, props.privateView);
  useEffect(() => {
    const next = props.publicView;
    if (role === 'tv' && next && props.snapshotTime !== null) track.current.push(props.snapshotTime, next.pose ? unpackPose(next.pose) : null, performance.now());
  }, [role, props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(role === 'tv' ? { ...SOUNDS, ...MUSIC.recipes } : SOUNDS);
    const fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scope.defer(() => { sfx.dispose(); scene.clear(); track.current.clear(); delete window.__soMetrics; });
    try {
      if (role === 'tv') mountTv(scope, canvas.current!, scene, sfx, track.current, () => latest.current);
      else {
        const stage = new XrStage(scope), world = buildWorld(scope, stage.group, 'wearer', sfx);
        const me = props.players.find(player => player.id === props.playerId);
        let logic: ReturnType<typeof mountWearer> | null = null;
        const mounted = mountXrHeadset(canvas.current!, {
          signal: scope.signal, scene, onMetrics, standIn: isStandInSeat(me ?? {}),
          session: { prefer: props.settings.xr ?? 'vr', fallback: true, features: ['hand-tracking'], framebufferScale: .85 },
          frameOf: stage.group, fov: 70, near: .03, clock: () => latest.current.serverNowMs(),
          frame(xr) { scene.background = xr.passthrough ? null : world.room.background; logic?.place(xr); },
          onPose(packed, pose, _sampledAt, xr) {
            const next = latest.current.publicView;
            if (xr && next && logic) {
              logic.frame(xr, pose);
              world.update({ view: next, looks: logic.looks, pose, nowMs: latest.current.serverNowMs(), seconds: xr.nowMs / 1000, dt: xr.dtSeconds, camera: mounted.camera, marks: logic.marks, passthrough: xr.passthrough });
            }
            latest.current.setInput(packed);
          },
          onReady: () => latest.current.onReady(), onError: fail,
        });
        mounted.rig.add(stage.group);
        logic = mountWearer(scope, mounted, stage, sfx, () => latest.current);
        setHeadset(mounted);
      }
    } catch (error) { fail(error); }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, role]);
  return <><canvas ref={canvas} aria-label={role === 'wearer' ? 'Your cabinet' : 'The cabinet from behind the detective'}/>
    {role === 'wearer' ? <XrHeadsetPanel headset={headset} title="Something’s Off"/>
      : <XrMirrorFrame label={view && playing(view) ? wearerName(view) : 'Something’s Off'} inset={false} live={!!view?.pose}>
        {view?.pose && view.scene && view.phase === 'live' && <div className="pxr-inset" style={{ right: `${INSET.right * 100}%`, bottom: `${INSET.bottom * 100}%`, width: `${INSET.width * 100}%`, aspectRatio: String(INSET.aspect) }}><span>Glasses</span></div>}
        {view && <TvHud view={view} serverNowMs={props.serverNowMs}/>}
      </XrMirrorFrame>}
  </>;
}
