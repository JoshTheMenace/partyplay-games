/** One lazy scene for every seat: the glasses mount the wearer's view, the TV a broadcast of the wearer with their eyes inset, and each phone a view from its own chef. */
import { useEffect, useRef, useState } from 'react';
import { Color, Scene, Vector3, type PerspectiveCamera } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XR_LAYERS, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isHeadsetSeat, isStandInSeat, mixPose, mountXrHeadset, mountXrMirror, packPose, rotate, unpackPose, useXrHeadset, yawOf, type Vec3, type XrHeadset, type XrPanelContent, type XrPose, type XrTone } from '../../../party-xr/src/client';
import { RECIPES } from './audio';
import { STAGE_WORDS, TvHud, VERDICT_WORDS } from './hud';
import { shotAt } from './flight';
import { ARENA, PLAN, place, placeAngles, type Result, type Settings, type Shot, type View } from './model';
import { PhoneChrome, mountPhone, type PhoneUi } from './phone';
import { loadKit } from './render/kit';
import { buildWorld, type World } from './render/world';
import { coverage, splat, unpackBlobs, wipe, type Blob } from './visor';

declare global { interface Window {
  /** QA scripts and the demo recorder: a stand-in's hands in the stage frame (the stand-in itself has one, on its pointer). `{}` is no hands. */
  __ddsHands?: { left?: Vec3; right?: Vec3 } | null;
  /** The same scripts read what this screen knows here: its latest view, the server clock, the wearer's eyes and where a chef stands; a phone adds where on its screen an aim lands. */
  __dds?: { view: View | null; id: string | null; head: Vec3 | null; now(): number; shotAt: typeof shotAt; chefAt(index: number): Vec3 | null; screenOf?(u: number, v: number): [number, number] | null };
} }
type Props = SceneViewProps<Settings, View, null>;
/** The TV and the phones present this far in the past, like the mirrored head, so a splat lands when the pie does. */
export const SCREEN_DELAY_MS = 100;
const TONES: Partial<Record<Result['verdict'], XrTone>> = { hit: 'coral', soak: 'sky', land: 'coral', shave: 'lime', back: 'sun', pop: 'sky', punch: 'sun', caught: 'sun', creamed: 'cream' };
/** What the wearer reads between turns. During play the card is gone: only the sign over the chefs and a one-line banner remain. */
function card(view: View): XrPanelContent | null {
  const { roster, wearer, order } = view.base, who = roster[wearer]?.name ?? 'You', next = roster[order[order.indexOf(wearer) + 1]], t = view.tally;
  switch (view.phase) {
    case 'handoff': return { eyebrow: 'Duck Duck Splat', title: `${who}, you’re up`, lines: ['Stand where you have room on every side.'], tone: 'sky' };
    case 'ready': return { eyebrow: `${who} in the glasses`, title: 'Pinch to start', lines: ['Feet on the spot: lean and duck, never step.', 'Swat things back. Wipe cream off with a hand.'], footer: `You start with ${PLAN[view.base.length].clean} spotless points. Every splat costs one.`, tone: 'lime' };
    case 'paused': return { title: 'Paused', lines: ['The clock is stopped.'], tone: 'coral' };
    case 'recap': return { eyebrow: 'Time!', title: `You scored ${view.turnScores[wearer] ?? 0}`, lines: [`${t.taken} splats taken · ${t.backs} swatted back`, t.cake > 0 ? 'You punched The Big One away!' : t.cake < 0 ? 'The Big One got you.' : `${t.creamed} chefs creamed`], footer: next ? `Hand the glasses to ${next.name}.` : 'That was the last turn.', tone: 'sun' };
    case 'finale': case 'done': {
      const rows = roster.map((person, index) => ({ person, score: view.scores[index] })).filter(row => !row.person.bot).sort((a, b) => b.score - a.score);
      return { eyebrow: 'Final scores', title: rows.length > 1 ? `${rows[0].person.name} wins` : `${rows[0]?.score ?? 0} points`, lines: rows.slice(0, 3).map((row, index) => `${index + 1}. ${row.person.name}  ${row.score}`), footer: rows.length > 1 ? 'Take the glasses off, or tap Same again on a phone.' : 'Take the glasses off. The results are on the TV.', tone: 'sun' };
    }
    default: return null;
  }
}
/** A point in the head's own axes: right, up, back of the eyes. */
const inHead = (pose: XrPose, point: Vec3): Vec3 => rotate([-pose.head.q[0], -pose.head.q[1], -pose.head.q[2], pose.head.q[3]], [point[0] - pose.head.p[0], point[1] - pose.head.p[1], point[2] - pose.head.p[2]]);

