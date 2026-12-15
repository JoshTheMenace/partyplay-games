import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_PHONES } from '../src/manifest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SOUNDS } from '../src/audio';
import { Scores, TvHud } from '../src/hud';
import { KINDS, PALETTE, PLACES, SLOTS, THINGS, TIME, slotOnRay, SKIP_MS } from '../src/model';
import { Phone } from '../src/phone';
import { RECIPE_IDS, releaseShapes, thingShape } from '../src/render/things';
import { rules } from '../src/server';
import { clueText } from '../src/show';
import { game, SPECS, type Game } from './harness';

test('all 53 models and eight paints produce bounded, finite, single-mesh geometry', t => {
  assert.deepEqual([...RECIPE_IDS].sort(), THINGS.map(thing => thing.id).sort());
  assert.equal(THINGS.length, 53);
  try {
    const counts = THINGS.map((thing, item) => {
      let triangles = 0;
      for (let color = 0; color < PALETTE.length; color++) {
        const { geometry, h, face } = thingShape(item, color), bounds = geometry.boundingBox!;
        assert(h > .065 && h <= thing.h + 1e-5, `${thing.id} ${h}`);
        assert(Math.abs(bounds.min.y) < 1e-5);
        assert(bounds.max.x <= .1001 && bounds.min.x >= -.1001 && bounds.max.z <= .1001 && bounds.min.z >= -.1001);
        assert(face.every(Number.isFinite));
        for (const attr of Object.values(geometry.attributes)) assert(attr.array.every(Number.isFinite), thing.id);
        assert.equal(geometry.groups.length, 0);
        triangles = geometry.attributes.position.count / 3;
        assert(triangles > 0);
      }
      return triangles;
    });
    const largest = counts.sort((a, b) => b - a).slice(0, SLOTS).reduce((a, b) => a + b);
    t.diagnostic(`${largest} triangles across the 27 most detailed pieces, before accessories and room`);
    assert(largest <= 73000);
  } finally { releaseShapes(); }
  for (const sound of [...KINDS, 'rattle', 'scan', 'seal', 'found', 'wrong']) assert.equal(typeof SOUNDS[sound], 'function');
});

test('each of the 27 targets can be selected from a head ray and either hand', () => {
  const g = game();
  for (const [index, place] of PLACES.entries()) for (const x of [0, -.2, .2]) {
    const o = [x, x ? 1.27 : 1.6, x ? -.28 : 0];
    const v = place.p.map((p, i) => p - o[i] + (i === 1 ? .11 : 0)), d = v.map(n => n / Math.hypot(...v));
    assert.equal(slotOnRay({ o, d }, g.state.base), index);
  }
});

const phone = (g: Game, playerId: string) => renderToStaticMarkup(createElement(Phone, {
  roomId: 'room', roundId: 'round', playerId, viewRole: 'controller', isHost: false,
  publicView: g.view(), privateView: g.secret(playerId), serverNowMs: () => g.now,
  setInput() {}, assetsReady() {}, sendAction: async () => ({ accepted: true }),
}));
const tv = (g: Game) => renderToStaticMarkup(createElement(TvHud, { view: g.view(), serverNowMs: () => g.now }));

test('the TV names the glasses player and distinguishes waiting, a headset that left and starting; no phone is offered the glasses', () => {
  assert.match(tv(game({ phones: 0 })), /Waiting for the glasses/);
  const g = game({ phones: 2 });
  assert.match(tv(g), /Glasses,<\/span> glasses on!/); assert.match(tv(g), /Turn 1 of 3/); assert.match(tv(g), /Waiting for the glasses/);
  for (const id of g.meddlers) { assert.match(phone(g, id), /Glasses<\/span> has the glasses/); assert.match(phone(g, id), /Turn 1 of 3/); assert.doesNotMatch(phone(g, id), /<button|You’re the detective|Skip|next/i); }
  rules.onPresenceChange(g.state, SPECS, false, g.now);
  assert.match(tv(g), /Glasses left the room\. Skipping this turn in 1:30/); assert.doesNotMatch(phone(g, g.meddlers[0]), /<button/);
  rules.onPresenceChange(g.state, SPECS, true, g.now);
  // Left off for a minute: the phones, and only the phones, can move the room on. Back on a head, the offer goes.
  g.advance(SKIP_MS + 100); assert.match(phone(g, g.meddlers[0]), /Skip this turn/); assert.doesNotMatch(tv(g), /Skip this turn/);
  g.wear(); g.until(() => g.view().phase === 'ready');
  assert.match(tv(g), /Pinch or wait 0:30/); assert.doesNotMatch(phone(g, g.meddlers[0]), /<button|Start my turn/);
  g.start(); g.until(() => g.view().phase === 'recap'); g.advance(60000);
  for (const html of [tv(g), ...g.meddlers.map(id => phone(g, id))]) assert.doesNotMatch(html, /Next up|wear the glasses next|Pass/);
});

