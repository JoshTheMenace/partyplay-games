import { COLS, PLACES, lookHeight, lookName, slotName } from '../src/model.ts';

export default async function play({ tv, eye, check, until, point, move, pinch, photo }) {
  await until('detective ready', () => eye.evaluate(() => window.__soWearer?.phase), phase => phase === 'ready');
  await point('Start study', [0, 1.055, -1.5]);
  const study = await until('public cabinet', () => eye.evaluate(() => window.__so?.view),
    v => v.phase === 'live' && v.stage === 'study' && v.scene);
  const slot = 13, [x, y, z] = PLACES[slot].p, exhibit = study.scene[slot];
  const aim = await move([.108, 1.32, -.33], [x, y + lookHeight(exhibit) / 2, z], 1);
  // The first rendered study frame deliberately ignores presses.
  await until('exhibit highlighted', () => eye.evaluate(() => window.__soWearer?.hover), i => i === slot, 8000);
  const down = await pinch(true);
  await pinch(false);
  check('One hand pinch on the exhibit', down.input.rayFrom === 'hand' && down.input.selects === ((aim.input.selects + 1) & 255),
    { slot: slotName(slot), exhibit: lookName(exhibit), ray: down.pose.ray });
  const marked = await until('shelf marked on TV', () => tv.evaluate(() => window.__so?.view),
    v => v.turn === study.turn && v.seals.length, 10000);
  check('The TV marked only the chosen shelf', !study.seals.length && marked.seals.length === 1 &&
    marked.seals[0][0] === Math.floor(slot / COLS) && marked.events.some(e => e.k === 'seal' && e.s === slot), marked.seals);
  await photo(tv, '01-shelf-marked');
}
