/**
 * One scene component for both roles. The headset seat mounts the wearer's view (immersive session or stand-in): the house,
 * the lesson, the charms and the tuning panel are all drawn in the world, because a session shows no DOM. The TV mounts the
 * mirror: the same house through the wearer's eyes, and beside it a cutaway of the whole house with the gremlins running
 * through its walls, which takes the whole screen between turns.
 */
import { useEffect, useRef, useState } from 'react';
import { CanvasTexture, Color, Fog, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Scene, Shape, ShapeGeometry, SRGBColorSpace, Vector3, type WebGLRenderer } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XR_LAYERS, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, isStandInSeat, mountXrHeadset, mountXrMirror, showOnlyTo, unpackPose, useSlowed, yawOf, type XrHeadset, type XrPanelContent } from '../../../party-xr/src/client';
import { SOUNDS, bearing, panTo, soundFor } from './audio';
import { flinchWord } from './flinch';
import { COGS, headingTo, type House } from './house';
import { houseOf } from './houses/index';
import { TvHud } from './hud';
import { CHARMS, CHARM_KINDS, clock, finaleTitle, passLine, startHint, type Action, type GameEvent, type Settings, type View } from './model';
import { DEFAULT_TUNING, TUNABLES, formatTuning, storeTuning, storedTuning } from './tuning';
import { createWorld, type Who } from './world';
import { heldToys } from './hands';
import { lessonArrow, lessonTarget } from './lesson';

const NIGHT = new Color('#0b0916'), UP = new Vector3(0, 1, 0);
/** The cutaway's corner of the TV during a turn, as fractions of the screen. Between turns it fills the screen. */
const CORNER = { right: .014, bottom: .026, width: .37, aspect: 1.5 };
/** Which way to turn for something `turn` radians off the wearer's nose (positive is left), or '' when it is in view. */
const toward = (turn: number) => Math.abs(turn) < .6 ? '' : Math.abs(turn) > 2.2 ? 'Behind you!' : turn > 0 ? '◀ On your left!' : 'On your right! ▶';

