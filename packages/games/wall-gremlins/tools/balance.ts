/**
 * Balance run: scripted wearers against gremlin phones on the real rules, across room sizes, houses and the gentle game.
 * Run: node --import tsx packages/games/wall-gremlins/tools/balance.ts [turns per row, default 60]
 *
 * These are models, not people. A wearer knows only what they have seen: they explore to the nearest spot they have not
 * stood on until a cog comes into view, and a fake cog fools them unless they spot it. They have a pace (aiming a pinch
 * takes a second or two), a chance of a wrong turn, of spotting a trap before stepping on it, of catching a thief's eye, and
 * of swatting a gremlin or a clatterbug that shows itself; a scare makes their head jump by an amount drawn from NERVES. Every gremlin phone plays the computer gremlin's own judgement
 * (src/bot.ts) at a person's tempo, and packmates wind the spring about half the time. What the run can show is whether the
 * rules treat room sizes and houses evenly for the same people, and what each trick pays for what it costs.
 */
import { packPose, quatFromYawPitch, restPose } from '../../../party-xr/src/index';
import { steerBug, think } from '../src/bot';
import { COGS } from '../src/house';
import { HOUSES } from '../src/houses/index';
import { PLAYS, TUNING, atVent, type Held } from '../src/model';
import { rules, type State } from '../src/server';

const WEARERS = { 'first-timer': { pace: 2600, long: .2, lost: .2, spot: .15, glance: .3, whack: .1 }, regular: { pace: 1800, long: .5, lost: .08, spot: .4, glance: .6, whack: .3 }, sharp: { pace: 1200, long: .8, lost: .03, spot: .7, glance: .85, whack: .5 } } as const;
/** How hard a scare lands: [share of scares, head tip °/s, recoil m/s]. */
const NERVES = [[.25, 0, 0], [.35, 70, .12], [.25, 140, .3], [.15, 220, .5]] as const;
type Skill = keyof typeof WEARERS;
let seed = 20261207;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / Math.max(1, list.length), median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
const SOURCES = ['goo', 'decoy', 'flinch', 'lever', 'caught', 'snatched', 'combo', 'spotted'] as const, USES = ['boo', 'goo', 'decoy', 'lever', 'dark', 'bug', 'pounce', 'snatch'] as const;
type Tally = { turns: number; out: number[]; cogs: number[]; wearer: number[]; gremlin: number[]; flinch: number[]; paid: Record<string, number>; used: Record<string, number>; stuck: number };
const tally = (): Tally => ({ turns: 0, out: [], cogs: [], wearer: [], gremlin: [], flinch: [], paid: {}, used: {}, stuck: 0 });

