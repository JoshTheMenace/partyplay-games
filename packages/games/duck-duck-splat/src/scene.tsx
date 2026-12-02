/** One scene for both roles: the headset seat mounts the wearer's view, the TV mounts the mirror. Lazy, so phones never load three.js. */
import { useEffect, useRef, useState } from 'react';
import { Color, Scene, Vector3 } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isStandInSeat, mountXrHeadset, mountXrMirror, unpackPose, useXrHeadset, yawOf, type XrHeadset, type XrPanelContent, type XrTone } from '../../../party-xr/src/client';
import { RECIPES } from './audio';
import { TvHud, VERDICT_WORDS } from './hud';
import { POINTS, type Result, type Settings, type View } from './model';
import { buildWorld, faceSplat } from './render/world';

/** The TV presents this far in the past, like the mirrored head, so a splat lands when the pie does. */
const TV_DELAY_MS = 100;
const TONES: Partial<Record<Result['verdict'], XrTone>> = { hit: 'coral', splash: 'sky', shave: 'lime', dodge: 'lime', swat: 'sun', gold: 'sun' };
/** What the wearer reads between turns. During play the card is gone and only the clock and a one-line banner remain. */
function card(view: View): XrPanelContent | null {
  const { roster, wearer, order } = view.base, who = roster[wearer]?.name ?? 'You', next = roster[order[order.indexOf(wearer) + 1]], t = view.tally;
  switch (view.phase) {
    case 'handoff': return { eyebrow: 'Duck Duck Splat', title: `${who}, you’re up`, lines: ['Stand where you have room on every side.'], tone: 'sky' };
    case 'ready': return { eyebrow: `${who} in the glasses`, title: 'Pinch to start', lines: ['Clear a space. Stay on the ring.', 'Lean and duck. Never step or lunge.'], footer: `Dodge +${POINTS.dodge} · close shave +${POINTS.shave} · swat +${POINTS.swat} · doughnut +${POINTS.gold}`, tone: 'lime' };
    case 'paused': return { title: 'Paused', lines: ['The clock is stopped.'], tone: 'coral' };
    case 'recap': return { eyebrow: 'Time!', title: `You scored ${view.turnScores[wearer] ?? 0}`, lines: [`${t.dodges} dodged · ${t.shaves} close · ${t.swats} swatted`, `${t.golds} doughnuts · ${t.taken} splats taken`], footer: next ? `Hand the glasses to ${next.name}.` : 'That was the last turn.', tone: 'sun' };
    case 'finale': case 'done': {
      const rows = roster.map((person, index) => ({ person, score: view.scores[index] })).filter(row => !row.person.bot).sort((a, b) => b.score - a.score);
      return { eyebrow: 'Final scores', title: rows.length > 1 ? `${rows[0].person.name} wins` : `${rows[0]?.score ?? 0} points`, lines: rows.slice(0, 3).map((row, index) => `${index + 1}. ${row.person.name}  ${row.score}`), footer: rows.length > 1 ? 'Take the glasses off, or tap Same again on a phone.' : 'Take the glasses off. The results are on the TV.', tone: 'sun' };
    }
    default: return null;
  }
}

