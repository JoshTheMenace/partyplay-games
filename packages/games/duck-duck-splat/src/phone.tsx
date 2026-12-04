/**
 * A phone: the view from your own chef's place behind the counter, looking at the wearer. Drag to aim (a ring shows what the
 * item covers and a dotted arc how it flies), let go to throw. Swatted back, the pie comes at this camera and the screen is
 * creamed until it is rubbed clean. In the finale every tap pumps the big cake. Counters in held input, never actions.
 */
import { useSyncExternalStore } from 'react';
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Points, PointsMaterial, RingGeometry, Vector3, type Scene } from 'three';
import { mountThreeScene } from '../../../party-3d/src/index';
import { ArcadeButton, StatusNotice, type SceneViewProps } from '../../../party-ui/src/index';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { XR_LAYERS, type PoseTrack, type XrSfx } from '../../../party-xr/src/client';
import { extents, shotAt } from './flight';
import { CakeMeter, STAGE_WORDS, Standings, TallyLine, VERDICT_WORDS } from './hud';
import { AMMO, KINDS, PLAN, SWING_MS, TH, aimPoint, clampAim, place, placeAngles, reloadScale, type Action, type Kind, type PhoneInput, type Place, type Result, type Settings, type View } from './model';
import { CREAM, SPLAT_TINT, type Kit } from './render/kit';
import type { World } from './render/world';

type Props = SceneViewProps<Settings, View, null>;
const DELAY_MS = 100, DOTS = 14, GRID = 8;
export type PhoneUi = { subscribe(listener: () => void): () => void; state(): { toast: { key: number; text: string; tone: string } | null } };

