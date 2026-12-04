/**
 * Balance probe: plays whole turns in-process, the scripted giant (src/hands.ts) against the computer drivers, and prints
 * who won and when. Not a test: a ruler for tuning. `sampleMs` is how often the giant's pose reaches the server, so the
 * same run shows what a slow stand-in headset (or a bad network) does to the hands.
 *
 *   node --import tsx packages/games/tiny-town-tantrum/tools/balance.ts [phones=0] [seconds=90]
 */
import { packPose, quatFromYawPitch, restPose } from '../../../party-xr/src/pose';
import { Autopilot } from '../src/hands';
import { rules, type Input } from '../src/server';

const phones = Number(process.argv[2] ?? 0), seconds = Number(process.argv[3] ?? 90), STEP = 1000 / 30;
function play(seed: number, giant: 'passive' | 'scripted', sampleMs: number) {
  const players = [{ id: 'specs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: phones }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#f00' }))];
  const state = rules.create({ roomId: 'r', roundId: 'r1', players, seed, nowMs: 0 }, rules.validateSettings({ seconds })), inputs = new Map<string, Input>(players.map(player => [player.id, rules.neutralInput()])), pilot = new Autopilot(); pilot.auto = giant === 'scripted';
  let now = 0, sent = -1e9, selects = 0, pinched = false, started = 0;
  const rest = () => inputs.set('specs', rules.parseInput({ k: 'h', t: Math.round(now), p: packPose({ ...restPose(), worn: true }) }));
  for (rest(); now < 400000; now += STEP) {
    const view = rules.publicView(state, { nowMs: now, phase: 'playing' });
    if (view.phase === 'ready') { rules.applyAction(state, 'specs', { kind: 'start', turn: view.turn }, now); started = now; }
    if (view.phase === 'recap' || view.phase === 'finale') return { won: view.won, at: Math.round((now - started) / 1000), zaps: view.zaps, ...view.tally };
    const out = pilot.step(view, view.cars, now / 1000, STEP / 1000);
    if (now - sent >= sampleMs - 1) {
      sent = now; const [left, right] = out.hands, d = [out.look[0] - out.head[0], out.look[1] - out.head[1], out.look[2] - out.head[2]], pinching = right?.pinch ? 'right' : left?.pinch ? 'left' : null; if (pinching && !pinched) selects = selects + 1 & 255; pinched = !!pinching;
      if (giant === 'passive') rest(); else inputs.set('specs', rules.parseInput({ k: 'h', t: Math.round(now), p: packPose({ ...restPose(), worn: true, head: { p: out.head, q: quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))) }, select: !!pinching, selects, ...(pinching ? { selectHand: pinching } as const : {}), hands: { left: left!.tip, right: right!.tip }, palms: { left: left!.palm, right: right!.palm }, open: { left: left!.open, right: right!.open } }) }));
    } else { const held = inputs.get('specs'); if (held?.k === 'h' && giant === 'passive') inputs.set('specs', { ...held, t: Math.round(now) }); }
    rules.tick(state, inputs, STEP / 1000, now);
  }
  return { won: 'none', at: -1 };
}
for (const [giant, sampleMs] of [['passive', 33], ['scripted', 33], ['scripted', 100], ['scripted', 200], ['scripted', 280]] as const) {
  const runs = [1, 2, 3, 4, 5, 6].map(seed => play(seed * 7919, giant, sampleMs)), town = runs.filter(run => run.won === 'town');
  console.log(`${giant.padEnd(8)} every ${String(sampleMs).padStart(3)} ms: town wins ${town.length}/6`, runs.map(run => `${run.won === 'town' ? 'T' : 'G'}@${run.at}s z${(run as any).zaps} sq${(run as any).squashed} sw${(run as any).swatted} to${(run as any).tossed} fl${(run as any).flattened} d${(run as any).delivered}`).join(' | '));
}
