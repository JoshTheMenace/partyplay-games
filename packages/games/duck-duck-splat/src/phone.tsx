/** The phone: a slingshot and a view from your booth toward the wearer. 2D canvas only, so phones never load three.js. */
import { useEffect, useRef, useState } from 'react';
import { ArcadeButton, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { forward, unpackPose, type Vec3 } from '../../../party-xr/src/pose';
import { XrSfx } from '../../../party-xr/src/sfx';
import { RECIPES } from './audio';
import { hitRadius, shotAt } from './flight';
import { AMMO, ARENA, KINDS, aimPoint, booth, boothAngles, type Action, type Booth, type Input, type Kind, type Result, type Shot, type View } from './model';
import { Standings, TallyLine, VERDICT_WORDS } from './hud';

type Props = GameViewProps<Input, Action, View, null>;
const INK = '#05071a', CREAM = '#fff6e5', SUN = '#ffd24a', CORAL = '#ff5748', SKY = '#28c6e7', LIME = '#78d955';
const MIN_POWER = .1;
/** Pull vector (fractions of the full pull: sideways, back) to an aim point. A slingshot fires away from the pull. */
export const aimFromPull = (side: number, back: number): [number, number] => [-Math.max(-1, Math.min(1, side)) * ARENA.aimU, ARENA.aimVMin + Math.max(0, Math.min(1, back)) * (ARENA.aimVMax - ARENA.aimVMin)];

/** Draw one item, centred, `r` pixels in radius. Shared by the pouch, the tray and flights. */
export function drawAmmo(c: CanvasRenderingContext2D, kind: Kind, x: number, y: number, r: number, spin = 0) {
  c.save(); c.translate(x, y); c.lineWidth = Math.max(1.5, r * .16); c.strokeStyle = INK; c.lineJoin = 'round';
  const blob = (color: string, rx: number, ry: number, ox = 0, oy = 0) => { c.fillStyle = color; c.beginPath(); c.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2); c.fill(); c.stroke(); };
  if (kind === 'pie') { blob('#c9d3ff', r, r * .92); blob(CREAM, r * .78, r * .72); blob(CORAL, r * .22, r * .22, 0, -r * .1); }
  else if (kind === 'tomato') { blob(CORAL, r, r * .92); c.fillStyle = LIME; c.beginPath(); for (let i = 0; i < 5; i++) { const a = i * Math.PI * .4 - Math.PI / 2; c.lineTo(Math.cos(a) * r * .55, -r * .55 + Math.sin(a) * r * .32); c.lineTo(Math.cos(a + .63) * r * .16, -r * .55 + Math.sin(a + .63) * r * .1); } c.closePath(); c.fill(); c.stroke(); }
  else if (kind === 'chicken') { c.rotate(spin); blob(SUN, r * 1.15, r * .62); blob(SUN, r * .42, r * .42, r * .95, -r * .45); blob(CORAL, r * .2, r * .14, r * 1.0, -r * .92); c.fillStyle = '#ff9a3c'; c.beginPath(); c.moveTo(r * 1.3, -r * .5); c.lineTo(r * 1.75, -r * .38); c.lineTo(r * 1.3, -r * .22); c.closePath(); c.fill(); c.stroke(); c.fillStyle = INK; c.beginPath(); c.arc(r * 1.05, -r * .52, r * .09, 0, Math.PI * 2); c.fill(); }
  else if (kind === 'balloon') { blob(SKY, r * .88, r * 1.05); c.fillStyle = SKY; c.beginPath(); c.moveTo(-r * .2, r * 1.0); c.lineTo(r * .2, r * 1.0); c.lineTo(0, r * 1.32); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#ffffffb0'; c.beginPath(); c.ellipse(-r * .3, -r * .4, r * .2, r * .32, -.5, 0, Math.PI * 2); c.fill(); }
  else { c.lineWidth = r * .62; c.strokeStyle = INK; c.beginPath(); c.arc(0, 0, r * .7, 0, Math.PI * 2); c.stroke(); c.lineWidth = r * .42; c.strokeStyle = SUN; c.stroke(); c.lineWidth = r * .14; c.strokeStyle = '#fff3b0'; c.beginPath(); c.arc(0, 0, r * .78, -2.4, -.9); c.stroke(); }
  c.restore();
}

type Pull = { pointer: number | 'keys'; x0: number; y0: number; side: number; back: number };
function Sling({ props, slot, enabled }: { props: Props; slot: number; enabled: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef({ props, enabled }), [note, setNote] = useState<string | null>(null);
  latest.current = { props, enabled };
  const count = props.publicView.base.throwers.length;
  useEffect(() => {
    const element = canvas.current!, context = element.getContext('2d')!, sfx = new XrSfx(RECIPES), from: Booth = booth(boothAngles(count)[slot] ?? 0);
    let frame = 0, pull: Pull | null = null, size = { w: 1, h: 1, landscape: false }, head: Vec3 = [0, 1.6, ARENA.headBack], flash: { text: string; until: number; tone: string } | null = null, seen = 0, thrownAt = -1e9, noteTimer = 0;
    const say = (text: string) => { setNote(text); clearTimeout(noteTimer); noteTimer = window.setTimeout(() => setNote(null), 1800); };
    const fit = () => { const box = element.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2); element.width = Math.max(1, Math.round(box.width * ratio)); element.height = Math.max(1, Math.round(box.height * ratio)); context.setTransform(ratio, 0, 0, ratio, 0, 0); size = { w: box.width, h: box.height, landscape: box.width > box.height * 1.15 }; };
    // Resizing a canvas clears it: draw again at once, so a layout change never shows a blank slingshot for a frame.
    const observer = new ResizeObserver(() => { fit(); draw(); }); observer.observe(element); fit();
    /** Where the slingshot is drawn and how far a full pull travels, in CSS pixels. */
    const layout = () => {
      const { w, h, landscape } = size, slingH = landscape ? h : Math.max(132, Math.min(250, h * .37)), viewW = landscape ? w * .6 : w, viewH = landscape ? h : h - slingH;
      const fork = { x: landscape ? viewW + (w - viewW) / 2 : w / 2, y: landscape ? h * .3 : viewH + slingH * .2 }, reach = Math.max(60, Math.min(190, (landscape ? h * .56 : slingH * .64)));
      // The thrower's eye: a metre behind the pouch, level with the middle of the aim window (±0.95 m wide, 0.55–2.35 m tall),
      // so the arc is seen leaving the slingshot at the bottom of the view and other booths' throws come in from the sides.
      const reachBack = Math.hypot(from.launch[0], from.launch[2]), ahead: Vec3 = [-from.launch[0] / reachBack, 0, -from.launch[2] / reachBack], eye: Vec3 = [from.launch[0] - ahead[0], 1.45, from.launch[2] - ahead[2]];
      const target: Vec3 = [0, 1.45, 0], depth = reachBack + 1, focal = Math.min(viewW / 2 / (.95 / depth), viewH / 2 / (.9 / depth));
      const project = (p: Vec3): [number, number, number] => { const dx = p[0] - eye[0], dy = p[1] - target[1], dz = p[2] - eye[2], z = Math.max(.25, dx * ahead[0] + dz * ahead[2]), scale = focal / z; return [viewW / 2 + (dx * from.right[0] + dz * from.right[2]) * scale, viewH / 2 - dy * scale, scale]; };
      return { fork, reach, viewW, viewH, focal, project };
    };
    let pullStrong = false;
    const aim = () => pull ? aimFromPull(pull.side, pull.back) : null;
    const hold = () => { const at = aim(); if (at && latest.current.enabled) latest.current.props.setInput({ k: 'p', u: at[0], v: at[1] }); };
    const drop = () => { pull = null; latest.current.props.releaseInput?.(); };
    const fire = () => {
      const at = aim(), { props: now, enabled: live } = latest.current, view = now.publicView, me = view.base.throwers[slot]; drop();
      if (!at || !live || !pullStrong) return;
      if (now.serverNowMs() < view.hands[me][0]) { say('Still reloading…'); return; }
      thrownAt = performance.now(); sfx.play('twang'); navigator.vibrate?.(25);
      void now.sendAction({ type: 'throw', turn: view.turn, u: at[0], v: at[1] }).then(result => { if (!result.accepted) say(result.reason ?? 'That throw did not count.'); });
    };
    const move = (event: PointerEvent) => { if (!pull || pull.pointer !== event.pointerId) return; const { reach } = layout(); pull.side = (event.clientX - pull.x0) / reach; pull.back = (event.clientY - pull.y0) / reach; pullStrong = pull.back >= MIN_POWER; hold(); };
    const down = (event: PointerEvent) => { if (pull || event.button !== 0) return; event.preventDefault(); try { element.setPointerCapture(event.pointerId); } catch { /* A pointer that cannot be captured still pulls. */ } pull = { pointer: event.pointerId, x0: event.clientX, y0: event.clientY, side: 0, back: 0 }; pullStrong = false; };
    const up = (event: PointerEvent) => { if (pull?.pointer === event.pointerId) fire(); };
    const cancel = (event?: Event) => { if (pull && (!event || !('pointerId' in event) || (event as PointerEvent).pointerId === pull.pointer)) drop(); };
    // Keys: arrows aim, Space or Enter lets go.
    const key = (event: KeyboardEvent) => {
      if (!/^(Arrow(Left|Right|Up|Down)| |Enter|Escape)$/.test(event.key)) return; event.preventDefault();
      if (event.key === 'Escape') { cancel(); return; }
      if (event.key === ' ' || event.key === 'Enter') { if (pull?.pointer === 'keys') fire(); return; }
      pull ??= { pointer: 'keys', x0: 0, y0: 0, side: 0, back: .6 }; if (pull.pointer !== 'keys') return;
      pull.side += event.key === 'ArrowLeft' ? .08 : event.key === 'ArrowRight' ? -.08 : 0; pull.back += event.key === 'ArrowUp' ? .05 : event.key === 'ArrowDown' ? -.05 : 0;
      pull.side = Math.max(-1, Math.min(1, pull.side)); pull.back = Math.max(MIN_POWER, Math.min(1, pull.back)); pullStrong = true; hold();
    };
    const hidden = () => { if (document.hidden) cancel(); };
    element.addEventListener('pointerdown', down); element.addEventListener('pointermove', move); element.addEventListener('pointerup', up); element.addEventListener('pointercancel', cancel); element.addEventListener('lostpointercapture', cancel); element.addEventListener('keydown', key);
    window.addEventListener('blur', cancel); document.addEventListener('visibilitychange', hidden);

    const draw = () => {
      const { props: now, enabled: live } = latest.current, view = now.publicView, me = view.base.throwers[slot], clock = now.serverNowMs(), { w, h, landscape } = size, { fork, reach, viewW, viewH, focal, project } = layout(), c = context;
      if (!live && pull) drop();
      const hand = view.hands[me] ?? [0, 0, 0], loaded = KINDS[hand[1]], ready = clock >= hand[0], wearer = view.base.roster[view.base.wearer];
      c.clearRect(0, 0, w, h);
      // Backdrop: the wearer's side of the room, then your own counter.
      const sky = c.createLinearGradient(0, 0, 0, viewH); sky.addColorStop(0, '#1b2b74'); sky.addColorStop(1, '#0b1030'); c.fillStyle = sky; c.fillRect(0, 0, viewW, viewH);
      c.save(); c.beginPath(); c.rect(0, 0, viewW, viewH); c.clip();
      // The ring on the floor and the aim window.
      c.strokeStyle = SUN; c.lineWidth = 3; c.setLineDash([10, 8]); c.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, [x, y] = project([Math.cos(a) * ARENA.ring, 0, Math.sin(a) * ARENA.ring]); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
      const [x0, y0] = project(aimPoint(from, -ARENA.aimU, ARENA.aimVMax)), [x1, y1] = project(aimPoint(from, ARENA.aimU, ARENA.aimVMin));
      c.strokeStyle = '#fff6e540'; c.lineWidth = 2; c.setLineDash([4, 8]); c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, 14); c.stroke(); c.setLineDash([]);
      // The wearer: head, glasses, shoulders, fingertips. Smoothed a little so 30 Hz snapshots do not judder.
      const pose = view.pose ? unpackPose(view.pose) : null;
      if (pose) { const back = forward(pose.head.q), target: Vec3 = [pose.head.p[0] - back[0] * ARENA.headBack, pose.head.p[1] - back[1] * ARENA.headBack, pose.head.p[2] - back[2] * ARENA.headBack]; head = head.map((value, index) => value + (target[index] - value) * .35) as Vec3; }
      const [hx, hy, hs] = project(head), radius = ARENA.headRadius * hs, color = wearer?.color ?? SUN;
      c.globalAlpha = pose ? 1 : .35; c.fillStyle = color; c.strokeStyle = INK; c.lineWidth = 3;
      c.beginPath(); c.moveTo(hx - .24 * hs, hy + .2 * hs); c.quadraticCurveTo(hx, hy + .08 * hs, hx + .24 * hs, hy + .2 * hs); c.lineTo(hx + .2 * hs, viewH + 20); c.lineTo(hx - .2 * hs, viewH + 20); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.arc(hx, hy, radius, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = INK; c.beginPath(); c.roundRect(hx - radius * .95, hy - radius * .38, radius * 1.9, radius * .62, radius * .2); c.fill(); c.fillStyle = SKY; c.fillRect(hx - radius * .7, hy - radius * .24, radius * .5, radius * .14);
      for (const side of ['left', 'right'] as const) { const tip = pose?.hands?.[side]; if (!tip) continue; const [tx, ty, ts] = project(tip); c.fillStyle = color; c.beginPath(); c.arc(tx, ty, .06 * ts, 0, Math.PI * 2); c.fill(); c.stroke(); }
      c.globalAlpha = 1;
      // Everything in the air. Yours are ringed.
      for (const shot of view.shots) {
        const [x, y, s] = project(shotAt(shot, clock)), r = Math.max(4, AMMO[shot.kind].radius * s), mine = shot.by === me;
        // Somebody else's throw fades in as it closes on the wearer, so it never hides your own aim.
        c.globalAlpha = mine || shot.kind === 'gold' ? 1 : Math.max(.15, Math.min(.85, (focal / s - 1.6) / 1.4));
        if (mine) { c.strokeStyle = CREAM; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + 5, 0, Math.PI * 2); c.stroke(); }
        drawAmmo(c, shot.kind, x, y, r, clock / 90); c.globalAlpha = 1;
      }
      // Your aim: a dotted arc and a ring the size of a hit.
      const at = aim();
      if (at && live) {
        const preview: Shot = { id: 0, kind: loaded, by: me, t0: 0, from: from.launch, to: aimPoint(from, at[0], at[1]), wobble: 0 }, flight = AMMO[loaded].flight * 1000;
        c.fillStyle = pullStrong ? CREAM : '#fff6e560'; for (let i = 1; i < 16; i++) { const [x, y, s] = project(shotAt(preview, flight * i / 16, false)); c.beginPath(); c.arc(x, y, Math.max(2, .022 * s), 0, Math.PI * 2); c.fill(); }
        const [rx, ry, rs] = project(preview.to), rr = hitRadius(loaded) * rs;
        c.strokeStyle = pullStrong ? (ready ? LIME : SUN) : '#fff6e560'; c.lineWidth = 3; c.beginPath(); c.arc(rx, ry, rr, 0, Math.PI * 2); c.moveTo(rx - rr * 1.3, ry); c.lineTo(rx - rr * .5, ry); c.moveTo(rx + rr * .5, ry); c.lineTo(rx + rr * 1.3, ry); c.moveTo(rx, ry - rr * 1.3); c.lineTo(rx, ry - rr * .5); c.moveTo(rx, ry + rr * .5); c.lineTo(rx, ry + rr * 1.3); c.stroke();
      }
      // What just happened to your throws, over the wearer's head.
      for (const result of view.results) { if (result.at <= seen || result.by !== me) continue; seen = result.at; const [text, tone] = VERDICT_WORDS[result.verdict]; flash = { text: result.thrower ? `${text} +${result.thrower}` : text, until: performance.now() + 1300, tone }; if (result.verdict === 'hit') { sfx.play('splat'); navigator.vibrate?.([40, 40, 80]); } else if (result.verdict === 'splash') sfx.play('splash'); }
      if (flash && performance.now() < flash.until) { const size = Math.max(22, Math.min(44, viewW * .1)); c.font = `${size}px "Lilita One", system-ui, sans-serif`; c.textAlign = 'center'; c.lineWidth = 6; c.strokeStyle = INK; c.fillStyle = flash.tone; c.strokeText(flash.text, viewW / 2, Math.max(size + 6, hy - radius - 16)); c.fillText(flash.text, viewW / 2, Math.max(size + 6, hy - radius - 16)); }
      c.restore();
      // The slingshot. The pouch follows the pull; the band shows which way it will fly.
      if (!landscape) { c.fillStyle = '#141a44'; c.fillRect(0, viewH, w, h - viewH); c.fillStyle = CORAL; c.fillRect(0, viewH, w, 6); c.fillStyle = CREAM; for (let x = 0; x < w; x += 36) c.fillRect(x, viewH, 18, 6); }
      else { c.fillStyle = '#141a44'; c.fillRect(viewW, 0, w - viewW, h); c.fillStyle = CORAL; c.fillRect(viewW, 0, 6, h); }
      const stretch = pull ? Math.min(1, Math.hypot(pull.side, Math.max(0, pull.back))) : 0, angle = pull ? Math.atan2(Math.max(0, pull.back), pull.side) : Math.PI / 2;
      const recoil = Math.max(0, 1 - (performance.now() - thrownAt) / 160), pouch = { x: fork.x + Math.cos(angle) * stretch * reach, y: fork.y + 26 + Math.sin(angle) * stretch * reach - recoil * 30 }, span = Math.min(46, reach * .36);
      c.lineCap = 'round'; c.strokeStyle = '#8a5a33'; c.lineWidth = 12; c.beginPath(); c.moveTo(fork.x - span, fork.y - 18); c.quadraticCurveTo(fork.x - span, fork.y + 34, fork.x, fork.y + 44); c.quadraticCurveTo(fork.x + span, fork.y + 34, fork.x + span, fork.y - 18); c.moveTo(fork.x, fork.y + 44); c.lineTo(fork.x, fork.y + 44 + reach * .25); c.stroke();
      c.strokeStyle = pullStrong && pull ? SUN : '#d9a066'; c.lineWidth = 5; c.beginPath(); c.moveTo(fork.x - span, fork.y - 14); c.lineTo(pouch.x, pouch.y); c.lineTo(fork.x + span, fork.y - 14); c.stroke();
      const ammo = Math.max(17, Math.min(30, reach * .2));
      if (ready) drawAmmo(c, loaded, pouch.x, pouch.y, ammo, 0);
      else {
        const left = Math.max(0, hand[0] - clock), part = 1 - Math.min(1, left / view.base.reloadMs);
        c.globalAlpha = .35; drawAmmo(c, loaded, pouch.x, pouch.y, ammo, 0); c.globalAlpha = 1;
        c.strokeStyle = '#fff6e530'; c.lineWidth = 6; c.beginPath(); c.arc(pouch.x, pouch.y, ammo + 10, 0, Math.PI * 2); c.stroke(); c.strokeStyle = SUN; c.beginPath(); c.arc(pouch.x, pouch.y, ammo + 10, -Math.PI / 2, -Math.PI / 2 + part * Math.PI * 2); c.stroke();
      }
      if (live && !pull) { c.font = '800 15px Nunito, system-ui, sans-serif'; c.textAlign = 'center'; c.fillStyle = '#a9b3e6'; c.fillText(ready ? 'Pull back, aim, let go' : 'Reloading…', fork.x, Math.min(h - 10, fork.y + 62 + reach * .34)); }
      // For QA drivers: what is loaded, how far a full pull is, and which way this booth faces.
      element.dataset.loaded = loaded; element.dataset.ready = String(ready); element.dataset.reach = String(Math.round(reach)); element.dataset.pulling = String(!!pull); element.dataset.angle = String(boothAngles(count)[slot] ?? 0);
    };
    const loop = () => { frame = requestAnimationFrame(loop); draw(); }; loop();
    return () => { cancelAnimationFrame(frame); clearTimeout(noteTimer); observer.disconnect(); sfx.dispose(); latest.current.props.releaseInput?.(); element.removeEventListener('pointerdown', down); element.removeEventListener('pointermove', move); element.removeEventListener('pointerup', up); element.removeEventListener('pointercancel', cancel); element.removeEventListener('lostpointercapture', cancel); element.removeEventListener('keydown', key); window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', hidden); };
  }, [slot, count]);
  return <div className="dds-sling"><canvas ref={canvas} tabIndex={0} role="application" aria-label="Slingshot. Drag back to set power, slide to aim, let go to throw. With keys: arrows aim, Space throws."/>{note && <p className="dds-note" role="status">{note}</p>}</div>;
}

const last = (results: readonly Result[], by: number) => [...results].reverse().find(result => result.by === by);
export function Phone(props: Props) {
  const { publicView: view, playerId, sendAction } = props, { roster, wearer, throwers } = view.base;
  const me = roster.findIndex(person => person.id === playerId), slot = throwers.indexOf(me), who = roster[wearer], wearing = me >= 0 && me === wearer, seconds = Math.ceil(view.left / 1000);
  const [error, setError] = useState<string | null>(null);
  const send = (action: Action) => void sendAction(action).then(result => setError(result.accepted ? null : result.reason ?? 'That did not work.'));
  // The glasses' own page is the 3D scene. Alone, that seat also stands for the player, and still has no phone screen.
  if (playerId === view.base.headset) return null;
  // The person named can pass on their turn; after a wait, anyone can move the room on.
  const waiting = view.phase === 'handoff' || view.phase === 'ready', skip = waiting && view.skipAt > 0 && (wearing || props.serverNowMs() >= view.skipAt) ? <ArcadeButton tone="ghost" onClick={() => send({ type: 'skip', turn: view.turn })}>{wearing ? 'Skip my turn' : `Skip ${who?.name ?? 'this turn'}`}</ArcadeButton> : null;
  const hand = view.hands[me], mine = last(view.results, me);
  const bar = <header className="dds-bar"><span><b style={{ background: roster[me]?.color }}/>{roster[me]?.name ?? 'Watching'}</span><strong className="kp-numeral">{view.scores[me] ?? 0}<small> pts</small></strong><output className="kp-numeral" aria-label="Seconds left">{view.phase === 'live' || view.phase === 'paused' ? seconds : '–'}</output></header>;
  if (view.phase === 'finale' || view.phase === 'done') return <div className="dds-phone" data-phase={view.phase} data-turn={view.turn}>{bar}<section className="dds-card"><p className="kp-eyebrow">Final scores</p><Standings view={view} me={me}/>
    {view.phase === 'finale' && <ArcadeButton size="lg" tone="lime" onClick={() => send({ type: 'again', turn: view.turn })}>Same again</ArcadeButton>}<p className="kp-muted">Same again keeps the glasses on and starts over. Otherwise the results come up in a moment.</p>{error && <StatusNotice tone="error">{error}</StatusNotice>}</section></div>;
  if (view.phase === 'recap') return <div className="dds-phone" data-phase="recap" data-turn={view.turn}>{bar}<section className="dds-card"><p className="kp-eyebrow">Time!</p><h1>{wearing ? 'You' : who?.name} scored {view.turnScores[wearer] ?? 0}</h1><TallyLine tally={view.tally}/>{!wearing && me >= 0 && <p>You landed <b>{view.turnScores[me]}</b> this turn.</p>}<p className="kp-muted">{wearing ? 'Hand the glasses to the next person.' : 'Next wearer coming up.'}</p></section></div>;
  if (wearing) return <div className="dds-phone" data-phase={view.phase} data-turn={view.turn}>{bar}<section className="dds-card">
    <p className="kp-eyebrow">Your turn in the glasses</p>
    {view.phase === 'handoff' ? <><h1>Put the glasses on.</h1><p>Stand where you have room on every side. Pies come from the front.</p>{skip}</>
      : view.phase === 'ready' ? <><h1>Clear a space, then pinch to start.</h1><p>Stay on the ring. Lean and duck; never step or lunge. If the pinch does nothing, start from here.</p><ArcadeButton size="xl" tone="lime" onClick={() => send({ type: 'start', turn: view.turn })}>Start my turn</ArcadeButton>{skip}</>
      : view.phase === 'paused' ? <><h1>Paused.</h1><p>Put the glasses back on to carry on.</p></>
      : <><h1>Phone down. Dodge!</h1><p>Dodge +1 · close shave +2 · swat +3 · golden doughnut +5</p></>}
    {error && <StatusNotice tone="error">{error}</StatusNotice>}</section></div>;
  if (slot < 0) return <div className="dds-phone" data-phase={view.phase} data-turn={view.turn}>{bar}<section className="dds-card"><h1>Watch the TV.</h1><p>You are not throwing this turn.</p></section></div>;
  const live = view.phase === 'live';
  return <div className="dds-phone dds-phone-sling" data-phase={view.phase} data-turn={view.turn}>{bar}
    <p className="dds-target">{view.phase === 'handoff' ? <>{who?.name} is putting on the glasses…</> : view.phase === 'ready' ? <>Get ready. {who?.name} starts any second.</> : view.phase === 'paused' ? <>Paused: the glasses are off.</> : <>Splat <b style={{ color: who?.color }}>{who?.name}</b>{view.goldAt && view.goldAt - props.serverNowMs() < 3000 ? <i> · doughnut incoming!</i> : null}</>}</p>
    {skip}{error && <StatusNotice tone="error">{error}</StatusNotice>}
    <Sling props={props} slot={slot} enabled={live}/>
    <footer className="dds-tray"><span>Loaded <b>{AMMO[KINDS[hand[1]]].label}</b></span><span>Next <b>{AMMO[KINDS[hand[2]]].label}</b></span><span className="dds-last" data-verdict={mine?.verdict}>{mine ? `${VERDICT_WORDS[mine.verdict][0]}${mine.thrower ? ` +${mine.thrower}` : ''}` : 'Hit +3 · splash +1'}</span></footer>
  </div>;
}
