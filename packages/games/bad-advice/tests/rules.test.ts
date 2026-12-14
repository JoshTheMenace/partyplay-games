/** Bad Advice rules: the contraptions and clues, a turn from the first lever to the reveal, the sums, and every room size. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalize, sub, type Vec3 } from '../../../party-xr/src/pose';
import { planFor } from '../src/bot';
import { HOLD, KINDS, PAY, TIME, aimAt, cardTargets, optionTargets, clueFits, fitting, liarsFor, roundShapes, worth } from '../src/model';
import { dealClues, dealRig, lieAbout, trueClues } from '../src/deck.server';
import { rules } from '../src/server';
import { SPECS, game } from './harness';

const lcg = (seed: number) => { let state = seed >>> 0 || 1; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; };

test('settings have defaults and refuse anything else; messages are checked', () => {
  assert.deepEqual(rules.validateSettings(undefined), { pace: 30, rounds: 3, rotation: 'party', xr: 'vr' });
  assert.deepEqual(rules.validateSettings({ pace: 45, rounds: 4, rotation: 'tour', xr: 'ar' }), { pace: 45, rounds: 4, rotation: 'tour', xr: 'ar' });
  for (const bad of [{ pace: 10 }, { rounds: 5 }, { rotation: 'long' }, { xr: 'both' }, { liars: 2 }, [], 'fast']) assert.throws(() => rules.validateSettings(bad));
  assert.deepEqual(rules.parseAction({ kind: 'nudge', turn: 2, round: 1, option: 3 }), { kind: 'nudge', turn: 2, round: 1, option: 3 });
  for (const bad of [null, {}, { kind: 'start' }, { kind: 'start', turn: 0 }, { kind: 'start', turn: 1, option: 1 }, { kind: 'nudge', turn: 1, round: 0 }, { kind: 'nudge', turn: 1, round: 0, option: 6 }, { kind: 'nudge', turn: 1, round: 4, option: 0 }, { kind: 'win', turn: 1 }, { kind: 'nudge', turn: 1, round: 0, option: 1, liar: true }]) assert.throws(() => rules.parseAction(bad));
  assert.equal(rules.parseInput(null), null); assert.throws(() => rules.parseInput([1, 2, 3]));
  assert.deepEqual(roundShapes(2).map(shape => shape[0]), [4, 5]); assert.deepEqual(roundShapes(4).map(shape => shape[1]), [1, 1, 2, 2]);
});

test('the answer is independent of the visible row, even when only one piece shares both attributes', () => {
  const wins = new Set<number>(); let unique = 0;
  for (let seed = 1; seed <= 300; seed++) for (const [count, steps] of roundShapes(4)) {
    const random = lcg(seed * 7919 + count), rig = dealRig(seed % 4, count, steps, random), names = rig.options.map(option => option.join());
    assert.equal(new Set(names).size, count); assert.equal(rig.answer.length, steps); assert.equal(new Set(rig.answer).size, steps);
    for (const right of rig.answer) {
      wins.add(right);
      if (rig.options.every((option, i) => i === right || option[0] !== rig.options[right][0])) unique++;
    }
  }
  assert.equal(wins.size, 6); assert(unique > 200);
});

test('helpers hold true clues that are never enough alone; two of them together are; a lie is false and points somewhere', () => {
  for (let seed = 1; seed <= 300; seed++) for (const [count, steps] of roundShapes(4)) for (const helpers of [2, 3, 6]) {
    const random = lcg(seed * 104729 + count * 31 + helpers), rig = dealRig(0, count, steps, random), hands = dealClues(rig, helpers, random);
    assert.equal(hands.length, helpers);
    rig.answer.forEach((right, step) => {
      for (const hand of hands) {
        const mine = hand.filter(clue => clue.s === step); assert.equal(mine.length, 1, 'one clue a step');
        assert(clueFits(mine[0], rig.options, right), 'a helper is never told something false'); assert(fitting(hand, rig.options, step).filter(i => !rig.answer.slice(0, step).includes(i)).length > 1, 'a clue stays partial after the previous target is removed');
      }
      assert.deepEqual(fitting(hands.flat(), rig.options, step), [right], 'the helpers together can');
      assert(hands.some((a, i) => hands.some((b, j) => j > i && fitting([...a, ...b], rig.options, step).length === 1)), 'and two of them are enough');
      const lie = lieAbout(rig, step, random);
      assert(!rig.answer.includes(lie.decoy)); assert(!clueFits(lie.clue, rig.options, right), 'a lie is false'); assert(clueFits(lie.clue, rig.options, lie.decoy), 'and true of the decoy');
      assert(trueClues(rig, step).length >= 2);
    });
    // The computer advisers: an honest one points only where its clue allows; a lying one strikes on the last contraption.
    const honest = planFor(rig, hands[0], false, true, 30000, random), liar = planFor(rig, [], true, true, 30000, random);
    assert(honest.nudge === -1 || fitting(hands[0], rig.options, 0).includes(honest.nudge)); assert(honest.text.length > 3 && honest.text.length < 80);
    assert(!rig.answer.includes(liar.nudge) && liar.nudge >= 0); assert(liar.sayAt < liar.nudgeAt && liar.nudgeAt < 30000 * .7);
  }
});

test('a turn: three contraptions that get harder, then the accusation, then the reveal and its sums', () => {
  const g = game({ phones: 4 }), wearer = g.wearer, [liar] = g.liars, [h1, h2] = g.helpers, before = g.view();
  assert.equal(before.phase, 'handoff'); assert.equal(before.rig, null); assert.equal(before.advisers.length, 3); assert(!before.advisers.includes(wearer)); assert.equal(g.liars.length, 1);
  g.refuses(h1, { kind: 'start', turn: 1 }, /wears the glasses/); g.refuses(wearer, { kind: 'start', turn: 1 }, /glasses on/); g.refuses(wearer, { kind: 'start', turn: 2 }, /over/);
  g.start();
  let view = g.view(); assert.equal(view.stage, 'intro'); assert.deepEqual([view.round, view.rounds, view.rig!.options.length, view.rig!.steps], [0, 3, 3, 1]);
  // The first contraption: a helper points at the right thing, the liar at a wrong one, and the wearer believes the helper.
  const right0 = g.rig.answer[0]; g.nudge(h1, right0); g.nudge(liar, g.wrong());
  g.solve(); view = g.view(); assert.deepEqual(view.result, { ok: true, chosen: right0, answer: [right0], why: 'done' }); assert.deepEqual(view.tally, [1]);
  g.until(() => g.state.round === 1); assert.equal(g.view().rig!.options.length, 4); assert.deepEqual(g.view().nudges, [], 'a new contraption, new nudges');
  // The second: the wearer does the wrong thing the liar pointed at.
  const decoy = g.wrong(); g.nudge(liar, decoy); g.nudge(h2, g.rig.answer[0]);
  g.flunk(); view = g.view(); assert.deepEqual(view.result, { ok: false, chosen: decoy, answer: g.rig.answer, why: 'wrong' }); assert.deepEqual(view.tally, [1, 0]);
  g.until(() => g.state.round === 2); assert.deepEqual([g.view().rig!.options.length, g.view().rig!.steps], [5, 2]);
  // The third takes two deeds in order.
  g.toAdvice(); g.hold(g.thing(g.rig.answer[0])); assert.deepEqual(g.view().done, [g.rig.answer[0]]); assert.equal(g.view().stage, 'advice');
  g.hold(g.thing(g.rig.answer[1])); assert.equal(g.view().result!.ok, true);
  g.until(() => g.state.stage === 'accuse'); view = g.view(); assert.equal(view.rig, null); assert.equal(view.total, TIME.accuse); assert.equal(view.reveal, undefined);
  assert.deepEqual(view.scores, [0, 0, 0, 0], 'nothing is paid until the reveal');
  g.accuse(liar); view = g.view(); const seat = (id: string) => view.roster.findIndex(item => item.id === id);
  assert.deepEqual(view.reveal, { liars: [liar], accused: liar, caught: true, rounds: [1, 0, 1], gains: view.reveal!.gains });
  assert.equal(view.reveal!.gains[seat(wearer)], worth(1) + worth(2) + PAY.catch); assert.equal(view.reveal!.gains[seat(h1)], 2 * PAY.help + PAY.believed, 'paid for each one that worked, and for the nudge that was believed');
  assert.equal(view.reveal!.gains[seat(h2)], 2 * PAY.help + PAY.believed, 'a helper earns credit for a right flag even on a failed job'); assert.equal(view.reveal!.gains[seat(liar)], PAY.spoiled + PAY.fooled, 'caught: no escape bonus');
  assert.deepEqual(view.scores, view.reveal!.gains); assert.equal(g.secret(liar), null);
  // The next wearer is someone else, with a fresh deal.
  g.until(() => g.view().turn === 2); assert.notEqual(g.wearer, wearer); assert.equal(g.view().phase, 'handoff'); assert.deepEqual(g.view().tally, []);
});

test('a deed takes a held pinch: a short one springs back, a pull is quicker, and the pinch that started the turn does nothing', () => {
  const g = game({ phones: 4 }); g.wear(); g.until(() => g.state.turns.phase === 'ready');
  // The starting pinch is still held when the advice begins, pointing straight at a thing: it must be let go first.
  g.wear(null, true); g.until(() => g.state.turns.phase === 'live'); g.toAdvice(); const wrong = g.wrong(), at = g.thing(wrong);
  g.wear(at, true); g.advance(1500); assert.equal(g.view().grip, null); assert.equal(g.state.stage, 'advice');
  g.wear(at); g.advance(100); g.wear(at, true); g.advance(500); let grip = g.view().grip!; assert.equal(grip[0], wrong); assert(grip[1] > 40 && grip[1] < 60, 'half way');
  // Let go: it creaks back, and the room has seen it.
  g.wear(at); g.advance(200); grip = g.view().grip!; assert(grip[1] < 25); g.advance(300); assert.equal(g.view().grip, null); assert.equal(g.state.stage, 'advice');
  // Pointing at nothing takes hold of nothing.
  g.wear([0, 2.6, -1], true); g.advance(1500); assert.equal(g.view().grip, null); g.wear(); g.advance(100);
  // A grip is kept while the pinch is, wherever the hand goes: looking away mid-deed still does it.
  g.wear(at, true); g.advance(300); g.wear([1, 1.2, .2], true); g.advance(HOLD.ms - 200); assert.equal(g.view().result?.chosen, wrong);
  // Levers come down and bottles go up: pulling the pinching hand that way does the deed in a third of the time. Any other way does nothing.
  for (const [kind, drop] of [[0, .25], [2, -.25]] as const) {
    const pull = game({ phones: 4 }); pull.start(); pull.state.rigs[0].kind = kind; pull.toAdvice(); const thing = pull.thing(pull.rig.answer[0]);
    pull.wear(thing); pull.advance(100); pull.wear(thing, true); pull.advance(100); pull.wear(thing, true, -drop); pull.advance(400); assert.equal(pull.state.stage, 'advice', 'the wrong way');
    pull.wear(thing, true, drop); pull.advance(HOLD.quick); assert.equal(pull.view().result?.ok, true);
  }
});

test('a two-step contraption fails on the first wrong deed, and the clock running out is a fail too', () => {
  const g = game({ phones: 4, settings: { rounds: 4, pace: 20 } }); g.start(); g.play([true, true]);
  // Third: the second thing first is wrong, though it is one of the right things.
  g.until(() => g.state.round === 2); g.toAdvice(); g.hold(g.thing(g.rig.answer[1])); assert.deepEqual(g.view().result, { ok: false, chosen: g.rig.answer[1], answer: g.rig.answer, why: 'wrong' });
  // Fourth: one right deed, then nothing.
  g.until(() => g.state.round === 3); g.toAdvice(); assert.equal(g.view().left, 20000); g.hold(g.thing(g.rig.answer[0])); assert.equal(g.view().done.length, 1);
  g.wear(g.thing(g.rig.answer[0]), true); g.advance(1500); assert.equal(g.view().grip, null, 'a thing already done cannot be done again'); g.wear();
  g.until(() => g.state.stage === 'result'); assert.deepEqual(g.view().result, { ok: false, chosen: -1, answer: g.rig.answer, why: 'time' }); assert.deepEqual(g.view().tally, [1, 1, 0, 0]);
  // Nobody is accused: the liar gets away with it.
  g.until(() => g.state.stage === 'accuse'); const [liar] = g.liars, score = g.score(liar); g.accuse(null);
  const reveal = g.view().reveal!; assert.equal(reveal.accused, null); assert.equal(reveal.caught, false); assert.equal(g.score(liar) - score, 2 * PAY.spoiled + PAY.escape); assert.equal(g.score(g.wearer), 2 * worth(1));
});

test('accusing an honest adviser lets the liar escape', () => {
  const g = game({ phones: 4, settings: { rounds: 2 } }); g.start(); g.play([true, true]); const [liar] = g.liars, [helper] = g.helpers;
  // Half a hold on one card, then a full one on another: only the full one counts.
  g.wear(g.card(0), true); g.advance(400); assert.equal(g.view().grip![0], 0); g.wear(); g.advance(600); assert.equal(g.view().grip, null);
  g.accuse(helper); const reveal = g.view().reveal!;
  assert.deepEqual([reveal.accused, reveal.caught, reveal.liars], [helper, false, [liar]]); assert.equal(g.score(liar), PAY.escape); assert.equal(g.score(g.wearer), worth(1) + worth(2)); assert.equal(g.score(helper), 2 * PAY.help);
});

test('a nudge is one silent point a contraption: public, final, and not for whoever wears the glasses', () => {
  const g = game({ phones: 4 }), wearer = g.wearer, [a, b] = g.view().advisers;
  g.refuses(a, { kind: 'nudge', turn: 1, round: 0, option: 0 }, /Too late/); g.start();
  g.nudge(a, 2); assert.deepEqual(g.view().nudges, [[0, 2]]); assert.equal(g.secret(a)!.nudge, 2);
  g.refuses(a, { kind: 'nudge', turn: 1, round: 0, option: 1 }, /used it/); g.refuses(wearer, { kind: 'nudge', turn: 1, round: 0, option: 1 }, /wearing the glasses/); g.refuses(SPECS, { kind: 'nudge', turn: 1, round: 0, option: 1 }, /wearing the glasses/);
  g.refuses(b, { kind: 'nudge', turn: 1, round: 0, option: 3 }, /no such thing/); g.refuses(b, { kind: 'nudge', turn: 1, round: 1, option: 0 }, /Too late/); g.refuses('stranger', { kind: 'nudge', turn: 1, round: 0, option: 0 }, /Only players/);
  g.toAdvice(); g.nudge(b, 2); assert.deepEqual(g.view().nudges, [[0, 2], [1, 2]]);
  g.solve(); g.refuses(g.view().advisers[2], { kind: 'nudge', turn: 1, round: 0, option: 0 }, /Too late/);
  g.until(() => g.state.round === 1); assert.equal(g.secret(a)!.nudge, -1); g.nudge(a, 3);
});

test('who lies: one in a small room, two in a big one, never nobody, and the part goes round', () => {
  assert.deepEqual([3, 4, 5, 6, 7].map(liarsFor), [1, 1, 2, 2, 2]);
  for (const [phones, liars] of [[4, 1], [5, 1], [6, 2], [8, 2]] as const) { const g = game({ phones }); assert.equal(g.view().advisers.length, phones - 1); assert.equal(g.liars.length, liars); }
  // Eight turns round four people: by the end everyone has lied twice.
  const g = game({ phones: 4, settings: { rounds: 2, pace: 20, rotation: 'tour' } }), lied = new Map<string, number>();
  for (let turn = 1; turn <= 8; turn++) {
    g.until(() => g.view().turn === turn); assert.equal(g.liars.length, 1); assert(!g.liars.includes(g.wearer)); lied.set(g.liars[0], (lied.get(g.liars[0]) ?? 0) + 1);
    g.start(); g.play([true, false]); g.accuse(null);
  }
  assert.deepEqual([...lied.values()].sort(), [2, 2, 2, 2]);
});

test('small rooms: computer advisers make the number up to three, speak in public and point; one person alone plays two turns', () => {
  for (const [phones, bots, turns] of [[0, 3, 2], [1, 3, 2], [2, 2, 2], [3, 1, 3], [4, 0, 4], [8, 0, 4]] as const) {
    const g = game({ phones }), view = g.view();
    assert.equal(view.roster.filter(seat => seat.bot).length, bots); assert.equal(view.turns, turns); assert.equal(view.advisers.length, Math.max(3, phones - 1)); assert.equal(view.roster.length, Math.max(1, phones) + bots);
  }
  const g = game({ phones: 0, seed: 11 }); assert.equal(g.wearer, SPECS); assert.equal(g.view().roster[0].id, SPECS);
  g.start(); g.toAdvice(); g.wear(); g.advance(20000);
  const view = g.view(), bots = view.roster.filter(seat => seat.bot).length; assert.equal(view.says.length, bots, 'every computer adviser has spoken'); assert(view.says.every(([adviser, text]) => view.roster.find(seat => seat.id === view.advisers[adviser])!.bot && text.length > 3));
  assert(view.nudges.every(([, option]) => option < view.rig!.options.length));
  // Play the evening out: two turns, and the person on the glasses is the only one ranked.
  g.solve(); g.until(() => g.state.stage === 'intro'); g.play([false, true]); g.accuse(g.liars[0]); assert.equal(g.view().reveal!.caught, true); assert.equal(g.score(SPECS), worth(1) + worth(2) + PAY.catch);
  g.until(() => g.view().turn === 2); g.start(); g.play([true, true, true]); g.accuse(null); g.until(() => g.view().phase === 'finale');
  assert.deepEqual(rules.outcome(g.state).rows.map(row => row.playerId), [SPECS]);
  // A lying computer adviser always strikes on the last contraption: it says something false and points at a wrong thing.
  const solo = game({ phones: 1, seed: 5 }); solo.start(); solo.play([true, true]); solo.toAdvice(); solo.wear(); solo.advance(20000);
  const liar = solo.state.advisers.findIndex(adviser => adviser.liar), pointed = solo.view().nudges.find(([adviser]) => adviser === liar)!; assert(pointed && !solo.rig.answer.includes(pointed[1]));
});

test('the glasses come off: every clock waits; left off too long, the turn is abandoned and pays nothing', () => {
  const g = game({ phones: 4 }); g.start(); g.toAdvice(); g.wear(); g.advance(3000); const left = g.view().left;
  g.off(); g.advance(5000); assert.equal(g.view().phase, 'paused'); assert.equal(g.view().pose, null); assert.equal(g.view().left, left, 'not a millisecond lost'); assert.notEqual(g.secret(g.liars[0]), null);
  g.wear(); g.until(() => g.view().phase === 'live'); g.advance(1000); assert(left - g.view().left > 0 && left - g.view().left <= 1100);
  g.solve(); g.off(); g.until(() => g.view().phase === 'recap', 70000);
  const reveal = g.view().reveal!; assert.equal(reveal.abandoned, true); assert.deepEqual(reveal.gains, [0, 0, 0, 0]); assert.deepEqual(g.view().scores, [0, 0, 0, 0]); assert.deepEqual(reveal.liars, g.liars);
});

test('the evening: everyone wears the glasses once, people who pass are skipped, the finale, Play again, and a result for the platform', () => {
  const g = game({ phones: 4, settings: { rounds: 2, pace: 20 } }), worn: string[] = [];
  for (let turn = 1; turn <= 3; turn++) { g.until(() => g.view().turn === turn); worn.push(g.wearer); g.start(); g.play([true, turn % 2 === 0]); g.accuse(turn === 2 ? g.liars[0] : null); }
  // The fourth passes: from their own phone at once, from anyone else's after twelve seconds.
  g.until(() => g.view().turn === 4); worn.push(g.wearer); assert.equal(new Set(worn).size, 4);
  g.refuses(worn[0], { kind: 'skip', turn: 4 }, /Give them a moment/); g.refuses(worn[0], { kind: 'again', turn: 4 }, /not over/); g.act(g.wearer, { kind: 'skip', turn: 4 });
  let view = g.view(); assert.equal(view.phase, 'finale'); assert.equal(view.wearer, null); assert(view.scores.some(score => score > 0));
  const outcome = rules.outcome(g.state), best = Math.max(...view.scores); assert.equal(outcome.complete, false); assert.equal(outcome.rows.length, 4); assert.deepEqual(outcome.winners.sort(), view.roster.filter((_, seat) => view.scores[seat] === best).map(seat => seat.id).sort());
  assert.deepEqual(outcome.rows.map(row => row.rank), outcome.rows.map(row => 1 + outcome.rows.filter(other => (other.score ?? 0) > (row.score ?? 0)).length));
  // Play again: same room, new order, scores wiped.
  g.act(worn[1], { kind: 'again', turn: 4 }); view = g.view(); assert.equal(view.phase, 'handoff'); assert.equal(view.turn, 5); assert.deepEqual(view.scores, [0, 0, 0, 0]); assert.equal(view.index, 0);
  g.start(); g.play([true, true]); g.accuse(null); g.off(); g.until(() => g.view().turn === 6);
  // Anyone may move a no-show on after twelve seconds; passing all the way leads to the finale, which ends on its own.
  g.advance(12100); for (let turn = 6; turn <= 8; turn++) { g.act(worn[0] === g.wearer ? worn[1] : worn[0], { kind: 'skip', turn }); if (turn < 8) g.advance(12100); }
  assert.equal(g.view().phase, 'finale'); g.until(() => g.view().phase === 'done', 30000); assert.equal(rules.outcome(g.state).complete, true);
});

test('a seated or standing wearer can point to any numbered plate, part or accusation card without hitting a neighbour', () => {
  for (const origin of [[0, 1.6, 0], [.18, 1.36, -.22], [-.18, 1.36, -.22]] as Vec3[]) {
    const ray = (point: Vec3) => ({ ray: { o: origin, d: normalize(sub(point, origin)) }, select: true });
    for (const kind of KINDS) for (const count of [3, 4, 5, 6]) {
      const targets = optionTargets(kind, count);
      targets.forEach((target, i) => {
        for (const point of [target.p, target.plate!]) assert.equal(aimAt(ray(point), targets), i, `${kind} #${i + 1} of ${count}`);
        assert.equal(aimAt(ray(target.p), targets, n => n !== i), -1, 'a completed piece must not trigger its neighbour');
      });
      assert.equal(aimAt(ray([-.6, 1.94, -1.23]), targets), -1, 'scanner aim stays outside the parts');
    }
    for (let count = 3; count <= 7; count++) {
      const cards = cardTargets(count);
      cards.forEach((target, i) => assert.equal(aimAt(ray(target.p), cards), i));
    }
  }
});
