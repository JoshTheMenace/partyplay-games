/**
 * One scene component for both roles. The headset seat mounts the wearer's view (immersive session or stand-in). The TV
 * mounts the mirror: the same house through the wearer's eyes, and beside it a cutaway of the whole house with the
 * gremlins running through its walls, which takes the whole screen between turns.
 */
import { useEffect, useRef, useState } from 'react';
import { CanvasTexture, Color, Fog, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Scene, SRGBColorSpace, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, isStandInSeat, mountXrHeadset, mountXrMirror, showOnlyTo, unpackPose, useSlowed, yawOf, type XrHeadset, type XrPanelContent } from '../../../party-xr/src/client';
import { SOUNDS, bearing, panTo, soundFor } from './audio';
import { flinchWord } from './flinch';
import { EXIT, MACHINES, NODES, PLAN, PROP_SPOTS, ROOM, VENTS, hops, route, sees } from './house';
import { TvHud } from './hud';
import { TUNING, clock, type Action, type GameEvent, type Settings, type View } from './model';
import { createWorld, type Who } from './world';

const NIGHT = new Color('#0b0916'), UP = new Vector3(0, 1, 0);
/** The cutaway's corner of the TV during a turn, as fractions of the screen. Between turns it fills the screen. */
const CORNER = { right: .014, bottom: .026, width: .37, aspect: 1.5 };

