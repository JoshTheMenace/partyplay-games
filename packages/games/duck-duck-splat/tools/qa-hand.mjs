export default async function play({ tv, eye, phones, hand, other, check, until, move, point, photo }) {
  const view = () => tv.evaluate(() => window.__dds?.view);
  const ready = await until('wearer ready', view, v => v.phase === 'ready' && v.base.teach);
  const wearer = phones.find(p => p.name === ready.base.roster[ready.base.wearer].name);
  await until('Measure my swat visible', () => eye.evaluate(() => window.__dds?.where?.('measure')), Boolean);
  await point('Measure my swat', [-.3675, 1.39, -1.49]);
  // A slow frame can already have put a practice throw in the results.
  const practice = await until('calibration throw', view, v => v.calib && (v.shots.length || v.results.length));
  const lob = [...practice.shots, ...practice.results].find(s => s.l);
  check('The pinch opened swat practice on TV', practice.phase === 'ready' && !!lob, { kind: lob?.kind, calibration: practice.calib });
  await photo(tv, '01-swat-practice');
  if (!practice.calib[2]) await wearer.p.getByRole('button', { name: 'Stop measuring', exact: true }).click({ timeout: 5000 }).catch(async error => {
    if ((await view()).calib?.[2] === 0) throw error;
  });
  const card = await until('start card', view, v => v.phase === 'ready' && !v.calib);
  await point('Pinch to start', [0, 1.65, -1.5]);
  const live = await until('live lesson', view, v => v.phase === 'live' && v.stage === 'lesson');
  check('The wearer started before the automatic start', live.turn === ready.turn && live.phaseAt - card.phaseAt < 30000, { stand: live.stand, lesson: live.lesson });
  const { pose } = await move([.38, 1.57, -.42], [hand === 'left' ? -.38 : .38, 1.57, -1.5]);
  const palm = pose.palms[hand];
  const mirror = await until('tracked palm on TV', () => tv.evaluate(() => window.__partyXrMirror?.pose),
    p => p.palms?.[hand]?.every((x, i) => Math.abs(x - palm[i]) < .02));
  check(`The TV tracked the raised ${hand} palm during play`, mirror.worn && !mirror.select && !mirror.palms[other], { palm, tv: mirror.palms[hand] });
  await photo(tv, '02-live-hand');
}
