/**
 * A phone. At the counter it looks over its own chef's shoulder at the wearer: drag to aim (a ring shows what the item
 * covers and a dotted arc how it flies), let go to throw. In the kitchen it looks out over the counter and sends food onto
 * the pass. Swatted back, the food comes at this chef and the screen is creamed until it is rubbed clean. When the big one
 * charges every tap pumps it. Counters in held input, never actions: a keen thumb would run out of those.
 */
import { useState, useSyncExternalStore } from 'react';
import { xrQuality } from '../../../party-xr/src/quality';
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Points, PointsMaterial, RingGeometry, Vector3, type Scene } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ArcadeButton, StatusNotice, type SceneViewProps } from '../../../party-ui/src/index';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { XR_LAYERS, type PoseTrack, type XrSfx } from '../../../party-xr/src/client';
import { extents, shotAt } from './flight';
import { Art } from './art';
import { CakeMeter, clipLine, Food, STAGE_WORDS, Standings, TallyLine, VERDICT_WORDS } from './hud';
import { AMMO, AWARDS, FLAG, KINDS, KITCHENS, KT, STARS, SWING_MS, TH, aimPoint, clampAim, fanOf, place, placeAngles, planOf, readyCountdown, reloadScale, standings, unpackCards, winnerLine, type Action, type Kind, type PhoneInput, type Place, type Result, type Settings, type TuneKey, type View } from './model';
import { awardFrame, clipFrame, playhead, showMoment } from './replay';
import { framePhoto } from './photo';
import { cameraClips, SplatCamButton, SplatCamPanel, type SplatCam } from './splat-cam';
import { staffPlace } from './render/chefs';
import { CREAM, SPLAT_TINT, type Kit } from './render/kit';
import type { World } from './render/world';
import { TunePanel } from './tune';

type Props = SceneViewProps<Settings, View, null>;
const DELAY_MS = 100, DOTS = 14, GRID = 8;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)');
const titleArt = <Art/>;

/** Follow a throw from the side, then cut to the reaction. A return trip needs the whole counter. */
function highlight(moment: Extract<ReturnType<typeof showMoment>, { part: 'clip' }>, still: boolean) {
  const { clip, index } = moment, { at, verdict } = clip.replay, time = still ? at - 50 : moment.time;
  const wide = time < at - 550 || verdict === 'back' || verdict === 'creamed' || verdict === 'punch';
  return { clip, index, time, angle: wide ? 1 : 0 };
}

export type PhoneUi = { cam: SplatCam; subscribe(listener: () => void): () => void; state(): { toast: { key: number; text: string; tone: string } | null }; swap(): void; order(card: number): void };

