/** One lazy scene for every seat: the glasses mount the wearer's view, the TV a broadcast of the wearer with their eyes inset, and each phone a view over its own chef's shoulder. */
import { useEffect, useRef, useState } from 'react';
import { Color, Group, Scene, Vector3, type PerspectiveCamera } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XR_LAYERS, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isHeadsetSeat, isStandInSeat, mountXrHeadset, mountXrMirror, packPose, rotate, unpackPose, useXrHeadset, yawOf, type Vec3, type XrHeadset, type XrPanelContent, type XrPose, type XrTone } from '../../../party-xr/src/client';
import { RECIPES, bed, bedFor } from './audio';
import { GADGET_WORDS, STAGE_WORDS, TvHud, VERDICT_WORDS, bigOf, clipLine } from './hud';
import { shotAt } from './flight';
import { AMMO, ARENA, AWARDS, KINDS, KITCHENS, LESSON_STEPS, TUNE_KEYS, TUNE_SPEC, place, placeAngles, planOf, readyCountdown, snapTune, standings, tuned, winnerLine, type Clip, type Result, type Settings, type Tune, type TuneKey, type View } from './model';
import { awardFrame, clipFrame, showMoment } from './replay';
import { playPinches, punchHands } from './punch';
import { PhoneChrome, mountPhone, type PhoneUi } from './phone';
import { KITCHEN_SKY, loadKit, type Kit } from './render/kit';
import { buildPlatter } from './render/platter';
import { buildWorld, type World } from './render/world';
import { TunePanel } from './tune';
import { coverage, unpackBlobs, wipe, type Blob } from './visor';

declare global { interface Window {
  /** QA scripts and the demo recorder: a stand-in's hands in the stage frame (the stand-in itself has one, on its pointer). `{}` is no hands. */
  __ddsHands?: { left?: Vec3; right?: Vec3 } | null;
  /** The same scripts read what this screen knows here: its latest view, the server clock, the wearer's eyes and where a chef stands; a phone adds where on its screen an aim lands, the glasses what a button does. */
  __dds?: { show?: string; miniature?: boolean; view: View | null; id: string | null; head: Vec3 | null; now(): number; shotAt: typeof shotAt; ammo: typeof AMMO; kinds: typeof KINDS; chefAt(index: number): Vec3 | null; screenOf?(u: number, v: number): [number, number] | null; press?(button: string): boolean; where?(button: string): [number, number] | null };
} }
type Props = SceneViewProps<Settings, View, null>;
/** The TV and the phones present this far in the past, like the mirrored head, so a splat lands when the pie does. */
export const SCREEN_DELAY_MS = 100;
/** The recap shows the turn's best moment again this long after it begins, at this speed; the finale's clips fill their slot. */
const REPLAY = { afterMs: 1200, speed: .62 } as const;
/** Moments that happen across the room are replayed from the side throughout; one that lands on the wearer cuts in close this long before it does. */
const ACROSS: ReadonlySet<string> = new Set(['creamed', 'punch', 'land', 'back']), CUT_IN_MS = 450;
const TONES: Partial<Record<Result['verdict'], XrTone>> = { hit: 'coral', soak: 'sky', land: 'coral', out: 'coral', shave: 'lime', back: 'sun', pop: 'sky', punch: 'sun', caught: 'sun', creamed: 'cream', stuck: 'lime', burn: 'coral' };
/** What this pair of glasses was last tuned to: it comes back at the start of every evening, until Defaults clears it. */
const TUNE_STORE = 'dds.tune';
/** The lesson's steps as the glasses say them: one short line, so the letters stay big. The TV has room for the long form. */
const LESSON_SHORT: Record<typeof LESSON_STEPS[number], string> = { lean: 'Lean out of its way', wipe: 'Wave a hand past your face', swat: 'Swat it back, open hand', punch: 'Both hands · punch it away' };
const keptTune = (): Partial<Tune> => { try { const raw: unknown = JSON.parse(localStorage.getItem(TUNE_STORE) ?? '{}'); return raw && typeof raw === 'object' ? raw as Partial<Tune> : {}; } catch { return {}; } };
/** What the wearer reads between turns. During play the card is gone: only the sign over the chefs and a one-line banner remain. */
function card(view: View, now: number, preview: boolean, at: ReturnType<typeof showMoment>): XrPanelContent | null {
  const { roster, wearer, gentle, teach, turnOf: [turn, turns] } = view.base, who = roster[wearer]?.name ?? 'You', t = view.tally, kitchen = KITCHENS[view.base.kitchen], calib = view.calib;
  switch (view.phase) {
    case 'handoff': return { eyebrow: `Turn ${turn} of ${turns} · ${kitchen.name}`, title: `${who}, you’re up`, lines: [gentle ? 'Sit or stand with room for both hands.' : 'Stand where you can swing both arms without touching anything.'], tone: 'sky' };
    case 'ready': return calib
      ? { eyebrow: 'Measuring your swat', title: calib[2] ? calib[2] > 0 ? `Set to ${(calib[2] / 1000).toFixed(2)} m/s` : 'Too few swats: nothing changed' : `Swat the pies: ${calib[0]} of ${calib[1]}`, lines: [calib[2] ? preview ? 'Tap to start when you are ready.' : 'Pinch to start when you are ready.' : 'Swat each one as you would in the game.'], tone: 'sun', progress: calib[0] / calib[1] }
      : { eyebrow: `Turn ${turn} of ${turns} · ${kitchen.name}${gentle ? ' · gentle' : ''}`, title: (preview ? 'Tap to start' : 'Pinch to start') + readyCountdown(view, now), lines: [gentle ? 'Gentle turn: nothing to duck. Sitting is fine.' : teach ? 'Feet on the spot. A short lesson comes first.' : 'Feet on the spot: lean and duck, never step.'], tone: 'lime' };
    case 'paused': return { title: 'Paused', lines: ['The clock is stopped.'], tone: 'coral' };
    case 'recap': return { eyebrow: 'Time!', title: `You scored ${view.turnScores[wearer] ?? 0}`, lines: [`${t.taken} splats taken · ${t.backs} sent back`, t.cake > 0 ? `You punched ${bigOf(view)} away!` : t.cake < 0 ? `${bigOf(view)} got you.` : `${t.creamed} chefs creamed`], footer: turn < turns ? `Keep the glasses on: turn ${turn + 1} of ${turns} is next.` : 'That was the last turn.', tone: 'sun' };
    case 'finale': case 'done': {
      if (at?.part === 'title') return { eyebrow: 'Duck Duck Splat', title: 'Best of the night', lines: ['Your highlights on the dessert stand'], tone: 'sun' };
      if (at?.part === 'clip') return { eyebrow: `Best of the night ${at.index + 1} of ${view.base.show!.clips.length}`, title: KITCHENS[at.clip.kitchen].name, lines: [clipLine(view, at.clip)], tone: 'sky' };
      if (at?.part === 'award') {
        const { who, id, count } = at.award;
        return { eyebrow: `Award ${at.index + 1} of ${view.base.show!.awards.length}`, title: AWARDS[id].title, lines: [roster[who].name, AWARDS[id].line(count)], tone: 'sun' };
      }
      const rows = standings(roster, view.scores);
      return { eyebrow: 'Final scores', title: winnerLine(rows), lines: rows.slice(0, 3).map(row => `${row.rank}. ${row.person.name}  ${row.score}`), footer: rows.length > 1 ? 'Take the glasses off, or tap Same again on a phone.' : 'Take the glasses off. The results are on the TV.', tone: 'sun' };
    }
    default: return null;
  }
}
/** A point in the head's own axes: right, up, back of the eyes. */
const inHead = (pose: XrPose, point: Vec3): Vec3 => rotate([-pose.head.q[0], -pose.head.q[1], -pose.head.q[2], pose.head.q[3]], [point[0] - pose.head.p[0], point[1] - pose.head.p[1], point[2] - pose.head.p[2]]);

