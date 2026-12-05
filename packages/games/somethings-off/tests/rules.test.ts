/** The rules of a turn and of an evening, on a fake clock. The harness checks the views for transport and for secrets on every tick. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { KINDS, PAY, PLAIN, RATTLES, SILLY, SLOTS, THINGS, TIME, kindValue, meddled, revealMs, sameLook, saltOf, whyNot, type Kind } from '../src/model';
import { rules } from '../src/server';
import { SPECS, differs, game } from './harness';

const people = { bots: 'off' };

test('the cabinet: 27 different things every turn, none of them silly, and every quirk it is dealt is one that shows', () => {
  const g = game(), first = g.state.base.map(look => [...look]);
  assert.equal(first.length, SLOTS); assert.equal(new Set(first.map(look => look[0])).size, SLOTS, 'no thing twice');
  for (const look of g.state.base) { const thing = THINGS[look[0]]; assert(PLAIN.includes(look[0])); assert(thing.colors.includes(look[1])); assert(look[2] >= 0 && look[2] <= 2); if (look[3]) assert(thing.flip); if (look[4]) assert(thing.face); }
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
  assert(Math.abs(g.now - darkAt - (TIME.darkLead + TIME.darkEach + TIME.darkTail)) < 120, 'with everyone ready the dark is a breath, one change at a time, and a breath');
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
  g.accuse(y); assert.deepEqual(g.view().found, [{ a: x, b: y, kind: KINDS.indexOf('swap'), by: a }]); assert.equal(g.view().tally.gain, kindValue(KINDS.indexOf('swap')));
  g.refuses(SPECS, { kind: 'accuse', turn: g.turn, slot: x }, /already tried/);
});

test('the dark waits ten seconds for stragglers, then chooses for them; changes are made one at a time', () => {
  const g = game({ settings: people, phones: 4 }), [a] = g.meddlers; g.start(); g.toDark(); const darkAt = g.now;
  assert.equal(g.view().locked, 0); g.advance(3000); assert.equal(g.view().heard.length, 0, 'nothing to do yet');
  g.pick(a, g.free('flip'), 'flip'); g.advance(200); assert.equal(g.view().heard.length, 1, 'a late choice is made at once');
  g.refuses(a, { kind: 'pick', turn: g.turn, slot: g.free('prank'), change: 0 }, /already made/);
  g.until(() => g.view().locked === 3); assert(Math.abs(g.now - darkAt - TIME.darkWait) < 80, 'the dark picks at ten seconds');
  const times = () => g.happened('meddle').map(event => event.t); g.toHunt();
  assert.equal(times().length, 3); assert(times()[2] - times()[1] >= TIME.darkEach - 40, 'one noise at a time');
  assert.equal(differs(g.state.base, g.state.now).length >= 3, true); assert(g.now - darkAt < TIME.darkWait + 3 * TIME.darkEach + TIME.darkTail + 200);
});

test('the hunt: a find pays what the change was worth, a wrong accusation costs the wearer and pays the room', () => {
  const g = game({ settings: people, phones: 4 }), [a, b, c] = g.meddlers, turn = g.turn; g.start();
  const flip = g.free('flip'), paint = g.free('paint', 9), grow = g.free('grow', 18); g.pick(a, flip, 'flip'); g.pick(b, paint, 'paint'); g.pick(c, grow, 'grow');
  g.refuses(SPECS, { kind: 'accuse', turn, slot: flip }, /Nothing to accuse yet/); g.toHunt(); g.advance(1000);
  g.refuses(a, { kind: 'accuse', turn, slot: flip }, /Only the glasses/);
  const before = g.view().scores.slice(); g.accuse(flip);
  assert.deepEqual(g.view().found, [{ a: flip, kind: KINDS.indexOf('flip'), by: a }]); assert.deepEqual(g.view().tally, { found: 1, wrong: 0, gain: 1 }); assert.equal(g.happened('found')[0].by, a);
  const innocent = g.free('prank'), left = g.view().left; g.accuse(innocent);
  assert.equal(g.view().left, left - TIME.wrongCost, 'four seconds off the hunt'); assert.equal(g.view().frozen, TIME.lockout); assert.deepEqual(g.view().tally, { found: 1, wrong: 1, gain: 0 });
  g.refuses(SPECS, { kind: 'accuse', turn, slot: paint }, /frozen/); g.advance(TIME.lockout + 50); g.refuses(SPECS, { kind: 'accuse', turn, slot: innocent }, /already tried/);
  assert.deepEqual(g.view().scores, before, 'nothing is banked until the turn ends');
  g.until(() => g.view().phase === 'recap'); const { reveal, roster, scores } = g.view(), seat = (id: string) => roster.findIndex(person => person.id === id);
  assert.equal(reveal!.gains[seat(g.wearer)], 0, 'one find, one miss'); assert.equal(reveal!.gains[seat(a)], PAY.room, 'caught, but paid for the wrong accusation');
  assert.equal(reveal!.gains[seat(b)], 3 + PAY.room, 'a repaint that survives is worth three'); assert.equal(reveal!.gains[seat(c)], 2 + PAY.room); assert.deepEqual(scores, reveal!.gains);
  assert.deepEqual(reveal!.items.map(item => [item.by, item.found, item.pay]), [[a, true, 1], [c, false, 2], [b, false, 3]], 'caught ones first, the best escape last');
  assert.equal(reveal!.wrongs, 1); assert.equal(reveal!.sweep, false);
});

test('finding everything ends the hunt and pays a sweep; a wearer never ends a turn below zero', () => {
  const g = game({ settings: people }), [a, b] = g.meddlers; g.start();
  const x = g.free('prank'), y = g.free('face', 12); g.pick(a, x, 'prank'); g.pick(b, y, 'face'); g.toHunt(); g.advance(500);
  g.accuse(x); g.accuse(y); g.advance(100); assert(g.view().left <= 1200, 'a moment for the last cheer'); g.advance(1200); assert.equal(g.view().phase, 'recap'); const { reveal, roster } = g.view();
  assert.equal(reveal!.sweep, true); assert.equal(reveal!.gains[roster.findIndex(person => person.id === g.wearer)], 1 + 2 + PAY.sweep); assert(reveal!.items.every(item => item.found));
  g.until(() => g.view().phase === 'ready' || g.view().phase === 'handoff'); g.start(); const [c, d] = g.meddlers;
  g.pick(c, g.free('prank'), 'prank'); g.pick(d, g.free('prank', 12), 'prank'); g.toHunt(); g.advance(300);
  for (let n = 0; n < 3; n++) { g.accuse(g.free('paint', n * 2 + 1, g.state.accused)); g.advance(TIME.lockout + 50); }
  g.until(() => g.view().phase === 'recap'); assert.equal(g.view().tally.gain, -3); assert.equal(g.view().reveal!.gains[g.view().roster.findIndex(person => person.id === g.wearer)], 0);
});

test('rattles: three each, bait on an innocent thing or a dare on your own, never on a rival’s', () => {
  const g = game({ settings: people, phones: 4 }), [a, b, c] = g.meddlers, turn = g.turn; g.start();
  const mine = g.free('grow'), theirs = g.free('shrink', 9), last = g.free('prank', 18); g.pick(a, mine, 'grow'); g.pick(b, theirs, 'shrink'); g.pick(c, last, 'prank');
  g.refuses(a, { kind: 'rattle', turn, slot: mine }, /for the hunt/); g.toHunt(); g.advance(500);
  assert.equal(g.secret(a)!.left, RATTLES); g.refuses(g.wearer, { kind: 'rattle', turn, slot: 0 }, /wearing the glasses/);
  g.refuses(a, { kind: 'rattle', turn, slot: theirs }, /somebody else/);
  // A dare: worth a point more if the change still survives.
  g.rattle(a, mine); assert.equal(g.secret(a)!.left, RATTLES - 1); assert.equal(g.secret(a)!.cool, TIME.rattleEvery); assert.deepEqual(g.secret(b)!.who, [[g.happened('rattle')[0].n, a]]);
  assert.deepEqual(g.happened('rattle')[0], { n: g.happened('rattle')[0].n, t: Math.round(g.now), k: 'rattle', s: mine });
  g.refuses(a, { kind: 'rattle', turn, slot: mine }, /Give it a second/); g.advance(TIME.rattleEvery + 50);
  // Bait: a wrong accusation of that thing within eight seconds pays the baiter double.
  const bait = g.free('prank'); g.rattle(a, bait); g.advance(2000); g.accuse(bait); assert.equal(g.happened('wrong')[0].by, a);
  g.refuses(b, { kind: 'rattle', turn, slot: bait }, /already know/); g.advance(TIME.rattleEvery);
  // Bait that goes stale pays nobody extra.
  const stale = g.free('prank', bait + 1); g.rattle(b, stale); g.advance(TIME.decoy + 500); g.accuse(stale); assert.equal(g.happened('wrong')[1].by, undefined);
  g.advance(TIME.lockout + 50); g.accuse(theirs); g.refuses(b, { kind: 'rattle', turn, slot: theirs }, /already know/);
  g.rattle(a, mine); g.advance(TIME.rattleEvery + 50); g.refuses(a, { kind: 'rattle', turn, slot: mine }, /out of rattles/);
  g.until(() => g.view().phase === 'recap'); const { reveal, roster } = g.view(), gain = (id: string) => reveal!.gains[roster.findIndex(person => person.id === id)];
  assert.equal(gain(a), 2 + 2 * PAY.dare + 2 * PAY.room + PAY.decoy, 'the grow survived with two dares, and the bait was taken'); assert.equal(gain(b), 2 * PAY.room); assert.equal(gain(c), 1 + 2 * PAY.room);
  assert.equal(reveal!.items.find(item => item.by === a)!.dares, 2);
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
  g.pick(a, g.free('flip'), 'flip'); g.wear(); g.until(() => g.view().phase === 'live'); g.pick(b, g.free('prank', 9), 'prank'); g.toHunt(); g.advance(2000);
  g.off(); g.until(() => g.view().phase === 'recap', 80000); const { reveal, scores } = g.view();
  assert.equal(reveal!.abandoned, true); assert(reveal!.gains.every(points => points === 0)); assert(scores.every(points => points === 0)); assert.equal(g.state.config.recapMs, 6000);
});

test('alone with the glasses: three computer meddlers choose, rattle and score, and the evening reaches its results', () => {
  const g = game({ phones: 0 }); assert.deepEqual(g.view().roster.map(seat => seat.bot), [false, true, true, true]); assert.equal(g.view().turns, 2); assert.equal(g.wearer, SPECS);
  for (let turn = 1; turn <= 2; turn++) {
    g.start(); g.toDark(); assert.equal(g.view().locked, 3, 'computer meddlers choose during the study'); g.toHunt(); assert.equal(differs(g.state.base, g.state.now).length >= 3, true);
    const change = g.state.changes[0]; g.advance(1500); g.accuse(change.a); g.until(() => g.view().phase === 'recap');
    assert(g.state.who.length >= 3, 'they rattle'); assert(g.view().reveal!.gains[0] >= kindValue(change.kind));
    g.until(() => g.view().phase !== 'recap');
  }
  assert.equal(g.view().phase, 'finale'); g.until(() => g.state.complete);
  const outcome = rules.outcome(g.state); assert.deepEqual(outcome.rows.map(row => row.playerId), [SPECS]); assert.deepEqual(outcome.winners, [SPECS]);
});

test('one phone: its owner wears the glasses and computer meddlers do the rest, even with them switched off', () => {
  const g = game({ phones: 1, settings: people }); assert.equal(g.wearer, 'p0'); assert.deepEqual(g.state.saboteurs, ['bot-1', 'bot-2', 'bot-3']);
  g.start(); g.toHunt(); assert.equal(g.secret('p0'), null);
});

test('eight phones: seven meddle at once, everyone wears the glasses once, and the scores add up', () => {
  const g = game({ phones: 8 }), worn: string[] = []; assert.equal(g.view().roster.length, 8); assert.equal(g.view().turns, 8);
  for (let turn = 1; turn <= 8; turn++) {
    worn.push(g.wearer); g.start(); assert.equal(g.meddlers.length, 7);
    g.meddlers.forEach((id, index) => { const kind: Kind = KINDS[index % 6]; g.pick(id, g.free(kind, index * 3), kind); });
    g.toHunt(); assert.equal(differs(g.state.base, g.state.now).length, 7); g.advance(500); g.accuse(g.state.changes[turn % 7].a);
    if (turn === 1) { g.until(() => g.view().phase === 'recap'); assert.equal(g.view().reveal!.items.length, 7); g.until(() => g.view().phase === 'handoff'); }
    else { g.until(() => g.view().phase === 'recap'); g.until(() => g.view().phase !== 'recap'); }
  }
  assert.equal(new Set(worn).size, 8); assert.equal(g.view().phase, 'finale');
  const outcome = rules.outcome(g.state); assert.equal(outcome.rows.length, 8); assert.deepEqual(outcome.rows.map(row => row.score), [...g.view().scores].sort((a, b) => b - a));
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
  assert.deepEqual(rules.validateSettings(undefined), { hunt: 45, laps: 1, bots: 'auto', tv: 'auto', xr: 'vr' });
  assert.throws(() => rules.validateSettings({ hunt: 50 }), /30, 45 or 60/); assert.throws(() => rules.validateSettings({ tv: 'yes' }), /TV/); assert.throws(() => rules.validateSettings({ extra: 1 }), /Invalid/);
  for (const bad of [null, {}, { kind: 'pick', turn: 1 }, { kind: 'pick', turn: 1, slot: 27, change: 0 }, { kind: 'pick', turn: 1, slot: 0, change: 7 }, { kind: 'accuse', turn: 1 }, { kind: 'accuse', turn: 1, slot: 1, other: 2 }, { kind: 'start', turn: 1, slot: 1 }, { kind: 'rattle', turn: 0, slot: 1 }, { kind: 'nope', turn: 1 }]) assert.throws(() => rules.parseAction(bad), /Invalid/);
  assert.throws(() => rules.parseInput([1, 2, 3])); assert.equal(rules.parseInput(null), null);
});
