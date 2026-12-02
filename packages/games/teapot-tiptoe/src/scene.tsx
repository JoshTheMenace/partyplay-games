/** One scene for both roles: the glasses' seat mounts the wearer's view, the TV mounts the mirror. Lazy, so phones skip three.js. */
import { useEffect, useRef, useState } from 'react';
import { Color, Group, Scene, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, gazeRay, isStandInSeat, mountXrHeadset, mountXrMirror, neutralStage, unpackPose, type Vec3, type XrHeadset, type XrPose } from '../../../party-xr/src/client';
import { RULES, type Fx, type Head, type Own, type Settings, type View } from './model';
import { buildParlour } from './parlour';
import { RECIPES, cue } from './audio';
import { TvHud, clock, headline, news } from './hud';

declare global { interface Window { __teapotTiptoe?: { readonly placed: boolean; readonly view: View | null; /** Where the parlour stands in the stand-in's tracking space: x, y, z, heading. */ readonly stage: [number, number, number, number]; project(point: Vec3): [number, number]; button(name: 'start' | 'move'): [number, number] } } }

export default function ParlourScene(props: SceneViewProps<Settings, View, Own | null>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), stage = new XrStage(scope), backdrop = neutralStage(scope, 2.6), parlour = buildParlour(scope), sfx = new XrSfx(RECIPES);
    scene.background = new Color(backdrop.color); backdrop.floor.position.y = -.032; stage.group.add(parlour.group, backdrop.floor); scope.defer(() => sfx.dispose());
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    // The shell's graphics preference: low drops antialiasing and caps the pixel ratio.
    let ticked = 0, quality: 'low' | 'balanced' = 'balanced'; try { if (localStorage.getItem('party.sceneQuality') === 'low') quality = 'low'; } catch { /* Storage unavailable. */ }
    const hear = (head: Head | null) => (fx: Fx) => { const sound = cue(fx, head); if (sound) sfx.play(sound.name, { pan: sound.pan }); };
    /** The last ten seconds tick. */
    const tick = (current: View | null) => { const second = current?.sub === 'hunt' && current.phase === 'live' && current.left < 10000 ? Math.ceil(current.left / 1000) : 0; if (second && second !== ticked) sfx.play('tick'); ticked = second; };
    if (wearer) {
      const me = props.players.find(player => player.id === props.playerId), standIn = !!me && isStandInSeat(me), sign = new Group(), bell = new Group(), away = new Vector3(), origin = new Vector3();
      let sent: XrPose | null = null, presenting = false, angle = 0, note = '', noteUntil = 0;
      const say = (text: string, nowMs: number) => { note = text; noteUntil = nowMs + 2200; };
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, quality, standIn, frameOf: stage.group, fov: 55, session: { prefer: 'ar', fallback: true, features: ['hand-tracking', 'hit-test', 'anchors'] },
        frame(frame) {
          const current = latest.current.publicView, now = latest.current.serverNowMs(), head = frame.local.head;
          // A new session always places afresh.
          if (frame.presenting !== presenting) { presenting = frame.presenting; stage.placed = false; }
          if (!stage.placed) {
            // Follow a real surface under the gaze when the session finds one, else the spot on the floor being looked or pointed at.
            const found = stage.surface(mounted.link, frame.xrFrame), ray = frame.presenting ? gazeRay(head) : frame.local.ray, reach = ray.d[1] < -.05 ? -ray.o[1] / ray.d[1] : 9;
            const dx = ray.o[0] + ray.d[0] * reach - head.p[0], dz = ray.o[2] + ray.d[2] * reach - head.p[2], far = Math.hypot(dx, dz) || 1, near = Math.max(.9, Math.min(1.6, far));
            const spot: Vec3 = found?.p ?? [head.p[0] + dx / far * near, 0, head.p[2] + dz / far * near], yaw = Math.atan2(head.p[0] - spot[0], head.p[2] - spot[2]);
            stage.group.position.set(...spot); stage.group.rotation.set(0, yaw, 0);
            // A real headset's 2D page only previews the room; a stand-in or a session chooses the spot with a pinch.
            if (!frame.presenting && !standIn) stage.placeAt(spot, yaw);
            else if (frame.input.pressed && !frame.uiUsed) { if (found) stage.placeOn(found, head); else stage.placeAt(spot, yaw); }
            parlour.placing(!stage.placed);
          }
          // The turn waits until the parlour stands somewhere: until then the glasses do not count as worn.
          stage.track(mounted.link, frame.xrFrame); mounted.ready = stage.placed; parlour.additive = frame.blend === 'additive';
          const aimed = parlour.update(current, stage.placed ? sent?.head ?? null : null, sent?.ray ?? null, now, frame.dtSeconds, hear(sent?.head ?? null)); tick(current);
          // The sign floats over the far side of the room from the wearer and turns to face them.
          if (sent) { const want = Math.atan2(-sent.head.p[0], -sent.head.p[2]); angle += Math.atan2(Math.sin(want - angle), Math.cos(want - angle)) * (1 - Math.exp(-frame.dtSeconds / .35)); }
          sign.position.set(Math.sin(angle) * .85, .42, Math.cos(angle) * .85); sign.lookAt(away.set(...frame.input.head.p)); bell.lookAt(away);
          const live = current?.phase === 'live', hunt = live && current.sub === 'hunt', hiding = current ? current.cast.filter(person => person.role === 'hide' && !person.caught).length : 0, latestFx = current?.fx.filter(item => now - item.at < 2400 && item.t !== 'over' && item.t !== 'hunt').at(-1);
          const [title, line] = current ? headline(current) : ['Teapot Tiptoe', ''];
          status.set(!stage.placed ? { eyebrow: 'Look at the floor', title: 'Pinch to put the parlour here', tone: 'lime' }
            : hunt ? { eyebrow: now < noteUntil ? note : latestFx ? news(current, latestFx) : `${hiding} ${hiding === 1 ? 'mouse' : 'mice'} hiding`, title: clock(current.left), tone: current.left < 10000 ? 'coral' : 'sun', progress: current.left / (current.seconds * 1000) }
            : { eyebrow: current ? `Turn ${current.turn}` : 'Teapot Tiptoe', title: current?.phase === 'ready' ? 'Ring the bell' : title || 'Get ready', lines: current?.phase === 'ready' ? [`The mice get ${RULES.hideMs / 1000} seconds to hide.`] : line ? [line] : [], tone: current?.sub === 'over' ? 'lime' : 'sun' });
          start.mesh.visible = start.enabled = stage.placed && current?.phase === 'ready'; move.mesh.visible = move.enabled = stage.placed && !!current && !live && current.phase !== 'paused';
          if (frame.hover) return;
          // The cursor rides the pointing ray to the aimed suspect, or to the floor.
          const { o, d } = frame.input.ray; let distance: number | null = null;
          if (aimed) distance = away.set(aimed.x, aimed.tall / 2, aimed.z).applyMatrix4(stage.group.matrixWorld).distanceTo(origin.set(...o));
          else if (d[1] < -.05) distance = Math.min(4, (away.setFromMatrixPosition(stage.group.matrixWorld).y - o[1]) / d[1]);
          mounted.ui.point(frame.input.ray, distance, aimed ? 'valid' : 'idle', frame.input.rayFrom === 'hand');
          if (frame.input.pressed && !frame.uiUsed && hunt && aimed) void latest.current.sendAction({ t: 'poke', turn: current.turn, id: aimed.id }).then(result => { if (!result.accepted) say(result.reason ?? 'Not that one.', latest.current.serverNowMs()); }, () => {});
        },
        onPose(packed, pose) { sent = pose; latest.current.setInput(packed); },
        onReady: ready, onError: fail,
      });
      mounted.rig.add(stage.group); stage.group.add(sign, bell); bell.position.y = .34;
      // A stand-in starts out kneeling and looking at the floor, where the parlour goes. (No effect inside a session.)
      mounted.standIn.lean(0, 1.15, 0); mounted.standIn.look(0, -.75);
      // Read-only peek for QA scripts and the demo driver: the seeker's view as this page has it, and where a point of the parlour, or a button, is on the stand-in's screen.
      const spot = new Vector3(), onScreen = (): [number, number] => { spot.project(mounted.camera); return [spot.x, spot.y]; };
      const peek = { get placed() { return stage.placed; }, get view() { return latest.current.publicView; }, get stage(): [number, number, number, number] { return [...stage.group.position.toArray(), stage.group.rotation.y]; }, project: (p: Vec3) => { stage.group.updateWorldMatrix(true, false); spot.set(...p).applyMatrix4(stage.group.matrixWorld); return onScreen(); }, button: (name: 'start' | 'move') => { (name === 'start' ? start : move).mesh.getWorldPosition(spot); return onScreen(); } };
      window.__teapotTiptoe = peek; scope.defer(() => { if (window.__teapotTiptoe === peek) delete window.__teapotTiptoe; });
      // The clock rides the sign; the buttons float over the middle of the room, where the wearer is already looking. Wide, tall targets: a pinch wobbles.
      const status = mounted.ui.panel(.8, .3, { title: 'Teapot Tiptoe' }), start = mounted.ui.button(.56, .28, { eyebrow: 'Pinch to', title: 'Start', tone: 'lime' }, () => { const current = latest.current.publicView; if (current) void latest.current.sendAction({ t: 'start', turn: current.turn }); }), move = mounted.ui.button(.4, .2, { title: 'Move it', tone: 'sky' }, () => { stage.placed = false; });
      start.mesh.position.x = -.16; move.mesh.position.x = .38; sign.add(status.mesh); bell.add(start.mesh, move.mesh);
      setHeadset(mounted);
    } else {
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, quality,
        frame(nowMs, dt) {
          const current = latest.current.publicView, now = latest.current.serverNowMs(), pose = track.current.sample(now), worn = pose?.worn ? pose : null;
          parlour.update(current, worn?.head ?? null, worn?.ray ?? null, now, dt, hear(worn?.head ?? null)); tick(current);
          mirror.inset = !!worn; mirror.show(worn, dt);
          // Nobody in the glasses yet: drift around the parlour instead of staring from a stale pose.
          if (!worn) { mirror.camera.position.set(Math.sin(nowMs / 9000) * 1.5, 1.05, Math.cos(nowMs / 9000) * 1.5); mirror.camera.lookAt(0, .05, 0); }
        },
        onReady: ready, onError: fail,
      });
      mirror.rig.add(stage.group);
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  const name = view?.cast.find(person => person.id === view.wearer)?.name, worn = !!view?.pose && unpackPose(view.pose).worn;
  return <><canvas ref={canvas} aria-label={wearer ? 'The parlour, as the seeker sees it' : 'The parlour through the seeker’s eyes'}/>{wearer ? <XrHeadsetPanel headset={headset} title="Teapot Tiptoe"/> : <XrMirrorFrame label={!worn ? 'Waiting for the glasses' : name ? `Through ${name}’${/s$/i.test(name) ? '' : 's'} eyes` : 'Through the glasses'} live={worn} inset={worn}>{view && <TvHud view={view} nowMs={props.serverNowMs()}/>}</XrMirrorFrame>}</>;
}
