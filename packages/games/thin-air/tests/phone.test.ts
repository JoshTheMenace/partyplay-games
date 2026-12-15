import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Phone, clearSentDraft } from '../src/phone';
import { packPose, restPose } from '../../../party-xr/src/index';
import { rules } from '../src/server';
import { FINALE } from '../src/show';
import { NUDGE_MS } from '../src/types';

test('a late acknowledgement clears the submitted draft and preserves newer typing', () => {
  const acknowledge = clearSentDraft('dancing cat');
  assert.equal(acknowledge('dancing cat'), '');
  assert.equal(acknowledge('dancing cat in boots'), 'dancing cat in boots');
});

test('a phone is never asked to wear, pass or start anything, and the finale restores my own hat draft', t => {
  const players = [{ id: 'hs', name: 'Mira', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } },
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
  const run = (ms: number, worn: boolean) => { for (let t = 0; t < ms; t += 100) { ctx.nowMs += 100; rules.tick(state, new Map([['hs', rules.parseInput({ pose: packPose({ ...restPose('standin'), worn }), tip: '', pen: null })]]), .1, ctx.nowMs); } };
  const act = (id: string, action: Record<string, unknown>) => rules.applyAction(state, id, rules.parseAction({ turn: state.turns.turn, ...action }), ctx.nowMs);
  // What a phone must never be told, whoever joined first: that the glasses, the turn or the start are theirs.
  const asks = /you(’|'|&#x27;)re (up|next)|your (turn|go)|put (on )?the glasses|pass|leave me out|surprise word|start (my|your)|skip (my|your)|draw!/i;
  const shows = (id: string, wanted: RegExp) => { const html = phone(id); assert.match(html, wanted); assert.doesNotMatch(html, asks); return html; };
  for (const id of ['p1', 'p2', 'p3']) assert.doesNotMatch(shows(id, /Mira is putting the glasses on/), /skip this drawing/);
  run(NUDGE_MS, false); shows('p1', /Glasses still off: skip this drawing/);
  run(1000, true); assert.doesNotMatch(shows('p1', /Mira is learning the pen/), /skip this drawing/);
  act('hs', { kind: 'taught' }); shows('p2', /Mira is choosing/);
  act('hs', { kind: 'pick', index: 0 }); for (const id of ['p1', 'p2', 'p3']) shows(id, /Drawing 1 of 4.*Mira draws.*Type a guess/);
  act('p1', { kind: 'guess', text: 'a wet sock' }); run(71000, true); shows('p2', /It was.*a wet sock/);
  // The glasses come off for good: the phones skip what is left, and the evening still ends with a Play again that works.
  run(11000 + NUDGE_MS, false); for (let turn = 2; turn <= 4; turn++) { shows('p3', new RegExp(`Drawing ${turn} of 4.*Mira is putting the glasses on.*skip this drawing`)); act('p3', { kind: 'skip' }); }
  const html = shows('p1', /Play again.*Mira draws again/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*><span>Play again/);
  assert.match(html, /value="dancing cat"/);
  assert.doesNotMatch(phone('p2'), /dancing cat/);
  assert.equal(phone('hs'), '', 'the glasses seat has no phone screen');
});

test('the phone follows the gallery and awards before showing team and personal scores', () => {
  const players = [{ id: 'hs', name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } },
    ...['Ada', 'Sam', 'Bo', 'May'].map(id => ({ id, name: id, color: '#28c6e7' }))];
  const ctx = { phase: 'playing' as const, nowMs: 1000 }, roomId = 'gallery', roundId = 'show', playerId = 'Ada';
  const state = rules.create({ roomId, roundId, players, seed: 2, nowMs: ctx.nowMs }, rules.validateSettings({ teams: true }));
  state.turns.phase = 'finale';
  // The artist is first on the roster; Ada is next.
  state.roster[1].score = 440;
  state.gallery = ['Parachute', 'Kite'].map(word => ({ word, by: 0, got: 1, of: 3, ink: ['0AAAAAA'] }));
  state.awards = [{ title: 'Sharpest eyes', to: 2, note: '2 right' }, { title: 'Lightning thumbs', to: 1, note: '3.2 seconds' }];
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
  state.roster[2].score = 440;
  assert.match(at(scores), /You share first!/);
});