/** What the wearer is told when something happens to them. Anything out of sight says which way to look. */
function bannerFor(event: GameEvent, view: View, turn: number): XrPanelContent | null {
  const name = view.gremlins.find(gremlin => gremlin.id === event.by)?.name ?? 'A gremlin';
  switch (event.kind) {
    case 'sprung': return Math.abs(turn) < .6 ? null : { title: Math.abs(turn) > 2.2 ? 'Behind you!' : turn > 0 ? '◀ On your left!' : 'On your right! ▶', tone: 'coral' };
    case 'goo': return { title: 'Goo!', lines: ['Short hops until it wears off.'], tone: 'lime' };
    case 'decoy': return { title: 'A fake!', lines: [`${event.score} seconds lost. Fakes wobble green in your lantern light.`], tone: 'coral' };
    case 'lever': return { title: event.machine === 'bridge' ? view.machines.bridge ? 'The drawbridge is down' : 'The drawbridge is up' : event.machine === 'trap' ? view.machines.trap ? 'A floor dropped away' : 'The floor is back' : `The ${MACHINES[event.machine ?? 'drum'].name.toLowerCase()} moved`, lines: [`${name} pulled a lever.`], tone: 'grape' };
    case 'dark': return { title: 'Lights out!', lines: ['Your lantern still works.'], tone: 'grape' };
    case 'caught': return { title: 'Laces tied!', lines: [`${name}’s clatterbug got you.`], tone: 'coral' };
    case 'cog': return { title: `Cog ${event.score} of ${TUNING.cogs}`, tone: 'sun' };
    case 'awake': return { title: 'The house is awake!', lines: ['Run for the Great Door.'], tone: 'sun' };
    case 'locked': return { title: 'Locked', lines: [`The Great Door wants ${event.score} more ${event.score === 1 ? 'cog' : 'cogs'}.`], tone: 'coral' };
    case 'open': return { title: 'The Great Door opens!', tone: 'lime' };
    case 'bonk': return event.hit === 'gremlin' ? { title: 'Bonk!', lines: [`${name} is seeing stars.`], tone: 'lime' } : event.hit === 'boo' ? { title: 'Trap sprung safely', lines: [`That was ${name}’s.`], tone: 'lime' } : event.hit === 'decoy' ? { title: 'Fake popped', tone: 'lime' } : event.hit === 'bug' ? { title: 'Bug flipped', tone: 'lime' } : null;
    case 'flinch': return { eyebrow: `Flinch ${event.score}`, title: flinchWord(event.score ?? 0), tone: 'sky' };
    default: return null;
  }
}
declare global { interface Window { /** Read-only peek for QA scripts and the demo driver: the latest public view, and the house's plan so a script can find its way. */ __wallGremlins?: { readonly view: View | null; readonly nodes: typeof NODES; readonly vents: typeof VENTS; readonly plan: typeof PLAN; readonly props: typeof PROP_SPOTS; readonly exit: number; route(from: number, to: number): number[] | null; hops(node: number): number[] } } }
export default function HouseScene(props: SceneViewProps<Settings, View>) {
  const canvas = useRef<HTMLCanvasElement>(null), cut = useRef<HTMLDivElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), fog = new Fog(NIGHT, 4, 22), world = createWorld(scope), sfx = new XrSfx(SOUNDS);
    scene.background = NIGHT; scene.fog = fog; scene.add(world.group); scope.defer(() => sfx.dispose());
    const peek = { get view() { return latest.current.publicView; }, nodes: NODES, vents: VENTS, plan: PLAN, props: PROP_SPOTS, exit: EXIT, route: (from: number, to: number) => { const game = latest.current.publicView; return game && route(from, to, game.machines); }, hops: (node: number) => { const game = latest.current.publicView; return game ? hops(node, game.machines, latest.current.serverNowMs() < game.wearer.gooUntil ? 1 : 2) : []; } };
    window.__wallGremlins = peek; scope.defer(() => { if (window.__wallGremlins === peek) delete window.__wallGremlins; });
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error), send = (action: Action) => void latest.current.sendAction(action);
    // The shell-wide graphics preference (also how software-rendered QA keeps frames cheap).
    let quality: 'low' | 'balanced' = 'balanced'; try { if (localStorage.getItem('party.sceneQuality') === 'low') quality = 'low'; } catch { /* Storage unavailable. */ }
    const head = new Vector3(), hand = new Vector3(), aim = new Vector3(), lamp = new Vector3(), look = new Quaternion(), who: Who = { head, yaw: 0, hand, aim, lamp: null, target: -1, reveal: false };
    const left = new Map<string, number>(), arrived = new Map<string, number>(); let heard = -1, turnHeard = -1, wasDark = false, second = -1;
    /** Play each new thing once, from its direction and distance; `tell` also shows events to the wearer. */
    const hear = (game: View, now: number, tell?: (event: GameEvent, turn: number) => void) => {
      const from = (x: number, z: number, gain = 1) => ({ pan: panTo(head.x, head.z, who.yaw, x, z), gain: gain * Math.max(.3, 1 - Math.hypot(x - head.x, z - head.z) / 22) });
      if (game.turn.id !== turnHeard) { turnHeard = game.turn.id; heard = game.events.at(-1)?.id ?? heard; }
      for (const event of game.events) {
        if (event.id <= heard) continue; heard = event.id;
        const spot = event.kind === 'lever' && event.machine ? MACHINES[event.machine].at : event.node !== undefined ? [NODES[event.node].x, NODES[event.node].z] : [head.x, head.z], name = soundFor(event), turn = bearing(head.x, head.z, who.yaw, spot[0], spot[1]);
        // The drum roll and the combo fanfare are the room's. A scare creaks for a quarter second before it lets go.
        if (event.kind === 'sprung') { sfx.play('creak', from(spot[0], spot[1])); const at = from(spot[0], spot[1]); setTimeout(() => { if (!scope.signal.aborted) sfx.play(name!, at); }, 250); }
        else if (name && !(wearer && (event.kind === 'flinch' || event.kind === 'combo'))) sfx.play(name, from(spot[0], spot[1], event.kind === 'placed' ? .5 : 1));
        tell?.(event, turn);
      }
      // The walls: a scurry when a gremlin sets off, a rattle of the grille when it arrives.
      for (const gremlin of game.gremlins) {
        if (gremlin.leftAt && left.get(gremlin.id) !== gremlin.leftAt) { left.set(gremlin.id, gremlin.leftAt); if (now - gremlin.leftAt < 700) sfx.play('scurry', from(VENTS[gremlin.from].x, VENTS[gremlin.from].z)); }
        if (gremlin.arriveAt && now >= gremlin.arriveAt && arrived.get(gremlin.id) !== gremlin.arriveAt) { arrived.set(gremlin.id, gremlin.arriveAt); if (now - gremlin.arriveAt < 700) sfx.play('rattle', from(VENTS[gremlin.vent].x, VENTS[gremlin.vent].z)); }
      }
      const dark = now < game.darkUntil, seconds = Math.ceil(game.turn.remainingMs / 1000); if (wasDark && !dark) sfx.play('light'); wasDark = dark;
      if (game.turn.phase === 'live' && seconds <= 10 && seconds !== second) { second = seconds; sfx.play('tick'); }
    };
    if (wearer) {
      const me = props.players.find(player => player.id === props.playerId) ?? {}, offset = new Vector3();
      let faced = -1, hopSeen = -1, phaseSeen = '', shown = '', sightKey = -1, sight: boolean[] = [], pick = 0, ref = 0, miss = 1, reach = 3, hinted = false;
      /** Offer something to the pointing ray: the best is whichever is nearest its own generous cone's centre, so a wobbly pinch still lands. */
      const offer = (ray: { o: readonly number[]; d: readonly number[] }, x: number, y: number, z: number, cone: number, kind: number, id: number) => {
        const dx = x - ray.o[0], dy = y - ray.o[1], dz = z - ray.o[2], distance = Math.hypot(dx, dy, dz), along = (dx * ray.d[0] + dy * ray.d[1] + dz * ray.d[2]) / distance, off = Math.acos(Math.min(1, along)) / cone;
        if (along > 0 && off < miss) { pick = kind; ref = id; miss = off; reach = distance; }
      };
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, quality, session: { prefer: 'vr', features: ['hand-tracking'] }, standIn: isStandInSeat(me), frameOf: scene, far: 90,
        frame(frame) {
          const game = latest.current.publicView, now = latest.current.serverNowMs(); if (!game) return;
          const { phase } = game.turn, live = phase === 'live', input = frame.input, local = frame.local, self = game.wearer, node = NODES[self.node], was = NODES[self.from], rig = mounted.rig;
          scene.background = frame.passthrough ? null : NIGHT;
          // A new turn faces the wearer up the foyer, once, while they are still reading the start card. Every blink
          // puts the wearer's own head over the hop spot, wherever in their real room they have drifted to.
          const fresh = game.turn.id !== faced && (phase === 'ready' || live);
          if (fresh) { faced = game.turn.id; rig.rotation.y = -yawOf(local.head.q); hinted = false; }
          if (fresh || self.hopAt !== hopSeen) { hopSeen = self.hopAt; offset.set(local.head.p[0], 0, local.head.p[2]).applyAxisAngle(UP, rig.rotation.y); mounted.teleported(); }
          const t = game.settings.comfort === 'glide' && self.hopAt ? Math.min(1, Math.max(0, (now - self.hopAt) / TUNING.glideMs)) : 1, glide = t * t * (3 - 2 * t);
          rig.position.set(was.x + (node.x - was.x) * glide - offset.x, was.y + (node.y - was.y) * glide, was.z + (node.z - was.z) * glide - offset.z);
          head.set(local.head.p[0], local.head.p[1], local.head.p[2]).applyAxisAngle(UP, rig.rotation.y).add(rig.position); who.yaw = yawOf(local.head.q) + rig.rotation.y;
          // The glove rides the right hand and the lantern the left when the glasses can see them; otherwise both hang in the lower corners of the view.
          const right = input.hands.right?.palm, other = input.hands.left?.palm; look.set(input.head.q[0], input.head.q[1], input.head.q[2], input.head.q[3]);
          if (right) hand.set(right[0], right[1], right[2]); else hand.set(.34, -.34, -.62).applyQuaternion(look).add(head);
          aim.set(input.ray.d[0], input.ray.d[1], input.ray.d[2]); who.lamp = other ? lamp.set(other[0], other[1] - .06, other[2]) : null;
          // What the ray is on: a wisp to blink to, a gremlin at its grille, a trap or a fake the lantern has shown up, a clatterbug.
          const key = self.node + 32 * (game.machines.bookcase + 2 * game.machines.bridge + 4 * game.machines.drum + 16 * game.machines.trap);
          if (key !== sightKey) { sightKey = key; sight = NODES.map((_, index) => sees(self.node, index, game.machines)); }
          pick = 0; miss = 1; reach = 3;
          if (live && !frame.hover && !game.openAt) {
            for (const trap of game.traps) if (trap.kind !== 'goo' && sight[trap.node] && world.lit(trap.node)) {
              const spot = NODES[trap.node], prop = PROP_SPOTS[trap.node], room = ROOM[spot.room];
              if (trap.kind === 'decoy') offer(input.ray, spot.x, spot.y + 1.25, spot.z, .2, 3, trap.id); else offer(input.ray, prop[0], trap.boo === 'spider' ? room.y + room.h - .25 : room.y + .5, prop[1], .2, 3, trap.id);
            }
            for (const hop of world.reach) if (!game.traps.some(trap => trap.kind === 'decoy' && trap.node === hop && world.lit(hop))) offer(input.ray, NODES[hop].x, NODES[hop].y + 1.05, NODES[hop].z, .3, 1, hop);
            for (let i = 0; i < game.gremlins.length; i++) { const gremlin = game.gremlins[i], vent = VENTS[gremlin.vent]; if (now >= gremlin.arriveAt && now >= gremlin.safeUntil && sight[vent.node]) offer(input.ray, vent.x + vent.nx * .1, vent.y, vent.z + vent.nz * .1, now < gremlin.peekUntil ? .26 : .17, 2, i); }
            for (const bug of game.bugs) if (!bug.flippedAt) offer(input.ray, bug.x, bug.y + .2, bug.z, .24, 4, bug.id);
          }
          who.target = pick === 1 ? ref : -1; who.reveal = false;
          world.update(game, now, frame.dtSeconds, who); fog.far = 22 - world.dark * 12;
          if (!frame.hover) mounted.ui.point(input.ray, live ? reach : null, pick ? 'valid' : 'idle', input.rayFrom === 'hand');
          if (live && input.pressed && !frame.uiUsed && !game.openAt) {
            if (pick === 1) { if (now >= self.hopReadyAt && now >= self.tiedUntil) { sfx.play('hop'); send({ k: 'hop', turn: game.turn.id, node: ref }); } }
            // Anything else gets the glove; a pinch at nothing still throws it, because that is fun.
            else if (now >= self.bonkReadyAt) { sfx.play('glove'); send(pick === 2 ? { k: 'bonk', turn: game.turn.id, hit: 'gremlin', id: game.gremlins[ref].id } : pick === 3 ? { k: 'bonk', turn: game.turn.id, hit: 'trap', id: ref } : pick === 4 ? { k: 'bonk', turn: game.turn.id, hit: 'bug', id: ref } : { k: 'bonk', turn: game.turn.id, hit: 'nothing' }); }
          }
          // Everything the wearer reads is in the scene.
          const remaining = game.turn.remainingMs, seconds = Math.ceil(remaining / 1000), name = game.turn.wearerName, tied = now < self.tiedUntil, gooey = now < self.gooUntil;
          timer.mesh.visible = live || phase === 'paused'; card.mesh.visible = !timer.mesh.visible; again.mesh.visible = phase === 'finale'; rim.visible = live && gooey;
          const state = `${phase}${seconds}${self.cogs}${game.awake}${tied}${gooey}${game.turn.id}${game.recap?.score}`;
          if (state !== shown) {
            shown = state;
            if (timer.mesh.visible) timer.set({ eyebrow: tied ? 'Laces tied!' : gooey ? 'Gooey: short hops' : game.awake ? 'To the Great Door!' : `Cogs ${self.cogs} of ${TUNING.cogs}`, title: clock(remaining), progress: remaining / game.turn.totalMs, tone: seconds <= 10 ? 'coral' : game.awake ? 'lime' : 'sun' });
            else card.set(phase === 'handoff' ? { eyebrow: `Turn ${game.turn.index + 1} of ${game.turn.count}`, title: name === 'You' ? 'Get ready' : `${name}, you’re up`, lines: ['Glasses on. The house is waiting.'], tone: 'sky' }
              : phase === 'ready' ? { eyebrow: name === 'You' ? 'Your turn' : `This turn is ${name}’s`, title: 'Pinch to start', lines: ['Find three cogs to wake the Great Door, then get out.', 'Look at a blue wisp and pinch to blink there. Pinch at a gremlin to bonk it.'], tone: 'lime' }
              : phase === 'recap' && game.recap ? { eyebrow: game.recap.wearerName === 'You' ? 'Your turn' : `${game.recap.wearerName}’s turn`, title: game.recap.escaped ? `Out in ${clock(game.recap.ms)}!` : 'Time’s up', lines: [`${game.recap.cogs} of ${TUNING.cogs} cogs · ${game.recap.score} points`], footer: game.turn.index + 1 < game.turn.count ? 'Hand the glasses to the next person.' : '', tone: game.recap.escaped ? 'lime' : 'coral' }
              : { eyebrow: 'That’s the evening', title: game.standings[0] ? `${game.standings[0].name === 'You' ? 'You score' : `${game.standings[0].name} wins with`} ${game.standings[0].total}` : 'Thanks for playing', lines: game.standings.slice(0, 4).map((row, index) => `${index + 1}. ${row.name}  ${row.total}`), tone: 'sun' });
          }
          if (phase !== phaseSeen) { phaseSeen = phase; if (phase === 'paused') banner.hold({ title: 'Paused', lines: ['Waiting for the glasses.'], tone: 'sky' }); else banner.hide(); if (phase === 'live') { sfx.play('go'); if (!self.hopAt) banner.show({ title: 'Look at a blue wisp', lines: ['and pinch to blink there.'], tone: 'sun' }, frame.nowMs, 5000); } }
          // The second lesson, once the first has landed: the glove.
          if (live && !hinted && self.hopAt && now - self.hopAt > 1500 && game.gremlins.some(gremlin => now < gremlin.peekUntil && sight[VENTS[gremlin.vent].node])) { hinted = true; banner.show({ title: 'A gremlin!', lines: ['Look at it and pinch: your glove will bonk it.'], tone: 'sun' }, frame.nowMs, 4000); }
          if (!latest.current.connected) banner.hold({ title: 'Connection lost', lines: ['Reconnecting…'], tone: 'coral' });
          hear(game, now, (event, turn) => { const content = bannerFor(event, game, turn); if (content) banner.show(content, frame.nowMs); });
          banner.update(frame.nowMs);
        },
        onPose: packed => latest.current.setInput(packed), onReady: ready, onError: fail,
      });
      const { ui, hud } = mounted, timer = ui.panel(.54, .26), card = ui.panel(1, .56), banner = new XrBanner(ui.panel(.84, .26));
      const again = ui.button(.6, .26, { title: 'Play again', tone: 'lime' }, () => { const game = latest.current.publicView; if (game) send({ k: 'again', turn: game.turn.id }); });
      // News sits just under the clock, above the line of sight: the middle of the view is for aiming.
      timer.mesh.position.set(0, .44, 0); card.mesh.position.set(0, .1, 0); banner.panel.mesh.position.set(0, .2, .06); again.mesh.position.set(0, -.4, 0); hud.group.add(timer.mesh, card.mesh, banner.panel.mesh, again.mesh);
      // Goo on the glasses: a green rim glued to the camera while the wearer is slowed.
      const paint = document.createElement('canvas'); paint.width = paint.height = 256; const ink = paint.getContext('2d')!, fade = ink.createRadialGradient(128, 128, 104, 128, 128, 136); fade.addColorStop(0, 'rgba(120,217,85,0)'); fade.addColorStop(1, 'rgba(120,217,85,.55)'); ink.fillStyle = fade; ink.fillRect(0, 0, 256, 256);
      const texture = scope.own(new CanvasTexture(paint)); texture.colorSpace = SRGBColorSpace;
      const rim = showOnlyTo(new Mesh(scope.own(new PlaneGeometry(1.9, 1.15)), scope.own(new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false }))), 'wearer'); rim.position.z = -.6; rim.renderOrder = 880; rim.visible = false; mounted.camera.add(rim);
      setHeadset(mounted);
    } else {
      // Between turns the whole house sits in the upper part of the screen, clear of the card along the bottom.
      const rect = { ...CORNER }, at = { x: (PLAN.x0 + PLAN.x1) / 2, y: 0, z: (PLAN.z0 + PLAN.z1) / 2 + 2.6, span: 30 }; let drawn = '';
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, quality, far: 130, fov: 66,
        // The room's second view: the house with its lid off, seen from the south, gremlins and all.
        outside: { clearFog: true, rect, place(camera) { if (camera.fov !== 26) { camera.fov = 26; camera.updateProjectionMatrix(); } camera.position.set(at.x, at.y + at.span * 1.55, at.z + at.span * .9); camera.lookAt(at.x, at.y, at.z); } },
        frame(_nowMs, dt) {
          const game = latest.current.publicView, now = latest.current.serverNowMs(); if (!game) return;
          const pose = track.current.sample(now), { phase } = game.turn, playing = phase === 'live' || phase === 'paused', node = NODES[game.wearer.node], k = 1 - Math.exp(-dt * 5);
          // The shared avatar gives way to the game's own sleepwalker; the mirror still smooths the head for the main view.
          mirror.show(pose, dt); mirror.avatar.visible = false; who.head = pose ? head.set(pose.head.p[0], pose.head.p[1], pose.head.p[2]) : null;
          if (pose) {
            who.yaw = yawOf(pose.head.q); look.set(pose.head.q[0], pose.head.q[1], pose.head.q[2], pose.head.q[3]); aim.set(pose.ray.d[0], pose.ray.d[1], pose.ray.d[2]);
            const right = pose.palms?.right, other = pose.palms?.left; if (right) hand.set(right[0], right[1], right[2]); else hand.set(.34, -.34, -.62).applyQuaternion(look).add(head);
            who.hand = hand; who.aim = aim; who.lamp = other ? lamp.set(other[0], other[1] - .06, other[2]) : null;
          } else { head.set(node.x, node.y + 1.6, node.z); who.hand = who.aim = who.lamp = null; mirror.camera.position.copy(head); mirror.camera.rotation.set(0, 0, 0); }
          // The cutaway: a corner of the screen while someone is in the house, all of it between turns. It follows the
          // wearer, and leans in when something springs. Switched off, the TV gives nothing away to see-through glasses.
          mirror.inset = game.settings.tvMap; who.reveal = game.settings.tvMap; who.target = -1;
          const wide = canvas.current!.clientWidth / Math.max(1, canvas.current!.clientHeight), scare = playing && game.sprung && now - game.sprung.at < 2600 ? NODES[game.sprung.node] : null;
          const want = playing ? CORNER : { right: 0, bottom: 0, width: 1, aspect: wide }, sway = Math.sin(now / 9000);
          rect.right += (want.right - rect.right) * k; rect.bottom += (want.bottom - rect.bottom) * k; rect.width += (want.width - rect.width) * k; rect.aspect += (want.aspect - rect.aspect) * k;
          if (Math.abs(want.width - rect.width) < .004) Object.assign(rect, want);
          const x = scare ? (scare.x + head.x) / 2 : playing ? Math.max(7, Math.min(19.5, head.x)) : (PLAN.x0 + PLAN.x1) / 2 + sway * .8, z = scare ? (scare.z + head.z) / 2 : playing ? Math.max(5.5, Math.min(13, head.z)) : (PLAN.z0 + PLAN.z1) / 2 + 2.6, span = scare ? 10 : playing ? 14 : 30;
          // The floor the wearer is on sets the height, so the raised observatory and the sunken boiler room are framed alike.
          at.x += (x - at.x) * k; at.y += ((playing ? node.y : 0) - at.y) * k; at.z += (z - at.z) * k; at.span += (span - at.span) * k;
          const style = `right:${(rect.right * 100).toFixed(2)}%;bottom:${(rect.bottom * 100).toFixed(2)}%;width:${(rect.width * 100).toFixed(2)}%;aspect-ratio:${rect.aspect.toFixed(3)}`;
          if (style !== drawn && cut.current) { drawn = style; cut.current.style.cssText = style; }
          world.update(game, now, dt, who); fog.far = 22 - world.dark * 12; hear(game, now);
        },
        onReady: ready, onError: fail,
      });
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  // The DOM over the canvas follows the game at ten updates a second; the 3D reads every snapshot through `latest`.
  const shown = useSlowed(view, 100);
  if (wearer) return <><canvas ref={canvas} aria-label="The house, through the glasses"/><XrHeadsetPanel headset={headset} title="Wall Gremlins"/></>;
  const watching = shown?.turn.phase === 'live' || shown?.turn.phase === 'paused';
  return <><canvas ref={canvas} aria-label="The house, through the wearer’s eyes"/><XrMirrorFrame label={shown && watching ? shown.turn.wearerName === 'You' ? 'Through the glasses' : `Through ${shown.turn.wearerName}’s eyes` : 'Wall Gremlins'} live={!!shown?.pose && watching} inset={false}>
    {shown?.settings.tvMap && <div ref={cut} className="wg-cut" data-full={!watching}><span>{watching ? 'Inside the walls' : ''}</span></div>}
    {shown && <TvHud view={shown} serverNowMs={props.serverNowMs}/>}
  </XrMirrorFrame></>;
}
