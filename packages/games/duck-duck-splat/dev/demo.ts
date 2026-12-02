/**
 * The scripted session behind the demo video. Dev only.
 *
 * Every page of the recording (TV, stand-in headset, two phones) runs the real rules with this controller and the same seed,
 * stepped by the recorder on a fake clock, so each page computes the same game without a server and a frame can be captured
 * at any speed. The wearer is a small reflex model: it leans, ducks, swats and reaches for doughnuts in response to what is
 * actually in the air, with a planned reaction for each scripted throw so the video shows every kind of outcome.
 */
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/index';
import { shotAt } from '../src/flight';
import { AMMO, aimOf, boothAngles, type Input, type Kind } from '../src/model';
import { rules } from '../src/server';
import { boothOf, launch, wearerNow, type State } from '../src/sim.server';

type React = 'dodge' | 'shave' | 'take' | 'swat' | 'duck';
/** `at` is milliseconds into the live turn; `seat` is the thrower's place in booth order (0 and 1 are the two phones on screen). */
const THROWS: { at: number; seat: number; kind: Kind; react: React }[] = [
  { at: 2600, seat: 0, kind: 'pie', react: 'dodge' }, { at: 6200, seat: 1, kind: 'tomato', react: 'shave' }, { at: 9800, seat: 0, kind: 'pie', react: 'take' },
  { at: 17500, seat: 1, kind: 'pie', react: 'swat' }, { at: 21500, seat: 0, kind: 'chicken', react: 'dodge' }, { at: 25500, seat: 1, kind: 'balloon', react: 'shave' },
  { at: 29500, seat: 0, kind: 'pie', react: 'shave' }, { at: 33500, seat: 1, kind: 'tomato', react: 'take' }, { at: 37500, seat: 0, kind: 'balloon', react: 'dodge' },
  { at: 41500, seat: 1, kind: 'chicken', react: 'swat' }, { at: 45500, seat: 0, kind: 'pie', react: 'duck' }, { at: 49500, seat: 1, kind: 'pie', react: 'dodge' },
  { at: 53300, seat: 0, kind: 'tomato', react: 'shave' }, { at: 56800, seat: 1, kind: 'pie', react: 'take' },
];
const PULL_MS = 1150, READY_MS = 3500, REST: Vec3 = [0, 1.6, 0];
export type Demo = { step(clock: number): void };

