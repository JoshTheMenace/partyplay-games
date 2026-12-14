/**
 * The giant's side: where the town floats and how it is moved, everything the wearer reads or presses in the world (an
 * immersive session shows no DOM), the cue for what is out of view, and the hands. Real glasses send their own hands; a
 * stand-in gets them from the mouse or from the scripted giant.
 */
import { Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Shape, ShapeGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import type { XrHeadset, XrPanel, XrPanelContent, XrPose, XrSfx, XrStage, XrView } from '../../../party-xr/src/client';
import { XR_LAYERS } from '../../../party-xr/src/layers';
import { packPose } from '../../../party-xr/src/pose';
import { XrBanner } from '../../../party-xr/src/ui';
import { Autopilot, MouseHand, type Hands, type Move } from './hands';
import { CHAIN, D, DISTRICTS, DRIVE, HAND, MEGA, RAY, aimSpot, clockText, type CarWire, type Held, type Settings, type View } from './model';
import type { World } from './render/world';

type Props = SceneViewProps<Settings, View, null>;
/** The town's near edge sits this far in front of the wearer's eyes, and its streets this far below them. */
export const PLACE = { gap: .2, drop: .72, lowest: .7, highest: 1.05 } as const;
declare global { interface Window { /** For QA scripts and the demo: drive the stand-in giant. Present only on a stand-in headset's page. */ __tttGiant?: { auto(on: boolean): void; play(moves: Move[]): void; readonly busy: boolean; readonly targets: Record<string, [number, number] | null> } } }

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, world: World, sfx: XrSfx, props: () => Props, onAuto: (on: boolean) => void) {
  const ui = headset.ui, flat = { overlay: false } as const;
  let pending = false, fault = '', lift = 0, placed = -1, turn = -1, phase = '', seen = 0, low = false, muted = false;
  const act = async () => {
    const view = props().publicView;
    if (pending || !view || view.phase !== 'ready' && view.phase !== 'finale') return;
    sfx.play('press'); pending = true; fault = '';
    try {
      const result = await props().sendAction({ kind: view.phase === 'ready' ? 'start' : 'again', turn: view.turn });
      if (!result.accepted) fault = result.reason ?? 'Try again';
    } finally { pending = false; }
  };
  // The board stands 1.47 m ahead. All four buttons are ≥30 cm tall in the world.
  const board = new Group(); board.position.set(0, .08, -D / 2 - .63); board.rotation.x = -.2; board.scale.setScalar(1.35);
  stage.group.add(board); scope.defer(() => board.removeFromParent());
  const place = (head: XrView['local']['head']) => { stage.placeAhead(head, D / 2 + PLACE.gap, Math.max(PLACE.lowest, Math.min(PLACE.highest, head.p[1] - PLACE.drop)) + lift); headset.teleported(); };
  const head = { p: [0, 1.6, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number] };
  const card = ui.panel(.94, .36, {}, flat), start = ui.button(.62, .23, {}, () => void act(), flat);
  const sign = ui.panel(.65, .16, {}, flat), banner = new XrBanner(ui.panel(.7, .135, {}));
  const tools = ['Recenter', 'Higher', 'Lower'].map((title, index) => ui.button(.26, .225, { title, tone: index ? 'cream' : 'sky' }, () => {
    sfx.play('press'); lift = Math.min(.25, Math.max(-.25, lift + [0, .05, -.05][index])); place(head);
  }, flat));
  card.mesh.position.set(0, .475, 0); start.mesh.position.set(0, .154, 0); sign.mesh.position.set(0, .04, 0);
  tools.forEach((tool, index) => tool.mesh.position.set((index - 1) * .287, -.1, 0));
  board.add(card.mesh, start.mesh, sign.mesh, ...tools.map(tool => tool.mesh));
  // Brief action cues follow the gaze on narrow glasses. The persistent score sign stays anchored.
  headset.hud.group.add(banner.panel.mesh);
  const reticle = new Mesh(scope.own(new RingGeometry(.91, 1, 36).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#fff6e5', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  reticle.layers.set(XR_LAYERS.wearer); reticle.renderOrder = 890; reticle.visible = false;
  stage.group.add(reticle); scope.defer(() => reticle.removeFromParent());
  // Guide narrow glasses to Start or Play again, then to the loaded car nearest the ray.
  const cue = new Mesh(scope.own(new ShapeGeometry(new Shape().moveTo(.05, 0).lineTo(-.03, .045).lineTo(-.03, -.045).closePath())), scope.own(new MeshBasicMaterial({ color: '#ffd24a', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  cue.layers.set(XR_LAYERS.wearer); cue.renderOrder = 940; cue.visible = false; headset.camera.add(cue); scope.defer(() => cue.removeFromParent());
  board.updateMatrix();
  const buttonAt = start.mesh.position.clone().applyMatrix4(board.matrix), eye = new Vector3(), turnBack = new Quaternion();
  const show = (panel: XrPanel, content: XrPanelContent | null) => { panel.mesh.visible = !!content; if (content) panel.set(content); };

  // Hands for a seat without hand tracking.
  const mouse = new MouseHand(), pilot = new Autopilot(), origin = new Vector3(), aim = new Vector3(), inverse = new Matrix4(), at = new Vector3();
  let synth: Hands | null = null, shift = false, pinched = false, selects = 0, previous = 0, armed = false, wires: readonly CarWire[] = [];
  scope.listen(window, 'keydown', event => { shift = (event as KeyboardEvent).shiftKey; }); scope.listen(window, 'keyup', event => { shift = (event as KeyboardEvent).shiftKey; });
  const spot = (panel: XrPanel): [number, number] | null => { if (!panel.mesh.visible) return null; const p = panel.mesh.getWorldPosition(new Vector3()).project(headset.camera); return [p.x, p.y]; };
  const hook = { auto(on: boolean) { pilot.auto = on; if (!on) pilot.hold = false; onAuto(on); }, play(moves: Move[]) { pilot.play(moves); onAuto(true); }, get busy() { return pilot.busy; }, get targets() { return { start: phase === 'ready' ? spot(start) : null, again: phase === 'finale' ? spot(start) : null, move: spot(tools[0]), higher: spot(tools[1]), lower: spot(tools[2]) }; } };
  if (headset.getState().standIn) window.__tttGiant = hook;
  scope.defer(() => { if (window.__tttGiant === hook) delete window.__tttGiant; });

  return {
    pilot,
    frame(xr: XrView, nextCars: readonly CarWire[]) {
      wires = nextCars;
      const view = props().publicView, local = xr.local, seconds = xr.nowMs / 1000;
      head.p = local.head.p; head.q = local.head.q; banner.update(xr.nowMs); synth = null;
      if (!view) { for (const panel of [card, start, sign, ...tools]) panel.mesh.visible = false; cue.visible = false; return; }
      const live = view.phase === 'live', name = view.roster.find(seat => seat.id === view.wearer)?.name ?? 'Someone', solo = view.roster[0]?.id === view.headsetId, mine = view.roster.findIndex(seat => seat.id === view.wearer);
      if (view.turn !== turn) { turn = view.turn; seen = 0; low = false; lift = 0; }
      const changed = view.phase !== phase, district = DISTRICTS[view.district];
      const ready = view.phase === 'ready', waiting = ready || view.phase === 'handoff', final = view.phase === 'finale';
      // Keep Start and Recenter in reach even if the previous giant wore the glasses through handoff.
      if (local.worn && (xr.resumed || placed !== turn || ready && changed || live && phase === 'paused')) {
        placed = turn; place(local.head);
      }
      muted = !live || !local.worn || xr.uiUsed || !!xr.hover || !props().connected;
      banner.panel.mesh.position.y = .12 + Math.min(.61, .98 / headset.camera.projectionMatrix.elements[5]);
      if (changed) {
        fault = ''; phase = view.phase; banner.hide(); armed = false;
        if (phase === 'paused') banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' });
        if (live) banner.show({ title: 'Stop three zaps', footer: 'Tap the air or aim and pinch above town', tone: 'sun' }, xr.nowMs, 3800);
      }
      const scores = final ? view.roster.map((seat, index) => ({ seat, score: view.scores[index] })).filter(row => !row.seat.bot) : [];
      const best = Math.max(0, ...scores.map(row => row.score)), winners = scores.filter(row => row.score === best);
      const next = view.roster.find(seat => seat.id === view.next)?.name;
      show(card, waiting ? {
        eyebrow: `${district.name} · ${view.index + 1} of ${view.turns}`, title: 'Check your reach',
        lines: [solo ? 'Stay still. Clear people and furniture from arm’s reach.' : `${name}, stay still. Keep people and furniture out of reach.`,
          'Use small motions in open air. Pat or swat a car. Pinch low to lift it, high to pat from afar.'],
        footer: `${district.rule}. Stop three zaps to win.`, tone: 'sun',
      } : view.phase === 'recap' ? {
        eyebrow: view.won === 'town' ? view.zaps === RAY.zaps ? 'Three zaps' : 'Time away' : 'Time’s up',
        title: view.won === 'town' ? 'The town gets away!' : 'You held them off!',
        lines: [`${view.tally.squashed} squashed · ${view.tally.swatted} swatted · ${view.tally.tossed} tossed`, `+${view.gains?.[mine] ?? 0} points this turn`],
        footer: !next ? 'Final scores coming up' : view.next === view.wearer ? 'You’re up again' : `Hand the glasses to ${next}`,
        tone: view.won === 'town' ? 'sky' : 'coral',
      } : final ? {
        eyebrow: 'Final scores',
        title: solo ? `${best} points!` : winners.length === 1 ? `${winners[0].seat.name} wins!` : `${winners.length} tied at ${best}`,
        lines: solo ? ['Try to beat your score.'] : [`Top score · ${best}`, 'See the full standings on TV.'],
        tone: 'sun',
      } : null);
      start.enabled = !pending && props().connected;
      show(start, ready || final ? {
        title: pending ? 'One moment…' : final ? 'Play again' : 'I have room · start',
        footer: fault || (final ? 'Pinch for a rematch' : 'Aim here and pinch'), tone: fault ? 'coral' : 'lime',
      } : null);
      for (const tool of tools) tool.mesh.visible = ready;
      const tickled = view.limp !== 0, mega = view.chain >= CHAIN;
      show(sign, live || view.phase === 'paused' ? {
        eyebrow: `${clockText(view.remainingMs)} · Zaps ${view.zaps}/${RAY.zaps} · Ray ${view.charge}/${view.need}`,
        title: !props().connected ? 'Reconnecting…' : tickled ? (view.limp === 3 ? 'Tickled! Rest a beat' : view.limp === 1 ? 'Left hand stung!' : 'Right hand stung!') : mega ? 'Mega pat ready!' : `Chain ${view.chain}/${CHAIN} · ${view.pinchWait ? 'Pat recharging' : 'Aim and pinch'}`,
        tone: tickled ? 'coral' : mega || view.charge >= view.need - 1 ? 'sun' : 'sky', progress: view.remainingMs / view.turnMs,
      } : null);
      if (live && !low && view.remainingMs <= 10000) { low = true; banner.show({ title: 'Ten seconds!', tone: 'coral' }, xr.nowMs, 2000); }
      for (const event of view.events) {
        if (event.n <= seen) continue; seen = event.n;
        if (!live) continue;
        if (event.k === 'zap') banner.show({ title: `Zap ${event.a} of 3! That tickles`, footer: 'Mega pat ready when you recover', tone: 'sun' }, xr.nowMs, 2200);
        else if (event.k === 'sting') banner.show({ title: 'Avoid the ray!', tone: 'coral' }, xr.nowMs, 1500);
        else if (!tickled && event.k === 'mega') banner.show({ title: 'Mega pat!', tone: 'sun' }, xr.nowMs, 1050);
        else if (!tickled && event.k === 'block') banner.show({ title: 'Bubble blocked you', tone: 'sky' }, xr.nowMs, 980);
        else if (!tickled && event.k === 'grab') banner.show({ title: 'Lift and release', tone: 'lime' }, xr.nowMs, 1250);
      }

      // A stand-in has no hands of its own: the scripted giant when it is on, the mouse otherwise.
      if (xr.presenting) return;
      // It looks down at the town to play, and up a little at the billboard to read a card.
      if (changed) { headset.standIn.lean(0, 1.6, 0); headset.standIn.look(0, live || view.phase === 'paused' ? -.74 : -.3); }
      if (pilot.auto || pilot.busy || pilot.hold) {
        const out = pilot.step(view, wires, seconds, xr.dtSeconds); synth = out.hands; if (!live) return;
        // The head goes where the scripted giant puts it: from the town's space into the rig's.
        stage.group.updateWorldMatrix(true, false); const eye = stage.group.localToWorld(origin.set(...out.head)), focus = stage.group.localToWorld(aim.set(...out.look)).sub(eye);
        headset.standIn.lean(eye.x, eye.y, eye.z); headset.standIn.look(Math.atan2(-focus.x, -focus.z), Math.atan2(focus.y, Math.hypot(focus.x, focus.z)));
      } else {
        stage.group.updateWorldMatrix(true, false); inverse.copy(stage.group.matrixWorld).invert(); origin.set(...xr.input.ray.o).applyMatrix4(inverse); aim.set(...xr.input.ray.d).transformDirection(inverse);
        const cursor = xr.input.rayFrom === 'pointer' && aim.y < -.05 ? { x: origin.x - aim.x * origin.y / aim.y, z: origin.z - aim.z * origin.y / aim.y } : null;
        const pointer = mouse.step(cursor, armed && !muted && xr.input.select, shift, xr.dtSeconds);
        if (xr.input.rayFrom === 'pointer') synth = [null, pointer];
      }
    },
    /** After placement, draw gloves, reticle and edge cue from the same board-space sample we send to the room. */
    input(pose: XrPose, sampledAtMs: number, xr?: XrView): Held {
      // UI presses and a held hand passing from the ready screen must never count as a pat.
      if (!xr || muted || !pose.worn) armed = false;
      else if (!pose.select) armed = true;
      if (armed && !synth && pose.selects !== previous) selects = selects + 1 & 255;
      previous = pose.selects;
      let out: XrPose = { ...pose, selects };
      if (!armed) {
        pinched = false;
        out = { worn: pose.worn, mode: pose.mode, head: pose.head, ray: pose.ray, select: false, selects, jolt: pose.jolt };
      } else if (synth) {
        const [left, right] = synth, sides = <T,>(pick: (hand: NonNullable<Hands[0]>) => T) => ({ ...(left ? { left: pick(left) } : {}), ...(right ? { right: pick(right) } : {}) }), pinching = right?.pinch ? 'right' : left?.pinch ? 'left' : null;
        if (pinching && !pinched) selects = selects + 1 & 255; pinched = !!pinching;
        const { hands: _hands, palms: _palms, open: _open, selectHand: _selectHand, ...rest } = pose;
        out = { ...rest, select: !!pinching, selects, ...(pinching ? { selectHand: pinching } : {}), ...(left || right ? { hands: sides(hand => hand.tip), palms: sides(hand => hand.palm), open: sides(hand => hand.open) } : {}) };
      }
      const view = props().publicView, aim = armed && !synth && view && !view.mark ? aimSpot(out.ray) : null;
      const side = out.selectHand ?? (out.hands?.left && !out.hands.right ? 'left' : 'right'), finger = out.hands?.[side];
      reticle.visible = !!aim && (!finger || finger[1] > HAND.grabHeight);
      if (reticle.visible && aim && view) {
        reticle.position.set(aim.x, .006, aim.z); reticle.scale.setScalar(HAND.squash * (view.chain >= CHAIN ? MEGA : 1));
        reticle.material.opacity = view.pinchWait ? .35 : .94;
        reticle.material.color.set(view.limp & (side === 'left' ? 1 : 2) ? '#ff5748' : view.chain >= CHAIN ? '#ffbc21' : '#73ffe2');
      }
      cue.visible = false;
      if (xr && view) {
        let closest = Infinity;
        if (view.phase === 'live') for (const car of wires) {
          if (car[4] !== DRIVE || !(car[5] & 1)) continue;
          const x = car[0] / 1000, z = car[1] / 1000, distance = Math.hypot(x - RAY.x, z - RAY.z);
          if (distance < closest) { closest = distance; at.set(x, 0, z); }
        }
        if (start.mesh.visible || closest < Infinity) {
          if (start.mesh.visible) at.copy(buttonAt);
          // The XR camera's matrix only updates inside render(). Use this frame's head in the town's coordinates.
          at.sub(eye.set(...pose.head.p)).applyQuaternion(turnBack.set(...pose.head.q).invert());
          const lens = headset.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5];
          if (at.z >= 0 || Math.abs(at.x) > -at.z * wide * .9 || Math.abs(at.y) > -at.z * tall * .9) {
            const angle = at.z >= 0 ? at.x < 0 ? Math.PI : 0 : Math.atan2(at.y, at.x);
            const x = Math.cos(angle), y = Math.sin(angle), reach = 1.08 / Math.max(Math.abs(x) / wide, Math.abs(y) / tall);
            cue.visible = true; cue.position.set(x * reach, y * reach, -1.35); cue.rotation.z = angle;
            cue.scale.setScalar(Math.min(wide, tall) * 2.6);
            cue.material.color.set(start.mesh.visible ? '#78d955' : view.charge >= view.need - 1 ? '#ff5748' : '#ffd24a');
          }
        }
        world.update(view, wires, out, -1, null, xr.nowMs / 1000, xr.dtSeconds, !xr.passthrough);
      }
      return { k: 'h', t: Math.round(sampledAtMs), p: packPose(out) };
    },
  };
}
