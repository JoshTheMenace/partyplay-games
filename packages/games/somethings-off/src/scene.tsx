/**
 * One scene component for every seat. The glasses (or a stand-in) stand inside the cabinet; the TV watches from high
 * behind the wearer with their own view in the corner; each phone gets the same high view, fitted round its controls,
 * and moves in on a case when it is tapped. All three draw the same world, each from what it was sent: only a meddler's
 * phone, and a TV the wearer cannot see, are sent the secret.
 */
import { useEffect, useRef, useState } from 'react';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isHeadsetSeat, isStandInSeat, mountXrHeadset, mountXrMirror, setLayer, unpackPose, useSlowed, type XrHeadset, type XrPose } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { TvHud } from './hud';
import { BAYS, CABINET, PLACES, SLOTS, lookHeight, slotOnRay, type Look, type Secret, type Settings, type View } from './model';
import { THIRD_LAYER } from './render/room';
import { buildWorld } from './render/world';
import { culprit, labelsFor, looksFor, playing, revealNow, seatOf, wearerName, type Mark } from './show';
import { store } from './store';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, View, Secret | null>;
type Mount = { scope: ResourceScope; canvas: HTMLCanvasElement; scene: Scene; sfx: XrSfx; track: PoseTrack; props(): Props; ready(): void; fail(error: unknown): void };
declare global { interface Window { /** For QA scripts and the demo: what this screen was sent. */ __so?: { role: string; view: View | null; secret: Secret | null; store: Omit<typeof store, 'sfx'> } } }
/** Where the wearer's own view sits on the TV, as fractions of the canvas: small, so it stays off the shelves. */
const INSET = { right: .014, bottom: .028, width: .2, aspect: 4 / 3 };
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The rings every outside screen draws: what the wearer is pointing at, and the change the reveal is telling. */
function marksFor(view: View, secret: Secret | null, pose: XrPose | null, looks: readonly Look[] | null, nowMs: number): { marks: Mark[]; aimed: number } {
  const marks: Mark[] = [], told = revealNow(view, nowMs), item = told ? view.reveal!.items[told.index] : undefined, hunting = view.phase === 'live' && view.stage === 'hunt';
  const aimed = pose && looks && view.phase === 'live' && view.stage !== 'dark' ? slotOnRay(pose.ray, looks, 8) : -1;
  if (aimed >= 0) marks.push({ slot: aimed, color: hunting ? view.frozen > 0 ? '#ff5748' : '#ffd24a' : seatOf(view, view.wearer)?.color ?? '#28c6e7', pulse: hunting });
  if (item) { const color = culprit(view, secret, item.a); marks.push({ slot: item.a, color, pulse: true }); if (item.b !== undefined) marks.push({ slot: item.b, color, pulse: true }); }
  return { marks, aimed };
}

/** The TV: high and behind the wearer, the whole cabinet in shot; it moves in on each change as the reveal tells it. */
function mountTv({ scope, canvas, scene, sfx, track, props, ready, fail }: Mount) {
  const world = buildWorld(scope, scene, 'tv', sfx), home = new Vector3(0, 1.3, -1.05), focus = home.clone(), want = new Vector3(), back = new Vector3(0, 1.92, 2.62);
  let seconds = 0, step = 0, close = 0, target = -1;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 42, near: .05, smoothing: .1,
    view: { place(camera) {
      const still = reduced(), wide = Math.max(1, 1.62 / camera.aspect);
      if (target >= 0) want.set(...PLACES[target].p).lerp(home, .4); else want.copy(home);
      close += ((target >= 0 ? 1 : 0) - close) * ease(step, .35); focus.lerp(want, ease(step, .28));
      camera.position.copy(focus).addScaledVector(back, wide * (1 - close * .34)); camera.position.x += still ? 0 : Math.sin(seconds * .19) * .22;
      if (!still) { camera.position.x += (Math.random() - .5) * world.thump * .05; camera.position.y += (Math.random() - .5) * world.thump * .05; }
      camera.lookAt(focus);
    } },
    // The corner: the wearer's own eyes.
    outside: { rect: INSET, place(camera) { camera.position.copy(world.head.position); camera.quaternion.copy(world.head.quaternion); } },
    frame(nowMs, dt) {
      const { publicView: view, privateView: secret, serverNowMs } = props(); seconds = nowMs / 1000; step = dt; if (!view) return;
      const now = serverNowMs(), pose = track.sample(now), looks = looksFor(view, secret, now), told = revealNow(view, now), item = told ? view.reveal!.items[told.index] : undefined;
      mirror.show(pose, dt); mirror.avatar.visible = false; mirror.inset = !!pose && !!view.scene; target = item ? item.a : -1;
      world.update({ view, looks, pose, nowMs: now, seconds, dt, camera: mirror.camera, marks: marksFor(view, secret, pose, looks, now).marks, labels: labelsFor(view, secret, now), puff: slot => culprit(view, secret, slot) });
      scene.background = world.room.background;
    },
    onReady: ready, onError: fail,
  });
  mirror.outside.fov = 74; mirror.outside.near = .04; mirror.outside.updateProjectionMatrix(); mirror.camera.layers.enable(THIRD_LAYER);
}

