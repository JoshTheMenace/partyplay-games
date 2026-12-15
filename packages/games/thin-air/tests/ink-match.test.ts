import assert from 'node:assert/strict';
import test from 'node:test';
import { INK, addTail, isPacked, packPoint, packPoints, pointCount, simplify, tailOf, unpackPoints, type Growing, type P3 } from '../src/ink';
import { distance, fold, judge, knownWords, type Entry } from '../src/match';
import { LOOKALIKES, WORDS } from '../src/content';
import { planBot } from '../src/bot';
import { CANVAS_REACH, PenFilter, PinchLatch, penHand, penPoint, tooFast } from '../src/pen';
import { GUESS_MAX, PACKS } from '../src/types';

const KNOWN = knownWords(WORDS, LOOKALIKES), entry = (word: string) => WORDS.find(item => item.word === word)!;

test('points pack to six characters and come back within a millimetre; out-of-range values clamp', () => {
  const points: P3[] = [[0, 0, 0], [1.2345, 1.6021, -3.4567], [-4.096, 4.094, .001]];
  const packed = packPoints(points); assert.equal(packed.length, 18); assert.match(packed, /^[\w-]+$/);
  unpackPoints(packed).forEach((point, index) => point.forEach((value, axis) => assert(Math.abs(value - points[index][axis]) <= INK.quantum / 2 + 1e-9, `${value} vs ${points[index][axis]}`)));
  assert.deepEqual(unpackPoints(packPoint([99, -99, Number.NaN || 0])).flat().map(n => Math.round(n * 1000)), [4094, -4096, 0]);
  assert.equal(pointCount(packed), 3);
});
test('untrusted point runs are checked for alphabet, whole points and length', () => {
  assert(isPacked('', 4)); assert(isPacked(packPoints([[0, 1, 2]]), 1));
  for (const bad of [null, 7, 'abc', 'ABCDE!', packPoints([[0, 0, 0], [1, 1, 1]])]) assert.equal(isPacked(bad, 1), false, String(bad));
});
test('tails overlap: a repeated, dropped or gapped held input still builds the same stroke', () => {
  const all = packPoints(Array.from({ length: 80 }, (_, i): P3 => [i * .01, 1, -1]));
  const at = (count: number) => tailOf(all.slice(0, count * 6), 8), stroke: Growing = { d: '', lost: 0 };
  for (const count of [3, 3, 9, 14, 14, 20]) { const tail = at(count); addTail(stroke, tail.i, tail.d, 999); }
  assert.equal(stroke.d, all.slice(0, 20 * 6), 'duplicates and overlaps add nothing twice');
  // 20 → 40 skipped more than one tail: the gap is joined, and the tails after it still line up.
  for (const count of [40, 40, 44, 47]) { const tail = at(count); addTail(stroke, tail.i, tail.d, 999); }
  assert.equal(stroke.lost, 12); assert.equal(stroke.d, all.slice(0, 20 * 6) + all.slice(32 * 6, 47 * 6), 'no point twice after a gap');
  const late = at(60); addTail(stroke, late.i, late.d, 2); assert.equal(pointCount(stroke.d), 37, 'room caps what is added');
  const before = stroke.d; addTail(stroke, 0, all.slice(0, 12), 999); assert.equal(stroke.d, before, 'an old tail is ignored');
  assert.deepEqual(tailOf(all, INK.tail), { i: 80 - INK.tail, d: all.slice((80 - INK.tail) * 6) });
});
test('simplification keeps ends and corners, drops points on a straight run, and never moves a point', () => {
  const line = Array.from({ length: 40 }, (_, i): P3 => [i * .01, 1.2, -1]), corner = [...line, ...Array.from({ length: 40 }, (_, i): P3 => [.39, 1.2 + (i + 1) * .01, -1])];
  assert.equal(pointCount(simplify(packPoints(line))), 2);
  const bent = simplify(packPoints(corner)); assert.equal(pointCount(bent), 3); assert.deepEqual(unpackPoints(bent)[1].map(n => Math.round(n * 100)), [39, 120, -100]);
  const circle = packPoints(Array.from({ length: 120 }, (_, i): P3 => [Math.cos(i / 19) * .3, 1.4 + Math.sin(i / 19) * .3, -.6])), round = simplify(circle);
  assert(pointCount(round) < 60 && pointCount(round) > 12, String(pointCount(round)));
  const kept = new Set(Array.from({ length: 120 }, (_, i) => circle.slice(i * 6, i * 6 + 6)));
  for (let i = 0; i < round.length; i += 6) assert(kept.has(round.slice(i, i + 6)));
  for (const short of ['', packPoints([[0, 0, 0]]), packPoints([[0, 0, 0], [1, 1, 1]])]) assert.equal(simplify(short), short);
});

