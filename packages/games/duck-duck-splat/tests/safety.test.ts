/**
 * The safety envelope, line by line, for every food, kitchen, house rule and room size: feet stay on the spot, no deep
 * ducking, nothing from behind, nothing unannounced, never blind for long, and no rule rewards a step, a jump or a lunge.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vec3 } from '../../../party-xr/src/pose';
import { HEAD_PAD, closestPass, shotAt, shotEnds } from '../src/flight';
import { AMMO, ARENA, CAKE, GADGET, HOUSE, KINDS, KITCHENS, KITCHEN_IDS, LINE, PLAN, POINTS, REACH, SHIFT, SWING_MS, TUNE_KEYS, TUNE_SPEC, VISOR, VOLLEY_MS, aimPoint, cakeRadius, clampAim, fanOf, foodsOf, lineOf, place, placeAngles, planOf, snapTune, tuned, type Kind, type Reach, type Shot } from '../src/model';
import { rules } from '../src/server';
import { lobFrom } from '../src/sim.server';
import { coverage, drip, dripRate, edgeCue, splat, type Blob } from '../src/visor';
import { PLAIN, STILL, Table } from './harness';
import { evening } from './players';

const FOODS = KITCHEN_IDS.flatMap(foodsOf), clamp = (n: number) => Math.max(0, Math.min(1, n));
const RULES = ['classic', 'rush', 'golden'] as const;
/** What a chef's throw of `kind` at `(u, v)` puts in the air: one thing, or the three of a special. */
function thrown(kind: Kind, angle: number, u: number, v: number, reach: Reach, special: boolean, pace = 1): Shot[] {
  const from = place(angle), [cu, cv] = clampAim(kind, u, v, reach, special), fan = fanOf(kind);
  return (special ? [-1, 0, 1] : [0]).map((i, n) => ({ id: 1 + n, kind, by: 0, t0: special ? (i + 1) * fan.ms : 0, from: from.hand, to: aimPoint(from, cu + i * fan.u, cv + i * fan.v), ms: AMMO[kind].flight * 1000 * pace }));
}
/** The least a head on the spot has to do about `shots`: stand still, lean along the chef's line of sight's side, bob, or both. Null: nothing inside the spot's bounds works. */
function escape(shots: Shot[], angle: number, reach: Reach): { lean: number; duck: number } | null {
  const right = place(angle).right, moves = [0, .08, .16, .22, reach.bob + .16].flatMap(duck => [0, -.1, .1, -.2, .2, -.3, .3, -.4, .4, -.45, .45].map(lean => ({ lean, duck }))).sort((a, b) => Math.abs(a.lean) + a.duck - Math.abs(b.lean) - b.duck);
  return moves.find(({ lean, duck }) => { const head: Vec3 = [right[0] * lean, reach.stand - duck, right[2] * lean + ARENA.headBack]; return shots.every(shot => closestPass(shot, head, 12) >= 0); }) ?? null;
}

