/**
 * One scene component for both 3D seats. The glasses (or a stand-in) mount the wearer's side; the TV mounts the mirror.
 * Both draw the same ink from the same public view. The word cards and the word are built only on the wearer's side.
 */
import { useEffect, useRef, useState } from 'react';
import { AdditiveBlending, CanvasTexture, Color, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Scene, SphereGeometry, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isStandInSeat, mountXrHeadset, mountXrMirror, neutralStage, setLayer, unpackPose, useSlowed, type XrHeadset } from '../../../party-xr/src/client';
import { SOUNDS } from './audio';
import { Sparks } from './fx';
import { TvHud } from './hud';
import { INK, addTail, unpackPoints, type Growing } from './ink';
import { Ribbon, inkMaterials, type Line } from './ribbon';
import { TILE_MS, finaleBeat } from './show';
import { TuningPanel } from './tune';
import { DEFAULT_TUNING } from './tuning';
import { COLORS, type PrivateView, type PublicView, type Settings } from './types';
import { mountWearer } from './wearer';

type Props = SceneViewProps<Settings, PublicView, PrivateView>;
type Metrics = { calls: number; triangles: number; fps?: number };
declare global { interface Window { /** For QA: what the last second of drawing cost on this screen, and the public view it is showing. */ __thinAirMetrics?: Metrics; __thinAirView?: () => PublicView | null } }
const BACKDROP = '#070a22', ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
/** The room sits three metres from a screen: the TV draws the same lines nearly twice as thick as the glasses do. */
const TV_INK = 1.8;
const TINTS = COLORS.map(color => new Color(color)), MOTE = new Color('#3f59b8'), MISS = new Color('#ff5748');
const lines = (ink: readonly string[]): Line[] => ink.map(stroke => ({ c: Number(stroke[0]), pts: unpackPoints(stroke.slice(1)) }));

/** The shared ink of a scene: closed strokes follow the snapshot cache revision, the open stroke grows from its tail. */
function buildInk(scope: ResourceScope, parent: Group, depthCue: number, local: boolean, pool: boolean) {
  const materials = inkMaterials(scope, depthCue, pool), closed = new Ribbon(scope, materials, INK.points), open = new Ribbon(scope, materials, INK.strokePoints * 3);
  parent.add(closed.group, open.group);
  let rev = -1, live: Growing & { t: number; k: number; c: number } = { t: 0, k: 0, c: 0, d: '', lost: 0 }, shown = '';
  return {
    materials, closed, open,
    /** After something else borrowed the ribbons (the gallery): draw from the view again. */
    reset() { rev = -1; },
    sync(view: PublicView) {
      if (view.rev !== rev) { rev = view.rev; closed.set(lines(view.ink)); }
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

/** A disc of light under the drawing. The ink's glow lands on it, which is what tells a flat screen how deep each line is. */
function plate(scope: ResourceScope) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256; const context = canvas.getContext('2d')!;
  const fade = context.createRadialGradient(128, 128, 0, 128, 128, 128); fade.addColorStop(0, 'rgba(60,120,255,.34)'); fade.addColorStop(.7, 'rgba(40,198,231,.13)'); fade.addColorStop(1, 'rgba(40,198,231,0)');
  context.fillStyle = fade; context.fillRect(0, 0, 256, 256); context.strokeStyle = 'rgba(255,246,229,.34)'; context.lineWidth = 1.4;
  for (const ring of [.3, .58, .86]) { context.beginPath(); context.arc(128, 128, ring * 126, 0, Math.PI * 2); context.stroke(); }
  for (let spoke = 0; spoke < 24; spoke++) { const a = spoke * Math.PI / 12; context.beginPath(); context.moveTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108); context.lineTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116); context.stroke(); }
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(scope.own(new PlaneGeometry(1, 1)), scope.own(new MeshBasicMaterial({ map: texture, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })));
  mesh.rotation.x = -Math.PI / 2; return mesh;
}

/**
 * The TV. The room reads a drawing best from where it was drawn, so the main view looks over the wearer's shoulder, a little
 * to one side and always moving slightly: on a flat screen it is parallax, the plate under the ink and the light the ink
 * casts on it that say which line is in front. The corner view circles the drawing with the wearer's avatar in it.
 */
