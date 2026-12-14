import { TALL } from '../src/model.ts';

export const people = ['Oskar'];
export default async function play({ tv, eye, check, until, turn, point, move, pinch, sleep, photo, seen }) {
  const view = () => eye.evaluate(() => window.__teapotTiptoe?.view);
  await turn(-Math.atan2(1.6, 1.3), 0, 1);
  if (!await eye.evaluate(() => window.__teapotTiptoe.placed)) {
    await pinch(true);
    await pinch(false);
  }
  const ready = await until('house ready', view, v => v.phase === 'ready');
  // The sign eases up and away from the floor outline before Start is in reach.
  const sign = await until('Start on the far side of the house', () => eye.evaluate(() => {
    const game = window.__teapotTiptoe;
    return { placed: game.placed, stage: game.stage, at: game.at('start') };
  }), s => s.placed && s.at[1] > s.stage[1] + .2 && s.at[2] < s.stage[2] - .5 && Math.abs(s.at[0] + .14) < .12);
  check('House placed by looking down', sign.placed, sign);
  await photo(eye, '01-house');
  await point('Start the hide', sign.at);
  const hide = await until('first dust bunny', view, v => v.turn === ready.turn && v.phase === 'live' && v.sub === 'hide' && v.drill.length);
  check('The dust sheet hides every mouse', !hide.mice.length && !hide.popped, hide.hide);

  const [id, x, z] = hide.drill;
  const target = await eye.evaluate(p => window.__teapotTiptoe.at(p), [x / 1000, TALL.sheet + TALL.bunny / 2, z / 1000]);
  const before = await move([.108, 1.32, -.33], target);
  await until('bunny under the hand ray', () => eye.evaluate(() => window.__teapotTiptoe.aimed), aimed => aimed === id);
  await pinch(true);
  const held = await seen(1);
  check('The second frame keeps the bunny under a held pinch', held.input.select && await eye.evaluate(() => window.__teapotTiptoe.aimed) === id);
  await sleep(120); // A tracked poke commits on release after an 80 ms minimum hold.
  const up = await pinch(false);
  check('One pinch on the dust bunny', up.input.selects === ((before.input.selects + 1) & 255), { id, target });
  const banner = await until('TV confirms one pop', () => tv.evaluate(() => document.querySelector('.tt-tv-banner p')?.textContent), line => line.includes('has popped 1 dust bunny'));
  const glasses = await until('glasses confirm the pop', view, v => v.popped === 1);
  check('The TV and wearer agree on one pop', glasses.turn === ready.turn, banner);
  await Promise.all([photo(tv, '02-pop-tv'), photo(eye, '02-sheet')]);
}
