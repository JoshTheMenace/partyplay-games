import assert from 'node:assert/strict';
import test from 'node:test';
import { manifest, MAX_PHONES } from '../src/manifest';
import { KINDS, PAY, TIME, clueText, deskOf, fitting, turnCount, worth } from '../src/model';
import { trueClues } from '../src/deck.server';
import { rules } from '../src/server';
import { SPECS, game } from './harness';

test('a full room gives each phone private advice and individual credit through a shared crew flag', () => {
  const g = game({ phones: MAX_PHONES, settings: { rotation: 'quick', rounds: 4, pace: 20 } });
  assert.equal(g.players.length, manifest.players.max);
  assert(g.players.slice(1).every(p => p.name.length === 16));
  rules.validateStart!(g.players, g.state.settings);
  assert.throws(() => rules.validateStart!([...g.players, { id: 'extra', name: 'Extra', color: '#000000' }], g.state.settings), new RegExp(String(MAX_PHONES)));
  g.start();
  const view = g.view(), cards = view.advisers;
  assert.equal(view.turns, 1); assert.equal(cards.length, 7); assert.equal(view.crew.length, MAX_PHONES);
  assert.equal(deskOf(view, g.wearer), -1); assert.equal(g.secret(g.wearer), null); assert.equal(g.secret(SPECS), null);
  const target = cards.findIndex((_, i) => g.state.advisers.some(a => a.desk === i && a.liar));
  assert.equal(new Set(g.liars.map(id => deskOf(view, id))).size, 2);
  for (let desk = 0; desk < cards.length; desk++) {
    const group = g.state.advisers.filter(a => a.desk === desk);
    assert(Math.abs(group.length - (MAX_PHONES - 1) / cards.length) < 1);
    for (const a of group) {
      const secret = g.secret(a.id)!;
      assert.equal(secret.liar, group[0].liar); assert.equal(deskOf(view, a.id), desk);
      assert.equal(!!secret.answer, a.liar); assert.equal(!!secret.bluff, a.liar);
      assert(Buffer.byteLength(JSON.stringify(secret)) < 400);
    }
  }
  let accepted = 0;
  for (let round = 0; round < 4; round++) {
    g.until(() => g.state.round === round); g.toAdvice();
    for (const [step, option] of g.rig.answer.entries()) {
      for (const a of g.state.advisers) {
        g.act(a.id, { kind: 'nudge', round, turn: g.turn, step, option, stamp: round === 3 && step === 1 }); accepted++;
      }
      const marked = g.view();
      assert.equal(marked.nudges.length, 7); assert(marked.nudges.every(n => n[1] === option));
      if (round === 3 && step === 1) { assert.equal(marked.stamps.length, 7); assert.equal(marked.rig!.options.length, 6); }
      g.hold(g.thing(option));
    }
  }
  assert.equal(accepted, (MAX_PHONES - 1) * 6);
  for (const a of g.state.advisers) g.act(a.id, { kind: 'predict', card: target, turn: g.turn });
  assert.equal(g.view().ballots, MAX_PHONES - 1);
  assert(g.view().evidence.every(mark => mark.length === 7 && mark.every(v => v === 1)));
  assert(g.view().scores.every(score => score === 0)); // Pre-reveal scores could expose a role.
  g.until(() => g.state.stage === 'accuse'); g.accuse(cards[target]);
  assert(g.view().reveal!.caught);
  assert.equal(g.score(g.wearer), 2 * (worth(1) + worth(2)) + PAY.catch);
  for (const a of g.state.advisers) {
    const credit = a.liar ? (a.desk === target ? 0 : PAY.escape) : 4 * PAY.help + 6 * PAY.believed + PAY.stamp;
    assert.equal(g.score(a.id), credit + PAY.predict);
  }
  g.until(() => g.state.turns.phase === 'done');
  const outcome = rules.outcome(g.state);
  assert.equal(outcome.rows.length, MAX_PHONES); assert(!outcome.rows.some(r => r.playerId === SPECS));
  assert(outcome.winners.length > 10); assert(g.helpers.every(id => outcome.winners.includes(id)));
});