export default function SplatScene(props: SceneViewProps<Settings, View, null>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack(TV_DELAY_MS)), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view) track.current.push(view.poseAt, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view]);
  useEffect(() => {
    let decided: (result: Result) => void = () => {};
    const scope = new ResourceScope(props.signal), scene = new Scene(), sfx = new XrSfx(RECIPES), world = buildWorld(scope, scene, { sfx, onResult: result => decided(result) });
    scene.background = new Color('#0b1030'); scene.add(world.stage); scope.defer(() => sfx.dispose());
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    if (wearer) {
      const stage = new XrStage(scope), spot = new Vector3(), keys = new Set<string>(); let springing = false;
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, session: { prefer: 'ar', fallback: true, features: ['hand-tracking'] }, standIn: isStandInSeat(props.players.find(player => player.id === props.playerId) ?? {}), frameOf: stage.group, fov: 74, clock: () => latest.current.serverNowMs(),
        frame(frame) {
          const now = latest.current, current = now.publicView, head = frame.local.head, yaw = yawOf(head.q);
          // Until the turn starts the spot goes where the wearer goes: it re-centres under them once they have walked or turned
          // well away, and otherwise stays put so they can look around. Once play starts it never moves.
          const turned = Math.abs(Math.atan2(Math.sin(yaw - stage.group.rotation.y), Math.cos(yaw - stage.group.rotation.y)));
          if (!stage.placed || (!current || current.phase === 'handoff' || current.phase === 'ready') && (Math.hypot(head.p[0] - stage.group.position.x, head.p[2] - stage.group.position.z) > .35 || turned > .9)) stage.placeAt([head.p[0], 0, head.p[2]], yaw);
          // A stand-in played from keys leans while a key is held and springs back when it is let go, like a person.
          const standIn = mounted.standIn;
          if (springing && !keys.size) { const [x, y, z] = standIn.position, k = 1 - Math.exp(-frame.dtSeconds / .1); standIn.lean(x - x * k, y + (1.6 - y) * k, z - z * k); if (Math.hypot(x, y - 1.6, z) < .01) springing = false; }
          stage.group.updateWorldMatrix(true, false); stage.group.worldToLocal(spot.set(...frame.input.head.p));
          world.update(current, now.serverNowMs(), frame.dtSeconds, { p: [spot.x, spot.y, spot.z], yaw: yaw - stage.group.rotation.y });
          banner.update(frame.nowMs);
          const content = current && card(current); status.mesh.visible = !!content; if (content) status.set(content);
          const live = current?.phase === 'live'; clock.mesh.visible = !!live;
          if (live) { const seconds = Math.ceil(current.left / 1000); clock.set({ eyebrow: `${current.turnScores[current.base.wearer] ?? 0} points`, title: String(seconds), tone: seconds <= 10 ? 'coral' : 'sun', progress: current.left / current.base.turnMs }); }
        },
        // The stamp is when the pose was read, on the server's clock: the rules judge every flight against the head at that instant.
        onPose: (packed, _pose, sampledAtMs) => latest.current.setInput({ k: 'h', t: sampledAtMs, p: packed }),
        onReady: ready, onError: fail,
      });
      mounted.rig.add(stage.group); stage.group.add(world.stage); world.wear(mounted.camera);
      const status = mounted.ui.panel(.98, .52, { title: 'Duck Duck Splat' }); status.mesh.position.set(0, .04, 0); mounted.hud.group.add(status.mesh);
      // The clock is a sign above the booths, where the wearer is looking anyway, so nothing floats in front of the pies.
      const clock = mounted.ui.panel(.92, .36, { title: '60' }, { overlay: false }); clock.mesh.position.set(0, 3.05, -3.3); clock.mesh.visible = false; world.stage.add(clock.mesh);
      const banner = new XrBanner(mounted.ui.panel(.66, .15)); banner.panel.mesh.position.set(0, -.3, .02); mounted.hud.group.add(banner.panel.mesh);
      decided = result => {
        const words = VERDICT_WORDS[result.verdict], tone = TONES[result.verdict], thrower = latest.current.publicView?.base.roster[result.by]?.name;
        if (tone) banner.show({ title: result.verdict === 'hit' || result.verdict === 'splash' ? `${words[0]} ${thrower ?? ''}` : `${words[0]} +${result.wearer}`, tone }, performance.now(), 900);
      };
      const key = (down: boolean) => (event: Event) => { const code = (event as KeyboardEvent).code; if (!/^Key[WASDRF]$/.test(code)) return; if (down) { keys.add(code); springing = false; } else { keys.delete(code); springing = true; } };
      scope.listen(window, 'keydown', key(true)); scope.listen(window, 'keyup', key(false)); scope.listen(window, 'blur', () => keys.clear());
      setHeadset(mounted);
    } else {
      const mirror = mountXrMirror(canvas.current!, {
        signal: scope.signal, scene, fov: 68,
        // From beside the booths, looking back at the wearer: their face, their ducking and what is coming at them.
        outside: { place(camera) { camera.position.set(-1.9, 1.85, -2.7); camera.lookAt(.1, 1.25, 0); } },
        frame(nowMs, dt) {
          const now = latest.current, pose = track.current.sample(now.serverNowMs());
          mirror.show(pose, dt); face.update(nowMs);
          world.update(now.publicView, now.serverNowMs() - TV_DELAY_MS, dt, pose ? { p: pose.head.p, yaw: yawOf(pose.head.q) } : null);
        },
        onReady: ready, onError: fail,
      });
      // Before anyone wears the glasses the TV looks out from the spot at standing height.
      mirror.camera.position.set(0, 1.6, 0); world.wear(mirror.camera);
      // The pointing beam means nothing here; a splat on the avatar's face does.
      const beam = mirror.avatar.children.at(-1); if (beam) beam.visible = false;
      const face = faceSplat(scope, mirror.avatar.children[0]);
      decided = result => { if (result.verdict === 'hit') face.show(result.kind, performance.now()); };
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  const who = view && view.base.roster[view.base.wearer], standIn = useXrHeadset(headset)?.standIn;
  return <><canvas ref={canvas} data-phase={view?.phase} data-turn={view?.turn} aria-label={wearer ? 'The wearer’s view of the pie stall' : 'What the wearer sees, with an outside view'}/>
    {wearer ? <XrHeadsetPanel headset={headset} title="Duck Duck Splat">{standIn && <p className="dds-standin-hint">Stand-in for the glasses: hold <b>A</b> / <b>D</b> to lean, <b>F</b> to duck, and sweep the mouse across a pie to swat it. Click to start your turn.</p>}</XrHeadsetPanel>
      : <XrMirrorFrame label={who ? `Through ${who.name}’s eyes` : 'Duck Duck Splat'} insetLabel="From the booths" live={!!view?.pose}>{view && <TvHud view={view} nowMs={props.serverNowMs()}/>}</XrMirrorFrame>}</>;
}
