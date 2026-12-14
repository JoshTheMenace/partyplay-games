/** All glasses instructions and actions live in 3D. The wearer sees only the public cabinet. */
import { Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import type { XrHeadset, XrSfx, XrStage, XrView } from '../../../party-xr/src/client';
import { XR_LAYERS } from '../../../party-xr/src/layers';
import { yawOf, type XrPose } from '../../../party-xr/src/pose';
import { XrBanner, type XrPanel, type XrPanelContent } from '../../../party-xr/src/ui';
import { XR_TURN_DEFAULTS } from '../../../party-xr/src/turns';
import { CABINET, COLLECTIONS, COLS, KIND, KINDS, PLACES, SEALS, SLOTS, THINGS, TIME, clockText, lookHeight, slotOnRay, type Action, type Look, type Secret, type Settings, type View } from './model';
import { cabinet, clueText, nameOf, playing, revealLine, revealNow, scanText, sealText, type Mark } from './show';

type Props = SceneViewProps<Settings, View, Secret | null>;
type Spot = [number, number] | null;
declare global {
  interface Window {
    __soWearer?: {
      spot(slot: number): Spot; start(): Spot; scan(): Spot;
      readonly hover: number; readonly button: string | null;
      readonly frame: number; readonly phase: string; readonly stage: View['stage'];
    };
  }
}

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, sfx: XrSfx, props: () => Props) {
  const ui = headset.ui, hud = headset.hud.group, looksFor = cabinet(), reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const chip = ui.panel(.86, .32), card = ui.panel(1.64, .85), name = ui.panel(.5, .11, {}, { density: 1650 });
  const start = ui.button(1.04, .31, {}, () => sfx.play('press')), banner = new XrBanner(ui.panel(1.3, .28));
  // The shared turn director starts on any press. A second start action here would race the pose packet.
  card.mesh.position.set(0, .215, 0); start.mesh.position.set(0, -.425, 0);
  banner.panel.mesh.position.set(0, -.56, .01);
  const transmit = async (action: Action) => {
    const { sendAction, connected } = props();
    if (!connected || pending) return;
    pending = true;
    try {
      const result = await sendAction(action);
      if (!result.accepted && !scope.signal.aborted) banner.show({ title: result.reason ?? 'Try again', tone: 'coral' }, performance.now(), 1700);
    } catch {
      if (!scope.signal.aborted) banner.show({ title: 'Reconnecting…', tone: 'coral' }, performance.now(), 1700);
    } finally { pending = false; }
  };
  const scan = () => {
    const view = props().publicView;
    if (!view || view.scan || view.phase !== 'live' || view.stage !== 'hunt' || pending) return;
    openMs = 0;
    void transmit({ kind: 'scan', turn: view.turn });
  };
  const scanner = ui.button(.86, .32, {}, scan);
  const preview = headset.getState().standIn;
  for (const [i, panel] of [chip, scanner].entries()) {
    panel.mesh.position.set(i ? .45 : -.45, .74, 0);
    panel.mesh.rotation.x = preview ? 0 : .33;
  }
  // Keep the gentle follow on the glasses. A flat preview has much less vertical room.
  const signs = preview ? headset.camera : hud;
  signs.add(chip.mesh, scanner.mesh, banner.panel.mesh);
  hud.add(card.mesh, start.mesh);
  stage.group.add(name.mesh);
  const show = (panel: XrPanel, content: XrPanelContent | null) => {
    panel.mesh.visible = !!content;
    if (content) panel.set(content);
  };
  for (const panel of [chip, scanner, card, start, name, banner.panel]) panel.mesh.visible = false;
  const cueShape = new Shape().moveTo(.052, 0).lineTo(-.04, .045).lineTo(-.018, 0).lineTo(-.04, -.045).closePath();
  const cue = new Mesh(scope.own(new ShapeGeometry(cueShape)), scope.own(new MeshBasicMaterial({ color: '#ffd24a', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })));
  cue.layers.set(XR_LAYERS.wearer); cue.renderOrder = 940; cue.visible = false;
  headset.camera.add(cue); scope.defer(() => cue.removeFromParent());

  const origin = new Vector3(), at = new Vector3(), marks: Mark[] = [];
  let placed = -1, turn = -1, seen = 0, low = false, told = -2, hover = -1, rattled = -1, rattleUntil = 0, openMs = 0, pending = false;
  let phase = '', stageWas: View['stage'] = null, looks: Look[] | null = null, frame = 0, button: string | null = null;
  const centre = (slot: number) => {
    const [x, y, z] = PLACES[slot].p;
    return at.set(x, y + (looks?.[slot] ? lookHeight(looks[slot]) / 2 : .1), z);
  };
  const project = (point: Vector3): Spot => {
    const p = point.project(headset.camera);
    return p.z < 1 && Math.abs(p.x) < .99 && Math.abs(p.y) < .99 ? [p.x, p.y] : null;
  };
  const hook = {
    spot: (slot: number) => project(stage.group.localToWorld(centre(slot))),
    start: () => start.mesh.visible ? project(start.mesh.getWorldPosition(at)) : null,
    scan: () => scanner.enabled ? project(scanner.mesh.getWorldPosition(at)) : null,
    get hover() { return hover; },
    get button() { return button; },
    get frame() { return frame; },
    get phase() { return phase; },
    get stage() { return stageWas; },
  };
  window.__soWearer = hook;
  scope.defer(() => { if (window.__soWearer === hook) delete window.__soWearer; });

  function arrow(focus: number, anyCase: boolean, nowMs: number) {
    cue.visible = false;
    if (focus < 0) return;
    const lens = headset.camera.projectionMatrix.elements, wide = 1 / lens[0], tall = 1 / lens[5];
    const visible = (slot: number) => {
      headset.camera.worldToLocal(stage.group.localToWorld(centre(slot)));
      return at.z < 0 && Math.abs(at.x) < -at.z * wide * .9 && Math.abs(at.y) < -at.z * tall * .9;
    };
    if (anyCase) for (let slot = 0; slot < SLOTS; slot += 4) if (visible(slot)) return;
    if (visible(focus)) return;
    const angle = at.z >= 0 ? (at.x < -.03 ? Math.PI : 0) : Math.atan2(at.y / tall, at.x / wide);
    cue.visible = true;
    cue.position.set(Math.cos(angle) * wide * .82, Math.sin(angle) * tall * .82, -1);
    cue.rotation.z = angle;
    cue.scale.setScalar(tall * 1.8 * (reduced.matches ? 1 : 1 + Math.sin(nowMs / 150) * .1));
  }

  return {
    get looks() { return looks; }, marks,
    place({ local, resumed }: XrView) {
      const view = props().publicView;
      // The previous wearer can still be looking at the cabinet during handoff.
      if (view && local.worn && (resumed || placed !== view.turn || view.phase === 'ready' && phase !== 'ready' || view.phase === 'live' && phase === 'paused')) {
        placed = view.turn;
        stage.placeAt([local.head.p[0], Math.max(-.72, Math.min(.38, local.head.p[1] - CABINET.eye)), local.head.p[2]], yawOf(local.head.q));
      }
    },
    frame(xr: XrView, pose: XrPose) {
      const { publicView: view, serverNowMs } = props(), { local, nowMs, input } = xr;
      banner.update(nowMs); marks.length = 0; looks = null; hover = -1;
      if (!view) return;
      frame++;
      button = xr.hover === start ? 'start' : xr.hover === scanner ? 'scan' : null;
      if (preview) {
        const lens = headset.camera.projectionMatrix.elements, d = Math.max(1.38, .98 * lens[0]);
        const x = d / lens[0] - .51, y = d / lens[5] - .22;
        chip.mesh.position.set(-x, y, -d);
        scanner.mesh.position.set(x, y, -d);
        banner.panel.mesh.position.set(0, -y, -d);
      }
      const now = serverNowMs(), live = view.phase === 'live', current = playing(view) ? view.stage : null;
      const study = current === 'study' && live, hunt = current === 'hunt' && live, ready = view.phase === 'ready';
      const solo = view.roster.some(seat => seat.id === view.headsetId), me = view.roster.findIndex(seat => seat.id === view.wearer);
      const reveal = revealNow(view, now), item = reveal ? view.reveal!.items[reveal.index] : null;
      if (view.turn !== turn) {
        turn = view.turn; seen = 0; low = false; told = -2; openMs = rattleUntil = 0; banner.hide();
      }
      looks = looksFor(view, now);
      if (view.phase !== phase) {
        if (view.phase === 'paused') banner.hold({ title: 'Paused', footer: 'Waiting for tracking', tone: 'coral' });
        else if (phase === 'paused' || phase === 'recap') banner.hide();
        phase = view.phase;
      }
      const changed = current !== stageWas;
      if (changed) {
        banner.hide(); stageWas = current;
        if (hunt) banner.show({ title: `Find ${view.saboteurs} trick${view.saboteurs === 1 ? '' : 's'}`, lines: ['Point & pinch · Miss costs 4s and 1 point'], tone: 'lime' }, nowMs, 2300);
      }

      const frozen = view.frozen > 0;
      if (looks && (study || hunt) && !xr.hover && pose.worn) hover = slotOnRay(pose.ray, looks);
      const known = hover >= 0 && (view.found.some(found => found.a === hover || found.b === hover) || view.accused.includes(hover));
      const marked = view.seals.find(([shelf]) => shelf === Math.floor(hover / COLS));
      const disabled = study ? !!marked || view.seals.length >= SEALS : frozen || known || view.tally.found === view.saboteurs;
      if (hover >= 0) marks.push({ slot: hover, color: frozen ? '#ff5748' : disabled ? '#fff6e5' : hunt ? '#ffd24a' : '#6ef5db', pulse: !disabled });
      if (!xr.hover) ui.point(input.ray, hover >= 0 ? centre(hover).distanceTo(origin.set(...pose.ray.o)) : ready || hunt || study ? 1.45 : null,
        hover < 0 ? 'idle' : disabled ? 'invalid' : study ? 'hover' : 'valid', input.rayFrom === 'hand');
      if (hover >= 0 && looks) {
        const place = PLACES[marked ? marked[0] * COLS + 1 : hover];
        name.mesh.position.set(place.p[0] + Math.sin(place.yaw) * .18, place.p[1] - .043, place.p[2] + Math.cos(place.yaw) * .18);
        name.mesh.rotation.y = place.yaw;
        const label = frozen ? 'Frozen' : known ? 'Already tried' : THINGS[looks[hover][0]].name;
        show(name, { title: marked ? `${label} · ${sealText(marked[1])}` : label, tone: frozen ? 'coral' : hunt ? 'sun' : 'cream' });
        if (input.pressed && !xr.uiUsed && !disabled && !changed) void transmit({ kind: study ? 'seal' : 'accuse', turn, slot: hover });
      } else name.mesh.visible = false;

      // Either hand can scan. A single pinch on the sign also works with a ray-only controller.
      scanner.enabled = hunt && !view.scan;
      const raised = (hand: typeof local.hands.left) => hand?.open && !hand.pinching && hand.tip[1] > local.head.p[1] - .28;
      openMs = scanner.enabled && xr.presenting && local.worn && !input.select && (raised(local.hands.left) || raised(local.hands.right))
        ? openMs + Math.min(80, xr.dtSeconds * 1000) : 0;
      if (openMs >= TIME.scanHold) scan();
      const left = Math.ceil(view.left / 1000);
      show(chip, study || hunt ? {
        title: study ? clockText(view.left) : `${clockText(view.left)}  ·  ${view.tally.found}/${view.saboteurs}`,
        tone: left <= 5 ? 'coral' : study ? 'sun' : 'lime',
        progress: left / Math.ceil(view.total / 1000),
        lines: [study ? 'Study all three cases' : clueText(view) || 'Clean sweep!'],
      } : null);
      show(scanner, study ? {
        title: view.seals.length === SEALS ? 'Both marked' : `Mark ${SEALS - view.seals.length} ${view.seals.length ? 'shelf' : 'shelves'}`,
        lines: [view.seals.length === SEALS ? 'They’ll count changes' : 'Pinch any exhibit'], tone: 'sky',
      } : hunt && view.scan ? {
        title: scanText(view), lines: ['Unsolved objects'], tone: 'sky',
      } : hunt ? {
        title: openMs > 0 ? 'Scanning…' : 'Scan', lines: ['Open hand or pinch here'], tone: 'sky',
        ...(openMs ? { progress: Math.floor(openMs / 100) / 9 } : {}),
      } : null);
      let cardText: XrPanelContent | null = null;
      if (ready || view.phase === 'handoff') {
        cardText = {
          eyebrow: solo ? COLLECTIONS[view.collection].title : nameOf(view, view.wearer),
          title: 'Find the changes',
          lines: ['Look around for 20 seconds.', 'Pinch two shelves to mark them.', 'Lights back on? Pinch what changed.'],
          tone: 'sun',
        };
      } else if (current === 'dark') {
        cardText = {
          eyebrow: 'Lights out', title: clueText(view) || 'Listen for clues…',
          lines: ['Marked shelves count changes.', 'Open a hand to scan.', 'Rattles can be bait!'],
          tone: 'grape', progress: left / Math.ceil(view.total / 1000),
        };
      } else if (reveal && reveal.index >= view.reveal!.items.length) {
        const lastTurn = view.index + 1 === view.turns;
        cardText = {
          eyebrow: view.reveal!.abandoned ? 'Turn cancelled' : view.reveal!.sweep ? 'Clean sweep' : `${view.tally.found} of ${view.saboteurs} caught`,
          title: `+${view.reveal!.gains[me] ?? 0} points`,
          lines: [`${view.tally.wrong} missed · ${view.scores[me] ?? 0} total`],
          footer: lastTurn ? 'Final scores coming up' : solo ? 'Next case coming up' : view.next ? `Pass to ${nameOf(view, view.next)}` : 'Pass the glasses on', tone: 'sun',
        };
      } else if (view.phase === 'finale') {
        const scores = view.roster.map((seat, index) => ({ seat, score: view.scores[index] })).filter(row => !row.seat.bot).sort((a, b) => b.score - a.score);
        cardText = { eyebrow: 'Final scores', title: scores.length > 1 ? 'Top detectives' : 'Case closed',
          lines: scores.slice(0, 3).map(row => `${row.seat.name}   ${row.score}`),
          footer: solo ? 'Thanks for playing' : 'Full scores on the TV', tone: 'sun' };
      }
      show(card, cardText);
      show(start, ready ? { title: 'Pinch to start', lines: [view.left ? `Turn passes in ${clockText(view.left)}` : `Starts in ${clockText(XR_TURN_DEFAULTS.readyMs - now + view.phaseAt)}`], tone: 'lime' } : null);
      if (hunt && !low && left <= 10 && view.tally.found < view.saboteurs) {
        low = true;
        banner.show({ title: `${left} seconds!`, tone: 'coral' }, nowMs, 1100);
      }
      for (const event of view.events) {
        if (event.n <= seen) continue;
        seen = event.n;
        if (!live || now - event.t > 2200) continue;
        if (event.k === 'found') banner.show({
          eyebrow: nameOf(view, event.by), title: `Caught · ${KIND[KINDS[event.kind!]].label}`,
          lines: [`${view.tally.gain} points so far`], tone: 'lime',
        }, nowMs, 2000);
        else if (event.k === 'wrong') banner.show({ title: 'Innocent!  −4s', lines: ['Frozen · 1 point penalty'], tone: 'coral' }, nowMs, TIME.lockout);
        else if (event.k === 'seal') banner.show({ title: 'Shelf marked', lines: ['Watch its count during the hunt'], tone: 'sky' }, nowMs, 1500);
        else if (event.k === 'scan') banner.show({ title: 'Scan active', lines: ['A swap moves two objects'], tone: 'sky' }, nowMs, 1700);
        else if (event.k === 'rattle') { rattled = event.s ?? -1; rattleUntil = nowMs + TIME.rattleShake; }
      }
      if (reveal && reveal.index !== told) {
        told = reveal.index;
        if (reveal.index < 0) banner.hold({ title: 'The original cabinet', tone: 'sun' });
        else if (item) {
          const line = revealLine(view, item);
          banner.hold({ eyebrow: item.found ? 'Caught' : 'Got away', title: line.who, lines: [line.did], tone: item.found ? 'lime' : 'coral' });
        } else banner.hide();
      }
      const focus = item?.a ?? (hunt && nowMs < rattleUntil ? rattled : -1);
      arrow(focus >= 0 ? focus : live && looks ? 13 : -1, focus < 0, nowMs);
    },
  };
}
