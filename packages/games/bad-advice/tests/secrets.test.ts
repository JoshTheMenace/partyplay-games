/**
 * The information rule. Which thing is right and who is lying reach the advisers' phones and nothing else: not the
 * glasses, not the phone of whoever wears them, not the TV (which is sent the public view and no more, in AR and VR
 * alike). The right thing becomes public when its contraption is done; the liars when the turn is over.
 *
 * The strongest tests are the two "same to everyone" ones: two evenings that differ only in a secret (who lies, or which
 * thing is right) must send every screen but the advisers' phones byte-for-byte the same views, tick after tick.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { clueFits } from '../src/model';
import { rules } from '../src/server';
import { SPECS, game, type Game } from './harness';

/** Everything the TV, the glasses and the wearer's own phone are sent this tick, as text. */
const sent = (g: Game) => JSON.stringify([g.view(), g.secret(SPECS), g.secret(g.wearer)]);
/** Run two games in step and insist those screens cannot tell them apart. */
function together(a: Game, b: Game, ms: number, what: string) { for (let elapsed = 0; elapsed < ms; elapsed += 100) { a.advance(100); b.advance(100); assert.equal(sent(a), sent(b), `${what} (${elapsed} ms in)`); } }
const both = (a: Game, b: Game, run: (g: Game) => void, what: string) => { run(a); run(b); assert.equal(sent(a), sent(b), what); };

test('who lies never reaches the wearer or the TV: two evenings with a different liar look the same until the reveal', () => {
  const a = game({ phones: 5 }), b = game({ phones: 5 }), [x, y, z] = a.view().advisers, liar = a.liars[0], other = a.view().advisers.find(id => id !== liar)!;
  // The same deal, but in the second evening somebody else is the liar.
  for (const adviser of b.state.advisers) adviser.liar = adviser.id === other;
  assert.equal(sent(a), sent(b)); both(a, b, g => g.start(), 'the turn starts');
  assert.notEqual(JSON.stringify(a.secret(liar)), JSON.stringify(b.secret(liar)), 'the advisers themselves can tell'); assert.equal(a.secret(liar)!.liar, true); assert.equal(b.secret(liar)!.liar, false);
  // Everyone points at the same things in both; the wearer does the same deeds: one right, one wrong, one left undone.
  both(a, b, g => { g.nudge(x, 0); g.nudge(y, 1); g.nudge(z, 2); }, 'nudges'); together(a, b, 5000, 'advice');
  both(a, b, g => g.solve(), 'a right deed'); together(a, b, 6000, 'its result'); both(a, b, g => { g.nudge(y, g.wrong()); g.flunk(); }, 'a wrong deed'); together(a, b, 8000, 'its result');
  both(a, b, g => g.until(() => g.state.stage === 'accuse'), 'time ran out on the third'); together(a, b, 3000, 'the cards are up');
  // The wearer points at the same card: right in one evening, wrong in the other. Only now do the screens differ.
  a.accuse(liar); b.accuse(liar); assert.notEqual(sent(a), sent(b)); assert.equal(a.view().reveal!.caught, true); assert.equal(b.view().reveal!.caught, false); assert.deepEqual(b.view().reveal!.liars, [other]);
});