function mountTv(scope: ResourceScope, canvas: HTMLCanvasElement, scene: Scene, sfx: XrSfx, track: PoseTrack, props: () => Props, ready: () => void, fail: (error: unknown) => void) {
  const stage = new Group(), ink = buildInk(scope, stage, .5, false, true), disc = plate(scope), motes = new Sparks(scope, 110, 7, .3, .006), sparks = new Sparks(scope, 280, 15, 1.6, -.3);
  const floor = neutralStage(scope, 2.6).floor; floor.material.color.set('#6f6f8c');
  stage.add(floor, disc, motes.points, sparks.points); scene.add(stage, new HemisphereLight('#ffffff', '#3b4a9c', 2.6)); scene.background = new Color(BACKDROP);
  const tip = new Mesh(scope.own(new SphereGeometry(.009, 12, 8)), scope.own(new MeshBasicMaterial({ color: COLORS[0], toneMapped: false, fog: false }))); tip.visible = false; stage.add(tip);
  const eye = new Vector3(0, 1.58, 0), focus = new Vector3(0, 1.3, -.55), target = new Vector3(), scratch = new Vector3(), tipTarget = new Vector3(), from = new Vector3(0, 1.9, 1.2), at = new Vector3(0, 1.3, -.55), tint = new Color();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let radius = .3, plateY = .9, heading = 0, seconds = 0, flare = 0, moteAt = 0, trailAt = 0, humAt = 0, tipText = '';
  // What has already been heard, so each event sounds once.
  let turn = -1, phase = '', seen = 0, lastCall = false, beat = 0, hint = '', laughs = 0, hat = -1, nudged = false, inkCount = 0, tiles = 0, revealed = false, shownItem = -1, shownPoints = -1, awards = 0, hung = -1, replay: Line[] = [], replayPoints = 0, borrowed = false, styled: PublicView['tuning'] | null = null;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 46, smoothing: .12,
    // The corner view swings round the far side of the drawing, so the avatar never stands between it and the room.
    outside: { place(camera) { const angle = heading + Math.PI / 2 + (reduced.matches ? 0 : Math.sin(seconds * .2) * .85); scratch.copy(eye).add(focus).multiplyScalar(.5); camera.position.set(scratch.x + Math.sin(angle) * 1.6, scratch.y + .3, scratch.z + Math.cos(angle) * 1.6); camera.lookAt(scratch.setY(scratch.y - .15)); } },
    view: { place(camera) { camera.position.copy(from); camera.lookAt(at); } },
    frame(nowMs, dt) {
      const { publicView: view, serverNowMs } = props(), now = serverNowMs(), pose = track.sample(now); seconds = nowMs / 1000;
      const since = view ? now - view.phaseAt : 0, finale = view?.phase === 'finale', show = view && finale ? finaleBeat(view, since) : null, item = show?.part === 'gallery' ? show.item : -1;
      mirror.show(pose, dt); mirror.inset = !finale;
      if (view && view.tuning !== styled) { styled = view.tuning; ink.materials.style((styled.width ?? DEFAULT_TUNING.width) / 2000 * TV_INK, (styled.glow ?? DEFAULT_TUNING.glow) / 100); }
      if (view && !finale) { if (borrowed) { borrowed = false; shownItem = -1; ink.reset(); } ink.sync(view); }
      else if (view && show) {
        // The gallery borrows the ribbons: each of the evening's best drawings is drawn again, line by line, in the order it was made.
        if (!borrowed) { borrowed = true; ink.open.set([]); }
        if (item !== shownItem) { shownItem = item; shownPoints = -1; replay = item >= 0 ? lines(view.gallery[item].ink) : []; replayPoints = replay.reduce((sum, line) => sum + line.pts.length, 0); }
        const want = Math.ceil(replayPoints * Math.min(1, show.at / (show.each * .5)));
        if (want !== shownPoints) { shownPoints = want; let left = want; const part: Line[] = []; for (const line of replay) { if (left <= 0) break; part.push(left >= line.pts.length ? line : { c: line.c, pts: line.pts.slice(0, left) }); left -= line.pts.length; } ink.closed.set(part); }
      }
      // Frame all the ink: the middle of both layers' boxes and a sphere around them.
      const a = ink.closed, b = ink.open, points = a.points + b.points, both = a.points && b.points; let want = .3;
      if (points) { target.copy(both ? scratch.copy(a.center).add(b.center).multiplyScalar(.5) : a.points ? a.center : b.center); want = Math.max(.2, both ? a.center.distanceTo(b.center) / 2 + Math.max(a.radius, b.radius) : a.points ? a.radius : b.radius); }
      // Every drawing was made by somebody standing at the stage's origin, so the gallery looks from there.
      if (finale) eye.lerp(scratch.set(0, 1.58, 0), ease(dt, .8)); else if (pose) eye.lerp(scratch.set(...pose.head.p), ease(dt, 1.2));
      if (!points) target.set(eye.x - Math.sin(heading) * .6, eye.y - .28, eye.z - Math.cos(heading) * .6);
      focus.lerp(target, ease(dt, .7)); radius += (want - radius) * ease(dt, .7);
      const dx = eye.x - focus.x, dz = eye.z - focus.z, span = Math.hypot(dx, dz), elevation = Math.max(.22, Math.min(.55, Math.atan2(eye.y - focus.y, span || 1)));
      if (span > .08) { const to = Math.atan2(dx, dz); heading += Math.atan2(Math.sin(to - heading), Math.cos(to - heading)) * ease(dt, .9); }
      // Never still: a slow sway turns depth into parallax. The reveal takes one full turn around the drawing; the gallery sweeps past each one.
      const angle = reduced.matches ? .2 : view?.phase === 'recap' ? .2 + smooth((since / 1000 - .9) / 7.6) * Math.PI * 2 : show && item >= 0 ? (show.at / show.each - .5) * 1.5 : .2 + Math.sin(seconds * .5) * .15;
      const distance = Math.max(Math.hypot(span, eye.y - focus.y) + .12, radius / .24), flat = Math.cos(elevation) * distance;
      from.set(focus.x + Math.sin(heading + angle) * flat, focus.y + Math.sin(elevation) * distance, focus.z + Math.cos(heading + angle) * flat); at.copy(focus); ink.materials.focus(distance);
      const low = points ? Math.min(a.points ? a.low : Infinity, b.points ? b.low : Infinity) - .1 : focus.y - .34;
      plateY += (low - plateY) * ease(dt, .5); disc.position.set(focus.x, plateY, focus.z); disc.scale.setScalar(radius * 2.6 + .3); ink.materials.ground(plateY + .004);
      flare = Math.max(0, flare - dt / 1.3); ink.materials.pulse(flare * flare);
      if (nowMs - moteAt > 90) { moteAt = nowMs; motes.emit(focus.x, focus.y + .1, focus.z, MOTE, .02, 8, 1, 2.2); }
      motes.update(dt); sparks.update(dt);
      if (!view) return;
      const live = view.phase === 'live', running = live || view.phase === 'paused';
      if (view.tip !== tipText) { tipText = view.tip; if (tipText) tipTarget.set(...unpackPoints(tipText)[0]); }
      tip.visible = live && !!tipText;
      if (tip.visible) {
        tip.position.lerp(tipTarget, ease(dt, .05)); tip.material.color.set(COLORS[view.pen?.c ?? 0]); tip.scale.setScalar(view.pen ? 1.7 : 1);
        if (view.pen && nowMs - trailAt > 45) { trailAt = nowMs; sparks.emit(tip.position.x, tip.position.y, tip.position.z, TINTS[view.pen.c] ?? TINTS[0], .12, .7); }
      }

      // Sound and sparks follow the public view only. A screen that loads mid-evening stays quiet about what it missed.
      const fresh = phase === '';
      if (view.turn !== turn) { turn = view.turn; seen = fresh ? view.feed.at(-1)?.n ?? 0 : 0; lastCall = view.lastCall && fresh; beat = 0; hint = ''; laughs = 0; inkCount = view.ink.length; }
      if (view.phase !== phase) {
        const before = phase; phase = view.phase; tiles = 0; revealed = false; awards = 0; hung = -1;
        if (fresh) { tiles = 99; revealed = true; awards = 99; }
        else if (phase === 'live') sfx.play(before === 'paused' ? 'resume' : 'start');
        else if (phase === 'paused') sfx.play('pause');
        else if (phase === 'handoff') sfx.play(view.twist ? 'twist' : view.fave ? 'fave' : 'handoff');
        else if (phase === 'finale') sfx.play('finale');
        else if (phase === 'recap') {
          // The moment: the whole drawing flares, and it rains the room's colours if anybody saw it.
          flare = 1;
          if (view.got.length) for (let n = 0; n < 150; n++) sparks.emit(focus.x, focus.y, focus.z, TINTS[n % TINTS.length], .55, 1.9, 1, radius * 1.7); else sparks.emit(focus.x, focus.y, focus.z, MISS, .12, 1.4, 22, radius * 1.4);
        }
      }
      if (phase === 'recap' && view.word) {
        const letters = view.word.length, due = Math.min(letters, Math.floor(since / TILE_MS));
        while (tiles < due) { sfx.play('tile', { gain: tiles / letters }); tiles++; }
        if (!revealed && since >= letters * TILE_MS + 160) { revealed = true; sfx.play(view.got.length ? 'reveal' : 'miss'); }
        const heard = view.wrong?.reduce((sum, wrong) => sum + wrong.laughs, 0) ?? 0; if (heard > laughs) sfx.play('laugh'); laughs = heard;
      }
      if (show) {
        if (item !== hung) { hung = item; if (item >= 0) sfx.play('gallery'); }
        if (show.part === 'awards' && show.item > awards) { awards = show.item; sfx.play('award'); sparks.emit(focus.x, focus.y + .1, focus.z, TINTS[show.item % TINTS.length], .5, 1.6, 40, .5); }
      }
      if (view.lastCall && !lastCall) { lastCall = true; sfx.play('lastcall'); }
      const left = Math.ceil(view.remainingMs / 1000); if (live && left <= 10 && left > 0 && left !== beat) { beat = left; sfx.play('tick', { gain: left <= 3 ? 1.5 : 1 }); }
      const clue = `${view.mask}|${view.pack ?? ''}`; if (running && hint && clue !== hint) sfx.play('hint'); hint = running ? clue : '';
      if (view.hat !== undefined) { if (hat >= 0 && view.hat > hat) sfx.play('hat'); hat = view.hat; }
      if (view.nudge && !nudged) sfx.play('nudge'); nudged = view.nudge;
      // The room hears the pen: a quiet hum while ink flows, a pluck when a line lands, and the tools.
      if (live && !view.twist) { if (view.ink.length > inkCount) sfx.play('dab'); else if (view.ink.length < inkCount) sfx.play(view.ink.length ? 'undo' : 'clear'); }
      inkCount = view.ink.length;
      if (view.pen && live && nowMs - humAt > 110) { humAt = nowMs; sfx.play('ink', { gain: .35 }); }
      for (const guess of view.feed) {
        if (guess.n <= seen) continue; seen = guess.n;
        // Each seat has its own place between the speakers.
        const pan = (guess.by * 37 % 9) / 4 - 1;
        if (guess.kind !== 'correct') { sfx.play(guess.kind, { pan }); continue; }
        sfx.play(view.got.length === 1 ? 'first' : 'right', { pan }); // A puff in the guesser's colour; smaller in a big room, where they come thick and fast and must not bury the drawing.
        sparks.emit(focus.x, focus.y + radius * .6, focus.z, tint.set(view.roster[guess.by]?.color ?? '#78d955'), .35, 1, Math.max(2, Math.round(16 / Math.sqrt(view.of || 1))), radius);
      }
    },
    onReady: ready, onError: fail, onMetrics: metrics => { window.__thinAirMetrics = { calls: metrics.calls, triangles: metrics.triangles }; },
  });
  // The avatar belongs to the corner view; in the main view it would stand between the room and the drawing.
  setLayer(mirror.camera, 'outside', false); mirror.parts.beam.visible = false;
}

