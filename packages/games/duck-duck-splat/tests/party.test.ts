/** A whole party: who is in the room, who wears, who is at the counter, what the evening remembers, and what a real room does to all of it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import manifest from '../src/manifest';
import { AMMO, ARENA, AWARD_IDS, CAKE, CALIB, DEFAULT_SETTINGS, FLAG, KINDS, KITCHENS, KITCHEN_IDS, LESSON_MAX_MS, LINE, MAX_PEOPLE, MIN_THROWERS, PLAN, POINTS, SHIFT, SHOW, STARS, SWING_MS, TUNE_KEYS, TUNE_SPEC, clampAim, foodsOf, lineOf, planOf, reloadScale, shiftStep, shiftsOf, showAt, showMs, standings, unpackCards, winnerLine } from '../src/model';
import { shotAt } from '../src/flight';
import { rules } from '../src/server';
import { awardsOf, bestClips, houseCredit, newStat } from '../src/show.server';
import { SKIP_AFTER_MS, counterPlan, played, request } from '../src/sim.server';
import { PLAIN, STILL, Table } from './harness';
import { evening } from './players';

test('all screens give tied people the same places and skip computer chefs', () => {
  const { state } = new Table(5);
  state.scores = [21, 21, 13, 21, 21];
  const rows = standings(state.roster, state.scores), result = rules.outcome(state);
  assert.deepEqual(rows.map(row => row.rank), [1, 1, 1, 1, 5]);
  assert.deepEqual(result.rows.map(row => row.rank), rows.map(row => row.rank));
  assert.deepEqual(result.winners, rows.slice(0, 4).map(row => row.person.id));
  assert.equal(winnerLine(rows), '4 people tie!');
  const { roster } = new Table(2, { bots: 'auto' }).state, scores = [8, 8, 15, 3];
  assert.deepEqual(standings(roster, scores, true).map(row => row.rank), [0, 1, 1, 0]);
  assert.equal(winnerLine(standings(roster, scores)), `${roster[0].name}, ${roster[1].name} tie!`);
  assert.equal(winnerLine(standings(roster, [9, 8, 15, 3])), `${roster[0].name} wins!`);
  assert.equal(winnerLine(standings(new Table(1, { bots: 'auto' }).state.roster, [7, 8, 9, 10])), '7 points');
});

const near = (a: number, b: number, epsilon: number) => assert(Math.abs(a - b) <= epsilon, `${a} is not within ${epsilon} of ${b}`);
const quick = { ...PLAIN, length: 'quick' } as const, id = (t: Table, index: number) => t.state.roster[index].id, wearerId = (t: Table) => id(t, t.wearer);
const someoneElse = (t: Table) => id(t, t.state.throwers.find(index => !t.state.roster[index].bot)!);

// --- Who is in the room -----------------------------------------------------------------------------------------------

test('the room: the glasses and one to 32 people, validated settings, and computer chefs when it is small', () => {
  assert.deepEqual(rules.validateSettings({}), DEFAULT_SETTINGS);
  assert.deepEqual(rules.validateSettings({ length: 'quick', kitchen: 'noodle', rule: 'rush', wearers: 4, bots: 'none', world: 'vr', gentle: true, lesson: false, music: false, tune: { swatSpeed: .52, bob: 99 } }), { length: 'quick', kitchen: 'noodle', rule: 'rush', wearers: 4, bots: 'none', world: 'vr', gentle: true, lesson: false, music: false, tune: { swatSpeed: .5, bob: TUNE_SPEC.bob.max } });
  for (const bad of [{ length: 'long' }, { kitchen: 'cafe' }, { rule: 'chaos' }, { wearers: 5 }, { bots: 1 }, { gentle: 'yes' }, { tune: { gravity: 1 } }, { tune: { bob: 'x' } }, { tune: [] }, { extra: 1 }, null, []]) assert.throws(() => rules.validateSettings(bad), `accepted ${JSON.stringify(bad)}`);
  const seats = (people: number, headsets = 1) => [...Array.from({ length: headsets }, (_, i) => ({ id: `hs${i}`, name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset' } })), ...Array.from({ length: people }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#fff' }))] as never;
  assert.equal(MAX_PEOPLE, 32); assert.deepEqual(manifest.players, { min: 1, max: MAX_PEOPLE + 1 }); assert.doesNotMatch(manifest.description, /prototype/i);
  rules.validateStart!(seats(0), DEFAULT_SETTINGS); rules.validateStart!(seats(MAX_PEOPLE), DEFAULT_SETTINGS);
  assert.throws(() => rules.validateStart!(seats(MAX_PEOPLE + 1), DEFAULT_SETTINGS), /seats 32/); assert.throws(() => rules.validateStart!(seats(3, 0), DEFAULT_SETTINGS), /No glasses/); assert.throws(() => rules.validateStart!(seats(3, 2), DEFAULT_SETTINGS), /Two devices/);
  assert.throws(() => rules.validateStart!(seats(1), { ...DEFAULT_SETTINGS, bots: 'none' }), /at least two people/); rules.validateStart!(seats(2), { ...DEFAULT_SETTINGS, bots: 'none' });
  // Computer chefs make the counter up to three; they are never people. With them switched off the counter is whoever came.
  for (const [people, bots] of [[0, 3], [1, 3], [2, 2], [3, 1], [4, 0], [MAX_PEOPLE, 0]] as const) { const t = new Table(people, { lesson: false }); assert.equal(t.state.roster.filter(person => person.bot).length, bots, `${people} people`); assert.equal(t.state.throwers.length, Math.max(MIN_THROWERS, people - 1)); assert.equal(t.state.people, Math.max(1, people)); assert.equal(t.state.turns.order.length, Math.min(8, Math.max(1, people)), 'at most eight wear the glasses in an evening unless the host says everyone'); }
  assert.equal(new Table(2).state.throwers.length, 1); assert.equal(new Table(MAX_PEOPLE, { ...PLAIN, wearers: 0 }).state.turns.order.length, MAX_PEOPLE);
});
test('one person and the glasses is a whole game: computer chefs throw, only people are ranked, and the glasses alone can play too', () => {
  for (const people of [1, 0]) {
    const { table: t, turns } = evening(people, .6, 3); assert.equal(turns.length, 1); assert(turns[0].thrown >= 8, `${turns[0].thrown} throws`); assert.equal(t.state.turns.phase, 'finale');
    const show = t.view().base.show!; assert.equal(show.house, 0, 'nobody sat out'); assert(show.clips.length >= 1);
    t.until(() => t.state.turns.phase === 'done'); const outcome = rules.outcome(t.state), me = people ? 'p0' : 'hs';
    assert.equal(outcome.complete, true); assert.deepEqual(outcome.rows.map(row => row.playerId), [me]); assert.deepEqual(outcome.winners, [me]); assert(outcome.rows[0].score! > 0);
    assert.match(t.tryAct(me, { type: 'skip' }) ?? '', /over|cannot/, 'and nobody to hand the glasses to');
  }
});
test('a tour moves on a kitchen every turn and carries on after Same again; a chosen kitchen stays put and serves only its own food', () => {
  const t = new Table(4, { ...quick, kitchen: 'tour' }), seen: string[] = [];
  for (let i = 0; i < 4; i++) { seen.push(t.view().base.kitchen); t.turn(true); }
  assert.deepEqual(seen, ['bakery', 'noodle', 'parlour', 'bakery']); assert.equal(t.state.turns.phase, 'finale'); assert.equal(t.view().base.wearer, -1);
  t.act('p0', { type: 'again' }); assert.equal(t.view().base.kitchen, 'noodle'); assert.equal(t.view().turn, 5);
  for (const kitchen of KITCHEN_IDS) {
    const fixed = new Table(3, { ...quick, kitchen }), served = new Set<string>(); fixed.toLive(); assert.equal(KINDS[fixed.th(fixed.thrower, 'kind')], KITCHENS[kitchen].warm, 'the warm-up is the plain food only');
    const lobbed = new Set<string>(), watch = () => { for (const flight of fixed.state.flights) if (flight.by === -1) lobbed.add(flight.kind); };
    fixed.toStage('frenzy'); for (let i = 0; i < 40; i++) { const chef = fixed.state.th[fixed.thrower]; for (const item of chef.tray) served.add(item.kind); chef.tray = []; chef.readyAt = 0; request(fixed.state, fixed.thrower, .7, 2.1, fixed.now); fixed.step(SWING_MS + 30, watch); }
    assert.deepEqual([...served].sort(), [...new Set(KITCHENS[kitchen].menu)].sort()); assert(KITCHENS[kitchen].menu.every(kind => foodsOf(kitchen).includes(kind)));
    fixed.until(() => { watch(); return fixed.state.turns.phase === 'recap'; }); assert.deepEqual([...lobbed], [KITCHENS[kitchen].gadget, 'cake'], `${kitchen} lobs its own gadget, then the big one`);
    fixed.until(() => fixed.state.turns.phase === 'handoff'); assert.equal(fixed.view().base.kitchen, kitchen);
  }
});

test('the first kitchen tap counts, even before an idle packet and immediately after wearing the glasses', () => {
  const t = new Table(32, quick);
  t.toLive();
  const first = t.wearer;
  const order = (cook: number) => {
    assert(!t.state.line.includes(cook));
    const food = t.state.th[cook].cards[0];
    t.phone(id(t, cook), { o: 1, c: 0 }); t.step(100);
    assert.deepEqual(t.state.pass, [{ by: cook, kind: food }]);
  };
  order(t.state.throwers.find(i => !t.state.line.includes(i))!);
  t.until(() => t.state.turns.phase === 'recap');
  t.toLive();
  order(first);
});

test('all shifts keep their time on the counter and a volley belongs to a single shift', () => {
  for (const length of ['quick', 'full'] as const) for (const rule of ['classic', 'golden', 'rush'] as const) {
    for (const people of [8, 9, 10, 12, 14, 21, 25, 30, 31, 32]) {
      const t = new Table(people, { ...quick, length, rule });
      t.toLive();
      const plan = planOf(t.state.settings), times = [0, ...t.state.shiftTimes, plan.frenzy];
      assert.equal(t.state.volleys.length, plan.volleys.length);
      for (let i = 1; i < times.length; i++) assert(times[i] - times[i-1] >= 7000);
      for (const change of t.state.shiftTimes) for (const volley of t.state.volleys) {
        assert(change <= volley - 3300 || change >= volley + 800, `${length} ${rule}: shift at ${change}, volley at ${volley}`);
      }
      const staffed = new Set<number>();
      for (let i = 0; i < times.length - 1; i++) for (const slot of lineOf(people - 1, i)) staffed.add(slot);
      if (length === 'full') assert.equal(staffed.size, people - 1);
      else assert(staffed.size >= Math.min(people - 1, 18));
    }
  }
});

// --- Twenty or thirty phones --------------------------------------------------------------------------------------------

test('a change of wearer never leaves a chef in the kitchen for two quick turns', () => {
  const roster = Array.from({ length: MAX_PEOPLE }, (_, i) => i), count = shiftsOf(roster.length - 1, PLAN.quick.frenzy);
  const play = (wearer: number, first: number) => {
    const pool = roster.filter(i => i !== wearer);
    const shifts = Array.from({ length: count }, (_, i) => counterPlan(pool, i, first));
    return { seen: [wearer, ...shifts.flatMap(s => s.seats)], next: shifts.at(-1)!.resumeAt };
  };
  for (const first of roster) for (const a of roster) {
    const one = play(a, first);
    for (const b of roster) if (a !== b) {
      const two = play(b, one.next);
      assert.equal(new Set([...one.seen, ...two.seen]).size, MAX_PEOPLE, `start ${first}, glasses ${a} to ${b}`);
    }
  }
  // With this shuffle the 19th person used to disappear between turns 1 and 2.
  const t = new Table(MAX_PEOPLE, { ...quick, wearers: 4 }, 7), roles = new Set<number>();
  for (let turn = 0; turn < 2; turn++) {
    t.toLive(); roles.add(t.wearer);
    while (t.state.turns.phase === 'live') { for (const i of t.state.line) roles.add(i); t.step(250); }
  }
  assert.equal(roles.size, MAX_PEOPLE);
});

test('more chefs than places: six at the counter, the rest in the kitchen, and the counter changes hands on a call', () => {
  assert.equal(LINE, 6); for (const throwers of [1, 3, 6]) { assert.equal(shiftsOf(throwers, PLAN.full.frenzy), 1); assert.deepEqual(lineOf(throwers, 0, 0), [...Array(throwers).keys()]); }
  for (const throwers of [7, 9, 12, 20, 31]) {
    for (const plan of [PLAN.full, PLAN.quick]) {
      const count = shiftsOf(throwers, plan.frenzy), turn = (rota: number) => new Set(Array.from({ length: count }, (_, shift) => lineOf(throwers, shift, rota)).flatMap(line => { assert.equal(new Set(line).size, LINE); return line; }));
      assert(count >= 2 && plan.frenzy / count >= 7000, `${throwers} chefs: ${count} shifts of ${Math.round(plan.frenzy / count)} ms`);
      // A full turn puts every chef at the counter; a quick one gets round everybody within two turns, because the rota carries on where it stopped.
      if (plan === PLAN.full) assert.equal(turn(0).size, throwers, `${throwers} chefs in a full turn`);
      else assert.equal(new Set([...turn(0), ...turn(count * shiftStep(throwers) % throwers)]).size, throwers, `${throwers} chefs in two quick turns`);
    }
  }
  const t = new Table(10, quick); t.toLive(); const first = [...t.state.line], back = t.state.throwers.filter(index => !first.includes(index));
  assert.equal(t.state.throwers.length, 9); assert.deepEqual(t.view().base.line, first); assert.equal(first.length, LINE); assert.equal(back.length, 3);
  assert.match(request(t.state, back[0], 0, 1.6, t.now)!, /in the kitchen/); assert.deepEqual(t.view().th[back[0]].slice(0, 7), [0, 0, 0, 0, 0, 0, 0], 'no arm to watch'); assert.equal(unpackCards(t.kt(back[0], 'cards')).length, 3);
  // The change is called three seconds ahead, with who is coming on; an arm that was up comes down.
  t.until(() => t.view().shiftAt > 0); const at = t.view().shiftAt, next = t.view().base.next; near(at - t.now, SHIFT.callMs, 80); assert.equal(next.length, LINE); assert.deepEqual(t.view().base.line, first);
  t.phone(id(t, first[0]), { a: [0, 1.6] }); t.step(200); assert(t.th(first[0], 'windAt') > 0);
  t.until(() => t.state.shift === 1); near(t.now, at, 80); const second = [...t.state.line]; assert.deepEqual(second, next); assert.deepEqual(t.view().base.next, []); assert.equal(t.view().shiftAt, 0);
  // Whoever stays on keeps their place; the newcomers step into the gaps, and get a breath before their first throw.
  const stayed = first.filter(index => second.includes(index)), arrived = second.filter(index => !first.includes(index)); assert.equal(stayed.length, 3); assert.equal(arrived.length, 3);
  for (const index of stayed) assert.equal(second.indexOf(index), first.indexOf(index)); assert(arrived.every(index => t.state.th[index].readyAt - t.now >= SHIFT.lullMs - 60));
  assert.equal(t.state.th[first[0]].windAt, 0); assert.match(request(t.state, first[0], 0, 1.6, t.now)!, /in the kitchen/); t.load(); assert.equal(request(t.state, stayed[0], .7, 2.1, t.now), null);
  // Everybody charges the big one.
  t.toStage('charge'); for (const index of t.state.throwers) { t.phone(id(t, index)); } t.step(200); for (const index of t.state.throwers) t.phone(id(t, index), { m: 3 }); t.step(200); assert(t.state.throwers.every(index => t.kt(index, 'pumps') === 3));
  // The room throws about as much however many are at the counter: six reload half as fast as three.
  assert.equal(reloadScale(LINE), 2); assert.equal(ARENA.maxFlights, 5);
});
test('the kitchen: whoever is not at the counter sends food out on the pass, and shares in what it does', () => {
  // (The counter is held as it is for this one: shifts have a test of their own.)
  const t = new Table(9, quick); t.toLive(); t.state.shiftTimes = []; const cook = t.state.throwers.find(index => !t.state.line.includes(index))!, by = t.thrower, order = () => [t.kt(cook, 'order'), t.kt(cook, 'with')];
  assert.equal(t.state.throwers.length - t.state.line.length, 2); t.phone(id(t, cook)); t.step(20);
  const cards = unpackCards(t.kt(cook, 'cards')); assert.equal(new Set(cards).size, 3); assert(cards.every(kind => foodsOf('bakery').includes(kind))); assert.deepEqual(order(), [0, -1]);
  // An order placed in the warm-up waits on the pass; ordering again before a chef has it changes it.
  t.state.th[cook].cards = ['pizza', 'tomato', 'baguette']; t.phone(id(t, cook), { o: 1, c: 0 }); t.step(20); assert.deepEqual(t.state.pass, [{ kind: 'pizza', by: cook }]); assert.deepEqual(order(), [KINDS.indexOf('pizza') + 1, -1]);
  assert.equal(unpackCards(t.kt(cook, 'cards')).length, 3, 'and three new cards are dealt'); t.state.th[cook].cards = ['pizza', 'tomato', 'baguette'];
  t.phone(id(t, cook), { o: 2, c: 1 }); t.step(20); assert.deepEqual(t.state.pass, [{ kind: 'tomato', by: cook }]);
  t.phone(id(t, cook), { o: 9, c: 2 }); t.step(20); assert.deepEqual(t.state.pass, [{ kind: 'tomato', by: cook }], 'a count that jumps is a phone catching up, not an order');
  assert.equal(t.throw(by, .7, 2.1)!.kind, 'pie'); assert(!t.state.th[by].tray.some(item => item.o !== undefined), 'the warm-up is plain food only');
  // Once the frenzy starts, the next tray filled takes it: the cook sees who has it, the chef sees whose it is, and a splat pays them both.
  t.toStage('frenzy'); assert.deepEqual(t.state.th[by].tray[0], { kind: 'tomato', o: cook }); assert.deepEqual(t.state.pass, []); assert.deepEqual(order(), [KINDS.indexOf('tomato') + 1, by]); assert.equal(t.th(by, 'from'), cook);
  const shot = t.throw(by, 0, 1.6)!; assert.equal(shot.o, cook); assert.deepEqual(order(), [KINDS.indexOf('tomato') + 1, -2], 'in the air');
  const result = t.verdict(shot.id); assert.deepEqual([result.verdict, result.o, result.thrower], ['hit', cook, AMMO[shot.kind].pay ?? POINTS.hit]); assert.equal(t.state.turnScores[cook], POINTS.assist); assert.equal(t.state.th[cook].stat.assists, 1); assert.deepEqual(order(), [0, -1]);
  // A miss pays nobody; a chef at the counter cannot order, and neither can anybody once the big one is charging.
  t.phone(id(t, cook), { o: 10, c: 0 }); t.step(20); t.state.volleys = []; assert.equal(t.state.pass.length, 1);
  for (let i = 0; i < 2; i++) { t.load(); t.verdict(t.throw(by, .7, 2.1)!.id); } assert.equal(t.state.th[by].tray[0].o, cook);
  t.load(); const wide = t.verdict(t.throw(by, .7, 2.1)!.id); assert.equal(wide.verdict, 'wide'); assert.equal(wide.o, undefined); assert.equal(t.state.turnScores[cook], POINTS.assist);
  t.phone(id(t, by), { o: 1, c: 0 }); t.step(20); assert.deepEqual(t.state.pass, []);
  // What a chef still held when the counter changed hands goes back on the pass for the next one.
  const swap = new Table(10, quick); swap.toLive(); swap.toStage('frenzy'); const leaver = swap.state.line[0], cook2 = swap.state.throwers.find(index => !swap.state.line.includes(index))!; swap.state.th[leaver].tray = [{ kind: 'pie' }, { kind: 'baguette', o: cook2 }];
  swap.until(() => swap.state.shift === 1); assert(!swap.state.line.includes(leaver)); assert(swap.state.pass.some(item => item.kind === 'baguette' && item.by === cook2) || swap.state.line.some(index => swap.state.th[index].tray.some(item => item.o === cook2)));
  t.toStage('charge'); t.phone(id(t, cook), { o: 11, c: 0 }); t.step(20); assert.deepEqual(t.state.pass, []);
});

// --- Teaching, measuring and tuning -------------------------------------------------------------------------------------

test('a first-time wearer is taught off the clock by doing: lean, wipe, swat, punch, in under half a minute', () => {
  // People who do what they are shown: every one of them through it in well under 30 seconds, with all four moves learnt.
  const { turns, table } = evening(4, .9, 5, 'quick', { lesson: true, kitchen: 'bakery' }); assert.equal(turns.length, 4);
  for (const turn of turns) assert(turn.lessonMs > 6000 && turn.lessonMs < 24000, `lesson took ${Math.round(turn.lessonMs)} ms`);
  assert.equal(table.state.taught.size, 4);
  const t = new Table(3, { ...quick, lesson: true }); t.toLive(); const by = t.thrower;
  assert.equal(t.view().stage, 'lesson'); assert.deepEqual(t.view().lesson, [0, 0, 0]); assert.match(request(t.state, by, 0, 1.6, t.now)!, /learning the ropes/); assert.equal(t.view().clean, PLAN.quick.clean);
  // A statue: every step gives up after a few tries, nothing is scored, and the whole of it is over inside the limit.
  const steps: number[] = []; t.until(() => { const step = t.view().lesson?.[0]; if (step !== undefined && steps.at(-1) !== step) steps.push(step); return t.state.stage !== 'lesson'; }, LESSON_MAX_MS + 2000);
  assert.deepEqual(steps, [0, 1, 2, 3, 4].slice(0, steps.length)); assert(steps.length >= 4); assert(t.state.lessonMs <= LESSON_MAX_MS + 100, `${t.state.lessonMs}`);
  assert.equal(t.view().stage, 'warm'); assert.equal(t.view().lesson, null); assert.equal(t.view().cream.length, 0, 'the practice cream is gone'); assert.equal(t.view().clean, PLAN.quick.clean, 'practice costs nothing'); assert.deepEqual(t.state.turnScores.filter((_, index) => index !== t.wearer), [0, 0]);
  near(played(t.state, t.now), 0, 60); near(t.view().left, PLAN.quick.frenzy, 80); assert(t.state.th[by].readyAt - t.now >= 900, 'a breath before the first real throw');
  // The clock starts after the lesson: the turn still runs its whole length.
  t.until(() => t.state.stage === 'charge'); near(played(t.state, t.now), PLAN.quick.frenzy, 80);
  // Nobody is taught twice, and a wearer who knows it can say so before they start.
  t.until(() => t.state.turns.phase === 'handoff'); const second = wearerId(t); assert.match(t.tryAct(someoneElse(t), { type: 'taught' })!, /whoever wears/);
  t.act(second, { type: 'taught' }); t.toLive(); assert.equal(t.view().stage, 'warm'); assert.equal(t.view().lesson, null);
  // With the lesson switched off by the host, nobody gets one.
  const off = new Table(3, quick); off.toLive(); assert.equal(off.view().stage, 'warm');
});
test('the lesson, done properly: each move is passed by doing it, and glasses that drop out mid-try do not use a try up', () => {
  const t = new Table(3, { ...quick, lesson: true }); t.toLive(); const practice = () => t.state.flights.find(flight => flight.l);
  // Lean out of the way of a slow bun.
  t.until(() => !!practice()); const bun = practice()!; assert.deepEqual([bun.kind, bun.by, bun.ms], ['pie', -1, 2000]); t.head = () => ({ p: [.42, 1.6, 0] }); t.until(() => t.view().lesson![0] === 1); assert.equal(t.view().lesson![1], 1);
  // Wipe: a dollop is put there for the purpose, and a hand across the face takes it off.
  t.head = () => ({ p: STILL }); t.until(() => t.view().cream.length > 0); t.head = time => ({ p: STILL, left: [.25 * Math.sin(time / 110), 1.62, -.3] }); t.until(() => t.view().lesson![0] === 2); assert.equal(t.view().lesson![1], 3);
  // Swat: the glasses drop out with the bun in the air, and the try is given back.
  t.head = () => ({ p: STILL }); t.until(() => !!practice()); const tries = t.view().lesson![2]; t.head = () => null; t.until(() => !practice()); t.head = () => ({ p: STILL }); t.until(() => !!practice() || t.state.turns.phase !== 'live', 6000);
  t.until(() => t.state.turns.phase === 'live' && !!practice(), 12000); assert.equal(t.view().lesson![2], tries, 'the same try again');
  t.head = time => { const flight = practice(); if (!flight || flight.kind === 'cake') return { p: STILL }; const meet = flight.t0 + flight.ms * (1 - .42 / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2])), dx = flight.to[0] - flight.from[0], dz = flight.to[2] - flight.from[2], far = Math.hypot(dx, dz), k = 1 - .42 / far; const at = shotAt(flight, meet); void dx; void dz; void k; return { p: STILL, right: [at[0] + .3 * Math.sin((time - meet) / 80), at[1], at[2]] }; };
  t.until(() => t.view().lesson![0] === 3, 12000); assert.equal(t.view().lesson![1], 7, 'even a gentle practice swat counts');
  // Punch: a small one, two hands thrown at it.
  t.until(() => practice()?.kind === 'cake'); const cake = practice()!; assert.equal(cake.tiers, 1); t.head = time => { const z = -.25 - .43 * Math.max(0, Math.min(1, (time - cake.t0 - cake.ms + 500) / 250)); return { p: STILL, left: [-.15, 1.48, z], right: [.15, 1.48, z] }; };
  t.until(() => t.state.stage === 'warm', 8000); assert.equal(t.state.turns.phase, 'live', 'the practice big one does not end the turn'); assert.equal(t.view().clean, PLAN.quick.clean); assert.equal(t.view().tally.cake, 0); assert(t.state.lessonMs < 24000);
});
test('calibrate my swat: slow pies beside the head, the swat speed set from how this wearer really swings, and the turn waits meanwhile', () => {
  const t = new Table(2); assert.match(t.tryAct('hs', { type: 'calibrate' })!, /Put the glasses on first/); t.until(() => t.state.turns.phase === 'ready');
  assert.match(t.tryAct(someoneElse(t), { type: 'calibrate' })!, /whoever wears/); t.act('hs', { type: 'calibrate' }); assert.deepEqual(t.view().calib, [0, CALIB.want, 0]);
  // A straight swing at 1.25 m/s through each pie as it comes by.
  const lob = () => t.state.flights.find(flight => flight.l); t.head = time => { const flight = lob(); if (!flight) return { p: STILL }; const x = Math.max(-.3, Math.min(.3, 1.25 * (time - flight.t0 - flight.ms) / 1000)); return { p: STILL, right: [flight.to[0] + x, flight.to[1], flight.to[2]] }; };
  t.until(() => !!lob()); const pie = lob()!; assert.deepEqual([pie.kind, pie.ms], ['pie', 1900]); assert(Math.abs(Math.abs(pie.to[0]) - .3) < .01 && pie.to[2] < -.2, 'beside the head and in front of it: a reach, never a step');
  t.selects++; t.step(3000); assert.equal(t.state.turns.phase, 'ready', 'a pinch mid-measure is a swat, not "go"');
  t.until(() => (t.view().calib?.[2] ?? 0) !== 0, 30000); assert.deepEqual(t.view().calib, [CALIB.want, CALIB.want, 500]); assert.equal(t.view().base.tune.swatSpeed, .5, '40% of the middle swing');
  assert.equal(t.state.turns.phase, 'ready'); near(t.state.turns.phaseAt, t.now, 40); assert.equal(t.view().skipAt, Math.round(t.now + SKIP_AFTER_MS), 'and nobody is asked to skip them');
  t.selects++; t.until(() => t.state.turns.phase === 'live', 2000); assert.equal(t.view().calib, null); assert.equal(t.view().base.tune.swatSpeed, .5);
  // Too few real swats and the number stays where it was; asking again while it runs calls it off.
  const still = new Table(2, { ...PLAIN, tune: { swatSpeed: .9 } }); still.until(() => still.state.turns.phase === 'ready'); still.act('hs', { type: 'calibrate' }); still.until(() => (still.view().calib?.[2] ?? 0) !== 0, 40000);
  assert.deepEqual(still.view().calib, [0, CALIB.want, -1]); assert.equal(still.view().base.tune.swatSpeed, .9); assert.equal(still.state.turns.phase, 'ready');
  still.step(6200); assert.equal(still.view().calib, null, 'unused measurement result expires');
  const off = new Table(2); off.until(() => off.state.turns.phase === 'ready'); off.act('hs', { type: 'calibrate' }); off.step(1500); assert(off.state.flights.length > 0); off.act('hs', { type: 'calibrate' }); assert.equal(off.view().calib, null); off.step(100); off.toLive(); assert.equal(off.state.flights.filter(flight => flight.l).length, 0);
  assert.match(off.tryAct('hs', { type: 'calibrate' })!, /already started/);
});
test('a wearer with a panel open is not ready: the turn does not start itself, a pinch is not "go", and nobody is asked to skip them', () => {
  const t = new Table(3); t.until(() => t.state.turns.phase === 'ready'); t.busy = true; t.step(200); t.selects++; t.step(35000);
  assert.equal(t.state.turns.phase, 'ready'); near(t.state.turns.phaseAt, t.now, 40); assert.match(t.tryAct(someoneElse(t), { type: 'skip' })!, /Give them a moment/);
  t.busy = false; t.step(200); assert.equal(t.state.turns.phase, 'ready', 'closing the panel is not a pinch either'); t.selects++; t.until(() => t.state.turns.phase === 'live', 1000);
  // Left alone with no panel open, the turn starts itself after half a minute so the room is never stuck.
  const idle = new Table(3); idle.until(() => idle.state.turns.phase === 'ready'); idle.step(30200); assert.equal(idle.state.turns.phase, 'live');
});
test('the tuning table: every number that depends on a real body is set from the host screen or the glasses, live, without touching code', () => {
  assert.deepEqual(TUNE_KEYS, ['swatSpeed', 'swatReach', 'wipeFar', 'wipeSpeed', 'punchSpeed', 'aimWide', 'bob', 'pace', 'drip', 'cream', 'arrow', 'sign', 'banner']);
  for (const key of TUNE_KEYS) { const spec = TUNE_SPEC[key]; assert(spec.min <= spec.def && spec.def <= spec.max && spec.label && spec.turn.length > 30, key); }
  const t = new Table(3, { ...PLAIN, tune: { pace: 150, aimWide: 40 } }), defaults = Object.fromEntries(TUNE_KEYS.map(key => [key, TUNE_SPEC[key].def]));
  assert.deepEqual(t.view().base.tune, { ...defaults, pace: 150, aimWide: 40 }); t.toLive(); const by = t.thrower, rev = t.view().rev;
  const wide = t.throw(by, .7, 1.6)!; assert.equal(wide.ms, Math.round(AMMO.pie.flight * 1500)); near(Math.hypot(wide.to[0], wide.to[2]), .4, .01); t.verdict(wide.id);
  // Mid-turn, from the glasses or the wearer's own phone; never from somebody else's.
  t.act('hs', { type: 'tune', key: 'pace', value: 83 }); assert.equal(t.view().base.tune.pace, 85); assert(t.view().rev > rev, 'every screen hears of it');
  t.act(wearerId(t), { type: 'tune', key: 'bob', value: 6, turn: 999 }); assert.equal(t.view().base.tune.bob, 6); assert.match(t.tryAct(id(t, by), { type: 'tune', key: 'pace', value: 100 })!, /whoever wears/);
  t.load(); assert.equal(t.throw(by, 0, 1.6)!.ms, Math.round(AMMO.pie.flight * 850));
  for (const [key, value, snapped] of [['swatSpeed', 9, 1.5], ['swatReach', -3, 0], ['wipeFar', 52, 50], ['drip', 99, 20], ['aimWide', 99, 70], ['bob', 99, 14], ['cream', 0, 40], ['banner', -19, -18]] as const) { t.act('hs', { type: 'tune', key, value }); assert.equal(t.view().base.tune[key], snapped, key); }
  t.act('hs', { type: 'tune', key: 'reset' }); assert.deepEqual(t.view().base.tune, { ...defaults, pace: 150, aimWide: 40 }, 'reset goes back to what the host set');
  // What each of them changes: how far under the eyes a pizza may come, and how far a hand may be from the food and still swat it (here it passes 32 cm under a pie's middle).
  assert.equal(clampAim('pizza', 0, 0, { stand: 1.6, wide: .7, bob: .04, gentle: false })[1], 1.56); assert.equal(clampAim('pizza', 0, 0, { stand: 1.6, wide: .7, bob: .14, gentle: false })[1], 1.46);
  const reach = (grace: number) => { const s = new Table(2, { ...PLAIN, tune: { swatReach: grace } }); s.toLive(); s.head = time => { const flight = s.state.flights[0]; if (!flight) return { p: STILL }; const meet = flight.t0 + flight.ms * (1 - .42 / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2])), at = shotAt(flight, meet); return { p: STILL, right: [at[0] + .3 * Math.sin((time - meet) / 80), at[1] - .32, at[2]] }; }; return s.verdict(s.throw(s.thrower, 0, 1.6)!.id).verdict; };
  assert.notEqual(reach(0), 'back'); assert.equal(reach(14), 'back');
  // Set by the host for the evening, it survives into the next round's settings unchanged.
  assert.deepEqual(rules.validateSettings({ tune: t.view().base.tune }).tune, t.view().base.tune);
});
test('a gentle turn: nothing to duck, slower food, slower reloads, no specials, and seated is fine', () => {
  const t = new Table(3, { ...quick, gentle: true }); t.head = () => ({ p: [0, 1.02, 0] }); t.toLive(); const by = t.thrower;
  assert.equal(t.view().base.gentle, true); near(t.view().stand, 1.02, .011); const shot = t.throw(by, 0, 0)!; assert.equal(shot.ms, Math.round(AMMO.pie.flight * 1250)); assert(shot.to[1] >= ARENA.aimVMin);
  near(t.th(by, 'readyAt') - shot.t0, PLAN.quick.reload[0] * 1.3, 30); t.verdict(shot.id);
  t.toStage('frenzy'); const dealt = new Set<string>(); for (let i = 0; i < 40; i++) { const chef = t.state.th[by]; for (const item of chef.tray) dealt.add(item.kind); chef.tray = []; chef.readyAt = 0; request(t.state, by, .7, 2.1, t.now); t.step(SWING_MS + 30); }
  assert.deepEqual([...dealt].sort(), ['baguette', 'balloon', 'pie', 'tomato'], 'no pizza'); t.until(() => !t.state.flights.some(flight => flight.by >= 0), 5000);
  t.state.th[by].stars = STARS; t.load(); assert.equal(t.th(by, 'flags') & FLAG.special, 0); const one = t.throw(by, .7, 2.1)!; assert.equal(t.state.flights.filter(flight => flight.s === one.id).length, 0);
  assert.deepEqual(unpackCards(t.kt(by, 'cards')).filter(kind => AMMO[kind].shape === 'disc'), [], 'and nobody can order one');
  const all = new Table(3, { ...quick, gentle: true });
  assert(all.view().base.gentleForAll);
  assert.match(all.tryAct('hs', { type: 'gentle' })!, /everyone/);
  assert(all.view().base.gentle);
  // Standing wearers are measured between 1.15 and 1.9 m; only a gentle turn accepts a seated eye height.
  const low = new Table(3, quick); low.head = () => ({ p: [0, 1.02, 0] }); low.toLive(); assert.equal(low.view().stand, ARENA.standMin); assert(ARENA.sitMin < 1 && ARENA.standMax <= 1.9);
  // Anybody can choose it for their own turn, before it starts, and it is theirs alone.
  const own = new Table(3, quick); assert.match(own.tryAct(someoneElse(own), { type: 'gentle' })!, /whoever wears/); const first = wearerId(own); own.act(first, { type: 'gentle' }); assert.equal(own.view().base.gentle, true);
  own.act('hs', { type: 'gentle' }); assert.equal(own.view().base.gentle, false); own.act('hs', { type: 'gentle' }); own.toLive(); assert.match(own.tryAct(first, { type: 'gentle' })!, /already started/); assert.equal(own.throw(own.thrower, 0, 1.6)!.ms, Math.round(AMMO.pie.flight * 1250));
  own.until(() => own.state.turns.phase === 'recap'); own.until(() => own.state.turns.phase === 'handoff'); assert.equal(own.view().base.gentle, false, 'the next wearer plays the ordinary game');
});

// --- The evening --------------------------------------------------------------------------------------------------------

test('a big room: only so many wear the glasses in one evening, the rest are credited for it, and Same again starts with whoever missed out', () => {
  // What wearing was worth over throwing for a turn: the middle wearer's pot less a chef's turn. Whoever came off worse is credited the difference.
  assert.equal(houseCredit([], []), 0); assert.equal(houseCredit([10, 6, 8], [3, 3, 3]), 5); assert.equal(houseCredit([2, 2], [5, 5]), -3); assert.equal(houseCredit([4], [4.2]), 0);
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length, signs = new Set<number>(); let t!: Table, first: string[] = [];
  for (const skill of [.9, .2, .5]) {
    const night = evening(12, skill, 11, 'quick', { wearers: 4 }), wore = new Set(night.turns.map(turn => turn.who)), show = night.table.view().base.show!, scores = night.table.state.scores.slice(0, 12); t = night.table; first = [...t.state.turns.order];
    assert.equal(night.turns.length, 4); assert.equal(wore.size, 4); assert.equal(show.house, houseCredit(t.state.pots, t.state.shares)); signs.add(Math.sign(show.house));
    const worn = mean(scores.filter((_, index) => wore.has(index))), sat = mean(scores.filter((_, index) => !wore.has(index)));
    assert(Math.abs(worn - sat) / Math.max(worn, sat) < .15, `skill ${skill}: wearers average ${worn.toFixed(1)}, the rest ${sat.toFixed(1)}, house ${show.house}`);
  }
  assert(signs.has(1) && signs.has(-1), 'measured both ways: good wearers come out ahead and the rest of the room is credited; ordinary ones come out behind and are');
  // Same again: the next four in the queue, scores from nothing, the show cleared; a third time the last four.
  t.act('p0', { type: 'again' }); const second = [...t.state.turns.order]; assert.equal(second.length, 4); assert(second.every(person => !first.includes(person))); assert(t.state.scores.every(score => score === 0)); assert.equal(t.view().base.show, null); assert.equal(t.view().phase, 'handoff');
  for (const person of second) t.act(person, { type: 'skip' });
  t.act('p0', { type: 'again' }); const third = [...t.state.turns.order]; assert.equal(new Set([...first, ...second, ...third]).size, 12);
  assert.match(new Table(3).tryAct('p0', { type: 'again' })!, /Wait for the final scores/);
  // When everybody wore them there is nothing to credit, and the queue cycles.
  const all = evening(3, .5, 4, 'quick'); assert.equal(all.table.view().base.show!.house, 0); all.table.act('p1', { type: 'again' }); assert.equal(all.table.state.turns.order.length, 3);
});
test('the end of the evening is a show: the best splats again, then the awards, then the scores', () => {
  const { table: t, turns } = evening(5, .5, 9, 'quick'), view = t.view(), show = view.base.show!; assert.equal(view.phase, 'finale'); assert.equal(turns.length, 5);
  assert(show.clips.length >= 2 && show.clips.length <= 3, `${show.clips.length} clips`); assert.equal(show.clips.at(-1)!.replay.kind, 'cake', 'the best big one comes last');
  for (const clip of show.clips) {
    assert.equal(clip.t1 - clip.t0, 4000); assert(clip.poses.length >= 40 && clip.poses.length <= 75, `${clip.poses.length} poses`); assert(clip.poses[0][0] <= 150 && clip.poses.at(-1)![0] >= 3800); assert(clip.poses.every(pose => pose.length >= 18));
    assert(clip.shots.some(shot => shot.id === clip.replay.id) || clip.replay.id === 0, 'what it replays is in it'); assert(clip.wearer >= 0 && clip.wearer < 5 && clip.line.length > 0 && clip.stand > 1); assert(clip.replay.at >= clip.t0 && clip.replay.at <= clip.t1);
    assert(clip.marks.length % 4 === 0, 'and the avatar is as messy as it was');
  }
  assert(show.awards.length >= 3 && show.awards.length <= 5); assert.equal(new Set(show.awards.map(award => award.who)).size, show.awards.length, 'nobody twice'); assert(show.awards.every(award => AWARD_IDS.includes(award.id) && award.who >= 0 && award.who < 5));
  // The running order every screen follows, from the time the finale began.
  const clips = show.clips.length, awards = show.awards.length; assert.equal(showMs(show), SHOW.titleMs + clips * SHOW.clipMs + awards * SHOW.awardMs); assert.equal(t.state.config.finaleMs, showMs(show) + SHOW.scoresMs);
  assert.deepEqual(showAt(show, 0), { part: 'title' }); assert.deepEqual(showAt(show, SHOW.titleMs + 10), { part: 'clip', index: 0, ms: 10 }); assert.deepEqual(showAt(show, SHOW.titleMs + clips * SHOW.clipMs + SHOW.awardMs + 5), { part: 'award', index: 1, ms: 5 }); assert.deepEqual(showAt(show, showMs(show)), { part: 'scores' }); assert.deepEqual(showAt(null, 0), { part: 'scores' });
  t.step(showMs(show) + SHOW.scoresMs - 500); assert.equal(t.state.turns.phase, 'finale'); t.step(700); assert.equal(t.state.turns.phase, 'done'); assert.equal(rules.outcome(t.state).complete, true); assert.deepEqual(t.view().base.show, show, 'still there for whoever is looking at the results');
  // The turn's own replay is on every screen in the recap, and gone again afterwards.
  const one = new Table(3, quick); one.toLive(); one.verdict(one.throw(one.thrower, 0, 1.6)!.id); assert.equal(one.view().base.clip, null); one.until(() => one.state.turns.phase === 'recap'); assert.equal(one.view().base.clip!.replay.kind, 'cake'); one.until(() => one.state.turns.phase === 'handoff'); assert.equal(one.view().base.clip, null);
  // Awards are bragging rights, worked out from what people did.
  const stats = [newStat(), newStat(), newStat(), newStat()]; Object.assign(stats[0], { throws: 10, hits: 5 }); Object.assign(stats[1], { throws: 6, hits: 4, wides: 4 }); Object.assign(stats[2], { taken: [0], backs: 3 }); Object.assign(stats[3], { taken: [7], assists: 2 });
  assert.deepEqual(awardsOf(stats), [{ id: 'chef', who: 0, count: 5 }, { id: 'sharp', who: 1, count: 67 }, { id: 'spotless', who: 2, count: 0 }, { id: 'magnet', who: 3, count: 7 }]); assert.deepEqual(awardsOf([newStat()]), []);
  const clip = (rate: number, kind: 'pie' | 'cake') => ({ rate, replay: { kind } }) as never; assert.deepEqual(bestClips([clip(30, 'pie'), clip(105, 'cake'), clip(60, 'pie'), clip(40, 'pie'), clip(108, 'cake')]).map(item => (item as unknown as { replay: { kind: string } }).replay.kind), ['pie', 'pie', 'cake']);
});

test('the final cake cannot hit the last known position of an unworn headset', () => {
  const t = new Table(3, quick);
  t.toLive(); t.toStage('cake');
  const cake = t.state.flights.find(f => f.kind === 'cake')!, clean = t.state.clean;
  t.step(2200);
  t.head = () => ({ p: STILL, worn: false });
  assert.equal(t.verdict(cake.id).verdict, 'void');
  assert.equal(t.state.clean, clean);
  t.head = () => ({ p: STILL });
  t.until(() => t.state.turns.phase === 'recap');
});

// --- What a real party does ---------------------------------------------------------------------------------------------

test('glasses off, session ended, back on: the turn pauses with the clock stopped, nothing lands on nobody, and it carries on', () => {
  for (const gone of [() => ({ p: STILL, worn: false }), () => null] as const) {
    const t = new Table(3, quick); t.toLive(); t.toStage('frenzy'); const by = t.thrower, shot = t.throw(by, 0, 1.6)!; t.phone(id(t, t.state.line[1]), { a: [0, 1.6] }); t.step(100);
    const left = t.view().left; t.head = gone; t.until(() => t.state.turns.phase === 'paused', 3000); assert.equal(t.state.results.find(result => result.id === shot.id)?.verdict, 'void'); assert.equal(t.view().clean, PLAN.quick.clean);
    assert.equal(t.th(t.state.line[1], 'windAt'), 0, 'arms come down'); assert.match(request(t.state, by, 0, 1.6, t.now)!, /Paused/); t.step(20000); near(t.view().left, left, 1700);
    const scores = [...t.state.scores]; t.head = () => ({ p: STILL }); t.until(() => t.state.turns.phase === 'live', 2000); assert.deepEqual(t.state.scores, scores); assert(t.state.th[by].readyAt - t.now >= 700, 'a breath before the first throw'); near(t.view().left, left, 1700);
    t.until(() => t.state.turns.phase === 'recap'); assert.equal(t.view().base.clip!.replay.kind, 'cake', 'and the turn finishes as it would have');
  }
  // Never put back on: after a minute and a half the turn is called, what was scored stands, and the glasses go to the next person.
  const t = new Table(3, quick); t.toLive(); t.verdict(t.throw(t.thrower, 0, 1.6)!.id); const first = t.wearer, scored = t.state.scores[t.thrower]; t.head = () => null; t.until(() => t.state.turns.phase === 'paused', 3000); t.step(90000 + 200);
  assert.equal(t.state.turns.phase, 'recap'); assert.equal(t.state.scores[t.state.throwers[0]], scored); t.until(() => t.state.turns.phase === 'handoff'); assert.notEqual(t.wearer, first); assert.equal(t.view().turn, 2);
  // Taken off before the turn started, it simply waits for them.
  const early = new Table(3, quick); early.until(() => early.state.turns.phase === 'ready'); early.head = () => ({ p: STILL, worn: false }); early.until(() => early.state.turns.phase === 'handoff', 3000); early.head = () => ({ p: STILL }); early.toLive();
});
test('somebody refuses their turn, or cannot get a pinch to work: they pass, or start from their own phone, and the room is never stuck', () => {
  const t = new Table(4, quick), first = t.wearer, other = someoneElse(t);
  assert.match(t.tryAct(other, { type: 'skip' })!, /Give them a moment/); assert.equal(t.view().skipAt, Math.round(1000 + SKIP_AFTER_MS));
  t.act(wearerId(t), { type: 'skip' }); assert.notEqual(t.wearer, first); assert.equal(t.view().turn, 2); assert.equal(t.view().phase, 'handoff'); assert.match(t.tryAct(other, { type: 'skip', turn: 1 })!, /That turn is over/);
  // Anyone can move things on once the room has waited a while.
  const second = t.wearer; t.step(SKIP_AFTER_MS + 100); t.act(id(t, t.state.throwers[0]), { type: 'skip' }); assert.notEqual(t.wearer, second); assert.equal(t.view().turn, 3);
  // The wearer's own phone can start the turn; nobody else's can, and not before the glasses are on.
  const mine = wearerId(t); t.head = () => ({ p: STILL, worn: false }); t.step(200); assert.match(t.tryAct(mine, { type: 'start' })!, /Put the glasses on first/); t.head = () => ({ p: STILL }); t.until(() => t.state.turns.phase === 'ready');
  assert.match(t.tryAct(id(t, t.state.throwers[0]), { type: 'start' })!, /Only the person wearing/); t.act(mine, { type: 'start' }); assert.equal(t.state.turns.phase, 'live'); assert.match(t.tryAct(mine, { type: 'start' })!, /already started/); assert.match(t.tryAct(mine, { type: 'skip' })!, /cannot be skipped/);
  // Skipped people are not charged for it: the evening ends after the last turn, with whoever played ranked.
  t.until(() => t.state.turns.phase === 'recap'); t.until(() => t.state.turns.phase === 'handoff'); t.act(wearerId(t), { type: 'skip' }); assert.equal(t.state.turns.phase, 'finale'); assert.equal(rules.outcome(t.state).rows.length, 4);
});
test('Same again can fill every slot past absent phones, preserving their places when they return', () => {
  const t = new Table(12, { ...quick, wearers: 4 });
  const pass = () => { for (const id of t.state.turns.order) t.act(id, { type: 'skip' }); };
  pass();
  const absent = t.state.rotation.order.slice(0, 4), waiting = t.state.rotation.order.slice(4, 8);
  for (const id of absent) rules.onPresenceChange(t.state, id, false, t.now);
  t.act(waiting[0], { type: 'again' }); assert.deepEqual(t.state.turns.order, waiting);
  pass(); for (const id of absent) rules.onPresenceChange(t.state, id, true, t.now);
  t.act(waiting[0], { type: 'again' }); assert.deepEqual(t.state.turns.order, absent);
});

test('host replay keeps the queue after passes in a full room', () => {
  const players = [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset' } }, ...new Table(32).state.roster];
  const offered = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const s = rules.create({ roomId: 'duck-tour', roundId: String(i), players, seed: i + 1, nowMs: 0 }, rules.validateSettings({}));
    for (const id of s.turns.order) { offered.add(id); rules.applyAction(s, id, { type: 'skip', turn: s.turns.turn }, 0); }
    rules.dispose(s);
  }
  assert.equal(offered.size, 32);
});

test('the countdown pauses during setup and solo practice waits for a deliberate start', () => {
  const solo = new Table(1, quick);
  solo.until(() => solo.view().phase === 'ready'); solo.step(35000);
  assert.equal(solo.view().phase, 'ready'); assert.equal(solo.view().autoStartAt, undefined);
  solo.toLive();
  const t = new Table(3, quick);
  t.until(() => t.view().phase === 'ready');
  near(t.view().autoStartAt!, t.now + 30000, 50);
  t.busy = true; t.step(32000);
  assert.equal(t.view().autoStartAt, undefined);
  t.busy = false; t.step(100); near(t.view().autoStartAt!, t.now + 29900, 80);
  t.step(30000); assert.equal(t.view().phase, 'live');
});

test('phones that leave, lock or come back: a gone phone is passed over for the glasses and the counter, and a room half asleep can still fill the big one', () => {
  // The next wearer's phone has gone: the glasses go to the one after.
  const t = new Table(4, quick), order = [...t.state.turns.order]; rules.onPresenceChange!(t.state, order[1], false, 0);
  t.turn(); assert.equal(t.view().base.roster[t.view().nextWearer!].id, order[2]);
  t.until(() => t.view().phase !== 'recap'); assert.equal(wearerId(t), order[2]); assert.equal(t.view().turn, 2);
  // The same when somebody passes their turn on to a phone that has gone, and when a new evening would open with one.
  const pass = new Table(4, quick), queue = [...pass.state.turns.order]; rules.onPresenceChange!(pass.state, queue[1], false, 0); pass.act(queue[0], { type: 'skip' }); assert.equal(wearerId(pass), queue[2]); assert.equal(pass.view().turn, 2);
  const again = new Table(6, { ...quick, wearers: 4 }), [fifth, sixth] = again.state.rotation.order.filter(id => !again.state.turns.order.includes(id)); for (let turn = 0; turn < 4; turn++) again.turn(true); assert.equal(again.view().phase, 'finale'); rules.onPresenceChange!(again.state, fifth, false, 0);
  again.act(again.ids[0], { type: 'again' }); assert.equal(again.state.rotation.order[0], fifth); assert.equal(wearerId(again), sixth, 'the evening opens with the first of them who is still here');
  // In a room with more chefs than places, a phone that has gone is not given a place at the next change; a small room keeps everyone's place.
  const big = new Table(10, quick); big.toLive(); const waiting = big.state.throwers.filter(index => !big.state.line.includes(index)); rules.onPresenceChange!(big.state, id(big, waiting[0]), false, 0);
  big.until(() => big.state.shift === 1); assert(!big.state.line.includes(waiting[0])); assert.equal(big.state.line.length, LINE); rules.onPresenceChange!(big.state, id(big, waiting[0]), true, 0);
  const small = new Table(4, quick); small.toLive(); rules.onPresenceChange!(small.state, id(small, small.thrower), false, 0); small.step(3000); assert.equal(small.state.line.length, 3);
  // A phone that locks stops sending: its arm comes down and nothing is thrown for it. Back again with the same counters, nothing is thrown either.
  const by = small.state.line[1], phone = id(small, by); small.phone(phone, { a: [0, 1.6] }); small.step(200); assert(small.th(by, 'windAt') > 0); small.inputs.set(phone, { k: 'n' }); small.step(200); assert.equal(small.th(by, 'windAt'), 0);
  small.phone(phone); small.step(SWING_MS + 100); assert.equal(small.state.flights.length, 0);
  // The big one is filled by the phones that are there.
  const cake = (gone: number) => { const c = new Table(7, quick); c.toLive(); for (const index of c.state.throwers.slice(0, gone)) rules.onPresenceChange!(c.state, id(c, index), false, 0); c.toStage('charge'); const here = c.state.throwers.slice(gone); for (const index of here) c.phone(id(c, index)); let taps = 0; c.until(() => { taps++; for (const index of here) c.phone(id(c, index), { m: taps }); return c.state.stage === 'cake'; }, 8000); return c.state.flights.find(flight => flight.kind === 'cake')!.tiers; };
  assert.equal(cake(0), CAKE.tiers); assert.equal(cake(3), CAKE.tiers);
  // If everybody left to wear it has gone, the glasses still go to somebody rather than nowhere.
  const empty = new Table(3, quick); for (const person of empty.ids) rules.onPresenceChange!(empty.state, person, false, 0); empty.turn(true); assert.equal(empty.view().turn, 2); assert(empty.wearer >= 0);
});
test('the picture every screen gets: the slow part only when it changes, and small enough for the biggest room', () => {
  const t = new Table(MAX_PEOPLE, { ...quick, wearers: 4 }); t.toLive(); t.toStage('frenzy'); for (const index of t.state.line) t.phone(id(t, index), { a: [0, 1.6] });
  const before = t.view().rev; for (let i = 0; i < 3; i++) { t.load(); for (const index of t.state.line) request(t.state, index, (i - 1) * .2, 1.6, t.now); t.step(400); }
  const view = t.view(), { base, ...fast } = view, size = (value: unknown) => JSON.stringify(value).length; assert.equal(view.rev, before, 'throws, poses and splats do not resend the roster');
  assert(view.shots.length >= 3); assert(size(fast) < 9000, `per-snapshot part is ${size(fast)} bytes`); assert(size(base) < 6000, `slow part is ${size(base)} bytes`);
  assert.deepEqual(manifest.snapshotCache, { revisionField: 'rev', fields: ['base'] });
  // With the turn's clip in it, and at the finale with three clips and the awards.
  t.until(() => t.state.turns.phase === 'recap'); assert(size(t.view().base) < 30000, `recap base is ${size(t.view().base)} bytes`);
  const end = evening(MAX_PEOPLE, .5, 2, 'quick', { wearers: 4 }).table.view(); assert(size(end.base) < 70000, `finale base is ${size(end.base)} bytes`); assert(size({ ...end, base: 0 }) < 9000);
  // Long names are carried as given: the platform caps them, the screens truncate them.
  const long = new Table(2); assert.equal(long.view().base.roster.length, 2);
});
