import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Phone, clearSentDraft } from '../src/phone';
import { rules } from '../src/server';
import { FINALE } from '../src/show';

test('a late acknowledgement clears the submitted draft and preserves newer typing', () => {
  const acknowledge = clearSentDraft('dancing cat');
  assert.equal(acknowledge('dancing cat'), '');
  assert.equal(acknowledge('dancing cat in boots'), 'dancing cat in boots');
});

test('the finale restores my own hat draft and lets me opt back into the glasses before playing again', t => {
  const players = [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } },
    ...['p1', 'p2', 'p3'].map(id => ({ id, name: id, color: '#28c6e7' }))];
  const ctx = { phase: 'playing' as const, nowMs: 1000 }, roomId = 'room', roundId = 'round';
  const state = rules.create({ roomId, roundId, players, seed: 2, nowMs: ctx.nowMs }, rules.validateSettings({}));
  Object.assign(globalThis, { sessionStorage: { getItem: (key: string) => key === 'thin-air:hat:round:p1' ? 'dancing cat' : null } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'sessionStorage'); });
  const phone = (playerId: string) => renderToStaticMarkup(createElement(Phone, {
    roomId, roundId, playerId, viewRole: 'controller', isHost: false,
    publicView: rules.publicView(state, ctx), privateView: rules.playerView(state, playerId, ctx),
    serverNowMs: () => ctx.nowMs, setInput() {}, assetsReady() {}, sendAction: async () => ({ accepted: true }),
  }));
  const roster = [...state.rotation.order]; // Sitting out advances the rotation.
  for (const id of roster) rules.applyAction(state, id, { kind: 'sit', on: true }, ctx.nowMs);
  const html = phone('p1');
  assert.match(html, /Leave me out of wearing the glasses/);
  assert.match(html, /<button[^>]*disabled[^>]*><span>Play again/);
  assert.match(html, /value="dancing cat"/);
  assert.doesNotMatch(phone('p2'), /dancing cat/);
  rules.applyAction(state, 'p1', { kind: 'sit', on: false }, ctx.nowMs);
  const ready = phone('p1');
  assert.match(ready, /Play again/);
  assert.doesNotMatch(ready, /<button[^>]*disabled[^>]*><span>Play again/);
});

test('the phone follows the gallery and awards before showing team and personal scores', () => {
  const players = [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } },
    ...['Ada', 'Sam', 'Bo', 'May'].map(id => ({ id, name: id, color: '#28c6e7' }))];
  const ctx = { phase: 'playing' as const, nowMs: 1000 }, roomId = 'gallery', roundId = 'show', playerId = 'Ada';
  const state = rules.create({ roomId, roundId, players, seed: 2, nowMs: ctx.nowMs }, rules.validateSettings({ teams: true }));
  state.turns.phase = 'finale';
  state.roster[0].score = 440;
  state.gallery = ['Parachute', 'Kite'].map((word, by) => ({ word, by, got: 1, of: 3, ink: ['0AAAAAA'] }));
  state.awards = [{ title: 'Sharpest eyes', to: 1, note: '2 right' }, { title: 'Lightning thumbs', to: 0, note: '3.2 seconds' }];
  const at = (since: number) => renderToStaticMarkup(createElement(Phone, {
    roomId, roundId, playerId, viewRole: 'controller', isHost: false,
    publicView: rules.publicView(state, ctx), privateView: rules.playerView(state, playerId, ctx),
    serverNowMs: () => ctx.nowMs + since, setInput() {}, assetsReady() {}, sendAction: async () => ({ accepted: true }),
  }));
  const awards = FINALE.intro + 2 * FINALE.item, scores = awards + 2 * FINALE.award + 2500;
  assert.match(at(0), /data-finale="intro".*Up next, tonight’s gallery.*Play again/);
  assert.doesNotMatch(at(0), /Parachute|Replay drawing|ta-book/);
  assert.match(at(FINALE.intro), /Next drawing.*Save art.*Play again/);
  assert.match(at(FINALE.intro + FINALE.item / 4), /data-finale="gallery".*Parachute.*Replay drawing"[^>]*value="50"/);
  assert.match(at(FINALE.intro + FINALE.item), /Kite/);
  assert.doesNotMatch(at(awards - 1), /Sharpest eyes|Lightning thumbs/);
  assert.match(at(awards), /data-finale="awards".*Sharpest eyes.*Sam/);
  assert.doesNotMatch(at(awards), /Lightning thumbs/);
  assert.match(at(awards + FINALE.award), /Lightning thumbs.*You.*Sharpest eyes/);
  for (const ms of [0, FINALE.intro, awards, scores - 1]) assert.doesNotMatch(at(ms), /ta-rank|ta-my-team|Your score and place|wins!|440/);
  assert.match(at(scores), /data-finale="scores".*ta-my-team.*Your score and place.*wins!.*Lightning thumbs.*ta-rank/);
  state.settings.teams = false;
  state.roster[1].score = 440;
  assert.match(at(scores), /You share first!/);
});