export function mountPhone(canvas: HTMLCanvasElement, scope: ResourceScope, scene: Scene, world: World, kit: Kit, sfx: XrSfx, latest: { current: Props }, track: PoseTrack, events: { decided(result: Result): void }): PhoneUi {
  const camera = new PerspectiveCamera(46, 1, .05, 60); camera.layers.enable(XR_LAYERS.backdrop); camera.layers.enable(XR_LAYERS.outside); scene.add(camera); scope.defer(() => camera.removeFromParent());
  // The ring and the dotted arc while a finger is down.
  const over = { depthTest: false, depthWrite: false, fog: false, toneMapped: false }, reticle = new Mesh(scope.own(new RingGeometry(1, 1.24, 40)), scope.own(new MeshBasicMaterial({ ...over, color: CREAM }))), places = new Float32Array(DOTS * 3), path = scope.own(new BufferGeometry());
  path.setAttribute('position', new BufferAttribute(places, 3)); const dots = new Points(path, scope.own(new PointsMaterial({ ...over, size: .07, map: kit.dot, alphaTest: .5, color: CREAM, sizeAttenuation: true }))); dots.frustumCulled = false;
  reticle.renderOrder = 600; dots.renderOrder = 590; reticle.visible = dots.visible = false; world.stage.add(reticle, dots);
  // Cream on this screen: a 2D sheet over the 3D view that a finger rubs holes in.
  const smear = document.createElement('canvas'), paint = smear.getContext('2d')!; smear.className = 'dds-smear'; smear.hidden = true; canvas.after(smear); scope.defer(() => smear.remove());
  const cam: SplatCam = { playback: null, slider: null, save: false };
  let lastTime = -1, lastClip = -1, lastWinner = -1, lastTurn = -1, pending = 0;
  const listeners = new Set<() => void>(), held: PhoneInput = { k: 'p', n: 0, f: [0, 1.6], m: 0, w: 0, s: 0, o: 0, c: 0 }, rubbed = new Set<number>(), spot = new Vector3(), dir = new Vector3(), look = new Vector3(), eye = new Vector3();
  let ui: ReturnType<PhoneUi['state']> = { toast: null }, aim: [number, number] | null = null, finger: { id: number; lift: number } | null = null, volleyAt = -1e9, toasts = 0, rubbing = false, stars = 0, golden = false, cut = true;
  let can = { from: null as Place | null, kind: 'pie' as Kind, reach: { stand: 1.6, wide: .7, bob: .1, gentle: false }, special: false, full: false, throwing: false, ready: false, creamed: false, charging: false, volley: false, counter: false, me: -1, ms: 1350 };
  // QA scripts ask where on this screen an aim lands, so they can drag to it as a thumb would.
  if (window.__dds) window.__dds.screenOf = (u, v) => { if (!can.from) return null; const to = aimPoint(can.from, u, v), box = canvas.getBoundingClientRect(); spot.set(to[0], to[1], to[2]).project(camera); return [box.left + (spot.x + 1) / 2 * box.width, box.top + (1 - spot.y) / 2 * box.height]; };
  const say = (text: string, tone = CREAM) => { ui = { toast: { key: ++toasts, text, tone } }; for (const listener of listeners) listener(); };
  const send = () => latest.current.setInput(aim ? { ...held, a: aim } : { ...held });
  /** Where a touch points on the upright plane through the wearer's spot that faces this chef: across (the chef's right) and up. */
  const aimAt = (event: PointerEvent, lift: number): [number, number] | null => {
    const from = can.from, box = canvas.getBoundingClientRect(); if (!from) return null;
    spot.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - lift - box.top) / box.height * 2, .5).unproject(camera); dir.copy(spot).sub(camera.position).normalize();
    const nx = from.at[0], nz = from.at[2], facing = dir.x * nx + dir.z * nz; if (facing > -1e-4) return null;
    const t = -(camera.position.x * nx + camera.position.z * nz) / facing; spot.copy(camera.position).addScaledVector(dir, t);
    return clampAim(can.kind, spot.x * from.right[0] + spot.z * from.right[2], spot.y, can.reach, can.special);
  };
  scope.listen(canvas, 'pointerdown', raw => {
    const event = raw as PointerEvent;
    if (event.button !== 0 || !can.charging && (!can.throwing || can.creamed || finger)) return;
    canvas.setPointerCapture?.(event.pointerId);
    if (can.charging) { held.m++; send(); sfx.play('pump', { gain: .9 }); return; }
    finger = { id: event.pointerId, lift: event.pointerType === 'touch' ? 44 : 0 }; aim = aimAt(event, finger.lift); send();
  });
  scope.listen(canvas, 'pointermove', raw => { const event = raw as PointerEvent; if (finger?.id !== event.pointerId) return; aim = aimAt(event, finger.lift) ?? aim; send(); });
  const lift = (raw: Event) => {
    const event = raw as PointerEvent; if (finger?.id !== event.pointerId) return;
    const final = event.type === 'pointerup' ? aimAt(event, finger.lift) ?? aim : null; finger = null; aim = null;
    if (final) {
      if (can.volley) say('Keep holding until GO!', '#ff5748');
      else if (can.full) say('Air full · wait a beat');
      else if (can.ready && !pending) { held.n++; held.f = final; pending = performance.now() + 1500; }
      else if (!pending && performance.now() - volleyAt > 1500) say('Still reloading');
    }
    send();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) scope.listen(canvas, type, lift);
  const cancel = () => { rubbing = false; if (finger) { finger = null; aim = null; send(); } };
  scope.listen(window, 'blur', cancel); scope.listen(window, 'orientationchange', cancel);
  scope.listen(document, 'visibilitychange', () => { if (document.hidden) cancel(); });
  // Rubbing: each stroke clears a hole, and once most of the sheet has been touched the wipe counts.
  const rub = (raw: Event) => {
    const event = raw as PointerEvent, box = smear.getBoundingClientRect(), x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
    if (event.type === 'pointerdown') { rubbing = true; smear.setPointerCapture?.(event.pointerId); } else if (event.type !== 'pointermove') rubbing = false;
    if (!rubbing || x < 0 || x > 1 || y < 0 || y > 1) return;
    paint.globalCompositeOperation = 'destination-out'; paint.beginPath(); paint.arc(x * smear.width, y * smear.height, smear.width * .13, 0, Math.PI * 2); paint.fill();
    const before = rubbed.size; for (const [ox, oy] of [[0, 0], [-.07, 0], [.07, 0], [0, -.05], [0, .05]]) rubbed.add(Math.max(0, Math.min(GRID - 1, Math.floor((x + ox) * GRID))) + GRID * Math.max(0, Math.min(GRID - 1, Math.floor((y + oy) * GRID))));
    if (rubbed.size !== before && rubbed.size % 6 === 0) sfx.play('wipe');
    if (before < GRID * GRID * .55 && rubbed.size >= GRID * GRID * .55) { held.w++; send(); }
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) scope.listen(smear, type, rub);
  const cover = () => {
    const box = canvas.getBoundingClientRect(); smear.width = Math.max(1, Math.round(box.width / 2)); smear.height = Math.max(1, Math.round(box.height / 2)); rubbed.clear();
    paint.globalCompositeOperation = 'source-over'; paint.fillStyle = CREAM; paint.fillRect(0, 0, smear.width, smear.height);
    for (let i = 0; i < 26; i++) { paint.fillStyle = i % 3 ? '#ffffff' : '#f3e2c4'; paint.beginPath(); paint.ellipse((i * 97 % 100) / 100 * smear.width, (i * 61 % 100) / 100 * smear.height, smear.width * (.08 + (i % 5) * .03), smear.width * (.05 + (i % 4) * .025), i, 0, Math.PI * 2); paint.fill(); }
  };
  events.decided = result => {
    if (result.l) return;
    const mine = result.by === can.me, word = VERDICT_WORDS[result.verdict];
    if (result.verdict === 'creamed' && (result.on === can.me || result.kind === 'bell' && can.counter)) { say('SPLAT! Rub your screen clean', '#ff5748'); sfx.play('splat'); }
    else if (result.verdict === 'punch') say('They punched it back!', word[1]);
    else if (result.verdict === 'land') {
      const pumped = latest.current.publicView?.kt[can.me * KT.size + KT.pumps];
      say(pumped ? `BURIED! +${result.thrower}` : 'BURIED!', word[1]); sfx.play('splat');
    }
    else if (result.o === can.me) { say(`Your order landed! +1`, '#ffd24a'); sfx.play('assist'); }
    else if (mine && result.thrower > 0) { say(`${word[0]} +${result.thrower}`, word[1]); if (result.verdict !== 'burn') sfx.play('splat'); }
    else if (mine && (result.verdict === 'back' || result.verdict === 'pop')) say(result.verdict === 'back' ? 'Sent back at you!' : 'Popped', word[1]);
    else if (mine && (result.verdict === 'shave' || result.verdict === 'dodge')) say(result.verdict === 'shave' ? 'So close!' : 'Dodged', word[1]);
    else if (mine && result.verdict === 'wide' && (!result.s || result.s === result.id)) say('Wide', word[1]);
  };
  const quality = xrQuality(), reduced = reduceMotion();
  mountThreeScene(canvas, {
    signal: scope.signal, scene, camera, quality,
    render(renderer, scene, camera) {
      if (cam.save && cam.playback) {
        cam.save = false;
        // Draw the same instant at photo resolution without changing the layout or retaining a second WebGL context.
        const ratio = renderer.getPixelRatio(), scale = (quality === 'low' ? 960 : 1440) / Math.max(canvas.width, canvas.height);
        if (scale > 1) renderer.setPixelRatio(ratio * scale);
        try {
          renderer.render(scene, camera);
          const link = document.createElement('a');
          link.download = 'duck-duck-splat.jpg';
          link.href = canvas.toDataURL('image/jpeg', .95);
          link.click();
        } finally { if (scale > 1) renderer.setPixelRatio(ratio); }
        if (scale <= 1) return;
      }
      renderer.render(scene, camera);
    },
    // A tall phone sees the wearer head to toe over the counter; a wide one needs less.
    resize(aspect) { camera.aspect = aspect; camera.fov = aspect < 1 ? 46 : 34; camera.updateProjectionMatrix(); },
    frame(_nowMs, dt) {
      const now = latest.current, view = now.publicView; if (!view) return;
      const server = now.serverNowMs(), clock = server - DELAY_MS, wall = performance.now(), { roster, line, throwers, tune, kitchen } = view.base, me = roster.findIndex(person => person.id === now.playerId), slot = line.indexOf(me), row = view.th[me] ?? [], live = view.phase === 'live', warm = KITCHENS[kitchen].warm;
      // Preparation does not accept input. Publish fresh counters once the round is playing, including after a reload.
      if (lastTurn !== view.turn) { pending = 0; send(); cut = true; lastTurn = view.turn; lastWinner = -1; }
      // A local photo always has priority. The instant the user closes it, follow the room again.
      const moment = showMoment(view, server), playback = cam.playback, local = playback && cameraClips(view, playback)[playback.index];
      if (playback && !local) { cam.playback = null; cam.save = false; }
      const shot = playback && local ? { clip: local, index: playback.index, angle: playback.angle, time: playhead(local, playback, wall) }
        : moment?.part === 'clip' ? highlight(moment, reduced.matches) : null;
      if (shot || moment) {
        can.throwing = can.charging = false;
        if (finger || aim) cancel();
        reticle.visible = dots.visible = false;
        smear.hidden = true;
      }
      if (shot) {
        const { clip, index, angle, time } = shot, jump = lastClip !== index || time < lastTime || time - lastTime > 200;
        if (jump) world.reset();
        if (jump || time !== lastTime) world.update({ ...clipFrame(view, clip, time, index), clock: time, dt: jump ? 1 : (time - lastTime) * .001 });
        if (local && cam.slider) cam.slider.value = String(Math.round(time - clip.t0));
        lastTime = time; lastClip = index; lastWinner = -1;
        framePhoto(camera, world.avatar!.head, angle, clip.replay.kind === 'cake');
        return;
      }
      if (lastClip >= 0) { camera.fov = camera.aspect < 1 ? 46 : 34; camera.updateProjectionMatrix(); cut = true; lastClip = -1; }
      cam.save = false;
      if (moment) {
        const winner = moment.part === 'award' ? moment.award.who : -1;
        if (winner >= 0) {
          if (winner !== lastWinner || !reduced.matches) world.update({ ...awardFrame(view, server, winner), clock, dt: winner !== lastWinner ? 1 : dt, cream: [] });
          // The winner faces +X. Give both raised hands room on a tall phone.
          const back = camera.aspect < 1 ? Math.max(2.6, 1.7 / camera.aspect) : 3.35;
          camera.position.set(back, 1.58, -.16 * back); camera.lookAt(0, 1.3, 0);
        } else {
          world.update({ view, clock, dt, pose: null, cream: [] });
          camera.position.set(4.6, 2.6, 1.6); camera.lookAt(0, 1.2, -2.2);
        }
        lastWinner = winner; cut = true;
        return;
      }
      const from = slot >= 0 ? place(placeAngles(line.length)[slot]) : null, creamed = live && row[TH.creamedAt] > 0 && clock >= row[TH.creamedAt], throwing = !!from && live && (view.stage === 'warm' || view.stage === 'frenzy'), kind = view.volleyAt ? warm : KINDS[row[TH.kind]] ?? warm, flags = row[TH.flags] ?? 0;
      if (view.volleyAt) volleyAt = wall;
      can = { from, kind, reach: { stand: view.stand, wide: tune.aimWide / 100, bob: tune.bob / 100, gentle: view.base.gentle }, special: !!(flags & FLAG.special) && !view.volleyAt, full: !!(flags & FLAG.full), throwing, ready: throwing && !creamed && server >= row[TH.readyAt], creamed, charging: throwers.includes(me) && live && view.stage === 'charge', volley: !!view.volleyAt, counter: slot >= 0, me, ms: (view.volleyAt ? 1.15 : AMMO[kind].flight) * 10 * tune.pace * (view.base.gentle ? 1.25 : 1) };
      if ((creamed || !throwing) && (aim || finger)) { aim = null; finger = null; send(); }
      if (creamed === smear.hidden) { smear.hidden = !creamed; if (creamed) cover(); }
      // A release can be refused even when the air looked clear. Only sound a throw on confirmation.
      if (pending && view.kt[me * KT.size + KT.n] === held.n) {
        pending = 0;
        if (!(flags & FLAG.refused)) sfx.play('throw');
        else if (flags & FLAG.crowded) say('Air full · try again');
        else if (throwing && !creamed) say('Hold on · try again');
      }
      if (!throwing || wall >= pending) pending = 0;
      // A special earned and a golden item dealt are worth a fanfare of their own.
      const earned = view.kt[me * KT.size + KT.stars] ?? 0; if (earned >= STARS && stars < STARS && throwing && !view.base.gentle) { sfx.play('special'); say(flags & FLAG.saved ? 'Triple saved for later!' : 'SPECIAL! Three at once', '#ffd24a'); } stars = earned;
      const gold = throwing && !!(flags & FLAG.gold); if (gold && !golden) { sfx.play('gold'); say('GOLDEN! Two extra if it lands', '#ffe27a'); } golden = gold;
      // Over your own chef's right shoulder at the counter; from behind your own place in the kitchen; otherwise (the wearer's own
      // phone, a skipped seat) from between the chefs. The camera glides when the shift moves you and cuts when the turn changes.
      const staff = world.chefs.crowd.indexOf(me), back = camera.aspect < 1 ? 2.25 : 1.7;
      if (from) { const r = Math.hypot(from.at[0], from.at[2]), k = 1 + back / r; eye.set(from.at[0] * k + from.right[0] * .42, 2.2, from.at[2] * k + from.right[2] * .42); look.set(0, 1.2, 0); }
      // Between the chef hats and the lantern tassels (2.83 m). Keep the wearer clear on both staff rows.
      else if (staff >= 0) { const at = staffPlace(staff), r = Math.hypot(at.x, at.z), k = 1 + 1.25 / r; eye.set(at.x * k, 2.64, at.z * k); look.set(0, 1.13, 0); }
      else { eye.set(.5, 1.75, -2.9); look.set(0, 1.15, 0); }
      if (cut) camera.position.copy(eye); else camera.position.lerp(eye, 1 - Math.exp(-dt / .25)); cut = false; camera.lookAt(look);
      world.update({ view, clock, dt, pose: track.sample(server), cream: [] });
      reticle.visible = dots.visible = !!aim && !!from;
      if (aim && from) {
        const to = aimPoint(from, aim[0], aim[1]), [rx, ry] = extents({ kind }), fan = can.special ? fanOf(kind) : { u: 0, v: 0 }, pulse = 1 + Math.sin(wall / 110) * .06, shot = { id: 0, kind, by: me, t0: 0, from: from.hand, to, ms: can.ms };
        reticle.position.set(to[0], to[1], to[2]); reticle.quaternion.copy(camera.quaternion); reticle.scale.set((rx + fan.u) * pulse, (ry + fan.v) * pulse, 1); reticle.material.color.set(can.ready || can.volley ? SPLAT_TINT[kind] : '#7f88b8');
        for (let i = 0; i < DOTS; i++) places.set(shotAt(shot, shot.ms * (i + 1 + (wall / 400) % 1) / (DOTS + 1)), i * 3);
        path.attributes.position.needsUpdate = true;
      }
    },
    minFrameIntervalMs() {
      const view = latest.current.publicView;
      if (view && (view.turn !== lastTurn || cam.playback)) return 0;
      if (view?.phase === 'finale' && !reduced.matches && (lastClip >= 0 || lastWinner >= 0)) return 33;
      return view?.phase === 'live' && view.base.throwers.includes(can.me) ? 0 : 80;
    },
    onReady: () => latest.current.onReady(), onError: error => latest.current.onError(error),
  });
  return {
    cam,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; }, state: () => ui,
    swap() { held.s++; send(); sfx.play('swap'); },
    order(card) { held.o++; held.c = card as 0 | 1 | 2; send(); sfx.play('order'); },
  };
}