export default function Sky(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = useSlowed(props.publicView, 100);
  useEffect(() => { const next = props.publicView; if (next && props.snapshotTime !== null) track.current.push(props.snapshotTime, next.pose ? unpackPose(next.pose) : null, performance.now()); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(SOUNDS), ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    window.__thinAirView = () => latest.current.publicView;
    scope.defer(() => { sfx.dispose(); scene.clear(); track.current.clear(); });
    if (!wearer) mountTv(scope, canvas.current!, scene, sfx, track.current, () => latest.current, ready, fail);
    else {
      const stage = new XrStage(scope), ink = buildInk(scope, stage.group, 0, true, false), backdrop = new Color(BACKDROP);
      // In the scene before the mount so its shaders warm up, then under the rig so the drawing lives in the wearer's tracking space.
      stage.group.add(neutralStage(scope, 1.8).floor); scene.add(stage.group);
      let logic: ReturnType<typeof mountWearer> | null = null;
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, session: { prefer: 'ar', fallback: true, features: ['hand-tracking'], framebufferScale: .85 },
        standIn: isStandInSeat(props.players.find(player => player.id === props.playerId) ?? {}), frameOf: stage.group, fov: 56,
        // See-through glasses show the real room: no backdrop there.
        frame(xr) { scene.background = xr.passthrough ? null : backdrop; const next = latest.current.publicView; if (next) ink.sync(next); logic?.frame(xr); },
        onPose: packed => { if (logic) latest.current.setInput(logic.input(packed)); }, onReady: ready, onError: fail,
        onMetrics: metrics => { window.__thinAirMetrics = { calls: metrics.calls, triangles: metrics.triangles }; },
      });
      mounted.rig.add(stage.group); logic = mountWearer(scope, mounted, stage, ink, sfx, () => latest.current); setHeadset(mounted);
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  const name = view?.roster.find(seat => seat.id === view.wearer)?.name, finale = view?.phase === 'finale';
  return <><canvas ref={canvas} aria-label={wearer ? 'Your drawing space' : 'The drawing, mirrored from the glasses'}/>{wearer
    ? <XrHeadsetPanel headset={headset} title="Thin Air"><details className="ta-tune-fold"><summary>Tune the glasses</summary><TuningPanel/></details></XrHeadsetPanel>
    : <XrMirrorFrame label={finale ? 'The evening’s best' : view?.phase === 'live' && name ? `${name} is drawing` : 'Thin Air'} inset={!finale} insetLabel="From the side" live={!!view?.pose}>{view && <TvHud view={view} nowMs={props.serverNowMs()}/>}</XrMirrorFrame>}</>;
}
