/**
 * The wearer's side: where the workshop stands, the grip their own screen predicts between snapshots, and everything they
 * read (an immersive session shows no DOM, so it is all drawn in the world). It is given the public view only: the glasses
 * are never sent which thing is right or who is lying.
 */
import { Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import type { XrHeadset, XrPose, XrSfx, XrStage, XrView } from '../../../party-xr/src/client';
import { XR_TURN_DEFAULTS } from '../../../party-xr/src/turns';
import { XR_LAYERS } from '../../../party-xr/src/layers';
import { unpackPose, yawOf } from '../../../party-xr/src/pose';
import { XrBanner, type XrPanel, type XrPanelContent } from '../../../party-xr/src/ui';
import { BENCH, HOLD, KIND, KINDS, PERCH, PULL, TIME, cardPlace, cardTargets, clockText, gripProgress, optionName, liarsFor, optionTargets, reachOf, stepHand, worth, type Hand, type Secret, type Settings, type View } from './model';
import type { World } from './render/world';
import { headline, nameOf, recordOf, revealNow, solo, stageOf, standingOf, standings } from './show';

type Props = SceneViewProps<Settings, View, Secret | null>;
declare global { interface Window { /** For QA scripts and the demo: where things are in the stand-in's view (-1…1, y up), or null when out of sight. */ __baWearer?: { spot(option: number): [number, number] | null; card(index: number): [number, number] | null; start(): [number, number] | null; scan(): [number, number] | null; readonly hover: number; readonly frames: number } } }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, world: World, sfx: XrSfx, props: () => Props) {
  const ui = headset.ui, hud = headset.hud.group, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const card = ui.panel(1.28, .68), banner = new XrBanner(ui.panel(.92, .21)), name = ui.panel(.76, .17);
  let busy = false, frames = 0;
  function press(intent: 'scan' | 'start') {
    const view = props().publicView;
    if (!view || busy) return;
    sfx.play('press');
    // The turn director already counts every new pinch while ready.
    if (intent === 'start' && view.phase !== 'finale') return;
    busy = true;
    const action = intent === 'scan' ? { kind: 'scan', turn: view.turn, round: view.round, step: view.done.length } : { kind: 'again', turn: view.turn };
    void props().sendAction(action).then(response => {
      if (!response.accepted && !scope.signal.aborted && props().publicView?.turn === view.turn) banner.show({ title: response.reason ?? 'Try again', tone: 'coral' }, performance.now());
    }).finally(() => { busy = false; });
  }
  const start = ui.button(.74, .28, {}, () => press('start')), scan = ui.button(.41, .22, { title: 'Scan', footer: 'One true clue', tone: 'sky' }, () => press('scan'));
  card.mesh.position.set(0, .14, 0); start.mesh.position.set(0, -.39, 0);
  banner.panel.mesh.position.set(0, .4, .01); name.mesh.position.set(0, .4, .01);
  hud.add(card.mesh, start.mesh, name.mesh, banner.panel.mesh);
  scan.mesh.position.set(-.6, 1.94, -1.23); scan.mesh.rotation.y = .45; stage.group.add(scan.mesh);
  for (const panel of [scan, card, start, name]) panel.mesh.visible = false;
  scope.defer(() => scan.mesh.removeFromParent());
  // The splat belongs on the visor: glued to the wearer's eyes, and drawn for them only.
  world.fx.visor.layers.set(XR_LAYERS.wearer); headset.camera.add(world.fx.visor); scope.defer(() => world.fx.visor.removeFromParent());
  // See-through glasses show a narrow slice of the world: an arrow at the edge of view points back at the bench, or at whoever just spoke.
  const cue = new Mesh(scope.own(new ShapeGeometry(new Shape().moveTo(.05, 0).lineTo(-.03, .045).lineTo(-.03, -.045).closePath())), scope.own(new MeshBasicMaterial({ color: '#ffd24a', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  cue.layers.set(XR_LAYERS.wearer); cue.renderOrder = 940; cue.visible = false; headset.camera.add(cue); scope.defer(() => cue.removeFromParent());
  const show = (panel: XrPanel, content: XrPanelContent | null) => { panel.mesh.visible = !!content; if (content) panel.set(content); };
  const at = new Vector3(), from = new Vector3(), hand: Hand = { grip: null, latch: true };
  let placed = -1, turn = -1, phase = '', chapter = '', told = '', low = false, says = 0, spokeAt = -1e9, spoke = 0, committed = -1;
  const project = (x: number, y: number, z: number): [number, number] | null => { stage.group.updateWorldMatrix(true, false); const p = stage.group.localToWorld(at.set(x, y, z)).project(headset.camera); return p.z < 1 && Math.abs(p.x) < .98 && Math.abs(p.y) < .98 ? [p.x, p.y] : null; };
  const hook = {
    spot(option: number) { const view = props().publicView; if (!view?.rig) return null; const [x, y, z] = optionTargets(KINDS[view.rig.kind], view.rig.options.length)[option].p; return project(x, y, z); },
    card(index: number) { const view = props().publicView; if (!view) return null; const [x, y, z] = cardPlace(view.advisers.length, index).p; return project(x, y, z); },
    start(): [number, number] | null { if (!start.mesh.visible) return null; const p = start.mesh.getWorldPosition(new Vector3()).project(headset.camera); return [p.x, p.y]; },
    scan(): [number, number] | null { return scan.mesh.visible ? project(scan.mesh.position.x, scan.mesh.position.y, scan.mesh.position.z) : null; },
    get hover() { return world.hover; },
    get frames() { return frames; },
  };
  window.__baWearer = hook; scope.defer(() => { if (window.__baWearer === hook) delete window.__baWearer; });

  return {
    place({ local, resumed }: XrView) {
      const view = props().publicView;
      // The previous wearer can still be looking at the bench during handoff.
      if (view && local.worn && (resumed || placed !== view.turn || view.phase === 'ready' && phase !== 'ready' || view.phase === 'live' && phase === 'paused')) {
        placed = view.turn;
        stage.placeAt([local.head.p[0], clamp(local.head.p[1] - BENCH.eye, -.6, .15), local.head.p[2]], yawOf(local.head.q));
      }
    },
    frame(xr: XrView, pose: XrPose) {
      frames++;
      const { publicView: view, serverNowMs } = props(); banner.update(xr.nowMs);
      if (!view) { for (const panel of [card, start, name, scan]) panel.mesh.visible = false; cue.visible = false; return; }
      const now = serverNowMs(), live = view.phase === 'live', stageNow = stageOf(view), alone = solo(view), me = view.roster.findIndex(seat => seat.id === view.headsetId), reveal = revealNow(view, now), kind = view.rig ? KINDS[view.rig.kind] : null;
      if (view.turn !== turn) { turn = view.turn; hand.grip = null; hand.latch = true; says = 0; }
      const ready = view.phase === 'ready';
      if (view.phase !== phase) { if (view.phase === 'paused') banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' }); else if (phase === 'paused' || phase === 'recap') banner.hide(); phase = view.phase; }

      // The same hand the server runs, on this screen's own freshest pose: the ring fills without waiting for a snapshot.
      const reach = pose.worn && live ? reachOf(pose) : null, dtMs = xr.dtSeconds * 1000;
      const next = `${view.turn}|${view.round}|${stageNow}|${view.done.length}|${view.scan}`;
      if (next !== chapter || !reach?.select) committed = -1;
      if (next !== chapter) { hand.grip = null; hand.latch = !!reach?.select; }
      if (committed < 0) {
        if (live && stageNow === 'advice' && view.rig && kind) committed = stepHand(hand, reach, optionTargets(kind, view.rig.options.length), option => !view.done.includes(option), dtMs, PULL[kind]);
        else if (live && stageNow === 'accuse') committed = stepHand(hand, reach, cardTargets(view.advisers.length), () => true, dtMs, 0, HOLD.card);
        else { hand.grip = null; if (!reach?.select) hand.latch = false; }
      }
      let grip: [number, number] | null = hand.grip ? [hand.grip.target, gripProgress(hand.grip, stageNow === 'accuse' ? HOLD.card : HOLD.ms) * 100] : committed >= 0 ? [committed, 100] : null;
      // The room may have sampled a different target at pinch-down. Only reconcile that same pinch.
      if (reach?.select && view.grip && view.pose && view.grip[0] !== grip?.[0]) {
        const received = unpackPose(view.pose);
        if (received.select && received.selects === pose.selects) {
          if (hand.grip) hand.grip.target = view.grip[0];
          grip = view.grip;
        }
      }
      world.update({ view, pose, nowMs: now, seconds: xr.nowMs / 1000, dt: xr.dtSeconds, camera: headset.camera, grip, blend: xr.blend });

      // The pointer, and under whatever it is on, what that thing is called: the word the room is shouting.
      const hover = world.hover, onThing = stageNow === 'advice' && hover >= 0 && !!view.rig?.options[hover], onCard = stageNow === 'accuse' && hover >= 0 && hover < view.advisers.length, target = onThing ? optionTargets(kind!, view.rig!.options.length)[hover].p : onCard ? cardPlace(view.advisers.length, hover).p : null;
      if (!xr.hover || grip) {
        const { ray, rayFrom } = xr.input;
        const far = target ? stage.group.localToWorld(at.set(...target)).sub(from.set(...ray.o)).length() : 1.3;
        ui.point(grip && target ? { o: ray.o, d: at.normalize().toArray() } : ray, far, grip ? 'valid' : target ? 'hover' : 'idle', rayFrom === 'hand');
      }
      scan.mesh.visible = live && stageNow === 'advice' && view.scanner;
      const line = headline(view, now), liars = liarsFor(view.advisers.length);
      if (next !== chapter) {
        chapter = next; low = false; says = view.scan ? view.says.length : 0;
        if (stageNow === 'intro' && kind) banner.show({ eyebrow: `Machine ${view.round + 1} of ${view.rounds}`, title: KIND[kind].task, footer: view.rig!.steps > 1 ? 'Two in order. Release between picks.' : 'Listen to the clues. Watch the flags.', tone: 'sun' }, xr.nowMs, 2900);
        else if (stageNow === 'advice' && view.scan) banner.show({ eyebrow: 'Scanner • true clue', title: view.scan, tone: 'sky' }, xr.nowMs);
        else if (stageNow === 'advice' && view.done.length) banner.show({ eyebrow: 'First one right!', title: 'Release, then pick the second', tone: 'lime' }, xr.nowMs, 1850);
        else if (stageNow === 'result' && view.result) banner.show(view.result.ok ? { eyebrow: 'It worked!', title: `+${worth(view.rig!.steps)} points`, tone: 'lime' } : { eyebrow: view.result.why === 'time' ? 'Too slow' : 'Wrong one', title: line.title, tone: 'coral' }, xr.nowMs, 2800);
        else if (stageNow === 'accuse') banner.show({ eyebrow: 'Find a liar • +3', title: 'Pinch and hold one name', footer: 'Check the flags they got right.', tone: 'grape' }, xr.nowMs, 3400);
      }
      if (live && stageNow === 'result' && view.round + 1 === view.rounds && view.t >= 2800 && !alone)
        banner.hold({ title: 'Phones are predicting', footer: `Pick a liar next · ${clockText(TIME.predict - view.t)}s`, tone: 'grape' });
      if (live && (stageNow === 'advice' || stageNow === 'accuse') && !low && view.left <= 6800 && view.left > 0) { low = true; banner.show({ title: stageNow === 'advice' ? 'Last chance!' : 'Accuse a liar!', tone: 'coral' }, xr.nowMs, 1400); }
      if (reveal) { const beat = `${reveal.beat}|${reveal.focus}`; if (beat !== told) { told = beat; if (reveal.beat === 'sums') banner.hide(); else banner.hold({ eyebrow: line.eyebrow, title: line.title, tone: line.tone }); } } else told = '';
      show(card, ready ? {
        eyebrow: `${nameOf(view, view.headsetId)} · turn ${view.index + 1} of ${view.turns}`,
        title: 'Bad Advice',
        lines: [`Listen to the clues. ${liars === 1 ? 'One adviser lies.' : view.crew.length ? 'Two crews lie.' : 'Two advisers lie.'}`, 'Point and pinch for 1 second. Release to cancel.', 'Pinch Scan for one true clue each turn.', 'After the last machine, accuse a liar.'],
        tone: 'sun',
      } : reveal?.beat === 'sums' ? { eyebrow: view.reveal!.abandoned ? 'Turn abandoned' : view.reveal!.caught ? 'You caught a liar!' : view.reveal!.accused ? 'You accused a helper' : 'Nobody accused', title: `+${view.reveal!.gains[me] ?? 0} points`, lines: [`Lying this turn · ${view.reveal!.liars.map(id => nameOf(view, id)).join(' and ')}`], footer: view.index + 1 === view.turns ? 'Final scores coming up' : `Turn ${view.index + 2} of ${view.turns} coming up`, tone: 'sun' }
        : view.phase === 'finale' ? { eyebrow: 'Final scores', title: alone ? `${view.scores[0]} points!` : 'Top inventors', lines: alone ? ['Try another set of machines.'] : standings(view).slice(0, 5).map(row => `${row.name}  ${row.score}`), footer: alone ? 'Thanks for playing!' : standingOf(view, view.headsetId) ?? 'Full scores on your phone', tone: 'sun' } : null);
      show(start, ready ? { title: 'Pinch to start', footer: view.left ? `Skipping in ${clockText(view.left)}s` : `Starts in ${clockText(XR_TURN_DEFAULTS.readyMs - now + view.phaseAt)}s`, tone: 'lime' } : view.phase === 'finale' ? { title: 'Play again', footer: 'Point here and pinch', tone: 'lime' } : null);
      // A computer adviser has just spoken: its words go under the wearer's eyes as well as in its bubble, and an arrow points at it if it is out of view. The arrow also points back at the bench when they turn away.
      if (live && stageNow === 'advice' && view.says.length > says && !(view.scan && banner.panel.mesh.visible)) { const [adviser, text] = view.says[view.says.length - 1]; spoke = adviser; spokeAt = xr.nowMs; banner.show({ eyebrow: `${nameOf(view, view.advisers[adviser])} says`, title: text, tone: 'cream' }, xr.nowMs, 3000); } says = view.rig ? view.says.length : 0;
      // Keep the machine clock in play. Otherwise a head-locked message would repeat the sign right behind it.
      const timed = live && (stageNow === 'advice' || stageNow === 'accuse');
      world.shop.sign.mesh.visible = !card.mesh.visible && (timed || !banner.panel.mesh.visible);
      const pull = kind && PULL[kind], targetName = onThing ? `#${hover + 1} · ${optionName(view.rig!.options[hover])}` : onCard ? nameOf(view, view.advisers[hover]) : null;
      const gesture = pull ? `Hold or ${pull > 0 ? 'lift' : 'pull down'}` : 'Keep holding';
      show(name, live && targetName && !banner.panel.mesh.visible ? { title: targetName, footer: grip ? gesture : onCard ? `${recordOf(view, hover)} · hold to accuse` : 'Pinch and hold', tone: grip ? 'sun' : 'cream', progress: grip ? Math.floor(grip[1] / 5) / 20 : undefined } : null);
      const robots = view.advisers.filter(id => view.roster.find(seat => seat.id === id)?.bot), perch = xr.nowMs - spokeAt < 2200 ? PERCH[robots.indexOf(view.advisers[spoke])] : undefined, focus = perch ? [perch[0], perch[1] + .3, perch[2]] : live && (stageNow === 'advice' || stageNow === 'accuse') ? [0, 1.25, -BENCH.radius] : null;
      cue.visible = false;
      if (focus) {
        const lens = headset.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5]; stage.group.updateWorldMatrix(true, false); headset.camera.worldToLocal(stage.group.localToWorld(at.set(focus[0], focus[1], focus[2])));
        if (!(at.z < 0 && Math.abs(at.x) < -at.z * wide * .92 && Math.abs(at.y) < -at.z * tall * .92)) {
          const angle = at.z >= 0 ? (at.x < -.03 ? Math.PI : 0) : Math.atan2(at.y / tall, at.x / wide);
          cue.visible = true; cue.position.set(Math.cos(angle) * wide * .8, Math.sin(angle) * tall * .8, -1); cue.rotation.z = angle; cue.scale.setScalar(tall * 2.4 * (reduced ? 1 : 1 + Math.sin(xr.nowMs / 180) * .12));
        }
      }
    },
  };
}
