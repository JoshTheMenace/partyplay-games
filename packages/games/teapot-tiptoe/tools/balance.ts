/**
 * Scripted evenings for tuning the scores: a seeker who sweeps the rooms, follows noises, pokes mice it has watched for a
 * moment and props that turned up or moved, against hiders of three temperaments driven by the computer mice's own minds
 * (but scoring, as people do). No browser, no clock: a few hundred turns in a minute.
 *
 *   node --import tsx packages/games/teapot-tiptoe/tools/balance.ts [turns per case] [house|tour] [rule]
 *
 * It prints what a turn with the glasses pays against a turn as a mouse, by room size. The numbers are in the README.
 */
import { packPose, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { newMind, spook, think, type Mind } from '../src/bot';
import { DRILL, lookAt, players, readMice, readProps, type View } from '../src/model';
import { rules, type Input, type State } from '../src/server';

const STEP = 33, [turns = '12', house = 'tour', rule = 'classic'] = process.argv.slice(2);
/** Timid mice hide all turn, the middle sort fetch a crumb or two, greedy ones never stop. */
const TEMPERS = [['timid', 0], ['steady', 2], ['greedy', 99]] as const;

function evening(phones: number, seed: number) {
  const ids = Array.from({ length: phones }, (_, i) => `p${i}`), seats = [{ id: 'specs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } }, ...ids.map(id => ({ id, name: id, color: '#fff' }))];
  let now = 1000, rand = seed * 7919 + 1; const random = () => (rand = (Math.imul(rand, 1664525) + 1013904223) >>> 0) / 4294967296;
  const state: State = rules.create({ roomId: 'r', roundId: 'r', players: seats, seed, nowMs: now }, rules.validateSettings({ house, rule, hunts: 3 })), inputs = new Map<string, Input>(seats.map(seat => [seat.id, rules.neutralInput()]));
  const minds = new Map<string, Mind>(ids.map((id, i) => [id, { ...newMind(random), appetite: TEMPERS[i % 3][1] }])), act = (id: string, action: object) => { try { rules.applyAction(state, id, rules.parseAction({ ...action, turn: state.turns.turn }), now); return true; } catch { return false; } };
  // The seeker: where the gaze is, the room it is working through, what it has seen standing where, and what it is waiting to poke.
  const gaze = { x: 0, z: 0 }, known = new Map<number, { x: number; z: number; at: number }>(), ghostly = new Set<number>(); let room = 0, roomAt = 0, north = false, suspect = null as { id: number; at: number; mouse: boolean } | null, heard = 0, shakeAt = 0, popAt = 0;
  const stats = { seek: [] as number[], hide: new Map<string, number[]>(TEMPERS.map(([name]) => [name, []])), caught: 0, hiders: 0, misses: 0, fooled: 0, sweeps: 0, spots: 0, turns: 0, left: 0 };
  const seen = new Set<number>(); let last: View | null = null;
  while (!state.complete && now < 4e6) {
    now += STEP; const view = rules.publicView(state, { nowMs: now, phase: 'playing' }), h = state.house, hunt = view.sub === 'hunt';
    for (const item of view.fx) if (!seen.has(item.n)) { seen.add(item.n); if (item.t === 'miss') stats.misses++; if (item.t === 'fool') stats.fooled++; if (item.t === 'spot') stats.spots++; }
    if (view.phase === 'ready') act('specs', { t: 'start' });
    if (view.phase === 'recap' && last?.phase !== 'recap') {
      stats.turns++; stats.left += view.left; if (state.hiders.every(hider => hider.caught)) stats.sweeps++;
      for (const person of players(view)) if (person.role === 'seek') stats.seek.push(person.turn); else if (!person.bot && person.role === 'hide') stats.hide.get(TEMPERS[ids.indexOf(person.id) % 3][0])!.push(person.turn);
      stats.caught += state.hiders.filter(hider => hider.caught).length; stats.hiders += state.hiders.length; known.clear(); ghostly.clear(); suspect = null;
    }
    last = view;
    // The wearer's head: over the house's south side (now and then turned to look from the north), gaze sliding at a metre and a bit a second.
    let goal = { x: gaze.x, z: gaze.z };
    if (view.sub === 'hide') { const [id, x, z] = view.drill; if (id >= DRILL) { goal = { x: x / 1000, z: z / 1000 }; if (now >= popAt && Math.hypot(gaze.x - goal.x, gaze.z - goal.z) < .1 && act('specs', { t: 'poke', id })) popAt = now + 1400 + random() * 1600; } }
    if (hunt) {
      const noise = view.fx.filter(item => ['squeak', 'yelp', 'door', 'prank', 'home'].includes(item.t) && item.n > heard && now - item.at > 500 && now - item.at < 3500).at(-1);
      if (noise) { heard = noise.n; room = Math.max(0, h.rooms.findIndex(r => noise.x >= r.x0 && noise.x <= r.x1 && noise.z >= r.z0 && noise.z <= r.z1)); roomAt = now + 3000; north = random() < .3; }
      if (now >= roomAt) { room = (room + 1 + Math.floor(random() * 2)) % h.rooms.length; roomAt = now + 2600 + random() * 1800; north = random() < .3; }
      const r = h.rooms[room], t = now / 1000; goal = { x: (r.x0 + r.x1) / 2 + Math.sin(t * 2.1) * (r.x1 - r.x0) * .38, z: (r.z0 + r.z1) / 2 + Math.cos(t * 1.3) * (r.z1 - r.z0) * .38 };
      const mice = readMice(view.mice), props = readProps(view.props);
      // What it would poke: a mouse in plain view, or a prop that was not there before, or one that moved and then stopped under the stare.
      for (const prop of props) {
        const was = known.get(prop.id), moved = was && Math.hypot(was.x - prop.x, was.z - prop.z) > .008, fresh = !was && [...known.values()].some(other => now - other.at < 60000 && Math.hypot(other.x - prop.x, other.z - prop.z) < .5) && ![...known.values()].some(other => Math.hypot(other.x - prop.x, other.z - prop.z) < .03);
        // A prop that keeps sliding under a full second of staring without being spotted is a ghost's.
        if (moved && suspect?.id === prop.id && now - suspect.at > 1000) { ghostly.add(prop.id); suspect = null; }
        if (!suspect && !ghostly.has(prop.id) && (moved || fresh && random() < .25)) suspect = { id: prop.id, at: now, mouse: false };
        known.set(prop.id, { x: prop.x, z: prop.z, at: now });
      }
      if (mice.length && !suspect?.mouse) suspect = { id: mice[0].id, at: now, mouse: true };
      const target = suspect && (suspect.mouse ? mice.find(mouse => mouse.id === suspect!.id) : props.find(prop => prop.id === suspect!.id));
      if (suspect && !target && now - suspect.at > 700) suspect = null;
      if (suspect && target) { goal = { x: target.x, z: target.z }; if (now - suspect.at > (suspect.mouse ? 900 : 1400) && Math.hypot(gaze.x - target.x, gaze.z - target.z) < .15) { act('specs', { t: 'poke', id: suspect.id }); suspect = null; } }
      if (view.shakes && !view.quake && now >= shakeAt) { act('specs', { t: 'shake' }); shakeAt = now + 15000 + random() * 15000; } else if (!shakeAt) shakeAt = now + 12000;
    } else shakeAt = 0;
    const pull = Math.hypot(goal.x - gaze.x, goal.z - gaze.z), reach = Math.min(1, 1.3 * STEP / 1000 / (pull || 1)); gaze.x += (goal.x - gaze.x) * reach; gaze.z += (goal.z - gaze.z) * reach;
    const head: Vec3 = [gaze.x * .6, 2.5, gaze.z + (north ? -2.2 : 2.2)];
    inputs.set('specs', rules.parseInput({ pose: packPose({ ...restPose(), worn: true, head: { p: head, q: lookAt(head, [gaze.x, 0, gaze.z]) }, ray: { o: head, d: [0, -1, 0] } }), scale: .44 }));
    // The people: each hider thinks with a computer mouse's mind, through the same stick and buttons a phone has.
    for (const hider of state.hiders) {
      const mind = minds.get(hider.person.id); if (!mind) continue;
      if (hider.caught) { const move = spook(mind, { x: hider.x, z: hider.z, riding: !!hider.riding, ready: hunt && now >= hider.hauntAt }, { now, props: state.props, random }); inputs.set(hider.person.id, { stick: move }); if (move.haunt) act(hider.person.id, { t: 'haunt' }); continue; }
      const move = think(mind, { x: hider.x, z: hider.z, kind: hider.kind, carry: hider.carry > 0, exposed: now < hider.exposedUntil, watch: hider.watch, squeakReady: now >= hider.squeakAt, done: hider.done }, { now, hunt, house: h, hideLeft: view.hide, quake: view.quake, eye: hunt ? head : null, crumbs: hunt ? state.crumbs : [], random });
      const push = Math.max(1, Math.hypot(move.x, move.y)); inputs.set(hider.person.id, { stick: { x: move.x / push, y: move.y / push } });
      if (move.disguise !== hider.kind >= 0) act(hider.person.id, { t: 'disguise', on: move.disguise }); if (move.squeak) act(hider.person.id, { t: 'squeak' });
    }
    rules.tick(state, inputs, STEP / 1000, now);
    // A fresh appetite each turn.
    if (view.phase === 'handoff' && state.turns.phase === 'ready') for (const [i, id] of ids.entries()) Object.assign(minds.get(id)!, { ...newMind(random), appetite: TEMPERS[i % 3][1] });
  }
  return stats;
}

const mean = (list: readonly number[]) => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : 0, fixed = (n: number) => n.toFixed(1).padStart(6);
console.log(`house ${house}, rules ${rule}, about ${turns} hunts a row (three hunts a game, the same giant in each)\nphones hiders |   seek |  timid steady greedy   hide | caught  sweep  spots misses fooled  left`);
for (const phones of [0, 2, 3, 5, 9, 17, 32]) {
  const all = { seek: [] as number[], hide: new Map<string, number[]>(TEMPERS.map(([name]) => [name, []])), caught: 0, hiders: 0, misses: 0, fooled: 0, sweeps: 0, spots: 0, turns: 0, left: 0 };
  for (let seed = 1; all.turns < Number(turns); seed++) { const one = evening(phones, seed); all.seek.push(...one.seek); for (const [name, list] of one.hide) all.hide.get(name)!.push(...list); for (const key of ['caught', 'hiders', 'misses', 'fooled', 'sweeps', 'spots', 'turns', 'left'] as const) all[key] += one[key]; }
  const hide = [...all.hide.values()].flat();
  console.log(`${String(phones).padStart(6)} ${(all.hiders / all.turns).toFixed(0).padStart(6)} | ${fixed(mean(all.seek))} | ${[...all.hide.values()].map(list => fixed(mean(list))).join(' ')} ${fixed(mean(hide))} | ${(100 * all.caught / all.hiders).toFixed(0).padStart(5)}% ${(100 * all.sweeps / all.turns).toFixed(0).padStart(5)}% ${fixed(all.spots / all.turns)} ${fixed(all.misses / all.turns)} ${fixed(all.fooled / all.turns)} ${fixed(all.left / all.turns / 1000)}`);
}