export function mountPhone(canvas: HTMLCanvasElement, scope: ResourceScope, scene: Scene, world: World, kit: Kit, sfx: XrSfx, latest: { current: Props }, track: PoseTrack, events: { decided(result: Result): void }): PhoneUi {
  const camera = new PerspectiveCamera(46, 1, .05, 60); camera.layers.enable(XR_LAYERS.backdrop); camera.layers.enable(XR_LAYERS.outside); scene.add(camera); scope.defer(() => camera.removeFromParent());
  // In the hand at the bottom of the view; the ring and the dotted arc while a finger is down.
  const inHand = new Mesh(kit.ammo.pie, scope.own(new MeshLambertMaterial({ vertexColors: true }))); camera.add(inHand);
  const over = { depthTest: false, depthWrite: false, fog: false, toneMapped: false }, reticle = new Mesh(scope.own(new RingGeometry(1, 1.24, 40)), scope.own(new MeshBasicMaterial({ ...over, color: CREAM }))), places = new Float32Array(DOTS * 3), path = scope.own(new BufferGeometry());
  path.setAttribute('position', new BufferAttribute(places, 3)); const dots = new Points(path, scope.own(new PointsMaterial({ ...over, size: .07, map: kit.dot, alphaTest: .5, color: CREAM, sizeAttenuation: true }))); dots.frustumCulled = false;
  reticle.renderOrder = 600; dots.renderOrder = 590; reticle.visible = dots.visible = false; world.stage.add(reticle, dots);
  // Cream on this screen: a 2D sheet over the 3D view that a finger rubs holes in.
  const smear = document.createElement('canvas'), paint = smear.getContext('2d')!; smear.className = 'dds-smear'; smear.hidden = true; canvas.after(smear); scope.defer(() => smear.remove());
  const listeners = new Set<() => void>(), held: PhoneInput = { k: 'p', n: 0, f: [0, 1.6], m: 0, w: 0 }, rubbed = new Set<number>(), spot = new Vector3(), dir = new Vector3();
  let ui: ReturnType<PhoneUi['state']> = { toast: null }, synced = false, aim: [number, number] | null = null, finger: { id: number; lift: number } | null = null, thrownAt = -1e9, volleyAt = -1e9, toasts = 0, rubbing = false;
  let can = { from: null as Place | null, kind: 'pie' as Kind, stand: 1.6, throwing: false, ready: false, creamed: false, charging: false, volley: false, me: -1 };
  // QA scripts ask where on this screen an aim lands, so they can drag to it as a thumb would.
  if (window.__dds) window.__dds.screenOf = (u, v) => { if (!can.from) return null; const to = aimPoint(can.from, u, v), box = canvas.getBoundingClientRect(); spot.set(to[0], to[1], to[2]).project(camera); return [box.left + (spot.x + 1) / 2 * box.width, box.top + (1 - spot.y) / 2 * box.height]; };
  const say = (text: string, tone = CREAM) => { ui = { toast: { key: ++toasts, text, tone } }; for (const listener of listeners) listener(); };
  const send = () => latest.current.setInput(aim ? { ...held, a: aim } : held);
  /** Where a touch points on the upright plane through the wearer's spot that faces this chef: across (the chef's right) and up. */
  const aimAt = (event: PointerEvent, lift: number): [number, number] | null => {
    const from = can.from, box = canvas.getBoundingClientRect(); if (!from) return null;
    spot.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - lift - box.top) / box.height * 2, .5).unproject(camera); dir.copy(spot).sub(camera.position).normalize();
    const nx = from.at[0], nz = from.at[2], facing = dir.x * nx + dir.z * nz; if (facing > -1e-4) return null;
    const t = -(camera.position.x * nx + camera.position.z * nz) / facing; spot.copy(camera.position).addScaledVector(dir, t);
    return clampAim(can.kind, spot.x * from.right[0] + spot.z * from.right[2], spot.y, can.stand);
  };
  scope.listen(canvas, 'pointerdown', raw => {
    const event = raw as PointerEvent; canvas.setPointerCapture?.(event.pointerId);
    if (can.charging) { held.m++; send(); sfx.play('pump', { gain: .9 }); return; }
    if (!can.throwing || can.creamed || finger) return;
    finger = { id: event.pointerId, lift: event.pointerType === 'touch' ? 44 : 0 }; aim = aimAt(event, finger.lift); send();
  });
  scope.listen(canvas, 'pointermove', raw => { const event = raw as PointerEvent; if (finger?.id !== event.pointerId) return; aim = aimAt(event, finger.lift) ?? aim; send(); });
  const lift = (raw: Event) => {
    const event = raw as PointerEvent; if (finger?.id !== event.pointerId) return;
    const final = aim; finger = null; aim = null;
    if (final && event.type === 'pointerup') {
      if (can.volley) say('Keep holding until GO!', '#ff5748');
      else if (can.ready) { held.n++; held.f = final; thrownAt = performance.now(); sfx.play('throw'); }
      else if (performance.now() - volleyAt > 1500) say('Still reloading');
    }
    send();
  };
  scope.listen(canvas, 'pointerup', lift); scope.listen(canvas, 'pointercancel', lift);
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
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) scope.listen(smear, type, rub);
  const cover = () => {
    const box = canvas.getBoundingClientRect(); smear.width = Math.max(1, Math.round(box.width / 2)); smear.height = Math.max(1, Math.round(box.height / 2)); rubbed.clear();
    paint.globalCompositeOperation = 'source-over'; paint.fillStyle = CREAM; paint.fillRect(0, 0, smear.width, smear.height);
    for (let i = 0; i < 26; i++) { paint.fillStyle = i % 3 ? '#ffffff' : '#f3e2c4'; paint.beginPath(); paint.ellipse((i * 97 % 100) / 100 * smear.width, (i * 61 % 100) / 100 * smear.height, smear.width * (.08 + (i % 5) * .03), smear.width * (.05 + (i % 4) * .025), i, 0, Math.PI * 2); paint.fill(); }
  };
  events.decided = result => {
    const mine = result.by === can.me, word = VERDICT_WORDS[result.verdict];
    if (result.on === can.me && result.verdict === 'creamed') say('SPLAT! Rub your screen clean', '#ff5748');
    else if (result.verdict === 'punch') say('They punched it back!', word[1]);
    else if (result.verdict === 'land') say(`BURIED! +${result.thrower}`, word[1]);
    else if (mine && result.thrower > 0) say(`${word[0]} +${result.thrower}`, word[1]);
    else if (mine && (result.verdict === 'back' || result.verdict === 'pop')) say(result.verdict === 'back' ? 'Swatted back at you!' : 'Popped', word[1]);
    else if (mine && (result.verdict === 'shave' || result.verdict === 'dodge')) say(result.verdict === 'shave' ? 'So close!' : 'Dodged', word[1]);
  };
  mountThreeScene(canvas, {
    signal: scope.signal, scene, camera,
    // A tall phone sees the wearer head to toe with the arc above them; a wide one needs less.
    resize(aspect) { camera.aspect = aspect; camera.fov = aspect < 1 ? 46 : 36; camera.updateProjectionMatrix(); },
    frame(_nowMs, dt) {
      const now = latest.current, view = now.publicView; if (!view) return;
      const server = now.serverNowMs(), clock = server - DELAY_MS, wall = performance.now(), me = view.base.roster.findIndex(person => person.id === now.playerId), slot = view.base.throwers.indexOf(me), row = view.th[me] ?? [], live = view.phase === 'live';
      // The server counts this phone's throws: start from its count, so a reloaded page does not spend one.
      if (!synced && row.length) { synced = true; held.n = row[TH.n]; send(); }
      const from = slot >= 0 ? place(placeAngles(view.base.throwers.length)[slot]) : null, creamed = row[TH.creamedAt] > 0 && clock >= row[TH.creamedAt], throwing = !!from && live && (view.stage === 'warm' || view.stage === 'frenzy');
      if (view.volleyAt) volleyAt = wall;
      can = { from, kind: view.volleyAt ? 'pie' : KINDS[row[TH.kind]] ?? 'pie', stand: view.stand, throwing, ready: throwing && !creamed && server >= row[TH.readyAt], creamed, charging: !!from && live && view.stage === 'charge', volley: !!view.volleyAt, me };
      if ((creamed || !throwing) && (aim || finger)) { aim = null; finger = null; send(); }
      if (creamed === smear.hidden) { smear.hidden = !creamed; if (creamed) cover(); }
      // Behind your own place at the counter; the wearer's own phone and a skipped seat watch from the broadcast spot.
      if (from) { camera.position.set(from.at[0] * 1.12, 1.58, from.at[2] * 1.12); camera.lookAt(0, 1.26, 0); } else { camera.position.set(.5, 1.75, -2.9); camera.lookAt(0, 1.15, 0); }
      world.update({ view, clock, dt, pose: track.sample(server), cream: [] });
      // The item in hand: it rises as the reload finishes, and swings out of view as it is thrown.
      const swing = Math.min(1, (wall - thrownAt) / SWING_MS), loaded = can.ready || throwing && !creamed && row[TH.readyAt] - server < 350, rise = loaded ? Math.max(0, Math.min(1, 1 - (row[TH.readyAt] - server) / 350)) : 0;
      inHand.visible = throwing && !creamed && (swing < 1 || loaded); inHand.geometry = kit.ammo[can.kind === 'cake' ? 'pie' : can.kind];
      inHand.position.set(0, swing < 1 ? -.3 + swing * .5 : -.55 + rise * .25 + (aim ? .03 : 0), swing < 1 ? -.8 - swing * 1.4 : -.8); inHand.rotation.set(can.kind === 'pie' ? -.5 : can.kind === 'pizza' ? .5 : 0, wall / 900, 0); inHand.scale.setScalar(can.kind === 'pizza' ? .26 : can.kind === 'baguette' ? .5 : .65);
      reticle.visible = dots.visible = !!aim && !!from;
      if (aim && from) {
        const to = aimPoint(from, aim[0], aim[1]), [rx, ry] = extents({ kind: can.kind }), pulse = 1 + Math.sin(wall / 110) * .06, shot = { id: 0, kind: can.kind, by: me, t0: 0, from: from.hand, to, ms: view.volleyAt ? 1150 : AMMO[can.kind].flight * 1000 };
        reticle.position.set(to[0], to[1], to[2]); reticle.quaternion.copy(camera.quaternion); reticle.scale.set(rx * pulse, ry * pulse, 1); reticle.material.color.set(can.ready || can.volley ? SPLAT_TINT[can.kind] : '#7f88b8');
        for (let i = 0; i < DOTS; i++) places.set(shotAt(shot, shot.ms * (i + 1 + (wall / 400) % 1) / (DOTS + 1)), i * 3);
        path.attributes.position.needsUpdate = true;
      }
    },
    onReady: () => latest.current.onReady(), onError: error => latest.current.onError(error),
  });
  return { subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; }, state: () => ui };
}

