/**
 * The information rule. Until a change is found or the turn ends, the wearer's devices (the glasses, and the phone of
 * whoever wears them) are sent the cabinet as it now is and never which things changed or who changed them; a TV the wearer
 * can see is sent no more than that. These tests fail if a secret reaches any of them.
 *
 * The strongest are the two "same to the wearer" tests: two evenings that differ only in a secret (who made a change, or
 * which thing was changed) must send the wearer's devices byte-for-byte the same views, tick after tick.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { KINDS, THINGS, type Look } from '../src/model';
import { SPECS, game, type Game } from './harness';

const people = { bots: 'off' };
/** Everything the wearer's own devices are sent this tick, as text. */
const sent = (g: Game) => JSON.stringify([g.view(), g.secret(SPECS), g.secret(g.wearer)]);
/** Run two games in step and insist the wearer's devices cannot tell them apart. */
function together(a: Game, b: Game, ms: number, what: string) { for (let elapsed = 0; elapsed < ms; elapsed += 100) { a.advance(100); b.advance(100); assert.equal(sent(a), sent(b), `${what} (${elapsed} ms in)`); } }

test('who did it never reaches the wearer: two meddlers trading their changes send the glasses the same thing', () => {
  const a = game({ settings: people, phones: 4 }), b = game({ settings: people, phones: 4 }), [m1, m2, m3] = a.meddlers; a.start(); b.start();
  const x = a.free('flip'), y = a.free('paint', 9), z = a.free('grow', 18);
  // The same changes are chosen in the same order; only their authors differ.
  a.pick(m1, x, 'flip'); a.pick(m2, y, 'paint'); a.pick(m3, z, 'grow'); b.pick(m2, x, 'flip'); b.pick(m1, y, 'paint'); b.pick(m3, z, 'grow');
  assert.notEqual(JSON.stringify(a.secret(m3)), JSON.stringify(b.secret(m3)), 'the meddlers themselves can tell');
  a.toHunt(); b.toHunt(); assert.equal(sent(a), sent(b)); together(a, b, 3000, 'the hunt begins');
  // Each author dares their own change: to the wearer, two rattles on the same two things.
  a.rattle(m1, x); b.rattle(m2, x); together(a, b, 3500, 'after a dare'); a.rattle(m2, y); b.rattle(m1, y); together(a, b, 2000, 'after another');
  // A wrong accusation and its penalties look the same too.
  const innocent = a.free('prank'); a.accuse(innocent); b.accuse(innocent); together(a, b, 4000, 'after a wrong accusation');
  // Only finding the change tells, and only about that change.
  a.accuse(x); b.accuse(x); assert.equal(a.view().found[0].by, m1); assert.equal(b.view().found[0].by, m2); assert.equal(a.view().found.length, 1);
});

test('which thing changed never reaches the wearer: two cabinets that end up looking the same send the glasses the same thing', () => {
  const a = game({ settings: people }), b = game({ settings: people }), [m1, m2] = a.meddlers;
  // Two things that can wear a face. In one evening the first already has one and the meddler gives the second one; in the other it is the other way round.
  const faces = a.state.base.flatMap((look, slot) => THINGS[look[0]].face ? [slot] : []), [x, y] = faces, z = a.free('prank', 20, [x, y]);
  const set = (g: Game, slot: number, face: number) => { (g.state.base[slot] as Look)[4] = face; (g.state.now[slot] as Look)[4] = face; };
  set(a, x, 0); set(a, y, 1); set(b, x, 1); set(b, y, 0); a.start(); b.start();
  a.pick(m1, x, 'face'); b.pick(m1, y, 'face'); a.pick(m2, z, 'prank'); b.pick(m2, z, 'prank');
  a.toDark(); b.toDark(); assert.equal(sent(a), sent(b), 'the dark tells the glasses nothing but the noises'); together(a, b, 4000, 'the dark');
  a.toHunt(); b.toHunt(); assert.deepEqual(a.state.now, b.state.now); assert.equal(sent(a), sent(b)); together(a, b, 3000, 'the hunt begins');
  // The same rattle is a dare in one evening and bait in the other.
  a.rattle(m1, x); b.rattle(m1, x); together(a, b, 4000, 'a dare and a decoy look alike'); a.stareAt(x); b.stareAt(x); together(a, b, 5000, 'staring at it');
  // Accusing it is right in one evening and wrong in the other: only now do they differ.
  a.accuse(x); b.accuse(x); assert.equal(a.view().found.length, 1); assert.equal(b.view().found.length, 0); assert.notEqual(sent(a), sent(b));
});

