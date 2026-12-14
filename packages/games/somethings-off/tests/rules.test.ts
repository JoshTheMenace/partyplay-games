/** The rules of a turn and of an evening, on a fake clock. The harness checks the views for transport and for secrets on every tick. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_PHONES } from '../src/manifest';
import { COLLECTIONS, CREWS, KINDS, PAY, PLAIN, RATTLES, SILLY, SLOTS, THINGS, TIME, darkMs, detectivePay, kindValue, meddled, revealMs, sameLook, saltOf, whyNot } from '../src/model';
import { rules } from '../src/server';
import { SPECS, differs, game } from './harness';

const people = { bots: 'off' };

test('the cabinet: 27 different things every turn, none of them silly, and every quirk it is dealt is one that shows', () => {
  const g = game(), first = g.state.base.map(look => [...look]);
  assert.equal(first.length, SLOTS); assert.equal(new Set(first.map(look => look[0])).size, SLOTS, 'no thing twice');
  for (const look of g.state.base) { const thing = THINGS[look[0]]; assert(PLAIN.includes(look[0])); assert(thing.colors.includes(look[1])); assert(look[2] >= 0 && look[2] <= 2); if (look[3]) assert(thing.flip); if (look[4] === 1) assert(thing.face); }
  g.act(g.wearer, { kind: 'skip', turn: g.turn });
  assert(differs(first as never, g.state.base).length > 20, 'a new arrangement for the next wearer');
});

test('every kind of mischief changes how its thing looks, wherever it is legal', () => {
  const g = game();
  for (const look of g.state.base) for (const kind of KINDS) {
    if (kind === 'swap' || whyNot(kind, look)) continue;
    const after = meddled(look, kind, saltOf(3, 1)); assert(!sameLook(look, after), `${kind} shows`);
    if (kind === 'prank') assert(SILLY.includes(after[0])); if (kind === 'paint') assert.notEqual(after[1], look[1]);
  }
  assert.match(whyNot('flip', [THINGS.findIndex(thing => thing.id === 'hourglass'), 1, 1, 0, 0])!, /same upside down/);
  assert.match(whyNot('face', [THINGS.findIndex(thing => thing.id === 'owl'), 1, 1, 0, 0])!, /face of its own/);
  assert.match(whyNot('grow', [0, 3, 2, 0, 0])!, /bigger/); assert.match(whyNot('shrink', [0, 3, 0, 0, 0])!, /smaller/);
});

test('a turn has a shape: study, dark, hunt, reveal, and takes about a minute and a half', () => {
  const g = game({ settings: people }), began = g.now, [a, b] = g.meddlers;
  assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().scene, null, 'the cabinet is shut until the study starts');
  g.start(); const studyAt = g.now; assert(TIME.study - g.view().left < 40); assert.deepEqual(g.view().scene, g.state.base);
  const flip = g.free('flip'), paint = g.free('paint', 9); g.pick(a, flip, 'flip'); g.pick(b, paint, 'paint'); assert.equal(g.view().locked, 2); assert.equal(g.view().saboteurs, 2);
  g.toDark(); assert(Math.abs(g.now - studyAt - TIME.study) < 80, 'the study lasts twenty seconds'); assert.equal(g.view().scene, null); assert.deepEqual(g.view().heard, []);
  const darkAt = g.now; g.toHunt();
  assert(Math.abs(g.now - darkAt - darkMs(2)) < 120, 'with everyone ready the dark is a breath, one change at a time, and a breath');
  assert.deepEqual(g.view().heard, [KINDS.indexOf('flip'), KINDS.indexOf('paint')]); assert.deepEqual(g.happened('meddle').map(event => event.kind), g.view().heard);
  assert.deepEqual(differs(g.state.base, g.state.now), [flip, paint].sort((x, y) => x - y), 'exactly the chosen things changed');
  assert.equal(g.view().left, 45000); const huntAt = g.now;
  g.until(() => g.view().phase === 'recap'); assert(Math.abs(g.now - huntAt - 45000) < 80);
  const reveal = g.view().reveal!; assert.equal(reveal.items.length, 2); assert.deepEqual(reveal.base, g.state.base); assert.equal(g.state.config.recapMs, revealMs(2));
  g.until(() => g.view().phase === 'handoff'); const whole = g.now - began;
  assert(whole > 75000 && whole < 105000, `a turn is roughly 90 seconds, was ${Math.round(whole / 1000)}`); assert.equal(g.view().turn, 2);
});

test('choosing: quick, one thing each, never the same thing twice, and only changes that show', () => {
  const g = game({ settings: people, phones: 4 }), [a, b, c] = g.meddlers, turn = g.turn;
  g.refuses(a, { kind: 'pick', turn, slot: 0, change: 0 }, /Wait for the turn/);
  g.start();
  g.refuses(g.wearer, { kind: 'pick', turn, slot: 0, change: 0 }, /wearing the glasses/); g.refuses(SPECS, { kind: 'pick', turn, slot: 0, change: 0 }, /wearing the glasses/);
  const slot = g.free('flip'); g.pick(a, slot, 'flip');
  g.refuses(b, { kind: 'pick', turn, slot, change: 0 }, /Somebody else has taken/);
  const other = g.free('paint', 0, [slot]);
  g.refuses(b, { kind: 'pick', turn, slot: other, change: KINDS.indexOf('swap') }, /Tap the thing to swap/); g.refuses(b, { kind: 'pick', turn, slot: other, change: KINDS.indexOf('swap'), other }, /Tap the thing to swap/);
  g.refuses(b, { kind: 'pick', turn, slot: other, change: KINDS.indexOf('swap'), other: slot }, /Somebody else has taken/); g.refuses(b, { kind: 'pick', turn, slot: other, change: 0, other: other + 1 }, /Only a swap/);
  const big = g.state.base.findIndex(look => look[2] === 2); if (big >= 0 && big !== slot) g.refuses(b, { kind: 'pick', turn, slot: big, change: KINDS.indexOf('grow') }, /bigger/);
  const partner = g.free('prank', other + 1, [slot]); g.pick(b, other, 'swap', partner); assert.equal(g.secret(b)!.changes.find(change => change.by === b)!.b, partner);
  g.refuses(c, { kind: 'pick', turn, slot: partner, change: 0 }, /Somebody else has taken/);
  // A change of mind replaces the first choice and frees its things.
  g.pick(b, partner, 'prank'); assert.equal(g.state.changes.length, 2); g.pick(c, other, 'prank'); assert.equal(g.view().locked, 3);
  g.toHunt(); assert.deepEqual(differs(g.state.base, g.state.now), [slot, other, partner].sort((x, y) => x - y));
  g.refuses(a, { kind: 'pick', turn, slot: g.free('prank'), change: 0 }, /Too late/); g.refuses(a, { kind: 'pick', turn: turn + 1, slot: 0, change: 0 }, /turn is over/);
});

test('a swap trades two things, and finding either end finds it', () => {
  const g = game({ settings: people }), [a, b] = g.meddlers; g.start();
  const x = g.free('prank'), y = g.free('prank', x + 4); g.pick(a, x, 'swap', y); g.pick(b, g.free('prank', 20), 'prank'); g.toHunt();
  assert.deepEqual(g.state.now[x], g.state.base[y]); assert.deepEqual(g.state.now[y], g.state.base[x]);
  g.accuse(y); assert.deepEqual(g.view().found, [{ a: x, b: y, kind: KINDS.indexOf('swap'), by: a }]); assert.equal(g.view().tally.gain, detectivePay(1, 2, 0));
  g.refuses(SPECS, { kind: 'accuse', turn: g.turn, slot: x }, /already tried/);
});

test('the shutters lock a ballot at the deadline, auto-fill without points and accept one prediction', () => {
  const g = game({ settings: people, phones: 4 }), [a, b, c] = g.meddlers, turn = g.turn;
  g.start(); g.pick(a, g.free('flip'), 'flip');
  g.refuses(a, { kind: 'forecast', found: 0, turn }, /during lights out/);
  g.toDark(); const at = g.now;
  assert.equal(g.view().locked, 3); assert.equal(g.view().left, darkMs(3));
  g.refuses(b, { kind: 'pick', slot: 2, change: 0, turn }, /locked/);
  g.refuses(b, { kind: 'forecast', found: 4, turn }, /more than/);
  g.refuses(g.wearer, { kind: 'forecast', found: 1, turn }, /Meddlers/);
  g.act(b, { kind: 'forecast', found: 0, turn }); g.refuses(b, { kind: 'forecast', found: 2, turn }, /locked/);
  g.toHunt(); assert(Math.abs(g.now - at - darkMs(3)) < 60);
  g.refuses(c, { kind: 'forecast', found: 0, turn }, /during lights out/);
  assert.equal(g.view().heard.length, 3); assert.equal(g.secret(b)!.forecast, 0);
  g.until(() => g.view().phase === 'recap');
  const gain = (id: string) => g.view().reveal!.gains[g.view().roster.findIndex(s => s.id === id)];
  assert.equal(gain(a), kindValue(1, g.view().collection)); assert.equal(gain(b), PAY.forecast); assert.equal(gain(c), 0);
  assert.equal(g.view().reveal!.items.filter(item => !item.by).length, 2);
});

test('seals report unsolved spots, both ends of a swap count, scans use the exhibition’s axis', () => {
  for (const [collection, theme] of COLLECTIONS.entries()) {
    const g = game({ settings: { ...people, collection } }), [a, b] = g.meddlers, turn = g.turn;
    assert.equal(g.view().collection, collection);
    const stock = g.state.base.map(look => THINGS[look[0]].id);
    assert(theme.stock.split(' ').every(id => stock.includes(id)));
    g.start(); g.pick(a, 0, 'swap', 13); g.pick(b, 23, 'halo');
    g.refuses(a, { kind: 'seal', turn, slot: 1 }, /Only the glasses/);
    g.act(SPECS, { kind: 'seal', turn, slot: 0 }); g.refuses(SPECS, { kind: 'seal', turn, slot: 2 }, /already/);
    g.act(SPECS, { kind: 'seal', turn, slot: 6 }); g.refuses(SPECS, { kind: 'seal', turn, slot: 9 }, /Both shelves/);
    assert.deepEqual(g.view().seals, [[0, -1], [2, -1]]);
    g.toDark(); assert.deepEqual(g.view().seals, [[0, -1], [2, -1]]);
    g.toHunt(); assert.deepEqual(g.view().seals, [[0, 1], [2, 0]]); assert.equal(g.view().scan, null);
    g.refuses(a, { kind: 'scan', turn }, /glasses/);
    g.act(SPECS, { kind: 'scan', turn }); g.refuses(SPECS, { kind: 'scan', turn }, /already/);
    assert.deepEqual(g.view().scan, theme.scan === 'shelf' ? [1, 2, 0] : [1, 1, 1]);
    g.accuse(13); assert.deepEqual(g.view().seals, [[0, 0], [2, 0]]);
    assert.deepEqual(g.view().scan, theme.scan === 'shelf' ? [0, 1, 0] : [0, 0, 1]);
    g.accuse(23); assert.deepEqual(g.view().scan, [0, 0, 0]); assert(g.view().left <= 1200);
    g.until(() => g.view().phase === 'recap'); assert.equal(g.view().reveal!.sweep, true);
    assert.equal(g.view().scores.find(score => score === PAY.cap), 10);
  }
});

test('a dare, a successful decoy and a correct prediction pay separately, with the same ceiling as the detective', () => {
  const g = game({ settings: { ...people, collection: 1 } }), [a, b] = g.meddlers, turn = g.turn;
  g.start(); const x = g.free('flip'), y = g.free('paint', 9);
  g.pick(a, x, 'flip'); g.pick(b, y, 'paint'); g.toDark(); g.act(a, { kind: 'forecast', turn, found: 1 });
  g.refuses(a, { kind: 'rattle', turn, slot: x }, /for the hunt/);
  g.toHunt(); g.refuses(a, { kind: 'accuse', turn, slot: x }, /Only the glasses/);
  g.refuses(a, { kind: 'rattle', turn, slot: y }, /somebody else/); g.rattle(a, x);
  assert.equal(g.secret(a)!.left, RATTLES - 1); assert.equal(g.secret(a)!.cool, TIME.rattleEvery); assert(g.secret(a)!.dared);
  g.refuses(a, { kind: 'rattle', turn, slot: x }, /Give it a second/);
  g.advance(TIME.rattleEvery + 50); g.refuses(a, { kind: 'rattle', turn, slot: x }, /One dare/);
  const decoy = g.free('prank'); g.rattle(a, decoy); g.refuses(a, { kind: 'rattle', turn, slot: decoy }, /out of rattles/);
  const left = g.view().left; g.accuse(decoy); assert.equal(g.secret(a)!.bait, PAY.decoy); assert.equal(g.view().left, left - TIME.wrongCost);
  assert.equal(g.view().frozen, TIME.lockout); g.refuses(SPECS, { kind: 'accuse', turn, slot: y }, /frozen/);
  g.advance(TIME.lockout + 50); g.refuses(SPECS, { kind: 'accuse', turn, slot: decoy }, /already tried/);
  g.accuse(y); assert.equal(g.view().tally.gain, 3); g.refuses(b, { kind: 'rattle', turn, slot: y }, /already know/);
  assert(g.view().scores.every(score => score === 0)); g.until(() => g.view().phase === 'recap');
  const view = g.view(), ai = view.roster.findIndex(seat => seat.id === a);
  assert.deepEqual(view.reveal!.receipts[ai], { survival: 5, bait: 3, dare: 1, forecast: 2 });
  assert.equal(view.scores[ai], PAY.cap); assert.deepEqual(view.reveal!.gains, view.scores);
});
test('walked right past it: the reveal says how long the wearer looked straight at a change without accusing it', () => {
  const g = game({ settings: people }), [a, b] = g.meddlers; g.start();
  const x = g.free('paint'), y = g.free('prank', 18); g.pick(a, x, 'paint'); g.pick(b, y, 'prank'); g.toHunt();
  g.stareAt(x); g.advance(3000); g.stareAt(g.free('prank', x + 4)); g.until(() => g.view().phase === 'recap');
  const items = g.view().reveal!.items; assert(Math.abs(items.find(item => item.by === a)!.stared - 3000) < 120); assert.equal(items.find(item => item.by === b)!.stared, 0);
});

test('taking the glasses off stops every clock; a wearer who never comes back forfeits the turn', () => {
  const g = game({ settings: people }), [a, b] = g.meddlers; g.start(); g.advance(5000); const left = g.view().left;
  g.off(); g.until(() => g.view().phase === 'paused'); const paused = g.view().left; assert(left - paused <= 2100, 'only the grace period ran'); g.advance(8000); assert.equal(g.view().left, paused); assert.equal(g.view().stage, 'study');
  g.refuses(a, { kind: 'pick', turn: g.turn, slot: 1, change: 1 }, /resume/); g.wear(); g.until(() => g.view().phase === 'live'); g.pick(b, g.free('prank', 9), 'prank'); g.toHunt(); g.advance(2000);
  g.off(); g.until(() => g.view().phase === 'recap', 80000); const { reveal, scores } = g.view();
  assert.equal(reveal!.abandoned, true); assert(reveal!.gains.every(points => points === 0)); assert(scores.every(points => points === 0)); assert.equal(g.state.config.recapMs, 6000);
});

test('alone with the glasses: three computer meddlers choose, rattle and score, and the evening reaches its results', () => {
  const g = game({ phones: 0 }); assert.deepEqual(g.view().roster.map(seat => seat.bot), [false, true, true, true]); assert.equal(g.view().turns, 2); assert.equal(g.wearer, SPECS);
  for (let turn = 1; turn <= 2; turn++) {
    g.start(); g.toDark(); assert.equal(g.view().locked, 3, 'computer meddlers choose during the study'); g.toHunt(); assert.equal(differs(g.state.base, g.state.now).length >= 3, true);
    const change = g.state.changes[0]; g.advance(1500); g.accuse(change.a); g.until(() => g.view().phase === 'recap');
    assert(g.happened('rattle').length > 0, 'they rattle'); assert.equal(g.view().reveal!.gains[0], detectivePay(1, 3, 0));
    g.until(() => g.view().phase !== 'recap');
  }
  assert.equal(g.view().phase, 'finale'); g.until(() => g.state.complete);
  const outcome = rules.outcome(g.state); assert.deepEqual(outcome.rows.map(row => row.playerId), [SPECS]); assert.deepEqual(outcome.winners, [SPECS]);
});

test('one phone: its owner wears the glasses and computer meddlers do the rest, even with them switched off', () => {
  const g = game({ phones: 1, settings: people }); assert.equal(g.wearer, 'p0'); assert.deepEqual(g.state.saboteurs, ['bot-1', 'bot-2', 'bot-3']);
  g.start(); g.toHunt(); assert.equal(g.secret('p0'), null);
});

test('skipping a turn and playing again', () => {
  const g = game({ settings: people }), first = g.wearer, other = g.meddlers[0];
  g.refuses(other, { kind: 'skip', turn: 1 }, /Give them a moment/); g.advance(12100); g.act(other, { kind: 'skip', turn: 1 }); assert.equal(g.view().turn, 2); assert.notEqual(g.wearer, first);
  g.refuses(g.wearer, { kind: 'again', turn: 2 }, /not over/); g.refuses(other, { kind: 'start', turn: 2 }, /Only whoever wears/); g.refuses(g.wearer, { kind: 'start', turn: 2 }, /Put the glasses on/);
  g.wear(); g.until(() => g.view().phase === 'ready'); g.act(g.wearer, { kind: 'start', turn: 2 }); assert.equal(g.view().stage, 'study'); g.refuses(g.wearer, { kind: 'skip', turn: 2 }, /Too late/);
  const [a] = g.meddlers; g.pick(a, g.free('prank'), 'prank'); g.toHunt(); g.until(() => g.view().phase === 'recap'); g.until(() => g.view().phase === 'handoff'); g.act(g.wearer, { kind: 'skip', turn: 3 });
  assert.equal(g.view().phase, 'finale'); assert(g.view().scores.some(points => points > 0));
  g.act(first, { kind: 'again', turn: 3 }); assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().turn, 4); assert(g.view().scores.every(points => points === 0)); assert.equal(g.view().scene, null);
});

test('settings and messages are validated', () => {
  assert.deepEqual(rules.validateSettings(undefined), { hunt: 45, length: 'tour', collection: -1, bots: 'auto', xr: 'vr' });
  assert.throws(() => rules.validateSettings({ hunt: 50 }), /30, 45 or 60/); assert.throws(() => rules.validateSettings({ collection: 10 }), /exhibition/); assert.throws(() => rules.validateSettings({ extra: 1 }), /Invalid/);
  for (const bad of [null, {}, { kind: 'pick', turn: 1 }, { kind: 'pick', turn: 1, slot: 27, change: 0 }, { kind: 'pick', turn: 1, slot: 0, change: 9 }, { kind: 'accuse', turn: 1 }, { kind: 'accuse', turn: 1, slot: 1, other: 2 }, { kind: 'start', turn: 1, slot: 1 }, { kind: 'rattle', turn: 0, slot: 1 }, { kind: 'nope', turn: 1 }]) assert.throws(() => rules.parseAction(bad), /Invalid/);
  assert.throws(() => rules.parseInput([1, 2, 3])); assert.equal(rules.parseInput(null), null);
});

test('sixty-three phones share five hands. Every active phone votes, predicts, baits and scores', () => {
  const g = game({ phones: MAX_PHONES, settings: { length: 'single', hunt: 30 } }), turn = g.turn;
  assert.equal(g.view().turns, 1); assert.equal(g.meddlers.length, MAX_PHONES - 1);
  assert(g.view().roster.every(seat => seat.name.length === 16));
  g.start();
  assert.equal(g.view().saboteurs, CREWS.length);
  assert.equal(new Set(g.state.crewSlots.flat()).size, SLOTS);
  for (const [crew, slots] of g.state.crewSlots.entries()) {
    const ids = g.meddlers.filter(id => g.secret(id)!.crew === crew), [x, y] = slots;
    assert(ids.length >= 12 && ids.length <= 13 && slots.length >= 5);
    g.refuses(ids[0], { kind: 'pick', turn, slot: g.state.crewSlots[(crew + 1) % CREWS.length][0], change: 5 }, /crew/);
    g.pick(ids[0], x, 'halo'); g.pick(ids[1], y, 'paint');
    assert.equal(g.secret(ids[0])!.changes.find(c => c.crew === crew)!.a, x, 'first vote wins a tie');
    for (const id of ids.slice(2)) g.pick(id, y, 'paint');
    assert.equal(g.secret(ids[0])!.changes.find(c => c.crew === crew)!.a, y);
    g.refuses(ids[0], { kind: 'pick', turn, slot: x, change: 7 }, /already/);
    assert.deepEqual(g.secret(ids[0])!.pick, { a: x, kind: 7 });
  }
  g.toDark(); for (const id of g.meddlers) g.act(id, { kind: 'forecast', found: 0, turn });
  g.toHunt(); const innocent = g.free('prank');
  assert.equal(differs(g.state.base, g.state.now).length, CREWS.length);
  for (const id of g.meddlers) g.rattle(id, innocent);
  assert.equal(g.happened('rattle').length, 1, 'coincident rattles merge');
  g.accuse(innocent);
  g.until(() => g.view().phase === 'recap');
  for (const [i, seat] of g.view().roster.entries()) if (seat.id !== g.wearer) assert.equal(g.view().scores[i], kindValue(5, g.view().collection) + PAY.forecast + PAY.decoy);
  g.until(() => g.state.complete);
  const outcome = rules.outcome(g.state);
  assert.equal(outcome.winners.length, MAX_PHONES - 1); assert.equal(outcome.rows.at(-1)!.rank, MAX_PHONES);
  assert(!outcome.rows.some(row => row.playerId === SPECS));
});

test('rematches prioritise the other phones, with no repeat wearers in a full rotation', () => {
  const g = game({ phones: MAX_PHONES }), worn = new Set<string>();
  for (let visit = 0; visit < Math.ceil(MAX_PHONES / 4); visit++) {
    assert.equal(g.view().turns, 4);
    for (let t = 0; t < 4; t++) {
      if (worn.size < MAX_PHONES) assert(!worn.has(g.wearer));
      worn.add(g.wearer);
      g.act(g.wearer, { turn: g.turn, kind: 'skip' });
    }
    assert.equal(g.view().phase, 'finale');
    g.act('p0', { turn: g.turn, kind: 'again' });
  }
  assert.equal(worn.size, MAX_PHONES);
});

test('lobby replay offers every phone in a full room a turn before repeating', () => {
  const { players, state: { settings } } = game({ phones: MAX_PHONES }), seen: string[] = [];
  for (let seed = 1; seed <= Math.ceil(MAX_PHONES / 4); seed++) {
    const state = rules.create({ roomId: 'queue', roundId: String(seed), players, seed, nowMs: 1000 }, settings);
    for (const id of state.turns.order) {
      seen.push(id);
      rules.applyAction(state, id, { kind: 'skip', turn: state.turns.turn }, 1000);
    }
    assert.equal(state.turns.phase, 'finale');
  }
  assert.equal(new Set(seen.slice(0, MAX_PHONES)).size, MAX_PHONES);
  assert.equal(seen[MAX_PHONES], seen[0]);
});

test('solo setup waits for permissions even if the only phone sleeps', () => {
  for (const phones of [0, 1]) {
    const g = game({ phones, settings: { length: 'single' } });
    if (phones) rules.onPresenceChange(g.state, g.wearer, false, g.now);
    g.advance(91000); assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().left, 0);
    g.start(); assert.equal(g.view().phase, 'live');
  }
});

test('a fresh pickup gives the wearer the full reading time after their phone sleeps', () => {
  const g = game({ phones: 3 }), wearer = g.wearer;
  g.wear(); g.until(() => g.view().phase === 'ready');
  rules.onPresenceChange(g.state, wearer, false, g.now);
  g.advance(13000); assert.equal(g.wearer, wearer); assert.equal(g.view().phase, 'ready');
  assert.equal(g.view().left, 0);
  g.advance(17200); assert.equal(g.wearer, wearer); assert.equal(g.view().phase, 'live');
});

test('glasses still on the last head cannot rescue an absent wearer, but a new pickup can', () => {
  for (const pickup of [false, true]) {
    const g = game({ phones: 3 }), [, absent, next] = g.state.turns.order;
    g.wear(); g.until(() => g.view().phase === 'ready');
    g.act(g.wearer, { kind: 'skip', turn: g.turn });
    rules.onPresenceChange(g.state, absent, false, g.now);
    g.until(() => g.view().phase === 'ready'); assert(g.view().left > 0);
    if (pickup) { g.off(); g.advance(2500); g.wear(); }
    g.advance(13000);
    assert.equal(g.wearer, pickup ? absent : next);
    assert.equal(g.view().phase, 'ready'); assert.equal(g.view().left, 0);
  }
});

test('passing bypasses a disconnected phone but preserves its place when it comes back', () => {
  const g = game({ phones: 4 }), [, absent, next] = g.state.turns.order;
  rules.onPresenceChange(g.state, absent, false, g.now);
  g.act(g.wearer, { kind: 'skip', turn: g.turn });
  assert.equal(g.wearer, next);
  rules.onPresenceChange(g.state, absent, true, g.now);
  while (g.view().phase === 'handoff') g.act(g.wearer, { kind: 'skip', turn: g.turn });
  g.act(next, { kind: 'again', turn: g.turn });
  assert.equal(g.wearer, absent);
});

test('a disconnect preserves the ballot and the frozen hunt clock keeps the bait valid', () => {
  const g = game({ settings: people }), [a, b] = g.meddlers;
  g.start(); g.pick(a, 0, 'halo'); g.pick(b, 5, 'wings');
  rules.onPresenceChange(g.state, a, false, g.now); assert(g.view().away.includes(a));
  g.toHunt(); rules.onPresenceChange(g.state, a, true, g.now);
  assert.equal(g.secret(a)?.pick?.a, 0); g.rattle(a, 10); g.advance(1000);
  g.off(); g.until(() => g.view().phase === 'paused');
  const cool = g.secret(a)!.cool, left = g.view().left;
  g.advance(11000); assert.equal(g.secret(a)!.cool, cool); assert.equal(g.view().left, left);
  g.wear(); g.until(() => g.view().phase === 'live'); g.accuse(10); assert.equal(g.secret(a)!.bait, PAY.decoy);
  g.rattle(b, 11); g.advance(TIME.decoy + 100); g.accuse(11); assert.equal(g.secret(b)!.bait, 0);
});

test('a dark handoff cannot strand a room with a missing headset', () => {
  const g = game({ phones: 0, settings: { length: 'single' } });
  rules.onPresenceChange(g.state, SPECS, false, g.now);
  g.until(() => g.state.complete, 110000); assert.deepEqual(g.view().scores, [0, 0, 0, 0]);
});
test('drawing the ray pays one point privately per decoy and a wrong guess upgrades it to three', () => {
  const g = game({ phones: MAX_PHONES, settings: { length: 'single', hunt: 30 } });
  g.start(); g.toHunt();
  const [a, b, c] = g.meddlers, x = g.free('prank'), y = g.free('prank', x + 1);
  g.rattle(a, x); g.rattle(b, x); g.rattle(c, y);
  g.stareAt(x); g.advance(TIME.notice / 2);
  g.stareAt(y); g.advance(100);
  g.stareAt(x); g.advance(TIME.notice / 2);
  assert.equal(g.secret(a)?.bait, 0, 'brief glances do not add up');
  g.advance(TIME.notice / 2 + 100);
  for (const id of [a, b]) {
    assert.equal(g.secret(id)?.bait, PAY.notice);
    assert.equal(g.secret(id)?.decoys[0].noticed, true);
    assert.equal(g.secret(id)?.decoys.length, 1);
  }
  assert.equal(g.secret(c)?.bait, 0);
  assert(g.view().scores.every(n => n === 0));
  g.advance(TIME.rattleEvery);
  g.refuses(a, { kind: 'rattle', turn: g.turn, slot: x }, /Already rattling/);
  g.accuse(x);
  assert.equal(g.secret(a)?.bait, PAY.decoy); assert.equal(g.secret(a)?.decoys.length, 0);
  assert.equal(g.secret(b)?.bait, PAY.decoy);
  g.advance(TIME.lockout + 500);
  g.stareAt(y); g.advance(TIME.notice + 100);
  assert.equal(g.secret(c)?.bait, 0, 'an expired decoy pays nothing');
  g.rattle(c, y); g.advance(TIME.notice + TIME.decoy);
  assert.equal(g.secret(c)?.bait, PAY.notice, 'a successful distraction still scores without an accusation');
});