test('nothing from behind: every chef, the house and the big one are in front of the wearer, and everything flies in from there', () => {
  for (let count = 1; count <= LINE; count++) {
    const angles = placeAngles(count); assert.equal(angles.length, count); assert(Math.max(...angles.map(Math.abs)) <= 40 + 1e-9, 'the counter spans forty degrees either side, however full it is');
    for (const [index, angle] of angles.entries()) { const from = place(angle); assert(from.at[2] < -2.5 && from.hand[2] < -2.2, 'in front'); if (index) assert(Math.hypot(from.at[0] - place(angles[index - 1]).at[0], from.at[2] - place(angles[index - 1]).at[2]) > .7, 'room for a chef each'); }
  }
  // However many throw, never more than six are at the counter, and each of them once.
  for (let throwers = 1; throwers <= 31; throwers++) for (let shift = 0; shift < 8; shift++) { const line = lineOf(throwers, shift, shift * 5); assert(line.length <= LINE && new Set(line).size === line.length && line.every(position => position >= 0 && position < throwers)); }
  assert(ARENA.house[2] < -3 && ARENA.cakeFrom[2] < -3 && Math.abs(ARENA.house[0]) < .01 && Math.abs(ARENA.cakeFrom[0]) < .01, 'the house throws from straight ahead');
  // Every flight, hooks included, stays on its chef's side of the wearer until it reaches its aim point, always coming closer; what has gone by the face is over.
  for (const kind of FOODS) for (const angle of [-40, 0, 40]) for (const u of [-.7, 0, .7]) {
    const [shot] = thrown(kind, angle, u, 1.6, REACH, false), toward = place(angle).at.map(n => n / ARENA.radius); let was = Infinity;
    for (let t = 0; t <= shot.ms; t += 20) { const at = shotAt(shot, t), ahead = at[0] * toward[0] + at[2] * toward[2]; assert(ahead > -1e-6 && ahead < was + 1e-9, `${kind} from ${angle}° is at ${at.map(n => n.toFixed(2))}`); was = ahead; }
    assert(shotEnds(shot) <= shot.ms / 1000 + ARENA.tail + 1e-9, 'and it is over within the tail');
  }
  assert(ARENA.past <= .1 && ARENA.tail <= .35);
});
test('feet on the spot: every food of every kitchen, at every legal aim, single or as a special, standing tall or short, is escaped from the spot by a lean or a shallow bob', () => {
  const worst = new Map<Kind, { lean: number; duck: number }>();
  for (const [stand, bob, wide] of [[1.6, .1, .7], [1.15, .14, .7], [1.9, .04, .35]] as const) {
    const reach: Reach = { stand, wide, bob, gentle: false };
    for (const kind of FOODS) for (const special of [false, true]) for (const angle of [0, 40]) for (let u = -.7; u <= .7001; u += .14) for (const v of [.8, stand - .2, stand - .1, stand, stand + .12, 2.1]) {
      const shots = thrown(kind, angle, u, v, reach, special), found = escape(shots, angle, reach);
      // A balloon cannot be leaned away from: it is swatted, and one that is not costs a soak and nothing else.
      if (AMMO[kind].splash) { assert(AMMO[kind].splash! < ARENA.ring); continue; }
      assert(found, `${special ? 'a special of ' : ''}${kind} at (${u.toFixed(1)}, ${v}) for a ${stand} m wearer cannot be escaped on the spot`);
      const was = worst.get(kind) ?? { lean: 0, duck: 0 }; worst.set(kind, { lean: Math.max(was.lean, Math.abs(found.lean)), duck: Math.max(was.duck, found.duck) });
    }
  }
  for (const [kind, { lean, duck }] of worst) {
    assert(lean <= .45 && lean < ARENA.ring - .1, `${kind} needs a ${lean} m lean`); assert(duck <= .14 + .16 + 1e-9 && duck < ARENA.low - .1, `${kind} needs a ${duck} m bob`);
    // What has to be ducked is ducked and what has to be leaned around is leaned around: neither asks for both.
    if (AMMO[kind].shape === 'disc') assert(duck > 0, `${kind} is ducked`); if (AMMO[kind].shape === 'stick') assert(lean > 0 && duck === 0, `${kind} is leaned around`);
    if (AMMO[kind].shape === 'ring') assert(lean <= .3 && duck <= .16, 'a ring asks for a small move: into its hole or out of its band');
  }
  // The same holds in play: the scripted wearer, who never leans further than 42 cm, is never ruled off the spot.
  for (const rule of RULES) { const { table } = evening(4, .7, 5, 'quick', { rule }); assert(!table.state.results.some(result => result.verdict === 'out')); }
});
test('no deep ducking: nothing is aimed under 0.8 m, what must be ducked never comes lower than a bob clears, and a gentle turn has nothing to duck at all', () => {
  for (const kind of KINDS) for (const special of [false, true]) { const [u, v] = clampAim(kind, -9, -9, REACH, special), [hu, hv] = clampAim(kind, 9, 9, REACH, special); assert(v >= ARENA.aimVMin && hv <= ARENA.aimVMax && u >= -ARENA.aimU && hu <= ARENA.aimU, `${kind} leaves the window`); }
  for (let stand = ARENA.standMin; stand <= ARENA.standMax + 1e-9; stand += .05) for (const bob of [.04, .1, .14, .5]) {
    const reach: Reach = { stand, wide: .7, bob, gentle: false }, limit = Math.min(.14, bob);
    for (const kind of FOODS.filter(kind => AMMO[kind].shape === 'disc')) {
      const [, low] = clampAim(kind, 0, 0, reach), under = low - AMMO[kind].ry - HEAD_PAD; assert(low >= stand - limit - 1e-9, `${kind} comes ${stand - low} m under the eyes`);
      assert(stand - under <= limit + .12 + 1e-9 && stand - under <= .26 + 1e-9, 'getting the head under it is the tuned depth plus 12 cm (and a little more for the way it sinks as it passes): never more than 26'); assert(under >= .8, `a ${stand.toFixed(2)} m wearer would have to duck to ${under.toFixed(2)} m`);
    }
    // Sticks always span a standing head; a special of them is a fan that still fits the window, and a special of round things is a column that never dips under 0.8 m.
    for (const kind of FOODS.filter(kind => AMMO[kind].shape === 'ball')) assert(clampAim(kind, 0, 0, reach, true)[1] - fanOf(kind).v >= ARENA.aimVMin - 1e-9);
    for (const kind of FOODS.filter(kind => AMMO[kind].shape === 'stick')) for (const v of [0, 9]) assert(Math.abs(stand - clampAim(kind, 0, v, reach)[1]) < AMMO[kind].ry);
  }
  assert(TUNE_SPEC.bob.max <= 14 && snapTune('bob', 99) === 14);
  // Gentle turns, in every kitchen and under every house rule: nothing that has to be ducked is dealt, ordered or thrown, and nobody earns a special.
  for (const kitchen of KITCHEN_IDS) for (const rule of RULES) {
    const kinds = new Set<Kind>(); let specials = 0;
    const { table } = evening(9, .4, 11, 'quick', { kitchen, rule, gentle: true, wearers: 4 }, 0, t => { for (const flight of t.state.flights) { kinds.add(flight.kind); if (flight.s) specials++; } for (const chef of t.state.th) for (const kind of chef.cards) kinds.add(kind); });
    assert(table.view().base.gentle); assert(![...kinds].some(kind => AMMO[kind].shape === 'disc'), `${kitchen}/${rule}: ${[...kinds]}`); assert.equal(specials, 0); assert(kinds.size >= 4, 'there is still plenty to throw');
  }
});
test('leaving the spot, crouching or jumping never pays: a dodge made that way scores as landed, without the cream', () => {
  const run = (move: Vec3, kind: Kind = 'pie') => { const t = new Table(2); t.toLive(); const by = t.thrower; t.deal(by, kind); let t0 = Infinity; t.head = time => { const k = clamp((time - t0 - 200) / 450); return { p: [move[0] * k, 1.6 + move[1] * k, move[2] * k] }; }; t.phone(t.state.roster[by].id); t.step(20); t0 = t.now + SWING_MS; const result = t.verdict(t.throw(by, 0, 1.6)!.id); return { result, view: t.view(), by }; };
  for (const [what, move, kind] of [['a step aside', [.8, 0, 0], 'pie'], ['a step away', [.6, 0, .4], 'tomato'], ['a crouch', [0, -.55, 0], 'pizza'], ['a jump', [0, .3, 0], 'pizza'], ['a lunge', [.7, -.1, 0], 'baguette']] as const) {
    const { result, view, by } = run([...move], kind);
    assert.equal(result.verdict, 'out', what); assert.equal(result.thrower, AMMO[kind].pay ?? POINTS.hit); assert.equal(view.scores[by], AMMO[kind].pay ?? POINTS.hit); assert.equal(view.clean, PLAN.full.clean - 1); assert.equal(view.cream.length, 0, 'nobody is blinded as a punishment'); assert.equal(view.marks.length, 0);
  }
  // What the food asks for is well inside the bounds, and still counts.
  assert.equal(run([.45, 0, 0]).result.verdict, 'dodge'); assert.equal(run([0, -.3, 0], 'pizza').result.verdict, 'dodge'); assert(ARENA.ring >= .45 + .1 && ARENA.low >= .3 + .1 && ARENA.high >= .15);
  // Standing somewhere else when a throw goes wide of you is not a dodge, and costs nothing.
  const t = new Table(2); t.head = () => ({ p: [.9, 1.6, 0] }); t.toLive(); assert.equal(t.verdict(t.throw(t.thrower, .7, 1.6)!.id).verdict, 'wide');
  // The big one cannot be side-stepped: it is too big to lean out from under, and a step does not count.
  assert(cakeRadius(1) + HEAD_PAD + .2 > ARENA.ring);
  const cake = new Table(3, { ...PLAIN, length: 'quick' }); cake.toLive(); cake.toStage('cake'); const flight = cake.state.flights.find(item => item.kind === 'cake')!; cake.head = () => ({ p: [1.2, 1.6, 0] });
  const landed = cake.verdict(flight.id); assert.equal(landed.verdict, 'out'); assert.equal(landed.thrower, POINTS.cakeLand + 1); assert.equal(cake.view().tally.cake, -1); assert.equal(cake.view().cream.length, 0);
});
test('reaching is enough: the kitchen’s gadget is lobbed within arm’s length of wherever the head is, toward the middle of the spot', () => {
  for (const kitchen of KITCHEN_IDS) for (const lean of [-.42, 0, .42]) for (const gentle of [false, true]) {
    const t = new Table(4, { ...PLAIN, kitchen, gentle, length: 'quick' }), eye: Vec3 = [lean, gentle ? 1.1 : 1.6, 0]; t.head = () => ({ p: eye }); t.toLive();
    t.until(() => t.state.flights.some(flight => flight.by === HOUSE)); const lob = t.state.flights.find(flight => flight.by === HOUSE)!;
    assert.equal(lob.kind, KITCHENS[kitchen].gadget); assert.deepEqual(lob.from, ARENA.house); assert(Math.hypot(lob.to[0], lob.to[2]) <= .51, 'inside the spot');
    if (lean) assert(Math.abs(lob.to[0]) < Math.abs(lean), 'on the side of the head nearer the middle');
    const far = Math.hypot(lob.to[0] - eye[0], lob.to[1] - eye[1], lob.to[2] - eye[2]); assert(far < .6 && far > ARENA.catchHead - .05, `${far.toFixed(2)} m from the eyes: a reach, not a step, and not in the face`); assert(lob.to[1] >= .85 && lob.to[1] <= 1.85);
    assert(lob.ms >= 2400, 'and slowly');
  }
  assert(GADGET.shield < .5 && GADGET.ahead < .5);
});
test('hands stay in front of the cameras: a practice pie floats in near the eye line, and nothing slowed down climbs higher or drops in steeper than it does at full speed', () => {
  const path = (shot: Shot, eye: number) => { let peak = 0, up = 0; for (let t = 0; t <= shot.ms; t += 10) { const p = shotAt(shot, t), out = Math.hypot(p[0], p[2]); peak = Math.max(peak, p[1]); if (out > .25) up = Math.max(up, Math.atan2(p[1] - eye, out)); } return { peak, up }; };
  // The lesson's pie (at the head) and the measuring pies (beside it), from a seated wearer to the tallest: all the way in it is
  // within 30° of the eye line and under the kitchen's lamps, where the old lob (the food's own gravity) came down from 60° up.
  for (const eye of [ARENA.sitMin, ARENA.standMin, 1.6, ARENA.standMax]) for (const kitchen of KITCHEN_IDS) for (const to of [[0, eye, 0], [.3, eye - .12, -.3], [-.3, eye - .12, -.3]] as Vec3[]) {
    const from = lobFrom([0, eye, 0]), { peak, up } = path({ id: 1, kind: KITCHENS[kitchen].warm, by: HOUSE, t0: 0, ms: 2000, from, to, l: 1 }, eye);
    assert(from[1] <= eye + .96 && from[1] <= ARENA.house[1] && from[2] < -3, 'lobbed from over the hearth, not from on high');
    assert(up < 30 * Math.PI / 180, `${kitchen}, eyes at ${eye} m: a practice pie ${Math.round(up * 180 / Math.PI)}° above the eye line`); assert(peak <= from[1] + .05, `a practice pie climbs to ${peak.toFixed(2)} m`);
  }
  // A gentle turn is a quarter slower, and flight time can be turned up to 160% for real glasses: the same arc, only slower.
  for (const kind of [...FOODS, 'cake', 'can', 'wok', 'bell'] as Kind[]) for (const aim of [[0, 1.6, 0], [.7, .8, 0], [-.7, 2.1, 0]] as Vec3[]) {
    const lob = (slow: number) => path({ id: 2, kind, by: 0, t0: 0, ms: Math.round(AMMO[kind].flight * 1000 * slow), from: place(placeAngles(LINE)[0]).hand, to: aim }, 1.6), full = lob(1);
    for (const slow of [1.25, TUNE_SPEC.pace.max / 100, 1.25 * TUNE_SPEC.pace.max / 100]) { const slowed = lob(slow); assert(slowed.peak <= full.peak + .005 && slowed.up <= full.up + .005, `${kind} at ${slow}× the time: up to ${slowed.peak.toFixed(2)} m against ${full.peak.toFixed(2)} m`); }
  }
});
test('nothing unannounced: every throw has a wind-up every screen can see, volleys and shift changes are called ahead, and the big one counts down', () => {
  for (const [people, rule] of [[0, 'classic'], [5, 'rush'], [13, 'golden']] as const) {
    const wound = new Map<number, number>(), seen = new Set<number>(), calls = { volley: Infinity, shift: Infinity, cake: Infinity }; let throws = 0, was = { volleyAt: 0, shiftAt: 0, stage: '' };
    evening(people, .5, 4, 'quick', { rule, wearers: 4 }, 0, t => {
      const s = t.state, view = s.volleyAt !== was.volleyAt || s.shiftAt && !was.shiftAt || s.stage !== was.stage ? t.view() : { volleyAt: was.volleyAt, shiftAt: s.shiftAt, stage: s.stage, cake: [0, 0, 0], base: { next: s.next } };
      for (const flight of s.flights) if (flight.by >= 0 && !seen.has(flight.id)) { seen.add(flight.id); if (flight.s && flight.s !== flight.id) continue; throws++; const since = flight.t0 - (wound.get(flight.by) ?? flight.t0); assert(since >= SWING_MS - 20, `a ${flight.kind} left the hand after ${since} ms of wind-up`); if (s.roster[flight.by].bot && !flight.v) assert(since >= 400, 'computer chefs wind up longer'); }
      for (const index of s.line) { const chef = s.th[index]; if (!chef.windAt && !chef.fire) wound.delete(index); else if (!wound.has(index)) wound.set(index, chef.windAt || chef.fire!.at - SWING_MS); }
      if (view.volleyAt && !was.volleyAt) calls.volley = Math.min(calls.volley, view.volleyAt - t.now); if (view.shiftAt && !was.shiftAt) { calls.shift = Math.min(calls.shift, view.shiftAt - t.now); assert(view.base.next.length > 0, 'and says who is coming'); }
      if (view.stage === 'charge' && was.stage !== 'charge') calls.cake = Math.min(calls.cake, view.cake[2] - t.now);
      was = { volleyAt: s.volleyAt, shiftAt: s.shiftAt, stage: s.stage };
    });
    assert(throws >= 8, `${throws} throws`); assert(calls.volley >= VOLLEY_MS - 40, `a volley was called ${calls.volley} ms ahead`); assert(calls.cake >= planOf({ length: 'quick', rule }).charge - 40);
    if (people > 7) assert(calls.shift >= SHIFT.callMs - 40 && calls.shift < 1e9, `a shift was called ${calls.shift} ms ahead`);
  }
  // Even at the fastest flight time the tuning allows, the quickest food is in the air for more than half a second after its wind-up.
  assert(TUNE_SPEC.pace.min >= 80); assert(Math.min(...FOODS.map(kind => AMMO[kind].flight)) * TUNE_SPEC.pace.min / 100 >= .6); assert(CAKE.flightMs >= 3000 && AMMO.can.flight >= 2.4);
  // Whatever is outside narrow glasses gets an arrow at the edge of the view, on its own side: every place at the counter, the house and a hook's swing.
  const tanX = Math.tan(20 * Math.PI / 180), tanY = Math.tan(12 * Math.PI / 180); assert.equal(edgeCue([0, 0, -3], tanX, tanY), null, 'straight ahead is in view');
  for (const angle of placeAngles(LINE)) for (const inset of [.4, .8, .95]) {
    const hand = place(angle).hand, cue = edgeCue([hand[0], hand[1] - 1.6, hand[2]], tanX, tanY, inset), outsideView = Math.abs(hand[0] / hand[2]) > tanX * .94 || Math.abs((hand[1] - 1.6) / hand[2]) > tanY * .94;
    assert.equal(!!cue, outsideView); if (cue) { assert.equal(Math.sign(cue.x), Math.sign(angle)); assert(Math.abs(cue.x) <= tanX && Math.abs(cue.y) <= tanY, 'the arrow itself is in view, wherever it is tuned to sit'); }
  }
  assert(placeAngles(LINE).filter(angle => edgeCue([place(angle).hand[0], -.28, place(angle).hand[2]], tanX, tanY)).length >= 2, 'with a full counter the end chefs are outside narrow glasses: the arrows matter');
  assert(edgeCue([0, 2, -1], tanX, tanY)!.y > 0 && edgeCue([.5, 0, .5], tanX, tanY)!.x > 0, 'above, and level with the shoulder');
});
test('never blind for long: cream is capped, slides off by itself, and faster the more of the view is under it', () => {
  // The worst the rules can put on a visor: every kitchen's biggest splats, then the big one on top.
  for (const over of [TUNE_SPEC.drip.def, TUNE_SPEC.drip.max, 99]) {
    const pile: Blob[] = []; let id = 1; for (const kind of [...FOODS, 'cake'] as Kind[]) { pile.push(...splat(kind, [0, 0, -.2], id, 1)); id += 8; drip(pile, 0, over); assert(pile.length <= VISOR.max); }
    assert(coverage(pile) >= .99); let blind = 0, gone = 0;
    // No hand is ever seen: the same schedule the rules run (three times the rate while more than half is covered).
    for (const hands of [true, false]) { const cream = pile.map(blob => ({ ...blob })); blind = gone = 0;
      for (let t = 0; cream.length && t < 60; t += 1 / 60) { const covered = coverage(cream); if (covered > .5) blind = t; drip(cream, dripRate(covered, hands) / 60, over); gone = t; }
      assert(blind <= (hands ? 7 : 3), `more than half covered for ${blind.toFixed(1)} s`); assert(gone <= TUNE_SPEC.drip.max * (hands ? 1 : .4) + .1, `gone after ${gone.toFixed(1)} s`); }
  }
  assert(TUNE_SPEC.drip.max <= 20 && snapTune('drip', 500) === 20);
  // In play, standing still with no hands through a whole frenzy of the messiest kitchen: the view is mostly clear most of the time.
  for (const kitchen of KITCHEN_IDS) { const { turns } = evening(4, 0, 2, 'full', { kitchen, wearers: 4 }); for (const turn of turns) assert(turn.clear > .45, `${kitchen}: mostly clear for ${Math.round(turn.clear * 100)}% of a turn spent standing still`); }
  // Being ruled off the spot, the lesson's practice (after its first bun) and a chili's burn never add cream.
  const t = new Table(2, { ...PLAIN, kitchen: 'noodle' }); t.toLive(); t.deal(t.thrower, 'chili'); t.head = () => ({ p: STILL, left: [.4, 1.2, -.3] }); t.verdict(t.throw(t.thrower, 0, 1.6)!.id); const blobs = t.view().cream.length;
  t.until(() => t.state.results.some(result => result.verdict === 'burn'), VISOR.fireMs + 500); assert.equal(t.view().cream.length, blobs);
});
test('the air is never fuller than a wearer can read, and a big room throws no more than a small one, under every house rule', () => {
  const rate = (people: number, rule: typeof RULES[number]) => {
    let most = 0, counter = 0; const { turns, table } = evening(people, .5, 6, 'full', { rule, wearers: 4, kitchen: 'bakery' }, 0, t => { most = Math.max(most, t.state.flights.filter(flight => flight.by >= 0).length); counter = Math.max(counter, t.state.line.length); });
    return { most, counter, perSecond: turns.reduce((sum, turn) => sum + turn.thrown, 0) / turns.length / (planOf({ length: 'full', rule }).frenzy / 1000), table };
  };
  for (const rule of RULES) {
    const small = rate(4, rule), typical = rate(8, rule), full = rate(32, rule);
    for (const room of [small, typical, full]) { assert(room.most <= Math.max(ARENA.maxFlights, LINE), `${room.most} in the air`); assert(room.counter <= LINE); }
    assert(full.perSecond < small.perSecond * 1.6 && typical.perSecond < small.perSecond * 1.6, `${rule}: ${small.perSecond.toFixed(2)}, ${typical.perSecond.toFixed(2)} and ${full.perSecond.toFixed(2)} throws a second with 4, 8 and 32 people`);
    assert(full.perSecond < 3, 'never more than three throws a second, however many phones');
  }
});
test('the tuning table cannot leave the envelope: every number is held inside limits that are part of it', () => {
  assert.deepEqual(TUNE_KEYS.filter(key => { const spec = TUNE_SPEC[key]; return !(spec.min <= spec.def && spec.def <= spec.max && spec.step > 0 && spec.label && spec.turn.length > 20); }), []);
  for (const key of TUNE_KEYS) { const { min, max, def } = TUNE_SPEC[key]; assert.equal(snapTune(key, -1e9), min); assert.equal(snapTune(key, 1e9), max); assert.equal(snapTune(key, NaN), def); assert.equal(tuned()[key], def); }
  assert(TUNE_SPEC.aimWide.max <= ARENA.aimU * 100 && TUNE_SPEC.bob.max <= 14 && TUNE_SPEC.drip.max <= 20 && TUNE_SPEC.pace.min >= 80 && TUNE_SPEC.swatSpeed.min >= .3, 'a still hand is never a swat');
  // Host settings and live changes go through the same clamp, and the aim window ignores a reach wider than the arena's own.
  const settings = rules.validateSettings({ tune: { aimWide: 500, bob: 90, drip: 80, pace: 1 } }); assert.deepEqual(settings.tune, { aimWide: 70, bob: 14, drip: 20, pace: 80 }); assert.throws(() => rules.validateSettings({ tune: { nonsense: 1 } }));
  assert.deepEqual(clampAim('pie', 9, 1.6, { stand: 1.6, wide: 5, bob: 5, gentle: false }), [ARENA.aimU, 1.6]); assert.deepEqual(clampAim('pizza', 0, 0, { stand: 1.6, wide: 5, bob: 5, gentle: false }), [0, 1.46]);
  const t = new Table(2); t.act('hs', { type: 'tune', key: 'aimWide', value: 999 }); t.act('hs', { type: 'tune', key: 'bob', value: 999 }); assert.equal(t.view().base.tune.aimWide, 70); assert.equal(t.view().base.tune.bob, 14);
  t.act('hs', { type: 'tune', key: 'aimWide', value: 35 }); t.toLive(); const narrow = t.throw(t.thrower, .7, 1.6)!; assert(Math.abs(narrow.to[0]) <= .351, 'a narrower window is narrower at once');
});