const MOVES = ['Left', 'Duck', 'Right', 'Punch'] as const;
type Move = typeof MOVES[number];
type DuckHeadset = XrHeadset & { move: (pointer: number, move?: Move) => void };

type Button = 'measure' | 'gentle' | 'lesson' | 'tune' | 'prev' | 'less' | 'more' | 'next' | 'reset' | 'done';
const ROW = ['measure', 'gentle', 'lesson', 'tune'] as const;
function mountHeadset(canvas: HTMLCanvasElement, scope: ResourceScope, scene: Scene, world: World, kit: Kit, sfx: XrSfx, latest: { current: Props }, events: { decided(result: Result): void }) {
  let platter: ReturnType<typeof buildPlatter> | undefined;
  const stage = new XrStage(scope), spot = new Vector3(), keys = new Set<string>(), touches = new Map<number, Move>(), before: { left: Vec3 | null; right: Vec3 | null } = { left: null, right: null }, player = latest.current.players.find(item => item.id === latest.current.playerId) ?? {};
  let springing = false, cream: Blob[] = [], punchAt = -1e9, wipedAt = 0, stageName = '', volley = false, held = '', hinted = 0, tuning = -1, busy = false, synced = false, shiftWas = 0;
  const pinch = playPinches();
  let last: XrPose | null = null, punchTimer: number | undefined;
  const stopPunch = () => { window.clearInterval(punchTimer); punchTimer = undefined; punchAt = -Infinity; };
  const publish = (pose: XrPose, t: number, packed?: number[]) => {
    last = pose;
    const hands = pose.worn && pose.mode === 'standin' && (window.__ddsHands ?? punchHands(pose.head, performance.now() - punchAt));
    const own = hands ? { ...pose, hands, palms: hands, open: { left: true, right: true } } : pose;
    latest.current.setInput({ k: 'h', t, p: !hands && packed ? packed : packPose(own), ...(busy ? { b: 1 as const } : {}) });
    return own;
  };
  // A short tap can fall entirely between two rendered frames. Sample the stand-in's
  // hands independently until they return. Real headsets only send actual tracking.
  const punch = () => {
    if (!last?.worn || last.mode !== 'standin' || latest.current.publicView?.phase !== 'live') return;
    stopPunch();
    punchAt = performance.now();
    publish(last, latest.current.serverNowMs());
    punchTimer = window.setInterval(() => {
      if (!last?.worn || last.mode !== 'standin' || latest.current.publicView?.phase !== 'live') return stopPunch();
      publish(last, latest.current.serverNowMs());
      if (performance.now() - punchAt >= 320) stopPunch();
    }, 30);
  };
  const move = (pointer: number, action?: Move) => {
    if (!action) { if (touches.delete(pointer)) springing = true; }
    else if (action === 'Punch') punch();
    else touches.set(pointer, action);
  };
  const cancel = () => { if (keys.size || touches.size) springing = true; touches.clear(); keys.clear(); stopPunch(); };
  scope.defer(cancel);
  const act = (type: 'calibrate' | 'gentle' | 'taught') => void latest.current.sendAction({ type, turn: latest.current.publicView?.turn ?? 0 }).catch(() => {});
  const retune = (key: TuneKey | 'reset', value = 0) => {
    try { if (key === 'reset') localStorage.removeItem(TUNE_STORE); else localStorage.setItem(TUNE_STORE, JSON.stringify({ ...keptTune(), [key]: snapTune(key, value) })); } catch { /* Storage unavailable: the number still changes for this evening. */ }
    void latest.current.sendAction({ type: 'tune', turn: latest.current.publicView?.turn ?? 0, key, value }).catch(() => {});
  };
  const mounted = mountXrHeadset(canvas, {
    signal: scope.signal, scene, session: { prefer: latest.current.settings.world, fallback: true, features: ['hand-tracking'] }, standIn: isStandInSeat(player), frameOf: stage.group, fov: 60, clock: () => latest.current.serverNowMs(),
    frame(frame) {
      const now = latest.current, view = now.publicView, head = frame.local.head, yaw = yawOf(head.q), wall = frame.nowMs, tune = view?.base.tune ?? tuned();
      // Until the turn starts the spot goes where the wearer goes: it re-centres under them once they have walked or turned
      // well away. Live play only gets a new origin when the headset returns.
      const turned = Math.abs(Math.atan2(Math.sin(yaw - stage.group.rotation.y), Math.cos(yaw - stage.group.rotation.y)));
      if (frame.resumed) heading = yaw;
      if (frame.resumed || !stage.placed || (!view || view.phase === 'handoff' || view.phase === 'ready' && !view.calib) && (Math.hypot(head.p[0] - stage.group.position.x, head.p[2] - stage.group.position.z) > .35 || turned > .9)) stage.placeAt([head.p[0], 0, head.p[2]], yaw);
      // A stand-in played from keys leans while a key is held and springs back when it is let go, like a person.
      const standIn = mounted.standIn;
      if (touches.size && view?.phase !== 'live') cancel();
      if (touches.size) {
        const held = [...touches.values()], [x, y, z] = standIn.position;
        const slide = .43 * (Number(held.includes('Right')) - Number(held.includes('Left'))), height = held.includes('Duck') ? 1.24 : 1.6;
        const k = 1 - Math.exp(-frame.dtSeconds / .085);
        standIn.lean(x + (slide - x) * k, y + (height - y) * k, z * (1 - k));
      } else if (keys.size && frame.local.mode === 'standin' && view?.phase === 'live') {
        // Hold a key to lean, without walking off the spot or ducking below the kitchen.
        const [x, y, z] = standIn.position, k = Math.min(1, .45 / (Math.hypot(x, z) || 1));
        standIn.lean(x * k, Math.max(1.24, Math.min(1.72, y)), z * k);
      } else if (springing && !keys.size) { const [x, y, z] = standIn.position, k = 1 - Math.exp(-frame.dtSeconds / .1); standIn.lean(x - x * k, y + (1.6 - y) * k, z - z * k); if (Math.hypot(x, y - 1.6, z) < .01) springing = false; }
      banner.update(wall); world.hands = !frame.passthrough; world.eyes.see(mounted.camera); world.eyes.tune(tune.cream / 100, tune.arrow / 100);
      sign.mesh.position.y = tune.sign / 100 + .44;
      // The banner keeps to the wearer's heading, with four degrees of slack so that it does not swim with every glance.
      const eyes = frame.input.head, off = Math.atan2(Math.sin(yawOf(eyes.q) - heading), Math.cos(yawOf(eyes.q) - heading)); if (Math.abs(off) > .07) heading += (off - Math.sign(off) * .07) * (1 - Math.exp(-frame.dtSeconds / .12));
      near.position.set(eyes.p[0] - Math.sin(heading) * 1.5, eyes.p[1] + tune.banner / 100 - .24, eyes.p[2] - Math.cos(heading) * 1.5); near.rotation.y = heading;
      // What these glasses were tuned to last time comes back once, at the start of the evening.
      if (view && !synced) { synced = true; for (const [key, value] of Object.entries(keptTune())) if (TUNE_KEYS.includes(key as TuneKey) && typeof value === 'number' && snapTune(key as TuneKey, value) !== tune[key as TuneKey]) retune(key as TuneKey, value); }
      // Between turns: the card, and under it four big buttons while the glasses are on and the turn has not started. Tune swaps all of it for the tuning table, one number at a time.
      const ready = view?.phase === 'ready', open = tuning >= 0 && !!ready, key = TUNE_KEYS[Math.max(0, tuning)], spec = TUNE_SPEC[key], measuring = !!view?.calib && !view.calib[2]; if (!ready) tuning = -1;
      const server = now.serverNowMs(), at = view && showMoment(view, server), presenting = at?.part === 'clip' || at?.part === 'award';
      if (at && at.part !== 'scores') platter ??= buildPlatter(scope, scene, kit, sfx, mounted.hud.group);
      if (platter) {
        world.stage.visible = !presenting; platter.root.visible = presenting;
        if (view && presenting) platter.draw(view, at, server, frame.dtSeconds);
      }
      if (window.__dds) { window.__dds.show = at?.part; window.__dds.miniature = !!platter?.root.visible; }
      status.mesh.position.y = presenting ? .275 : .17;
      const content = view && !open ? card(view, server, frame.local.mode === 'standin', at) : null; status.mesh.visible = !!content; status.enabled = !!ready; if (content) status.set(content);
      tuner.mesh.visible = open; if (open) tuner.set({ eyebrow: `Tune ${tuning + 1} of ${TUNE_KEYS.length} · ${spec.side === 'rules' ? 'the rules' : 'these glasses'}`, title: `${spec.label}: ${tune[key]} ${spec.unit}`, lines: [spec.turn], footer: `Default ${spec.def} ${spec.unit}`, tone: tune[key] === spec.def ? 'cream' : 'sun' });
      const show = (name: Button, on: boolean, text?: XrPanelContent) => { const button = buttons[name]; button.mesh.visible = button.enabled = on; if (on && text) button.set(text); };
      show('measure', !!ready && !open, { title: measuring ? 'Stop' : 'Measure my swat', tone: 'sun' }); show('gentle', !!ready && !open && !measuring && !view?.base.gentleForAll, { title: view?.base.gentle ? 'Gentle: on' : 'Gentle turn', tone: view?.base.gentle ? 'lime' : 'cream' });
      show('lesson', !!ready && !open && !measuring && !!view?.base.teach, { title: 'I know how', tone: 'cream' }); show('tune', !!ready && !open && !measuring, { title: 'Tune', tone: 'cream' });
      for (const name of ['prev', 'less', 'more', 'next', 'reset', 'done'] as const) show(name, open);
      // The row closes up round a button that is not offered.
      const row = ROW.filter(name => buttons[name].mesh.visible); row.forEach((name, index) => { buttons[name].mesh.position.x = (index - (row.length - 1) / 2) * .245; });
      // A pinch on a button, or with the table open, is not "go". The card is a button that does nothing, so that a pinch
      // aimed at it is never taken by the slack round the row beneath: it stays "go".
      busy = open || !!frame.hover && frame.hover !== status;
      const live = view?.phase === 'live'; sign.mesh.visible = !!live && view.stage !== 'over' && view.stage !== 'lesson';
      if (!view) return;
      if (!live) { stageName = ''; volley = false; if (held) { held = ''; banner.hide(); } return; }
      const plan = planOf(view.base);
      const { left, right } = frame.input.hands;
      const punchTip = frame.local.mode === 'standin' ? 'Tap Punch or press E' : left && right ? LESSON_SHORT.punch : left || right ? 'One hand · punch it away' : 'Pinch just as it arrives';
      sign.set({ eyebrow: `Spotless +${view.clean} · ${view.turnScores[view.base.wearer] ?? 0} points`, title: view.stage === 'cake' ? (left || right || frame.local.mode === 'standin' ? 'PUNCH IT!' : 'PINCH!') : String(Math.ceil(view.left / 1000)), footer: view.stage === 'cake' ? punchTip : STAGE_WORDS[view.stage], tone: view.stage === 'warm' ? 'lime' : view.stage === 'frenzy' ? 'sun' : 'coral', progress: view.stage === 'cake' ? 1 : view.left / (view.stage === 'charge' ? plan.charge : plan.frenzy) });
      // News for the wearer: each new stage, a volley or a new shift on its way.
      if (view.stage !== stageName) { const was = stageName; stageName = view.stage; const line = { lesson: null, warm: was === 'lesson' ? 'That’s it! Now for real' : null, frenzy: 'FRENZY! Everything flies now', charge: `${bigOf(view)}! Get ready`, cake: punchTip, over: null }[view.stage]; if (line) banner.show({ title: line, tone: view.stage === 'frenzy' ? 'sun' : view.stage === 'warm' ? 'lime' : 'coral' }, wall, 2400); }
      if (!!view.volleyAt !== volley) { volley = !!view.volleyAt; if (volley) banner.show({ title: 'VOLLEY! They all throw together', tone: 'coral' }, wall, 2600); }
      if (view.shiftAt !== shiftWas) { shiftWas = view.shiftAt; if (shiftWas) banner.show({ title: 'New chefs coming to the counter', tone: 'sky' }, wall, 2400); }
      // Held until it is dealt with: the two things that keep the wearer safe, then the lesson's step, then a burning chili.
      stage.group.updateWorldMatrix(true, false); stage.group.worldToLocal(spot.set(...frame.input.head.p));
      const step = view.stage === 'lesson' && view.lesson ? LESSON_STEPS[view.lesson[0]] : undefined, clock = now.serverNowMs();
      const want = Math.hypot(spot.x, spot.z) > ARENA.ring ? 'Back onto the spot!' : spot.y < view.stand - ARENA.low ? 'Not so low!' : step === 'punch' ? punchTip : step ? LESSON_SHORT[step] : view.fire > clock ? 'HOT! Fan your face with a hand' : view.stuck[0] > clock || view.stuck[1] > clock ? 'Jelly hand! It will not swat' : '';
      if (want !== held) { held = want; if (want) banner.hold({ title: want, tone: step ? 'lime' : 'coral' }); else banner.hide(); }
    },
    // The stamp is when the pose was read, on the server's clock: the rules judge every flight against the head at that instant.
    onPose(packed, pose, sampledAtMs, frame) {
      const play = pinch(pose, !!frame?.input.pressed, busy);
      const own = publish(play, sampledAtMs, play === pose ? packed : undefined), now = latest.current, view = now.publicView;
      if (!view || !frame) { before.left = before.right = null; return; }
      const wall = frame.nowMs, tune = view.base.tune;
      // Cream: the server owns it, but a wipe shows at once on this copy rather than a round trip later.
      if (frame.resumed || !own.worn) before.left = before.right = null;
      if (view.cream.length || cream.length) {
        const server = unpackBlobs(view.cream); cream = server.map(blob => { const mine = cream.find(item => item.id === blob.id); return mine ? { ...blob, left: Math.min(blob.left, mine.left) } : blob; });
        for (const side of ['left', 'right'] as const) { const palm = own.palms?.[side] ?? own.hands?.[side], at = own.worn && palm ? inHead(own, palm) : null; if (at && wipe(cream, before[side], at, frame.dtSeconds, tune.wipeFar / 100, tune.wipeSpeed) === 2 && wall - wipedAt > 140) { wipedAt = wall; sfx.play('wipe'); } before[side] = at; }
        // Nobody should stand there blind wondering what to do.
        if (view.phase === 'live' && view.stage !== 'lesson' && coverage(cream) > .3 && wall - wipedAt > 2500 && wall - hinted > 6000) { hinted = wall; banner.show({ title: 'Wipe it off: wave a hand', tone: 'cream' }, wall, 2200); }
      } else before.left = before.right = null;
      world.update({ view, clock: now.serverNowMs(), dt: frame.dtSeconds, pose: own, cream });
    },
    onReady: () => latest.current.onReady(), onError: error => latest.current.onError(error),
  });
  mounted.rig.add(stage.group); stage.group.add(world.stage, world.arena); world.eyes.wear(mounted.camera);
  // The card rides in the middle of the view, where a pinch means "go", with one row of buttons under it (each nine degrees
  // wide: a pinch wobbles). All of it is within about 11 degrees of straight ahead: see-through glasses show little more.
  const ui = mounted.ui, status = ui.button(.98, .3, { title: 'Duck Duck Splat' }, () => {}), tuner = ui.panel(.98, .3, {}), turn = (by: number) => () => { const key = TUNE_KEYS[tuning], tune = latest.current.publicView?.base.tune; if (key && tune) retune(key, tune[key] + by * TUNE_SPEC[key].step); };
  const buttons: Record<Button, ReturnType<typeof ui.button>> = {
    measure: ui.button(.235, .17, { title: 'Measure my swat', tone: 'sun' }, () => act('calibrate')), gentle: ui.button(.235, .17, { title: 'Gentle turn', tone: 'cream' }, () => act('gentle')),
    lesson: ui.button(.235, .17, { title: 'I know how', tone: 'cream' }, () => act('taught')), tune: ui.button(.235, .17, { title: 'Tune', tone: 'cream' }, () => { tuning = 0; }),
    prev: ui.button(.155, .17, { title: '‹', tone: 'sky' }, () => { tuning = (tuning + TUNE_KEYS.length - 1) % TUNE_KEYS.length; }), less: ui.button(.155, .17, { title: '−', tone: 'coral' }, turn(-1)), more: ui.button(.155, .17, { title: '+', tone: 'lime' }, turn(1)), next: ui.button(.155, .17, { title: '›', tone: 'sky' }, () => { tuning = (tuning + 1) % TUNE_KEYS.length; }),
    reset: ui.button(.155, .17, { title: 'Reset', tone: 'sun' }, () => retune('reset')), done: ui.button(.155, .17, { title: 'Done', tone: 'lime' }, () => { tuning = -1; }),
  };
  const places: Record<Button, [number, number]> = { measure: [-.3675, -.09], gentle: [-.1225, -.09], lesson: [.1225, -.09], tune: [.3675, -.09], prev: [-.4075, -.09], less: [-.2445, -.09], more: [-.0815, -.09], next: [.0815, -.09], reset: [.2445, -.09], done: [.4075, -.09] };
  status.mesh.position.set(0, .17, 0); tuner.mesh.position.set(0, .17, 0); tuner.mesh.visible = false; mounted.hud.group.add(status.mesh, tuner.mesh);
  for (const [name, [x, y]] of Object.entries(places) as [Button, [number, number]][]) { const { mesh } = buttons[name]; mesh.position.set(x, y, .01); mesh.visible = false; mounted.hud.group.add(mesh); }
  // The clock is a sign over the chefs, where the wearer is looking anyway, so nothing floats in front of the food.
  const sign = ui.panel(1.3, .56, { title: '50' }, { overlay: false }); sign.mesh.position.set(0, 2.72, -3.55); sign.mesh.visible = false; world.stage.add(sign.mesh);
  // The banner is the one thing read mid-turn, and see-through glasses show barely twenty degrees to either side: it rides its
  // own group, straight ahead of where the wearer faces, where the HUD waits for a thirty-degree turn before it follows.
  const banner = new XrBanner(ui.panel(.86, .15)), near = new Group(); let heading = 0; near.add(banner.panel.mesh); ui.root.add(near);
  events.decided = result => {
    const view = latest.current.publicView, tone = TONES[result.verdict]; if (!tone || !view || held && !result.l) return;
    const name = view.base.roster[result.verdict === 'creamed' ? result.on ?? -1 : result.by]?.name ?? '', word = VERDICT_WORDS[result.verdict][0], gadget = result.verdict === 'caught' ? GADGET_WORDS[result.kind as keyof typeof GADGET_WORDS] : null;
    // In the lesson the banner belongs to the step being taught: a try is answered with a word and the step's line comes back.
    if (result.l) { if (result.verdict === 'hit' || result.verdict === 'land') { held = ''; banner.show({ title: 'Splat! Try again', tone: 'coral' }, performance.now(), 900); } return; }
    if (result.verdict === 'shave' && result.wearer) { banner.show({ title: 'Three close shaves! +1 spotless', tone: 'lime' }, performance.now(), 1300); return; }
    banner.show({ title: gadget ? `${gadget[0]} ${gadget[1]}` : result.verdict === 'creamed' ? result.kind === 'bell' ? 'DING! The whole counter is creamed' : `${name} is creamed!` : result.wearer ? `${word} +${result.wearer}` : `${word} ${name}`.trim(), tone }, performance.now(), gadget ? 2800 : 1000);
  };
  const press = (down: boolean) => (event: Event) => { const code = (event as KeyboardEvent).code; if (code === 'KeyE' && down && !(event as KeyboardEvent).repeat) punch(); if (!/^Key[WASDRF]$/.test(code)) return; if (down) { keys.add(code); springing = false; } else { keys.delete(code); springing = true; } };
  scope.listen(window, 'keydown', press(true)); scope.listen(window, 'keyup', press(false)); scope.listen(window, 'blur', cancel);
  scope.listen(window, 'orientationchange', cancel);
  scope.listen(document, 'visibilitychange', () => { if (document.hidden) cancel(); });
  // QA scripts press the wearer's buttons by name: a stand-in has no ray steady enough to script against a moving HUD.
  // For QA scripts: a button's own handler, and where a button is on the view, so that a script can point the ray at it and pinch.
  if (window.__dds) { window.__dds.press = name => { const button = buttons[name as Button]; if (!button?.enabled) return false; button.onSelect(); return true; }; window.__dds.where = name => { const button = buttons[name as Button]; if (!button?.enabled) return null; const at = button.mesh.getWorldPosition(new Vector3()).project(mounted.camera); return [at.x, at.y]; }; }
  return Object.assign(mounted, { move });
}

