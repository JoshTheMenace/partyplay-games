import assert from 'node:assert/strict';
import test from 'node:test';
import { BLEEP, isRude } from '../src/clean';
import { LOOKALIKES, WORDS } from '../src/content';

// The test spells its samples backwards so that this file is not itself a list of slurs.
const back = (text: string) => text.split(' ').map(word => [...word].reverse().join('')).join(' ');
test('rude words are caught however they are dressed up', () => {
  for (const text of back('tihs T1HS t!hs tiiiihs kcuf ffo-kcuf kcuuuuf rekcufrehtom tihsllub elohesra eloh$$a ssa sessa daehkcid skcoc tawt ytnuc reknaw stit seittit reggin regg1n toggaf gaf drater dedrater hctib sehct1b tuls erohw nrop bojwolb syk epar odep elihpodeap muc zzij yssup citsaps ufts flim kcuhp').split(' '))
    assert(isRude(text), back(text));
  for (const text of [[...back('tihs')].join(' '), back('k.c.u.f'), `what a ${back('kcid')}`, `you ${back('tawt')}`, `${back('ssa')}!`, `go ${back('kcuf')} yourself`, `big ${back('seittit')}`, back('t-n-u-c')]) assert(isRude(text), text);
  assert.equal(BLEEP.length, 5); assert(!isRude(BLEEP));
});
test('innocent words that merely contain one are let through, and so is harmless party talk', () => {
  for (const text of ['shiitake mushroom', 'Scunthorpe', 'cocktail', 'cockatoo', 'peacock', 'cockpit', 'shuttlecock', 'Dickens', 'assassin', 'class', 'bass', 'grass', 'pass the parcel', 'glass slipper', 'passport', 'titanic', 'title', 'butterfly', 'push it', 'saltwater', 'wristwatch', 'analyse', 'therapist', 'grape', 'drape', 'skyscraper', 'cucumber', 'document', 'circumstance', 'spice', 'raccoon', 'cocoon', 'snigger', 'swanky', 'niggle', 'fire retardant', 'pussycat', 'homophone', 'rapeseed', 'therapy', 'Essex', 'sextant', 'kumquat', 'mishit', 'night', 'knight', 'bigger', 'trigger', 'flagpole', 'maggot', 'pawn', 'corn', 'who reads', 'mongoose', 'among', 'tycoon', 'Cumbria', 'cumin', 'scum', 'vacuum', 'succumb', 'Mississippi', 'piste', 'Phuket', 'a haunted trombone', 'soup, but angry', 'hello!', 'Oskar’s terrible parking'])
    assert(!isRude(text), text);
  for (const text of ['hell', 'damn', 'bloody hell', 'crap', 'bum', 'boob', 'fart', 'poo', 'willy', 'sexy', 'drunk', 'naked', 'butt']) assert(!isRude(text), text);
});
test('nothing in the word list trips the filter', () => {
  for (const entry of WORDS) for (const text of [entry.word, ...(entry.alts ?? []), ...(entry.near ?? [])]) assert(!isRude(text), text);
  for (const text of LOOKALIKES) assert(!isRude(text), text);
});