test('a hard-earned stamp doubles the vote, then a second deed needs a fresh flag and rejects late packets', () => {
  const g = game({ phones: 32, settings: { rounds: 2 } }); g.start(); g.solve();
  g.until(() => g.state.round === 1); g.toAdvice();
  const [a, b, c] = g.state.advisers.filter(item => item.desk === 0), [first, second] = g.rig.answer;
  g.nudge(a.id, second); g.act(b.id, { kind: 'nudge', turn: g.turn, round: 1, stamp: true, option: first });
  const expected = g.rig.options.map((_, i) => i === first ? 2 : i === second ? 1 : 0);
  assert.deepEqual(g.secret(c.id)?.votes, expected); assert.equal(g.secret(c.id)?.voters, 2);
  assert(g.secret(g.state.advisers.find(item => item.desk === 1)!.id)!.votes!.every(count => !count));
  assert.deepEqual(g.view().nudges, [[0, first]]); assert.deepEqual(g.view().stamps, [0]);
  g.state.left = 3000; g.hold(g.thing(first));
  assert(g.view().left > TIME.retry - 500); assert.deepEqual(g.view().nudges, []);
  assert.equal(g.secret(b.id)!.stamped, true); assert.equal(g.secret(b.id)!.voters, 0);
  g.refuses(c.id, { kind: 'nudge', turn: g.turn, round: 1, option: second }, /Too late/);
  g.refuses(b.id, { kind: 'nudge', turn: g.turn, round: 1, option: second, step: 1, stamp: true }, /stamp/);
  g.refuses(b.id, { kind: 'nudge', turn: g.turn, round: 1, option: first, step: 1 }, /no such/);
  g.nudge(b.id, second); assert.equal(g.secret(b.id)!.nudge, second);
});

test('the scanner has one public, genuinely partial hint and is owned by the glasses', () => {
  const g = game({ phones: 5, settings: { rounds: 2 } });
  g.start(); g.solve(); g.until(() => g.state.round === 1); g.toAdvice();
  const [first, second] = g.rig.answer; g.hold(g.thing(first));
  const scan = { kind: 'scan', round: 1, step: 1, turn: g.turn };
  g.refuses(g.wearer, scan, /glasses/); g.refuses(g.helpers[0], scan, /glasses/);
  g.refuses(SPECS, { ...scan, step: 0 }, /step/);
  g.act(SPECS, scan); g.refuses(SPECS, scan, /One scan/);
  const clue = trueClues(g.rig, 1).find(c => clueText(c) === g.view().scan)!;
  assert(clue); assert.equal(g.view().scanner, false);
  const possible = fitting([clue], g.rig.options, 1).filter(o => o !== first);
  assert(possible.includes(second) && possible.length > 1 && possible.length < 4);
  assert.equal(g.secret(SPECS), null); assert.equal(g.secret(g.wearer), null);
});

test('predictions are private, scoped to the last result, locked on acceptance and paid only on a match', () => {
  const g = game({ phones: 4, settings: { rounds: 2 } });
  const [a, b] = g.helpers, predict = { kind: 'predict', turn: g.turn, card: 0 };
  g.start(); g.refuses(a, predict, /last/); g.play([false]); g.refuses(a, predict, /last/);
  g.until(() => g.state.round === 1); g.flunk();
  g.refuses(g.wearer, predict, /advisers/); g.refuses(a, { ...predict, card: 4 }, /card/);
  g.act(a, predict); g.refuses(a, { ...predict, card: 1 }, /locked/);
  const before = g.view();
  rules.onPresenceChange(g.state, a, false, g.now); rules.onPresenceChange(g.state, a, true, g.now);
  assert.deepEqual(g.view(), before); assert.equal(g.secret(a)?.prediction, 0);
  assert.equal(g.secret(b)?.prediction, -1); assert(!JSON.stringify(before).includes('prediction'));
  g.until(() => g.state.stage === 'accuse');
  g.refuses(b, predict, /closed/);
  g.wear(g.card(0), true); g.advance(400); assert.equal(g.view().grip?.[0], 0);
  g.refuses(b, predict, /closed/); assert.equal(g.view().ballots, 1);
  g.advance(500);
  assert.equal(g.score(a), PAY.predict); assert.equal(g.score(b), 0);
});

test('the final result waits for human predictions without slowing solo or an already committed crew', () => {
  for (const phones of [0, 4, MAX_PHONES]) {
    const g = game({ phones, settings: { rounds: 2 } });
    g.start(); g.solve(); g.until(() => g.state.round === 1); g.solve();
    if (phones) for (const a of g.state.advisers) if (a !== g.state.advisers[0])
      g.act(a.id, { kind: 'predict', card: 0, turn: g.turn });
    g.advance(TIME.good);
    if (phones) {
      assert.equal(g.view().stage, 'result');
      const last = g.state.advisers[0];
      assert.equal(g.secret(last.id)?.votes, undefined);
      if (phones === MAX_PHONES) g.act(last.id, { kind: 'predict', card: 0, turn: g.turn });
      else g.advance(TIME.predict - TIME.good);
      g.advance(80);
    }
    assert.equal(g.view().stage, 'accuse');
  }
});

