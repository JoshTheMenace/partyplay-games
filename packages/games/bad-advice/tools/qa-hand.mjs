import { KINDS, optionName, optionTargets } from '../src/model.ts';

export default async function play({ tv, eye, hand, check, until, point, move, pinch, photo }) {
  const view = () => eye.evaluate(() => window.__ba?.view);
  await until('inventor ready', view, v => v.phase === 'ready');
  await point('Start workshop', [0, 1.09, -1.5]);
  const { turn, round, rig } = await until('machine unlocked', view,
    v => v.phase === 'live' && v.round === 0 && v.stage === 'advice' && v.rig);
  const kind = KINDS[rig.kind], choice = hand === 'left' ? 0 : rig.options.length - 1;
  const aim = await move([.108, 1.32, -.33], optionTargets(kind, rig.options.length)[choice].p, 1);
  await until(hand + 'most part highlighted', () => eye.evaluate(() => window.__baWearer?.hover), i => i === choice, 8000);
  // Watch the short result window while the headset is still rendering the hold.
  try {
    const [down, outcome] = await Promise.all([
      pinch(true),
      until('first machine result on TV', () => tv.evaluate(() => window.__ba?.view),
        v => v.turn === turn && v.round === round && v.stage === 'result' && v.result, 18000),
    ]);
    check('One hand pinch on the machine', down.input.rayFrom === 'hand' && down.input.selects === ((aim.input.selects + 1) & 255),
      { kind, choice, part: optionName(rig.options[choice]), ray: down.pose.ray });
    const { chosen, why, ok, answer } = outcome.result;
    check('The machine acted on the held part', chosen === choice && ok === (answer[0] === choice) &&
      why === (ok ? 'done' : 'wrong') && outcome.tally.length === 1, outcome.result);
    await photo(tv, '01-machine-result');
  } finally {
    await pinch(false);
  }
}
