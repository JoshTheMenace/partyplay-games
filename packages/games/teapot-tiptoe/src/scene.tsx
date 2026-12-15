/** One scene for both roles: the glasses' seat mounts the wearer's view, the TV mounts the mirror. Lazy, so phones load it only for their own 3D view. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, Group, Ray, Scene, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, gazeRay, inputInFrame, isStandInSeat, mountXrHeadset, mountXrMirror, unpackPose, useSlowed, type Vec3, type XrButton, type XrHeadset } from '../../../party-xr/src/client';
import { packPose } from '../../../party-xr/src/pose';
import { HOUSES } from './houses';
import { DUSK, nightStage } from './night';
import { HX, HZ, RULES, SCALE, SCALES, TALL, TUNE_KEYS, TUNE_SPEC, aimAt, framePlace, gazeOf, isTuneKey, onHouse, placement, pull, shortTurn, readCrumbs, readDust, readMice, readProps, readTune, scalePose, signHeight, snapTune, tuned, twoHands, type Grip, type Head, type Hold, type Own, type Settings, type Suspect, type Tune, type TuneKey, type View } from './model';
import { buildHouse, type Draw } from './house';
import { CUES, OWN, RECIPES, bed, cue } from './audio';
import { TvHud, clock, headline, news, sizeHint, toast } from './hud';
import { TunePanel } from './tune';

type Button = 'start' | 'move' | 'turn' | 'size' | 'shake' | 'tune' | 'prev' | 'less' | 'more' | 'next' | 'reset' | 'done';
declare global { interface Window { __teapotTiptoe?: {
  readonly placed: boolean; readonly view: View | null;
  /** Where the stage stands in the stand-in's tracking space (x, y, z, heading), and how the wearer holds the house on it: the house point at the stage's middle, its turn and its size. */
  readonly stage: [number, number, number, number]; readonly hold: { x: number; z: number; yaw: number; scale: number }; readonly aimed: number | null;
  /** How far a steady look has got towards putting the house down (0 to 1), and the tuning as these glasses have it. */
  readonly dwell: number; readonly tune: Tune;
  /** A point of the house, or a button, on the stand-in's screen (−1 to 1), and in its tracking space (to turn the head toward). */
  project(point: Vec3): [number, number]; button(name: Button): [number, number]; at(target: Vec3 | Button): Vec3;
} } }

/** What this pair of glasses was last tuned to: it comes back at the start of every evening, until Defaults clears it. */
const TUNE_STORE = 'teapot.tune';
const keptTune = (): Partial<Tune> => { try { const raw: unknown = JSON.parse(localStorage.getItem(TUNE_STORE) ?? '{}'); return raw && typeof raw === 'object' ? raw as Partial<Tune> : {}; } catch { return {}; } };
/** What the dust sheet tells the wearer to try next, in the order a first turn needs it: poke, slide, turn and stretch. Each is learnt by doing it. */
const HINTS = { pop: 'POINT AT THE DUST BUNNY\nPINCH TO POP IT', slide: 'PINCH THE SHEET AND PULL\nTHE HOUSE SLIDES', size: 'size' };
const shakes = (view: View) => { const next = (RULES.drill as readonly number[]).find(count => count > view.popped); return next ? `POP ${next - view.popped} MORE\nFOR ANOTHER SHAKE` : `${view.shakes} SHAKES READY\nKEEP POPPING`; };

/** What the seeker's view lists, ready to draw. At the recap every mouse is shown as a mouse, the caught ones as the ghosts they became. */
export function seen(view: View | null): Draw {
  const colors: string[] = []; if (!view) return { props: [], mice: [], crumbs: [], dust: [], colors };
  view.cast.forEach((person, i) => { const slot = view.tally[i * 4 + 3] ?? -1; if (slot >= 0) colors[slot] = person.color; });
  return { props: readProps(view.props), mice: readMice(view.mice).map(mouse => view.sub === 'over' ? { ...mouse, kind: -1 } : mouse), crumbs: readCrumbs(view.crumbs), dust: readDust(view.dust), colors, drill: view.drill, quake: view.quake };
}