/** A case's four corners (or all twelve), as the phone's camera must keep them in shot. */
const corners = (bay: number) => { const yaw = CABINET.yaw[bay], x = -Math.sin(yaw) * CABINET.radius, z = -Math.cos(yaw) * CABINET.radius; return [-.56, .56].flatMap(side => [.66, 2.24].map(y => new Vector3(x + Math.cos(yaw) * side, y, z - Math.sin(yaw) * side))); };
const ALL = [...Array.from({ length: BAYS }, (_, bay) => corners(bay)).flat(), new Vector3(-.3, .95, .15), new Vector3(.3, .95, .15)], UP = new Vector3(0, 1, 0);

/** A phone: above and behind the wearer, the cabinet fitted into whatever the controls leave free; a tap moves in on one case. */
function mountPhone({ scope, canvas, scene, sfx, track, props, ready, fail }: Mount) {
  const world = buildWorld(scope, scene, 'phone', sfx), camera = new PerspectiveCamera(50, 1, .05, 60); setLayer(camera, 'backdrop', true); camera.layers.enable(THIRD_LAYER);
  const eye = new Vector3(0, 4.4, 3.6), look = new Vector3(0, 1.4, -.9), focus = new Vector3(), away = new Vector3(), right = new Vector3(), up = new Vector3(), rel = new Vector3(), at = new Vector3();
  let aspect = 1, first = true, sweat = 0;
  store.sfx = sfx; store.selected = store.zoom = store.aimed = store.gazed = -1; store.swap = false; scope.defer(() => { if (store.sfx === sfx) store.sfx = null; });
  mountThreeScene(canvas, {
    signal: scope.signal, scene, camera,
    resize(next) { aspect = next; camera.fov = next < 1 ? 60 : 42; },
    frame(nowMs, dt) {
      const { publicView: view, privateView: secret, playerId, serverNowMs } = props(), seconds = nowMs / 1000; if (!view) return;
      const now = serverNowMs(), pose = track.sample(now), mine = secret?.changes.find(change => change.by === playerId), width = canvas.clientWidth || 1, height = canvas.clientHeight || 1, { pad } = store;
      // This phone's own choice is drawn as soon as it is chosen, before the dark makes it.
      const looks = looksFor(view, secret, now, mine && !mine.applied ? mine : null), { marks, aimed } = marksFor(view, secret, pose, looks, now), zoom = view.phase === 'live' && looks ? store.zoom : -1;
      if (store.selected >= 0 && playing(view)) marks.push({ slot: store.selected, color: '#fff6e5', size: 1.12, pulse: store.swap });
      world.update({ view, looks, pose, nowMs: now, seconds, dt, camera, marks, labels: labelsFor(view, secret, now, playerId), puff: slot => culprit(view, secret, slot) });
      scene.background = world.room.background; store.aimed = aimed; store.gazed = world.gaze;
      // "They are looking right at it": a heartbeat while the wearer points at, or faces, this phone's own hidden change.
      const hot = !!mine && !mine.found && view.phase === 'live' && view.stage === 'hunt' && [aimed, world.gaze].some(slot => slot >= 0 && (slot === mine.a || slot === mine.b));
      sweat = hot ? sweat - dt : 0; if (hot && sweat <= 0) { sweat = .8; sfx.play('sweat'); navigator.vibrate?.(40); }

      // Frame what matters in the part of the screen the controls leave free: the principal point moves to its middle.
      const freeX = Math.max(.2, 1 - (pad.left + pad.right) / width), freeY = Math.max(.2, 1 - (pad.top + pad.bottom) / height), tanV = Math.tan(camera.fov * Math.PI / 360) * freeY * .94, tanH = Math.tan(camera.fov * Math.PI / 360) * aspect * freeX * .94;
      camera.setViewOffset(width, height, (pad.right - pad.left) / 2, (pad.bottom - pad.top) / 2, width, height);
      const yaw = zoom >= 0 ? CABINET.yaw[zoom] : 0, tilt = zoom >= 0 ? .49 : .59, points = zoom >= 0 ? corners(zoom) : ALL;
      if (zoom >= 0) focus.set(-Math.sin(yaw) * CABINET.radius, 1.44, -Math.cos(yaw) * CABINET.radius); else focus.set(0, 1.42, -.95);
      away.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)); right.crossVectors(UP, away).normalize(); up.crossVectors(away, right);
      let far = 1; for (const point of points) { rel.copy(point).sub(focus); far = Math.max(far, Math.max(Math.abs(rel.dot(right)) / tanH, Math.abs(rel.dot(up)) / tanV) + rel.dot(away)); }
      const k = first ? 1 : ease(dt, .16); first = false; eye.lerp(at.copy(focus).addScaledVector(away, far), k); look.lerp(focus, k);
      camera.position.copy(eye); if (!reduced()) { camera.position.x += (Math.random() - .5) * world.thump * .04; camera.position.y += (Math.random() - .5) * world.thump * .04; }
      camera.lookAt(look); camera.updateMatrixWorld();
      // Where each thing is on this screen, for the taps.
      store.width = width; store.height = height;
      for (let slot = 0; slot < SLOTS; slot++) { const [x, y, z] = PLACES[slot].p; at.set(x, y + (looks?.[slot] ? lookHeight(looks[slot]) / 2 : .1), z).project(camera); store.screen[slot * 2] = (at.x * .5 + .5) * width; store.screen[slot * 2 + 1] = (.5 - at.y * .5) * height; }
    },
    onReady: ready, onError: fail,
  });
}