function mountHeadset(canvas: HTMLCanvasElement, scope: ResourceScope, scene: Scene, world: World, sfx: XrSfx, latest: { current: Props }, events: { decided(result: Result): void }) {
  const stage = new XrStage(scope), spot = new Vector3(), keys = new Set<string>(), before: { left: Vec3 | null; right: Vec3 | null } = { left: null, right: null }, player = latest.current.players.find(item => item.id === latest.current.playerId) ?? {};
  let springing = false, own: XrPose | null = null, cream: Blob[] = [], punchAt = -1e9, wipedAt = 0, stageName = '', volley = false, warned = '', hinted = 0;
  /** A stand-in has one hand, on its pointer. Scripts give it two; the E key throws both forward for the cake. */
  const scripted = (pose: XrPose): XrPose => {
    if (pose.mode !== 'standin') return pose;
    const k = (performance.now() - punchAt) / 320, yaw = yawOf(pose.head.q), reach = .2 + .45 * Math.sin(Math.min(1, k) * Math.PI), [x, y, z] = pose.head.p;
    const hands = window.__ddsHands ?? (k < 1 ? { left: [x - Math.sin(yaw) * reach - Math.cos(yaw) * .14, y - .12, z - Math.cos(yaw) * reach + Math.sin(yaw) * .14] as Vec3, right: [x - Math.sin(yaw) * reach + Math.cos(yaw) * .14, y - .12, z - Math.cos(yaw) * reach - Math.sin(yaw) * .14] as Vec3 } : null);
    return hands ? { ...pose, hands, palms: hands, open: { left: true, right: true } } : pose;
  };
  const mounted = mountXrHeadset(canvas, {
    signal: scope.signal, scene, session: { prefer: latest.current.settings.world, fallback: true, features: ['hand-tracking'] }, standIn: isStandInSeat(player), frameOf: stage.group, fov: 60, clock: () => latest.current.serverNowMs(),
    frame(frame) {
      const now = latest.current, view = now.publicView, head = frame.local.head, yaw = yawOf(head.q), wall = frame.nowMs;
      // Until the turn starts the spot goes where the wearer goes: it re-centres under them once they have walked or turned
      // well away, and otherwise stays put so they can look around. Once play starts it never moves.
      const turned = Math.abs(Math.atan2(Math.sin(yaw - stage.group.rotation.y), Math.cos(yaw - stage.group.rotation.y)));
      if (!stage.placed || (!view || view.phase === 'handoff' || view.phase === 'ready') && (Math.hypot(head.p[0] - stage.group.position.x, head.p[2] - stage.group.position.z) > .35 || turned > .9)) stage.placeAt([head.p[0], 0, head.p[2]], yaw);
      // A stand-in played from keys leans while a key is held and springs back when it is let go, like a person.
      const standIn = mounted.standIn;
      if (springing && !keys.size) { const [x, y, z] = standIn.position, k = 1 - Math.exp(-frame.dtSeconds / .1); standIn.lean(x - x * k, y + (1.6 - y) * k, z - z * k); if (Math.hypot(x, y - 1.6, z) < .01) springing = false; }
      banner.update(wall); world.hands = !frame.passthrough; world.eyes.see(mounted.camera);
      const content = view && card(view); status.mesh.visible = !!content; if (content) status.set(content);
      const live = view?.phase === 'live'; sign.mesh.visible = !!live && view.stage !== 'over';
      if (!view) return;
      // Cream: the server owns it, but a wipe shows at once on this copy rather than a round trip later.
      if (view.cream.length || cream.length) {
        const server = unpackBlobs(view.cream); cream = server.map(blob => { const mine = cream.find(item => item.id === blob.id); return mine ? { ...blob, left: Math.min(blob.left, mine.left) } : blob; });
        for (const side of ['left', 'right'] as const) { const palm = own?.palms?.[side] ?? own?.hands?.[side], at = own && palm ? inHead(own, palm) : null; if (at && wipe(cream, before[side], at, frame.dtSeconds) && wall - wipedAt > 140) { wipedAt = wall; sfx.play('wipe'); } before[side] = at; }
        // Nobody should stand there blind wondering what to do.
        if (live && coverage(cream) > .3 && wall - wipedAt > 2500 && wall - hinted > 6000) { hinted = wall; banner.show({ title: 'Wipe it off: wave a hand past your face', tone: 'cream' }, wall, 2200); }
      }
      world.update({ view, clock: now.serverNowMs(), dt: frame.dtSeconds, pose: own, cream });
      if (!live) { stageName = ''; volley = false; return; }
      sign.set({ eyebrow: `Spotless +${view.clean} · ${view.turnScores[view.base.wearer] ?? 0} points`, title: view.stage === 'cake' ? 'PUNCH IT!' : String(Math.ceil(view.left / 1000)), footer: STAGE_WORDS[view.stage], tone: view.stage === 'warm' ? 'lime' : view.stage === 'frenzy' ? 'sun' : 'coral', progress: view.stage === 'cake' ? 1 : view.left / (view.stage === 'charge' ? 8000 : 50000) });
      // News for the wearer: each new stage, a volley on its way, and the two things that keep them safe.
      if (view.stage !== stageName) { stageName = view.stage; const line = { warm: null, frenzy: 'FRENZY! Everything flies now', charge: 'The Big One is coming. Both hands ready!', cake: 'PUNCH IT AWAY! Both hands!', over: null }[view.stage]; if (line) banner.show({ title: line, tone: view.stage === 'frenzy' ? 'sun' : 'coral' }, wall, 2400); }
      if (!!view.volleyAt !== volley) { volley = !!view.volleyAt; if (volley) banner.show({ title: 'VOLLEY! They all throw together', tone: 'coral' }, wall, 2600); }
      stage.group.updateWorldMatrix(true, false); stage.group.worldToLocal(spot.set(...frame.input.head.p));
      const warning = Math.hypot(spot.x, spot.z) > ARENA.ring ? 'Back onto the spot!' : spot.y < .8 ? 'Not so low!' : '';
      if (warning !== warned) { warned = warning; if (warning) banner.hold({ title: warning, tone: 'coral' }); else banner.hide(); }
    },
    // The stamp is when the pose was read, on the server's clock: the rules judge every flight against the head at that instant.
    onPose(packed, pose, sampledAtMs) { own = scripted(pose); latest.current.setInput({ k: 'h', t: sampledAtMs, p: own === pose ? packed : packPose(own) }); },
    onReady: () => latest.current.onReady(), onError: error => latest.current.onError(error),
  });
  mounted.rig.add(stage.group); stage.group.add(world.stage); world.eyes.wear(mounted.camera);
  const status = mounted.ui.panel(.98, .52, { title: 'Duck Duck Splat' }); status.mesh.position.set(0, .04, 0); mounted.hud.group.add(status.mesh);
  // The clock is a sign over the chefs, where the wearer is looking anyway, so nothing floats in front of the pies.
  const sign = mounted.ui.panel(.95, .42, { title: '50' }, { overlay: false }); sign.mesh.position.set(0, 2.72, -3.55); sign.mesh.visible = false; world.stage.add(sign.mesh);
  const banner = new XrBanner(mounted.ui.panel(.74, .15)); banner.panel.mesh.position.set(0, -.3, .02); mounted.hud.group.add(banner.panel.mesh);
  events.decided = result => {
    const view = latest.current.publicView, tone = TONES[result.verdict]; if (!tone || !view || warned) return;
    const name = view.base.roster[result.verdict === 'creamed' ? result.on ?? -1 : result.by]?.name ?? '', word = VERDICT_WORDS[result.verdict][0];
    banner.show({ title: result.verdict === 'caught' ? 'CREAM CANNON! Pinch and point' : result.verdict === 'creamed' ? `${name} is creamed!` : result.wearer ? `${word} +${result.wearer}` : `${word} ${name}`.trim(), tone }, performance.now(), result.verdict === 'caught' ? 2600 : 1000);
  };
  const key = (down: boolean) => (event: Event) => { const code = (event as KeyboardEvent).code; if (code === 'KeyE' && down) punchAt = performance.now(); if (!/^Key[WASDRF]$/.test(code)) return; if (down) { keys.add(code); springing = false; } else { keys.delete(code); springing = true; } };
  scope.listen(window, 'keydown', key(true)); scope.listen(window, 'keyup', key(false)); scope.listen(window, 'blur', () => keys.clear());
  return mounted;
}

