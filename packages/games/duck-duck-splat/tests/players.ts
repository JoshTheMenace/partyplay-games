/**
 * A scripted evening for the balance tests: a wearer of a given skill who leans, ducks, swats, wipes, sprays and punches about
 * as a person would (late, and not always), and people on phones who throw whenever they may, hold their aim for a volley,
 * pump the cake and wipe their screens. It reads the flights in the air, which a person does with their eyes.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { shotAt } from '../src/flight';
import { WEARER, aimOf, type Settings, type Tally } from '../src/model';
import { placeOf, request, wearerNow } from '../src/sim.server';
import { Table, type Head } from './harness';

export type TurnLine = { wearer: number; best: number; mean: number; clean: number; tally: Tally; throwers: number[]; who: number };
export function evening(people: number, skill: number, seed: number, length: Settings['length'] = 'quick') {
  const t = new Table(people, { bots: 'auto', length }, seed), at: Head = { p: [0, 1.6, 0] }, seen = new Map<number, { react: number; respond: boolean; swat: boolean; off: number }>();
  let r = seed * 7919 + 13; const rand = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
  t.head = () => at;
  const each = () => {
    const s = t.state, now = t.now; if (s.turns.phase !== 'live') { Object.assign(at, { p: [0, 1.6, 0], select: false }); delete at.left; delete at.right; return; }
    let tx = 0, ty = 1.6, wave: Vec3 | null = null, punch = false, grab: Vec3 | null = null;
    for (const flight of s.flights) {
      if (flight.by === WEARER) continue;
      let mind = seen.get(flight.id); if (!mind) seen.set(flight.id, mind = { react: flight.t0 + 260 + rand() * 200, respond: rand() < skill, swat: rand() < skill * .5, off: (rand() - .5) * .8 });
      const left = flight.t0 + flight.ms - now; if (!mind.respond || now < mind.react || left < -250) continue;
      if (flight.kind === 'cake') punch = left < 900 && left > 250;
      else if (flight.kind === 'can') { if (left < 900) grab = flight.to; }
      else if (left > 1000) continue;
      // A swat goes where the thing will be when it is at arm's length, as eyes on it would put a hand: give or take, so some miss.
      else if (flight.kind === 'balloon' || mind.swat) { if (!wave) { wave = shotAt(flight, flight.t0 + flight.ms * (1 - .42 / Math.hypot(flight.to[0] - flight.from[0], flight.to[2] - flight.from[2]))); wave[1] += mind.off; } }
      else if (flight.kind === 'pizza') ty = 1.26;
      else tx = flight.to[0] > 0 ? flight.to[0] - .42 : flight.to[0] + .42;
    }
    // A head moves at a metre and a half a second at most, and never off the spot.
    const k = 1.5 / 60, [x, y] = at.p; at.p = [x + Math.max(-k, Math.min(k, Math.max(-.42, Math.min(.42, tx)) - x)), y + Math.max(-k, Math.min(k, ty - y)), 0];
    delete at.left; delete at.right;
    if (punch) { const z = -.25 - .45 * Math.abs(Math.sin(now / 130)); at.left = [at.p[0] - .15, at.p[1] - .12, z]; at.right = [at.p[0] + .15, at.p[1] - .12, z]; }
    else if (grab) at.right = grab;
    else if (wave) at.right = [wave[0] + .3 * Math.sin(now / 80), wave[1], wave[2]];
    else if (s.cream.length > 2 && rand() < skill + .3) at.right = [at.p[0] + .25 * Math.sin(now / 110), at.p[1] + .05 * Math.cos(now / 170), -.3];
    // The cannon: point at whoever is not creamed yet and pinch.
    const target = s.cannonUntil > now && rand() < skill + .2 ? s.throwers.find(index => !s.th[index].creamedAt) : undefined; at.select = target !== undefined;
    if (target !== undefined) { const to = placeOf(s, target).at, d: Vec3 = [to[0] - at.p[0], 1.15 - at.p[1], to[2] - at.p[2]], n = Math.hypot(...d); at.ray = [d[0] / n, d[1] / n, d[2] / n]; }
    for (const index of s.throwers) {
      const thrower = s.th[index], eye = wearerNow(s)?.head; if (s.roster[index].bot || !eye) continue;
      const [u, v] = aimOf(placeOf(s, index), eye);
      if (s.stage === 'charge') { if (rand() < .1) thrower.pumps++; } else if (thrower.creamedAt) { if (now - thrower.creamedAt > 1800) thrower.creamedAt = 0; }
      else if (s.volleyAt) thrower.aim = [u + (rand() - .5) * .2, v + (rand() - .5) * .2];
      else if (now >= thrower.readyAt && rand() < .03) request(s, index, u + (rand() - .5) * .5, v + (rand() - .5) * .4, now);
    }
  };
  const run = (done: () => boolean) => { for (let guard = 0; !done(); guard++) { if (guard > 4000) throw new Error(`Stuck in ${t.state.turns.phase}`); t.step(50, each); } }, turns: TurnLine[] = [];
  for (let turn = 0; turn < Math.max(1, people); turn++) {
    run(() => t.state.turns.phase === 'ready'); t.selects++; run(() => t.state.turns.phase === 'live'); run(() => t.state.turns.phase === 'recap');
    const s = t.state, throwers = s.throwers.map(index => s.turnScores[index]);
    turns.push({ who: s.wearer, wearer: s.turnScores[s.wearer], best: Math.max(...throwers), mean: throwers.reduce((a, b) => a + b, 0) / throwers.length, clean: s.clean, tally: { ...s.tally }, throwers });
    t.view(); run(() => t.state.turns.phase !== 'recap');
  }
  return { table: t, turns, scores: t.state.scores.slice(0, t.state.people) };
}
