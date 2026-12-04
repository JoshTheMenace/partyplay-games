/**
 * The giant's side: where the town floats and how it is moved, everything the wearer reads or presses in the world (an
 * immersive session shows no DOM), the cue for what is out of view, and the hands. Real glasses send their own hands; a
 * stand-in gets them from the mouse or from the scripted giant.
 */
import { Group, Matrix4, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { XR_LAYERS, XrBanner, packPose, type XrHeadset, type XrPanel, type XrPanelContent, type XrPose, type XrSfx, type XrStage, type XrView } from '../../../party-xr/src/client';
import { Autopilot, MouseHand, type Hands, type Move } from './hands';
import { D, DRIVE, RAY, clockText, type CarWire, type Held, type Settings, type View } from './model';
import type { World } from './render/world';

type Props = SceneViewProps<Settings, View, null>;
/** The town's near edge sits this far in front of the wearer's eyes, and its streets this far below them. */
export const PLACE = { gap: .2, drop: .72, lowest: .7, highest: 1.05 } as const;
declare global { interface Window { /** For QA scripts and the demo: drive the stand-in giant. Present only on a stand-in headset's page. */ __tttGiant?: { auto(on: boolean): void; play(moves: Move[]): void; readonly busy: boolean; readonly targets: Record<string, [number, number] | null> } } }

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, world: World, sfx: XrSfx, props: () => Props, onAuto: (on: boolean) => void) {
  const ui = headset.ui, act = (kind: 'start' | 'skip') => { const view = props().publicView; sfx.play('press'); if (view) void props().sendAction({ kind, turn: view.turn }); };
  // A billboard beyond the far edge of town, leaning back to face the wearer: 1.25 m from their eyes, the nearest that text
  // stays comfortable to read, with its card at eye level. Depth-tested: it is a thing in the world, not a HUD.
  const board = new Group(), flat = { overlay: false } as const; board.position.set(0, .1, -D / 2 - .4); board.rotation.x = -.2; board.scale.setScalar(1.35); stage.group.add(board); scope.defer(() => board.removeFromParent());
  let lift = 0, placed = -1, turn = -1, phase = '', seen = 0, low = false;
  const place = (head: XrView['local']['head']) => { stage.placeAhead(head, D / 2 + PLACE.gap, Math.max(PLACE.lowest, Math.min(PLACE.highest, head.p[1] - PLACE.drop)) + lift); headset.teleported(); };
  const head = { p: [0, 1.6, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number] };
  const card = ui.panel(.9, .34, {}, flat), start = ui.button(.52, .2, {}, () => act('start'), flat), sign = ui.panel(.5, .16, {}, flat), banner = new XrBanner(ui.panel(.62, .14, {}, flat));
  const tools = [ui.button(.26, .12, { title: 'Move town here', tone: 'sky' }, () => { sfx.play('press'); place(head); }, flat), ui.button(.2, .12, { title: 'Higher', tone: 'cream' }, () => { sfx.play('press'); lift = Math.min(.25, lift + .05); place(head); }, flat), ui.button(.2, .12, { title: 'Lower', tone: 'cream' }, () => { sfx.play('press'); lift = Math.max(-.25, lift - .05); place(head); }, flat)];
  card.mesh.position.set(0, .48, 0); start.mesh.position.set(0, .2, 0); sign.mesh.position.set(0, -.05, 0); banner.panel.mesh.position.set(0, .12, .01); tools.forEach((tool, index) => tool.mesh.position.set([-.3, 0, .28][index], .02, 0));
  board.add(card.mesh, start.mesh, sign.mesh, banner.panel.mesh, ...tools.map(tool => tool.mesh));
  // Narrow glasses show a slice of the town: an arrow at the edge of view points at the battery nearest the ray.
  const cue = new Mesh(scope.own(new ShapeGeometry(new Shape().moveTo(.05, 0).lineTo(-.03, .045).lineTo(-.03, -.045).closePath())), scope.own(new MeshBasicMaterial({ color: '#ffd24a', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  cue.layers.set(XR_LAYERS.wearer); cue.renderOrder = 940; cue.visible = false; headset.camera.add(cue); scope.defer(() => cue.removeFromParent());
  const show = (panel: XrPanel, content: XrPanelContent | null) => { panel.mesh.visible = !!content; if (content) panel.set(content); };

  // Hands for a seat without hand tracking.
  const mouse = new MouseHand(), pilot = new Autopilot(), origin = new Vector3(), aim = new Vector3(), inverse = new Matrix4(), at = new Vector3();
  let synth: Hands | null = null, shift = false, pinched = false, selects = 0, wires: readonly CarWire[] = [];
  scope.listen(window, 'keydown', event => { shift = (event as KeyboardEvent).shiftKey; }); scope.listen(window, 'keyup', event => { shift = (event as KeyboardEvent).shiftKey; });
  const spot = (panel: XrPanel): [number, number] | null => { if (!panel.mesh.visible) return null; const p = panel.mesh.getWorldPosition(new Vector3()).project(headset.camera); return [p.x, p.y]; };
  const hook = { auto(on: boolean) { pilot.auto = on; if (!on) pilot.hold = false; onAuto(on); }, play(moves: Move[]) { pilot.play(moves); onAuto(true); }, get busy() { return pilot.busy; }, get targets() { return { start: spot(start), move: spot(tools[0]), higher: spot(tools[1]), lower: spot(tools[2]) }; } };
  window.__tttGiant = hook; scope.defer(() => { if (window.__tttGiant === hook) delete window.__tttGiant; });

  return {
    pilot,
    setWires(next: readonly CarWire[]) { wires = next; },
    frame(xr: XrView) {
      const view = props().publicView, local = xr.local, seconds = xr.nowMs / 1000;
      head.p = local.head.p; head.q = local.head.q; banner.update(xr.nowMs); synth = null;
      if (!view) { for (const panel of [card, start, sign, ...tools]) panel.mesh.visible = false; cue.visible = false; return; }
      const live = view.phase === 'live', name = view.roster.find(seat => seat.id === view.wearer)?.name ?? 'Someone', solo = view.wearer === view.headsetId, mine = view.roster.findIndex(seat => seat.id === view.wearer);
      if (view.turn !== turn) { turn = view.turn; seen = 0; low = false; lift = 0; }
      // Each giant gets the town in front of them, at their own height, as soon as the glasses are on.
      if (local.worn && (placed !== view.turn && (view.phase === 'handoff' || view.phase === 'ready') || !stage.placed)) { placed = view.turn; place(local.head); }
      const changed = view.phase !== phase;
      if (changed) { if (view.phase === 'paused') banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' }); else if (phase === 'paused') banner.hide(); phase = view.phase; }

      const ready = view.phase === 'ready', waiting = ready || view.phase === 'handoff';
      show(card, waiting ? { eyebrow: solo ? `Turn ${view.index + 1} of ${view.turns}` : `${name} is the giant · turn ${view.index + 1} of ${view.turns}`, title: 'Clear a space first', lines: ['Arms out and turn around: no people, shelves or drinks in reach. You will be swinging at this town.', 'Slam a flat hand. Swat sideways. Pinch a car to pick it up.'], tone: 'sun' }
        : view.phase === 'recap' ? { eyebrow: view.won === 'town' ? 'The ray got you' : 'Tantrum complete', title: view.won === 'town' ? 'The town wins this one' : 'You flattened them!', lines: [`${view.tally.squashed} squashed · ${view.tally.swatted} swatted · ${view.tally.tossed} tossed · ${view.tally.flattened} buildings`], footer: `+${view.gains?.[mine] ?? 0} points${solo ? '' : '. Hand the glasses on.'}`, tone: view.won === 'town' ? 'sky' : 'coral' }
        : view.phase === 'finale' ? { eyebrow: 'Final scores', lines: view.roster.map((seat, index) => ({ seat, score: view.scores[index] })).filter(row => !row.seat.bot).sort((a, b) => b.score - a.score).slice(0, 4).map(row => `${row.seat.name}  ${row.score}`), footer: 'Thanks for playing', tone: 'sun' } : null);
      show(start, ready ? { title: 'I have room: start', footer: solo ? `Pinch here · starts by itself in ${Math.max(0, Math.ceil((30000 - (props().serverNowMs() - view.phaseAt)) / 1000))}` : 'Pinch here, or tap Start on your phone', tone: 'lime' } : null); for (const tool of tools) tool.mesh.visible = ready;
      const tickled = view.limp !== 0;
      show(sign, live || view.phase === 'paused' ? { eyebrow: `${clockText(view.remainingMs)} · zaps ${view.zaps} of ${RAY.zaps}`, title: tickled ? 'Tickled! Hands off' : `Ray ${view.charge} / ${view.need}`, tone: tickled ? 'coral' : view.charge >= view.need - 1 ? 'sun' : 'sky', progress: view.remainingMs / view.turnMs } : null);
      if (live && !low && view.remainingMs <= 10000) { low = true; banner.show({ title: 'Ten seconds!', tone: 'coral' }, xr.nowMs, 2000); }
      for (const event of view.events) {
        if (event.n <= seen) continue; seen = event.n;
        if (event.k === 'zap') banner.show({ title: event.a === RAY.zaps ? 'Zapped three times!' : 'Zap! That tickles', tone: 'sun' }, xr.nowMs, 2200); else if (event.k === 'sting') banner.show({ title: 'Ouch! The ray stings', tone: 'coral' }, xr.nowMs, 1500);
      }

      // The cue: the battery closest to the ray, when it is outside a narrow field of view.
      let threat: CarWire | null = null; for (const car of wires) if (car[4] === DRIVE && car[5] & 1 && (!threat || Math.hypot(car[0] / 1000 - RAY.x, car[1] / 1000 - RAY.z) < Math.hypot(threat[0] / 1000 - RAY.x, threat[1] / 1000 - RAY.z))) threat = car;
      cue.visible = false;
      if (live && threat) {
        // Measured against what this display really shows: the half-width and half-height of its view, one metre out.
        const lens = headset.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5]; headset.camera.worldToLocal(stage.group.localToWorld(at.set(threat[0] / 1000, 0, threat[1] / 1000)));
        if (at.z > 0 || Math.abs(at.x) > -at.z * wide * .9 || Math.abs(at.y) > -at.z * tall * .9) { const angle = Math.atan2(at.y / tall, at.x / wide); cue.visible = true; cue.position.set(Math.cos(angle) * wide * .8, Math.sin(angle) * tall * .8, -1); cue.rotation.z = angle; cue.scale.setScalar(tall * 2.6 * (1 + Math.sin(seconds * 9) * .15)); cue.material.color.set(view.charge >= view.need - 1 ? '#ff5748' : '#ffd24a'); }
      }

      // A stand-in has no hands of its own: the scripted giant when it is on, the mouse otherwise.
      if (xr.presenting) return;
      // It looks down at the town to play, and up a little at the billboard to read a card.
      if (changed) { headset.standIn.lean(0, 1.6, 0); headset.standIn.look(0, live || view.phase === 'paused' ? -.84 : -.3); }
      if (pilot.auto || pilot.busy || pilot.hold) {
        const out = pilot.step(view, wires, seconds, xr.dtSeconds); synth = out.hands; if (!live) return;
        // The head goes where the scripted giant puts it: from the town's space into the rig's.
        stage.group.updateWorldMatrix(true, false); const eye = stage.group.localToWorld(origin.set(...out.head)), focus = stage.group.localToWorld(aim.set(...out.look)).sub(eye);
        headset.standIn.lean(eye.x, eye.y, eye.z); headset.standIn.look(Math.atan2(-focus.x, -focus.z), Math.atan2(focus.y, Math.hypot(focus.x, focus.z)));
      } else {
        stage.group.updateWorldMatrix(true, false); inverse.copy(stage.group.matrixWorld).invert(); origin.set(...xr.input.ray.o).applyMatrix4(inverse); aim.set(...xr.input.ray.d).transformDirection(inverse);
        const cursor = xr.input.rayFrom === 'pointer' && aim.y < -.05 ? { x: origin.x - aim.x * origin.y / aim.y, z: origin.z - aim.z * origin.y / aim.y } : null;
        synth = [null, mouse.step(cursor, live && xr.input.select && !xr.hover, shift, xr.dtSeconds)];
      }
    },
    /** The seat's held input: the pose (with the stand-in's hands put in), stamped with when it was sampled. Also returns the pose to draw this frame's gloves from. */
    input(pose: XrPose, sampledAtMs: number): { held: Held; pose: XrPose } {
      let out = pose;
      if (synth) {
        const [left, right] = synth, sides = <T,>(pick: (hand: NonNullable<Hands[0]>) => T) => ({ ...(left ? { left: pick(left) } : {}), ...(right ? { right: pick(right) } : {}) }), pinching = right?.pinch ? 'right' : left?.pinch ? 'left' : null;
        if (pinching && !pinched) selects = selects + 1 & 255; pinched = !!pinching;
        const { hands: _hands, palms: _palms, open: _open, selectHand: _selectHand, ...rest } = pose;
        out = { ...rest, select: !!pinching, selects, ...(pinching ? { selectHand: pinching } : {}), ...(left || right ? { hands: sides(hand => hand.tip), palms: sides(hand => hand.palm), open: sides(hand => hand.open) } : {}) };
      }
      return { held: { k: 'h', t: Math.round(sampledAtMs), p: packPose(out) }, pose: out };
    },
  };
}
