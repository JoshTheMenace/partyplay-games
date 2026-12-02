/**
 * The wearer's side: the pen, the line that appears under the finger at once, and everything the wearer reads or presses
 * in-world (the word cards, the palette, the status strip, guesses drifting past). None of this exists in the TV's scene,
 * and the data behind the word cards arrives only in this seat's private view.
 */
import { CircleGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import { XrBanner, XrHud, forward, yawOf, type XrHeadset, type XrPanel, type XrPanelContent, type XrSfx, type XrStage, type XrView } from '../../../party-xr/src/client';
import { INK, packPoint, tailOf, type P3 } from './ink';
import { PenFilter, penPoint } from './pen';
import type { Ribbon } from './ribbon';
import { COLORS, COLOR_TONES, LEVELS, type Pen, type PrivateView, type PublicView, type Settings, type WireInput } from './types';

type Props = SceneViewProps<Settings, PublicView, PrivateView>;
type Local = { k: number; c: number; pts: P3[]; d: string; done: boolean };
const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, ribbon: Ribbon, sfx: XrSfx, props: () => Props) {
  const ui = headset.ui, hud = headset.hud.group;
  const act = (action: Record<string, unknown>) => { const view = props().publicView; sfx.play('press'); if (view) void props().sendAction({ ...action, turn: view.turn }); };
  // Head-level HUD, 1.5 m away. Buttons that share a plane sit more than the kit's hit slack apart, so a wobbly ray cannot land on a neighbour.
  const notice = ui.panel(.86, .18), unlock = ui.button(.9, .36, {}, () => act({ kind: 'here' })), banner = new XrBanner(ui.panel(.8, .16));
  const cards = [0, 1, 2].map(index => { const card = ui.button(.84, .19, {}, () => act({ kind: 'pick', index })); card.mesh.position.set(0, .3 - index * .3, 0); return card; });
  notice.mesh.position.set(0, .56, 0); unlock.mesh.position.set(0, .04, 0); banner.panel.mesh.position.set(0, .44, 0);
  // Guesses drift up past the drawing on either side.
  const floats = Array.from({ length: 4 }, () => ({ panel: ui.panel(.46, .1), born: -1e9, x: 0 }));
  hud.add(notice.mesh, unlock.mesh, banner.panel.mesh, ...cards.map(card => card.mesh), ...floats.map(float => float.panel.mesh));
  // The desk: palette and status, low and within reach, tilted up at the eyes. It follows the wearer as lazily as the HUD does.
  const desk = new XrHud(.62, -.34), tilt = new Group(); tilt.rotation.x = -.5; desk.group.add(tilt); ui.root.add(desk.group);
  // The word and the clock sit above the drawing space, a glance up; the palette is a glance down.
  const status = ui.panel(.62, .15); status.mesh.position.set(0, .66, 0); hud.add(status.mesh);
  let color = 1;
  const disc = scope.own(new CircleGeometry(.024, 24));
  const swatches = COLORS.map((value, index) => {
    const button = ui.button(.07, .065, { tone: COLOR_TONES[index] }, () => { color = index; sfx.play('press'); }, { density: 3000 });
    const dot = new Mesh(disc, scope.own(new MeshBasicMaterial({ color: value, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })));
    dot.position.z = .001; dot.renderOrder = 905; dot.layers.set(ui.layer); button.mesh.add(dot); button.mesh.position.set((index % 3 - 1) * .12, index < 3 ? .115 : 0, 0); tilt.add(button.mesh);
    return { button, dot };
  });
  const tools = (['undo', 'clear', 'done'] as const).map((tool, index) => {
    const button = ui.button(.1, .07, { title: ['Undo', 'Clear', 'Done'][index], tone: (['cream', 'coral', 'lime'] as const)[index] }, () => act({ kind: 'tool', tool }), { density: 3000 });
    button.mesh.position.set((index - 1) * .155, -.125, 0); tilt.add(button.mesh); return button;
  });
  const tip = new Mesh(scope.own(new SphereGeometry(.007, 12, 8)), scope.own(new MeshBasicMaterial({ color: COLORS[color], toneMapped: false, fog: false })));
  tip.visible = false; stage.group.add(tip); scope.defer(() => tip.removeFromParent());

  const filter = new PenFilter(), at = new Vector3(), pending: Local[] = [];
  let k = 0, turn = -1, placed = -1, dirty = false, seen = 0, phase = '', lastCall = false, humAt = 0, humFrom: P3 | null = null, tipPacked = '', deskSnap = true, deskOn = false;
  const show = (panel: XrPanel, content: XrPanelContent | null) => { panel.mesh.visible = !!content; if (content) panel.set(content); };
  // For QA scripts and the demo: where each control is on the stand-in's view (−1…1, y up), to aim the pointer at, and what this seat has been told.
  const secret = () => { const mine = props().privateView; return mine?.seat === 'headset' ? { word: mine.word, choices: mine.choices?.map(choice => choice.word) ?? null } : { word: null, choices: null }; };
  const spot = (panel: XrPanel) => { const p = panel.mesh.getWorldPosition(new Vector3()).project(headset.camera); return panel.mesh.visible && (panel.mesh.parent === hud || desk.group.visible) ? [p.x, p.y] : null; };
  const targets = () => ({ ...secret(), desk: deskOn, unlock: spot(unlock), cards: cards.map(spot), colors: swatches.map(item => spot(item.button)), undo: spot(tools[0]), clear: spot(tools[1]), done: spot(tools[2]) });
  (window as { __thinAirTargets?: typeof targets }).__thinAirTargets = targets; scope.defer(() => { delete (window as { __thinAirTargets?: unknown }).__thinAirTargets; });

  return {
    frame(view: XrView) {
      const { publicView: pub, privateView } = props(), mine = privateView?.seat === 'headset' ? privateView : null, input = view.input;
      banner.update(view.nowMs);
      desk.update(input.head.p, yawOf(input.head.q), view.dtSeconds, deskSnap); deskSnap = false;
      if (!pub) { for (const panel of [notice, unlock, ...cards, status]) panel.mesh.visible = false; desk.group.visible = tip.visible = false; return; }
      const live = pub.phase === 'live', name = pub.roster.find(seat => seat.id === pub.wearer)?.name ?? '', solo = pub.wearer === pub.headsetId, who = solo ? 'You are' : `${name} is`;
      if (pub.turn !== turn) { turn = pub.turn; k = 0; seen = 0; pending.length = 0; dirty = true; lastCall = false; }
      // Each turn's drawing sits where its wearer stands and faces the way they face.
      if (live && placed !== pub.turn && input.worn) { placed = pub.turn; stage.placeAt([view.local.head.p[0], 0, view.local.head.p[2]], yawOf(view.local.head.q)); filter.reset(); deskSnap = true; }
      if (pub.phase !== phase) { if (live && phase === 'ready') sfx.play('start'); if (pub.phase === 'paused') banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' }); else if (phase === 'paused') banner.hide(); phase = pub.phase; }

      // What the wearer reads.
      const choices = mine?.choices ?? null, guessers = pub.roster.filter(seat => seat.id !== pub.wearer).length, mineIndex = pub.roster.findIndex(seat => seat.id === pub.wearer);
      show(notice, pub.phase === 'handoff' ? { eyebrow: `Turn ${pub.index + 1} of ${pub.turns}`, title: solo ? 'Get ready to draw' : `${name} wears the glasses next` }
        : pub.phase === 'ready' ? choices ? { eyebrow: 'Your secret word', title: 'Pinch one to draw it' } : { eyebrow: `Turn ${pub.index + 1} of ${pub.turns}`, title: `${who} drawing` }
        : pub.phase === 'recap' ? { eyebrow: `It was ${pub.word ?? ''}`, title: pub.got.length ? `${pub.got.length} of ${guessers} got it` : 'Nobody got it', footer: `+${pub.gains?.[mineIndex] ?? 0} points for the drawing`, tone: pub.got.length ? 'lime' : 'coral' }
        : pub.phase === 'finale' ? { eyebrow: 'Final scores', lines: pub.roster.map((seat, index) => ({ seat, score: pub.scores[index] })).filter(row => !row.seat.bot).sort((a, b) => b.score - a.score).slice(0, 4).map(row => `${row.seat.name}  ${row.score}`), footer: 'Thanks for playing' } : null);
      notice.mesh.position.y = pub.phase === 'ready' && choices ? .56 : pub.phase === 'ready' ? .4 : .2;
      show(unlock, pub.phase === 'ready' && !choices ? { title: solo ? 'Pinch to begin' : `I am ${name}`, footer: solo ? 'Aim here and pinch' : 'Pinch here when the glasses are on your head', tone: 'lime' } : null);
      cards.forEach((card, index) => show(card, pub.phase === 'ready' && choices ? { eyebrow: LEVELS[choices[index].level], title: choices[index].word, tone: (['lime', 'sun', 'coral'] as const)[index] } : null));
      desk.group.visible = status.mesh.visible = live || pub.phase === 'paused';
      const seconds = Math.ceil(pub.remainingMs / 1000);
      status.set({ eyebrow: `${clock(pub.remainingMs)} · ${pub.got.length} of ${guessers} got it`, title: mine?.word ?? '', tone: pub.lastCall ? 'coral' : 'sun', progress: seconds * 1000 / pub.turnMs, ...(pub.used > .8 ? { footer: pub.used >= 1 ? 'Out of ink: undo or clear' : 'Ink is running low' } : {}) });
      swatches.forEach(({ button, dot }, index) => { button.set({ tone: COLOR_TONES[index], ...(index === color ? { progress: 1 } : {}) }); dot.scale.setScalar(index === color ? 1.2 : .85); });
      // The palette answers only while the wearer looks down at it, so a stroke drawn low never lands on a button by accident.
      const gaze = forward(input.head.q), dx = desk.group.position.x - input.head.p[0], dy = desk.group.position.y - input.head.p[1], dz = desk.group.position.z - input.head.p[2];
      const facing = (gaze[0] * dx + gaze[1] * dy + gaze[2] * dz) / (Math.hypot(dx, dy, dz) || 1); deskOn = facing > (deskOn ? .9 : .94);
      for (const { button } of swatches) button.enabled = deskOn;
      tools[0].enabled = tools[1].enabled = deskOn && (pub.ink.length > 0 || pending.length > 0); tools[2].enabled = deskOn && !pub.lastCall;
      if (pub.lastCall && !lastCall) { lastCall = true; banner.show({ title: 'Last call: 10 seconds', tone: 'coral' }, view.nowMs, 2200); }
      // New guesses: wrong ones drift past with their text, a near miss and a hit only say who.
      for (const item of pub.feed) {
        if (item.n <= seen) continue; seen = item.n;
        const by = pub.roster.find(seat => seat.id === item.by)?.name ?? 'Someone';
        if (item.kind === 'correct') { sfx.play('right', { gain: .6 }); banner.show({ title: `${by} got it!`, tone: 'lime' }, view.nowMs, 2000); continue; }
        const float = floats.reduce((oldest, candidate) => candidate.born < oldest.born ? candidate : oldest), side = floats.indexOf(float) % 2 ? 1 : -1;
        float.born = view.nowMs; float.x = side * (.72 + (item.n % 3) * .06); float.panel.set(item.kind === 'close' ? { title: `${by} is close!`, tone: 'sun' } : { title: `${item.text}?`, tone: 'cream' });
      }
      for (const float of floats) {
        const age = (view.nowMs - float.born) / 5000; float.panel.mesh.visible = age < 1 && (live || pub.phase === 'paused');
        if (float.panel.mesh.visible) { float.panel.mesh.position.set(float.x, -.4 + age * .8, 0); float.panel.mesh.material.opacity = Math.min(1, age * 8, (1 - age) * 3); }
      }

      // The pen. A press that a button took is not ink.
      at.set(...filter.next(penPoint(input), view.dtSeconds)); stage.group.worldToLocal(at);
      const point: P3 = [at.x, at.y, at.z];
      let stroke = pending.at(-1); if (stroke?.done) stroke = undefined;
      if (stroke && (!input.select || !live)) { stroke.done = true; stroke = undefined; }
      if (!stroke && live && pub.used < 1 && input.pressed && !view.uiUsed && !view.hover) { k = Math.max(k, mine?.closed ?? 0) + 1; stroke = { k, c: color, pts: [], d: '', done: false }; pending.push(stroke); humFrom = null; }
      if (stroke && stroke.pts.length < INK.strokePoints) {
        const last = stroke.pts.at(-1);
        if (!last || Math.hypot(point[0] - last[0], point[1] - last[1], point[2] - last[2]) >= INK.spacing) { stroke.pts.push(point); stroke.d += packPoint(point); dirty = true; }
      }
      // Strokes the server has closed are in the shared ink now; drop the local copies in the same frame.
      const closed = mine?.closed ?? 0; while (pending.length && pending[0].k <= closed && pending[0].done) { pending.shift(); dirty = true; }
      if (dirty) { dirty = false; ribbon.set(pending.map(item => ({ c: item.c, pts: item.pts }))); }
      tip.visible = live; tip.position.copy(at); tip.material.color.set(COLORS[color]); tip.scale.setScalar(stroke ? 1.5 : 1); tipPacked = live ? packPoint(point) : '';
      if (stroke && view.nowMs - humAt > 95) {
        const speed = humFrom ? Math.hypot(point[0] - humFrom[0], point[1] - humFrom[1], point[2] - humFrom[2]) / Math.max(.02, (view.nowMs - humAt) / 1000) : 0;
        humAt = view.nowMs; humFrom = point; sfx.play('ink', { gain: Math.min(1, speed / .9) });
      }
    },
    /** The seat's held input: the pose for the mirror, the pen tip, and the tail of the newest stroke the server has not finished with. */
    input(pose: number[]): WireInput {
      const last = pending.at(-1), mine = props().privateView, closed = mine?.seat === 'headset' ? mine.closed : 0;
      const pen: Pen | null = last && last.k > closed && turn > 0 ? { t: turn, k: last.k, c: last.c, ...tailOf(last.d), on: !last.done } : null;
      return { pose, tip: tipPacked, pen };
    },
  };
}