/** Where the TV's camera stands: side-on from the wearer's right, so the wearer is on the left of the picture and the chefs face
 * them across the counter with the food flying between. It pulls back for a long row of chefs, turns to take in the oven for
 * the big cake, and cuts in close for a replay. */
function direct(camera: PerspectiveCamera, world: World, view: View | null, replay: Result['verdict'] | null, shot: { at: Vector3; look: Vector3; wall: number; cut: boolean | null }, wall: number) {
  const head = world.avatar.head, wide = Math.max(0, Math.min(1, ((view?.base.throwers.length ?? 3) - 3) / 5)), k = replay || shot.cut !== false ? 1 : 1 - Math.exp((shot.wall - wall) / 600);
  if (replay === 'creamed' || replay === 'punch' || replay === 'land') { AT.set(3.1, 1.75, -1.2); LOOK.set(0, 1.3, -1.5); }
  else if (replay) { AT.set(head.x * .5 + 1.15, head.y * .5 + .95, head.z - 1.9); LOOK.set(head.x, head.y - .05, head.z); }
  else if (view?.phase === 'live' && (view.stage === 'charge' || view.stage === 'cake')) { AT.set(5.6, 2.35, -.9); LOOK.set(0, 1.3, -2.2); }
  else { AT.set(3.5 + wide * 1.1 + Math.sin(wall / 2600) * .1, 2 + wide * .3, .1 + wide * .5); LOOK.set(0, 1.15, -1.05); }
  shot.at.lerp(AT, k); shot.look.lerp(LOOK, k); shot.wall = wall; shot.cut = !!replay; camera.position.copy(shot.at); camera.lookAt(shot.look);
}
const AT = new Vector3(), LOOK = new Vector3();
function mountTv(canvas: HTMLCanvasElement, scope: ResourceScope, scene: Scene, world: World, latest: { current: Props }, track: PoseTrack, setReplaying: (on: boolean) => void) {
  // The tape of this turn, for the replay: where the wearer was, and everything that flew.
  const tape = { turn: -1, liveAt: 0, poses: [] as { t: number; pose: XrPose }[], shots: new Map<number, Shot>(), results: new Map<number, Result>(), played: false, playing: false };
  const at = (t: number): XrPose | null => { const list = tape.poses; let i = list.findIndex(item => item.t >= t); if (i < 0) i = list.length - 1; const next = list[i], prev = list[Math.max(0, i - 1)]; return next ? next.t > prev.t ? mixPose(prev.pose, next.pose, Math.max(0, Math.min(1, (t - prev.t) / (next.t - prev.t)))) : next.pose : null; };
  const shot = { at: new Vector3(), look: new Vector3(), wall: 0, cut: null as boolean | null }; let mode: Result['verdict'] | null = null;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 50,
    view: { place: camera => direct(camera, world, latest.current.publicView, mode, shot, performance.now()) },
    // The inset looks out through the wearer's eyes, cream and all.
    outside: { place(camera) { camera.position.copy(world.avatar.eye); camera.quaternion.copy(world.avatar.turn); } },
    frame(_nowMs, dt) {
      const now = latest.current, view = now.publicView, server = now.serverNowMs(), clock = server - SCREEN_DELAY_MS, pose = track.sample(server);
      mirror.show(pose, dt); world.eyes.see(mirror.outside); if (!view) return;
      if (view.turn !== tape.turn) Object.assign(tape, { turn: view.turn, liveAt: 0, poses: [], shots: new Map(), results: new Map(), played: false, playing: false });
      if (view.phase === 'live') {
        tape.liveAt ||= view.phaseAt; if (pose && clock - (tape.poses.at(-1)?.t ?? 0) >= 30) tape.poses.push({ t: clock, pose });
        for (const shot of view.shots) tape.shots.set(shot.id, shot); for (const result of view.results) tape.results.set(result.id, result);
      }
      // The best moment of the turn again, slowly, a breath into the recap.
      const best = view.phase === 'recap' ? view.replay : null, t = best ? best.at - 1700 + (server - view.phaseAt - 1400) * .4 : 0, playing = !!best && !tape.played && tape.poses.length > 10 && server - view.phaseAt >= 1400 && t <= best.at + 900;
      if (playing !== tape.playing) { tape.playing = playing; if (!playing && best) tape.played = true; world.reset(); mode = playing ? best!.verdict : null; setReplaying(playing); }
      if (!playing || !best) { world.update({ view, clock, dt, pose, cream: unpackBlobs(view.cream) }); return; }
      const shots = [...tape.shots.values()], results = [...tape.results.values()].filter(result => result.at > t - 1500 && result.at < t + 3000), done = (shot: Shot) => { const result = tape.results.get(shot.id); return !!result && result.at <= t; };
      const struck = results.filter(result => result.at <= t && (result.verdict === 'hit' || result.verdict === 'soak' || result.verdict === 'land')).flatMap(result => splat(result.kind, result.p, result.id * 8, result.id));
      world.update({
        view: { ...view, phase: 'live', stage: best.kind === 'cake' ? 'cake' : 'frenzy', th: [], shots: shots.filter(shot => shot.t0 <= t && !done(shot)), results, cream: [], volleyAt: 0, cannon: [best.kind === 'can' ? t + 1e6 : 0, -1] },
        clock: t, dt: dt * .4, pose: at(t), cream: struck.slice(-6), replay: { coming: shots.filter(shot => shot.t0 > t && shot.t0 < t + 1500), until: (t - tape.liveAt) / 100 },
      });
    },
    onReady: () => latest.current.onReady(), onError: error => latest.current.onError(error),
  });
  // The game draws its own wearer; the foundation's stays out of every camera. The inset is first person: no avatar, but the visor.
  mirror.avatar.traverse(child => child.layers.set(31)); mirror.outside.layers.disable(XR_LAYERS.outside); mirror.outside.fov = 62; mirror.outside.near = .05; mirror.outside.updateProjectionMatrix(); world.eyes.wear(mirror.outside);
}

