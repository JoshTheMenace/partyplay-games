/**
 * Balance probe: plays whole turns in-process, the scripted giant (src/hands.ts) against the computer drivers, and prints
 * who won and when. Not a test: a ruler for tuning. `sampleMs` is how often the giant's pose reaches the server, so the
 * same run shows what a slow stand-in headset (or a bad network) does to the hands.
 *
 *   node --import tsx packages/games/tiny-town-tantrum/tools/balance.ts [phones=0] [seconds=60] [sampleMs] [defend]
 */
import { packPose, quatFromYawPitch, restPose } from '../../../party-xr/src/pose';
import { Autopilot } from '../src/hands';
import { rules, type Input } from '../src/server';

const phones = Number(process.argv[2] ?? 0), seconds = Number(process.argv[3] ?? 60), defend = process.argv[5] === 'defend', STEP = 1000 / 30;
function play(seed: number, giant: 'passive' | 'scripted', sampleMs: number) {
  const players = [{ id: 'specs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: phones }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#f00' }))];
  const state = rules.create({ roomId: 'r', roundId: 'r1', players, seed, nowMs: 0 }, rules.validateSettings({ seconds })), inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()])), pilot = new Autopilot(); pilot.auto = giant === 'scripted';
  let now = 0, sent = -1e9, selects = 0, pinched = false, started = 0;
  const rest = () => inputs.set('specs', rules.parseInput({ k: 'h', t: Math.round(now), p: packPose({ ...restPose(), worn: true }) }));
  for (rest(); now < 400000; now += STEP) {
    const view = rules.publicView(state, { nowMs: now, phase: 'playing' });
    if (view.phase === 'ready') {
      rules.applyAction(state, 'specs', { kind: 'start', turn: view.turn }, now); started = now;
      for (const id of view.drivers) if (inputs.has(id)) inputs.set(id, rules.parseInput({ k: 'd', x: 0, z: 0, b: 0, route: true }));
    }
    if (view.phase === 'recap' || view.phase === 'finale') {
      const driverPoints = state.sim.cars.map(car => view.scores[car.seat]);
      return { won: view.won, at: Math.round((now - started) / 1000), zaps: view.zaps, giant: view.scores[state.sim.giant], avg: Math.round(driverPoints.reduce((a,b) => a+b, 0) / driverPoints.length), ...view.tally };
    }
    const out = pilot.step(view, view.cars, now / 1000, STEP / 1000);
    // Alternate model of play. A driver checks the shadow every ~300 ms and boosts as soon as loaded.
    if (defend && view.phase === 'live' && view.remainingMs > 0) view.cars.forEach(([x, z, , , drivingState, flags, boost, shield], index) => {
      const id = view.drivers[index], input = inputs.get(id);
      if (drivingState !== 0 || input?.k !== 'd' || (Math.round(now / STEP) + index) % 9) return;
      if (flags & 1 && !boost) input.b = input.b + 1 & 255;
      if (!shield && !(flags & 16) && out.hands.some(hand => hand && hand.palm[1] < .33 && Math.hypot(hand.palm[0] - x / 1000, hand.palm[2] - z / 1000) < .108))
        rules.applyAction(state, id, { kind: 'shield', turn: view.turn }, now);
    });
    if (now - sent >= sampleMs - 1) {
      sent = now; const [left, right] = out.hands, d = [out.look[0] - out.head[0], out.look[1] - out.head[1], out.look[2] - out.head[2]], pinching = right?.pinch ? 'right' : left?.pinch ? 'left' : null; if (pinching && !pinched) selects = selects + 1 & 255; pinched = !!pinching;
      if (giant === 'passive') rest(); else inputs.set('specs', rules.parseInput({ k: 'h', t: Math.round(now), p: packPose({ ...restPose(), worn: true, head: { p: out.head, q: quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))) }, select: !!pinching, selects, ...(pinching ? { selectHand: pinching } as const : {}), hands: { left: left!.tip, right: right!.tip }, palms: { left: left!.palm, right: right!.palm }, open: { left: left!.open, right: right!.open } }) }));
    } else { const held = inputs.get('specs'); if (held?.k === 'h' && giant === 'passive') inputs.set('specs', { ...held, t: Math.round(now) }); }
    rules.tick(state, inputs, STEP / 1000, now);
  }
  throw new Error('No outcome.');
}
for (const [giant, sampleMs] of [['passive', 33], ['scripted', 33], ['scripted', 100], ['scripted', 200], ['scripted', 280]] as const) {
  if (process.argv[4] && sampleMs !== Number(process.argv[4])) continue;
  const runs = [1, 2, 3, 4, 5, 6].map(seed => play(seed * 7919, giant, sampleMs)), town = runs.filter(run => run.won === 'town');
  console.log(`${phones} phones, ${seconds}s, ${giant.padEnd(8)} every ${sampleMs} ms: town wins ${town.length}/6`, runs.map(run => `${run.won === 'town' ? 'T' : 'G'}@${run.at}s z${run.zaps} d${run.delivered} h${run.squashed + run.swatted + run.tossed} b${run.blocked} pts${run.giant}/${run.avg}`).join(' | '));
}
