import { D } from '../src/model.ts';

export default async function play({ tv, eye, check, until, turn, point, photo }) {
  const view = () => tv.evaluate(() => window.__tttView);
  const ready = await until('giant ready', view, v => v.phase === 'ready');
  // With zero yaw the stage only translates. The Start sign is tilted and scaled in wearer.ts.
  const { input, pose } = await turn(-.3);
  const [x, y, z] = input.head.p.map((p, i) => p - pose.head.p[i]);
  const rise = .154 * 1.35;
  await photo(eye, '01-start');
  await point('I have room · start', [x, y + .08 + rise * Math.cos(.2), z - D / 2 - .63 - rise * Math.sin(.2)]);
  const live = await until('giant playing', view, v => v.phase === 'live' && v.turn === ready.turn);
  check('Start left the town untouched', !live.mark && !live.tally.squashed && !live.tally.flattened, live.tally);

  // Look down with an open hand to arm the next pinch. Aim high over the idle phone driver's car.
  await turn(-1, 0, 1);
  const giant = live.roster.findIndex(s => s.id === live.wearer);
  let hit = live;
  // A zap cancels even a pending pat. Try again only if the town zapped us during the gesture.
  while (!hit.tally.squashed && hit.zaps < 3) {
    const before = await until('giant can pat', view, v => v.turn === live.turn && v.phase === 'live' && !v.limp);
    const [cx, cz] = before.cars[0];
    await point('Pat the car', [x + cx / 1000, y, z + cz / 1000], [.1, 1.34, -.15]);
    hit = await until('TV squash tally or zap', view, v => v.turn === live.turn && (v.tally.squashed || v.zaps > before.zaps));
  }
  check('The giant scored for a squash', hit.tally.squashed > 0 && hit.scores[giant] > live.scores[giant], {
    squashed: hit.tally.squashed, points: hit.scores[giant] - live.scores[giant],
  });
  await Promise.all([photo(tv, '02-squash-tv'), photo(eye, '02-town')]);
}
