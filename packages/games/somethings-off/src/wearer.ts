/**
 * The wearer's side: where the cabinet stands, the pointing and the pinch that accuses, and everything the wearer reads
 * (an immersive session shows no DOM, so it is all drawn in the world). It is given the public view only: the glasses are
 * never sent which things changed.
 */
import { Matrix4, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { XR_LAYERS, XrBanner, yawOf, type XrHeadset, type XrPanel, type XrPanelContent, type XrSfx, type XrStage, type XrView } from '../../../party-xr/src/client';
import { CABINET, KIND, KINDS, PLACES, SLOTS, THINGS, clockText, kindValue, lookHeight, slotOnRay, type Look, type Secret, type Settings, type View } from './model';
import type { World } from './render/world';
import { heardText, labelsFor, looksFor, nameOf, playing, revealLine, revealNow, type Label, type Mark } from './show';

type Props = SceneViewProps<Settings, View, Secret | null>;
declare global { interface Window { /** For QA scripts and the demo: where each thing is in the stand-in's view (-1…1, y up), or null when it is out of sight. */ __soWearer?: { spot(slot: number): [number, number] | null; /** The same for the Start button, while it is up. */ start(): [number, number] | null; readonly hover: number } } }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, world: World, sfx: XrSfx, props: () => Props) {
  const ui = headset.ui, hud = headset.hud.group, act = (kind: 'start') => { const view = props().publicView; sfx.play('press'); if (view) void props().sendAction({ kind, turn: view.turn }); };
  const chip = ui.panel(.7, .18, {}, { overlay: false }), card = ui.panel(.96, .5), start = ui.button(.62, .2, {}, () => act('start')), banner = new XrBanner(ui.panel(.96, .2)), name = ui.panel(.36, .1);
  card.mesh.position.set(0, .13, 0); start.mesh.position.set(0, -.27, 0); banner.panel.mesh.position.set(0, -.34, .01); hud.add(card.mesh, start.mesh, banner.panel.mesh);
  // The clock is a sign over the middle case, not a card in the wearer's face: nothing may cover what they are trying to remember.
  chip.mesh.position.set(0, CABINET.top + .2, -CABINET.radius + .2); chip.mesh.rotation.x = .3; name.mesh.visible = false; stage.group.add(chip.mesh, name.mesh); scope.defer(() => { chip.mesh.removeFromParent(); name.mesh.removeFromParent(); });
  // See-through glasses show a narrow slice of the cabinet: an arrow at the edge of view points at whatever just rattled, or back at the cabinet.
  const cue = new Mesh(scope.own(new ShapeGeometry(new Shape().moveTo(.05, 0).lineTo(-.03, .045).lineTo(-.03, -.045).closePath())), scope.own(new MeshBasicMaterial({ color: '#ffd24a', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  cue.layers.set(XR_LAYERS.wearer); cue.renderOrder = 940; cue.visible = false; headset.camera.add(cue); scope.defer(() => cue.removeFromParent());
  const show = (panel: XrPanel, content: XrPanelContent | null) => { panel.mesh.visible = !!content; if (content) panel.set(content); };
  const inverse = new Matrix4(), origin = new Vector3(), aim = new Vector3(), at = new Vector3();
  let placed = -1, turn = -1, phase = '', stageWas: View['stage'] = null, seen = 0, low = false, told = -2, hover = -1, rattled = -1, rattledAt = 0, marks: Mark[] = [], labels: Label[] = [], looks: Look[] | null = null;
  const centre = (slot: number, looksNow: readonly Look[] | null) => { const [x, y, z] = PLACES[slot].p; return at.set(x, y + (looksNow?.[slot] ? lookHeight(looksNow[slot]) / 2 : .1), z); };
  const hook = { spot(slot: number): [number, number] | null { stage.group.updateWorldMatrix(true, false); const p = stage.group.localToWorld(centre(slot, looks).clone()).project(headset.camera); return p.z < 1 && Math.abs(p.x) < .98 && Math.abs(p.y) < .98 ? [p.x, p.y] : null; }, start(): [number, number] | null { if (!start.mesh.visible) return null; const p = start.mesh.getWorldPosition(new Vector3()).project(headset.camera); return [p.x, p.y]; }, get hover() { return hover; } };
  window.__soWearer = hook; scope.defer(() => { if (window.__soWearer === hook) delete window.__soWearer; });

  return {
    get looks() { return looks; }, get marks() { return marks; }, get labels() { return labels; },
    frame(xr: XrView) {
      const { publicView: view, serverNowMs, sendAction } = props(), local = xr.local; banner.update(xr.nowMs); marks = []; labels = []; looks = null; hover = -1;
      if (!view) { for (const panel of [chip, card, start, name]) panel.mesh.visible = false; cue.visible = false; return; }
      const now = serverNowMs(), live = view.phase === 'live', stageNow = playing(view) ? view.stage : null, solo = view.wearer === view.headsetId, me = view.roster.findIndex(seat => seat.id === view.wearer), reveal = revealNow(view, now);
      if (view.turn !== turn) { turn = view.turn; seen = 0; low = false; told = -2; }
      // Each wearer gets the cabinet round them, at their own height, facing the way they face when the glasses go on.
      if (local.worn && (!stage.placed || placed !== view.turn && (view.phase === 'handoff' || view.phase === 'ready'))) { placed = view.turn; stage.placeAt([local.head.p[0], clamp(local.head.p[1] - CABINET.eye, -.6, .15), local.head.p[2]], yawOf(local.head.q)); }
      looks = looksFor(view, null, now); labels = labelsFor(view, null, now);
      if (view.phase !== phase) { if (view.phase === 'paused') banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' }); else if (phase === 'paused' || phase === 'recap') banner.hide(); phase = view.phase; }
      if (stageNow !== stageWas) { if (stageNow === 'hunt') banner.show({ eyebrow: 'Lights on', title: `Find ${view.saboteurs} change${view.saboteurs === 1 ? '' : 's'}!`, footer: 'Point and pinch. A wrong guess costs 4 seconds.', tone: 'lime' }, xr.nowMs, 3200); stageWas = stageNow; }

      // Pointing, in the cabinet's own space. Forgiving: the nearest thing within eight degrees of the ray.
      stage.group.updateWorldMatrix(true, false); inverse.copy(stage.group.matrixWorld).invert(); origin.set(...xr.input.ray.o).applyMatrix4(inverse); aim.set(...xr.input.ray.d).transformDirection(inverse);
      const frozen = view.frozen > 0, hunting = live && stageNow === 'hunt', can = !!looks && live && (stageNow === 'study' || hunting) && !xr.hover;
      hover = can ? slotOnRay({ o: [origin.x, origin.y, origin.z], d: [aim.x, aim.y, aim.z] }, looks, 8) : -1;
      const known = hover >= 0 && (view.found.some(found => found.a === hover || found.b === hover));
      if (hover >= 0) marks.push({ slot: hover, color: hunting ? frozen ? '#ff5748' : '#ffd24a' : '#fff6e5', pulse: hunting && !frozen && !known });
      if (!xr.hover) ui.point(xr.input.ray, hover >= 0 ? centre(hover, looks).sub(origin).length() : 1.4, hover < 0 ? 'idle' : !hunting ? 'hover' : frozen || known ? 'invalid' : 'valid', xr.input.rayFrom === 'hand');
      show(name, hover >= 0 && looks ? { title: THINGS[looks[hover][0]].name, ...(hunting ? { footer: frozen ? 'Hands frozen…' : known ? 'Already found' : 'Pinch to accuse' } : {}), tone: hunting && !frozen ? 'sun' : 'cream' } : null);
      if (hover >= 0 && looks) { const place = PLACES[hover]; name.mesh.position.set(place.p[0] + Math.sin(place.yaw) * .2, place.p[1] + lookHeight(looks[hover]) + .11, place.p[2] + Math.cos(place.yaw) * .2); name.mesh.rotation.y = place.yaw; }
      if (hunting && hover >= 0 && !frozen && !known && xr.input.pressed && !xr.uiUsed) void sendAction({ kind: 'accuse', turn: view.turn, slot: hover }).then(result => { if (!result.accepted) banner.show({ title: result.reason ?? 'That did not count', tone: 'coral' }, performance.now(), 1800); });

      // What the wearer reads.
      const ready = view.phase === 'ready', hidden = view.heard.slice(); for (const found of view.found) { const index = hidden.indexOf(found.kind); if (index >= 0) hidden.splice(index, 1); }
      show(chip, stageNow === 'study' ? { eyebrow: 'Memorise the cabinet', title: clockText(view.left), progress: view.left / view.total, tone: 'sun' }
        : stageNow === 'hunt' ? { eyebrow: `Found ${view.tally.found} of ${view.saboteurs}`, title: clockText(view.left), footer: hidden.length ? `Still hiding: ${heardText(hidden).join(', ')}` : 'That is all of them!', progress: view.left / view.total, tone: view.left <= 10000 ? 'coral' : 'lime' } : null);
      show(card, ready ? { eyebrow: solo ? `Turn ${view.index + 1} of ${view.turns}` : `${nameOf(view, view.wearer)} · turn ${view.index + 1} of ${view.turns}`, title: 'Something’s Off', lines: ['Memorise the cabinet: 20 seconds.', 'Lights out: the others change one thing each.', 'Then point at what changed and pinch.'], tone: 'sun' }
        : stageNow === 'dark' ? { eyebrow: 'Lights out', title: `${view.saboteurs} thing${view.saboteurs === 1 ? ' is' : 's are'} changing…`, lines: [view.heard.length ? `You heard: ${heardText(view.heard).join(', ')}.` : 'Listen. Every kind of mischief makes its own noise.'], tone: 'grape' }
        : reveal && reveal.index >= view.reveal!.items.length ? { eyebrow: view.reveal!.abandoned ? 'Turn abandoned' : view.reveal!.sweep ? 'A clean sweep!' : `You found ${view.tally.found} of ${view.reveal!.items.length}`, title: `+${view.reveal!.gains[me] ?? 0} points`, lines: [`${view.reveal!.wrongs} wrong guess${view.reveal!.wrongs === 1 ? '' : 'es'}.`], footer: solo ? 'Next turn coming up' : 'Hand the glasses on', tone: 'sun' }
        : view.phase === 'finale' ? { eyebrow: 'Final scores', lines: view.roster.map((seat, index) => ({ seat, score: view.scores[index] })).filter(row => !row.seat.bot).sort((a, b) => b.score - a.score).slice(0, 5).map(row => `${row.seat.name}  ${row.score}`), footer: 'Thanks for playing', tone: 'sun' } : null);
      show(start, ready ? { title: 'Pinch to start', footer: solo ? 'A pinch anywhere will do' : 'Or tap Start on your phone', tone: 'lime' } : null);
      if (hunting && !low && view.left <= 10000) { low = true; banner.show({ title: 'Ten seconds!', tone: 'coral' }, xr.nowMs, 1800); }
      for (const event of view.events) {
        if (event.n <= seen) continue; seen = event.n; if (now - event.t > 2500) continue;
        if (event.k === 'found') banner.show({ eyebrow: `${nameOf(view, event.by)} did it`, title: `Found: ${KIND[KINDS[event.kind ?? 0]].heard}!`, footer: `+${kindValue(event.kind ?? 0)} to you`, tone: 'lime' }, xr.nowMs, 2400);
        else if (event.k === 'wrong') banner.show({ title: 'Nope: that one is innocent', footer: 'Four seconds gone', tone: 'coral' }, xr.nowMs, 2000);
        else if (event.k === 'rattle') { rattled = event.s ?? -1; rattledAt = xr.nowMs; }
      }
      // The reveal, one change at a time: the cabinet shows it happen again and the banner says who.
      if (reveal && reveal.index !== told) {
        told = reveal.index; const items = view.reveal!.items;
        if (reveal.index < 0) banner.hold({ eyebrow: 'Time!', title: 'This is how it was…', tone: 'sun' });
        else if (reveal.index < items.length) { const line = revealLine(view, items[reveal.index]); banner.hold({ eyebrow: line.found ? 'Caught' : 'You missed it', title: `${line.who} ${line.did}`, footer: line.verdict, tone: line.found ? 'lime' : 'coral' }); }
        else banner.hide();
      }
      if (reveal && reveal.index >= 0 && reveal.index < view.reveal!.items.length) { const item = view.reveal!.items[reveal.index], color = view.roster.find(seat => seat.id === item.by)?.color ?? '#fff6e5'; marks.push({ slot: item.a, color, pulse: true }); if (item.b !== undefined) marks.push({ slot: item.b, color, pulse: true }); }

      // The cue: something just rattled out of view, the reveal is somewhere else, or the wearer has turned away from the cabinet.
      const focus = xr.nowMs - rattledAt < 1500 && rattled >= 0 && (stageNow === 'hunt' || stageNow === 'study') ? rattled : marks.find(mark => mark.slot !== hover)?.slot ?? (looks && live ? 13 : -1);
      cue.visible = false;
      if (focus >= 0) {
        const lens = headset.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5], inView = (slot: number) => { headset.camera.worldToLocal(stage.group.localToWorld(centre(slot, looks))); return at.z < 0 && Math.abs(at.x) < -at.z * wide * .92 && Math.abs(at.y) < -at.z * tall * .92; };
        // The cabinet itself needs no arrow while any of it is in view.
        let needed = !inView(focus); if (needed && focus === 13 && rattled !== 13) for (let slot = 0; slot < SLOTS && needed; slot += 4) needed = !inView(slot);
        if (needed) { inView(focus); const angle = Math.atan2(at.y / tall, at.x / wide); cue.visible = true; cue.position.set(Math.cos(angle) * wide * .8, Math.sin(angle) * tall * .8, -1); cue.rotation.z = angle; cue.scale.setScalar(tall * 2.4 * (1 + Math.sin(xr.nowMs / 110) * .15)); }
      }
    },
  };
}
