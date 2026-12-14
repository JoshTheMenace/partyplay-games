/**
 * The wearer's side: the pen, the line that appears under the finger at once, and everything the wearer reads or presses
 * in-world (the lesson, the word cards, the palette, the status strip, the tuning panel). None of this exists in the TV's
 * scene, and the data behind the word cards arrives only in this seat's private view.
 *
 * Laid out for a narrow display: one thing at a time, straight ahead. The space in front of the chest and face is kept
 * clear for the drawing: the word and the guesses sit just above it, the palette at the waist. Nothing depends on a dark fill. Every distance and size here that real optics or real hands might disagree with comes
 * from `tuning()`. The glasses make only the wearer's own sounds (pen, buttons); the TV is the room's speaker.
 */
import { CircleGeometry, Color, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { SceneViewProps } from '../../../party-ui/src/index';
import type { XrHeadset, XrSfx, XrStage, XrView } from '../../../party-xr/src/client';
import { forward, yawOf } from '../../../party-xr/src/pose';
import { XrBanner, XrHud, type XrPanel, type XrPanelContent, type XrTone } from '../../../party-xr/src/ui';
import { Sparks } from './fx';
import { INK, packPoint, tailOf, type P3 } from './ink';
import { PenFilter, PinchLatch, penHand, penPoint, tooFast } from './pen';
import type { InkMaterials, Ribbon } from './ribbon';
import { TUNABLES, formatTuning, setTuning, tuning, tuningVersion } from './tuning';
import { leader, nameOf, standings, type FinaleBeat } from './show';
import { COLORS, COLOR_TONES, LEVELS, TEAMS, TWISTS, packName, type Action, type HeadsetView, type Pen, type PrivateView, type PublicView, type Settings, type Tool, type WireInput } from './types';

type Props = SceneViewProps<Settings, PublicView, PrivateView>;
type Local = { k: number; c: number; pts: P3[]; d: string; done: boolean };
type Ink = { materials: InkMaterials; closed: Ribbon; open: Ribbon };
const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
const LESSON: XrPanelContent[] = [
  { title: 'Pinch, hold and move', lines: ['Touch thumb to finger and draw a line in the air'] },
  { title: 'Look down, pinch a colour', lines: ['The palette floats at your waist'] },
  { title: 'Now pinch Undo', lines: ['It rubs out your last line'] },
  { title: 'Last one: pinch Done', lines: ['In the game it gives the room a last ten seconds'] },
];
const PREVIEW_LESSON: XrPanelContent[] = [
  { title: 'Drag to draw a line', lines: ['Hold the mouse button or use one finger. Lift to finish.'] },
  { title: 'Choose a colour', lines: ['Open Palette below, then click or tap a colour.'] },
  { title: 'Choose Undo', lines: ['This removes the last line you drew.'] },
  { title: 'Choose Done', lines: ['In the game, Done gives the room ten more seconds.'] },
];
const CARD_TONES: XrTone[] = ['lime', 'sun', 'coral', 'grape'], TOOL_TONES: XrTone[] = ['cream', 'coral', 'lime'], TINTS = COLORS.map(color => new Color(color));

/** Reveal the same picture and awards as the TV, even when the viewer never takes the glasses off. */
export function finalePanel(pub: Pick<PublicView, 'gallery' | 'awards' | 'roster' | 'scores' | 'teams'>, beat: FinaleBeat): XrPanelContent | null {
  if (beat.part === 'intro') return pub.gallery.length
    ? { eyebrow: 'The evening’s best', title: 'The gallery', footer: 'Watch the sketches come to life again.', tone: 'sky' }
    : { eyebrow: 'That’s the evening', title: 'The results are in', tone: 'sky' };
  if (beat.part === 'gallery') return null;
  if (beat.part === 'awards') {
    const award = pub.awards![beat.item - 1];
    return { eyebrow: award.title, title: nameOf(pub, award.to), footer: award.note, tone: 'sun' };
  }
  if (pub.teams) {
    const top = leader(pub.teams);
    return { eyebrow: 'Final scores', title: top === null ? 'The teams tie!' : `Team ${TEAMS[top][0]} wins!`, footer: TEAMS.map(([name], i) => `${name} ${pub.teams![i]}`).join('   ·   '), tone: 'lime' };
  }
  return { eyebrow: 'Final scores', lines: standings(pub).filter(row => !row.bot).slice(0, 4).map(row => `${row.name}  ${row.score}`) };
}

export function mountWearer(scope: ResourceScope, headset: XrHeadset, stage: XrStage, ink: Ink, sfx: XrSfx, props: () => Props, standInPalette?: (open: boolean) => void) {
  const ui = headset.ui, preview = !!standInPalette, reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let lastBeat: FinaleBeat | null = null;
  const send = (action: Action) => void props().sendAction(action);
  const act = (action: { kind: 'here' | 'taught' | 'again' } | { kind: 'pick'; index: number } | { kind: 'tool'; tool: Tool }) => { const view = props().publicView; sfx.play('press'); if (view) send({ ...action, turn: view.turn } as Action); };
  // The cards: head level, straight ahead, one thing at a time. The shared HUD is left alone; this one's distance is tunable.
  const cards = new XrHud(), hud = cards.group; ui.root.add(hud);
  const notice = ui.panel(.72, .26), unlock = ui.button(.72, .3, {}, () => act({ kind: 'here' })), status = ui.panel(.66, .15), banner = new XrBanner(ui.panel(.72, .13));
  let shown = 0, deck = 0, stale = true;
  const card = ui.button(.72, .3, {}, () => act({ kind: 'pick', index: shown })), other = ui.button(.72, .13, { title: 'Show me another card', tone: 'cream' }, () => { shown = (shown + 1) % Math.max(1, deck); stale = true; sfx.play('press'); });
  const again = ui.button(.5, .15, {}, () => act({ kind: 'again' })), skip = ui.button(.4, .1, { title: 'Skip the lesson', tone: 'cream' }, () => act({ kind: 'taught' }));
  // The tuning panel: one number at a time, big − and +, and a practice pen so a change can be felt at once.
  let tuneOn = false, tuneAt = 0;
  const press = (change: () => void) => () => { change(); stale = true; sfx.play('press'); };
  const nudge = (sign: number) => press(() => { const item = TUNABLES[tuneAt]; setTuning({ [item.key]: tuning()[item.key] + sign * item.step }); });
  const turnTo = (sign: number) => press(() => { tuneAt = (tuneAt + sign + TUNABLES.length) % TUNABLES.length; });
  const tuneOpen = ui.button(.4, .1, { title: 'Tune the glasses', tone: 'sky' }, press(() => { tuneOn = true; })), tunePanel = ui.panel(.74, .34);
  const tuneKeys = [ui.button(.22, .14, { title: '−', tone: 'coral' }, nudge(-1)), ui.button(.22, .14, { title: '+', tone: 'lime' }, nudge(1)), ui.button(.2, .11, { title: 'Back', tone: 'cream' }, turnTo(-1)), ui.button(.2, .11, { title: 'Next', tone: 'cream' }, turnTo(1)), ui.button(.22, .11, { title: 'Close', tone: 'sky' }, press(() => { tuneOn = false; }))];
  unlock.mesh.position.set(0, .02, 0); status.mesh.position.set(0, .31, 0); banner.panel.mesh.position.set(0, .46, 0);
  card.mesh.position.set(0, .06, 0); other.mesh.position.set(0, -.21, 0); again.mesh.position.set(0, -.32, 0); skip.mesh.position.set(0, .56, 0); tuneOpen.mesh.position.set(0, -.3, 0);
  tunePanel.mesh.position.set(0, .36, 0); [[-.25, .08], [.25, .08], [-.26, -.1], [.26, -.1], [0, -.1]].forEach(([x, y], index) => tuneKeys[index].mesh.position.set(x, y, 0));
  // What sits above the middle rises a little while the wearer looks down at the palette, so the two never overlap.
  const rise = new Group(); rise.add(notice.mesh, status.mesh, banner.panel.mesh, skip.mesh);
  hud.add(rise, unlock.mesh, card.mesh, other.mesh, again.mesh, tuneOpen.mesh, tunePanel.mesh, ...tuneKeys.map(key => key.mesh));
  // The desk: palette and tools at the waist, below where anybody draws, tilted up at the eyes. Big targets, well apart, so a wobbly pinch cannot land on a neighbour.
  const desk = new XrHud(), tilt = new Group(); desk.group.add(tilt); ui.root.add(desk.group);
  let color = 1, lessonStep = 0, lessonTurn = -1, dirty = false;
  const practice: Local[] = [], pending: Local[] = [];
  const practising = () => tuneOn || lessonTurn === props().publicView?.turn;
  // Each step got right is told to the room, so the TV can tick the lesson off as it goes.
  const learned = (step: number) => { const view = props().publicView; if (!tuneOn && view && lessonTurn === view.turn && lessonStep === step) { lessonStep++; stale = true; sfx.play('lesson'); send({ kind: 'step', turn: view.turn, step: lessonStep }); } };
  const disc = scope.own(new CircleGeometry(.036, 24));
  const swatches = COLORS.map((value, index) => {
    const button = ui.button(.13, .115, { tone: COLOR_TONES[index] }, () => { color = index; stale = true; sfx.play('color', { gain: index / 5 }); learned(1); }, { density: 2400 });
    const dot = new Mesh(disc, scope.own(new MeshBasicMaterial({ color: value, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })));
    dot.position.z = .001; dot.renderOrder = 905; dot.layers.set(ui.layer); button.mesh.add(dot); button.mesh.position.set((index % 3 - 1) * .15, index < 3 ? .135 : 0, 0); tilt.add(button.mesh);
    return { button, dot };
  });
  const useTool = (tool: Tool) => {
    if (!practising()) { act({ kind: 'tool', tool }); return; }
    // The lesson and the tuning panel draw on a scrap that never leaves the glasses.
    sfx.play(tool === 'done' ? 'press' : tool); stale = dirty = true;
    if (tool === 'undo') { practice.pop(); learned(2); } else if (tool === 'clear') practice.length = 0;
    else if (!tuneOn && lessonStep === 3) {
      practice.length = 0;
      if (preview) headset.standIn.look(headset.standIn.yaw, 0);
      act({ kind: 'taught' });
    }
  };
  const tools = (['undo', 'clear', 'done'] as const).map((tool, index) => { const button = ui.button(.16, .115, {}, () => useTool(tool), { density: 2400 }); button.mesh.position.set((index - 1) * .185, -.15, 0); tilt.add(button.mesh); return button; });
  const tip = new Mesh(scope.own(new SphereGeometry(.007, 12, 8)), scope.own(new MeshBasicMaterial({ color: COLORS[color], toneMapped: false, fog: false }))), sparks = new Sparks(scope, 48, 14, 3, -.15);
  tip.visible = false; stage.group.add(tip, sparks.points); scope.defer(() => { tip.removeFromParent(); sparks.points.removeFromParent(); });

  const filter = new PenFilter(), latch = new PinchLatch(), at = new Vector3(), sentTip = new Vector3(), limbo: P3[] = [], lastRaw: [number, number, number] = [0, 0, 0], standRaw: [number, number, number] = [0, 0, 0];
  let k = 0, turn = -1, placed = -1, phase = '', lastCall = false, humAt = 0, tipPacked = '', snap = true, deskOn = false, blocked = false, sparkAt = 0, seen = 0, humX = 0, humY = 0, humZ = 0, hummed = false;
  let stroke: Local | null = null, strokeHand: 'left' | 'right' | null = null, rawAt = 0, cheered = -1e9, version = -1, sentVersion = -1, seenTuning: unknown = undefined, holdUntil = 0, standDepth = .5;
  let seenPub: PublicView | null = null, seenMine: PrivateView | null = null, lesson = false, scrap = false, running = false, waiting = false;
  const show = (panel: XrPanel, content: XrPanelContent | null | undefined | false) => { panel.mesh.visible = !!content; if (content) panel.set(content); };
  const add = (to: Local, x: number, y: number, z: number, step: number) => { const last = to.pts.at(-1); if (to.pts.length >= INK.strokePoints || last && Math.hypot(x - last[0], y - last[1], z - last[2]) < step) return; const point: P3 = [x, y, z]; to.pts.push(point); to.d += packPoint(point); dirty = true; };
  const lift = () => { if (stroke) { stroke.done = true; stroke = null; sfx.play('dab'); } limbo.length = 0; };
  // A stand-in has no depth of its own: the wheel (or a script) pushes the pen away from the eye and pulls it back.
  const reach = (metres: number) => { standDepth = Math.max(.25, Math.min(.95, metres)); };
  scope.listen(window, 'wheel', event => reach(standDepth - Math.sign((event as WheelEvent).deltaY) * .03));
  // For QA scripts and the demo: where each control is on the stand-in's view (−1…1, y up), to aim the pointer at, and what this seat has been told.
  const secret = () => { const mine = props().privateView; return mine?.seat === 'headset' ? { word: mine.word, choices: mine.choices?.map(choice => choice.word) ?? null, fresh: mine.fresh, locked: mine.locked } : { word: null, choices: null, fresh: false, locked: true }; };
  const spot = (panel: XrPanel) => { let visible = panel.mesh.visible; panel.mesh.traverseAncestors(parent => { visible &&= parent.visible; }); const p = panel.mesh.getWorldPosition(new Vector3()).project(headset.camera); return visible ? [p.x, p.y] : null; };
  const targets = () => ({ ...secret(), finale: lastBeat?.part, galleryPoints: lastBeat?.part === 'gallery' ? ink.closed.points : 0, desk: deskOn, shown, lesson: lesson ? lessonStep : null, tuning: tuneOn ? TUNABLES[tuneAt].key : null, unlock: spot(unlock), card: spot(card), other: spot(other), colors: swatches.map(item => spot(item.button)), undo: spot(tools[0]), clear: spot(tools[1]), done: spot(tools[2]), skip: spot(skip), again: spot(again), tune: spot(tuneOpen), tuneKeys: tuneKeys.map(spot) });
  const hooks = { depth: reach };
  Object.assign(window, { __thinAirTargets: targets, __thinAirPen: hooks });
  scope.defer(() => { const page = window as { __thinAirTargets?: unknown; __thinAirPen?: unknown }; if (page.__thinAirTargets === targets) delete page.__thinAirTargets; if (page.__thinAirPen === hooks) delete page.__thinAirPen; });

  /** What the wearer reads: one thing at a time, in the middle. Redrawn when the room or a button changed something, not every frame. */
  const refresh = (pub: PublicView, mine: HeadsetView | null, beat: FinaleBeat | null) => {
    const name = pub.roster.find(seat => seat.id === pub.wearer)?.name ?? '', solo = pub.wearer === pub.headsetId, me = pub.roster.findIndex(seat => seat.id === pub.wearer);
    const choices = pub.phase === 'ready' && !lesson ? mine?.choices ?? null : null, order = `Drawing ${pub.index + 1} of ${pub.turns}`, twist = pub.twist ? TWISTS[pub.twist] : null, next = pub.next === undefined ? '' : pub.roster[pub.next]?.name ?? '';
    show(notice, tuneOn ? null
      : lesson ? { eyebrow: `Lesson ${Math.min(4, lessonStep + 1)} of 4`, ...(preview ? PREVIEW_LESSON : LESSON)[Math.min(3, lessonStep)], tone: 'sky' }
      : choices ? twist && { eyebrow: 'Twist this turn', title: twist[0], footer: twist[1], tone: 'grape' }
      : pub.phase === 'handoff' ? { eyebrow: order, title: solo ? 'Get ready to draw' : `${name} wears the glasses next`, ...(twist ? { footer: `Twist: ${twist[0]}` } : {}) }
      : pub.phase === 'recap' ? { eyebrow: `It was ${pub.word ?? ''}`, title: pub.got.length ? `${pub.got.length} of ${pub.of} got it` : 'Nobody got it', footer: `+${pub.gains?.[me] ?? 0} for the drawing${next && !solo ? ` · pass the glasses to ${next}` : ''}`, tone: pub.got.length ? 'lime' : 'coral' }
      : beat && finalePanel(pub, beat));
    notice.mesh.position.y = pub.phase === 'recap' || pub.phase === 'finale' ? .08 : pub.phase === 'handoff' ? .1 : .37;
    show(unlock, pub.phase === 'ready' && mine?.locked && !tuneOn && { eyebrow: order, title: solo ? preview ? 'Start drawing' : 'Pinch to begin' : `I am ${name}`, footer: preview ? 'Click or tap here to begin' : solo ? 'Aim here and pinch' : 'Pinch here when the glasses are on your head', tone: 'lime' });
    deck = choices?.length ?? 0; if (shown >= deck) shown = 0;
    const choice = choices?.[shown];
    show(card, choice && { eyebrow: `Card ${shown + 1} of ${deck} · ${choice.pack === 'hat' ? 'written by the room' : LEVELS[choice.level]}`, title: choice.word, footer: `${packName(choice.pack)} · ${preview ? 'Choose this card' : 'Pinch to draw'}`, tone: choice.pack === 'hat' ? 'grape' : CARD_TONES[choice.level] });
    again.enabled = !pub.needsArtist;
    show(again, pub.phase === 'finale' && (pub.needsArtist ? { title: 'Need an artist', footer: 'Opt in on a phone', tone: 'sun' } : { title: 'Play again', tone: 'lime' }));
    other.mesh.visible = !!choice; skip.mesh.visible = lesson && !tuneOn; tuneOpen.mesh.visible = waiting && !tuneOn;
    const item = TUNABLES[tuneAt];
    show(tunePanel, tuneOn && { eyebrow: `Tuning ${tuneAt + 1} of ${TUNABLES.length}`, title: `${item.label}: ${formatTuning(item, tuning()[item.key])}`, lines: [`Raise it if ${item.raise}.`, `Lower it if ${item.lower}.`], footer: preview ? 'Drag to try the pen' : 'Pinch and draw to feel the change', tone: 'sky' });
    for (const key of tuneKeys) key.mesh.visible = tuneOn;
    desk.group.visible = running || scrap; status.mesh.visible = running || beat?.part === 'gallery';
    if (beat?.part === 'gallery') {
      const sketch = pub.gallery[beat.item];
      status.set({ eyebrow: `${nameOf(pub, sketch.by)} · ${sketch.got} of ${sketch.of} got it`, title: sketch.word, tone: 'sky' });
    }
    const seconds = Math.ceil(pub.remainingMs / 1000), blind = pub.twist === 'blind';
    const aside = pub.used >= 1 ? (pub.ink.length ? 'Out of ink · Undo or Clear' : 'Out of ink · Use Clear') : pub.used > .8 ? 'Ink is running low' : twist ? `${twist[0]}: ${blind ? 'only the room can see your lines' : twist[1].toLowerCase()}` : '';
    if (running) status.set({ eyebrow: `${clock(pub.remainingMs)} · ${pub.got.length} of ${pub.of} got it`, title: mine?.word ?? '', tone: pub.lastCall || seconds <= 10 ? 'coral' : 'sun', progress: seconds * 1000 / pub.turnMs, ...(aside ? { footer: aside } : {}) });
    // An artist with invisible ink sees the pen tip and nothing else, until the reveal.
    ink.closed.group.visible = !(running && blind);
    ink.open.group.visible = !beat && ink.closed.group.visible;
    swatches.forEach(({ button, dot }, index) => { button.set({ tone: COLOR_TONES[index], ...(index === color ? { progress: 1 } : {}) }); dot.scale.setScalar(index === color ? 1.2 : .85); });
    // Keep the practice line until the Undo step. An early Undo or Clear would leave nothing to undo.
    const wanted = lesson ? [-1, -1, 0, 2][Math.min(3, lessonStep)] : -1;
    tools.forEach((button, index) => show(button, (!lesson || index === wanted) && { title: ['Undo', 'Clear', 'Done'][index], tone: index === wanted ? 'sky' : TOOL_TONES[index], ...(index === wanted ? { progress: 1 } : {}) }));
  };

  return {
    frame(view: XrView, beat: FinaleBeat | null = null) {
      const { publicView: pub, privateView } = props(), mine = privateView?.seat === 'headset' ? privateView : null, input = view.input, t = tuning();
      // The room's copy of the tuning follows this device and the other way round; a change made here is not undone by an older echo.
      if (pub && pub.tuning !== seenTuning) { const first = seenTuning === undefined; seenTuning = pub.tuning; if (!first && view.nowMs > holdUntil && setTuning(pub.tuning)) sentVersion = tuningVersion(); }
      if (pub && sentVersion !== tuningVersion()) { sentVersion = tuningVersion(); holdUntil = view.nowMs + 1500; send({ kind: 'tune', values: t }); }
      if (version !== tuningVersion()) {
        version = tuningVersion(); Object.assign(cards, { distance: t.cardDist / 100, height: t.cardDrop / 100 }); Object.assign(desk, { distance: t.deskDist / 100, height: -t.deskDrop / 100 });
        hud.scale.setScalar(t.cardSize / 100); tilt.scale.setScalar(t.deskSize / 100); tilt.rotation.x = -Math.atan2(t.deskDrop, t.deskDist); ink.materials.style(t.width / 2000, t.glow / 100); snap = stale = true;
      }
      const gaze = forward(input.head.q), yaw = yawOf(input.head.q), pitch = Math.asin(Math.max(-1, Math.min(1, gaze[1])));
      // Start in front of this wearer, then keep the ink still. A new tracking space ends any unfinished line.
      if (input.worn && (view.resumed || pub && (turn !== pub.turn || pub.phase === 'live' && placed !== pub.turn))) {
        stage.placeAhead(view.local.head, 0, 0); if (pub?.phase === 'live') placed = pub.turn;
        lift(); latch.reset(); filter.reset(); snap = true;
      }
      banner.update(view.nowMs); cards.update(input.head.p, yaw, view.dtSeconds, snap, pitch); desk.update(input.head.p, yaw, view.dtSeconds, snap); snap = false; sparks.update(view.dtSeconds);
      if (!pub) { for (const panel of [notice, unlock, card, other, status, again, skip, tuneOpen, tunePanel, ...tuneKeys]) panel.mesh.visible = false; desk.group.visible = tip.visible = false; return; }
      const live = pub.phase === 'live';
      if (pub.turn !== turn) { turn = pub.turn; k = 0; seen = 0; pending.length = 0; practice.length = 0; lift(); latch.reset(); dirty = true; lastCall = false; shown = 0; }
      if (pub.phase !== phase) {
        if (live && phase === 'ready') { practice.length = 0; dirty = true; }
        if (pub.phase === 'paused') { banner.hold({ title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' }); sfx.play('pause'); } else if (phase === 'paused') { banner.hide(); sfx.play('resume'); }
        phase = pub.phase;
      }
      // The lesson belongs to one wearer's wait: it starts when the rules say this wearer is new, and ends when they say otherwise.
      running = live || pub.phase === 'paused'; waiting = pub.phase === 'handoff' || pub.phase === 'ready' && !!mine?.locked; lesson = pub.phase === 'ready' && !!mine && !mine.locked && mine.fresh;
      if (lesson && lessonTurn !== pub.turn) { lessonTurn = pub.turn; lessonStep = 0; practice.length = 0; dirty = stale = true; } else if (!lesson && lessonTurn === pub.turn) { lessonTurn = -1; practice.length = 0; dirty = stale = true; }
      if (tuneOn && !waiting) { tuneOn = false; practice.length = 0; dirty = stale = true; }
      if (lesson && lessonStep === 0 && practice.some(line => line.done && line.pts.length >= 8)) learned(0);
      scrap = lesson || tuneOn;
      if (pub.lastCall && !lastCall) { lastCall = true; banner.show({ title: 'Last call: 10 seconds', tone: 'coral' }, view.nowMs, 2200); }
      // New guesses: the latest sits under the word, and a right one gets a banner. (The TV plays their sounds.)
      for (const guess of pub.feed) {
        if (guess.n <= seen) continue; seen = guess.n;
        const by = pub.roster[guess.by]?.name ?? 'Someone';
        // A wrong guess never pushes a fresh "got it" off the banner.
        if (guess.kind === 'correct') { cheered = view.nowMs; banner.show({ title: `${by} got it!`, tone: 'lime' }, view.nowMs, 2000); }
        else if (view.nowMs - cheered > 1200) banner.show(guess.kind === 'close' ? { title: `${by} is close!`, tone: 'sun' } : { title: `${by}: ${guess.text}?`, tone: 'cream' }, view.nowMs, 2600);
      }
      // In the gallery the drawing is centred between the word and Play again. Never move the viewer's camera.
      if (!!beat !== !!lastBeat) (beat ? hud : stage.group).add(ink.closed.group, sparks.points);
      if (beat?.part !== lastBeat?.part || beat?.item !== lastBeat?.item) {
        stale = true;
        if (!reduced?.matches && (beat?.part === 'awards' || beat?.part === 'scores')) {
          for (const sign of [-1, 1]) sparks.emit(.34 * sign, .09, 0, TINTS[sign > 0 ? 1 : 2], .56, 2.8, 24, .24);
        }
      }
      ink.closed.group.rotation.y = beat?.part === 'gallery' && !reduced?.matches ? (beat.at / beat.each - .5) * .68 : 0;
      lastBeat = beat;
      if (stale || pub !== seenPub || privateView !== seenMine) { stale = false; seenPub = pub; seenMine = privateView; refresh(pub, mine, beat); }
      // The palette answers only while the wearer looks down at it, so a stroke drawn low never lands on a button by accident.
      const dx = desk.group.position.x - input.head.p[0], dy = desk.group.position.y - input.head.p[1], dz = desk.group.position.z - input.head.p[2];
      const facing = (gaze[0] * dx + gaze[1] * dy + gaze[2] * dz) / (Math.hypot(dx, dy, dz) || 1); const open = facing > (deskOn ? .93 : .955);
      if (open !== deskOn) { deskOn = open; standInPalette?.(open); }
      for (const { button } of swatches) button.enabled = deskOn;
      tools[0].enabled = deskOn && (scrap ? practice.length > 0 : pub.ink.length > 0 || pending.length > 0);
      tools[1].enabled = deskOn && (scrap ? practice.length > 0 : pub.used > 0 || pending.length > 0);
      tools[2].enabled = deskOn && (scrap ? lesson && lessonStep === 3 : live && !pub.lastCall);

      // The pen. A press that a button took is not ink, and neither is the rest of that pinch.
      if (input.pressed && (view.uiUsed || view.hover)) blocked = true; else if (!input.select) blocked = false;
      const canDraw = input.worn && (live && pub.used < 1 || scrap), standIn = input.mode === 'standin' && input.rayFrom === 'pointer';
      // The tip itself guides the drawing. Keep the beam for aiming at a button or starting a turn.
      if (canDraw && !view.hover) ui.point(input.ray, null);
      if (standIn) for (let a = 0; a < 3; a++) standRaw[a] = input.ray.o[a] + input.ray.d[a] * standDepth;
      const raw = standIn ? standRaw : stroke ? penPoint(input, t.reach / 100, strokeHand) : penPoint(input, t.reach / 100);
      let pen = latch.step(input.select && !blocked && canDraw, !!raw, view.nowMs, t.release, t.lost);
      if (stroke && !canDraw) { latch.reset(); pen = 'up'; }
      // A sample no hand could have reached is a tracking glitch: end this line there and start another, rather than draw a spike.
      if (pen === 'hold' && stroke && raw && tooFast(lastRaw, raw, (view.nowMs - rawAt) / 1000, t.speed)) { lift(); pen = 'down'; }
      if (pen === 'down') filter.reset();
      if (raw) { at.set(...filter.next(raw, view.dtSeconds, t.smooth / 1000)); stage.group.worldToLocal(at); lastRaw[0] = raw[0]; lastRaw[1] = raw[1]; lastRaw[2] = raw[2]; rawAt = view.nowMs; }
      const step = t.step / 1000;
      if (pen === 'down') {
        lift(); strokeHand = standIn ? null : penHand(input); hummed = false;
        if (scrap) { if (practice.length >= 10) practice.shift(); practice.push(stroke = { k: 0, c: color, pts: [], d: '', done: false }); } else { k = Math.max(k, mine?.closed ?? 0) + 1; pending.push(stroke = { k, c: color, pts: [], d: '', done: false }); }
        add(stroke, at.x, at.y, at.z, 0);
      } else if (pen === 'hold' && stroke) { for (const held of limbo) add(stroke, held[0], held[1], held[2], step); limbo.length = 0; add(stroke, at.x, at.y, at.z, step); }
      else if (pen === 'wait' && stroke && raw && limbo.length < 64) limbo.push([at.x, at.y, at.z]);
      else if (pen === 'up') lift();
      // Strokes the server has closed are in the shared ink now; drop the local copies in the same frame.
      const closed = mine?.closed ?? 0; while (pending.length && pending[0].k <= closed && pending[0].done) { pending.shift(); dirty = true; }
      if (dirty) { dirty = false; ink.open.set((scrap ? practice : pending).map(line => ({ c: line.c, pts: line.pts }))); }
      // While a line is being drawn the word strip steps back, so nothing sits over the pen on a narrow display.
      const ease = 1 - Math.exp(-view.dtSeconds / .12); status.mesh.material.opacity += ((stroke ? .2 : 1) - status.mesh.material.opacity) * ease; rise.position.y += ((deskOn && desk.group.visible ? .08 : 0) - rise.position.y) * ease;
      tip.visible = input.worn && (live || scrap) && !!raw; tip.position.copy(at); tip.material.color.set(COLORS[color]); tip.scale.setScalar(stroke ? 1.6 : 1);
      if (!live || !tip.visible) tipPacked = ''; else if (!tipPacked || sentTip.distanceToSquared(at) > 1e-6) { sentTip.copy(at); tipPacked = packPoint([at.x, at.y, at.z]); }
      if (stroke && view.nowMs - sparkAt > 40) { sparkAt = view.nowMs; sparks.emit(at.x, at.y, at.z, TINTS[color], .1, .55); }
      if (stroke && view.nowMs - humAt > 95) {
        // The pen hums while ink flows, higher the faster the hand moves.
        const speed = hummed ? Math.hypot(at.x - humX, at.y - humY, at.z - humZ) / Math.max(.02, (view.nowMs - humAt) / 1000) : 0;
        humAt = view.nowMs; humX = at.x; humY = at.y; humZ = at.z; hummed = true; sfx.play('ink', { gain: Math.min(1, speed / .9) });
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