export default function HouseScene(props: SceneViewProps<Settings, View, Own | null>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  /** Change one tuning value from the glasses (or put them all back): the room hears of it, and this pair of glasses remembers. */
  const retune = (key: TuneKey | 'reset', value = 0) => {
    const current = latest.current.publicView; if (!current) return;
    try { if (key === 'reset') localStorage.removeItem(TUNE_STORE); else localStorage.setItem(TUNE_STORE, JSON.stringify({ ...keptTune(), [key]: snapTune(key, value) })); } catch { /* Storage unavailable. */ }
    void latest.current.sendAction({ t: 'tune', turn: current.turn, key, value }).catch(() => {});
  };
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), backdrop = nightStage(scope), house = buildHouse(scope, { toasts: true }), sfx = new XrSfx(RECIPES);
    scene.background = new Color(DUSK); scope.defer(() => sfx.dispose());
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    // The shell's graphics preference: low drops antialiasing and caps the pixel ratio.
    let ticked = 0;
    /**
     * Everything both roles draw from the seeker's view: the sheet or the house, what is in sight, events with their sounds and
     * words, the gaze, the last seconds' tick. `level`: 0 silent, 1 the wearer's own sounds and the clock, 2 everything.
     */
    const paint = (current: View | null, head: Head | null, placing: boolean, nowMs: number, dt: number, tune: Tune, hint: string, level: number, dwell = 0) => {
      const draw = seen(current), live = current?.phase === 'live', hunt = live && current.sub === 'hunt', hide = live && current.sub === 'hide', h = HOUSES[current?.house ?? 0];
      const second = hunt && current.left < 10000 ? Math.ceil(current.left / 1000) : hide && current.hide < 5000 ? Math.ceil(current.hide / 1000) : 0;
      house.show(h.index); house.placing(placing, dwell); if (!placing) house.sheet(hide ? { count: String(Math.ceil(current.hide / 1000)), hint, popped: current.popped } : null, nowMs, head?.p);
      house.draw(draw, nowMs, dt);
      house.effects(current?.fx ?? [], draw.colors, nowMs, fx => {
        const sound = cue(fx, head, h); if (sound && (level > 1 || level === 1 && OWN.has(sound.name))) sfx.play(sound.name, { pan: sound.pan });
        if (fx.t === 'hunt' && level) sfx.play('lift');
      }, fx => current ? toast(current, fx) : '');
      house.gaze(hunt ? head : null, gazeOf(tune), 1, hunt ? current.left / (current.seconds * 1000) : -1, hunt && current.left < 10000);
      if (second && second !== ticked && level) sfx.play('tick'); ticked = second; return draw;
    };
    if (wearer) {
      const me = props.players.find(player => player.id === props.playerId), standIn = !!me && isStandInSeat(me), stage = new XrStage(scope), frameOf = new Group(), sign = new Group(), spot = new Vector3(), tip = new Vector3();
      // How the wearer holds the house: the house point at the middle of the stage, its turn and its size. `want` is where the hands put it; `hold` eases after.
      const hold: Hold = { x: 0, z: 0, yaw: 0, scale: SCALE.start }, want = { ...hold };
      let presenting = false, angle = 0, rise = .8, out = .8, note = '', noteUntil = 0, aimedId: number | null = null;
      // A pinch is one thing from the moment it starts: a poke (it began on a ringed suspect), a slide (it began on the floor), or two hands turning and resizing.
      let armed: number | null = null, armedAt = 0, grabbed: [number, number] | null = null, from: [number, number] = [0, 0], two: Grip | null = null;
      // What the wearer has already done once (the same person every hunt), the steady look that puts the house down, and the tuning as the room has it.
      let slid = false, sized = false, hintWas = '', hintAt = 0, turnWas = -1, dwellAt: Vec3 | null = null, dwellFor = 0, dwellMs = 0, tune = tuned(), rev = -1, synced = false, tuning = -1;
      const aim = { o: [0, 0, 0] as Vec3, d: [0, -1, 0] as Vec3, fresh: false };
      const say = (text: string, nowMs: number) => { note = text; noteUntil = nowMs + 2200; };
      /** A world point in the stage's space. */
      const inStage = (p: Vec3, out = spot) => stage.group.worldToLocal(out.set(...p));
      const send = (t: 'start' | 'shake' | 'poke', id = 0) => { const current = latest.current.publicView; if (current) void latest.current.sendAction(t === 'poke' ? { t, turn: current.turn, id } : { t, turn: current.turn }).then(result => { if (!result.accepted) say(result.reason ?? 'Not now.', latest.current.serverNowMs()); }, () => {}); };
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, standIn, frameOf, fov: 55, session: { prefer: 'ar', fallback: true, features: ['hand-tracking', 'hit-test', 'anchors'] },
        frame(frame) {
          const current = latest.current.publicView, now = latest.current.serverNowMs(), head = frame.local.head, input = frame.input, dt = frame.dtSeconds; let placedNow = false;
          if (current && current.rev !== rev) { rev = current.rev; tune = readTune(current.tune); }
          if (current && !synced) { synced = true; for (const [key, value] of Object.entries(keptTune())) if (isTuneKey(key) && typeof value === 'number' && snapTune(key, value) !== tune[key]) void latest.current.sendAction({ t: 'tune', turn: current.turn, key, value }).catch(() => {}); }
          // A new session always places afresh.
          if (frame.resumed || frame.presenting !== presenting) {
            presenting = frame.presenting; stage.placed = false; tuning = -1; dwellAt = null; dwellFor = 0;
            aim.fresh = false; armed = grabbed = null; two = null;
          }
          lookDown.mesh.visible = false;
          if (!stage.placed) {
            const spot = placement(head.p, frame.presenting ? gazeRay(head) : frame.local.ray, tune);
            const found = stage.surface(mounted.link, frame.xrFrame, spot.accepts), canPlace = input.worn && spot.down;
            lookDown.mesh.visible = input.worn && !spot.down;
            const at = found?.p ?? spot.floor, yaw = Math.atan2(head.p[0] - at[0], head.p[2] - at[2]);
            stage.group.position.set(...at); stage.group.rotation.set(0, yaw, 0); Object.assign(want, { x: 0, z: 0, yaw: 0, scale: tune.size / 100 }); Object.assign(hold, want);
            // A steady look puts the house down as well as a pinch does: a pinch the cameras miss must not leave the wearer stuck before the game has begun.
            // (Counted in real seconds, a second a frame at most: three seconds of looking are three seconds on glasses that draw slowly, too.)
            if (canPlace && dwellAt && Math.hypot(at[0] - dwellAt[0], at[1] - dwellAt[1], at[2] - dwellAt[2]) < .12)
              dwellFor += Math.min(1, (frame.nowMs - dwellMs) / 1000);
            else { dwellAt = canPlace ? at : null; dwellFor = 0; }
            dwellMs = frame.nowMs;
            // A real headset's 2D page only previews the house; a stand-in or a session chooses the spot.
            if (!frame.presenting && !standIn) stage.placeAt(at, yaw);
            else if (canPlace && (input.pressed && !frame.uiUsed || tune.dwell > 0 && dwellFor >= tune.dwell)) { if (found) stage.placeOn(found, head); else stage.placeAt(at, yaw); placedNow = true; dwellAt = null; dwellFor = 0; if (tune.echo) sfx.play('place'); }
          }
          sign.visible = !lookDown.mesh.visible;
          // The turn waits until the house stands somewhere: until then the glasses do not count as worn.
          stage.track(mounted.link, frame.xrFrame); mounted.ready = stage.placed; stage.group.updateWorldMatrix(true, false);
          const live = current?.phase === 'live', hunt = live && current.sub === 'hunt', hide = live && current.sub === 'hide', h = HOUSES[current?.house ?? 0], mine = stage.placed && input.worn ? inputInFrame(input, house.group) : null;
          if (current && current.turn !== turnWas) { turnWas = current.turn; tuning = -1; }
          if (hunt) tuning = -1;
          // A hint nobody manages for a while steps aside for the next: hand tracking may simply not see two hands here.
          const stepHint = !current ? '' : hide && current.hide <= 7000 ? `PINCH A SUSPECT\nREAL PROPS COST ${RULES.missMs / 1000}S` : !current.popped ? HINTS.pop : !slid ? HINTS.slide : !sized ? HINTS.size : shakes(current);
          if (stepHint !== hintWas || !hide) { hintWas = stepHint; hintAt = frame.nowMs; } else if (frame.nowMs - hintAt > 12000) { if (stepHint === HINTS.slide) slid = true; else if (stepHint === HINTS.size) sized = true; }
          const hint = stepHint === HINTS.size ? sizeHint(frame.presenting && !!input.hands.left && !!input.hands.right) : stepHint;
          house.light({ additive: frame.blend === 'additive', glow: tune.glow / 100, dark: current?.rule === 1 && hunt, ring: tune.ring / 100 });
          const draw = paint(current, mine?.head ?? null, !stage.placed, frame.nowMs, dt, tune, hint, tune.echo, tune.dwell ? dwellFor / tune.dwell : 0);
          // What a pinch would poke: a prop or a mouse in sight, a table, bed or bench to rattle, or, under the dust sheet, the warm-up's dust bunny.
          const suspects: Suspect[] = hunt ? [...draw.props.map(prop => ({ id: prop.id, x: prop.x, z: prop.z, tall: TALL.prop })), ...draw.mice.map(mouse => ({ id: mouse.id, x: mouse.x, z: mouse.z, tall: TALL.mouse })), ...h.rattles]
            : hide && current.drill.length ? [{ id: current.drill[0], x: current.drill[1] / 1000, z: current.drill[2] / 1000, tall: TALL.bunny, y: TALL.sheet }] : [];
          // Smooth continuous hover. A press can come from the other hand, so judge both edges on their own rays.
          if (mine) { const k = aim.fresh && frame.presenting && !input.pressed && !input.released && tune.steady ? 1 - Math.exp(-dt * 1000 / tune.steady) : 1; for (const i of [0, 1, 2] as const) { aim.o[i] += (mine.ray.o[i] - aim.o[i]) * k; aim.d[i] += (mine.ray.d[i] - aim.d[i]) * k; } const long = Math.hypot(...aim.d) || 1; aim.d = [aim.d[0] / long, aim.d[1] / long, aim.d[2] / long]; }
          aim.fresh = !!mine;
          if (!input.worn || input.cancelled) { armed = grabbed = null; two = null; }
          const aimed = mine && !frame.hover ? aimAt(aim, suspects, tune.aim * Math.PI / 180, armed) : null; aimedId = aimed?.id ?? null;
          // The pointing ray and the pinching hands in the stage's space: the floor point under the ray is what a pinch takes hold of.
          const o = inStage(input.ray.o).clone(), d = inStage([input.ray.o[0] + input.ray.d[0], input.ray.o[1] + input.ray.d[1], input.ray.o[2] + input.ray.d[2]], tip).sub(o), reach = d.y < -.05 ? -o.y / d.y : Infinity, floor = reach < 6 ? [o.x + d.x * reach, o.z + d.z * reach] as const : null;
          const left = input.hands.left, right = input.hands.right;
          if (stage.placed && !placedNow && left?.pinching && right?.pinching) {
            // Two hands: the house point between them stays between them, turns with them, and grows as they part.
            const a = inStage(left.pinch).clone(), b = inStage(right.pinch, tip), mid = [(a.x + b.x) / 2, (a.z + b.z) / 2] as const, wide = a.distanceTo(b), turn = Math.atan2(a.z - b.z, b.x - a.x);
            armed = grabbed = null;
            if (wide < .035) two = null;
            else {
              two ??= { held: onHouse(want, ...mid), wide, turn, yaw: want.yaw, scale: want.scale };
              twoHands(want, two, mid, wide, turn); sized = true;
            }
          } else if (stage.placed && !placedNow) {
            two = null;
            if (input.pressed && !frame.uiUsed) { if (aimed) { armed = aimed.id; armedAt = frame.nowMs; } else if (floor) { grabbed = onHouse(want, ...floor); from = [want.x, want.z]; } }
            if (grabbed && input.select && floor) { pull(want, grabbed, ...floor); if (Math.hypot(want.x - from[0], want.z - from[1]) > .2) slid = true; }
            // A poke lands when the pinch lets go still on the suspect it began on; sliding off it calls it off. A tracked hand's pinch must also last a moment, or a twitch pokes things.
            if (input.released && armed !== null && armed === aimedId) { if (frame.presenting && frame.nowMs - armedAt < tune.hold) say('Hold the pinch longer.', now); else send('poke', armed); }
            if (!input.select) armed = grabbed = null;
          }
          // Ease to where the hands put it, and stand the house on the stage: an unscaled frame the pose is sent in, with the house scaled inside it.
          const ease = tune.glide ? 1 - Math.exp(-dt * 1000 / tune.glide) : 1; for (const key of ['x', 'z', 'scale'] as const) hold[key] += (want[key] - hold[key]) * ease;
          hold.yaw += shortTurn(want.yaw - hold.yaw) * ease;
          const [fx, fz, turned] = framePlace(hold); frameOf.position.set(fx, 0, fz); frameOf.rotation.y = turned; house.group.scale.setScalar(hold.scale);
          house.aim(aimed, armed !== null); house.hand(aimed || !floor || !stage.placed || frame.hover ? null : two ? two.held : grabbed ?? onHouse(hold, ...floor), !!(two || grabbed));
          // The sign floats just past the far side of the house from the wearer (wherever the house has been slid, turned or stretched to), low enough
          // to share a narrow view with it, and turns to face them. Between turns it rides higher, to make room for Start and Move under it:
          // nothing floats over the house, where a pinch is for the floor.
          const open = tuning >= 0, between = stage.placed && !!current && !live && current.phase !== 'paused', show = (name: Button, on: boolean) => { buttons[name].mesh.visible = buttons[name].enabled = on; };
          show('start', stage.placed && current?.phase === 'ready' && !open); show('move', between && !open); show('turn', stage.placed && !open); show('size', stage.placed && !open); show('shake', stage.placed && hunt && !open); show('tune', stage.placed && !hunt && !open);
          for (const name of ['prev', 'less', 'more', 'next', 'reset', 'done'] as const) show(name, open);
          if (hunt) { buttons.shake.enabled = current.shakes > 0 && !current.quake; buttons.shake.set({ eyebrow: current.quake ? 'Shaking!' : `${current.shakes} left`, title: 'Shake', tone: current.shakes && !current.quake ? 'coral' : 'cream' }); }
          // While the wearer chooses a spot the sign is small and right where they look: over the middle of the outline, which follows the gaze.
          const at = inStage(input.head.p), away = Math.atan2(-at.x, -at.z), settle = 1 - Math.exp(-dt / .25); angle += shortTurn(away - angle) * (1 - Math.exp(-dt / .35));
          const edge = Math.max(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => { const x = sx * HX * hold.scale, z = sz * HZ * hold.scale; return (fx + x * Math.cos(turned) + z * Math.sin(turned)) * Math.sin(angle) + (fz - x * Math.sin(turned) + z * Math.cos(turned)) * Math.cos(angle); }));
          out += ((stage.placed ? Math.max(.8, edge + .15) : 0) - out) * (stage.placed && out ? settle : 1);
          rise += ((stage.placed ? signHeight(tune.sign, hold.scale, hide, buttons.start.mesh.visible || buttons.move.mesh.visible || open) : .3) - rise) * settle;
          sign.position.set(Math.sin(angle) * out, rise, Math.cos(angle) * out); sign.scale.setScalar(stage.placed ? 1 : .6); sign.lookAt(spot.set(...input.head.p));
          const hiding = current ? current.tally.filter((flags, i) => i % 4 === 2 && (flags & 7) === 1).length : 0, latestFx = current?.fx.filter(item => now - item.at < 2400 && news(current, item)).at(-1);
          const [title, line] = current ? headline(current) : ['Teapot Tiptoe', ''], key = TUNE_KEYS[Math.max(0, tuning)], spec = TUNE_SPEC[key], unit = spec.unit && ` ${spec.unit}`;
          status.mesh.visible = !open; tuner.mesh.visible = open;
          if (open) tuner.set({ eyebrow: `Tune ${tuning + 1} of ${TUNE_KEYS.length} · ${spec.side === 'rules' ? 'the rules' : 'these glasses'}`, title: `${spec.label}: ${tune[key]}${unit}`, lines: [spec.turn], footer: tune[key] === spec.def ? 'At its default.' : `Default: ${spec.def}${unit}.`, tone: 'grape', progress: (tune[key] - spec.min) / (spec.max - spec.min) });
          else status.set(!stage.placed ? { eyebrow: 'Look at the floor', title: 'Pinch to put the house here', lines: tune.dwell ? [`Or keep looking at one spot for ${tune.dwell} seconds.`] : [], tone: 'lime' }
            : hunt ? { eyebrow: now < noteUntil ? note : latestFx ? news(current, latestFx) : `${hiding} ${hiding === 1 ? 'mouse' : 'mice'} hiding`, title: clock(current.left), tone: current.left < 10000 ? 'coral' : 'sun', progress: current.left / (current.seconds * 1000) }
            : hide ? { eyebrow: now < noteUntil ? note : 'No peeking: the mice are hiding', title: String(Math.ceil(current.hide / 1000)), lines: [hint.replace('\n', ' ').toLowerCase().replace(/^./, first => first.toUpperCase()) + '.'], tone: 'sky', progress: current.hide / (current.hides * 1000) }
            : { eyebrow: current ? `${h.name} · hunt ${current.nth} of ${current.of}` : 'Teapot Tiptoe', title: current?.phase === 'ready' ? 'Pinch Start' : title || 'Get ready', lines: current?.phase === 'ready' ? ['Pinch the floor to slide the house.', `The mice get ${current.hides} seconds to hide.`] : line ? [line] : [], tone: current?.sub === 'over' ? 'lime' : 'sun' });
          if (frame.hover) return;
          // The cursor rides the pointing ray to the aimed suspect, or to the floor.
          const far = aimed ? house.group.localToWorld(spot.set(aimed.x, (aimed.y ?? 0) + aimed.tall / 2, aimed.z)).distanceTo(tip.set(...input.ray.o)) : Number.isFinite(reach) ? Math.min(6, reach) : null;
          mounted.ui.point(input.ray, far, aimed ? 'valid' : 'idle', input.rayFrom === 'hand');
        },
        // The server judges sight in the house's own frame and measure: the pose leaves here in the stage frame the house stands in, divided by the house's size.
        // `on`: on a head, even while the house is not yet down and the pose says not worn. The room then waits and no phone is offered a skip.
        onPose(_packed, pose, _at, view) { latest.current.setInput({ pose: packPose(scalePose(pose, 1 / hold.scale)), scale: Math.round(Math.max(SCALE.min, Math.min(SCALE.max, hold.scale)) * 1000) / 1000, on: !!view?.input.worn }); },
        onReady: ready, onError: fail,
      });
      mounted.rig.add(stage.group); stage.group.add(frameOf, backdrop, sign); frameOf.add(house.group);
      // A stand-in starts out seated and looking at the floor, where the house goes. (No effect inside a session.)
      mounted.standIn.lean(0, 1.15, 0); mounted.standIn.look(0, -.75);
      // The clock rides the sign with Turn, Size and Shake (or Tune) under it, and Start and Move under those between turns. Wide, tall targets: a pinch wobbles.
      // Tune swaps all of it for the tuning table: one number at a time, with which way to turn it.
      const ui = mounted.ui, status = ui.panel(.8, .3, { title: 'Teapot Tiptoe' }), tuner = ui.panel(.8, .46, {}), step = (by: number) => () => { const key = TUNE_KEYS[tuning]; if (key) retune(key, tune[key] + by * TUNE_SPEC[key].step); };
      // On a high table a low hand can point through a bunny at the sign behind it.
      // Let a direct hit (one degree of wobble) reach the bunny, even inside a button's generous margin.
      const pointer = new Ray();
      ui.blockedByScene = (ray, distance) => {
        const view = latest.current.publicView;
        if (tuning >= 0 || view?.sub !== 'hide' || !view.drill.length) return false;
        const center = house.group.localToWorld(spot.set(view.drill[1] / 1000, TALL.sheet + TALL.bunny / 2, view.drill[2] / 1000));
        pointer.origin.set(...ray.o); pointer.direction.set(...ray.d);
        const depth = pointer.origin.distanceTo(center);
        return depth < distance && pointer.distanceSqToPoint(center) < (.045 * hold.scale + .017 * depth) ** 2;
      };
      const lookDown = ui.panel(.93, .26, { title: 'Look down to place', lines: ['Choose a spot on a table or the floor.'], tone: 'sky' });
      lookDown.mesh.visible = false;
      mounted.hud.group.add(lookDown.mesh);
      const buttons: Record<Button, XrButton> = {
        start: ui.button(.5, .28, { eyebrow: 'Pinch to', title: 'Start', tone: 'lime' }, () => send('start')), move: ui.button(.28, .2, { title: 'Move it', tone: 'sky' }, () => { stage.placed = false; }),
        turn: ui.button(.25, .2, { title: 'Turn', tone: 'grape' }, () => { want.yaw += Math.PI / 2; sized = true; }), size: ui.button(.25, .2, { title: 'Size', tone: 'sky' }, () => { want.scale = SCALES.find(size => size > want.scale + .01) ?? SCALES[0]; sized = true; }),
        shake: ui.button(.25, .2, { title: 'Shake', tone: 'coral' }, () => send('shake')), tune: ui.button(.25, .2, { title: 'Tune', tone: 'cream' }, () => { tuning = 0; }),
        prev: ui.button(.19, .2, { title: 'Prev', tone: 'cream' }, () => { tuning = (tuning + TUNE_KEYS.length - 1) % TUNE_KEYS.length; }), less: ui.button(.19, .2, { title: 'Less', tone: 'coral' }, step(-1)),
        more: ui.button(.19, .2, { title: 'More', tone: 'lime' }, step(1)), next: ui.button(.19, .2, { title: 'Next', tone: 'cream' }, () => { tuning = (tuning + 1) % TUNE_KEYS.length; }),
        reset: ui.button(.38, .18, { title: 'Defaults', tone: 'sun' }, () => retune('reset')), done: ui.button(.38, .18, { title: 'Done', tone: 'lime' }, () => { tuning = -1; }),
      };
      const places: Record<Button, [number, number]> = { turn: [-.27, -.27], size: [0, -.27], shake: [.27, -.27], tune: [.27, -.27], start: [-.14, -.54], move: [.27, -.54], prev: [-.3, -.27], less: [-.1, -.27], more: [.1, -.27], next: [.3, -.27], reset: [-.2, -.5], done: [.2, -.5] };
      for (const name of Object.keys(buttons) as Button[]) { buttons[name].mesh.position.set(...places[name], 0); buttons[name].mesh.visible = false; }
      tuner.mesh.position.y = .08; tuner.mesh.visible = false; sign.add(status.mesh, tuner.mesh, ...Object.values(buttons).map(button => button.mesh));
      // Buttons are drawn once: draw them again when the display face has arrived, should the scene have beaten it.
      void Promise.all([document.fonts.load('400 30px "Lilita One"'), document.fonts.load('800 30px Nunito')]).then(() => { if (!scope.signal.aborted) for (const panel of [status, tuner, ...Object.values(buttons)]) panel.draw(true); }, () => {});
      // Read-only peek for QA scripts and the demo driver: the seeker's view as this page has it, and where a point of the house, or a button, is on the stand-in's screen.
      const onScreen = (): [number, number] => { spot.project(mounted.camera); return [spot.x, spot.y]; };
      const peek = { get placed() { return stage.placed; }, get view() { return latest.current.publicView; }, get stage(): [number, number, number, number] { return [...stage.group.position.toArray(), stage.group.rotation.y]; }, get hold() { return { ...hold }; }, get aimed() { return aimedId; }, get dwell() { return tune.dwell ? dwellFor / tune.dwell : 0; }, get tune() { return { ...tune }; },
        project: (p: Vec3) => { house.group.updateWorldMatrix(true, false); house.group.localToWorld(spot.set(...p)); return onScreen(); }, button: (name: Button) => { buttons[name].mesh.getWorldPosition(spot); return onScreen(); },
        at: (target: Vec3 | Button): Vec3 => { house.group.updateWorldMatrix(true, false); return mounted.rig.worldToLocal(typeof target === 'string' ? buttons[target].mesh.getWorldPosition(spot) : house.group.localToWorld(spot.set(...target))).toArray(); } };
      window.__teapotTiptoe = peek; scope.defer(() => { if (window.__teapotTiptoe === peek) delete window.__teapotTiptoe; });
      setHeadset(mounted);
    } else {
      // The TV draws the house life size in its own measure and the wearer as the giant they are to it: the mirror's rig is scaled by one over the size the wearer shows the house at.
      const size = () => (latest.current.publicView?.scale || SCALE.start * 1000) / 1000, music = { at: 0, bar: 0 }; let tune = tuned(), rev = -1, phase: View['phase'] | undefined;
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, far: 200,
        outside: { place(camera, head, yaw) { const k = 1 / size(); camera.position.set(.8 * k, .55 * k, 1.9 * k).applyAxisAngle(camera.up, yaw).add(head); camera.lookAt(head.x * .35, 0, head.z * .35); } },
        frame(nowMs, dt) {
          const current = latest.current.publicView, pose = track.current.sample(latest.current.serverNowMs()), worn = pose?.worn ? pose : null, scale = size(), live = current?.phase === 'live';
          if (current && current.rev !== rev) { rev = current.rev; tune = readTune(current.tune); }
          house.light({ dark: current?.rule === 1 && live && current.sub === 'hunt' });
          paint(current, worn?.head ?? null, false, nowMs, dt, tune, current ? current.popped ? shakes(current) : HINTS.pop : '', 2);
          // So are the cues between turns: the giant called up, the house put down, a hunt held up and let go again, the last standings.
          if (current && current.phase !== phase) { const name = phase === 'paused' && current.phase === 'live' ? 'resume' : CUES[current.phase]; phase = current.phase; if (name) sfx.play(name); }
          // The room's music is the TV's: tiptoe steps while the mice hide, a walking bass under the hunt, a hurry at the end.
          bed(sfx, music, latest.current.settings?.music === false || !live ? null : current.sub === 'hide' ? 'hide' : current.sub !== 'hunt' ? null : current.left < 10000 ? 'rush' : 'hunt');
          // The mirror is handed the pose even with the glasses off (it says so itself: `worn` is false), so a check of the TV can tell "off" from "gone"; what is drawn then is the drifting view below.
          mirror.rig.scale.setScalar(1 / scale); mirror.inset = !!worn; mirror.show(pose ? scalePose(pose, scale) : null, dt);
          // Nobody in the glasses yet: drift around the house instead of staring from a stale pose.
          if (!worn) { mirror.camera.position.set(Math.sin(nowMs / 11000) * 3.3, 2.7, Math.cos(nowMs / 11000) * 3.3).multiplyScalar(scale); mirror.camera.lookAt(0, .05, 0); }
        },
        onReady: ready, onError: fail,
      });
      scene.add(house.group, backdrop);
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  const shown = useSlowed(view), name = view?.cast.find(person => person.id === view.wearer)?.name, worn = !!view?.pose && unpackPose(view.pose).worn, tune = useMemo(() => readTune(view?.tune), [view?.rev]);
  return <><canvas ref={canvas} aria-label={wearer ? 'The house, as the seeker sees it' : 'The house through the seeker’s eyes'}/>{wearer
    ? <XrHeadsetPanel headset={headset} title="Teapot Tiptoe">{view && <details className="tt-tunebox"><summary>Tune these glasses</summary><p>The same table is on the sign inside the glasses, under Tune. What you change here is remembered on this device.</p><TunePanel values={tune} onChange={retune} onReset={() => retune('reset')}/></details>}</XrHeadsetPanel>
    : <XrMirrorFrame label={!worn ? 'Waiting for the glasses' : name ? `Through ${name}’${/s$/i.test(name) ? '' : 's'} eyes` : 'Through the glasses'} live={worn} inset={worn}>{shown && <TvHud view={shown} nowMs={props.serverNowMs()}/>}</XrMirrorFrame>}</>;
}
