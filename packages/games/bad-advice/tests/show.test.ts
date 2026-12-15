import assert from 'node:assert/strict';
import test from 'node:test';
import { manifest, MAX_PHONES } from '../src/manifest';
import { KINDS, PAY, TIME, clueText, deskOf, fitting, worth, SKIP_MS } from '../src/model';
import { trueClues } from '../src/deck.server';
import { rules } from '../src/server';
import { SPECS, game } from './harness';

test('a full room gives each phone private advice and individual credit through a shared crew flag', () => {
  const g = game({ phones: MAX_PHONES, settings: { length: 'quick', rounds: 4, pace: 20 } });
  assert.equal(g.players.length, manifest.players.max);
  assert(g.players.slice(1).every(p => p.name.length === 16));
  rules.validateStart!(g.players, g.state.settings);
  assert.throws(() => rules.validateStart!([...g.players, { id: 'extra', name: 'Extra', color: '#000000' }], g.state.settings), new RegExp(String(MAX_PHONES)));
  g.start();
  const view = g.view(), cards = view.advisers;
  assert.equal(view.turns, 1); assert.equal(cards.length, 7); assert.equal(view.crew.length, MAX_PHONES + 1);
  assert.equal(deskOf(view, g.wearer), -1); assert.equal(g.secret(g.wearer), null); assert.equal(g.secret(SPECS), null);
  const target = cards.findIndex((_, i) => g.state.advisers.some(a => a.desk === i && a.liar));
  assert.equal(new Set(g.liars.map(id => deskOf(view, id))).size, 2);
  for (let desk = 0; desk < cards.length; desk++) {
    const group = g.state.advisers.filter(a => a.desk === desk);
    assert(Math.abs(group.length - MAX_PHONES / cards.length) < 1);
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
  assert.equal(accepted, MAX_PHONES * 6);
  for (const a of g.state.advisers) g.act(a.id, { kind: 'predict', card: target, turn: g.turn });
  assert.equal(g.view().ballots, MAX_PHONES);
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
  assert.equal(outcome.rows.length, MAX_PHONES + 1); assert(outcome.rows.some(r => r.playerId === SPECS), 'the glasses player is ranked with the phones');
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
  g.refuses(g.helpers[0], scan, /glasses/);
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

test('a game is one, two or three turns for the same wearer; a rematch keeps them and gets new turn ids', () => {
  for (const [length, turns] of [['quick', 1], ['party', 2], ['tour', 3]] as const) for (const phones of [0, 4])
    assert.deepEqual(game({ phones, settings: { length } }).state.turns.order, Array(turns).fill(SPECS));
  const g = game({ phones: 9, settings: { length: 'quick', rounds: 2 } });
  g.start(); g.play([true, true]); g.accuse(null); g.until(() => g.state.turns.phase === 'finale');
  g.act('p3', { kind: 'again', turn: g.turn }); assert.equal(g.wearer, SPECS); assert.equal(g.turn, 2);
  assert(g.view().scores.every(score => score === 0)); assert.equal(g.view().evidence.length, 0);
  g.refuses('p3', { kind: 'predict', turn: 1, card: 0 }, /over/);
  const abandoned = game({ phones: 0, settings: { length: 'quick' } });
  rules.onPresenceChange(abandoned.state, SPECS, false, abandoned.now);
  abandoned.until(() => abandoned.state.complete, 76000);
  assert.equal(rules.outcome(abandoned.state).rows.length, 1);
});

test('setup waits for the glasses to go on, whatever the phones do', () => {
  for (const phones of [0, 1, 4]) {
    const g = game({ phones, settings: { length: 'quick' } });
    if (phones) rules.onPresenceChange(g.state, 'p0', false, g.now);
    g.advance(61000); assert.equal(g.view().phase, 'handoff'); assert.equal(g.view().left, 0);
    g.start(); assert.equal(g.view().phase, 'live');
  }
});

test('the wearer gets the full reading time, and no phone can start their turn or skip it while the glasses are on', () => {
  const g = game({ phones: 3 });
  g.wear(); g.until(() => g.view().phase === 'ready');
  rules.onPresenceChange(g.state, 'p0', false, g.now);
  g.refuses('p1', { kind: 'start', turn: 1 }, /wears the glasses/); g.refuses('p1', { kind: 'skip', turn: 1 }, /off for a minute/);
  g.advance(13000); assert.equal(g.wearer, SPECS); assert.equal(g.view().phase, 'ready');
  assert.equal(g.view().left, 0);
  g.advance(17200); assert.equal(g.wearer, SPECS); assert.equal(g.view().phase, 'live');
});

test('glasses left off for a minute: a phone can skip that turn, to the same wearer’s next one and then to the scores', () => {
  const g = game({ phones: 3 });
  g.advance(SKIP_MS - 500); g.refuses('p0', { kind: 'skip', turn: 1 }, /off for a minute/);
  g.advance(600); g.refuses(SPECS, { kind: 'skip', turn: 1 }, /off for a minute/);
  g.act('p0', { kind: 'skip', turn: 1 }); assert.deepEqual([g.view().turn, g.view().phase, g.view().wearer], [2, 'handoff', SPECS]);
  g.refuses('p1', { kind: 'skip', turn: 2 }, /off for a minute/);
  g.advance(SKIP_MS + 100); g.act('p1', { kind: 'skip', turn: 2 }); assert.equal(g.view().phase, 'finale'); assert.equal(g.view().wearer, null);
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

test('a fixed deal gives the wearer a visible liar, two different disasters and one scanner-assisted success', () => {
  const g = game({ seed: 230, phones: 3, settings: { pace: 20 } });
  assert.equal(g.wearer, SPECS); assert.deepEqual(g.liars, ['p1']);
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
  assert.deepEqual(g.view().scores, [5, 8, 6, 8]);
});
