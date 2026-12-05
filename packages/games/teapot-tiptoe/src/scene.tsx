/** One scene for both roles: the glasses' seat mounts the wearer's view, the TV mounts the mirror. Lazy, so phones load it only for their own 3D view. */
import { useEffect, useRef, useState } from 'react';
import { Color, Group, Scene, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, gazeRay, isStandInSeat, mountXrHeadset, mountXrMirror, neutralStage, unpackPose, type Vec3, type XrHeadset, type XrPose } from '../../../party-xr/src/client';
import { packPose } from '../../../party-xr/src/pose';
import { RATTLES, RULES, SCALE, SCALES, TALL, aimAt, framePlace, onHouse, pull, readCrumbs, readDust, readMice, readProps, scalePose, twoHands, type Fx, type Grip, type Head, type Hold, type Own, type Settings, type Suspect, type View } from './model';
import { buildHouse, type Draw } from './house';
import { RECIPES, cue } from './audio';
import { TvHud, clock, headline, news } from './hud';

type Button = 'start' | 'move' | 'turn' | 'size';
declare global { interface Window { __teapotTiptoe?: {
  readonly placed: boolean; readonly view: View | null;
  /** Where the stage stands in the stand-in's tracking space (x, y, z, heading), and how the wearer holds the house on it: the house point at the stage's middle, its turn and its size. */
  readonly stage: [number, number, number, number]; readonly hold: { x: number; z: number; yaw: number; scale: number }; readonly aimed: number | null;
  /** A point of the house, or a button, on the stand-in's screen (−1 to 1), and in its tracking space (to turn the head toward). */
  project(point: Vec3): [number, number]; button(name: Button): [number, number]; at(target: Vec3 | Button): Vec3;
} } }

/** What the seeker's view lists, ready to draw. At the recap every mouse is shown as a mouse. */
export function seen(view: View | null): Draw {
  const colors: string[] = []; for (const person of view?.cast ?? []) if (person.slot >= 0) colors[person.slot] = person.color;
  return view ? { props: readProps(view.props), mice: readMice(view.mice).map(mouse => view.sub === 'over' ? { ...mouse, kind: -1 } : mouse), crumbs: readCrumbs(view.crumbs), dust: readDust(view.dust), colors } : { props: [], mice: [], crumbs: [], dust: [], colors };
}

