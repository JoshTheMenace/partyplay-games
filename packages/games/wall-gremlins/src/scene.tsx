/**
 * One scene component for both roles. The headset seat mounts the wearer's view (immersive session or stand-in); the TV
 * mounts the mirror, which draws the same maze from the wearer's mirrored head pose plus a view from above.
 */
import { useEffect, useRef, useState } from 'react';
import { CanvasTexture, ConeGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SRGBColorSpace, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, isStandInSeat, mountXrHeadset, mountXrMirror, showOnlyTo, unpackPose, useSlowed, yawOf, type XrHeadset, type XrPanelContent } from '../../../party-xr/src/client';
import { SOUNDS, panOf, soundFor } from './audio';
import { TvHud } from './hud';
import { clock, type GameEvent, type Settings, type View } from './model';
import { SYMBOLS } from './symbols';
import { buildWorld, type Target } from './world';

/** What the wearer is told when something happens to them. */
function bannerFor(event: GameEvent, view: View): XrPanelContent | null {
  switch (event.kind) {
    case 'pop': return { title: 'Fake wall!', tone: 'lime' };
    case 'slimed': return { title: 'Slimed!', lines: ['Short hops for a while.'], tone: 'lime' };
    case 'decoy': return { title: 'Wrong door!', lines: [`${event.score} seconds lost.`], tone: 'coral' };
    case 'twist': return { title: 'The walls moved', tone: 'grape' };
    case 'dark': return { title: 'Lights out!', tone: 'grape' };
    case 'key': return { title: 'Got the key!', lines: [`Find the door with the ${SYMBOLS[view.symbol % SYMBOLS.length].name}.`], tone: 'sun' };
    case 'locked': return { title: 'Locked', lines: ['Find the key first.'], tone: 'coral' };
    case 'flinch': return event.score ? { title: `Flinch ${event.score}`, tone: 'sky' } : null;
    default: return null;
  }
}
declare global { interface Window { /** Read-only peek for QA scripts and the demo driver: the latest public view. */ __wallGremlins?: { readonly view: View | null } } }
export default function MazeScene(props: SceneViewProps<Settings, View>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), world = buildWorld(scope, scene, wearer ? 'wearer' : 'room'), sfx = new XrSfx(SOUNDS), head = new Vector3(7, 1.6, 7);
    scope.defer(() => sfx.dispose());
    const peek = { get view() { return latest.current.publicView; } }; window.__wallGremlins = peek; scope.defer(() => { if (window.__wallGremlins === peek) delete window.__wallGremlins; });
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    // The shell-wide graphics preference (also how software-rendered QA keeps frames cheap).
    let quality: 'low' | 'balanced' = 'balanced'; try { if (localStorage.getItem('party.sceneQuality') === 'low') quality = 'low'; } catch { /* Storage unavailable. */ }
    let heard = -1, turnHeard = -1;
    /** Play each new event once, from its direction; `tell` also shows it to the wearer. */
    const hear = (game: View, yaw: number, tell?: (event: GameEvent) => void) => {
      if (game.turn.id !== turnHeard) { turnHeard = game.turn.id; heard = game.events.at(-1)?.id ?? heard; }
      for (const event of game.events) {
        if (event.id <= heard) continue; heard = event.id;
        const name = soundFor(event); if (name && !(wearer && (event.kind === 'placed' || event.kind === 'flinch'))) sfx.play(name, { pan: panOf({ cx: game.wearer.cx, cy: game.wearer.cy, yaw }, event.cx, event.cy), gain: event.kind === 'placed' ? .6 : 1 });
        tell?.(event);
      }
    };
    if (wearer) {
      const me = props.players.find(player => player.id === props.playerId) ?? {};
      let faced = -1, hopSeen = 0, second = -1, phaseSeen = '';
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, quality, session: { prefer: 'vr', features: ['hand-tracking'] }, standIn: isStandInSeat(me), frameOf: scene, far: 90,
        frame(frame) {
          const game = latest.current.publicView, now = latest.current.serverNowMs(); if (!game) return;
          const { phase } = game.turn, live = phase === 'live', yaw = yawOf(frame.input.head.q);
          // A new turn faces the wearer down the longest corridor, once, while they are still reading the start card.
          if (game.turn.id !== faced && (phase === 'ready' || live)) { faced = game.turn.id; mounted.rig.rotation.y = world.openHeading(game.maze, game.start) - yawOf(frame.local.head.q); mounted.teleported(); }
          world.stand(game, now, game.settings.comfort === 'glide' ? 220 : 0, mounted.rig.position);
          if (game.wearer.hopAt !== hopSeen) { hopSeen = game.wearer.hopAt; mounted.teleported(); }
          head.set(frame.input.head.p[0], frame.input.head.p[1], frame.input.head.p[2]); world.update(game, now, frame.dtSeconds, head, yaw);
          // The target nearest the ray, within a generous cone: a wobbly pinch still lands.
          let best: Target | null = null, bestMiss = .34, reach = 2;
          if (live && !frame.hover) for (const target of world.targets()) {
            const dx = target.point.x - frame.input.ray.o[0], dy = target.point.y - frame.input.ray.o[1], dz = target.point.z - frame.input.ray.o[2], distance = Math.hypot(dx, dy, dz), along = (dx * frame.input.ray.d[0] + dy * frame.input.ray.d[1] + dz * frame.input.ray.d[2]) / distance, miss = Math.acos(Math.min(1, along));
            if (along > 0 && miss < bestMiss) { best = target; bestMiss = miss; reach = distance; }
          }
          world.mark(best);
          if (!frame.hover) mounted.ui.point(frame.input.ray, live ? reach : null, best ? 'valid' : 'idle', frame.input.rayFrom === 'hand');
          if (live && best && frame.input.pressed && !frame.uiUsed && now >= game.wearer.hopReadyAt) { if (best.kind === 'hop') sfx.play('hop'); void latest.current.sendAction({ k: best.kind, turn: game.turn.id, cx: best.cell[0], cy: best.cell[1] }); }
          // Everything the wearer reads is in the scene.
          const left = game.turn.remainingMs, seconds = Math.ceil(left / 1000), name = game.turn.wearerName;
          timer.mesh.visible = live || phase === 'paused'; card.mesh.visible = !timer.mesh.visible; again.mesh.visible = phase === 'finale'; slime.visible = live && now < game.wearer.slimedUntil;
          if (timer.mesh.visible) timer.set({ eyebrow: game.wearer.hasKey ? `Find the ${SYMBOLS[game.symbol % SYMBOLS.length].name} door` : 'Find the key', title: clock(left), progress: left / game.turn.totalMs, tone: seconds <= 10 ? 'coral' : 'sun' });
          else card.set(phase === 'handoff' ? { eyebrow: `Turn ${game.turn.index + 1} of ${game.turn.count}`, title: name === 'You' ? 'Get ready' : `${name}, you’re up`, lines: ['Glasses on. The maze is waiting.'], tone: 'sky' }
            : phase === 'ready' ? { eyebrow: name === 'You' ? 'Your turn' : `This turn is ${name}’s`, title: 'Pinch to start', lines: ['Find the key, then the door with the same shape.', 'Look at a glowing ball and pinch to hop.'], tone: 'lime' }
            : phase === 'recap' && game.recap ? { eyebrow: game.recap.wearerName === 'You' ? 'Your turn' : `${game.recap.wearerName}’s turn`, title: game.recap.escaped ? `Out in ${clock(game.recap.ms)}!` : 'Time’s up', lines: [`${game.recap.score} points`], footer: game.turn.index + 1 < game.turn.count ? 'Hand the glasses to the next person.' : '', tone: game.recap.escaped ? 'lime' : 'coral' }
            : { eyebrow: 'That’s the evening', title: game.standings[0] ? `${game.standings[0].name === 'You' ? 'You score' : `${game.standings[0].name} wins with`} ${game.standings[0].total}` : 'Thanks for playing', lines: game.standings.slice(0, 4).map((row, index) => `${index + 1}. ${row.name}  ${row.total}`), tone: 'sun' });
          if (phase !== phaseSeen) { phaseSeen = phase; if (phase === 'paused') banner.hold({ title: 'Paused', lines: ['Waiting for the glasses.'], tone: 'sky' }); else banner.hide(); if (phase === 'live') { sfx.play('go'); if (!game.wearer.hopAt) banner.show({ title: 'Look at a glowing ball', lines: ['and pinch to hop there.'], tone: 'sun' }, frame.nowMs, 5000); } }
          if (!latest.current.connected) banner.hold({ title: 'Connection lost', lines: ['Reconnecting…'], tone: 'coral' });
          if (live && seconds <= 10 && seconds !== second) { second = seconds; sfx.play('tick'); }
          hear(game, yaw, event => { const content = bannerFor(event, game); if (content) banner.show(content, frame.nowMs); });
          banner.update(frame.nowMs);
        },
        onPose: packed => latest.current.setInput(packed), onReady: ready, onError: fail,
      });
      const { ui, hud } = mounted, timer = ui.panel(.54, .26), card = ui.panel(1, .56), banner = new XrBanner(ui.panel(.84, .26));
      const again = ui.button(.6, .26, { title: 'Play again', tone: 'lime' }, () => { const game = latest.current.publicView; if (game) void latest.current.sendAction({ k: 'again', turn: game.turn.id }); });
      // News sits just under the clock, above the line of sight: the middle of the view is for aiming.
      timer.mesh.position.set(0, .44, 0); card.mesh.position.set(0, .1, 0); banner.panel.mesh.position.set(0, .2, .06); again.mesh.position.set(0, -.4, 0); hud.group.add(timer.mesh, card.mesh, banner.panel.mesh, again.mesh);
      // Slime on the visor: a green rim glued to the camera while the wearer is slowed.
      const rim = document.createElement('canvas'); rim.width = rim.height = 256; const ink = rim.getContext('2d')!, fade = ink.createRadialGradient(128, 128, 104, 128, 128, 136); fade.addColorStop(0, 'rgba(120,217,85,0)'); fade.addColorStop(1, 'rgba(120,217,85,.55)'); ink.fillStyle = fade; ink.fillRect(0, 0, 256, 256);
      const rimTexture = scope.own(new CanvasTexture(rim)); rimTexture.colorSpace = SRGBColorSpace;
      const slime = showOnlyTo(new Mesh(scope.own(new PlaneGeometry(1.9, 1.15)), scope.own(new MeshBasicMaterial({ map: rimTexture, transparent: true, depthTest: false, depthWrite: false, fog: false }))), 'wearer'); slime.position.z = -.6; slime.renderOrder = 880; slime.visible = false; mounted.camera.add(slime);
      setHeadset(mounted);
    } else {
      // From ten metres up the avatar is a dot: a bright arrow above the walls shows where the wearer is and which way they face.
      const pointer = showOnlyTo(new Mesh(scope.own(new ConeGeometry(.5, 1.3, 3).rotateX(-Math.PI / 2).scale(1, .15, 1)), scope.own(new MeshBasicMaterial({ color: '#ffd24a', fog: false }))), 'outside'); scene.add(pointer);
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, quality, far: 90,
        // The room's second view: straight down over the walls, north up, like the phones' map.
        outside: { clearFog: true, place(camera, at, yaw) { camera.up.set(0, 0, -1); camera.position.set(at.x, 10, at.z); camera.lookAt(at.x, 0, at.z); pointer.position.set(at.x, 2.7, at.z); pointer.rotation.y = yaw; } },
        frame(_nowMs, dt) {
          const game = latest.current.publicView, now = latest.current.serverNowMs(); if (!game) return;
          const pose = track.current.sample(now); mirror.show(pose, dt);
          // The view from above belongs to a turn in play; between turns the cards have the screen.
          mirror.inset = ['ready', 'live', 'paused'].includes(game.turn.phase);
          // Nobody in the glasses yet: look over the maze from a corner.
          if (!pose) { mirror.camera.position.set(-2.5, 9, 17); mirror.camera.lookAt(7, 0, 7); }
          const yaw = pose ? yawOf(pose.head.q) : 0; mirror.camera.getWorldPosition(head); world.update(game, now, dt, head, yaw); hear(game, yaw);
        },
        onReady: ready, onError: fail,
      });
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  // The DOM over the canvas follows the game at ten updates a second; the 3D reads every snapshot through `latest`.
  const shown = useSlowed(view, 100);
  if (wearer) return <><canvas ref={canvas} aria-label="The maze, through the glasses"/><XrHeadsetPanel headset={headset} title="Wall Gremlins"/></>;
  const watching = shown?.turn.phase === 'live' || shown?.turn.phase === 'paused' || shown?.turn.phase === 'ready';
  return <><canvas ref={canvas} aria-label="The maze, through the wearer’s eyes"/><XrMirrorFrame label={shown && watching ? shown.turn.wearerName === 'You' ? 'Through the glasses' : `Through ${shown.turn.wearerName}’s eyes` : 'Wall Gremlins'} live={!!shown?.pose && watching} inset={!!watching} insetLabel="From above">{shown && <TvHud view={shown} serverNowMs={props.serverNowMs}/>}</XrMirrorFrame></>;
}