/** The phone's DOM over its 3D view: what is loaded, the clock, the calls of the turn, and a card whenever nobody is throwing. */
export function PhoneChrome({ props, ui }: { props: Props; ui: PhoneUi }) {
  const view = props.publicView!, { toast } = useSyncExternalStore(ui.subscribe, ui.state), server = props.serverNowMs(), { roster, wearer, order } = view.base;
  const me = roster.findIndex(person => person.id === props.playerId), mine = roster[me], who = roster[wearer], row = view.th[me] ?? [], throwing = view.base.throwers.includes(me), wearing = me === wearer, live = view.phase === 'live';
  const act = (type: Action['type']) => void props.sendAction({ type, turn: view.turn }), next = roster[order[order.indexOf(wearer) + 1]];
  const kind = view.volleyAt ? 'pie' : KINDS[row[TH.kind]] ?? 'pie', coming = KINDS[row[TH.next]] ?? 'pie', creamed = row[TH.creamedAt] > 0 && server - 100 >= row[TH.creamedAt];
  const reload = PLAN[view.base.length].reload[view.stage === 'warm' ? 0 : 1] * reloadScale(view.base.throwers.length) + SWING_MS, wait = Math.max(0, row[TH.readyAt] - server), volley = view.volleyAt ? Math.max(1, Math.ceil((view.volleyAt - server) / 1000)) : 0;
  const stage = live && throwing ? view.stage : null;
  return <div className="dds-phone" data-phase={view.phase} data-stage={view.stage} data-creamed={creamed}>
    <header className="dds-bar">
      <span><b style={{ background: mine?.color }}/>{mine?.name ?? 'Watching'}</span>
      {(live || view.phase === 'paused') && view.stage !== 'over' && <em data-stage={view.stage}>{STAGE_WORDS[view.stage]}{view.stage !== 'cake' && <output className="kp-numeral">{Math.ceil(view.left / 1000)}</output>}</em>}
      <strong className="kp-numeral">{view.scores[me] ?? 0}<small> pts</small></strong>
    </header>
    {toast && <p key={toast.key} className="dds-toast" style={{ color: toast.tone, borderColor: toast.tone }}>{toast.text}</p>}
    {stage && creamed && <p className="dds-call" data-tone="coral"><b>SPLAT!</b> {who?.name ?? 'They'} got you back. Rub your screen clean!</p>}
    {stage && !creamed && volley > 0 && <p className="dds-call" data-tone="coral"><b>VOLLEY!</b> Hold your aim… <output className="kp-numeral">{volley}</output></p>}
    {(stage === 'warm' || stage === 'frenzy') && !creamed && <footer className="dds-tray">
      <p><b>{AMMO[kind].label}</b><span>{volley ? 'Everyone throws together on GO' : AMMO[kind].move}</span></p>
      <div className="dds-reload" data-ready={wait <= 0}><i style={{ width: `${(1 - Math.min(1, wait / reload)) * 100}%` }}/><span>{wait <= 0 ? 'Drag to aim · let go to throw' : 'Reloading…'}</span></div>
      <small>Next: {AMMO[coming].label}</small>
    </footer>}
    {stage === 'charge' && <div className="dds-call dds-pump" data-tone="pink"><b>THE BIG ONE</b><span>Tap! Tap! Tap! Everybody charges one cake.</span><CakeMeter view={view}/><small>{row[TH.pumps] ?? 0} taps from you</small></div>}
    {stage === 'cake' && <p className="dds-call" data-tone="pink"><b>There it goes!</b> {view.cake[1]} tiers at {who?.name ?? 'them'}</p>}
    {live && wearing && <section className="dds-card"><p className="kp-eyebrow">Your turn</p><h1>You are in the glasses</h1><p>Put this phone down. Lean, duck, swat and wipe.</p></section>}
    {live && !wearing && !throwing && <section className="dds-card"><p className="kp-eyebrow">Watching</p><h1>{who?.name} is dodging</h1></section>}
    {view.phase === 'handoff' && <section className="dds-card"><p className="kp-eyebrow">Next in the glasses</p><h1>{wearing ? 'You’re up!' : `${who?.name ?? 'Somebody'} is up`}</h1>
      <p>{wearing ? 'Put the glasses on and stand where you have room on every side.' : 'You are a chef this turn. Your phone throws.'}</p>
      {view.skipAt > 0 && (wearing || server >= view.skipAt) && <ArcadeButton tone="ghost" onClick={() => act('skip')}>{wearing ? 'Skip my turn' : `Skip ${who?.name ?? 'them'}`}</ArcadeButton>}</section>}
    {view.phase === 'ready' && <section className={wearing ? 'dds-card' : 'dds-card dds-card-low'}><p className="kp-eyebrow">{wearing ? 'Glasses on' : `${who?.name ?? 'They'} is ready`}</p><h1>{wearing ? 'Pinch to start' : 'Get ready to throw'}</h1>
      <p>{wearing ? 'Or start from here if the pinch is not picked up.' : 'Drag on the picture to aim, let go to throw. Different food needs a different dodge.'}</p>
      {wearing && <ArcadeButton tone="lime" onClick={() => act('start')}>Start my turn</ArcadeButton>}
      {view.skipAt > 0 && (wearing || server >= view.skipAt) && <ArcadeButton tone="ghost" onClick={() => act('skip')}>{wearing ? 'Skip my turn' : `Skip ${who?.name ?? 'them'}`}</ArcadeButton>}</section>}
    {view.phase === 'paused' && <section className="dds-card"><p className="kp-eyebrow">Paused</p><h1>Glasses off</h1><p>The clock is stopped until they are back on.</p></section>}
    {view.phase === 'recap' && <section className="dds-card dds-card-low"><p className="kp-eyebrow">Time!</p><h1>{who?.name} scored {view.turnScores[wearer]}</h1><TallyLine tally={view.tally} clean={view.clean}/><p>{throwing ? `You scored ${view.turnScores[me] ?? 0} throwing. ` : ''}{next ? `${next.name} is next.` : 'That was the last turn.'}</p></section>}
    {(view.phase === 'finale' || view.phase === 'done') && <section className="dds-card"><p className="kp-eyebrow">Final scores</p><Standings view={view} me={me}/>
      {view.phase === 'finale' && me >= 0 && <ArcadeButton tone="lime" onClick={() => act('again')}>Same again</ArcadeButton>}</section>}
    {!props.connected && <StatusNotice tone="error">Reconnecting…</StatusNotice>}
  </div>;
}
