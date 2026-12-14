import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Phone, clearSentDraft } from '../src/phone';
import { rules } from '../src/server';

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
  for (const id of state.cycle) rules.applyAction(state, id, { kind: 'sit', on: true }, ctx.nowMs);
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
