import { useEffect, useRef, useState } from 'react';
import { Color, CylinderGeometry, HemisphereLight, Mesh, MeshLambertMaterial, Scene, SphereGeometry } from 'three';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { ResourceScope } from '../../../party-runtime/src/index';
import { PoseTrack, XrBanner, XrHeadsetPanel, XrMirrorFrame, XrSfx, XrStage, isStandInSeat, mountXrHeadset, mountXrMirror, neutralStage, showOnlyTo, unpackPose, type XrHeadset } from '../../../party-xr/src/client';
import { STAGE, type Secret, type Settings, type View } from './model';

/** One component for both roles: the headset seat mounts the wearer's view, the TV mounts the mirror. */
export default function LabScene(props: SceneViewProps<Settings, View, Secret | null>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller', view = props.publicView;
  useEffect(() => { if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [view, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), stage = new XrStage(scope), backdrop = neutralStage(scope, 1.6);
    scene.background = new Color(backdrop.color); scene.add(new HemisphereLight('#ffffff', '#5a6db0', 3));
    const ball = scope.own(new SphereGeometry(STAGE.balloon, 16, 12)), materials = new Map<string, MeshLambertMaterial>(), meshes = new Map<number, Mesh>();
    const table = new Mesh(scope.own(new CylinderGeometry(STAGE.radius, STAGE.radius, .02, 40)), scope.own(new MeshLambertMaterial({ color: '#fff6e5' }))); table.position.y = -.01;
    stage.group.add(table, backdrop.floor); backdrop.floor.position.y = -.75;
    // Draw the balloons the public view lists; both screens run this.
    const sync = () => {
      const balloons = latest.current.publicView?.balloons ?? [];
      for (const [id, mesh] of meshes) if (!balloons.some(item => item.id === id)) { mesh.removeFromParent(); meshes.delete(id); }
      for (const item of balloons) {
        if (meshes.has(item.id)) continue;
        let material = materials.get(item.color); if (!material) materials.set(item.color, material = scope.own(new MeshLambertMaterial({ color: item.color })));
        const mesh = new Mesh(ball, material); mesh.position.set(item.x, item.y, item.z); stage.group.add(mesh); meshes.set(item.id, mesh);
      }
    };
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    if (wearer) {
      const sfx = new XrSfx({ pop: (s, { pan, gain }) => { s.tone({ from: 620, to: 160, ms: 140, gain: .3 * gain, pan }); s.noise({ ms: 80, from: 2600, gain: .2 * gain, pan }); } }); scope.defer(() => sfx.dispose());
      const mounted = mountXrHeadset(canvas.current!, {
        signal: scope.signal, scene, session: { prefer: 'ar', features: ['hand-tracking', 'hit-test', 'anchors'] }, standIn: isStandInSeat(props.players.find(player => player.id === props.playerId)!), frameOf: stage.group,
        frame(frame) {
          const current = latest.current.publicView, turn = current?.turn; sync();
          // The stage sits on a real surface when the session can find one, otherwise 80 cm ahead at table height.
          if (!stage.placed) stage.placeAhead(frame.local.head);
          const found = stage.surface(mounted.link, frame.xrFrame); stage.track(mounted.link, frame.xrFrame);
          status.set({ eyebrow: turn ? `Turn ${turn.id} · ${turn.phase}` : 'XR Lab', title: turn?.phase === 'live' ? `${Math.ceil(turn.remainingMs / 1000)}` : turn?.phase === 'ready' ? 'Pinch to start' : turn?.phase === 'paused' ? 'Paused' : 'Get ready', footer: `Secret word: ${latest.current.privateView?.word ?? '…'}` });
          banner.update(frame.nowMs);
          if (frame.uiUsed) return;
          // Nearest balloon within a forgiving cone of the pointing ray.
          let best: number | null = null, bestMiss = .16, bestDistance = 0;
          for (const [id, mesh] of meshes) {
            const at = mesh.getWorldPosition(mesh.userData.at ??= mesh.position.clone()), dx = at.x - frame.input.ray.o[0], dy = at.y - frame.input.ray.o[1], dz = at.z - frame.input.ray.o[2];
            const along = dx * frame.input.ray.d[0] + dy * frame.input.ray.d[1] + dz * frame.input.ray.d[2], miss = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along)) / Math.max(.2, along);
            if (along > 0 && miss < bestMiss) { best = id; bestMiss = miss; bestDistance = along; }
          }
          if (!frame.hover) mounted.ui.point(frame.input.ray, best === null ? 1.2 : bestDistance, best === null ? 'idle' : 'valid', frame.input.rayFrom === 'hand');
          if (frame.input.pressed && turn?.phase === 'live' && best !== null) { sfx.play('pop'); banner.show({ title: 'Pop!', tone: 'lime' }, frame.nowMs, 900); void latest.current.sendAction({ kind: 'pop', turn: turn.id, id: best }); }
          else if (frame.input.pressed && turn?.phase !== 'ready' && found) stage.placeOn(found, frame.local.head);
        },
        onPose: packed => latest.current.setInput(packed), onReady: ready, onError: fail,
      });
      mounted.rig.add(stage.group);
      const status = mounted.ui.panel(.56, .3, { title: 'XR Lab' }); status.mesh.position.set(0, .42, 0); mounted.hud.group.add(status.mesh);
      const banner = new XrBanner(mounted.ui.panel(.6, .2)); banner.panel.mesh.position.set(0, .05, .05); mounted.hud.group.add(banner.panel.mesh);
      const reset = mounted.ui.button(.42, .2, { title: 'Move stage', tone: 'sky' }, () => { stage.placed = false; }); reset.mesh.position.set(.62, -.3, 0); mounted.hud.group.add(reset.mesh);
      setHeadset(mounted);
    } else {
      const sign = new Mesh(scope.own(new CylinderGeometry(.05, .05, .3, 12)), scope.own(new MeshLambertMaterial({ color: '#ffd24a' }))); sign.position.set(STAGE.radius, .15, 0); stage.group.add(showOnlyTo(sign, 'room'));
      const mirror = mountXrMirror(canvas.current!, { signal: scope.signal, scene, frame(_nowMs, dt) { sync(); mirror.show(track.current.sample(latest.current.serverNowMs()), dt); }, onReady: ready, onError: fail });
      mirror.rig.add(stage.group);
    }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal, wearer]);
  const name = view?.turn.wearer ? props.players.find(player => player.id === view.turn.wearer)?.name ?? 'the wearer' : 'the wearer';
  return <><canvas ref={canvas} aria-label="XR Lab view"/>{wearer ? <XrHeadsetPanel headset={headset} title="XR Lab"/> : <XrMirrorFrame label={`Through ${name}’s eyes`} live={!!view?.pose}><p data-testid="xr-lab-tv" style={{ position: 'absolute', left: '3%', bottom: '4%', margin: 0, font: '800 1.4rem Nunito, sans-serif' }}>{view ? `Turn ${view.turn.id} · ${view.turn.phase} · ${Math.ceil(view.turn.remainingMs / 1000)}s · ${view.people.map(person => `${person.name} ${person.pops}`).join(' · ')}` : 'Loading…'}</p></XrMirrorFrame>}</>;
}
