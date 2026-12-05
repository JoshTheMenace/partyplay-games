/**
 * The wearer's side: where the workshop stands, the grip their own screen predicts between snapshots, and everything they
 * read (an immersive session shows no DOM, so it is all drawn in the world). It is given the public view only: the glasses
 * are never sent which thing is right or who is lying.
 */
import { Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { XR_LAYERS, XrBanner, yawOf, type XrHeadset, type XrPanel, type XrPanelContent, type XrPose, type XrSfx, type XrStage, type XrView } from '../../../party-xr/src/client';
import { BENCH, HOLD, KIND, KINDS, PERCH, PULL, cardPlace, cardTargets, gripProgress, optionName, optionTargets, optionYaw, reachOf, stepHand, worth, type Hand, type Secret, type Settings, type View } from './model';
import type { World } from './render/world';
import { headline, nameOf, revealNow, solo, stageOf, standings } from './show';

type Props = SceneViewProps<Settings, View, Secret | null>;
declare global { interface Window { /** For QA scripts and the demo: where things are in the stand-in's view (-1…1, y up), or null when out of sight. */ __baWearer?: { spot(option: number): [number, number] | null; card(index: number): [number, number] | null; start(): [number, number] | null; readonly hover: number } } }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, world: World, sfx: XrSfx, props: () => Props) {
  const ui = headset.ui, hud = headset.hud.group, act = (kind: 'start') => { const view = props().publicView; sfx.play('press'); if (view) void props().sendAction({ kind, turn: view.turn }); };
  const card = ui.panel(.96, .5), start = ui.button(.62, .2, {}, () => act('start')), banner = new XrBanner(ui.panel(.96, .2)), name = ui.panel(.4, .12, {}, { overlay: false });
  card.mesh.position.set(0, .13, 0); start.mesh.position.set(0, -.27, 0); banner.panel.mesh.position.set(0, -.36, .01); hud.add(card.mesh, start.mesh, banner.panel.mesh);
  name.mesh.visible = false; stage.group.add(name.mesh); scope.defer(() => name.mesh.removeFromParent());
  // The splat belongs on the visor: glued to the wearer's eyes, and drawn for them only.
  world.fx.visor.layers.set(XR_LAYERS.wearer); headset.camera.add(world.fx.visor); scope.defer(() => world.fx.visor.removeFromParent());
  // See-through glasses show a narrow slice of the world: an arrow at the edge of view points back at the bench, or at whoever just spoke.
  const cue = new Mesh(scope.own(new ShapeGeometry(new Shape().moveTo(.05, 0).lineTo(-.03, .045).lineTo(-.03, -.045).closePath())), scope.own(new MeshBasicMaterial({ color: '#ffd24a', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  cue.layers.set(XR_LAYERS.wearer); cue.renderOrder = 940; cue.visible = false; headset.camera.add(cue); scope.defer(() => cue.removeFromParent());
  const show = (panel: XrPanel, content: XrPanelContent | null) => { panel.mesh.visible = !!content; if (content) panel.set(content); };
  const at = new Vector3(), from = new Vector3(), hand: Hand = { grip: null, latch: true };
  let placed = -1, turn = -1, phase = '', chapter = '', told = '', low = false, says = 0, spokeAt = -1e9, spoke = 0, grip: [number, number] | null = null;
  const project = (x: number, y: number, z: number): [number, number] | null => { stage.group.updateWorldMatrix(true, false); const p = stage.group.localToWorld(at.set(x, y, z)).project(headset.camera); return p.z < 1 && Math.abs(p.x) < .98 && Math.abs(p.y) < .98 ? [p.x, p.y] : null; };
  const hook = {
    spot(option: number) { const view = props().publicView; if (!view?.rig) return null; const [x, y, z] = optionTargets(KINDS[view.rig.kind], view.rig.options.length)[option].p; return project(x, y, z); },
    card(index: number) { const view = props().publicView; if (!view) return null; const [x, y, z] = cardPlace(view.advisers.length, index).p; return project(x, y, z); },
    start(): [number, number] | null { if (!start.mesh.visible) return null; const p = start.mesh.getWorldPosition(new Vector3()).project(headset.camera); return [p.x, p.y]; },
    get hover() { return world.hover; },
  };
  window.__baWearer = hook; scope.defer(() => { if (window.__baWearer === hook) delete window.__baWearer; });

  return {
    /** The grip as this screen predicts it, or undefined to take the server's. */
    get grip() { return grip; },
    frame(xr: XrView, pose: XrPose | null) {
      const { publicView: view, serverNowMs } = props(), local = xr.local; banner.update(xr.nowMs); grip = null;
      if (!view) { for (const panel of [card, start, name]) panel.mesh.visible = false; cue.visible = false; return; }
      const now = serverNowMs(), live = view.phase === 'live', stageNow = stageOf(view), alone = solo(view), me = view.roster.findIndex(seat => seat.id === view.wearer), reveal = revealNow(view, now), kind = view.rig ? KINDS[view.rig.kind] : null;
      if (view.turn !== turn) { turn = view.turn; hand.grip = null; hand.latch = true; says = 0; }
      // Each wearer gets the bench in front of them, at their own height, facing the way they face when the glasses go on.
      if (local.worn && (!stage.placed || placed !== view.turn && (view.phase === 'handoff' || view.phase === 'ready'))) { placed = view.turn; stage.placeAt([local.head.p[0], clamp(local.head.p[1] - BENCH.eye, -.6, .15), local.head.p[2]], yawOf(local.head.q)); }
      if (view.phase !== phase) { if (view.phase === 'paused') banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' }); else if (phase === 'paused' || phase === 'recap') banner.hide(); phase = view.phase; }

      // The same hand the server runs, on this screen's own freshest pose: the ring fills without waiting for a snapshot.
      const reach = pose && live ? reachOf(pose) : null, dtMs = xr.dtSeconds * 1000;
      if (stageNow === 'advice' && view.rig && kind) { stepHand(hand, reach, optionTargets(kind, view.rig.options.length), option => !view.done.includes(option), dtMs, PULL[kind]); grip = hand.grip ? [hand.grip.target, Math.round(gripProgress(hand.grip) * 100)] : null; }
      else if (stageNow === 'accuse') { stepHand(hand, reach, cardTargets(view.advisers.length), () => true, dtMs, 0, HOLD.card); grip = hand.grip ? [hand.grip.target, Math.round(gripProgress(hand.grip, HOLD.card) * 100)] : null; }
      else { hand.grip = null; if (!reach?.select) hand.latch = false; }

      // The pointer, and under whatever it is on, what that thing is called: the word the room is shouting.
      const hover = world.hover, onThing = stageNow === 'advice' && hover >= 0 && !!view.rig, onCard = stageNow === 'accuse' && hover >= 0, target = onThing ? optionTargets(kind!, view.rig!.options.length)[hover].p : onCard ? cardPlace(view.advisers.length, hover).p : null;
      if (!xr.hover) { let far = 1.3; if (target) { stage.group.updateWorldMatrix(true, false); far = stage.group.localToWorld(at.set(...target)).distanceTo(from.set(...xr.input.ray.o)); } ui.point(xr.input.ray, far, grip ? 'valid' : target ? 'hover' : 'idle', xr.input.rayFrom === 'hand'); }
      show(name, onThing ? { title: optionName(view.rig!.options[hover]), footer: grip ? 'Hold…' : 'Pinch and hold', tone: grip ? 'coral' : 'cream' } : null);
      if (onThing) { const yaw = optionYaw(view.rig!.options.length, hover); name.mesh.position.set(-Math.sin(yaw) * (BENCH.inner - .03), BENCH.top - .16, -Math.cos(yaw) * (BENCH.inner - .03)); name.mesh.rotation.set(-.35, yaw, 0, 'YXZ'); }

      // What the wearer reads between contraptions.
      const ready = view.phase === 'ready', line = headline(view, now), next = `${view.turn}|${view.round}|${stageNow}|${view.result?.ok}`;
      if (next !== chapter) {
        chapter = next; low = false;
        if (stageNow === 'intro' && kind) banner.show({ eyebrow: `Contraption ${view.round + 1} of ${view.rounds}`, title: `${KIND[kind].task}!`, footer: view.rig!.steps > 1 ? `${view.rig!.steps} of them, in the right order. Listen!` : 'Listen to them. One is lying.', tone: 'sun' }, xr.nowMs, 3400);
        else if (stageNow === 'result' && view.result) banner.show(view.result.ok ? { eyebrow: 'It worked', title: `+${worth(view.round)} to you`, tone: 'lime' } : { eyebrow: view.result.why === 'time' ? 'Too slow' : 'Wrong one', title: line.title, tone: 'coral' }, xr.nowMs, 3600);
      }
      if ((stageNow === 'advice' || stageNow === 'accuse') && !low && view.left <= 8000 && view.left > 0) { low = true; banner.show({ title: stageNow === 'advice' ? 'Hurry! Pick one!' : 'Choose, or nobody is accused', tone: 'coral' }, xr.nowMs, 1800); }
      if (reveal) { const beat = `${reveal.beat}|${reveal.focus}`; if (beat !== told) { told = beat; if (reveal.beat === 'sums') banner.hide(); else banner.hold({ eyebrow: line.eyebrow, title: line.title, tone: line.tone }); } } else told = '';
      show(card, ready ? { eyebrow: alone ? `Turn ${view.index + 1} of ${view.turns}` : `${nameOf(view, view.wearer)} · turn ${view.index + 1} of ${view.turns}`, title: 'Bad Advice', lines: ['The machine wants one thing done. They know which.', 'Point at it, pinch and hold.', 'One of them is lying to you.'], tone: 'sun' }
        : reveal?.beat === 'sums' ? { eyebrow: view.reveal!.abandoned ? 'Turn abandoned' : view.reveal!.caught ? 'You caught a liar!' : view.reveal!.accused ? 'You accused an honest helper' : 'You accused nobody', title: `+${view.reveal!.gains[me] ?? 0} points`, lines: [`The liar${view.reveal!.liars.length > 1 ? 's were' : ' was'} ${view.reveal!.liars.map(id => nameOf(view, id)).join(' and ')}.`], footer: alone ? 'Next turn coming up' : 'Hand the glasses on', tone: 'sun' }
        : view.phase === 'finale' ? { eyebrow: 'Final scores', lines: standings(view).filter(row => !row.bot).slice(0, 5).map(row => `${row.name}  ${row.score}`), footer: 'Thanks for playing', tone: 'sun' } : null);
      show(start, ready ? { title: 'Pinch to start', footer: alone ? 'A pinch anywhere will do' : 'Or tap Start on your phone', tone: 'lime' } : null);

      // A computer adviser has just spoken: its words go under the wearer's eyes as well as in its bubble, and an arrow points at it if it is out of view. The arrow also points back at the bench when they turn away.
      if (view.says.length > says) { const [adviser, text] = view.says[view.says.length - 1]; spoke = adviser; spokeAt = xr.nowMs; banner.show({ eyebrow: `${nameOf(view, view.advisers[adviser])} says`, title: text, tone: 'cream' }, xr.nowMs, 3000); } says = view.rig ? view.says.length : 0;
      const robots = view.advisers.filter(id => view.roster.find(seat => seat.id === id)?.bot), perch = xr.nowMs - spokeAt < 2200 ? PERCH[robots.indexOf(view.advisers[spoke])] : undefined, focus = perch ? [perch[0], perch[1] + .3, perch[2]] : live && (stageNow === 'advice' || stageNow === 'accuse') ? [0, 1.25, -BENCH.radius] : null;
      cue.visible = false;
      if (focus) {
        const lens = headset.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5]; stage.group.updateWorldMatrix(true, false); headset.camera.worldToLocal(stage.group.localToWorld(at.set(focus[0], focus[1], focus[2])));
        if (!(at.z < 0 && Math.abs(at.x) < -at.z * wide * .92 && Math.abs(at.y) < -at.z * tall * .92)) { const angle = Math.atan2(at.y / tall, at.x / wide); cue.visible = true; cue.position.set(Math.cos(angle) * wide * .8, Math.sin(angle) * tall * .8, -1); cue.rotation.z = angle; cue.scale.setScalar(tall * 2.4 * (1 + Math.sin(xr.nowMs / 110) * .15)); }
      }
    },
  };
}
