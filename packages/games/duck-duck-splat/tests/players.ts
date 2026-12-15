/**
 * A scripted game for the balance tests and the balance tool (`people` counts the wearer): a wearer of a given skill who leans, ducks, threads, swats,
 * wipes, fans, blocks, sprays, rings and punches about as a person would (late, and not always), and people on phones who
 * throw whenever they may, hold their aim for a volley, send orders from the kitchen, pump the big one and wipe their
 * screens. It reads the flights in the air, which a person does with their eyes.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { shotAt } from '../src/flight';
import { AMMO, HOUSE, WEARER, aimOf, type Kind, type KitchenId, type Settings, type Tally } from '../src/model';
import { placeOf, played, request, wearerNow } from '../src/sim.server';
import { coverage } from '../src/visor';
import { Table, type Head } from './harness';

export type KindLine = { thrown: number; landed: number; back: number; thrower: number; wearer: number };
export type TurnLine = { who: number; kitchen: KitchenId; wearer: number; best: number; mean: number; clean: number; tally: Tally; throwers: number[]; /** Share of play with less than half of the middle of the view under cream, and with none at all. */ clear: number; bare: number; thrown: number; landed: number; lessonMs: number; shifts: number };
export function evening(people: number, skill: number, seed: number, length: Settings['length'] = 'quick', extra: Partial<Settings> = {}, lagMs = 0, watch?: (table: Table) => void) {
  const t = new Table(people, { bots: 'auto', length, lesson: false, ...extra }, seed), at: Head = { p: [0, 1.6, 0] }, seen = new Map<number, { react: number; respond: boolean; swat: boolean; off: number }>(), kinds = new Map<Kind, KindLine>(), counted = new Set<number>();
  let r = seed * 7919 + 13; const rand = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
  let clearSteps = 0, bareSteps = 0, steps = 0, thrown = 0, landed = 0, rung = 0; t.head = () => at; t.lagMs = lagMs;
  const line = (kind: Kind) => { let row = kinds.get(kind); if (!row) kinds.set(kind, row = { thrown: 0, landed: 0, back: 0, thrower: 0, wearer: 0 }); return row; };
  const each = () => {
    const s = t.state, now = t.now; watch?.(t); if (s.turns.phase !== 'live') { Object.assign(at, { p: [0, 1.6, 0], select: false }); delete at.left; delete at.right; return; }
    if (s.stage !== 'lesson' && s.stage !== 'over') { steps++; if (coverage(s.cream) < .5) clearSteps++; if (!s.cream.length) bareSteps++; }
    for (const result of s.results) {
      if (counted.has(result.id) || result.l || result.by < 0) continue; counted.add(result.id); const row = line(result.kind);
      if (result.verdict === 'void') continue; if (!result.s || result.s === result.id) { row.thrown++; thrown++; }
      if (result.verdict === 'hit' || result.verdict === 'soak') { row.landed++; landed++; } if (result.verdict === 'back' || result.verdict === 'pop') row.back++; row.thrower += result.thrower; row.wearer += result.wearer;
    }
    let tx = 0, ty = 1.6, wave: Vec3 | null = null, punch = false, grab: Vec3 | null = null;
    for (const flight of s.flights) {
      if (flight.by === WEARER) continue;
      let mind = seen.get(flight.id); if (!mind) seen.set(flight.id, mind = { react: flight.t0 + 260 + rand() * 200, respond: rand() < skill || !!flight.l, swat: rand() < skill * .5, off: (rand() - .5) * .8 });
      const left = flight.t0 + flight.ms - now, ammo = AMMO[flight.kind], lesson = flight.l ? s.lesson?.step : undefined; if (!mind.respond || now < mind.react || left < -250) continue;
      if (flight.kind === 'cake') punch = left < 900 && left > 250;
      else if (flight.by === HOUSE && !flight.l) { if (left < 900) grab = flight.to; }
      else if (left > 1000) continue;
      // A swat goes where the thing will be when it is at arm's length, as eyes on it would put a hand: give or take, so some miss.
      else if (!ammo.sticky && (ammo.splash || mind.swat && lesson !== 0 || lesson === 2 || flight.l && !s.lesson)) { if (!wave) { wave = shotAt(flight, flight.t0 + flight.ms * (1 - .42 / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2]))); wave[1] += flight.l ? 0 : mind.off; } }
      else if (ammo.shape === 'disc') ty = Math.max(1.26, Math.min(ty, flight.to[1] - .2));
      // A ring: get the head through the hole.
      else if (ammo.shape === 'ring') { tx = flight.to[0]; ty = flight.to[1]; }
      else tx = flight.to[0] > 0 ? flight.to[0] - .42 : flight.to[0] + .42;
    }
    // A head moves at a metre and a half a second at most, and never off the spot.
    const k = 1.5 / 60, [x, y] = at.p; at.p = [x + Math.max(-k, Math.min(k, Math.max(-.42, Math.min(.42, tx)) - x)), y + Math.max(-k, Math.min(k, ty - y)), 0];
    delete at.left; delete at.right; const held = s.gadget, keen = rand() < skill + .2;
    if (punch) { const z = -.25 - .45 * Math.abs(Math.sin(now / 130)); at.left = [at.p[0] - .15, at.p[1] - .12, z]; at.right = [at.p[0] + .15, at.p[1] - .12, z]; }
    else if (grab) at.right = grab;
    else if (wave) at.right = [wave[0] + .3 * Math.sin(now / 80), wave[1], wave[2]];
    // The wok lid is held up in front of the face; cream is wiped and a chili fanned out with the same wave.
    else if (held?.kind === 'wok' && skill > .2) at.right = [at.p[0], at.p[1] - .04, -.36];
    else if ((s.cream.length > 2 || s.fire || s.lesson?.step === 1) && rand() < skill + .3) at.right = [at.p[0] + .25 * Math.sin(now / 110), at.p[1] + .05 * Math.cos(now / 170), -.3];
    // The cannon: point at whoever is not creamed yet and pinch. The bell: ring it when the air is busy.
    const target = held?.kind === 'can' && keen ? s.line.find(index => !s.th[index].creamedAt) : undefined; at.select = target !== undefined;
    if (target !== undefined) { const to = placeOf(s, target).at, d: Vec3 = [to[0] - at.p[0], 1.15 - at.p[1], to[2] - at.p[2]], n = Math.hypot(...d); at.ray = [d[0] / n, d[1] / n, d[2] / n]; }
    if (held?.kind === 'bell' && skill > .2 && rung !== held.until && s.flights.filter(flight => flight.by >= 0).length >= 2) { rung = held.until; t.selects++; }
    for (const index of s.throwers) {
      const chef = s.th[index], eye = wearerNow(s)?.head; if (s.roster[index].bot || !eye) continue;
      if (s.stage === 'charge') { if (rand() < .1) chef.pumps++; continue; }
      if (chef.creamedAt) { if (now - chef.creamedAt > 1800) chef.creamedAt = 0; continue; }
      // In the kitchen: an order now and then.
      if (!s.line.includes(index)) { if ((s.stage === 'warm' || s.stage === 'frenzy') && chef.cards.length && rand() < .01 && !s.pass.some(order => order.by === index)) s.pass.push({ kind: chef.cards[Math.floor(rand() * chef.cards.length)], by: index }); continue; }
      const [u, v] = aimOf(placeOf(s, index), eye);
      if (s.volleyAt) { chef.aim = [u + (rand() - .5) * .2, v + (rand() - .5) * .2]; chef.windAt ||= now; }
      else if (now >= chef.readyAt && rand() < .03) request(s, index, u + (rand() - .5) * .5, v + (rand() - .5) * .4, now);
    }
  };
  const run = (done: () => boolean) => { for (let guard = 0; !done(); guard++) { if (guard > 6000) throw new Error(`Stuck in ${t.state.turns.phase}, stage ${t.state.stage}`); t.step(50, each); } }, turns: TurnLine[] = [];
  for (let turn = 0, count = t.state.turns.order.length; turn < count; turn++) {
    run(() => t.state.turns.phase === 'ready'); t.selects++; run(() => t.state.turns.phase === 'live'); clearSteps = bareSteps = steps = thrown = landed = 0; run(() => t.state.turns.phase === 'recap');
    const s = t.state, throwers = s.throwers.map(index => s.turnScores[index]);
    turns.push({ who: s.wearer, kitchen: s.kitchen, wearer: s.turnScores[s.wearer], best: Math.max(...throwers), mean: throwers.reduce((a, b) => a + b, 0) / throwers.length, clean: s.clean, tally: { ...s.tally }, throwers, clear: clearSteps / Math.max(1, steps), bare: bareSteps / Math.max(1, steps), thrown, landed, lessonMs: s.lessonMs, shifts: s.shift + 1 });
    t.view(); run(() => t.state.turns.phase !== 'recap');
  }
  void played;
  return { table: t, turns, kinds, scores: t.state.scores.slice(0, t.state.people) };
}