/** The phone's DOM over its 3D view: what is loaded, the clock, the calls of the turn, and a card whenever nobody is throwing. */
export function PhoneChrome({ props, ui }: { props: Props; ui: PhoneUi }) {
  const [watching, setWatching] = useState<number | null>(null);
  const view = props.publicView!, { toast } = useSyncExternalStore(ui.subscribe, ui.state), server = props.serverNowMs(), { roster, wearer, line, next, throwers, kitchen, tune } = view.base, place = KITCHENS[kitchen];
  const me = roster.findIndex(person => person.id === props.playerId), mine = roster[me], who = roster[wearer], row = view.th[me] ?? [], kt = view.kt.slice(me * KT.size, me * KT.size + KT.size), counter = line.includes(me), throwing = throwers.includes(me), wearing = me === wearer, live = view.phase === 'live';
  const moment = showMoment(view, server), presenting = moment && moment.part !== 'scores';
  if (ui.cam.playback?.phaseAt === watching && cameraClips(view, ui.cam.playback).length) {
    return <SplatCamPanel view={view} cam={ui.cam} inShow={!!presenting} close={() => { ui.cam.playback = null; ui.cam.save = false; setWatching(null); }}/>;
  }
  const replay = <SplatCamButton view={view} open={() => {
    const shot = moment?.part === 'clip' ? highlight(moment, reduceMotion().matches) : null;
    ui.cam.playback = { phaseAt: view.phaseAt, recap: view.base.clip ?? undefined, index: shot?.index ?? 0, angle: shot?.angle ?? 0,
      offset: shot ? shot.time - shot.clip.t0 : 0, playingAt: shot ? null : performance.now() };
    setWatching(view.phaseAt);
  }}/>;
  if (presenting) {
    const show = view.base.show!, award = moment.part === 'award' ? moment.award : null;
    const label = moment.part === 'title' ? 'Duck Duck Splat' : moment.part === 'clip' ? `Replay ${moment.index + 1} of ${show.clips.length}` : `Award ${moment.index + 1} of ${show.awards.length}`;
    return <div className="dds-phone" data-phase={view.phase} data-stage={view.stage} data-show={moment.part}>
      <header className="dds-show-bar"><b>{label}</b>{replay}</header>
      <section className="dds-highlight" data-index={'index' in moment ? moment.index : undefined} data-me={award?.who === me} aria-live="polite" aria-atomic="true">
        {moment.part === 'title' && <>{titleArt}<h1>The night’s best splats</h1></>}
        {moment.part === 'clip' && <p>{clipLine(view, moment.clip)}</p>}
        {award && <><h1>{AWARDS[award.id].title}</h1>
          <p><bdi>{roster[award.who].name}</bdi>{award.who === me && <strong>You!</strong>}</p>
          <small>{AWARDS[award.id].line(award.count)}</small></>}
      </section>
      {!props.connected && <StatusNotice tone="error">Reconnecting…</StatusNotice>}
    </div>;
  }
  const act = (type: Exclude<Action['type'], 'tune'>) => void props.sendAction({ type, turn: view.turn }).catch(() => {}), retune = (key: TuneKey | 'reset', value = 0) => void props.sendAction({ type: 'tune', turn: view.turn, key, value }).catch(() => {}), after = roster[view.nextWearer ?? -1];
  const kind = view.volleyAt ? place.warm : KINDS[row[TH.kind]] ?? place.warm, coming = KINDS[row[TH.next]] ?? place.warm, flags = row[TH.flags] ?? 0, creamed = live && row[TH.creamedAt] > 0 && server - DELAY_MS >= row[TH.creamedAt], plan = planOf(view.base);
  const reload = plan.reload[view.stage === 'warm' ? 0 : 1] * reloadScale(line.length) * (view.base.gentle ? 1.3 : 1) + SWING_MS, wait = Math.max(0, row[TH.readyAt] - server), volley = view.volleyAt ? Math.max(1, Math.ceil((view.volleyAt - server) / 1000)) : 0, shift = view.shiftAt > server ? Math.max(1, Math.ceil((view.shiftAt - server) / 1000)) : 0;
  const stage = live && throwing ? view.stage : null, flying = stage === 'warm' || stage === 'frenzy', cards = unpackCards(kt[KT.cards] ?? 0), ordered = KINDS[(kt[KT.order] ?? 0) - 1], has = kt[KT.with] ?? -1, ordersFrom = roster[row[TH.from] ?? -1];
  const full = !volley && !!(flags & FLAG.full), saved = !volley && !!(flags & FLAG.saved);
  const skip = view.skipAt > 0 && (wearing || server >= view.skipAt) && <ArcadeButton tone="ghost" onClick={() => act('skip')}>{wearing ? 'Skip my turn' : `Skip ${who?.name ?? 'them'}`}</ArcadeButton>;
  const award = view.base.show?.awards.filter(item => item.who === me) ?? [];
  const scores = moment?.part === 'scores' || view.phase === 'done' ? standings(roster, view.scores) : null;
  return <div className="dds-phone" data-phase={view.phase} data-stage={view.stage} data-show={moment?.part} data-creamed={creamed} data-seat={wearing ? 'wearer' : counter ? 'counter' : throwing ? 'kitchen' : 'watching'}>
    <header className="dds-bar">
      <span><b style={{ background: mine?.color }}/>{mine?.name ?? 'Watching'}</span>
      {(live || view.phase === 'paused') && view.stage !== 'over' && <em data-stage={view.stage}>{STAGE_WORDS[view.stage]}{view.stage !== 'cake' && view.stage !== 'lesson' && <output className="kp-numeral">{Math.ceil(view.left / 1000)}</output>}</em>}
      <strong className="kp-numeral">{view.scores[me] ?? 0}<small> pts</small></strong>
    </header>
    {!moment && toast && <p key={toast.key} className="dds-toast" style={{ color: toast.tone, borderColor: toast.tone }}>{toast.text}</p>}
    {flying && counter && creamed && <p className="dds-call" data-tone="coral"><b>SPLAT!</b> {who?.name ?? 'They'} got you back. Rub your screen clean!</p>}
    {flying && counter && !creamed && volley > 0 && <p className="dds-call" data-tone="coral"><b>VOLLEY!</b> Hold your aim… <output className="kp-numeral">{volley}</output></p>}
    {flying && !creamed && !volley && shift > 0 && (counter ? !next.includes(me) : next.includes(me)) && <p className="dds-call" data-tone="sky"><b>SHIFT CHANGE</b> {counter ? 'Back to the kitchen' : 'You take the counter'} in <output className="kp-numeral">{shift}</output></p>}
    {flying && counter && !creamed && <footer className="dds-tray" data-gold={!!(flags & FLAG.gold)} data-special={!!(flags & FLAG.special)}>
      <p><Food kind={kind} gold={!!(flags & FLAG.gold)}/><b>{flags & FLAG.special && !volley ? 'Special: 3 × ' : flags & FLAG.gold ? 'Golden ' : ''}{AMMO[kind].label}</b><span>{volley ? 'Everyone throws together on GO' : saved ? 'Triple saved until there’s room' : ordersFrom ? `${ordersFrom.name} ordered it: they share the splat` : AMMO[kind].move}</span></p>
      <div className="dds-reload" data-ready={wait <= 0 && !full}><i style={{ width: `${full ? 0 : (1 - Math.min(1, wait / reload)) * 100}%` }}/><span>{volley ? 'Hold your aim until GO' : wait > 0 ? 'Reloading…' : full ? 'Air full · wait a beat' : 'Drag to aim · let go to throw'}</span></div>
      <div className="dds-next">{!!(flags & FLAG.swap) && !volley && <button type="button" onClick={ui.swap} disabled={!!row[TH.fireAt]}><Food kind={coming} gold={!!(flags & FLAG.nextGold)}/>{kind !== coming ? `Swap for ${AMMO[coming].label}` : flags & FLAG.nextGold ? 'Swap for gold' : flags & FLAG.gold ? 'Save the gold' : 'Swap orders'}</button>}
        <span className="dds-stars" role="img" aria-label={`${kt[KT.stars] ?? 0} of ${STARS} splats toward a special`}>{Array.from({ length: STARS }, (_, i) => <i key={i} data-on={i < (kt[KT.stars] ?? 0)}/>)}</span></div>
    </footer>}
    {flying && !counter && <footer className="dds-pass">
      <p><b>You run the kitchen this shift.</b> {ordered ? has === -2 ? <>Your {AMMO[ordered].label.toLowerCase()} is in the air!</> : has >= 0 ? <><strong style={{ color: roster[has]?.color }}>{roster[has]?.name}</strong> has your {AMMO[ordered].label.toLowerCase()}.</> : <>Your {AMMO[ordered].label.toLowerCase()} is on the pass. Tap to change it.</> : 'Send food out: you score when it lands.'}</p>
      <div className="dds-cards">{cards.map((card, index) => <button key={`${card}${index}`} type="button" onClick={() => ui.order(index)}><Food kind={card}/><b>{AMMO[card].label}</b><span>{AMMO[card].tell}</span></button>)}</div>
    </footer>}
    {stage === 'lesson' && <section className="dds-card dds-card-low"><p className="kp-eyebrow">First time in the glasses</p><h1>{who?.name} is learning the ropes</h1><p>Hold fire. Throwing starts in a moment.</p></section>}
    {stage === 'charge' && <div className="dds-call dds-pump" data-tone="pink"><b>{place.big.toUpperCase()}</b><span>Tap! Tap! Tap! Everybody charges it.</span><CakeMeter view={view}/><small>{kt[KT.pumps] === 1 ? '1 tap' : `${kt[KT.pumps] ?? 0} taps`} from you</small></div>}
    {stage === 'cake' && <p className="dds-call" data-tone="pink"><b>There it goes!</b> {view.cake[1]} {place.tier} at {who?.name ?? 'them'}</p>}
    {live && wearing && <section className="dds-card"><p className="kp-eyebrow">Your turn</p><h1>You are in the glasses</h1><p>Put this phone down. {view.base.gentle ? 'Sitting is fine. Lean, swat and wipe.' : 'Lean, duck, swat and wipe.'}</p></section>}
    {live && !wearing && !throwing && <section className="dds-card dds-card-low"><p className="kp-eyebrow">Watching</p><h1>{who?.name} is dodging</h1></section>}
    {view.phase === 'handoff' && <section className="dds-card"><p className="kp-eyebrow">Next in the glasses · {place.name}</p><h1>{wearing ? 'You’re up!' : `${who?.name ?? 'Somebody'} is up`}</h1>
      <p>{wearing ? view.base.gentle ? 'Sit or stand with room for both hands. Put on the glasses.' : 'Put the glasses on and stand where you can swing both arms without touching anything.' : counter ? 'You are at the counter this turn. Your phone throws.' : 'You start in the kitchen. Send food to the counter and share the points when it lands.'}</p>{skip}</section>}
    {view.phase === 'ready' && <section className={wearing ? 'dds-card' : 'dds-card dds-card-low'}><p className="kp-eyebrow">{wearing ? `Glasses on · ${place.name}` : `${who?.name ?? 'They'} is ready`}{readyCountdown(view, server)}</p>
      <h1>{view.calib ? view.calib[2] ? view.calib[2] > 0 ? `Swat set to ${(view.calib[2] / 1000).toFixed(2)} m/s` : 'Too few swats: nothing changed' : `Swat the pies: ${view.calib[0]} of ${view.calib[1]}` : wearing ? 'Pinch to start' : counter ? 'Get ready to throw' : 'Get ready to cook'}</h1>
      <p>{wearing ? 'Or start from here if the pinch is not picked up.' : counter ? 'Drag on the picture to aim and release to throw.' : 'Tap a dish to send it to the counter. You share the points when it lands.'}</p>
      {wearing && <div className="dds-own">
        <ArcadeButton tone="lime" onClick={() => act('start')} disabled={!!view.calib && !view.calib[2]}>Start my turn</ArcadeButton>
        <ArcadeButton tone="ghost" onClick={() => act('calibrate')}>{view.calib && !view.calib[2] ? 'Stop measuring' : 'Measure my swat'}</ArcadeButton>
        <ArcadeButton tone="ghost" onClick={() => act('gentle')} disabled={view.base.gentleForAll} aria-pressed={view.base.gentle}>{view.base.gentleForAll ? 'Gentle turns for everyone' : view.base.gentle ? 'Gentle turn: on' : 'Gentle or seated turn'}</ArcadeButton>
        {(view.base.teach || view.turn > 0) && <ArcadeButton tone="ghost" onClick={() => act('taught')} aria-pressed={!view.base.teach}>{view.base.teach ? 'Skip the lesson' : 'Give me the lesson'}</ArcadeButton>}
        <details className="dds-tunebox"><summary>Tune these glasses</summary><TunePanel values={tune} onChange={retune} onReset={() => retune('reset')}/></details>
      </div>}
      {skip}</section>}
    {view.phase === 'paused' && <section className="dds-card"><p className="kp-eyebrow">Paused</p><h1>Glasses off</h1><p>The clock is stopped until they are back on.</p></section>}
    {view.phase === 'recap' && <section className="dds-card dds-card-low"><p className="kp-eyebrow">Time!</p><h1>{who?.name} scored {view.turnScores[wearer]}</h1><TallyLine view={view}/><p>{throwing ? `You scored ${view.turnScores[me] ?? 0} this turn. ` : ''}{after ? `${after.name} is next.` : 'That was the last turn.'}</p>{replay}</section>}
    {scores && <section className="dds-card dds-card-final"><p className="kp-eyebrow">Final scores</p>
      <h1>{scores.length > 1 && scores.some(row => row.index === me && row.rank === 1) ? scores[1].rank === 1 ? 'You tie for first!' : 'You win!' : winnerLine(scores)}</h1>
      {award.map(item => <p key={item.id} className="dds-won"><b>{AWARDS[item.id].title}</b> {AWARDS[item.id].line(item.count)}</p>)}
      <div className="dds-again">{replay}{view.phase === 'finale' && me >= 0 && <ArcadeButton tone="lime" onClick={() => act('again')}>Same again</ArcadeButton>}</div>
      <Standings view={view} me={me} limit={6}/></section>}
    {!props.connected && <StatusNotice tone="error">Reconnecting…</StatusNotice>}
  </div>;
}