test('which thing is right never reaches the wearer or the TV: two evenings with a different answer look the same until the deed', () => {
  const a = game({ phones: 5 }), b = game({ phones: 5 }), right = a.state.rigs[0].answer[0], [x, y] = a.view().advisers;
  // The same bench, but in the second evening another thing is the right one.
  const swap = b.state.rigs[0].options.findIndex((_, option) => option !== right); b.state.rigs[0].answer = [swap];
  both(a, b, g => g.start(), 'the turn starts'); together(a, b, 4000, 'the contraption comes up');
  assert.notEqual(JSON.stringify(a.secret(a.liars[0])), JSON.stringify(b.secret(b.liars[0])), 'the liar is told which');
  both(a, b, g => { g.nudge(x, right); g.nudge(y, swap); }, 'nudges'); together(a, b, 6000, 'advice');
  // Half a pull on it looks the same too.
  both(a, b, g => { g.wear(g.thing(right), true); g.advance(600); g.wear(); }, 'a grip'); together(a, b, 1500, 'letting go');
  both(a, b, g => g.wear(g.thing(right), true), 'the pinch'); together(a, b, 900, 'holding');
  a.advance(300); b.advance(300); assert.notEqual(sent(a), sent(b)); assert.equal(a.view().result!.ok, true); assert.deepEqual(b.view().result, { ok: false, chosen: right, answer: [swap], why: 'wrong' });
});

test('the phones know their part: a helper a clue and no answer, a liar the answer, their partner and a plausible bluff', () => {
  const g = game({ phones: 7, settings: { rounds: 4 } }), wearer = g.wearer; assert.equal(g.liars.length, 2);
  for (const id of [...g.view().advisers, wearer, SPECS]) assert.equal(g.secret(id), null, 'nobody is told anything before the turn starts');
  g.start(); const [l1, l2] = g.liars, helpers = g.helpers;
  for (let round = 0; round < 4; round++) {
    g.until(() => g.state.round === round && g.state.stage === 'intro'); const rig = g.rig;
    for (const id of helpers) {
      const secret = g.secret(id)!; assert.deepEqual(Object.keys(secret).sort(), ['clues', 'earned', 'liar', 'nudge', 'prediction', 'stamped']); assert.equal(secret.liar, false);
      assert.equal(secret.clues.length, rig.answer.length); secret.clues.forEach((clue, step) => { assert.equal(clue.s, step); assert(clueFits(clue, rig.options, rig.answer[step])); });
    }
    const liar = g.secret(l1)!; assert.deepEqual(liar.answer, rig.answer); assert.deepEqual(liar.partners, [l2]); assert.deepEqual(liar.clues, []); assert.equal(liar.bluff!.length, rig.answer.length); liar.bluff!.forEach((c, i) => assert(!clueFits(c, rig.options, rig.answer[i])));
    assert.equal(g.secret(wearer), null); assert.equal(g.secret(SPECS), null); assert.equal(g.secret('stranger'), null);
    // Nothing public says which thing it is until the deed is done.
    g.toAdvice(); assert.equal(g.view().result, null); g.solve(); assert.deepEqual(g.view().result!.answer, rig.answer);
  }
  // The accusation: roles still hold (a liar knows its partner), the last answer is no longer anyone's secret.
  g.until(() => g.state.stage === 'accuse'); assert.deepEqual(g.secret(l1)!.partners, [l2]); assert.equal(g.secret(l1)!.answer, undefined); assert.deepEqual(g.secret(helpers[0])!.clues, []);
  const text = JSON.stringify(g.view()); for (const id of [l1, l2]) assert.equal(text.split(`"${id}"`).length, JSON.stringify(g.view().roster).split(`"${id}"`).length + 1, 'a liar is named in the roster and the adviser list like anyone else, and nowhere more');
  g.accuse(l2); for (const id of g.view().advisers) assert.equal(g.secret(id), null, 'once the turn is over the reveal is public');
  assert.deepEqual(g.view().reveal!.liars.sort(), [l1, l2].sort()); assert.equal(g.view().reveal!.caught, true);
});

test('the TV is sent the public view and nothing else: the game has no display view', () => {
  assert.equal(rules.displayView, undefined);
  // Opaque or see-through glasses make no difference to what anyone is sent.
  const sees = (mode: 'vr' | 'ar') => { const g = game({ phones: 5, mode, settings: { xr: mode } }); g.start(); g.toAdvice(); g.advance(2000); const view = g.view(); return JSON.stringify({ ...view, pose: null }); };
  assert.equal(sees('vr'), sees('ar'));
});
