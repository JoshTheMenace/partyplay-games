/**
 * One scene component for both 3D seats. The glasses (or a stand-in) mount the wearer's side; the TV mounts the mirror.
 * Both draw the same ink from the same public view. The word cards and the word are built only on the wearer's side.
 */
import { useEffect, useRef, useState } from 'react';
import { Color, Group, HemisphereLight, Mesh, MeshBasicMaterial, Quaternion, Scene, SphereGeometry, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, forward, isStandInSeat, mountXrHeadset, mountXrMirror, neutralStage, unpackPose, type XrHeadset } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { TvHud } from './hud';
import { INK, addTail, unpackPoints, type Growing } from './ink';
import { Ribbon, inkMaterials } from './ribbon';
import { COLORS, type PrivateView, type PublicView, type Settings } from './types';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, PublicView, PrivateView>;
const BACKDROP = '#070a22', UP = new Vector3(0, 1, 0), ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/** The shared ink of a scene: closed strokes follow the snapshot cache revision, the open stroke grows from its tail. */
function buildInk(scope: ResourceScope, parent: Group, depthCue: number, local: boolean) {
  const materials = inkMaterials(scope, depthCue), closed = new Ribbon(scope, materials, INK.points), open = new Ribbon(scope, materials, INK.strokePoints * 3);
  parent.add(closed.group, open.group);
  let rev = -1, live: Growing & { t: number; k: number; c: number } = { t: 0, k: 0, c: 0, d: '', lost: 0 }, shown = '';
  return {
    materials, closed, open,
    sync(view: PublicView) {
      if (view.rev !== rev) { rev = view.rev; closed.set(view.ink.map(stroke => ({ c: Number(stroke[0]), pts: unpackPoints(stroke.slice(1)) }))); }
      // The glasses draw their own open stroke from local points; every other screen assembles it from the relayed tail.
      if (local) return;
      const pen = view.pen;
      if (!pen) { if (shown) { shown = ''; live = { ...live, k: 0, d: '', lost: 0 }; open.set([]); } return; }
      if (pen.t !== live.t || pen.k !== live.k) live = { t: pen.t, k: pen.k, c: pen.c, d: '', lost: pen.i };
      addTail(live, pen.i, pen.d, INK.strokePoints);
      if (live.d !== shown) { shown = live.d; open.set([{ c: live.c, pts: unpackPoints(live.d) }]); }
    },
  };
}