test('the word list: twenty-two packs, four difficulties, every word unique, typeable and judged right', () => {
  assert(WORDS.length >= 1500, String(WORDS.length));
  assert.equal(new Set(WORDS.map(item => fold(item.word).compact)).size, WORDS.length, 'no word twice, however it is spelt');
  assert.deepEqual([...new Set(WORDS.map(item => item.cat))], PACKS.slice(1).map(pack => pack[0]), 'every pack on the settings screen has words, and no others');
  for (const [id] of PACKS.slice(1)) for (const level of [0, 1, 2, 3]) assert(WORDS.filter(item => item.cat === id && item.level === level).length >= (level ? 18 : 8), `${id} level ${level}`);
  // The default cards (medium, tricky, fiendish) outnumber the easy ones six to one.
  assert(WORDS.filter(item => item.level > 0).length >= 1300);
  for (const item of WORDS) {
    assert.match(item.word, /^[a-z0-9]+(?:[ '-][a-z0-9]+)*$/, item.word); assert(item.word.length <= GUESS_MAX - 2, item.word); assert.equal(judge(item.word, item, KNOWN), 'correct', item.word);
    for (const alt of item.alts ?? []) { assert(alt && alt.length <= GUESS_MAX, alt); assert.equal(judge(alt, item, KNOWN), 'correct', alt); }
    for (const near of item.near ?? []) assert.equal(judge(near, item, KNOWN), 'close', `${near} for ${item.word}`);
  }
});
test('a listed word can solve another card only if it is an explicit alias', () => {
  for (const answer of WORDS) for (const other of WORDS) {
    if (other === answer || judge(other.word, answer, KNOWN) !== 'correct') continue;
    const contains = answer.alts?.some(text => fold(other.word).compact === fold(text).compact);
    assert(contains, `${other.word} was accepted for ${answer.word}`);
  }
});
test('matching is generous with case, articles, plurals, spacing and safe typos', () => {
  const correct = (guess: string, word: string) => assert.equal(judge(guess, entry(word), KNOWN), 'correct', `${guess} → ${word}`);
  correct('ELEPHANT', 'elephant'); correct('  an Elephant!! ', 'elephant'); correct('elephants', 'elephant'); correct('is it a giraffe?', 'giraffe');
  correct('icecream', 'ice cream'); correct('Ice-Cream', 'ice cream'); correct('hot dogs', 'hot dog'); correct('yoyo', 'yo-yo'); correct('TV', 'television');
  correct('aeroplane', 'airplane'); correct('plane', 'airplane'); correct('doughnut', 'donut'); correct('a big red balloon', 'balloon'); correct('feet', 'foot');
  correct('baloon', 'balloon'); correct('ballon', 'balloon'); correct('girafe', 'giraffe'); correct('elephnat', 'elephant'); correct('pengiun', 'penguin'); correct('helicoptor', 'helicopter'); correct('rollarcoster', 'roller coaster');
});
test('a longer card still wins inside a question, and named alternatives still count', () => {
  for (const [other, word] of [['jet ski', 'airplane'], ['pine cone', 'traffic cone'], ['lunar eclipse', 'solar eclipse'], ['hot air balloon', 'balloon'], ['sound wave', 'wave']]) {
    const ask = `is it a ${other}?`;
    assert.notEqual(judge(ask, entry(word), KNOWN), 'correct', ask);
    assert.equal(judge(ask, entry(other), KNOWN), 'correct', ask);
  }
  assert.equal(judge('milky way galaxy', entry('milky way'), KNOWN), 'correct');
  assert.equal(judge('batteries', entry('no batteries'), KNOWN), 'close');
  for (const card of WORDS) for (const word of [card.word, ...(card.alts ?? [])]) {
    const ask = `is it a ${word}?`;
    if (ask.length <= GUESS_MAX) assert.equal(judge(ask, card, KNOWN), 'correct', ask);
  }
});
test('a typo is never forgiven into a different real word, and short words get no slack', () => {
  const not = (guess: string, word: string) => assert.notEqual(judge(guess, entry(word), KNOWN), 'correct', `${guess} → ${word}`);
  not('boot', 'boat'); not('car', 'cat'); not('fountain', 'mountain'); not('boiling', 'bowling'); not('traitor', 'tractor'); not('toasted', 'toaster'); not('plane', 'planet'); not('clock', 'cloud'); not('shoe', 'sock'); not('house', 'lighthouse'); not('star', 'shooting star'); not('', 'cat'); not('!!!', 'cat');
  assert.equal(judge('cap', entry('cat'), KNOWN), 'wrong', 'a listed word is not even close by spelling');
});
test('near misses: almost-spellings, part of a phrase, a stem, an authored near word', () => {
  const close = (guess: string, word: string) => assert.equal(judge(guess, entry(word), KNOWN), 'close', `${guess} → ${word}`);
  close('ice', 'ice cream'); close('cream', 'ice cream'); close('snow', 'snowman'); close('house', 'lighthouse'); close('star', 'shooting star'); close('starfish', 'star');
  close('ship', 'boat'); close('witch', 'wizard'); close('gitar', 'guitar'); close('spidr', 'spider'); close('rokcet', 'rocket'); close('crow', 'crown');
  for (const [guess, word] of [['pizza', 'elephant'], ['dog', 'cat'], ['tree', 'house'], ['x', 'star'], ['ab', 'cat']]) assert.equal(judge(guess, entry(word), KNOWN), 'wrong', `${guess} → ${word}`);
  assert.equal(distance('elephant', 'elehpant'), 1); assert.equal(distance('kitten', 'sitting'), 3); assert.equal(distance('', 'abc'), 3);
});
test('computer guessers: wrong guesses first, never the answer early, sometimes never right', () => {
  let seed = 99; const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let solved = 0, plans = 0;
  for (const item of WORDS) for (let run = 0; run < 4; run++) {
    const plan = planBot(random, item, WORDS, KNOWN); plans++;
    assert(plan.length >= 1 && plan.length <= 5);
    plan.forEach((guess, index) => { if (index) assert(guess.at >= plan[index - 1].at); });
    const verdicts = plan.map(guess => judge(guess.text, item, KNOWN)), right = verdicts.indexOf('correct');
    assert(verdicts[0] === 'wrong', `${item.word}: opens with ${plan[0].text}`);
    if (right >= 0) { solved++; assert.equal(right, plan.length - 1, 'the right word ends the plan'); assert(plan[right].at >= 14000 + item.level * 6000, 'not before the drawing has had time'); }
  }
  assert(solved / plans > .5 && solved / plans < .9, `solved ${solved} of ${plans}`);
});
const entryless: Entry = { word: 'zebra', level: 1, cat: 'none' };
test('a word with no category mates still gets a plan', () => { assert(planBot(() => .1, entryless, WORDS, KNOWN).every(guess => typeof guess.text === 'string')); });

test('the pen: a tracked hand draws from its pinch point; otherwise the ray draws on a sphere around the head', () => {
  const head = { p: [0, 1.6, 0] as const }, gaze = { o: [0, 1.6, 0] as const, d: [0, 0, -1] as const };
  assert.deepEqual(penPoint({ head, ray: gaze, selectHand: 'left', hands: { left: { pinch: [-.2, 1.3, -.4] }, right: { pinch: [.2, 1.2, -.5] } } }), [-.2, 1.3, -.4], 'the pinching hand');
  assert.deepEqual(penPoint({ head, ray: gaze, selectHand: null, hands: { right: { pinch: [.2, 1.2, -.5] } } }), [.2, 1.2, -.5], 'else the right hand');
  // Head gaze: straight ahead at the canvas radius. Drawing with your nose.
  assert.deepEqual(penPoint({ head, ray: gaze, selectHand: null, hands: {} }).map(n => Math.round(n * 1000)), [0, 1600, -CANVAS_REACH * 1000]);
  // A hand ray from the hip still lands on the same sphere around the head.
  const hip = penPoint({ head, ray: { o: [.2, 1.1, -.2], d: [0, .6, -.8] }, selectHand: null, hands: {} });
  assert(Math.abs(Math.hypot(hip[0], hip[1] - 1.6, hip[2]) - CANVAS_REACH) < 1e-9); assert(hip[2] < -.2);
  // An arm stretched past the canvas draws a hand's width ahead of itself instead of jumping behind the wearer.
  assert.deepEqual(penPoint({ head, ray: { o: [0, 1.6, -1], d: [0, 0, -1] }, selectHand: null, hands: {} }).map(n => Math.round(n * 100)), [0, 160, -110]);
  const filter = new PenFilter(); assert.deepEqual(filter.next([1, 1, 1], .016), [1, 1, 1], 'the first sample is not smoothed');
  const eased = filter.next([1.01, 1, 1], .016)[0]; assert(eased > 1.002 && eased < 1.008, String(eased));
  for (let i = 0; i < 30; i++) filter.next([1.01, 1, 1], .016); assert(Math.abs(filter.next([1.01, 1, 1], .016)[0] - 1.01) < 1e-4, 'it settles on a steady hand');
  filter.reset(); assert.deepEqual(filter.next([2, 2, 2], .016), [2, 2, 2]);
});

test('the pinch latch: a flicker or a hand briefly out of sight keeps the line going; a real release ends it', () => {
  const latch = new PinchLatch(), R = 120, L = 400;
  assert.equal(latch.step(false, true, 0, R, L), 'idle'); assert.equal(latch.step(true, true, 16, R, L), 'down'); assert.equal(latch.step(true, true, 32, R, L), 'hold');
  // Tracking drops the pinch for one frame.
  assert.equal(latch.step(false, true, 48, R, L), 'wait'); assert.equal(latch.step(true, true, 64, R, L), 'hold', 'the same line goes on');
  // The hand leaves the cameras' view: it is given longer to come back.
  assert.equal(latch.step(false, false, 80, R, L), 'wait'); assert.equal(latch.step(false, false, 380, R, L), 'wait'); assert.equal(latch.step(true, true, 430, R, L), 'hold');
  // Letting go.
  assert.equal(latch.step(false, true, 500, R, L), 'wait'); assert.equal(latch.step(false, true, 619, R, L), 'wait'); assert.equal(latch.step(false, true, 620, R, L), 'up'); assert.equal(latch.step(false, true, 700, R, L), 'idle');
  // A pinch nobody can see is not ink: the line waits, then ends; and no line starts without a tracked point.
  assert.equal(latch.step(true, true, 800, R, L), 'down'); assert.equal(latch.step(true, false, 816, R, L), 'wait'); assert.equal(latch.step(false, false, 1216, R, L), 'up'); assert.equal(latch.step(true, false, 2000, R, L), 'idle');
  // A line begun with one hand stays with it: if that hand is lost the pen has no point, rather than leaping to the other hand or the gaze.
  const head = { p: [0, 1.6, 0] as const }, ray = { o: [0, 1.6, 0] as const, d: [0, 0, -1] as const }, left = { pinch: [-.2, 1.3, -.4] as const }, right = { pinch: [.2, 1.2, -.5] as const };
  assert.equal(penHand({ head, ray, selectHand: 'left', hands: { left, right } }), 'left'); assert.equal(penHand({ head, ray, selectHand: 'left', hands: { right } }), 'right'); assert.equal(penHand({ head, ray, selectHand: null, hands: {} }), null);
  assert.deepEqual(penPoint({ head, ray, selectHand: null, hands: { left, right } }, CANVAS_REACH, 'left'), [-.2, 1.3, -.4]); assert.equal(penPoint({ head, ray, selectHand: null, hands: { right } }, CANVAS_REACH, 'left'), null);
  assert.equal(penPoint({ head, ray, selectHand: null, hands: {} }, CANVAS_REACH, null)![2], -CANVAS_REACH, 'a line begun with the gaze stays with the gaze');
  // No hand moves six metres a second: such a sample is a glitch. A frame of no length counts as 1/120 s.
  assert(tooFast([0, 0, 0], [.2, 0, 0], .016, 6)); assert(!tooFast([0, 0, 0], [.05, 0, 0], .016, 6)); assert(!tooFast([0, 0, 0], [.04, 0, 0], 0, 6)); assert(tooFast([0, 0, 0], [.06, 0, 0], 0, 6));
});
