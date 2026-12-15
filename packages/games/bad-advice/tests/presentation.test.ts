/** Server rendering catches controller state errors and premature disclosure. Screenshots remain a separate check. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_PHONES } from '../src/manifest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Results, TvHud } from '../src/hud';
import { rules } from '../src/server';
import { SKIP_MS, optionName } from '../src/model';
import { Phone } from '../src/phone';
import { SPECS, game, type Game } from './harness';

const phone = (g: Game, playerId: string) => renderToStaticMarkup(createElement(Phone, {
  roomId: 'room', roundId: 'round', playerId, viewRole: 'controller', isHost: false,
  publicView: g.view(), privateView: g.secret(playerId), serverNowMs: () => g.now,
  setInput() {}, assetsReady() {}, sendAction: async () => ({ accepted: true }),
}));
const tv = (g: Game) => renderToStaticMarkup(createElement(TvHud, { view: g.view(), serverNowMs: () => g.now }));

test('the TV names the glasses player while it waits for them, and no phone is offered the turn', () => {
  assert.match(tv(game({ phones: 0 })), /Waiting for the glasses/);
  const g = game({ phones: 2 });
  assert.match(tv(g), /Glasses, glasses on!/); assert.match(tv(g), /Waiting for the glasses/);
  for (const seat of g.state.roster) assert.doesNotMatch(phone(g, seat.id), /Start my turn|Skip|Your turn/);
  assert.match(phone(g, 'p0'), /Glasses has the glasses/);
  // Left off for a minute: the phones, and only the phones, can move the room on. Back on a head, the offer goes.
  g.advance(SKIP_MS + 100); assert.match(phone(g, 'p0'), /Skip this turn/); assert.doesNotMatch(tv(g), /Skip this turn/);
  g.wear(); g.until(() => g.view().phase === 'ready'); assert.doesNotMatch(phone(g, 'p0'), /Skip/);
  assert.match(tv(g), /Pinch or wait 30s/);
});
const results = (g: Game, playerId: string | null) => renderToStaticMarkup(createElement(Results, {
  outcome: rules.outcome(g.state), publicView: g.view(), playerId, isHost: playerId === null,
}));
const role = /Liar · try this bluff|Helper · say this clue|Truth is #/;

test('all seats render private advice, the two-step bench, seven prediction choices and maximum-length standings', () => {
  const g = game({ phones: MAX_PHONES, settings: { length: 'quick', rounds: 4 } });
  const a = g.helpers[0], b = g.liars[0];
  assert.equal(g.wearer, SPECS); assert.match(tv(g), /glasses on!/);
  g.start(); g.play([true, true, true]); g.until(() => g.state.stage === 'intro'); g.toAdvice();
  for (const seat of g.state.roster) {
    const html = phone(g, seat.id);
    if (seat.id === g.wearer) assert.doesNotMatch(html, role);
    else {
      assert.match(html, g.liars.includes(seat.id) ? /Liar · try this bluff/ : /Helper · say this clue/);
      assert.match(html, /Stamp ×2/); assert.match(html, /Pick 1\/2/);
      for (const [i, opt] of g.rig.options.entries()) assert(html.includes(`#${i + 1} ${optionName(opt)}`));
    }
  }
  assert.doesNotMatch(tv(g), role);
  g.nudge(a, g.rig.answer[0]); assert.match(phone(g, a), /Flag on #/); assert.match(phone(g, a), /1\/[89] voted/);
  g.hold(g.thing(g.rig.answer[0])); assert.match(phone(g, a), /Pick 2\/2/);
  g.hold(g.thing(g.rig.answer[1]));
  assert.equal(phone(g, b).match(/data-card=/g)?.length, 7);
  assert.match(tv(g), /Predict the accusation/);
  g.act(b, { kind: 'predict', card: 1, turn: g.turn }); assert.match(phone(g, b), /Locked/);
  g.until(() => g.state.stage === 'accuse'); assert.doesNotMatch(tv(g), role);
  assert.match(phone(g, b), /Locked/); assert.match(phone(g, a), /No prediction/);
  assert.doesNotMatch(phone(g, a), /data-card=/); assert.match(phone(g, a), /Predictions closed/);
  g.accuse(g.state.cards[1]); g.until(() => tv(g).includes('ba-sums'));
  const recap = g.view();
  for (const id of [a, b]) {
    const gain = recap.reveal!.gains[recap.roster.findIndex(seat => seat.id === id)];
    assert.ok(phone(g, id).includes(`<h1>You earned +${gain}</h1>`));
  }
  assert.equal(tv(g).match(/data-me=/g)?.length, MAX_PHONES + 1);
  assert.match(tv(g), /data-many="true"/); assert.match(tv(g), /data-columns="3"/);
  g.until(() => g.state.turns.phase === 'finale');
  for (const seat of g.state.roster) assert(tv(g).includes(seat.name));
  assert.match(phone(g, b), /Play again/); assert.match(phone(g, a), new RegExp(`Rank .* of ${MAX_PHONES + 1}`));
});

test('a live flag stays visible and the private payout adds up across picks without giving away another player’s role', () => {
  const g = game({ phones: 6, settings: { rounds: 2 } });
  const a = g.helpers[0], b = g.liars[0];
  g.start(); g.toAdvice();
  g.act(b, { kind: 'nudge', turn: g.turn, round: 0, option: g.wrong(), stamp: true });
  assert.doesNotMatch(phone(g, b), /No flags/); assert.equal(g.secret(b)?.payout, undefined);
  g.flunk();
  assert.deepEqual(g.secret(b)?.payout, { flags: 2, stamp: 1, machine: 1 });
  assert.deepEqual(g.secret(a)?.payout, { flags: 0, stamp: 0, machine: 0 });
  assert.match(phone(g, b), /Points this machine/); assert.doesNotMatch(tv(g), /Points this machine/);
  assert.equal(g.secret(b)?.earned, 4); assert.equal(g.secret(g.wearer), null);
  g.toAdvice(); assert.equal(g.secret(b)?.payout, undefined);
  const [first, next] = g.rig.answer;
  g.nudge(a, first); g.hold(g.thing(first));
  g.act(a, { kind: 'nudge', turn: g.turn, round: 1, step: 1, option: next, stamp: true });
  g.hold(g.thing(next));
  assert.deepEqual(g.secret(a)?.payout, { flags: 2, stamp: 1, machine: 1 });
  assert.deepEqual(g.secret(b)?.payout, { flags: 0, stamp: 0, machine: 0 });
  assert.equal(g.secret(a)?.earned, 4); assert.equal(g.secret(b)?.earned, 4);
  assert.equal('payout' in g.view(), false);
});

test('platform results preserve all long names and ties, with private placement on phones', () => {
  for (const count of [2, 12, 32, MAX_PHONES]) {
    const g = game({ phones: count });
    const people = g.state.roster.filter(p => !p.bot), total = count + 1;
    assert.equal(people.length, total, 'the glasses player is on the board with the phones');
    people.forEach((p, index) => { p.score = index < 2 ? 110 : count - index; });
    const board = results(g, null), columns = Math.min(3, Math.ceil(total / 11));
    assert.match(board, /2 inventors share the win!/); assert.doesNotMatch(board, /Rank /);
    assert(board.includes(`data-columns="${columns}"`)); assert(board.includes(`--ba-rows:${Math.ceil(total / columns)}`));
    assert(board.includes(`data-many="${total > 33}"`)); assert.equal(board.match(/data-win="true"/g)?.length, 2);
    assert.equal(board.match(/data-me=/g)?.length, total);
    for (const p of people) assert(board.includes(`<span>${p.name}</span>`));
    const own = results(g, people.at(-1)!.id);
    assert(own.includes(`Rank ${total} of ${total}`)); assert.equal(own.match(/data-me="true"/g)?.length, 1);
  }
});

test('the glasses alone listen to three computers; one phone is an adviser beside two of them and predicts', () => {
  const g = game({ phones: 0, settings: { length: 'quick', rounds: 2 } });
  g.start(); g.toAdvice(); assert.match(tv(g), /Three robots/);
  g.solve(); g.until(() => g.state.round === 1); g.solve();
  assert.doesNotMatch(tv(g), /Predict the accusation/);
  const one = game({ phones: 1, settings: { length: 'quick', rounds: 2 } });
  assert.equal(one.wearer, SPECS); assert.deepEqual(one.view().advisers.map(id => !!one.state.roster.find(seat => seat.id === id)?.bot).sort(), [false, true, true]);
  one.start(); one.toAdvice(); assert.match(phone(one, 'p0'), role); assert.doesNotMatch(tv(one), /Three robots/);
  one.solve(); one.until(() => one.state.round === 1); one.solve();
  assert.match(tv(one), /Predict the accusation/);
});

test('solo never presents a phone prediction or a computer score as a real winner', () => {
  const g = game({ phones: 0, settings: { length: 'quick', rounds: 2 } });
  g.start(); g.play([false, false]); assert.doesNotMatch(tv(g), /predictions/);
  g.accuse(g.liars[0]); g.until(() => g.state.turns.phase === 'finale');
  assert.match(tv(g), /3 points/); assert.equal(tv(g).match(/data-me=/g)?.length, 1);
});