/** Where the TV's camera stands: side-on from the wearer's right, so the wearer is on the left of the picture and the chefs face
 * them across the counter with the food flying between. It pulls back for a long row of chefs, turns to take in the hearth for
 * the big one. A replay is filmed from the side while the food is thrown and flies, and cuts in close as it lands on the wearer. */
function direct(camera: PerspectiveCamera, world: World, view: View | null, replay: 'wide' | 'close' | null, shot: { at: Vector3; look: Vector3; wall: number; cut: boolean | null }, wall: number, bow: boolean) {
  const head = world.avatar!.head, wide = Math.max(0, Math.min(1, ((view?.base.line.length ?? 3) - 3) / 3)), crowd = Math.min(1, world.chefs.crowd.length / 12), k = replay || shot.cut !== false ? 1 : 1 - Math.exp((shot.wall - wall) / 600);
  if (replay === 'wide') { AT.set(3.1, 1.75, -1.2); LOOK.set(0, 1.3, -1.5); }
  else if (replay) { AT.set(head.x * .5 + 1.15, head.y * .5 + .95, head.z - 1.9); LOOK.set(head.x, head.y - .05, head.z); }
  else if (view?.phase === 'live' && (view.stage === 'charge' || view.stage === 'cake')) { AT.set(5.6, 2.35, -.9); LOOK.set(0, 1.3, -2.2); }
  else if (bow) { AT.set(2.66 + Math.sin(wall / 2000) * .12, 1.75, -.44); LOOK.set(0, 1.16, -.08); }
  else if (view?.phase === 'finale' || view?.phase === 'done') { AT.set(4.6 + Math.sin(wall / 4000) * .5, 2.6, 1.6); LOOK.set(0, 1.2, -2.2); }
  // Far enough round and back that the chef nearest the camera, and their name, stay inside the picture.
  else { AT.set(4 + wide * .8 + crowd * .4 + Math.sin(wall / 2600) * .1, 2.1 + wide * .3 + crowd * .2, .8 + wide * .6 + crowd * .3); LOOK.set(.2 + wide * .1, 1.15, -1.3 - wide * .1 - crowd * .3); }
  shot.at.lerp(AT, k); shot.look.lerp(LOOK, k); shot.wall = wall; shot.cut = !!replay; camera.position.copy(shot.at); camera.lookAt(shot.look);
}
const AT = new Vector3(), LOOK = new Vector3();
function mountTv(canvas: HTMLCanvasElement, scope: ResourceScope, scene: Scene, world: World, sfx: XrSfx, latest: { current: Props }, track: PoseTrack, setReplaying: (on: boolean) => void) {
  const shot = { at: new Vector3(), look: new Vector3(), wall: 0, cut: null as boolean | null }, music = { at: 0, bar: 0 }; let mode: 'wide' | 'close' | null = null, playing: Clip | null = null, part = '', bow = false;
  const mirror = mountXrMirror(canvas, {
    signal: scope.signal, scene, fov: 50,
    view: { place: camera => direct(camera, world, latest.current.publicView, mode, shot, performance.now(), bow) },
    // The inset looks out through the wearer's eyes, cream and all.
    outside: { place(camera) { camera.position.copy(world.avatar!.eye); camera.quaternion.copy(world.avatar!.turn); } },
    frame(_nowMs, dt) {
      const now = latest.current, view = now.publicView, server = now.serverNowMs(), clock = server - SCREEN_DELAY_MS, pose = track.sample(server);
      mirror.show(pose, dt); mirror.avatar.visible = false; world.eyes.see(mirror.outside); if (!view) return;
      (scene.background as Color).set(KITCHEN_SKY[view.base.kitchen]);
      // The music is the TV's: the kitchen's own tune, faster with the turn, and the evening's theme under the show.
      bed(sfx, music, view.base.music ? bedFor(view.base.kitchen, view.phase, view.stage, view.left) : null);
      // The turn's best moment again, slowly, a breath into the recap; and in the finale the best of the whole evening, one after another.
      const since = server - view.phaseAt, at = showMoment(view, server);
      let clip: Clip | null = null, t = 0, speed: number = REPLAY.speed, slot = 0;
      if (view.phase === 'recap' && view.base.clip && since >= REPLAY.afterMs) { clip = view.base.clip; t = clip.t0 + (since - REPLAY.afterMs) * speed; if (t > clip.t1) clip = null; }
      else if (at?.part === 'clip') { clip = at.clip; slot = at.index + 1; speed = at.speed; t = at.time; }
      const stamp = at ? `${at.part}${'index' in at ? at.index : ''}` : ''; if (stamp !== part) { part = stamp; if (at?.part === 'clip') sfx.play('clip'); else if (at?.part === 'award') { sfx.play('award'); sfx.play('cheer', { gain: .6 }); } }
      if (clip !== playing) { playing = clip; world.reset(); setReplaying(!!clip); }
      mode = !clip ? null : ACROSS.has(clip.replay.verdict) || t < clip.replay.at - CUT_IN_MS ? 'wide' : 'close';
      // The show has no wearer of its own: between the clips the spot stands empty, and the picture is whole.
      const show = view.phase === 'finale' || view.phase === 'done'; mirror.inset = !show;
      // An award puts its winner on the spot in their own colour, arms up, and the camera moves in.
      const award = at?.part === 'award' ? at.award : null; bow = !!award;
      if (!clip) {
        const frame = award ? awardFrame(view, server, award.who) : { view, pose: show ? null : pose };
        world.update({ ...frame, clock, dt, cream: unpackBlobs(view.cream) });
        return;
      }
      const frame = clipFrame(view, clip, t, slot); world.update({ view: frame.view, clock: t, dt: dt * speed, pose: frame.pose, cream: frame.cream, replay: frame.replay });
    },
    onReady: () => latest.current.onReady(), onError: error => latest.current.onError(error),
  });
  // The game draws its own wearer; the foundation's stays out of every camera. The inset is first person: no avatar, but the visor.
  mirror.outside.layers.disable(XR_LAYERS.outside); mirror.outside.fov = 62; mirror.outside.near = .05; mirror.outside.updateProjectionMatrix(); world.eyes.wear(mirror.outside);
}