test('64 maximum names render in the finale, crew controls remain private through the hunt', () => {
  const g = game({ phones: MAX_PHONES, name: 'G'.repeat(16), settings: { length: 'single', hunt: 30 } });
  g.start();
  for (const id of g.meddlers) {
    const hand = g.secret(id)!.slots;
    const html = phone(g, id);
    assert.equal((html.match(/data-slot=/g) ?? []).length, hand.length);
    assert.match(html, /Vote on a trick/);
    assert.equal(html.includes('so-tip'), hand.length === 5);
    assert.equal((html.match(/so-item-label/g) ?? []).length, hand.length);
    g.pick(id, hand[0], 'wings');
  }
  assert.equal(phone(g, SPECS), '');
  assert.doesNotMatch(tv(g), /crew|wings/i);
  g.toDark();
  const id = g.meddlers[0];
  assert.equal((phone(g, id).match(/data-forecast=/g) ?? []).length, 6);
  g.toHunt();
  assert.equal((phone(g, id).match(/data-slot=/g) ?? []).length, 9);
  assert.match(tv(g), /5 caught/);
  assert.equal(clueText(g.view()), '5 × Wings');
  g.stareAt(g.secret(id)!.slots[0]); g.advance(100);
  assert.match(phone(g, id), /They’re onto you!/);
  assert.doesNotMatch(tv(g), /They’re onto you!/);
  g.accuse(g.secret(id)!.slots[0]);
  assert.doesNotMatch(phone(g, id), /They’re onto you!/);
  assert.equal(clueText(g.view()), '4 × Wings');
  assert.doesNotMatch(tv(g), /data-slot|votes/);
  g.until(() => g.view().phase === 'recap');
  g.advance(3500);
  assert.match(tv(g), /gave the|took the wings/);
  const recap = g.view();
  for (const [players, columns, rows] of [[1, 1, 1], [7, 1, 7], [11, 1, 11], [12, 2, 6], [22, 2, 11], [23, 3, 8], [33, 3, 11], [34, 3, 12], [63, 3, 21], [64, 3, 22]]) {
    const roster = recap.roster.slice(0, players);
    const view = { ...recap, roster, scores: roster.map(() => 60), reveal: { ...recap.reveal!, gains: roster.map(() => 10) } };
    const sums = renderToStaticMarkup(createElement(Scores, { view }));
    assert(sums.includes(`data-columns="${columns}" data-large="${players > 33}"`));
    assert(sums.includes(`--so-rows:${rows}"`));
    for (const seat of roster) assert(sums.includes(`${seat.name}</span><em>+10</em><strong>60</strong>`));
  }
  g.until(() => g.view().phase === 'finale');
  for (const html of [tv(g), phone(g, id)]) {
    assert.equal((html.match(/data-win=/g) ?? []).length, MAX_PHONES + 1);
    assert.match(html, /data-columns="3" data-large="true"/);
    assert.match(html, /--so-rows:22/);
    for (const person of g.view().roster) assert(html.includes(person.name));
  }
  assert.match(phone(g, id), /You · #\d+ · \d+ points/);
  assert.doesNotMatch(tv(g), /You · #/);
  assert.match(phone(g, id), /Play again/);
});

test('phone rattles show the remaining cooldown, spent status and only available dares', () => {
  const g = game({ settings: { bots: 'off' } }), [a, b] = g.meddlers;
  g.start();
  const x = g.free('prank'); g.pick(a, x, 'prank');
  const y = g.free('prank'); g.pick(b, y, 'prank');
  g.toHunt();
  assert.match(phone(g, a), /Dare your own trick/);
  const bait = g.free('prank');
  g.rattle(a, bait); g.accuse(bait);
  assert.match(phone(g, a), /Next rattle · 5s/);
  assert.match(phone(g, a), /Bait \+3/);
  g.rattle(b, y);
  assert.doesNotMatch(phone(g, b), /Dare your own trick/);
  g.advance(TIME.rattleEvery + 50);
  g.rattle(b, g.free('prank', 0, [bait]));
  assert.match(phone(g, b), /Rattles spent/);
  assert.doesNotMatch(phone(g, b), /Next rattle/);
  g.accuse(x);
  assert.doesNotMatch(phone(g, a), /Dare your own trick/);
  g.accuse(y);
  assert.match(phone(g, a), /Hunt complete/);
});

test('small-room phone grid has three case tabs and nine illustrated controls', () => {
  const g = game({ phones: 2 });
  g.start();
  const html = phone(g, g.meddlers[0]);
  assert.equal((html.match(/data-bay=/g) ?? []).length, 3);
  assert.equal((html.match(/data-slot=/g) ?? []).length, 9);
  assert.equal((html.match(/role="img"/g) ?? []).length, 9);
  assert.match(html, /Pick an exhibit/);
});