export default function Cabinet(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const me = props.players.find(player => player.id === props.playerId), role = props.viewRole === 'display' ? 'tv' : me && isHeadsetSeat(me) ? 'wearer' : 'phone', view = useSlowed(props.publicView, 120);
  window.__so = { role, view: props.publicView, secret: props.privateView, store };
  useEffect(() => { const next = props.publicView; if (next && props.snapshotTime !== null) track.current.push(props.snapshotTime, next.pose ? unpackPose(next.pose) : null, performance.now()); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(SOUNDS), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scope.defer(() => { sfx.dispose(); scene.clear(); track.current.clear(); });
    const mount: Mount = { scope, canvas: canvas.current!, scene, sfx, track: track.current, props: () => latest.current, ready: () => latest.current.onReady(), fail };
    try {
      if (role === 'tv') mountTv(mount);
      else if (role === 'phone') mountPhone(mount);
      else {
        // The wearer. The cabinet hangs off a stage in their tracking space and the pose travels relative to it, so every other screen draws the cabinet at its origin.
        const stage = new XrStage(scope), world = buildWorld(scope, stage.group, 'wearer', sfx);
        let logic: ReturnType<typeof mountWearer> | null = null, drawn: XrPose | null = null;
        const mounted = mountXrHeadset(mount.canvas, {
          signal: scope.signal, scene, session: { prefer: props.settings.xr ?? 'vr', fallback: true, features: ['hand-tracking'], framebufferScale: .85 }, standIn: isStandInSeat(me ?? {}), frameOf: stage.group, fov: 70, near: .03, clock: () => latest.current.serverNowMs(),
          frame(xr) {
            scene.background = xr.passthrough ? null : world.room.background; const next = latest.current.publicView; if (!next || !logic) return;
            logic.frame(xr);
            world.update({ view: next, looks: logic.looks, pose: drawn, nowMs: latest.current.serverNowMs(), seconds: xr.nowMs / 1000, dt: xr.dtSeconds, camera: mounted.camera, marks: logic.marks, labels: logic.labels, passthrough: xr.passthrough });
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
  return <><canvas ref={canvas} aria-label={role === 'wearer' ? 'The cabinet in front of you' : 'The cabinet, from above and behind whoever wears the glasses'}/>{role === 'wearer'
    ? <XrHeadsetPanel headset={headset} title="Something’s Off"/>
    : role === 'tv' ? <XrMirrorFrame label={view && playing(view) ? `Live: ${who} has the glasses` : 'Something’s Off'} inset={false} live={!!view?.pose}>{!!view?.pose && !!view.scene && <div className="pxr-inset" style={{ right: `${INSET.right * 100}%`, bottom: `${INSET.bottom * 100}%`, width: `${INSET.width * 100}%`, aspectRatio: String(INSET.aspect) }}><span>{who}’s eyes</span></div>}{view && <TvHud view={view} secret={props.privateView} color={color} serverNowMs={props.serverNowMs}/>}</XrMirrorFrame> : null}</>;
}