/** What the wearer is told when something happens to them. Anything out of sight says which way to look. */
function bannerFor(event: GameEvent, view: View, house: House, turn: number): XrPanelContent | null {
  const name = view.gremlins.find(gremlin => gremlin.id === event.by)?.name ?? 'A gremlin', way = toward(turn);
  switch (event.kind) {
    case 'sprung': return way ? { title: way, tone: 'coral' } : null;
    case 'rattle': return way ? { title: way, lines: ['Something rattled its grille.'], tone: 'sky' } : null;
    case 'goo': return { title: 'Goo!', lines: ['Short hops until it wears off.'], tone: 'lime' };
    case 'decoy': return { title: 'A fake!', lines: [`${event.score} seconds lost. A fake has a bite out of its rim.`], tone: 'coral' };
    case 'lever': return { title: `The ${(house.machines[event.machine ?? 0]?.name ?? 'house').toLowerCase()} moved`, lines: [`${name} pulled a lever.`], tone: 'grape' };
    case 'dark': return { title: 'Lights out!', lines: ['Your lantern still works.'], tone: 'grape' };
    case 'caught': return { title: 'Laces tied!', lines: [`${name}’s clatterbug got you.`], tone: 'coral' };
    case 'cog': return { title: `Cog ${event.score} of ${COGS}`, tone: 'sun' };
    case 'awake': return { title: 'The house is awake!', lines: ['Follow the gold wisps to the Great Door.'], tone: 'sun' };
    case 'locked': return { title: 'Locked', lines: [`The Great Door wants ${event.score} more ${event.score === 1 ? 'cog' : 'cogs'}.`], tone: 'coral' };
    case 'open': return { title: 'The Great Door opens!', tone: 'lime' };
    case 'snatched': return { title: 'Pickpocketed!', lines: [`${name} put a cog back in the house.`], tone: 'coral' };
    case 'spotted': return { title: 'Caught red-pawed!', lines: [`${name} keeps its paws to itself.`], tone: 'lime' };
    case 'bonk': return !event.by ? null : event.hit === 'gremlin' ? { title: 'Bonk!', lines: [`${name} is seeing stars.`], tone: 'lime' } : event.hit === 'boo' ? { title: 'Trap sprung safely', lines: [`That was ${name}’s.`], tone: 'lime' } : event.hit === 'decoy' ? { title: 'Fake popped', tone: 'lime' } : event.hit === 'bug' ? { title: 'Bug flipped', tone: 'lime' } : null;
    case 'flinch': return { eyebrow: `Flinch ${event.score}`, title: flinchWord(event.score ?? 0), tone: 'sky' };
    default: return null;
  }
}
declare global { interface Window { /** Read-only peek for QA scripts and the demo driver: the latest public view, the house on show so a script can find its way, and (in the glasses) where each in-world button is and what the ray is on. */ __wallGremlins?: { readonly view: View | null; readonly house: House; route(from: number, to: number): number[] | null; hops(node: number): number[]; buttons?(): Record<string, number[]>; /** In the glasses: what the wearer's ray is on this frame. */ aim?: { on: 'nothing' | 'wisp' | 'gremlin' | 'trap' | 'bug'; ref: number; button: boolean }; /** Draw calls and triangles of the last whole frame: both eyes in the glasses, the mirror and the cutaway on the TV. */ cost?: { calls: number; triangles: number } } } }
export default function HouseScene(props: SceneViewProps<Settings, View>) {
  const canvas = useRef<HTMLCanvasElement>(null), cut = useRef<HTMLDivElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), fog = new Fog(NIGHT, 4, 22), world = createWorld(scope), sfx = new XrSfx(SOUNDS);
    scene.background = NIGHT; scene.fog = fog; scene.add(world.group); scope.defer(() => sfx.dispose());
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const showing = () => houseOf(latest.current.publicView?.turn.house ?? 0);
    const peek: NonNullable<Window['__wallGremlins']> = { get view() { return latest.current.publicView; }, get house() { return showing(); }, route: (from: number, to: number) => { const game = latest.current.publicView; return game && showing().route(from, to, game.machines); }, hops: (node: number) => { const game = latest.current.publicView; return game ? showing().hops(node, game.machines, latest.current.serverNowMs() < game.wearer.gooUntil ? 1 : 2, game.tuning.reach) : []; } };
    window.__wallGremlins = peek; scope.defer(() => { if (window.__wallGremlins === peek) delete window.__wallGremlins; });
    let counts: WebGLRenderer['info'] | null = null; const counted = (renderer: WebGLRenderer) => { counts = renderer.info; counts.autoReset = false; }, count = () => { if (counts) { peek.cost = { calls: counts.render.calls, triangles: counts.render.triangles }; counts.reset(); } };
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error), send = (action: Action) => void latest.current.sendAction(action);
    // The shell-wide graphics preference (also how software-rendered QA keeps frames cheap).
    const head = new Vector3(), fit = heldToys(), look = new Quaternion(), who: Who = { head, yaw: 0, hand: null, aim: null, lamp: null, target: -1, reveal: false };
    const left = new Map<string, number>(), arrived = new Map<string, number>(); let heard = -1, turnHeard = -1, wasDark = false, second = -1, beat = 0;
    /** Play each new thing once, from its direction and distance; `tell` also shows events to the wearer. */
    const hear = (game: View, house: House, now: number, tell?: (event: GameEvent, turn: number) => void) => {
      const from = (x: number, z: number, gain = 1) => ({ pan: panTo(head.x, head.z, who.yaw, x, z), gain: gain * Math.max(.3, 1 - Math.hypot(x - head.x, z - head.z) / 22) });
      if (game.turn.id !== turnHeard) { turnHeard = game.turn.id; heard = game.events.at(-1)?.id ?? heard; }
      for (const event of game.events) {
        if (event.id <= heard) continue; heard = event.id;
        if (event.kind === 'boo' && (game.turn.gentle || game.cal?.step !== 'boo')) continue;
        const machine = event.kind === 'lever' ? house.machines[event.machine ?? 0] : undefined, node = house.nodes[event.node ?? -1], spot = machine ? machine.at : node ? [node.x, node.z] : [head.x, head.z], name = soundFor(event, machine?.kind), turn = bearing(head.x, head.z, who.yaw, spot[0], spot[1]);
        // The drum roll and the combo fanfare are the room's. A scare creaks for a quarter second before it lets go.
        if (event.kind === 'sprung') { sfx.play('creak', from(spot[0], spot[1])); const at = from(spot[0], spot[1]); setTimeout(() => { if (!scope.signal.aborted) sfx.play(name!, at); }, 250); }
        else if (name && !(wearer && (event.kind === 'flinch' || event.kind === 'combo'))) sfx.play(name, from(spot[0], spot[1], event.kind === 'placed' ? .5 : 1));
        tell?.(event, turn);
      }
      // The walls: a scurry when a gremlin sets off, a rattle of the grille when it arrives.
      for (const gremlin of game.gremlins) {
        const gone = house.vents[gremlin.from], here = house.vents[gremlin.vent]; if (!gone || !here) continue;
        if (gremlin.leftAt && left.get(gremlin.id) !== gremlin.leftAt) { left.set(gremlin.id, gremlin.leftAt); if (now - gremlin.leftAt < 700) sfx.play('scurry', from(gone.x, gone.z)); }
        if (gremlin.arriveAt && now >= gremlin.arriveAt && arrived.get(gremlin.id) !== gremlin.arriveAt) { arrived.set(gremlin.id, gremlin.arriveAt); if (now - gremlin.arriveAt < 700) sfx.play('rattle', from(here.x, here.z)); }
      }
      const dark = now < game.darkUntil, live = game.turn.phase === 'live', seconds = Math.ceil(game.turn.remainingMs / 1000); if (wasDark && !dark) sfx.play('light'); wasDark = dark;
      if (live && seconds <= 10 && seconds !== second) { second = seconds; sfx.play('tick'); }
      // Dread: a heartbeat through the last half minute and once the house is awake, quicker as the clock runs down.
      if (live && (seconds <= 30 || game.awake) && now >= beat) { beat = now + Math.max(520, Math.min(1100, 520 + seconds * 20)); sfx.play('heart', { gain: seconds <= 10 ? 1 : .7 }); }
    };
    if (wearer) {
      const me = props.players.find(player => player.id === props.playerId) ?? {}, offset = new Vector3();
      let faced = -1, hopSeen = -1, phaseSeen = '', shown = '', sightKey = '', sight: boolean[] = [], pick = 0, ref = 0, miss = 1, reach = 3, hinted = false, pressedAt = -1e9, tuning = false, item = 0, tuned = '', grabbing = '', offered = false;
      /** Offer something to the pointing ray: the best is whichever is nearest its own generous cone's centre, so a wobbly pinch still lands. */
      const offer = (ray: { o: readonly number[]; d: readonly number[] }, x: number, y: number, z: number, cone: number, kind: number, id: number) => {
        const dx = x - ray.o[0], dy = y - ray.o[1], dz = z - ray.o[2], distance = Math.hypot(dx, dy, dz), along = (dx * ray.d[0] + dy * ray.d[1] + dz * ray.d[2]) / distance, off = Math.acos(Math.min(1, along)) / cone;
        if (along > 0 && off < miss) { pick = kind; ref = id; miss = off; reach = distance; }
      };
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, session: { prefer: 'vr', features: ['hand-tracking'] }, standIn: isStandInSeat(me), frameOf: scene, far: 90, configure: counted,
        frame(frame) {
          count();
          const game = latest.current.publicView, now = latest.current.serverNowMs(); if (!game) return;
          const house = houseOf(game.turn.house), { phase } = game.turn, live = phase === 'live', prep = phase === 'ready', input = frame.input, local = frame.local, self = game.wearer, node = house.nodes[self.node] ?? house.nodes[house.start], was = house.nodes[self.from] ?? node, rig = mounted.rig, lesson = prep ? game.lesson : null, cal = game.cal, tune = game.tuning;
          scene.background = frame.passthrough ? null : NIGHT;
          // The glasses keep the owner's numbers between evenings: offered once to a room that has none, saved whenever they change.
          if (!offered) { offered = true; const kept = storedTuning(); if (Object.keys(kept).length && JSON.stringify(tune) === JSON.stringify(DEFAULT_TUNING)) send({ k: 'tune', values: kept }); }
          const numbers = JSON.stringify(tune); if (numbers !== tuned) { tuned = numbers; storeTuning(tune); face.position.z = 1.5 - tune.hud / 100; face.scale.setScalar(tune.hud / 150 * tune.size / 100); }
          // A new turn faces the wearer into the room they start in, once, while they are still reading the first card. Every
          // blink puts the wearer's own head over the hop spot, wherever in their real room they have drifted to; so does
          // coming back into a session, whose floor may not be where the last one's was.
          const inHouse = prep || live || phase === 'paused', fresh = input.worn && game.turn.id !== faced && inHouse;
          if (fresh || frame.resumed && inHouse) {
            const room = house.nodes.filter(spot => spot.room === node.room && spot !== node), mx = room.reduce((sum, spot) => sum + spot.x, 0) / (room.length || 1), mz = room.reduce((sum, spot) => sum + spot.z, 0) / (room.length || 1);
            rig.rotation.y = (room.length ? headingTo(node.x, node.z, mx, mz) : 0) - yawOf(local.head.q);
            if (fresh) { faced = game.turn.id; hinted = false; }
            tuning = false;
          }
          if (fresh || self.hopAt !== hopSeen || frame.resumed) { hopSeen = self.hopAt; offset.set(local.head.p[0], 0, local.head.p[2]).applyAxisAngle(UP, rig.rotation.y); mounted.teleported(); }
          const t = !reduced.matches && game.settings.comfort === 'glide' && self.hopAt ? Math.min(1, Math.max(0, (now - self.hopAt) / tune.glide)) : 1, glide = t * t * (3 - 2 * t);
          rig.position.set(was.x + (node.x - was.x) * glide - offset.x, was.y + (node.y - was.y) * glide, was.z + (node.z - was.z) * glide - offset.z);
          head.set(local.head.p[0], local.head.p[1], local.head.p[2]).applyAxisAngle(UP, rig.rotation.y).add(rig.position); who.yaw = yawOf(local.head.q) + rig.rotation.y;
          Object.assign(who, fit(head, look.set(...input.head.q), input.ray.d, input.selectHand, input.hands.left?.palm, input.hands.right?.palm));
          // What the ray is on: a wisp to blink to, a gremlin at its grille, a trap or a fake the lantern has shown up, a clatterbug.
          const key = `${house.index}/${self.node}/${game.machines.join('')}`, cone = tune.cone / 100;
          if (key !== sightKey) { sightKey = key; sight = house.nodes.map((_, index) => house.sees(self.node, index, game.machines)); }
          // Before the clock starts the house answers a pinch only while the lesson asks for one: once the charms are up, they are all there is to pinch.
          const learning = prep && !cal && !tuning && !!lesson && lesson.step < 3; pick = 0; miss = 1; reach = 3;
          if ((live || learning) && !frame.hover && !game.openAt) {
            for (const trap of game.traps) if (trap.kind !== 'goo' && sight[trap.node] && world.lit(trap.node)) {
              const spot = house.nodes[trap.node], prop = house.propSpots[trap.node], room = house.room[spot.room];
              if (trap.kind === 'decoy') offer(input.ray, spot.x, spot.y + 1.25, spot.z, .2 * cone, 3, trap.id); else offer(input.ray, prop[0], trap.boo === 'spider' ? room.y + room.h - .25 : room.y + .5, prop[1], .2 * cone, 3, trap.id);
            }
            if (live || lesson?.step === 0) for (const hop of world.reach) if (!game.traps.some(trap => trap.kind === 'decoy' && trap.node === hop && world.lit(hop))) offer(input.ray, house.nodes[hop].x, house.nodes[hop].y + 1.05, house.nodes[hop].z, .3 * cone, 1, hop);
            for (let i = 0; live && i < game.gremlins.length; i++) { const gremlin = game.gremlins[i], vent = house.vents[gremlin.vent]; if (vent && now >= gremlin.arriveAt && now >= gremlin.safeUntil && sight[vent.node]) offer(input.ray, vent.x + vent.nx * .1, vent.y, vent.z + vent.nz * .1, (now < gremlin.peekUntil || game.grab?.by === gremlin.id ? .26 : .17) * cone, 2, i); }
            // The lesson's straw gremlin, once it is hanging out of its vent.
            if (lesson?.step === 1) { lessonTarget(target, house, lesson, world.reach); offer(input.ray, target.x, target.y, target.z, .3 * cone, 2, -1); }
            for (const bug of game.bugs) if (!bug.flippedAt) offer(input.ray, bug.x, bug.y + .2, bug.z, .24 * cone, 4, bug.id);
          }
          who.target = pick === 1 ? ref : -1; who.reveal = false; peek.aim = { on: (['nothing', 'wisp', 'gremlin', 'trap', 'bug'] as const)[pick], ref, button: !!frame.hover };
          world.update(game, now, frame.dtSeconds, who); fog.far = 22 - world.dark * 12;
          // See-through glasses cannot show dark: lights out dims the house there instead of hiding it.
          if (frame.passthrough) { world.shared.house.value = Math.max(world.shared.house.value, .5); world.fx.lamps.value = Math.max(world.fx.lamps.value, .5); fog.far = 22; }
          if (!frame.hover && (live || learning)) mounted.ui.point(input.ray, reach, pick ? 'valid' : 'idle', input.rayFrom === 'hand');
          cue.visible = false;
          if (learning && !pick && lessonTarget(target, house, lesson, world.reach)) {
            const lens = mounted.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5];
            const { x, y, angle } = lessonArrow(target.sub(head).applyQuaternion(look.invert()), wide, tall);
            cue.position.set(x, y, -1); cue.rotation.z = angle; cue.scale.setScalar(Math.min(1.2, wide * 2, tall * 1.9)); cue.visible = true;
          }
          // One pinch is one thing: a second inside the owner's pinch wait is the same pinch bouncing.
          if (input.pressed && !frame.uiUsed && !game.openAt && frame.nowMs - pressedAt >= tune.pinch && (live || learning)) {
            pressedAt = frame.nowMs;
            if (pick === 1) { if (now >= self.hopReadyAt && now >= self.tiedUntil) { sfx.play('hop'); send({ k: 'hop', turn: game.turn.id, node: ref }); } }
            // Anything else gets the glove; a pinch at nothing still throws it, because that is fun.
            else if (now >= self.bonkReadyAt) { sfx.play('glove'); send(pick === 2 ? { k: 'bonk', turn: game.turn.id, hit: 'gremlin', id: ref < 0 ? 'lesson' : game.gremlins[ref].id } : pick === 3 ? { k: 'bonk', turn: game.turn.id, hit: 'trap', id: ref } : pick === 4 ? { k: 'bonk', turn: game.turn.id, hit: 'bug', id: ref } : { k: 'bonk', turn: game.turn.id, hit: 'nothing' }); }
          }
          // Everything the wearer reads is in the scene: the clock above the line of sight, news below it, the middle kept for aiming.
          const remaining = game.turn.remainingMs, seconds = Math.ceil(remaining / 1000), name = game.turn.wearerName, tied = now < self.tiedUntil, gooey = now < self.gooUntil, taught = !lesson || lesson.step === 3, choosing = prep && !cal && !tuning && taught;
          timer.mesh.visible = live || phase === 'paused'; coach.mesh.visible = prep && !cal && !tuning; card.mesh.visible = !timer.mesh.visible && (!prep || !!cal); again.mesh.visible = phase === 'finale'; rim.visible = live && gooey;
          for (const button of charms) button.mesh.visible = choosing; gentle.mesh.visible = tuner.mesh.visible = choosing; panel.visible = prep && !cal && tuning;
          skip.mesh.visible = learning; stop.mesh.visible = !!cal; keys[4].mesh.visible = !game.turn.gentle;
          coach.mesh.position.set(learning ? -.17 : 0, learning ? .44 : .27, 0);
          const standIn = input.mode === 'standin', start = prep && !cal ? startHint(game.turn, now) : '';
          const state = `${phase}${seconds}${self.cogs}${game.awake}${tied}${gooey}${game.turn.id}${game.recap?.score}${lesson?.step}${game.turn.gentle}${game.turn.charm}${cal?.step}${cal?.n}${tuning}${item}${numbers}${standIn}${start}${game.recap?.next}`;
          if (state !== shown) {
            shown = state;
            if (timer.mesh.visible) timer.set({ eyebrow: tied ? 'Laces tied!' : gooey ? 'Gooey: short hops' : game.awake ? 'To the Great Door!' : `Cogs ${self.cogs} of ${COGS}`, title: clock(remaining), progress: remaining / game.turn.totalMs, tone: seconds <= 10 ? 'coral' : game.awake ? 'lime' : 'sun' });
            if (coach.mesh.visible) {
              const look = 'Look with arrows, right-drag or two fingers.';
              coach.set(!taught ? lesson!.step === 0
                ? { eyebrow: `1 of 3 · Keep feet still · ${start}`, title: standIn ? 'Click or tap a wisp to blink' : 'Point at a glowing wisp', lines: [standIn ? look : 'Pinch thumb to index finger to blink there.'], tone: 'sky' }
                : lesson!.step === 1 ? { eyebrow: `2 of 3 · Your glove · ${start}`, title: standIn ? 'Click or tap the gremlin' : 'Aim at the gremlin', lines: [standIn ? look : 'Pinch to bonk it with your glove.'], tone: 'sun' }
                : { eyebrow: `3 of 3 · Your lantern · ${start}`, title: standIn ? 'Click or tap the bitten cog' : 'Point at the fake cog', lines: [standIn ? look : 'A bite in the rim! Pinch to pop it.'], tone: 'lime' }
                : { eyebrow: `${name === 'You' ? 'Your turn' : name} · ${start}`, title: standIn ? 'Click or tap a charm to start' : 'Pinch a charm to start', lines: [`Find ${COGS} cogs to wake the Great Door, then get out.`], tone: 'lime' });
            }
            if (cal) stop.set({ title: cal.step === 'done' ? 'Done' : 'Stop calibration', tone: 'cream' });
            if (card.mesh.visible) card.set(cal ? cal.step === 'look' ? { eyebrow: 'Flinch meter · 3 scare cues', title: 'Look around calmly', lines: ['Keep your feet still. Flinch in place on each cue.', standIn ? 'Click or tap Stop to end early.' : 'Point at Stop and pinch to end early.'], tone: 'sky' } : cal.step === 'wait' ? { eyebrow: `Cue ${cal.n + 1} of 3`, title: 'Wait for it…', lines: ['Keep your feet still.'], tone: 'sky' } : cal.step === 'boo' ? { eyebrow: `Cue ${cal.n + 1} of 3`, title: 'Boo! Flinch in place', lines: ['Keep your feet still.'], tone: 'coral' } : { eyebrow: 'Meter set', title: cal.result ? `Flinches score ${cal.result.jumps.join(', ')}` : 'Done', lines: cal.result ? [`Looking about scores ${cal.result.look}.`] : [], tone: 'lime' }
              : phase === 'handoff' ? { eyebrow: `Turn ${game.turn.index + 1} of ${game.turn.count} · ${house.name}`, title: name === 'You' ? 'Get ready' : `${name}, you’re up`, lines: ['Glasses on. The house is waiting.'], tone: 'sky' }
              : phase === 'recap' && game.recap ? { eyebrow: game.recap.wearerName === 'You' ? 'Your turn' : `${game.recap.wearerName}’s turn`, title: game.recap.escaped ? `Out in ${clock(game.recap.ms)}!` : 'Time’s up', lines: [`${game.recap.cogs} of ${COGS} cogs · ${game.recap.score} points`], footer: passLine(game), tone: game.recap.escaped ? 'lime' : 'coral' }
              : { eyebrow: 'That’s the evening', title: finaleTitle(game), lines: game.standings.slice(0, 4).map(row => `${row.rank}. ${row.name}  ${row.total}`), tone: 'sun' });
            gentle.enabled = game.settings.scares;
            gentle.set({ title: game.turn.gentle ? 'Gentle turn on' : 'Gentle turn off', lines: [game.turn.gentle ? 'No jump scares for you.' : 'Jump scares are on.'], tone: game.turn.gentle ? 'lime' : 'grape' });
            const entry = TUNABLES[item]; dial.set({ eyebrow: `Tuning ${item + 1} of ${TUNABLES.length} · ${start}`, title: `${entry.label}: ${formatTuning(entry, tune[entry.key])}`, lines: [`Raise if ${entry.raise}.`, `Lower if ${entry.lower}.`], tone: 'sky' });
          }
          if (phase !== phaseSeen) { phaseSeen = phase; if (phase === 'paused') banner.hold({ title: 'Paused', lines: ['Waiting for the glasses.'], tone: 'sky' }); else banner.hide(); if (phase === 'live') { sfx.play('go'); banner.show({ eyebrow: game.turn.charm ? CHARMS[game.turn.charm].name : undefined, title: 'Go! Find the cogs', lines: game.turn.rookie && name !== 'You' ? ['First turn: 30 seconds extra.'] : [], tone: 'sun' }, frame.nowMs, 3000); } }
          // One reminder in play, the first time a gremlin shows itself in sight.
          if (live && !hinted && self.hopAt && now - self.hopAt > 1500 && game.gremlins.some(gremlin => now < gremlin.peekUntil && sight[house.vents[gremlin.vent]?.node ?? -1])) { hinted = true; banner.show({ title: 'A gremlin!', lines: [standIn ? 'Click or tap it to bonk it.' : 'Point at it and pinch.'], tone: 'sun' }, frame.nowMs, 3000); }
          // A paw in the pocket stays on the banner, with the way to look, until it is seen off or gets away.
          const grab = live ? game.grab : null, thief = grab && house.vents[grab.vent], way = thief ? toward(bearing(head.x, head.z, who.yaw, thief.x, thief.z)) || 'Look at it!' : '';
          if (way !== grabbing) { grabbing = way; if (way) banner.hold({ eyebrow: 'A paw in your pocket!', title: way, tone: 'coral' }); else if (phase !== 'paused') banner.hide(); }
          if (!latest.current.connected) banner.hold({ title: 'Connection lost', lines: ['Reconnecting…'], tone: 'coral' });
          hear(game, house, now, (event, turn) => { const content = grab ? null : bannerFor(event, game, house, turn); if (content) banner.show(content, frame.nowMs); });
          banner.update(frame.nowMs);
        },
        onPose: packed => latest.current.setInput(packed), onReady: ready, onError: fail,
      });
      // Everything the wearer reads hangs in one frame at the owner's HUD distance, scaled so it always looks the same size.
      const { ui, hud } = mounted, face = new Group(), panel = new Group(), turn = () => latest.current.publicView?.turn.id ?? -1; hud.group.add(face); face.add(panel);
      const timer = ui.panel(.5, .17), coach = ui.panel(.92, .24), card = ui.panel(1, .5), banner = new XrBanner(ui.panel(.8, .2));
      const target = new Vector3(), arrow = scope.own(new ShapeGeometry(new Shape().moveTo(.055, 0).lineTo(-.04, .045).lineTo(-.02, 0).lineTo(-.04, -.045).closePath()));
      const cue = new Group();
      for (const [i, color] of ['#05071a', '#ffd24a'].entries()) {
        const layer = new Mesh(arrow, scope.own(new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
        layer.renderOrder = 935 + i; layer.scale.setScalar(i ? 1 : 1.25); cue.add(layer);
      }
      cue.visible = false; mounted.camera.add(showOnlyTo(cue, 'wearer'));
      // Keep Skip up beside the prompt, clear of the wisps under the wearer's gaze.
      const skip = ui.button(.3, .2, { title: 'Skip lesson', tone: 'cream' }, () => send({ k: 'skip', turn: turn() }));
      const stop = ui.button(.62, .2, {}, () => send({ k: 'calibrate', turn: turn(), on: false }));
      skip.mesh.position.set(.47, .44, 0); stop.mesh.position.set(0, -.34, 0);
      skip.mesh.visible = stop.mesh.visible = false; face.add(skip.mesh, stop.mesh);
      const again = ui.button(.6, .24, { title: 'Play again', tone: 'lime' }, () => send({ k: 'again', turn: turn() }));
      const charms = CHARM_KINDS.map((charm, index) => { const button = ui.button(.38, .32, { title: CHARMS[charm].name, lines: [CHARMS[charm].hint], tone: (['sky', 'sun', 'coral'] as const)[index] }, () => { sfx.play('charm'); send({ k: 'start', turn: turn(), charm }); }); button.mesh.position.set((index - 1) * .41, -.02, 0); return button; });
      const gentle = ui.button(.46, .2, {}, () => { const game = latest.current.publicView; if (game) send({ k: 'gentle', turn: game.turn.id, on: !game.turn.gentle }); });
      const tuner = ui.button(.46, .2, { title: 'Tune the glasses', lines: ['Sizes, distances, the flinch meter.'], tone: 'cream' }, () => { tuning = true; hold(); });
      // The tuning panel: one number at a time, with what to watch for, and big buttons.
      // An open panel holds the turn: every touch of it tells the room somebody is still tuning.
      const hold = () => send({ k: 'tune', values: {} }), dial = ui.panel(.96, .34), step = (by: number) => () => { const game = latest.current.publicView, entry = TUNABLES[item]; if (game) send({ k: 'tune', values: { [entry.key]: game.tuning[entry.key] + by * entry.step } }); };
      const keys = [ui.button(.36, .24, { title: '−', tone: 'sky' }, step(-1)), ui.button(.36, .24, { title: '+', tone: 'sky' }, step(1)), ui.button(.3, .2, { title: '◀ Last', tone: 'cream' }, () => { item = (item + TUNABLES.length - 1) % TUNABLES.length; hold(); }), ui.button(.3, .2, { title: 'Next ▶', tone: 'cream' }, () => { item = (item + 1) % TUNABLES.length; hold(); }),
        ui.button(.3, .2, { title: 'Set flinch', lines: ['3 scare cues'], tone: 'grape' }, () => { tuning = false; send({ k: 'calibrate', turn: turn(), on: true }); }), ui.button(.3, .2, { title: 'Done', tone: 'lime' }, () => { tuning = false; hold(); })];
      dial.mesh.position.set(0, .14, 0); keys[0].mesh.position.set(-.3, -.19, 0); keys[1].mesh.position.set(.3, -.19, 0); keys.slice(2).forEach((button, index) => button.mesh.position.set((index - 1.5) * .32, -.44, 0)); panel.add(dial.mesh, ...keys.map(button => button.mesh));
      timer.mesh.position.set(0, .23, 0); coach.mesh.position.set(0, .27, 0); card.mesh.position.set(0, .04, 0); banner.panel.mesh.position.set(0, -.22, .04); again.mesh.position.set(0, -.36, 0); gentle.mesh.position.set(-.25, -.32, 0); tuner.mesh.position.set(.25, -.32, 0);
      face.add(timer.mesh, coach.mesh, card.mesh, banner.panel.mesh, again.mesh, gentle.mesh, tuner.mesh, ...charms.map(button => button.mesh));
      peek.buttons = () => { const found: Record<string, number[]> = {}, at = new Vector3(); for (const [name, button] of [...CHARM_KINDS.map((charm, index) => [charm, charms[index]] as const), ['skip', skip] as const, ['stop', stop] as const, ['gentle', gentle] as const, ['tune', tuner] as const, ['again', again] as const, ...(['minus', 'plus', 'last', 'next', 'calibrate', 'done'] as const).map((name, index) => [name, keys[index]] as const)]) { let seen = button.enabled && button.mesh.visible; button.mesh.traverseAncestors(parent => { seen &&= parent.visible; }); if (seen) { button.mesh.getWorldPosition(at); found[name] = [at.x, at.y, at.z]; } } return found; };
      // Goo on the glasses: a green rim glued to the camera while the wearer is slowed.
      const paint = document.createElement('canvas'); paint.width = paint.height = 256; const ink = paint.getContext('2d')!, fade = ink.createRadialGradient(128, 128, 104, 128, 128, 136); fade.addColorStop(0, 'rgba(120,217,85,0)'); fade.addColorStop(1, 'rgba(120,217,85,.55)'); ink.fillStyle = fade; ink.fillRect(0, 0, 256, 256);
      const texture = scope.own(new CanvasTexture(paint)); texture.colorSpace = SRGBColorSpace;
      const rim = showOnlyTo(new Mesh(scope.own(new PlaneGeometry(1.9, 1.15)), scope.own(new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false }))), 'wearer'); rim.position.z = -.6; rim.renderOrder = 880; rim.visible = false; mounted.camera.add(rim);
      setHeadset(mounted);
    } else {
      // Between turns the whole house sits in the upper part of the screen, clear of the card along the bottom.
      const first = showing().plan, rect = { ...CORNER }, at = { x: (first.x0 + first.x1) / 2, y: 0, z: (first.z0 + first.z1) / 2 + 2.6, span: 30 }; let drawn = '';
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, far: 130, fov: 66, configure: counted,
        // The room's second view: the house with its lid off, seen from the south, gremlins and all.
        outside: { clearFog: true, rect, place(camera) { camera.layers.disable(XR_LAYERS.backdrop); if (camera.fov !== 26) { camera.fov = 26; camera.updateProjectionMatrix(); } camera.position.set(at.x, at.y + at.span * 1.55, at.z + at.span * .9); camera.lookAt(at.x, at.y, at.z); } },
        frame(_nowMs, dt) {
          count();
          const game = latest.current.publicView, now = latest.current.serverNowMs(); if (!game) return;
          const house = houseOf(game.turn.house), plan = house.plan, pose = track.current.sample(now), { phase } = game.turn, playing = phase === 'live' || phase === 'paused' || phase === 'ready' && !!pose, node = house.nodes[game.wearer.node] ?? house.nodes[house.start], k = reduced.matches ? 1 : 1 - Math.exp(-dt * 5);
          // The shared avatar gives way to the game's own sleepwalker; the mirror still smooths the head for the main view.
          mirror.show(pose, dt); mirror.avatar.visible = false; who.head = pose ? head.set(pose.head.p[0], pose.head.p[1], pose.head.p[2]) : null;
          if (pose) {
            who.yaw = yawOf(pose.head.q);
            Object.assign(who, fit(mirror.camera.position, mirror.camera.quaternion, pose.ray.d, pose.selectHand, pose.palms?.left, pose.palms?.right));
          } else { head.set(node.x, node.y + 1.6, node.z); who.hand = who.aim = who.lamp = null; mirror.camera.position.copy(head); mirror.camera.rotation.set(0, 0, 0); }
          // The cutaway: a corner of the screen while someone is in the house, all of it between turns. It follows the
          // wearer and leans in when something springs, a machine moves, a paw goes for a pocket or the Great Door opens. A wearer in
          // see-through glasses can see the TV, so then it shows nothing they must not know: no cutaway while they play.
          mirror.inset = !(game.hush && playing); who.reveal = !game.hush; who.target = -1;
          const wide = canvas.current!.clientWidth / Math.max(1, canvas.current!.clientHeight), thief = house.vents[game.grab?.vent ?? -1], way = game.openAt ? house.nodes[house.exit] : null;
          const follow = playing && !reduced.matches;
          const sprung = follow && game.sprung && now - game.sprung.at < 2600 ? house.nodes[game.sprung.node] : null, pulled = follow && !sprung ? game.events.filter(event => event.kind === 'lever' && now - event.at < 3400).at(-1) : undefined, works = pulled && house.machines[pulled.machine ?? 0];
          const scare = !follow || works ? null : sprung ?? thief ?? way;
          const want = playing ? CORNER : { right: 0, bottom: 0, width: 1, aspect: wide }, sway = reduced.matches ? 0 : Math.sin(now / 9000), midX = (plan.x0 + plan.x1) / 2, midZ = (plan.z0 + plan.z1) / 2, clamp = (value: number, low: number, high: number, mid: number) => low > high ? mid : Math.max(low, Math.min(high, value));
          rect.right += (want.right - rect.right) * k; rect.bottom += (want.bottom - rect.bottom) * k; rect.width += (want.width - rect.width) * k; rect.aspect += (want.aspect - rect.aspect) * k;
          if (Math.abs(want.width - rect.width) < .004) Object.assign(rect, want);
          const x = works ? works.at[0] : scare ? (scare.x + head.x) / 2 : follow ? clamp(head.x, plan.x0 + 8, plan.x1 - 8, midX) : midX + sway * .8, z = works ? works.at[1] : scare ? (scare.z + head.z) / 2 : follow ? clamp(head.z, plan.z0 + 6.5, plan.z1 - 6.5, midZ) : midZ + 2.6, span = works || scare ? 10 : follow ? 14 : Math.max((plan.x1 - plan.x0) * 1.02, (plan.z1 - plan.z0) * 1.5);
          // The floor the wearer is on sets the height, so a raised room and a sunken one are framed alike.
          at.x += (x - at.x) * k; at.y += ((follow ? node.y : 0) - at.y) * k; at.z += (z - at.z) * k; at.span += (span - at.span) * k;
          const style = `right:${(rect.right * 100).toFixed(2)}%;bottom:${(rect.bottom * 100).toFixed(2)}%;width:${(rect.width * 100).toFixed(2)}%;aspect-ratio:${rect.aspect.toFixed(3)}`;
          if (style !== drawn && cut.current) { drawn = style; cut.current.style.cssText = style; }
          world.update(game, now, dt, who); fog.far = 22 - world.dark * 12; hear(game, house, now);
        },
        onReady: ready, onError: fail,
      });
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  // The DOM over the canvas follows the game at ten updates a second; the 3D reads every snapshot through `latest`.
  const shown = useSlowed(view, 100);
  if (wearer) return <><canvas ref={canvas} aria-label="The house, through the glasses"/><XrHeadsetPanel headset={headset} title="Wall Gremlins" controls="Click a glowing wisp to hop. Click traps or peeking gremlins to bonk them. Turn with a right drag, two fingers or arrow keys. Look at a thieving paw to stop it."/></>;
  const watching = !!shown && (shown.turn.phase === 'live' || shown.turn.phase === 'paused' || shown.turn.phase === 'ready' && !!shown.pose);
  return <><canvas ref={canvas} aria-label="The house, through the wearer’s eyes"/><XrMirrorFrame label={shown && watching ? shown.turn.wearerName === 'You' ? 'Through the glasses' : `Through ${shown.turn.wearerName}’s eyes` : 'Wall Gremlins'} live={!!shown?.pose && watching} inset={false}>
    {shown && !(shown.hush && watching) && <div ref={cut} className="wg-cut" data-full={!watching}><span>{watching ? 'Inside the walls' : ''}</span></div>}
    {shown && <TvHud view={shown} house={houseOf(shown.turn.house)} watching={watching} serverNowMs={props.serverNowMs}/>}
  </XrMirrorFrame></>;
}