test('the meddlers’ phones know everything; the glasses and their wearer’s phone know nothing more than everyone', () => {
  const g = game({ settings: people, phones: 4 }), [a, b, c] = g.meddlers, wearer = g.wearer;
  for (const id of [a, b, c, wearer, SPECS]) assert.equal(g.secret(id), null, 'nobody sees the cabinet before the study');
  g.start(); const flip = g.free('flip'); g.pick(a, flip, 'flip');
  for (const id of [a, b, c]) { const secret = g.secret(id)!; assert.deepEqual(secret.base, g.state.base); assert.deepEqual(secret.changes, [{ by: a, kind: KINDS.indexOf('flip'), a: flip, applied: false, found: false, dares: 0 }]); }
  assert.equal(g.secret(wearer), null); assert.equal(g.secret(SPECS), null); assert.equal(g.secret('stranger'), null);
  g.pick(b, g.free('paint', 9), 'paint'); g.pick(c, g.free('grow', 18), 'grow'); g.toDark(); g.advance(2000);
  assert.equal(g.view().scene, null, 'the glasses are not even sent the cabinet while it changes'); assert.equal(g.secret(a)!.changes.filter(change => change.applied).length, 1); assert.notDeepEqual(g.secret(a)!.now, g.state.base);
  g.toHunt(); const text = JSON.stringify(g.view());
  for (const id of [a, b, c]) assert(!text.includes(`"by":"${id}"`), 'no meddler is named to the glasses');
  g.until(() => g.view().phase === 'recap'); for (const id of [a, b, c]) assert.equal(g.secret(id), null, 'once the turn is over the reveal is public');
  assert.deepEqual(g.view().reveal!.items.map(item => item.by).sort(), [a, b, c].sort());
});

test('the TV is told the secrets only when the wearer cannot see it', () => {
  // A stand-in, or see-through glasses: the wearer can see the TV, so it is sent nothing more than the glasses.
  for (const mode of ['standin', 'ar'] as const) {
    const g = game({ settings: people, mode }), [a, b] = g.meddlers; g.start(); g.pick(a, g.free('flip'), 'flip'); g.pick(b, g.free('prank', 9), 'prank');
    assert.equal(g.view().spoilers, false); assert.equal(g.tv(), null); g.toDark(); assert.equal(g.tv(), null); g.toHunt(); assert.equal(g.tv(), null);
  }
  // An opaque VR session: the wearer cannot see the room, so the TV shows it everything.
  const vr = game({ settings: people, mode: 'vr' }), [a, b] = vr.meddlers; assert.equal(vr.view().spoilers, false, 'not before the glasses say what they are'); vr.start(); assert.equal(vr.view().spoilers, true);
  const flip = vr.free('flip'); vr.pick(a, flip, 'flip'); vr.pick(b, vr.free('prank', 9), 'prank'); assert.deepEqual(vr.tv()!.changes.map(change => change.by), [a, b]); assert.equal(vr.tv()!.left, 0);
  vr.toHunt(); assert.deepEqual(vr.tv()!.now, vr.state.now); assert.equal(vr.secret(SPECS), null, 'the glasses still get nothing');
  // The host can force it either way.
  const never = game({ settings: { ...people, tv: 'safe' }, mode: 'vr' }); never.start(); assert.equal(never.view().spoilers, false); assert.equal(never.tv(), null);
  const always = game({ settings: { ...people, tv: 'all' } }); assert.equal(always.view().spoilers, true); assert.equal(always.tv(), null, 'nothing to tell before the study'); always.start(); assert.notEqual(always.tv(), null); assert.equal(always.secret(SPECS), null);
});