/** `page` says which screen this is, so a phone can show its own scripted pulls and the stand-in can follow the scripted head. */
export function createDemo(state: State, inputs: Map<string, Input>, page: { role: string; seat: number }): Demo {
  let selects = 0, liveAt = 0, readyAt = 0, turn = 0, head: Vec3 = [...REST], yaw = 0, hand: Vec3 = [.25, 1.15, -.3], next = 0, dragging: { until: number; started: boolean } | null = null;
  const plans = new Map<number, React>();
  const aimFor = (index: number): [number, number] => aimOf(boothOf(state, index), wearerNow(state)?.head ?? [0, 1.6, .07]);
  /** Show a scripted pull on this phone's own slingshot with synthetic pointer events, as a finger would. */
  function drag(kind: 'down' | 'move' | 'up', u: number, v: number, part: number) {
    const canvas = document.querySelector<HTMLCanvasElement>('.dds-sling canvas'); if (!canvas) return;
    const box = canvas.getBoundingClientRect(), reach = Number(canvas.dataset.reach) || 150, x0 = box.left + box.width / 2, y0 = box.top + box.height * .68, side = -u / .7, back = (v - .8) / 1.3;
    canvas.dispatchEvent(new PointerEvent(kind === 'down' ? 'pointerdown' : kind === 'move' ? 'pointermove' : 'pointerup', { pointerId: 91, isPrimary: true, pointerType: 'touch', button: 0, bubbles: true, clientX: x0 + side * reach * part, clientY: y0 + back * reach * part }));
  }
  return {
    step(clock) {
      const phase = state.turns.phase;
      if (state.turns.turn !== turn) { turn = state.turns.turn; liveAt = readyAt = next = 0; plans.clear(); }
      if (phase === 'ready') { readyAt ||= clock; if (clock - readyAt > READY_MS && !liveAt) selects = 1; }
      if (phase === 'live' && !liveAt) liveAt = clock;
      const t = liveAt ? clock - liveAt : -1, first = state.turns.turn === 1 && phase === 'live';
      // Scripted throws from the two phones: a visible pull, then the throw, with the item the script calls for.
      for (const index of state.throwers) if (!state.roster[index].bot) inputs.set(state.roster[index].id, { k: 'n' });
      if (first && next < THROWS.length) {
        const shot = THROWS[next], index = state.throwers[shot.seat], [u, v] = aimFor(index), mine = page.role === 'phone' && state.roster[index].id === `p${page.seat}`;
        if (t >= shot.at - PULL_MS) {
          state.hands[index].tray[0] = shot.kind; inputs.set(state.roster[index].id, { k: 'p', u, v });
          if (mine) { if (!dragging) { dragging = { until: shot.at, started: true }; drag('down', u, v, 0); } drag('move', u, v, Math.min(1, (t - (shot.at - PULL_MS)) / 550)); }
        }
        if (t >= shot.at) {
          state.hands[index].readyAt = 0; state.hands[index].tray[0] = shot.kind;
          if (!launch(state, index, u, v, clock)) plans.set(state.flights.at(-1)!.id, shot.react);
          if (mine && dragging) { drag('up', u, v, 1); dragging = null; }
          next++;
        }
      }
      // The wearer's reflexes: reach for a doughnut, otherwise react to whatever arrives soonest.
      let target: Vec3 = [.05 * Math.sin(clock / 900), 1.6 + .015 * Math.sin(clock / 600), 0], swing: Vec3 | null = null, look = 0;
      const flights = [...state.flights].sort((a, b) => a.t0 + AMMO[a.kind].flight * 1000 - (b.t0 + AMMO[b.kind].flight * 1000));
      // A throw the script means to land: the wearer is caught flat-footed and stays put until it arrives.
      const frozen = flights.some(flight => plans.get(flight.id) === 'take' && flight.t0 + AMMO[flight.kind].flight * 1000 > clock - 80);
      if (frozen) target = [head[0], head[1], 0];
      for (const flight of frozen ? [] : flights) {
        const lands = flight.t0 + AMMO[flight.kind].flight * 1000, left = lands - clock; if (left < -150) continue;
        if (flight.kind === 'gold') { if (left < 1500) { target = [flight.to[0], flight.to[1] + .02, 0]; break; } continue; }
        // Booth order is left to right as the wearer sees it; bots get a reflex of their own from the flight's id.
        const react = plans.get(flight.id) ?? (['dodge', 'dodge', 'shave', 'dodge', 'duck', 'dodge', 'take'] as const)[flight.id % 7], angle = boothAngles(state.throwers.length)[state.throwers.indexOf(flight.by)] ?? 0;
        look = -angle * Math.PI / 180 * .55;
        if (left > (react === 'swat' ? 900 : 780)) continue;
        const away = flight.to[0] - head[0] > .02 ? -1 : flight.to[0] - head[0] < -.02 ? 1 : flight.id % 2 ? 1 : -1, wide = flight.kind === 'balloon' ? .68 : .56;
        if (react === 'dodge') target = [Math.max(-.5, Math.min(.5, flight.to[0] + away * wide)), 1.56, 0];
        else if (react === 'shave') target = [Math.max(-.5, Math.min(.5, flight.to[0] + away * .31)), 1.6, 0];
        else if (react === 'duck') target = [head[0], Math.max(1.05, flight.to[1] - .5), 0];
        else if (react === 'swat') { const meet = lands - 250, where = shotAt(flight, meet), k = (clock - meet) / 1000; if (Math.abs(k) < .26) swing = [where[0] + k * 3.6, where[1] - k * .4, where[2]]; }
        break;
      }
      const dt = 1 / 60, ease = (from: number, to: number, rate: number, max: number) => from + Math.max(-max * dt, Math.min(max * dt, (to - from) * Math.min(1, rate * dt)));
      head = [ease(head[0], target[0], 9, 1.5), ease(head[1], target[1], 9, 1.5), ease(head[2], target[2], 9, 1)]; yaw = ease(yaw, look, 4, 1.2);
      const rest: Vec3 = [head[0] + .26, 1.18, -.28]; hand = swing ?? [ease(hand[0], rest[0], 10, 3), ease(hand[1], rest[1], 10, 3), ease(hand[2], rest[2], 10, 3)];
      inputs.set(state.headset, rules.parseInput({ k: 'h', t: clock, p: packPose({ ...restPose('standin'), worn: true, selects, head: { p: head, q: quatFromYawPitch(yaw, -.04) }, hands: { right: hand }, palms: { right: hand }, open: { right: true } }) }));
      // The stand-in's own camera follows the scripted head, so its page shows what that head sees.
      if (page.role === 'headset') { window.__partyXrStandIn?.lean(...head); window.__partyXrStandIn?.look(yaw, -.04); window.__partyXrStandIn?.aim(null); }
    },
  };
}
