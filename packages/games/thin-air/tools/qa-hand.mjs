/** Reach the private cards, draw a real stroke in the room and have the other phone guess it. */
export default async function play({ tv, eye, phones, check, until, seen, turn, point, move, pinch, photo }) {
  const view = () => tv.evaluate(() => window.__thinAirView?.());
  const targets = () => eye.evaluate(() => window.__thinAirTargets?.());
  async function arc(name) {
    const p = t => [-.092 + .33 * t, 1.412 + .12 * Math.sin(t * Math.PI), -.43 - .055 * Math.sin(t * Math.PI * 2)];
    const pre = await move(p(0), [0, 1.55, -1.3]); await pinch(true);
    for (let i = 1; i <= 13; i++) await move(p(i / 13), [0, 1.55, -1.3]);
    const up = await pinch(false); await seen(3);
    check(name + ' stays a single press', up.input.selects === ((pre.input.selects + 1) & 255), up.input.selects);
  }
  const ready = await until('artist ready', view, v => v.phase === 'ready');
  const name = ready.roster.find(p => p.id === ready.wearer)?.name, guesser = phones.find(p => p.name !== name);
  check('Phone artist and guesser', phones.some(p => p.name === name), [name, guesser.name]);

  await until('private unlock', targets, t => t.unlock); await photo(eye, '01-claim');
  await point('Unlock', [0, 1.48, -1.5]);
  await until('practice', targets, t => t.lesson === 0);
  await arc('Lesson stroke');
  await until('colour request', targets, t => t.lesson === 1);
  const tilt = Math.atan2(.7, .8);
  const onDesk = (x, y) => [x, .9 + Math.cos(tilt) * y, -.8 - Math.sin(tilt) * y];
  await turn(-tilt, 0, 3); await until('palette', targets, t => t.desk); await photo(eye, '02-palette');
  await point('Change colour', onDesk(.15, .135));
  await until('undo request', targets, t => t.lesson === 2);
  await point('Undo', onDesk(-.185, -.15));
  await until('done request', targets, t => t.lesson === 3);
  await point('Done', onDesk(.185, -.15)); await turn(0, 0, 3);

  const cards = await until('private choices', targets, t => t.card && t.choices?.length);
  check('Practice complete by hand', cards.lesson === null);
  const word = cards.choices[cards.shown];
  await photo(eye, '03-choose'); await photo(tv, '03-waiting');
  await point('Pick a private card', [0, 1.54, -1.5]);
  const live = await until('drawing window', view, v => v.phase === 'live');
  check('Card stays private on TV', word && live.word == null && !live.mask.toLowerCase().includes(word.toLowerCase()), live.mask);
  await arc('Real stroke');
  const ink = await until('stroke on TV', view, v => v.ink?.length);
  check('The shared sketch has ink', ink.ink.some(line => line.length > 40) && ink.word == null, ink.ink.map(line => line.length));
  await Promise.all([photo(tv, '04-tv-drawing'), photo(guesser.p, '04-phone-drawing'), photo(eye, '04-wearer-drawing')]);
  const box = guesser.p.locator('#ta-guess');
  await box.fill(word); await box.press('Enter');
  const seat = live.roster.findIndex(s => s.name === guesser.name);
  const reveal = await until('scored answer', view, v => v.phase === 'recap' || v.got?.includes(seat));
  check('The phone is credited through normal input', reveal.got.includes(seat), reveal.got);
  const result = await until('word revealed', view, v => v.phase === 'recap', 95000);
  check('The TV reveals the selected card', result.word === word, result.word);
  await Promise.all([photo(tv, '05-result'), photo(guesser.p, '05-guess'), photo(eye, '05-in-glasses')]);
}