export default function SplatScene(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack(SCREEN_DELAY_MS)), [headset, setHeadset] = useState<XrHeadset | null>(null), [replaying, setReplaying] = useState(false), [ui, setUi] = useState<PhoneUi | null>(null);
  latest.current = props;
  const view = props.publicView, role = props.viewRole === 'display' ? 'tv' : isHeadsetSeat(props.players.find(player => player.id === props.playerId) ?? {}) ? 'wearer' : 'phone';
  useEffect(() => {
    const pose = view?.pose ? unpackPose(view.pose) : null; if (view) track.current.push(view.poseAt, pose, performance.now());
    window.__dds = { ...window.__dds, view: view ?? null, id: props.playerId, head: pose?.head.p ?? null, now: props.serverNowMs, shotAt, chefAt: index => { const slot = view?.base.throwers.indexOf(index) ?? -1; return slot < 0 ? null : place(placeAngles(view!.base.throwers.length)[slot]).at; } };
  }, [view]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(RECIPES), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scene.background = new Color('#0b1030'); scope.defer(() => sfx.dispose());
    void loadKit(scope).then(kit => {
      if (scope.signal.aborted) return;
      const events = { decided(_result: Result) {} }, me = () => latest.current.publicView?.base.roster.findIndex(person => person.id === latest.current.playerId) ?? -1;
      const world = buildWorld(scope, scene, kit, { role, sfx, me, onResult: result => events.decided(result) });
      if (role === 'wearer') setHeadset(mountHeadset(canvas.current!, scope, scene, world, sfx, latest, events));
      else if (role === 'tv') mountTv(canvas.current!, scope, scene, world, latest, track.current, setReplaying);
      else setUi(mountPhone(canvas.current!, scope, scene, world, kit, sfx, latest, track.current, events));
    }).catch(fail);
    return () => { setHeadset(null); setUi(null); scope.dispose(); };
  }, [props.roundId, props.signal, role]);
  const who = view && view.base.roster[view.base.wearer], standIn = useXrHeadset(headset)?.standIn;
  return <><canvas ref={canvas} data-role={role} data-phase={view?.phase} data-stage={view?.stage} data-turn={view?.turn} aria-label={role === 'wearer' ? 'The wearer’s view of the bakery' : role === 'tv' ? 'The wearer dodging in the bakery' : 'Your chef’s view of the wearer'}/>
    {role === 'wearer' ? <XrHeadsetPanel headset={headset} title="Duck Duck Splat">{standIn && (view?.phase === 'ready' || view?.phase === 'handoff') && <p className="dds-standin-hint">Stand-in for the glasses: hold <b>A</b> / <b>D</b> to lean and <b>F</b> to duck. Sweep the mouse across a pie to swat it and across cream to wipe it. <b>E</b> punches with both hands. Click to start, and to spray the cream cannon.</p>}</XrHeadsetPanel>
      : role === 'tv' ? <XrMirrorFrame label={who ? `${who.name} is in the glasses` : 'Duck Duck Splat'} insetLabel={who ? `Through ${who.name}’s eyes` : 'Through their eyes'} live={!!view?.pose}>{view && <TvHud view={view} nowMs={props.serverNowMs() - SCREEN_DELAY_MS} replaying={replaying}/>}</XrMirrorFrame>
      : view && ui && <PhoneChrome props={props} ui={ui}/>}</>;
}