/** Whole evenings until `turns` turns have been played. */
function play(people: number, skill: Skill, settings: Record<string, unknown>, turns: number, into: Tally) {
  const me = WEARERS[skill], players = [{ id: 'hs', name: 'Glasses', color: '#fff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: people }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, color: '#28c6e7' }))];
  while (into.turns < turns) {
    const state: State = rules.create({ roomId: `balance-${random()}`, roundId: 'r', players, seed: Math.floor(random() * 2 ** 31), nowMs: 0 }, rules.validateSettings({ seconds: 150, wearers: 4, ...settings }));
    // Only a first-timer gets the first-timer's allowance: everyone else has played a turn in this room before.
    if (skill !== 'first-timer') for (const player of players) { state.memory.seasoned.add(player.id); state.memory.taught.add(player.id); }
    let now = 0, seen = 0, moveAt = 0, kick = { at: -1e9, tip: 0, recoil: 0 }, look: { until: number; x: number; y: number; z: number } | null = null; const inputs = new Map<string, Held>(), thinkAt = new Map<string, number>();
    const act = (id: string, action: Record<string, unknown>) => { try { rules.applyAction(state, id, rules.parseAction({ turn: state.turns.turn, ...action }), now); return true; } catch { return false; } };
    const phase = (): string => state.turns.phase, step = () => {
      const node = state.house.nodes[state.wearer.node], since = now - kick.at - 200, tip = since < 0 || since > 900 ? 0 : (since < 200 ? since / 200 : 1 - (since - 200) / 700) * kick.tip * .2 * Math.PI / 180, jolting = since >= 0 && since < 200;
      let yaw = 0, pitch = tip; if (look && now < look.until) { const dx = look.x - node.x, dy = look.y - node.y - 1.6, dz = look.z - node.z; yaw = Math.atan2(-dx, -dz); pitch += Math.asin(dy / Math.hypot(dx, dy, dz)); }
      inputs.set('hs', packPose({ ...restPose('standin'), worn: true, head: { p: [node.x, node.y + 1.6, node.z], q: quatFromYawPitch(yaw, pitch) }, jolt: jolting ? { turn: kick.tip, move: kick.recoil + kick.tip * Math.PI / 180 * .11 } : { turn: 0, move: 0 } }));
      now += 50; rules.tick(state, inputs, .05, now);
    };
    for (let guard = 0; guard < 20 && phase() !== 'finale' && into.turns < turns; guard++) {
      while (phase() !== 'ready') step();
      if (skill !== 'first-timer' && state.rookie) { state.rookie = false; state.config.turnMs = state.settings.seconds * 1000; }
      if (state.lesson) act('hs', { k: 'skip' }); act('hs', { k: 'start' }); into.turns++; seen = state.nextId; moveAt = now + 1500;
      const house = state.house, wearer = state.wearer, stood = new Set<number>(), known = new Set<number>(), fooled = new Map<number, boolean>(); let doorSeen = false;
      while (phase() === 'live') {
        step(); if (now < wearer.gooUntil || now < wearer.tiedUntil) into.stuck += 50;
        // What just happened, and what the wearer's head and eyes do about it.
        for (const event of state.events) {
          if (event.id < seen) continue;
          if (event.kind === 'sprung') { let roll = random(); const nerve = NERVES.find(item => (roll -= item[0]) < 0) ?? NERVES[0]; kick = { at: now, tip: nerve[1], recoil: nerve[2] }; }
          if (event.kind === 'reach' && state.grab && random() < me.glance) { const vent = house.vents[state.grab.vent]; look = { until: now + 2200, x: vent.x, y: vent.y, z: vent.z }; }
          if (event.kind === 'flinch') into.flinch.push(event.score ?? 0);
          if ((SOURCES as readonly string[]).includes(event.kind)) into.paid[event.kind === 'flinch' ? `flinch ${event.scare === 'pounce' ? 'pounce' : event.scare === 'bug' ? 'bug' : 'boo'}` : event.kind] = (into.paid[event.kind === 'flinch' ? `flinch ${event.scare === 'pounce' ? 'pounce' : event.scare === 'bug' ? 'bug' : 'boo'}` : event.kind] ?? 0) + (event.points ?? 0);
          const used = event.kind === 'placed' ? event.play! : event.kind === 'bugout' ? 'bug' : event.kind === 'reach' ? 'snatch' : event.kind === 'sprung' && event.scare === 'pounce' ? 'pounce' : event.kind === 'lever' || event.kind === 'dark' ? event.kind : null; if (used) into.used[used] = (into.used[used] ?? 0) + 1;
        }
        seen = state.nextId;
        // What the wearer has seen from where they stand. A fake cog is taken for a real one unless they spot the difference.
        stood.add(wearer.node); for (const cog of state.cogs) if (house.sees(wearer.node, cog, state.machines)) known.add(cog); if (house.sees(wearer.node, house.exit, state.machines)) doorSeen = true;
        for (const trap of state.traps) if (trap.kind === 'decoy' && !fooled.has(trap.id) && house.sees(wearer.node, trap.node, state.machines)) fooled.set(trap.id, random() > me.spot);
        // The wearer: toward the nearest cog they know of, else the nearest spot they have not stood on; a glove for what they notice in time.
        if (now >= moveAt && !state.openAt && now >= wearer.tiedUntil && now >= wearer.hopReadyAt && !(look && now < look.until && state.grab)) {
          moveAt = now + me.pace * (.7 + .6 * random());
          const { metres } = house.distances(wearer.node, state.machines), nearest = (nodes: number[]) => nodes.filter(node => node !== wearer.node && metres[node] < Infinity).sort((p, q) => metres[p] - metres[q])[0];
          const lures = state.traps.filter(trap => trap.kind === 'decoy' && fooled.get(trap.id)).map(trap => trap.node), wanted = [...state.cogs.filter(cog => known.has(cog)), ...lures];
          // With every cog in hand the house lights the way to the Great Door.
          const goal = state.awake ? house.exit : nearest(wanted) ?? nearest(house.nodes.map((_, at) => at).filter(at => !stood.has(at) && (at !== house.exit || doorSeen))) ?? nearest(state.cogs) ?? house.exit;
          const hops = house.hops(wearer.node, state.machines, now < wearer.gooUntil ? 1 : 2), path = house.route(wearer.node, goal, state.machines) ?? [wearer.node];
          const next = random() < me.lost ? hops[Math.floor(random() * hops.length)] : path[2] !== undefined && hops.includes(path[2]) && random() < me.long ? path[2] : path[1], beside = next === undefined ? [] : [next, ...house.nextTo(next, state.machines)], here = house.nodes[wearer.node];
          const trap = state.traps.find(item => item.kind === 'decoy' ? fooled.get(item.id) === false && beside.includes(item.node) : item.kind === 'boo' && beside.includes(item.node)), peeking = state.gremlins.find(gremlin => now < gremlin.peekUntil && atVent(gremlin, now) && house.sees(wearer.node, house.vents[gremlin.vent].node, state.machines));
          const bug = state.bugs.find(item => !item.flippedAt && Math.hypot(item.x - here.x, item.z - here.z) < 4);
          if (trap && now >= wearer.bonkReadyAt && random() < (trap.kind === 'boo' ? me.spot * .5 : .7)) act('hs', { k: 'bonk', hit: 'trap', id: trap.id });
          else if (bug && now >= wearer.bonkReadyAt && random() < me.spot) act('hs', { k: 'bonk', hit: 'bug', id: bug.id });
          else if (peeking && now >= wearer.bonkReadyAt && random() < me.whack) act('hs', { k: 'bonk', hit: 'gremlin', id: peeking.id });
          else if (next !== undefined) act('hs', { k: 'hop', node: next });
        }
        // The phones: whoever holds a paw thinks like the computer gremlin, every few seconds; their packmates wind.
        for (const gremlin of state.gremlins) {
          if (gremlin.bot) continue;
          const mine = state.bugs.find(item => item.by === gremlin.id); if (mine) inputs.set(gremlin.paw, steerBug(house, mine, wearer.node, state.machines)); else inputs.delete(gremlin.paw);
          for (const member of gremlin.members) if (member !== gremlin.paw && now % 1000 === 0 && random() < .5) act(member, { k: 'wind' });
          if (now < (thinkAt.get(gremlin.id) ?? 0)) continue;
          thinkAt.set(gremlin.id, now + 2500 + random() * 3500); if (now < gremlin.dazedUntil || !atVent(gremlin, now)) continue;
          const idea = think({ house, vent: gremlin.vent, energy: gremlin.energy, wearer: wearer.node, cogs: state.cogs, machines: state.machines, traps: state.traps, own: state.traps.filter(trap => trap.by === gremlin.id).length, scares: !state.gentle, darkReady: now >= state.darkReadyAt, leverReady: id => now >= state.leverReadyAt[id], bugReady: now >= gremlin.bugReadyAt && !state.bugs.some(bug => bug.by === gremlin.id), pounceReady: now >= gremlin.pounceReadyAt && !state.sprung,
            snatchReady: wearer.cogs > 0 && !state.openAt && !state.grab && now >= state.snatchReadyAt && state.snatches < TUNING.maxSnatches, stuck: now < wearer.gooUntil || now < wearer.tiedUntil, random });
          if (idea) act(gremlin.paw, idea);
        }
      }
      const recap = state.recap!; if (recap.escaped) into.out.push(recap.ms / 1000); into.cogs.push(recap.cogs); into.wearer.push(recap.score); for (const gremlin of state.gremlins) into.gremlin.push(gremlin.points);
      while (phase() === 'recap') step();
    }
  }
}
const row = (label: string, t: Tally) => `${label.padEnd(34)} ${String(Math.round(t.out.length / t.turns * 100)).padStart(3)}%   ${String(Math.round(median(t.out))).padStart(3)} s   ${mean(t.cogs).toFixed(1)}   ${String(Math.round(mean(t.wearer))).padStart(3)}   ${mean(t.gremlin).toFixed(1).padStart(5)}   ${String(Math.round(mean(t.flinch))).padStart(3)}   ${String(Math.round(t.stuck / t.turns / 1000)).padStart(3)} s`;
const TURNS = Number(process.argv[2]) || 60, HEAD = `${''.padEnd(34)} out   median  cogs  wearer  each gremlin  flinch  stuck`, all = tally();
console.log(`Wall Gremlins balance, ${TURNS} turns a row, 150-second turns (a first-timer's is 180, and their gremlins refill a quarter slower). "out" is the share of turns that end through the Great Door.\n`);
for (const house of HOUSES) {
  console.log(`${house.name}\n${HEAD}`);
  for (const people of [1, 2, 3, 4, 6, 8, 9, 20, 63]) { const t = tally(); play(people, 'regular', { house: house.id }, TURNS, t); console.log(row(`${people} ${people === 1 ? 'person ' : 'people'} (${people < 3 ? 2 : Math.min(8, people - 1)} gremlins${people > 9 ? ' in packs' : ''}), regular`, t)); for (const key of Object.keys(t.paid)) all.paid[key] = (all.paid[key] ?? 0) + t.paid[key]; for (const key of Object.keys(t.used)) all.used[key] = (all.used[key] ?? 0) + t.used[key]; all.turns += t.turns; }
  for (const skill of ['first-timer', 'sharp'] as const) { const t = tally(); play(5, skill, { house: house.id }, TURNS, t); console.log(row(`5 people, ${skill}`, t)); }
  const gentle = tally(); play(5, 'regular', { house: house.id, scares: false }, TURNS, gentle); console.log(row('5 people, regular, gentle rules', gentle)); console.log();
}
console.log(`What each trick paid a regular wearer's gremlins, over ${all.turns} turns:\n${'trick'.padEnd(10)} cost  uses a turn  points a use  points per energy`);
const paid = (kind: string) => kind === 'boo' ? all.paid['flinch boo'] ?? 0 : kind === 'pounce' ? all.paid['flinch pounce'] ?? 0 : kind === 'bug' ? (all.paid.caught ?? 0) + (all.paid['flinch bug'] ?? 0) : kind === 'snatch' ? all.paid.snatched ?? 0 : all.paid[kind] ?? 0;
for (const kind of USES) { const uses = all.used[kind] ?? 0, cost = PLAYS[kind].cost; console.log(`${kind.padEnd(10)} ${String(cost).padStart(3)}  ${(uses / all.turns).toFixed(2).padStart(10)}  ${(paid(kind) / Math.max(1, uses)).toFixed(2).padStart(11)}  ${kind === 'dark' ? '   (bonus on scares)' : (paid(kind) / Math.max(1, uses) / cost).toFixed(2).padStart(15)}`); }
console.log(`combos paid ${((all.paid.combo ?? 0) / all.turns).toFixed(2)} a turn. Of ${all.used.snatch ?? 0} snatches, ${Math.round((all.paid.snatched ?? 0) / TUNING.snatchPoints)} took a cog and ${Math.round((all.paid.spotted ?? 0) / TUNING.spotPoints)} were caught by a look. ${COGS} cogs a house.`);