test('rotation is bounded and rematches prioritise people still waiting, with new turn ids', () => {
  assert.deepEqual([0, 1, 2, 4, 8, 24, 32].map(n => turnCount(n, 'party')), [2, 2, 2, 4, 4, 4, 4]);
  const g = game({ phones: 9, settings: { rotation: 'quick', rounds: 2 } });
  const old = g.wearer;
  g.start(); g.play([true, true]); g.accuse(null); g.until(() => g.state.turns.phase === 'finale');
  g.act(old, { kind: 'again', turn: g.turn }); assert.notEqual(g.wearer, old);
  assert(g.view().scores.every(score => score === 0)); assert.equal(g.view().evidence.length, 0);
  g.refuses(old, { kind: 'predict', turn: 1, card: 0 }, /over/);
  const abandoned = game({ phones: 0, settings: { rotation: 'quick' } });
  rules.onPresenceChange(abandoned.state, SPECS, false, abandoned.now);
  abandoned.until(() => abandoned.state.complete, 76000);
  assert.equal(rules.outcome(abandoned.state).rows.length, 1);
});

test('Quick keeps moving after the second wearer passes or times out', () => {
  for (const timeout of [false, true]) {
    const g = game({ phones: 2, settings: { rotation: 'quick', rounds: 2, pace: 20 } }), first = g.wearer;
    g.start(); g.play([false, false]); g.accuse(g.liars[0]); g.until(() => g.view().phase === 'finale');
    g.act(first, { kind: 'again', turn: g.turn });
    assert.notEqual(g.wearer, first);
    const now = g.now + (timeout ? 60000 : 0);
    if (timeout) rules.tick(g.state, new Map(), 1 / 30, now);
    else g.act(g.wearer, { kind: 'skip', turn: g.turn });
    assert.equal(g.view().phase, 'finale');
    rules.applyAction(g.state, first, { kind: 'again', turn: g.turn }, now);
    assert.equal(g.wearer, first);
  }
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
    const g = game({ phones, settings: { rotation: 'quick' } });
    if (phones) rules.onPresenceChange(g.state, g.wearer, false, g.now);
    g.advance(61000); assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().left, 0);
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

test('a returning adviser can replace a temporary computer flag but keeps their own locked choice', () => {
  const g = game({ phones: 4, settings: { rounds: 2 } });
  g.start(); g.toAdvice();
  const id = g.liars[0], adviser = g.state.advisers.find(a => a.id === id)!;
  rules.onPresenceChange(g.state, id, false, g.now);
  assert(adviser.plan);
  g.advance(4000);
  assert(g.view().says.some(([desk]) => desk === adviser.desk));
  rules.onPresenceChange(g.state, id, true, g.now);
  assert.equal(g.secret(id)?.nudge, -1);
  const choice = g.wrong();
  g.act(id, { kind: 'nudge', turn: g.turn, round: 0, step: 0, option: choice, stamp: true });
  rules.onPresenceChange(g.state, id, false, g.now);
  rules.onPresenceChange(g.state, id, true, g.now);
  assert.equal(g.secret(id)?.nudge, choice);
  assert.equal(g.secret(id)?.stamped, true);
  g.refuses(id, { kind: 'nudge', turn: g.turn, round: 0, step: 0, option: g.rig.answer[0] }, /One flag/);
});

test('the recorder deal gives Leo a visible liar, two different disasters and one scanner-assisted success', () => {
  const g = game({ seed: 1708, phones: 4, settings: { pace: 20 } });
  assert.equal(g.wearer, 'p2'); assert.deepEqual(g.liars, ['p1']);
  assert.deepEqual(g.state.rigs.map(rig => KINDS[rig.kind]), ['levers', 'hives', 'plants']);
  g.start();
  for (let round = 0; round < 3; round++) {
    g.toAdvice();
    if (round === 1) g.act(SPECS, { kind: 'scan', round, turn: g.turn, step: 0 });
    for (const [step, target] of g.rig.answer.entries()) {
      const bluff = g.secret('p1')!.bluff!;
      const wrong = fitting(bluff, g.rig.options, step).find(i => !g.rig.answer.includes(i))!;
      assert(Number.isInteger(wrong));
      const tricked = !round || step > 0;
      for (const id of [...g.helpers, ...g.liars]) {
        const option = id === 'p1' && (round !== 2 || step) ? wrong : target;
        g.act(id, { kind: 'nudge', turn: g.turn, round, step, option, stamp: round === 1 });
      }
      g.hold(g.thing(tricked ? wrong : target));
    }
    assert.equal(g.view().result?.ok, round === 1);
    if (round < 2) g.until(() => g.state.stage !== 'result');
  }
  for (const id of [...g.helpers, ...g.liars]) g.act(id, { kind: 'predict', card: id === 'p1' ? 0 : 1, turn: g.turn });
  g.until(() => g.state.stage === 'accuse');
  g.accuse('p1');
  assert(g.view().reveal?.caught);
  assert.deepEqual(g.view().scores, [8, 6, 5, 8]);
});