export default function SplatScene(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack(SCREEN_DELAY_MS)), [headset, setHeadset] = useState<DuckHeadset | null>(null), [replaying, setReplaying] = useState(false), [ui, setUi] = useState<PhoneUi | null>(null);
  latest.current = props;
  const view = props.publicView, role = props.viewRole === 'display' ? 'tv' : isHeadsetSeat(props.players.find(player => player.id === props.playerId) ?? {}) ? 'wearer' : 'phone';
  useEffect(() => {
    const pose = view?.pose ? unpackPose(view.pose) : null; if (view) track.current.push(view.poseAt, pose, performance.now());
    window.__dds = { ...window.__dds, view: view ?? null, id: props.playerId, head: pose?.head.p ?? null, now: props.serverNowMs, shotAt, ammo: AMMO, kinds: KINDS, chefAt: index => { const slot = view?.base.line.indexOf(index) ?? -1; return slot < 0 ? null : place(placeAngles(view!.base.line.length)[slot]).at; } };
  }, [view, props.roundId, props.signal, role]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(RECIPES), fail = (error: unknown) => { if (!scope.signal.aborted) latest.current.onError(error); };
    scene.background = new Color(KITCHEN_SKY.bakery);
    scope.defer(() => {
      sfx.dispose(); track.current.clear();
      delete window.__dds; delete window.__ddsHands;
    });
    void loadKit(scope, latest.current.publicView?.base.kitchen).then(kit => {
      if (scope.signal.aborted) return;
      const events = { decided(_result: Result) {} };
      const world = buildWorld(scope, scene, kit, { role, sfx, onResult: result => events.decided(result) });
      if (role === 'wearer') setHeadset(mountHeadset(canvas.current!, scope, scene, world, kit, sfx, latest, events));
      else if (role === 'tv') mountTv(canvas.current!, scope, scene, world, sfx, latest, track.current, setReplaying);
      else setUi(mountPhone(canvas.current!, scope, scene, world, kit, sfx, latest, track.current, events));
    }).catch(fail);
    return () => { setHeadset(null); setUi(null); scope.dispose(); };
  }, [props.roundId, props.signal, role]);
  const who = view && view.base.roster[view.base.wearer], standIn = useXrHeadset(headset)?.standIn, kitchen = view ? KITCHENS[view.base.kitchen].name : 'the kitchen';
  const retune = (key: TuneKey | 'reset', value = 0) => void props.sendAction({ type: 'tune', turn: view?.turn ?? 0, key, value }).catch(() => {});
  return <><canvas ref={canvas} data-role={role} data-phase={view?.phase} data-stage={view?.stage} data-turn={view?.turn} aria-label={role === 'wearer' ? `The wearer’s view of ${kitchen}` : role === 'tv' ? `The wearer dodging in ${kitchen}` : `Your chef’s view of the wearer in ${kitchen}`}/>
    {role === 'wearer' ? <XrHeadsetPanel headset={headset} title="Duck Duck Splat" controls={view?.base.gentle ? 'Tap or click to pinch. Hold Left or Right to dodge. Swipe to swat or wipe. Use A and D to lean and E to punch.' : 'Tap or click to pinch. Hold Left, Right or Duck to dodge. Swipe to swat or wipe. Use A and D to lean, F to duck and E to punch.'}>
      {standIn && headset && view?.phase === 'live' && <div className="dds-pad" role="group" aria-label="Move the stand-in">
        {MOVES.map(move => move === 'Duck' && view.base.gentle ? null : <button key={move} type="button" data-move={move}
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            headset.move(event.pointerId, move);
          }}
          onLostPointerCapture={event => headset.move(event.pointerId)}
          onPointerCancel={event => headset.move(event.pointerId)}
          onPointerUp={event => headset.move(event.pointerId)}
          onKeyDown={event => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); headset.move(-1, move); } }}
          onKeyUp={() => headset.move(-1)} onBlur={() => headset.move(-1)}>{move}</button>)}
      </div>}
      {standIn && (view?.phase === 'ready' || view?.phase === 'handoff') && <p className="dds-standin-hint"><span>Hold <b>A</b> / <b>D</b> to lean{!view.base.gentle && <> and <b>F</b> to duck</>}. <b>E</b> punches with both hands.</span><span>Hold {view.base.gentle ? 'Left or Right' : 'Left, Right or Duck'} to dodge. Tap Punch for the big one.</span> Sweep across food to swat and across cream to wipe. Tap to start or use what you catch.</p>}
      {view && <details className="dds-tunebox"><summary>Tune these glasses</summary><p>Every number that depends on real hands, heads and optics. The same table is inside the glasses under <b>Tune</b>, before a turn starts.</p><TunePanel values={view.base.tune} onChange={retune} onReset={() => retune('reset')}/></details>}
    </XrHeadsetPanel>
      : role === 'tv' ? <XrMirrorFrame label={who ? `${who.name} is in the glasses` : 'Duck Duck Splat'} insetLabel={who ? `Through ${who.name}’s eyes` : 'Through their eyes'} live={!!view?.pose} inset={view?.phase !== 'finale' && view?.phase !== 'done'}>{view && <TvHud view={view} nowMs={props.serverNowMs() - SCREEN_DELAY_MS} replaying={replaying}/>}</XrMirrorFrame>
      : view && ui && <PhoneChrome props={props} ui={ui}/>}</>;
}
