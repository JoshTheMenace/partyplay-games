import assert from 'node:assert/strict';
import test from 'node:test';
import { probe } from '../tools/traffic';

test('the 31-car panel uses reproducible live controls and an aim-only comparison', () => {
  const match = () => probe(7919, 45, 'focused', 'mixed');
  const row = match();
  assert.deepEqual(match(), row);
  assert.equal(row.boosters, 16); assert.equal(row.defenders, 10);
  assert(row.boosts > 0 && row.shields > 0 && row.hits > 0 && row.delivered > 0);
  assert(row.at <= 45.1 && row.won);
  const marks = probe(15838, 45, 'select', 'route');
  assert(marks.remote > 5 && marks.hits > 0);
  assert.equal(marks.boosts + marks.shields + marks.tossed + marks.swatted, 0);
});