/** The TV. The room reads a drawing best from where it was drawn, so the main view stands where the wearer has been standing. */
function mountTv(scope: ResourceScope, canvas: HTMLCanvasElement, scene: Scene, sfx: XrSfx, track: PoseTrack, props: () => Props, ready: () => void, fail: (error: unknown) => void) {
  const stage = new Group(), ink = buildInk(scope, stage, .3, false); stage.add(neutralStage(scope, 1.8).floor); scene.add(stage, new HemisphereLight('#ffffff', '#3b4a9c', 2.6)); scene.background = new Color(BACKDROP);
  const tip = new Mesh(scope.own(new SphereGeometry(.008, 12, 8)), scope.own(new MeshBasicMaterial({ color: COLORS[0], toneMapped: false, fog: false }))); tip.visible = false; stage.add(tip);
  const eye = new Vector3(0, 1.6, 0), look = new Vector3(0, 0, -1), focus = new Vector3(0, 1.45, -.6), target = new Vector3(), dir = new Vector3(), scratch = new Vector3(), tipTarget = new Vector3();
  const firstPerson = { p: new Vector3(), q: new Quaternion() }, reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let radius = .32, seen = 0, turn = -1, phase = '', lastCall = false, humAt = 0, tipText = '', seconds = 0;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 46, smoothing: .12,
    // The corner view circles the drawing with the wearer's avatar in it: the same ink, seen from the side.
    outside: { place(camera) { const angle = reduced.matches ? 1.2 : seconds * .22 + 1.2; scratch.copy(eye).add(focus).multiplyScalar(.5); camera.position.set(scratch.x + Math.sin(angle) * 1.55, scratch.y + .25, scratch.z + Math.cos(angle) * 1.55); camera.lookAt(scratch.setY(scratch.y - .12)); } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props(), pose = track.sample(serverNowMs()), camera = mirror.camera; seconds = nowMs / 1000;
      if (view) ink.sync(view);
      // `show` drives the avatar from a first-person camera. Let it, then put the main camera where the drawing reads best.
      camera.position.copy(firstPerson.p); camera.quaternion.copy(firstPerson.q); mirror.show(pose, dt); firstPerson.p.copy(camera.position); firstPerson.q.copy(camera.quaternion);
      if (pose) { eye.lerp(scratch.set(...pose.head.p), ease(dt, 1.2)); look.lerp(scratch.set(...forward(pose.head.q)), ease(dt, 2)).normalize(); }
      const points = ink.closed.points + ink.open.points; let want = .32;
      if (points) {
        // Frame all the ink: the middle of both layers' boxes and a sphere around them.
        const a = ink.closed, b = ink.open, both = a.points && b.points;
        target.copy(both ? scratch.copy(a.center).add(b.center).multiplyScalar(.5) : a.points ? a.center : b.center);
        want = Math.max(.2, both ? a.center.distanceTo(b.center) / 2 + Math.max(a.radius, b.radius) : a.points ? a.radius : b.radius);
      } else target.copy(eye).addScaledVector(scratch.set(look.x, 0, look.z).normalize(), .7).setY(eye.y - .12);
      focus.lerp(target, ease(dt, .7)); radius += (want - radius) * ease(dt, .7);
      dir.copy(eye).sub(focus); const span = dir.length(); if (span < .05) dir.set(0, 0, 1); dir.normalize(); dir.y = Math.max(-.35, Math.min(.45, dir.y)); dir.normalize();
      // A slight sway turns depth into parallax; the reveal takes one slow turn around the drawing.
      const since = view ? (serverNowMs() - view.phaseAt) / 1000 : 0, turnProgress = Math.max(0, Math.min(1, (since - .8) / 7.4));
      const angle = reduced.matches ? 0 : view?.phase === 'recap' ? (turnProgress * turnProgress * (3 - 2 * turnProgress)) * Math.PI * 2 : Math.sin(seconds * .57) * .11;
      const distance = Math.max(span + .12, radius / .27);
      camera.position.copy(focus).addScaledVector(dir.applyAxisAngle(UP, angle), distance); camera.lookAt(focus); ink.materials.focus(distance);
      if (!view) return;
      const live = view.phase === 'live';
      if (view.tip !== tipText) { tipText = view.tip; if (tipText) tipTarget.set(...unpackPoints(tipText)[0]); }
      tip.visible = live && !!tipText; if (tip.visible) { tip.position.lerp(tipTarget, ease(dt, .05)); tip.material.color.set(COLORS[view.pen?.c ?? 0]); tip.scale.setScalar(view.pen ? 1.6 : 1); }
      // Sound follows the public view only.
      if (view.turn !== turn) { turn = view.turn; seen = 0; lastCall = false; }
      if (view.phase !== phase) { if (live && phase === 'ready') sfx.play('start'); if (view.phase === 'recap') sfx.play(view.got.length ? 'reveal' : 'miss'); phase = view.phase; }
      if (view.lastCall && !lastCall) { lastCall = true; sfx.play('lastcall'); }
      for (const item of view.feed) if (item.n > seen) { seen = item.n; sfx.play(item.kind === 'correct' ? 'right' : item.kind); }
      if (view.pen && nowMs - humAt > 110) { humAt = nowMs; sfx.play('ink', { gain: .35 }); }
    },
    onReady: ready, onError: fail,
  });
}

export default function Sky(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { const next = props.publicView; if (next && props.snapshotTime !== null) track.current.push(props.snapshotTime, next.pose ? unpackPose(next.pose) : null, performance.now()); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(SOUNDS), ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    scope.defer(() => { sfx.dispose(); scene.clear(); track.current.clear(); });
    if (!wearer) mountTv(scope, canvas.current!, scene, sfx, track.current, () => latest.current, ready, fail);
    else {
      const stage = new XrStage(scope), ink = buildInk(scope, stage.group, 0, true), backdrop = new Color(BACKDROP);
      // In the scene before the mount so its shaders warm up, then under the rig so the drawing lives in the wearer's tracking space.
      stage.group.add(neutralStage(scope, 1.8).floor); scene.add(stage.group);
      let logic: ReturnType<typeof mountWearer> | null = null;
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, session: { prefer: 'ar', fallback: true, features: ['hand-tracking'], framebufferScale: .85 },
        standIn: isStandInSeat(props.players.find(player => player.id === props.playerId) ?? {}), frameOf: stage.group, fov: 56,
        // See-through glasses show the real room: no backdrop there.
        frame(xr) { scene.background = xr.passthrough ? null : backdrop; const next = latest.current.publicView; if (next) ink.sync(next); logic?.frame(xr); },
        onPose: packed => { if (logic) latest.current.setInput(logic.input(packed)); }, onReady: ready, onError: fail,
      });
      mounted.rig.add(stage.group); logic = mountWearer(scope, mounted, stage, ink.open, sfx, () => latest.current); setHeadset(mounted);
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  const name = view?.roster.find(seat => seat.id === view.wearer)?.name;
  return <><canvas ref={canvas} aria-label={wearer ? 'Your drawing space' : 'The drawing, mirrored from the glasses'}/>{wearer
    ? <XrHeadsetPanel headset={headset} title="Thin Air"/>
    : <XrMirrorFrame label={view?.phase === 'live' && name ? `${name} is drawing` : 'Thin Air'} insetLabel="From the side" live={!!view?.pose}>{view && <TvHud view={view}/>}</XrMirrorFrame>}</>;
}