export default function HouseScene(props: SceneViewProps<Settings, View, Own | null>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), backdrop = neutralStage(scope, 5), house = buildHouse(scope), sfx = new XrSfx(RECIPES);
    scene.background = new Color(backdrop.color); backdrop.floor.position.y = -.045; scope.defer(() => sfx.dispose());
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    // The shell's graphics preference: low drops antialiasing and caps the pixel ratio.
    let ticked = 0, quality: 'low' | 'balanced' = 'balanced'; try { if (localStorage.getItem('party.sceneQuality') === 'low') quality = 'low'; } catch { /* Storage unavailable. */ }
    const hear = (head: Head | null) => (fx: Fx) => { const sound = cue(fx, head); if (sound) sfx.play(sound.name, { pan: sound.pan }); };
    /** Everything both roles draw from the seeker's view: the sheet or the house, what is in sight, events and their sounds, the gaze, the last ten seconds' tick. */
    const paint = (current: View | null, head: Head | null, placing: boolean, nowMs: number, dt: number) => {
      const draw = seen(current), live = current?.phase === 'live', second = current?.sub === 'hunt' && live && current.left < 10000 ? Math.ceil(current.left / 1000) : 0;
      house.placing(placing); if (!placing) house.sheet(current?.sub === 'hide' && live ? String(Math.ceil(current.hide / 1000)) : null);
      house.draw(draw, nowMs, dt); house.effects(current?.fx ?? [], draw.colors, nowMs, hear(head)); house.gaze(current?.sub === 'hunt' && live ? head : null);
      if (second && second !== ticked) sfx.play('tick'); ticked = second; return draw;
    };
    if (wearer) {
      const me = props.players.find(player => player.id === props.playerId), standIn = !!me && isStandInSeat(me), stage = new XrStage(scope), frameOf = new Group(), sign = new Group(), spot = new Vector3(), tip = new Vector3();
      // How the wearer holds the house: the house point at the middle of the stage, its turn and its size. `want` is where the hands put it; `hold` eases after.
      const hold: Hold = { x: 0, z: 0, yaw: 0, scale: SCALE.start }, want = { ...hold };
      let sent: XrPose | null = null, presenting = false, angle = 0, rise = .8, note = '', noteUntil = 0, aimedId: number | null = null;
      // A pinch is one thing from the moment it starts: a poke (it began on a ringed suspect), a slide (it began on the floor), or two hands turning and resizing.
      let armed: number | null = null, grabbed: [number, number] | null = null, two: Grip | null = null;
      const say = (text: string, nowMs: number) => { note = text; noteUntil = nowMs + 2200; };
      /** A world point in the stage's space. */
      const inStage = (p: Vec3, out = spot) => stage.group.worldToLocal(out.set(...p));
      const poke = (id: number) => { const current = latest.current.publicView; if (current) void latest.current.sendAction({ t: 'poke', turn: current.turn, id }).then(result => { if (!result.accepted) say(result.reason ?? 'Not that one.', latest.current.serverNowMs()); }, () => {}); };
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, quality, standIn, frameOf, fov: 55, session: { prefer: 'ar', fallback: true, features: ['hand-tracking', 'hit-test', 'anchors'] },
        frame(frame) {
          const current = latest.current.publicView, now = latest.current.serverNowMs(), head = frame.local.head, input = frame.input; let placedNow = false;
          // A new session always places afresh.
          if (frame.presenting !== presenting) { presenting = frame.presenting; stage.placed = false; }
          if (!stage.placed) {
            // Follow a real surface under the gaze when the session finds one, else the spot on the floor being looked or pointed at.
            const found = stage.surface(mounted.link, frame.xrFrame), ray = frame.presenting ? gazeRay(head) : frame.local.ray, reach = ray.d[1] < -.05 ? -ray.o[1] / ray.d[1] : 9;
            const dx = ray.o[0] + ray.d[0] * reach - head.p[0], dz = ray.o[2] + ray.d[2] * reach - head.p[2], far = Math.hypot(dx, dz) || 1, near = Math.max(1, Math.min(1.6, far));
            const at: Vec3 = found?.p ?? [head.p[0] + dx / far * near, 0, head.p[2] + dz / far * near], yaw = Math.atan2(head.p[0] - at[0], head.p[2] - at[2]);
            stage.group.position.set(...at); stage.group.rotation.set(0, yaw, 0); Object.assign(want, { x: 0, z: 0, yaw: 0, scale: SCALE.start }); Object.assign(hold, want);
            // A real headset's 2D page only previews the house; a stand-in or a session chooses the spot with a pinch.
            if (!frame.presenting && !standIn) stage.placeAt(at, yaw);
            else if (input.pressed && !frame.uiUsed) { if (found) stage.placeOn(found, head); else stage.placeAt(at, yaw); placedNow = true; }
          }
          // The turn waits until the house stands somewhere: until then the glasses do not count as worn.
          stage.track(mounted.link, frame.xrFrame); mounted.ready = stage.placed; house.additive = frame.blend === 'additive'; stage.group.updateWorldMatrix(true, false);
          const live = current?.phase === 'live', hunt = live && current.sub === 'hunt', mine = sent && stage.placed ? scalePose(sent, 1 / hold.scale) : null;
          const draw = paint(current, mine?.head ?? null, !stage.placed, frame.nowMs, frame.dtSeconds);
          // What a pinch would poke: a prop or a mouse in sight, or a table, bed or bench to rattle.
          const suspects: Suspect[] = hunt ? [...draw.props.map(prop => ({ id: prop.id, x: prop.x, z: prop.z, tall: TALL.prop })), ...draw.mice.map(mouse => ({ id: mouse.id, x: mouse.x, z: mouse.z, tall: TALL.mouse })), ...RATTLES] : [];
          const aimed = mine && !frame.hover ? aimAt(mine.ray, suspects) : null; aimedId = aimed?.id ?? null;
          // The pointing ray and the pinching hands in the stage's space: the floor point under the ray is what a pinch takes hold of.
          const o = inStage(input.ray.o).clone(), d = inStage([input.ray.o[0] + input.ray.d[0], input.ray.o[1] + input.ray.d[1], input.ray.o[2] + input.ray.d[2]], tip).sub(o), reach = d.y < -.05 ? -o.y / d.y : Infinity, floor = reach < 6 ? [o.x + d.x * reach, o.z + d.z * reach] as const : null;
          const left = input.hands.left, right = input.hands.right;
          if (stage.placed && !placedNow && left?.pinching && right?.pinching) {
            // Two hands: the house point between them stays between them, turns with them, and grows as they part.
            const a = inStage(left.pinch).clone(), b = inStage(right.pinch, tip), mid = [(a.x + b.x) / 2, (a.z + b.z) / 2] as const, wide = a.distanceTo(b), turn = Math.atan2(a.z - b.z, b.x - a.x);
            two ??= { held: onHouse(want, ...mid), wide, turn, yaw: want.yaw, scale: want.scale }; armed = grabbed = null; twoHands(want, two, mid, wide, turn);
          } else if (stage.placed && !placedNow) {
            two = null;
            if (input.pressed && !frame.uiUsed) { if (aimed) armed = aimed.id; else if (floor) grabbed = onHouse(want, ...floor); }
            if (grabbed && input.select && floor) pull(want, grabbed, ...floor);
            // A poke lands when the pinch lets go still on the suspect it began on; sliding off it calls it off.
            if (input.released && armed !== null && armed === aimedId) poke(armed);
            if (!input.select) armed = grabbed = null;
          }
          // Ease to where the hands put it, and stand the house on the stage: an unscaled frame the pose is sent in, with the house scaled inside it.
          const ease = 1 - Math.exp(-frame.dtSeconds / .09); for (const key of ['x', 'z', 'yaw', 'scale'] as const) hold[key] += (want[key] - hold[key]) * ease;
          const [fx, fz, turned] = framePlace(hold); frameOf.position.set(fx, 0, fz); frameOf.rotation.y = turned; house.group.scale.setScalar(hold.scale);
          house.aim(aimed, armed !== null); house.hand(aimed || !floor || !stage.placed || frame.hover ? null : two ? two.held : grabbed ?? onHouse(hold, ...floor), !!(two || grabbed));
          // The sign floats just past the far side of the house from the wearer, low enough to share a narrow view with it, and turns to face them.
          // Between turns it rides higher, to make room for Start and Move under it: nothing floats over the house, where a pinch is for the floor.
          const at = inStage(input.head.p), away = Math.atan2(-at.x, -at.z), out = Math.max(.8, hold.scale * 1.6 + .15); angle += Math.atan2(Math.sin(away - angle), Math.cos(away - angle)) * (1 - Math.exp(-frame.dtSeconds / .35));
          rise += ((buttons.start.mesh.visible || buttons.move.mesh.visible ? .8 : .48) - rise) * (1 - Math.exp(-frame.dtSeconds / .25));
          sign.position.set(Math.sin(angle) * out, rise, Math.cos(angle) * out); sign.lookAt(spot.set(...input.head.p));
          const hiding = current ? current.cast.filter(person => person.role === 'hide' && !person.caught).length : 0, latestFx = current?.fx.filter(item => now - item.at < 2400 && news(current, item)).at(-1);
          const [title, line] = current ? headline(current) : ['Teapot Tiptoe', ''];
          status.set(!stage.placed ? { eyebrow: 'Look at the floor', title: 'Pinch to put the house here', tone: 'lime' }
            : hunt ? { eyebrow: now < noteUntil ? note : latestFx ? news(current, latestFx) : `${hiding} ${hiding === 1 ? 'mouse' : 'mice'} hiding`, title: clock(current.left), tone: current.left < 10000 ? 'coral' : 'sun', progress: current.left / (current.seconds * 1000) }
            : { eyebrow: current ? `Turn ${current.turn}` : 'Teapot Tiptoe', title: current?.phase === 'ready' ? 'Pinch Start' : title || 'Get ready', lines: current?.phase === 'ready' ? ['Pinch the floor to slide the house.', `The mice get ${RULES.hideMs / 1000} seconds to hide.`] : line ? [line] : [], tone: current?.sub === 'over' ? 'lime' : 'sun' });
          buttons.start.mesh.visible = buttons.start.enabled = stage.placed && current?.phase === 'ready'; buttons.move.mesh.visible = buttons.move.enabled = stage.placed && !!current && !live && current.phase !== 'paused';
          buttons.turn.mesh.visible = buttons.turn.enabled = buttons.size.mesh.visible = buttons.size.enabled = stage.placed;
          if (frame.hover) return;
          // The cursor rides the pointing ray to the aimed suspect, or to the floor.
          const far = aimed ? house.group.localToWorld(spot.set(aimed.x, aimed.tall / 2, aimed.z)).distanceTo(tip.set(...input.ray.o)) : Number.isFinite(reach) ? Math.min(6, reach) : null;
          mounted.ui.point(input.ray, far, aimed ? 'valid' : 'idle', input.rayFrom === 'hand');
        },
        // The server judges sight in the house's own frame and measure: the pose leaves here in the stage frame the house stands in, divided by the house's size.
        onPose(_packed, pose) { sent = pose; latest.current.setInput({ pose: packPose(scalePose(pose, 1 / hold.scale)), scale: Math.round(Math.max(SCALE.min, Math.min(SCALE.max, hold.scale)) * 1000) / 1000 }); },
        onReady: ready, onError: fail,
      });
      mounted.rig.add(stage.group); stage.group.add(frameOf, backdrop.floor, sign); frameOf.add(house.group);
      // A stand-in starts out seated and looking at the floor, where the house goes. (No effect inside a session.)
      mounted.standIn.lean(0, 1.15, 0); mounted.standIn.look(0, -.75);
      // The clock rides the sign with Turn and Size under it, and Start and Move under those between turns. Wide, tall targets: a pinch wobbles.
      const status = mounted.ui.panel(.8, .3, { title: 'Teapot Tiptoe' }), buttons = {
        start: mounted.ui.button(.56, .28, { eyebrow: 'Pinch to', title: 'Start', tone: 'lime' }, () => { const current = latest.current.publicView; if (current) void latest.current.sendAction({ t: 'start', turn: current.turn }); }),
        move: mounted.ui.button(.4, .2, { title: 'Move it', tone: 'sky' }, () => { stage.placed = false; }),
        turn: mounted.ui.button(.38, .2, { title: 'Turn', tone: 'grape' }, () => { want.yaw += Math.PI / 2; }),
        size: mounted.ui.button(.38, .2, { title: 'Size', tone: 'sky' }, () => { want.scale = SCALES.find(size => size > want.scale + .01) ?? SCALES[0]; }),
      };
      buttons.start.mesh.position.set(-.2, -.54, 0); buttons.move.mesh.position.set(.3, -.54, 0); buttons.turn.mesh.position.set(-.2, -.27, 0); buttons.size.mesh.position.set(.2, -.27, 0); sign.add(status.mesh, ...Object.values(buttons).map(button => button.mesh));
      // Read-only peek for QA scripts and the demo driver: the seeker's view as this page has it, and where a point of the house, or a button, is on the stand-in's screen.
      const onScreen = (): [number, number] => { spot.project(mounted.camera); return [spot.x, spot.y]; };
      const peek = { get placed() { return stage.placed; }, get view() { return latest.current.publicView; }, get stage(): [number, number, number, number] { return [...stage.group.position.toArray(), stage.group.rotation.y]; }, get hold() { return { ...hold }; }, get aimed() { return aimedId; },
        project: (p: Vec3) => { house.group.updateWorldMatrix(true, false); house.group.localToWorld(spot.set(...p)); return onScreen(); }, button: (name: Button) => { buttons[name].mesh.getWorldPosition(spot); return onScreen(); },
        at: (target: Vec3 | Button): Vec3 => { house.group.updateWorldMatrix(true, false); return mounted.rig.worldToLocal(typeof target === 'string' ? buttons[target].mesh.getWorldPosition(spot) : house.group.localToWorld(spot.set(...target))).toArray(); } };
      window.__teapotTiptoe = peek; scope.defer(() => { if (window.__teapotTiptoe === peek) delete window.__teapotTiptoe; });
      setHeadset(mounted);
    } else {
      // The TV draws the house life size in its own measure and the wearer as the giant they are to it: the mirror's rig is scaled by one over the size the wearer shows the house at.
      const size = () => (latest.current.publicView?.scale ?? SCALE.start * 1000) / 1000;
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, quality, far: 200,
        outside: { place(camera, head, yaw) { const k = 1 / size(); camera.position.set(.8 * k, .55 * k, 1.9 * k).applyAxisAngle(camera.up, yaw).add(head); camera.lookAt(head.x * .35, 0, head.z * .35); } },
        frame(nowMs, dt) {
          const current = latest.current.publicView, pose = track.current.sample(latest.current.serverNowMs()), worn = pose?.worn ? pose : null, scale = size();
          paint(current, worn?.head ?? null, false, nowMs, dt);
          mirror.rig.scale.setScalar(1 / scale); mirror.inset = !!worn; mirror.show(worn && scalePose(worn, scale), dt);
          // Nobody in the glasses yet: drift around the house instead of staring from a stale pose.
          if (!worn) { mirror.camera.position.set(Math.sin(nowMs / 11000) * 3.3, 2.7, Math.cos(nowMs / 11000) * 3.3).multiplyScalar(scale); mirror.camera.lookAt(0, .05, 0); }
        },
        onReady: ready, onError: fail,
      });
      scene.add(house.group, backdrop.floor);
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  const name = view?.cast.find(person => person.id === view.wearer)?.name, worn = !!view?.pose && unpackPose(view.pose).worn;
  return <><canvas ref={canvas} aria-label={wearer ? 'The dollhouse, as the seeker sees it' : 'The dollhouse through the seeker’s eyes'}/>{wearer ? <XrHeadsetPanel headset={headset} title="Teapot Tiptoe"/> : <XrMirrorFrame label={!worn ? 'Waiting for the glasses' : name ? `Through ${name}’${/s$/i.test(name) ? '' : 's'} eyes` : 'Through the glasses'} live={worn} inset={worn}>{view && <TvHud view={view} nowMs={props.serverNowMs()}/>}</XrMirrorFrame>}</>;
}
