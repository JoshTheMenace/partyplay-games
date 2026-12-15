import { Quaternion, Vector3 } from 'three';

export const people = ['Oskar'];
export default async function play({ tv, eye, hand, check, until, seen, move, pinch, photo }) {
  const view = () => eye.evaluate(() => window.__wallGremlins?.view);
  const ready = await until('first wisp lesson', view, v => v.turn.phase === 'ready' && v.lesson?.step === 0);
  for (const phase of ['ready', 'live']) {
    if (phase === 'live') {
      // Nobody on a phone starts the turn: with the lesson left unfinished it starts by itself, a minute and a half after the glasses went on.
      await until('the turn to start by itself', view, v => v.turn.phase === 'live' && v.turn.totalMs - v.turn.remainingMs > 450, 100000);
    }
    const { from, to, target } = await eye.evaluate(phase => {
      const { view, house, hops } = window.__wallGremlins, from = view.wearer.node;
      // Practise inside the foyer, then take the first wisp through the doorway.
      const room = house.nodes[from].room;
      const to = hops(from).find(i => phase === 'ready' ? house.nodes[i].room === room : house.nodes[i].room !== room);
      return { from, to, target: house.nodes[to] };
    }, phase);
    // The house turns the rig on entry and translates it after each blink.
    const { input, pose } = await seen(1);
    const at = new Vector3(target.x, target.y + 1.05, target.z).sub(new Vector3(...pose.head.p))
      .applyQuaternion(new Quaternion(...pose.head.q).invert()).applyQuaternion(new Quaternion(...input.head.q)).add(new Vector3(...input.head.p));
    const aim = await move([.108, 1.32, -.33], at.toArray());
    await until('wisp highlighted', () => eye.evaluate(() => window.__wallGremlins.aim), a => a.on === 'wisp' && a.ref === to);
    const down = await pinch(true);
    await pinch(false);
    const landed = await until('blink on TV', () => tv.evaluate(() => window.__wallGremlins?.view),
      v => v.turn.id === ready.turn.id && v.wearer.node === to);
    check(phase + ' wisp reached by one ' + hand + '-hand pinch', down.input.rayFrom === 'hand' && down.input.selects === ((aim.input.selects + 1) & 255) &&
      landed.wearer.from === from && landed.turn.phase === phase && (phase === 'live' || landed.lesson?.step === 1), { from, to, room: target.room });
  }
  await photo(tv, '01-live-blink');
}
