import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrNextWearer, xrRemainingMs, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurnEvent, type XrTurns } from '../../../party-xr/src/index';
import { steerBug, think } from './bot';
import { FLINCH, calibrated, flinchScore, headPeaks, headSample, remember, type HeadPeaks, type HeadSample } from './flinch';
import { COGS, headingTo, random, type House } from './house';
import { HOUSES } from './houses/index';
import { BOO_KINDS, CHARM_KINDS, DEFAULT_SETTINGS, MAX_GREMLINS, PACK_NAMES, PLAYS, SCARE_NAMES, TRAP_KINDS, TUNING, atVent, type Action, type Award, type Bug, type Calibration, type Charm, type GameEvent, type Gremlin, type Held, type Lesson, type PlayKind, type ScareKind, type Settings, type Standing, type Trap, type TrapKind, type View } from './model';
import { DEFAULT_TUNING, cleanTuning, type Tuning } from './tuning';

type LiveGremlin = Omit<Gremlin, 'energy' | 'wind'> & { energy: number; members: string[]; windAt: Record<string, number>; scouts: Map<string, { vent: number; at: number }>; nextBotAt: number; bugReadyAt: number; pounceReadyAt: number };
type LiveBug = Bug & { caught: boolean };
type OpenFlinch = { id: number; by: string; paw: string; scare: ScareKind; at: number; dark: boolean };
type LiveCal = Calibration & { samples: HeadSample[]; from: number; look: HeadPeaks | null; jumps: number[] };
/** What a room keeps between platform rounds: time with the paw, who has worn the glasses, who knows the ropes, the owner's numbers. */
type Memory = { drove: Map<string, number>; wore: Map<string, number>; taught: Set<string>; seasoned: Set<string>; gentle: Set<string>; charm: Map<string, Charm>; tuning: Partial<Tuning>; seen: string; house: number };
type Tally = { best: { wearer: string; by: string; score: number; scare: ScareKind } | null; bonked: Map<string, number>; snatched: Map<string, number>; glove: Map<string, number> };
export type State = {
  seed: number; random(): number; settings: Settings; headsetId: string; solo: boolean; memory: Memory; tuning: Tuning; rev: number; sawAr: boolean;
  people: { id: string; name: string; color: string; connected: boolean }[]; packs: Map<string, number>;
  turns: XrTurns; config: XrTurnConfig; clock: number; pose: XrPose | null; head: HeadSample[]; waitSince: number; gentle: boolean; rookie: boolean; charm: Charm | null;
  house: House; machines: number[]; moved: number[]; movedFrom: number[]; leverReadyAt: number[];
  cogs: number[]; wearer: View['wearer']; traps: Trap[]; bugs: LiveBug[]; gremlins: LiveGremlin[]; nextId: number;
  darkUntil: number; darkReadyAt: number; awake: boolean; openAt: number; grab: View['grab']; snatches: number; snatchReadyAt: number;
  sprung: View['sprung']; flinches: OpenFlinch[]; flinch: View['flinch']; bonk: View['bonk']; events: GameEvent[]; lastHit: { by: string; at: number } | null;
  lesson: Lesson | null; cal: LiveCal | null; turnBest: NonNullable<View['recap']>['best'];
  recap: View['recap']; results: Map<string, { escapeMs: number | null; cogs: number; escapeScore: number }>; mischief: Map<string, number>; tally: Tally; awards: Award[];
  complete: boolean;
};
const ROOMS = new Map<string, Memory>();
/** For tests: a room that has never played. */
export const forgetRooms = () => ROOMS.clear();
function remembered(roomId: string): Memory {
  const memory = ROOMS.get(roomId) ?? { drove: new Map(), wore: new Map(), taught: new Set(), seasoned: new Set(), gentle: new Set(), charm: new Map(), tuning: {}, seen: '{}', house: -1 };
  ROOMS.delete(roomId); ROOMS.set(roomId, memory); if (ROOMS.size > 200) ROOMS.delete(ROOMS.keys().next().value!);
  return memory;
}
const fail = (reason: string): never => { throw new Error(reason); };
const BOTS = computerPlayers(6), DEG = 180 / Math.PI;
const who = (state: State, id: string | null) => state.people.find(person => person.id === id) ?? BOTS.find(bot => bot.id === id) ?? state.gremlins.find(gremlin => gremlin.id === id) ?? { name: id === state.headsetId ? 'You' : 'Nobody', color: '#ffd24a' };
function note(state: State, nowMs: number, event: Omit<GameEvent, 'id' | 'at'>) { state.events.push({ id: state.nextId++, at: nowMs, ...event }); if (state.events.length > 10) state.events.shift(); }
const gremlinOf = (state: State, id: string) => state.gremlins.find(item => item.id === id);
const bump = (map: Map<string, number>, id: string, by = 1) => map.set(id, (map.get(id) ?? 0) + by);
const near = (state: State, vent: number) => { const spot = state.house.vents[vent].node; return state.wearer.node === spot || state.house.nextTo(spot, state.machines).includes(state.wearer.node); };
function credit(state: State, gremlin: LiveGremlin, points: number) {
  gremlin.total += points;
  for (const member of gremlin.members) bump(state.mischief, member, points);
}
/**
 * Mischief that landed. Two different gremlins landing something within a few seconds of each other is a combo, and pays
 * both of them: the trap that catches a wearer sent round by someone else's lever, the snatch from a wearer in someone else's goo.
 */
function hit(state: State, by: string, points: number, nowMs: number) {
  const gremlin = gremlinOf(state, by); if (!gremlin) return;
  // A last-second scare can finish measuring after the turn's points have been paid.
  const add = (to: LiveGremlin, amount: number) => { to.points += amount; if (state.recap) credit(state, to, amount); };
  add(gremlin, Math.max(0, points));
  const last = state.lastHit, partner = last && last.by !== by && nowMs - last.at <= TUNING.comboMs ? gremlinOf(state, last.by) : null;
  if (partner) { add(gremlin, TUNING.comboPoints); add(partner, TUNING.comboPoints); note(state, nowMs, { kind: 'combo', by, with: partner.id, points: TUNING.comboPoints }); }
  // A combo is two hits, not a chain: the third in a row starts a new one.
  state.lastHit = partner ? null : { by, at: nowMs };
}
/** Who wears the glasses this evening: the people who have worn them least, in a seeded order. */
function wearingOrder(state: Pick<State, 'people' | 'memory' | 'settings' | 'solo' | 'headsetId'>, seed: number) {
  if (state.solo) return [state.headsetId];
  const present = state.people.filter(person => person.connected);
  return xrTurnOrder((present.length ? present : state.people).map(person => person.id), seed).map((id, at) => ({ id, at })).sort((a, b) => (state.memory.wore.get(a.id) ?? 0) - (state.memory.wore.get(b.id) ?? 0) || a.at - b.at).slice(0, state.settings.wearers).map(item => item.id);
}

/** A fresh house and a fresh pack of gremlins for whoever wears the glasses next. */
function beginTurn(state: State, nowMs: number) {
  const wearer = xrWearer(state.turns)!, humans = state.people.filter(person => person.id !== wearer), memory = state.memory, before = JSON.stringify([state.house?.id, state.cogs, state.machines]);
  // The tour: the next house along, picking up where the room's last evening left off.
  memory.house = state.settings.house === 'tour' ? (memory.house + 1) % HOUSES.length : Math.max(0, HOUSES.findIndex(item => item.id === state.settings.house));
  const house = state.house = HOUSES[memory.house], start = house.nodes[house.start].room, here = house.nodes.map((node, at) => ({ node, at })).filter(item => item.node.room === start);
  // Never the same arrangement twice running.
  let layout = house.arrange((state.seed + state.turns.turn * 7919) >>> 0); for (let again = 1; JSON.stringify([house.id, layout.cogs, layout.machines]) === before; again++) layout = house.arrange((state.seed + state.turns.turn * 7919 + again * 104729) >>> 0);
  state.cogs = layout.cogs; state.machines = layout.machines; state.moved = house.machines.map(() => 0); state.movedFrom = [...layout.machines]; state.leverReadyAt = house.machines.map(() => 0);
  state.wearer = { node: house.start, from: house.start, hopAt: 0, hopReadyAt: 0, cogs: 0, score: 0, gooUntil: 0, tiedUntil: 0, bonkReadyAt: 0 };
  state.traps = []; state.bugs = []; state.darkUntil = 0; state.darkReadyAt = 0; state.awake = false; state.openAt = 0; state.sprung = null; state.grab = null; state.snatches = 0; state.snatchReadyAt = 0; state.flinches = []; state.flinch = null; state.bonk = null; state.recap = null; state.events = []; state.lastHit = null; state.turnBest = null;
  state.waitSince = nowMs; state.charm = null; state.cal = null; state.gentle = !state.settings.scares || memory.gentle.has(wearer);
  // A first turn in the glasses gets a longer clock; a second finds the gremlins quicker.
  state.rookie = !memory.seasoned.has(wearer); state.config.turnMs = state.settings.seconds * 1000 + (state.rookie ? TUNING.rookieMs : 0);
  // A first-time wearer is taught in the room they start in: a gremlin at its vent, a fake cog on its furthest spot.
  state.lesson = memory.taught.has(wearer) ? null : { step: 0, vent: house.vents.findIndex(vent => vent.room === start), node: here.reduce((best, item) => Math.hypot(item.node.x - house.nodes[house.start].x, item.node.z - house.nodes[house.start].z) > Math.hypot(best.node.x - house.nodes[house.start].x, best.node.z - house.nodes[house.start].z) ? item : best).at, trap: -1, doneAt: 0 };
  // One gremlin each while they fit in the walls; a bigger room is dealt into packs that share one.
  const shuffled = xrTurnOrder(humans.map(person => person.id), state.seed + state.turns.turn * 31), packed = humans.length > MAX_GREMLINS;
  // Deal the paw to the least-played drivers first. Short escapes and replays keep the same queue.
  if (packed) shuffled.sort((a, b) => (memory.drove.get(a) ?? 0) - (memory.drove.get(b) ?? 0));
  const cast: { id: string; name: string; color: string; bot: boolean; members: string[] }[] = packed
    ? PACK_NAMES.slice(0, MAX_GREMLINS).map(([name, color], at) => ({ id: `pack-${at + 1}`, name, color, bot: false, members: shuffled.filter((_, order) => order % MAX_GREMLINS === at) }))
    : [...humans.map(person => ({ id: person.id, name: person.name, color: person.color, bot: false, members: [person.id] })), ...(state.settings.bots === 'auto' ? computerPlayers(computerFill(humans.length, 2)) : []).map(bot => ({ id: bot.id, name: bot.name, color: bot.color, bot: true, members: [bot.id] }))];
  // Spread through the house, none of them in the room the wearer starts in.
  const homes = house.vents.map((vent, at) => ({ vent, at })).filter(item => item.vent.room !== start).map(item => item.at);
  state.gremlins = cast.map((gremlin, at) => { const vent = homes[(at * 5 + state.turns.turn * 3) % homes.length]; return { ...gremlin, size: gremlin.members.length, paw: gremlin.members[0], pawUntil: 0, windAt: {}, scouts: new Map(), energy: Math.max(TUNING.energyStartMin, Math.min(TUNING.energyStart, TUNING.startShare / cast.length)), points: 0, total: packed ? 0 : state.mischief.get(gremlin.id) ?? 0, vent, from: vent, leftAt: 0, arriveAt: 0, dazedUntil: 0, safeUntil: 0, peekUntil: 0, rattleUntil: 0, nextBotAt: Infinity, bugReadyAt: 0, pounceReadyAt: 0, rattleReadyAt: 0 }; });
  state.packs = new Map(state.gremlins.flatMap((gremlin, at) => gremlin.members.map(member => [member, at] as [string, number]))); state.rev++;
}
function nextPaw(members: string[], paw: string, here: (id: string) => boolean) {
  const index = members.indexOf(paw);
  for (let step = 1; step < members.length; step++) {
    const id = members[(index + step) % members.length];
    if (here(id)) return id;
  }
}
const pawMs = (state: State, gremlin: LiveGremlin) => Math.max(TUNING.pawMinMs, Math.min(TUNING.pawMaxMs, state.config.turnMs / gremlin.size));
// All screens count down to the same deadline. A solo learner can practise as long as they like.
function autoStartAt({ turns, cal, lesson, waitSince, solo }: State) {
  if (turns.phase !== 'ready' || cal) return null;
  const since = Math.max(turns.phaseAt, waitSince);
  if (!lesson) return since + XR_TURN_DEFAULTS.readyMs;
  const limit = solo ? null : since + 90000;
  if (lesson.step < 3) return limit;
  const chosenBy = Math.max(lesson.doneAt, since) + TUNING.lessonGoMs;
  return limit === null ? chosenBy : Math.min(limit, chosenBy);
}
/** The clock starts: the lesson's props are cleared away and the gremlins wake. */
function launch(state: State, nowMs: number, charm?: Charm) {
  const wearer = xrWearer(state.turns)!; if (!startXrTurn(state.turns, nowMs, state.config)) return false;
  state.charm = charm ?? state.memory.charm.get(wearer) ?? CHARM_KINDS[Math.floor(state.random() * CHARM_KINDS.length)]; state.memory.charm.set(wearer, state.charm); state.memory.taught.add(wearer);
  state.traps = []; state.lesson = null; state.cal = null; state.wearer.hopReadyAt = state.wearer.bonkReadyAt = nowMs + 400;
  // In a gentle turn the cheapest trap is goo: every gremlin can afford one from the first second, whatever the size of the room.
  state.gremlins.forEach((gremlin, at) => { gremlin.pawUntil = nowMs + pawMs(state, gremlin); gremlin.nextBotAt = nowMs + 2500 + at * 1700; if (state.gentle) gremlin.energy = Math.max(gremlin.energy, PLAYS.goo.cost); });
  return true;
}
function highlights(state: State) {
  const top = state.gremlins.reduce<LiveGremlin | null>((best, gremlin) => gremlin.points > (best?.points ?? 0) ? gremlin : best, null);
  return { best: state.turnBest, top: top && { name: top.name, color: top.color, points: top.points } };
}
/** Close the books on a turn: the wearer's result and everyone's mischief. */
function endTurn(state: State, escaped: boolean, nowMs: number, elapsedMs: number, remainingMs: number) {
  const wearer = xrWearer(state.turns) ?? state.turns.order[state.turns.index];
  for (const gremlin of state.gremlins) credit(state, gremlin, gremlin.points);
  const score = state.wearer.score + (escaped ? TUNING.escapeBase + Math.ceil(remainingMs / TUNING.escapeMsPerPoint) : 0);
  state.results.set(wearer, { escapeMs: escaped ? elapsedMs : null, cogs: state.wearer.cogs, escapeScore: score }); bump(state.memory.wore, wearer); state.memory.seasoned.add(wearer);
  state.recap = { wearerName: who(state, wearer).name, escaped, ms: elapsedMs, cogs: state.wearer.cogs, score, ...highlights(state) };
  state.bugs = []; state.grab = null; state.rev++;
  note(state, nowMs, { kind: escaped ? 'escape' : 'timeup', score: Math.round(elapsedMs / 1000) });
}
function standings(state: State): Standing[] {
  const seats = state.solo ? [{ id: state.headsetId, name: 'You', color: '#ffd24a' }] : state.people;
  const rows = seats.map(seat => { const result = state.results.get(seat.id), mischief = state.mischief.get(seat.id) ?? 0, escapeScore = result?.escapeScore ?? 0; return { id: seat.id, name: seat.name, color: seat.color, escapeMs: result?.escapeMs ?? null, cogs: result?.cogs ?? 0, escapeScore, mischief, total: escapeScore + mischief, wore: !!result, rank: 0 }; })
    .sort((a, b) => b.total - a.total || (a.escapeMs ?? Infinity) - (b.escapeMs ?? Infinity));
  rows.forEach((row, i) => { const prev = rows[i - 1]; row.rank = prev && row.total === prev.total && row.escapeMs === prev.escapeMs ? prev.rank : i + 1; });
  return rows;
}
/** The evening's honours: funny first, worthy second. */
function awards(state: State): Award[] {
  const out: Award[] = [], rows = standings(state), most = (map: Map<string, number>) => [...map].reduce<[string, number] | null>((best, entry) => entry[1] > (best?.[1] ?? 0) ? entry : best, null), tally = state.tally;
  const give = (title: string, id: string, detail: string) => { const person = who(state, id); out.push({ title, name: person.name, color: person.color, detail }); };
  if (tally.best && tally.best.score >= 12) give('Biggest jump', tally.best.wearer, `${tally.best.score} on the flinch meter, at ${who(state, tally.best.by).name}'s ${SCARE_NAMES[tally.best.scare]}`);
  const fastest = rows.filter(row => row.escapeMs !== null).sort((a, b) => a.escapeMs! - b.escapeMs!)[0]; if (fastest) give('Fastest out', fastest.id, `out in ${Math.round(fastest.escapeMs! / 1000)} seconds`);
  const chief = rows.filter(row => row.mischief > 0).sort((a, b) => b.mischief - a.mischief)[0]; if (chief) give('Chief gremlin', chief.id, `${chief.mischief} mischief`);
  const thief = most(tally.snatched); if (thief) give('Light fingers', thief[0], thief[1] === 1 ? 'picked a cog from a pocket' : `picked ${thief[1]} cogs from pockets`);
  const bonked = most(tally.bonked); if (bonked && bonked[1] > 1) give('Most bonked', bonked[0], `took the glove ${bonked[1]} times`);
  const glove = most(tally.glove); if (glove && glove[1] > 2) give('Glove of the night', glove[0], `landed ${glove[1]} bonks`);
  return out.slice(0, 5);
}
function react(state: State, events: readonly (XrTurnEvent | 'finale' | 'next')[], nowMs: number) {
  for (const event of events) {
    // The grace period was already added to endsAt, so do not award it twice.
    if (event === 'pause') state.turns.remainingMs = state.turns.endsAt - nowMs;
    if (event === 'timeout' || event === 'abandon') endTurn(state, false, nowMs, state.config.turnMs, 0);
    if (event === 'next') beginTurn(state, nowMs);
    if (event === 'finale') { state.recap = null; state.traps = []; state.bugs = []; state.sprung = null; state.lesson = null; state.cal = null; state.awards = awards(state); state.rev++; }
    if (event === 'done') state.complete = true;
  }
}
/** Keep the room clock for all screens. A tracking loss must not finish a pocket theft,
 * expire a shortcut or pass the paw. Move every active deadline by the same amount. */
function holdHouse(state: State, delay: number) {
  const later = (t: number) => t ? t + delay : 0;
  if (state.turns.phase === 'live') state.turns.endsAt += delay;
  for (const key of ['darkUntil', 'darkReadyAt', 'openAt', 'snatchReadyAt'] as const) state[key] = later(state[key]);
  for (const key of ['hopAt', 'hopReadyAt', 'bonkReadyAt', 'tiedUntil', 'gooUntil'] as const) state.wearer[key] = later(state.wearer[key]);
  for (const g of state.gremlins) {
    for (const key of ['pawUntil', 'leftAt', 'arriveAt', 'dazedUntil', 'safeUntil', 'peekUntil', 'rattleUntil', 'rattleReadyAt', 'nextBotAt', 'pounceReadyAt', 'bugReadyAt'] as const) g[key] = later(g[key]);
    for (const scout of g.scouts.values()) scout.at += delay;
    for (const id of Object.keys(g.windAt)) g.windAt[id] += delay;
  }
  for (const bug of state.bugs) { bug.until += delay; bug.flippedAt = later(bug.flippedAt); }
  if (state.grab) { state.grab.at += delay; state.grab.until += delay; }
  if (state.lastHit) state.lastHit.at += delay;
  state.moved = state.moved.map(later); state.leverReadyAt = state.leverReadyAt.map(later);
}
/** Something jumps out: it goes on stage and the flinch meter opens. */
function scare(state: State, kind: ScareKind, by: string, node: number, vent: number, nowMs: number) {
  const id = state.nextId++; state.sprung = { id, kind, node, vent, at: nowMs, by };
  state.flinches.push({ id, by, paw: gremlinOf(state, by)?.paw ?? by, scare: kind, at: nowMs, dark: nowMs < state.darkUntil }); note(state, nowMs, { kind: 'sprung', by, scare: kind, node });
}
function spring(state: State, trap: Trap, nowMs: number) { state.traps.splice(state.traps.indexOf(trap), 1); scare(state, trap.boo!, trap.by, trap.node, 0, nowMs); }
/** The wearer arrives at a hop spot and meets whatever is there. Only the landing counts: a long hop clears what it passes. */
function land(state: State, node: number, nowMs: number) {
  const wearer = state.wearer, house = state.house, hold = state.charm === 'galoshes' ? .5 : 1; wearer.from = wearer.node; wearer.node = node; wearer.hopAt = nowMs;
  const trap = state.traps.find(item => item.node === node), cog = state.cogs.indexOf(node);
  if (cog >= 0) {
    state.cogs.splice(cog, 1); wearer.cogs++; wearer.score += TUNING.cogPoints; note(state, nowMs, { kind: 'cog', node, score: wearer.cogs });
    if (wearer.cogs >= COGS) { state.awake = true; note(state, nowMs, { kind: 'awake' }); }
  }
  if (trap?.kind === 'goo') { state.traps.splice(state.traps.indexOf(trap), 1); wearer.gooUntil = nowMs + TUNING.gooMs * hold; hit(state, trap.by, TUNING.gooPoints, nowMs); note(state, nowMs, { kind: 'goo', by: trap.by, points: TUNING.gooPoints, node }); }
  if (trap?.kind === 'decoy') { state.traps.splice(state.traps.indexOf(trap), 1); state.turns.endsAt -= TUNING.decoyPenaltyMs; hit(state, trap.by, TUNING.decoyPoints, nowMs); note(state, nowMs, { kind: 'decoy', by: trap.by, points: TUNING.decoyPoints, score: TUNING.decoyPenaltyMs / 1000, node }); }
  wearer.hopReadyAt = nowMs + (nowMs < wearer.gooUntil ? TUNING.gooCooldownMs : state.tuning.pinch);
  // A boo trap springs when the wearer lands on its spot or the next one along: one at a time, so each gets its moment.
  const beside = house.nextTo(node, state.machines), boo = state.sprung ? undefined : state.traps.find(item => item.kind === 'boo' && (item.node === node || beside.includes(item.node)));
  if (boo) spring(state, boo, nowMs);
  if (node !== house.exit || state.openAt) return;
  if (!state.awake) note(state, nowMs, { kind: 'locked', score: COGS - wearer.cogs });
  else { state.openAt = nowMs; note(state, nowMs, { kind: 'open' }); }
}
/** The glove flies at nothing: along the wearer's ray, or straight ahead. */
function miss(state: State, nowMs: number) {
  const ray = state.pose?.ray, node = state.house.nodes[state.wearer.node], at = ray ? [ray.o[0] + ray.d[0] * 3, ray.o[1] + ray.d[1] * 3, ray.o[2] + ray.d[2] * 3] : [node.x, node.y + 1.4, node.z - 2];
  state.bonk = { id: state.nextId++, at: nowMs, hit: 'nothing', x: at[0], y: at[1], z: at[2] }; note(state, nowMs, { kind: 'bonk', hit: 'nothing' });
}
/** The wearer's glove. A miss is not an error: the glove still flies, and the cooldown still runs. */
function bonk(state: State, action: Extract<Action, { k: 'bonk' }>, nowMs: number) {
  const wearer = state.wearer, house = state.house, here = wearer.node, quick = state.charm === 'glove', person = xrWearer(state.turns)!;
  const at = (target: NonNullable<View['bonk']>['hit'], x: number, y: number, z: number) => { state.bonk = { id: state.nextId++, at: nowMs, hit: target, x, y, z }; bump(state.tally.glove, person); };
  if (nowMs < wearer.bonkReadyAt) fail('The glove is still winding back.');
  wearer.bonkReadyAt = nowMs + TUNING.bonkCooldownMs * (quick ? .5 : 1);
  if (action.hit === 'gremlin') {
    const gremlin = gremlinOf(state, action.id), vent = gremlin && house.vents[gremlin.vent];
    if (gremlin && vent && atVent(gremlin, nowMs) && nowMs >= gremlin.safeUntil && house.sees(here, vent.node, state.machines)) {
      gremlin.dazedUntil = nowMs + TUNING.dazeMs + (quick ? 3000 : 0); gremlin.safeUntil = gremlin.dazedUntil + TUNING.safeMs; gremlin.peekUntil = 0; gremlin.energy = Math.max(0, gremlin.energy - TUNING.bonkEnergy); wearer.score += TUNING.bonkPoints; bump(state.tally.bonked, gremlin.paw);
      // A thief with a glove in its face lets go.
      if (state.grab?.by === gremlin.id) { state.grab = null; state.snatchReadyAt = nowMs + TUNING.snatchCooldownMs; }
      at('gremlin', vent.x + vent.nx * .2, vent.y, vent.z + vent.nz * .2); note(state, nowMs, { kind: 'bonk', by: gremlin.id, hit: 'gremlin', points: TUNING.bonkPoints, node: vent.node }); return;
    }
  } else if (action.hit === 'trap') {
    const trap = state.traps.find(item => item.id === action.id);
    if (trap && trap.kind !== 'goo' && house.sees(here, trap.node, state.machines)) {
      const node = house.nodes[trap.node], room = house.room[node.room], spot = house.propSpots[trap.node];
      state.traps.splice(state.traps.indexOf(trap), 1); wearer.score += TUNING.defusePoints;
      if (trap.kind === 'decoy') at('decoy', node.x, node.y + 1.25, node.z); else at('boo', spot[0], trap.boo === 'spider' ? room.y + room.h - .25 : room.y + .5, spot[1]);
      note(state, nowMs, { kind: 'bonk', by: trap.by, hit: trap.kind === 'decoy' ? 'decoy' : 'boo', points: TUNING.defusePoints, node: trap.node }); return;
    }
  } else if (action.hit === 'bug') {
    const bug = state.bugs.find(item => item.id === action.id);
    if (bug && !bug.flippedAt && Math.hypot(bug.x - house.nodes[here].x, bug.z - house.nodes[here].z) < TUNING.bonkReach) {
      bug.flippedAt = nowMs; bug.until = Math.min(bug.until, nowMs + 1600); wearer.score += TUNING.bonkPoints;
      at('bug', bug.x, bug.y + .25, bug.z); note(state, nowMs, { kind: 'bonk', by: bug.by, hit: 'bug', points: TUNING.bonkPoints }); return;
    }
  }
  miss(state, nowMs);
}
/** Before the clock starts the wearer may try things out in the room they start in. A first-timer is led through it. */
function practise(state: State, action: Extract<Action, { k: 'hop' | 'bonk' }>, nowMs: number) {
  const house = state.house, wearer = state.wearer, lesson = state.lesson, learned = (step: 1 | 2 | 3) => { lesson!.step = step; note(state, nowMs, { kind: 'lesson', score: step }); };
  if (action.k === 'hop') {
    if (nowMs < wearer.hopReadyAt) fail('Still landing.');
    if (house.nodes[action.node].room !== house.nodes[house.start].room || !house.hops(wearer.node, state.machines, 2, state.tuning.reach).includes(action.node)) fail('Not until your turn starts.');
    if (state.traps.some(trap => trap.node === action.node)) fail('Pop the fake first: point at it and pinch.');
    Object.assign(wearer, { from: wearer.node, node: action.node, hopAt: nowMs, hopReadyAt: nowMs + state.tuning.pinch });
    if (lesson?.step === 0) learned(1);
    return;
  }
  if (nowMs < wearer.bonkReadyAt) fail('The glove is still winding back.');
  wearer.bonkReadyAt = nowMs + TUNING.bonkCooldownMs;
  if (lesson?.step === 1 && action.hit === 'gremlin' && action.id === 'lesson') {
    const vent = house.vents[lesson.vent]; state.bonk = { id: state.nextId++, at: nowMs, hit: 'gremlin', x: vent.x + vent.nx * .2, y: vent.y, z: vent.z + vent.nz * .2 };
    // The fake goes as far from where they stand now as the room allows: never under their own feet.
    const at = house.nodes[wearer.node], far = (index: number) => index === wearer.node || house.nodes[index].room !== at.room ? -1 : Math.hypot(house.nodes[index].x - at.x, house.nodes[index].z - at.z);
    lesson.node = house.nodes.reduce((best, _, index) => far(index) > far(best) ? index : best, lesson.node);
    lesson.trap = state.nextId++; state.traps.push({ id: lesson.trap, kind: 'decoy', node: lesson.node, by: 'lesson' }); note(state, nowMs, { kind: 'bonk', hit: 'gremlin', node: vent.node }); learned(2);
  } else if (lesson?.step === 2 && action.hit === 'trap' && action.id === lesson.trap) {
    const node = house.nodes[lesson.node]; state.bonk = { id: state.nextId++, at: nowMs, hit: 'decoy', x: node.x, y: node.y + 1.25, z: node.z };
    state.traps = []; lesson.doneAt = nowMs; state.memory.taught.add(xrWearer(state.turns)!); note(state, nowMs, { kind: 'bonk', hit: 'decoy', node: lesson.node }); learned(3);
  } else miss(state, nowMs);
}
/** Each scout gets one vote. Most votes wins, then the most recent signal. Clear stale suggestions between drivers. */
function routePick(scouts: LiveGremlin['scouts'], now: number) {
  if (!scouts.size) return;
  const counts = new Map<number, number>();
  let votes = 0, vent = -1;
  for (const pick of scouts.values()) {
    if (now - pick.at >= TUNING.signalMs) continue;
    const total = (counts.get(pick.vent) ?? 0) + 1;
    counts.set(pick.vent, total);
    if (total >= votes) { vent = pick.vent; votes = total; }
  }
  return votes ? { vent, votes } : undefined;
}
/** A gremlin runs to another vent. */
function go(state: State, gremlin: LiveGremlin, vent: number, nowMs: number) {
  if (nowMs < gremlin.dazedUntil) fail('Still seeing stars.');
  if (!atVent(gremlin, nowMs)) fail('Already on the move.');
  if (state.grab?.by === gremlin.id) fail('Your paw is in their pocket.');
  if (!state.house.vents[vent]) fail('No such vent in this house.');
  if (vent === gremlin.vent) return;
  const shortcut = routePick(gremlin.scouts, nowMs)?.vent === vent;
  gremlin.scouts.clear();
  Object.assign(gremlin, { from: gremlin.vent, vent, leftAt: nowMs, arriveAt: nowMs + Math.max(400, state.house.crawl(gremlin.vent, vent).total / TUNING.scurry * 1000 * (shortcut ? 1 - TUNING.shortcut : 1)), peekUntil: 0 });
}
/** Where a stolen cog goes: the free cog spot furthest from the wearer that they can still walk to. */
function hidingPlace(state: State) {
  const house = state.house, { metres } = house.distances(state.wearer.node, state.machines);
  return house.cogSpots.filter(spot => !state.cogs.includes(spot) && spot !== state.wearer.node && metres[spot] < Infinity && !state.traps.some(trap => trap.node === spot)).sort((a, b) => metres[b] - metres[a])[0];
}
/** A gremlin spends energy. Shared by people's phones and the computer gremlins; throws the sentence the phone shows. */
function play(state: State, gremlin: LiveGremlin, kind: PlayKind, node: number, nowMs: number) {
  const house = state.house, cost = PLAYS[kind].cost, wearer = state.wearer, vent = house.vents[gremlin.vent], by = gremlin.id;
  if (nowMs < gremlin.dazedUntil) fail('Still seeing stars.');
  if (gremlin.energy < cost) fail(`${PLAYS[kind].name} costs ${cost} energy.`);
  if (kind === 'dark') {
    if (nowMs < state.darkReadyAt) fail('The lights were just out. Give it a moment.');
    state.darkUntil = nowMs + TUNING.darkMs; state.darkReadyAt = nowMs + TUNING.darkCooldownMs; note(state, nowMs, { kind: 'dark', by });
    gremlin.energy -= cost; return;
  }
  // Everything else is done through the grille, in the room it looks into.
  if (!atVent(gremlin, nowMs)) fail('Get to a vent first.');
  if (kind === 'rattle') {
    if (nowMs < gremlin.rattleReadyAt) fail('That grille is still rattling.');
    gremlin.rattleReadyAt = nowMs + TUNING.rattleMs; gremlin.rattleUntil = nowMs + 700; note(state, nowMs, { kind: 'rattle', by, node: vent.node }); return;
  }
  if (kind === 'lever') {
    const id = house.machineAt(gremlin.vent), machine = house.machines[id] ?? fail('There is no machine in this room.'), next = house.pulled(state.machines, id);
    if (nowMs < state.leverReadyAt[id]) fail('That machine is still settling.');
    if (machine.clear && machine.rooms.includes(house.nodes[wearer.node].room)) fail('Not while they are standing on it.');
    // The house must stay solvable from where the wearer stands: every cog left, and the way out.
    if (!house.solvable(wearer.node, state.cogs, next)) fail('That would seal them in.');
    const points = Math.max(0, Math.min(TUNING.leverMaxPoints, Math.round((house.nextGoal(wearer.node, state.cogs, next).metres - house.nextGoal(wearer.node, state.cogs, state.machines).metres) / 2)));
    state.movedFrom[id] = state.machines[id]; state.machines = next; state.moved[id] = nowMs; state.leverReadyAt[id] = nowMs + TUNING.leverCooldownMs;
    if (points) hit(state, by, points, nowMs); note(state, nowMs, { kind: 'lever', by, machine: id, points, node: vent.node });
  } else if (kind === 'bug') {
    const spot = house.nodes[vent.node], from = house.nodes[wearer.node];
    if (state.bugs.some(bug => bug.by === by)) fail('Your clatterbug is still out.');
    if (nowMs < gremlin.bugReadyAt) fail('Still winding the next one up.');
    if (Math.hypot(spot.x - from.x, spot.z - from.z) < 2.5) fail('Too close. Wind it up further off.');
    state.bugs.push({ id: state.nextId++, by, x: spot.x, y: spot.y, z: spot.z, yaw: headingTo(spot.x, spot.z, from.x, from.z), until: nowMs + TUNING.bugMs, flippedAt: 0, caught: false });
    note(state, nowMs, { kind: 'bugout', by, node: vent.node });
  } else if (kind === 'pounce') {
    if (state.gentle) fail('Jump scares are switched off for this turn.');
    if (nowMs < gremlin.pounceReadyAt) fail('Catch your breath first.');
    if (!near(state, gremlin.vent)) fail('They are not close enough to your vent.');
    if (state.sprung) fail('Let the last scare finish.');
    gremlin.pounceReadyAt = nowMs + TUNING.pounceCooldownMs; scare(state, 'pounce', by, vent.node, gremlin.vent, nowMs);
  } else if (kind === 'snatch') {
    if (!wearer.cogs || state.openAt) fail('They have no cog to take.');
    if (state.snatches >= TUNING.maxSnatches) fail('They have sewn their pockets shut.');
    if (state.grab || nowMs < state.snatchReadyAt) fail('They are watching their pockets. Give it a moment.');
    if (!near(state, gremlin.vent)) fail('They are not close enough to your vent.');
    if (hidingPlace(state) === undefined) fail('There is nowhere to hide it.');
    state.grab = { id: state.nextId++, by, vent: gremlin.vent, at: nowMs, until: nowMs + TUNING.snatchMs, seen: 0 }; note(state, nowMs, { kind: 'reach', by, node: vent.node });
  } else {
    if (kind === 'boo' && state.gentle) fail('Jump scares are switched off for this turn.');
    if (!house.nodes[node] || house.nodes[node].room !== vent.room) fail('You can only reach into the room your vent looks into.');
    if (node === wearer.node) fail('Not right under their feet.');
    if (node === house.exit) fail('Not on the doorstep of the Great Door.');
    if (state.traps.some(trap => trap.node === node)) fail('Something is already there.');
    if (kind === 'decoy' && state.cogs.includes(node)) fail('There is a real cog there already.');
    if (state.traps.filter(trap => trap.by === by).length >= TUNING.maxOwn) fail(`You already have ${TUNING.maxOwn} traps out.`);
    if (kind === 'decoy' && state.traps.filter(trap => trap.kind === 'decoy').length >= TUNING.maxDecoys) fail('Two fake cogs are plenty.');
    state.traps.push({ id: state.nextId++, kind, node, by, ...(kind === 'boo' ? { boo: BOO_KINDS[Math.floor(state.random() * BOO_KINDS.length)] } : {}) });
    note(state, nowMs, { kind: 'placed', by, play: kind, node });
  }
  // Whatever it was, it was done with a paw through the grille: the gremlin shows itself for a moment.
  gremlin.energy -= cost; gremlin.peekUntil = Math.max(gremlin.peekUntil, nowMs + (kind === 'snatch' ? TUNING.snatchMs : TUNING.peekMs));
}
/** A paw in the wearer's pocket: stopped by a look or a hop away, otherwise the cog is gone, back into the house. */
function runGrab(state: State, dt: number, nowMs: number) {
  const grab = state.grab!, gremlin = gremlinOf(state, grab.by), vent = state.house.vents[grab.vent], pose = state.pose, done = () => { state.grab = null; state.snatchReadyAt = nowMs + TUNING.snatchCooldownMs; };
  if (!gremlin) { done(); return; }
  if (pose) {
    // Looking at it: the head's forward axis within the gaze cone of the grille.
    const [x, y, z, w] = pose.head.q, fx = -2 * (x * z + w * y), fy = -2 * (y * z - w * x), fz = -(1 - 2 * (x * x + y * y)), dx = vent.x - pose.head.p[0], dy = vent.y - pose.head.p[1], dz = vent.z - pose.head.p[2], d = Math.hypot(dx, dy, dz) || 1;
    if (Math.acos(Math.max(-1, Math.min(1, (fx * dx + fy * dy + fz * dz) / d))) * DEG <= state.tuning.gaze) grab.seen += dt * 1000;
  }
  if (grab.seen >= TUNING.spotMs) {
    gremlin.dazedUntil = nowMs + TUNING.dazeMs; gremlin.safeUntil = gremlin.dazedUntil + TUNING.safeMs; gremlin.peekUntil = 0; state.wearer.score += TUNING.spotPoints;
    note(state, nowMs, { kind: 'spotted', by: gremlin.id, points: TUNING.spotPoints, node: vent.node }); done(); return;
  }
  if (nowMs < grab.until) return;
  const spot = near(state, grab.vent) && state.wearer.cogs && !state.openAt ? hidingPlace(state) : undefined; done();
  if (spot === undefined) return;
  state.wearer.cogs--; state.cogs.push(spot); state.cogs.sort((a, b) => a - b); state.awake = false; state.snatches++; bump(state.tally.snatched, gremlin.paw);
  hit(state, gremlin.id, TUNING.snatchPoints, nowMs); note(state, nowMs, { kind: 'snatched', by: gremlin.id, points: TUNING.snatchPoints, node: spot, score: state.wearer.cogs });
}
/** Wind-up bugs: driven by the stick of whoever holds their gremlin's paw (or the computer), kept to the lanes the wearer can walk. */
function runBugs(state: State, inputs: ReadonlyMap<string, Held>, dt: number, nowMs: number) {
  const house = state.house, wearer = house.nodes[state.wearer.node], out = { x: 0, y: 0, z: 0 };
  for (const bug of state.bugs.slice()) {
    const owner = gremlinOf(state, bug.by);
    if (nowMs >= bug.until || !owner) { state.bugs.splice(state.bugs.indexOf(bug), 1); if (owner) owner.bugReadyAt = nowMs + TUNING.bugCooldownMs; continue; }
    if (bug.flippedAt || bug.caught) continue;
    const held = inputs.get(owner.paw), stick = owner.bot ? steerBug(house, bug, state.wearer.node, state.machines) : held && !Array.isArray(held) ? held : { sx: 0, sy: 0 };
    bug.yaw -= stick.sx * TUNING.bugTurn * dt;
    const speed = (stick.sy > 0 ? stick.sy : stick.sy * .5) * TUNING.bugSpeed * dt; house.onLane(bug.x - Math.sin(bug.yaw) * speed, bug.z - Math.cos(bug.yaw) * speed, state.machines, out);
    bug.x = out.x; bug.y = out.y; bug.z = out.z;
    if (Math.hypot(bug.x - wearer.x, bug.z - wearer.z) > TUNING.bugCatch || Math.abs(bug.y - wearer.y) > .5) continue;
    // Caught: laces tied, and (unless the turn is gentle) a fright that is scored like any other.
    bug.caught = true; bug.until = Math.min(bug.until, nowMs + 1300); state.wearer.tiedUntil = nowMs + TUNING.tiedMs * (state.charm === 'galoshes' ? .5 : 1); hit(state, bug.by, TUNING.tanglePoints, nowMs);
    note(state, nowMs, { kind: 'caught', by: bug.by, points: TUNING.tanglePoints, node: state.wearer.node });
    if (!state.gentle && !state.sprung) scare(state, 'bug', bug.by, state.wearer.node, 0, nowMs);
  }
}
/** Give the wearer the full choice time again after stopping or completing calibration. */
function stopCalibration(state: State, nowMs: number) {
  state.cal = null; state.waitSince = nowMs;
}
/** Look about calmly, then flinch in place on cue three times. */
function runCalibration(state: State, nowMs: number) {
  if (state.gentle || !state.pose?.worn) return stopCalibration(state, nowMs);
  const cal = state.cal!; cal.samples.push(headSample(nowMs, state.pose));
  if (nowMs < cal.until) return;
  const pause = () => { cal.step = 'wait'; cal.until = nowMs + 2500 + state.random() * 2000; };
  if (cal.step === 'look') { cal.look = headPeaks(cal.samples, cal.from, nowMs); pause(); }
  else if (cal.step === 'wait') { cal.step = 'boo'; cal.jumps.push(nowMs); cal.until = nowMs + 1500; note(state, nowMs, { kind: 'boo' }); }
  else if (cal.step === 'boo') {
    if (++cal.n < 3) { pause(); return; }
    const found = calibrated(cal.samples, cal.look!, cal.jumps); state.tuning = { ...state.tuning, ...found }; Object.assign(state.memory.tuning, found); state.rev++;
    // What the new numbers make of the same minute: the calmest look should be near nothing, the jumps well up the scale.
    let look = 0; for (let at = cal.from + 1000; at < cal.jumps[0] - 1500; at += 400) look = Math.max(look, flinchScore(cal.samples, at, state.tuning));
    cal.result = { look, jumps: cal.jumps.map(at => flinchScore(cal.samples, at, state.tuning)) }; cal.step = 'done'; cal.until = nowMs + 9000;
  } else stopCalibration(state, nowMs);
}
const whole = (value: unknown, limit: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < limit ? value as number : fail('Invalid action.');
const HOUSE_IDS = ['tour', ...HOUSES.map(house => house.id)], MOST_NODES = Math.max(...HOUSES.map(house => house.nodes.length)), MOST_VENTS = Math.max(...HOUSES.map(house => house.vents.length));

export const rules: GameRules<State, Held, Action, Settings, View, null> = {
  validateSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Settings must be an object.');
    const value = { ...DEFAULT_SETTINGS, ...raw as Partial<Settings> };
    if (Object.keys(value).some(key => !(key in DEFAULT_SETTINGS)) || ![60, 120, 150, 180].includes(value.seconds) || typeof value.scares !== 'boolean' || !['blink', 'glide'].includes(value.comfort) || !['auto', 'on', 'off'].includes(value.tvMap) || !['auto', 'off'].includes(value.bots) || !HOUSE_IDS.includes(value.house) || ![4, 8].includes(value.wearers) || !value.tuning || typeof value.tuning !== 'object' || Array.isArray(value.tuning)) throw new Error('Unknown Wall Gremlins setting.');
    return { seconds: value.seconds, scares: value.scares, comfort: value.comfort, tvMap: value.tvMap, bots: value.bots, house: value.house, wearers: value.wearers, tuning: cleanTuning(value.tuning) };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players, settings) {
    validateXrStart(players, { maxPeople: 63 });
    if (settings.bots === 'off' && players.length < 3) throw new Error('With computer gremlins off, this game needs the glasses and at least two people on phones.');
  },
  /** The headset holds its pose; a phone holds the stick that steers its clatterbug. */
  parseInput(raw) {
    if (raw === null) return null;
    if (Array.isArray(raw)) return packPose(unpackPose(raw));
    const value = raw as { sx?: unknown; sy?: unknown }, axis = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : fail('Invalid input.');
    return { sx: axis(value?.sx), sy: axis(value?.sy) };
  },
  neutralInput: () => null,
  parseAction(raw): Action {
    const value = raw as Record<string, unknown>;
    if (!value || typeof value !== 'object') throw new Error('Invalid action.');
    if (value.k === 'tune') return { k: 'tune', values: cleanTuning(value.values) };
    if (!Number.isInteger(value.turn)) throw new Error('Invalid action.');
    const turn = value.turn as number;
    if (value.k === 'pass' || value.k === 'again' || value.k === 'skip' || value.k === 'wind') return { k: value.k, turn };
    if (value.k === 'start') return value.charm === undefined ? { k: 'start', turn } : CHARM_KINDS.includes(value.charm as Charm) ? { k: 'start', turn, charm: value.charm as Charm } : fail('Invalid action.');
    if ((value.k === 'gentle' || value.k === 'calibrate') && typeof value.on === 'boolean') return { k: value.k, turn, on: value.on };
    if (value.k === 'hop') return { k: 'hop', turn, node: whole(value.node, MOST_NODES) };
    if (value.k === 'go' || value.k === 'signal') return { k: value.k, turn, vent: whole(value.vent, MOST_VENTS) };
    if (value.k === 'bonk') return value.hit === 'gremlin' && typeof value.id === 'string' && value.id.length < 80 ? { k: 'bonk', turn, hit: 'gremlin', id: value.id } : value.hit === 'trap' || value.hit === 'bug' ? { k: 'bonk', turn, hit: value.hit, id: whole(value.id, 1e9) } : value.hit === 'nothing' ? { k: 'bonk', turn, hit: 'nothing' } : fail('Invalid action.');
    if (value.k === 'play' && TRAP_KINDS.includes(value.kind as TrapKind)) return { k: 'play', turn, kind: value.kind as TrapKind, node: whole(value.node, MOST_NODES) };
    if (value.k === 'play' && (value.kind === 'lever' || value.kind === 'dark' || value.kind === 'bug' || value.kind === 'pounce' || value.kind === 'snatch' || value.kind === 'rattle')) return { k: 'play', turn, kind: value.kind };
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), solo = people.length === 0, memory = remembered(ctx.roomId), host = JSON.stringify(settings.tuning);
    // The host's numbers win when the host has just changed them; otherwise the room keeps what the glasses last set.
    if (host !== memory.seen) { Object.assign(memory.tuning, settings.tuning); memory.seen = host; }
    const state = { seed: ctx.seed >>> 0, random: random(ctx.seed ^ 0x51ed27), settings, headsetId: headset.id, solo, memory, tuning: { ...DEFAULT_TUNING, ...memory.tuning }, rev: 0, sawAr: false, people: people.map(person => ({ id: person.id, name: person.name, color: person.color, connected: true })),
      clock: ctx.nowMs, config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 9000, finaleMs: 60000, readyMs: 0 }, pose: null, head: [], cogs: [], machines: [], gremlins: [], nextId: 1, results: new Map(), mischief: new Map(), tally: { best: null, bonked: new Map(), snatched: new Map(), glove: new Map() }, awards: [], complete: false } as unknown as State;
    state.turns = createXrTurns(wearingOrder(state, ctx.seed), ctx.nowMs); beginTurn(state, ctx.nowMs); return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const turns = state.turns, wearer = xrWearer(turns), phase = turns.phase, glasses = playerId === state.headsetId, person = state.people.find(item => item.id === playerId), theirs = glasses || playerId === wearer, waiting = phase === 'handoff' || phase === 'ready';
    if (!glasses && !person) fail('You joined after the evening began. You are in from the next round.');
    // Whoever is tuning has the room's patience: the turn does not start itself, and nobody is moved on, until they have left the panel alone for a while.
    if (action.k === 'tune') { state.tuning = { ...state.tuning, ...action.values }; Object.assign(state.memory.tuning, action.values); state.waitSince = nowMs; state.rev++; return; }
    if (action.k === 'again') {
      if (phase !== 'finale') fail('The evening is not over yet.');
      state.results.clear(); state.mischief.clear(); state.tally = { best: null, bonked: new Map(), snatched: new Map(), glove: new Map() }; state.awards = [];
      restartXrTurns(turns, wearingOrder(state, state.seed + turns.turn), nowMs); beginTurn(state, nowMs); return;
    }
    if (action.turn !== turns.turn) fail('That turn is over.');
    if (action.k === 'calibrate') {
      if (!theirs) fail('Only the wearer can set the flinch meter.');
      if (!waiting) fail('Calibrate between turns.');
      if (!action.on) return stopCalibration(state, nowMs);
      if (state.gentle) fail('The flinch meter is off for gentle turns.');
      if (!state.pose?.worn) fail('Put the glasses on first.');
      state.cal = { step: 'look', n: 0, until: nowMs + 12000, result: null, samples: [], from: nowMs, look: null, jumps: [] }; return;
    }
    if (action.k === 'gentle') {
      if (!theirs) fail('Only the person who is up chooses that.'); if (!waiting) fail('Too late: the turn has started.');
      state.gentle = action.on || !state.settings.scares;
      if (state.gentle && state.cal) stopCalibration(state, nowMs);
      if (wearer) state.memory.gentle[action.on ? 'add' : 'delete'](wearer); return;
    }
    if (action.k === 'skip') { const lesson = state.lesson; if (!theirs || phase !== 'ready' || !lesson) fail('There is no lesson to skip.'); state.traps = []; lesson!.step = 3; lesson!.doneAt = nowMs; state.memory.taught.add(wearer!); return; }
    // The wearer's own phone can start the turn or pass the glasses on; in the glasses, picking a charm starts it.
    if (action.k === 'start') { if (glasses && phase === 'ready' && state.lesson && state.lesson.step < 3) fail('Finish the lesson first, or skip it.'); if (!theirs || !launch(state, nowMs, action.charm)) fail('Put the glasses on first; then the wearer starts the turn.'); return; }
    if (action.k === 'pass') {
      if (state.solo) fail('There is nobody to pass them to.');
      // Anybody may move things along once the room has waited long enough, or if the person who is up has gone.
      if (!theirs && nowMs - state.waitSince < TUNING.idleMs && state.people.find(item => item.id === wearer)?.connected) fail('Only the person who is up can pass the glasses on.');
      const moved = skipXrTurn(turns, nowMs, id => state.solo || !!state.people.find(person => person.id === id)?.connected) ?? fail('The turn has already started.'); bump(state.memory.wore, wearer!); react(state, [moved], nowMs); return;
    }
    if (phase === 'ready' && glasses && (action.k === 'hop' || action.k === 'bonk') && !state.cal) { practise(state, action, nowMs); return; }
    if (phase !== 'live') fail(phase === 'paused' ? 'Paused until the glasses are back on.' : 'Wait for the turn to start.');
    if (!state.pose?.worn) fail('Paused until the glasses are back on.');
    if (action.k === 'play' || action.k === 'go' || action.k === 'signal' || action.k === 'wind') {
      const gremlin = state.gremlins[state.packs.get(playerId) ?? -1];
      if (glasses || playerId === wearer || !gremlin) fail('The wearer cannot play gremlin.');
      if (action.k === 'signal') {
        if (gremlin.paw === playerId || gremlin.size < 2) fail('The driver follows signals from other scouts.');
        if (!state.house.vents[action.vent] || action.vent === gremlin.vent) fail('Scout a different vent.');
        const last = gremlin.scouts.get(playerId);
        if (last && nowMs - last.at < 750) fail('Your signal is still ringing.');
        gremlin.scouts.delete(playerId);
        gremlin.scouts.set(playerId, { vent: action.vent, at: nowMs });
        gremlin.windAt[playerId] = nowMs;
        return;
      }
      if (action.k === 'wind') { gremlin.windAt[playerId] = nowMs; return; }
      if (gremlin.paw !== playerId && !(action.k === 'play' && action.kind === 'rattle')) fail(`${who(state, gremlin.paw).name} has the paw. Wind the spring!`);
      if (action.k === 'go') go(state, gremlin, action.vent, nowMs); else play(state, gremlin, action.kind, 'node' in action ? action.node : -1, nowMs);
      return;
    }
    if (!glasses) fail('Only the glasses move through the house.');
    if (state.openAt) fail('The Great Door is opening.');
    if (action.k === 'bonk') { bonk(state, action, nowMs); return; }
    if (nowMs < state.wearer.tiedUntil) fail('Your laces are tied together.');
    if (nowMs < state.wearer.hopReadyAt) fail('Still landing.');
    if (!state.house.hops(state.wearer.node, state.machines, nowMs < state.wearer.gooUntil ? 1 : 2, state.tuning.reach).includes(action.node)) fail('You cannot hop there.');
    land(state, action.node, nowMs);
  },
  tick(state, inputs, dt, nowMs) {
    const raw = inputs.get(state.headsetId), turns = state.turns; state.pose = Array.isArray(raw) ? unpackPose(raw) : null;
    if (turns.phase === 'paused' || turns.phase === 'live' && turns.lostSince !== null) {
      holdHouse(state, nowMs - state.clock);
      dt = 0;
    }
    state.clock = nowMs;
    if (state.pose?.worn) { remember(state.head, headSample(nowMs, state.pose)); if (state.pose.mode === 'ar') state.sawAr = true; }
    else if (turns.phase === 'live') {
      // Removing the glasses or losing tracking is not a flinch. Never replay a scare on re-entry.
      state.head.length = 0; state.flinches.length = 0; state.sprung = null;
    }
    // A closed flinch window becomes points for the gremlin behind the scare, and a replay for the TV.
    for (const flinch of state.flinches.filter(item => nowMs > item.at + FLINCH.toMs)) {
      const score = flinchScore(state.head, flinch.at, state.tuning), points = Math.round(score / 10 * (flinch.dark ? TUNING.darkBonus : 1)), from = state.head.find(sample => sample.t >= flinch.at - 250), wearer = xrWearer(turns) ?? '';
      const trace = state.head.filter(sample => sample.t >= flinch.at - 250).filter((_, at, all) => at % Math.ceil(all.length / 30) === 0).flatMap(sample => [Math.round(sample.pitch * DEG), Math.round(Math.atan2(Math.sin(sample.yaw - from!.yaw), Math.cos(sample.yaw - from!.yaw)) * DEG), Math.round(sample.roll * DEG), Math.round(sample.move * 100)]);
      state.flinches.splice(state.flinches.indexOf(flinch), 1); hit(state, flinch.by, points, nowMs);
      const best = { wearer, by: flinch.paw, score, scare: flinch.scare };
      if (score > (state.tally.best?.score ?? 0)) state.tally.best = best; if (score > (state.turnBest?.score ?? 0)) state.turnBest = best;
      if (state.recap) { Object.assign(state.recap, highlights(state)); state.rev++; }
      state.flinch = { id: flinch.id, by: flinch.by, score, points, scare: flinch.scare, at: nowMs, trace }; note(state, nowMs, { kind: 'flinch', by: flinch.by, score, points, scare: flinch.scare });
    }
    if (state.flinch && nowMs - state.flinch.at > 7000) state.flinch = null;
    // The director never sees a pinch while a turn is `ready`: the lesson needs pinches, so the game starts the turn itself.
    react(state, stepXrTurns(turns, nowMs, state.pose && { worn: state.pose.worn, selects: turns.phase === 'ready' && turns.selects !== null ? turns.selects : state.pose.selects }, state.config, id => state.solo || !!state.people.find(person => person.id === id)?.connected), nowMs);
    if (state.sprung && nowMs - state.sprung.at > TUNING.scareShowMs) state.sprung = null;
    if (state.cal && (turns.phase === 'handoff' || turns.phase === 'ready')) runCalibration(state, nowMs); else state.cal = null;
    const deadline = autoStartAt(state);
    if (deadline !== null && nowMs >= deadline && state.pose?.worn) launch(state, nowMs);
    // Somebody whose phone has gone and who has not picked the glasses up is not coming: the room moves on without being asked.
    const up = xrWearer(turns); if (turns.phase === 'handoff' && !state.solo && up && nowMs - Math.max(turns.phaseAt, state.waitSince) >= TUNING.goneMs && !state.people.find(person => person.id === up)?.connected) { const moved = skipXrTurn(turns, nowMs, id => state.solo || !!state.people.find(person => person.id === id)?.connected); if (moved) { bump(state.memory.wore, up); react(state, [moved], nowMs); } }
    if (turns.phase !== 'live' || !state.pose?.worn) return;
    // Out: the Great Door has finished opening.
    if (state.openAt && nowMs >= state.openAt + TUNING.openMs) { const remaining = xrRemainingMs(turns, nowMs, state.config); if (finishXrTurn(turns, nowMs)) endTurn(state, true, nowMs, state.config.turnMs - remaining, remaining); return; }
    if (state.grab) runGrab(state, dt, nowMs);
    runBugs(state, inputs, dt, nowMs);
    const house = state.house, refill = Math.max(TUNING.refillMinMs, Math.min(TUNING.refillMaxMs, TUNING.refillMs * state.gremlins.length)) / (state.awake ? TUNING.awakeRefill : 1) / (state.rookie ? 1 : TUNING.veteranRefill), here = (id: string) => !!state.people.find(person => person.id === id)?.connected;
    for (const gremlin of state.gremlins) {
      if (gremlin.size > 1) {
        // The paw goes round the pack, past anyone whose phone has gone, and never while its holder is driving a bug.
        if ((nowMs >= gremlin.pawUntil && !state.bugs.some(bug => bug.by === gremlin.id) || !here(gremlin.paw)) && gremlin.members.some(here)) {
          gremlin.scouts.clear(); gremlin.paw = nextPaw(gremlin.members, gremlin.paw, here) ?? gremlin.paw; gremlin.pawUntil = nowMs + pawMs(state, gremlin);
        }
      }
      if (!gremlin.bot && here(gremlin.paw)) bump(state.memory.drove, gremlin.paw, dt);
      const winding = gremlin.members.filter(member => member !== gremlin.paw && nowMs - (gremlin.windAt[member] ?? -Infinity) < TUNING.windMs).length / Math.max(1, gremlin.size - 1);
      gremlin.energy = Math.min(TUNING.energyMax, gremlin.energy + dt * 1000 / refill * (gremlin.size > 1 ? TUNING.windBase + TUNING.windBoost * winding : 1));
      if (!gremlin.bot || nowMs < gremlin.nextBotAt) continue;
      gremlin.nextBotAt = nowMs + (state.awake ? 2200 : 3000) + state.random() * 3000;
      if (nowMs < gremlin.dazedUntil || !atVent(gremlin, nowMs)) continue;
      const idea = think({ house, vent: gremlin.vent, energy: gremlin.energy, wearer: state.wearer.node, cogs: state.cogs, machines: state.machines, traps: state.traps, own: state.traps.filter(trap => trap.by === gremlin.id).length, scares: !state.gentle, darkReady: nowMs >= state.darkReadyAt, leverReady: id => nowMs >= state.leverReadyAt[id], bugReady: nowMs >= gremlin.bugReadyAt && !state.bugs.some(bug => bug.by === gremlin.id), pounceReady: nowMs >= gremlin.pounceReadyAt && !state.sprung,
        snatchReady: state.wearer.cogs > 0 && !state.openAt && !state.grab && nowMs >= state.snatchReadyAt && state.snatches < TUNING.maxSnatches, stuck: nowMs < state.wearer.gooUntil || nowMs < state.wearer.tiedUntil, random: state.random });
      // An illegal idea costs the computer nothing but this think.
      try { if (idea?.k === 'go') go(state, gremlin, idea.vent, nowMs); else if (idea) play(state, gremlin, idea.kind, 'node' in idea ? idea.node : -1, nowMs); } catch { /* next time */ }
    }
  },
  onPresenceChange(state, playerId, connected) { const person = state.people.find(item => item.id === playerId); if (person) person.connected = connected;
    if (!connected) state.gremlins[state.packs.get(playerId) ?? -1]?.scouts.delete(playerId);
  },
  publicView(state, ctx) {
    const wearer = xrWearer(state.turns), turns = state.turns, nowMs = ctx.nowMs;
    const next = state.recap && xrNextWearer(turns, id => state.people.some(person => person.id === id && person.connected));
    return {
      rev: state.rev, headsetId: state.headsetId, pose: state.pose && packPose(state.pose),
      turn: { id: turns.turn, phase: turns.phase, phaseAt: turns.phaseAt, autoStartAt: autoStartAt(state), wearer, wearerName: who(state, wearer).name, remainingMs: Math.round(xrRemainingMs(turns, nowMs, state.config)), totalMs: state.config.turnMs, index: Math.min(turns.index, turns.order.length - 1), count: turns.order.length, house: state.house.index, gentle: state.gentle, rookie: state.rookie, charm: state.charm },
      people: state.people.map(({ id, name, color }) => ({ id, name, color, pack: id === wearer ? -1 : state.packs.get(id) ?? -1 })),
      gremlins: state.gremlins.map(({ nextBotAt: _next, bugReadyAt: _bug, pounceReadyAt: _pounce, members, scouts, windAt, energy, ...gremlin }) => {
        const signal = routePick(scouts, nowMs);
        const imminent = gremlin.size > 1 && turns.phase === 'live' && gremlin.pawUntil < turns.endsAt && gremlin.pawUntil - nowMs <= 5000 && !state.bugs.some(bug => bug.by === gremlin.id);
        const next = imminent && nextPaw(members, gremlin.paw, id => !!state.people.find(person => person.id === id)?.connected);
        return { ...gremlin, ...(next ? { nextPaw: next } : {}), ...(signal ? { signal } : {}), energy: Math.floor(energy * 10), wind: members.filter(member => member !== gremlin.paw && nowMs - (windAt[member] ?? -Infinity) < TUNING.windMs).length / Math.max(1, gremlin.size - 1) };
      }),
      machines: [...state.machines], moved: [...state.moved], movedFrom: [...state.movedFrom], cogs: [...state.cogs], wearer: { ...state.wearer },
      traps: state.traps.map(trap => ({ ...trap })), bugs: state.bugs.map(({ caught: _caught, ...bug }) => ({ ...bug, x: Math.round(bug.x * 100) / 100, z: Math.round(bug.z * 100) / 100, yaw: Math.round(bug.yaw * 100) / 100 })),
      darkUntil: state.darkUntil, darkReadyAt: state.darkReadyAt, awake: state.awake, openAt: state.openAt, sprung: state.sprung && { ...state.sprung }, grab: state.grab && { ...state.grab, seen: Math.round(state.grab.seen) }, flinch: state.flinch && { ...state.flinch }, bonk: state.bonk && { ...state.bonk },
      lesson: state.lesson && { ...state.lesson }, cal: state.cal && { step: state.cal.step, n: state.cal.n, until: Math.round(state.cal.until), result: state.cal.result }, events: state.events.map(event => ({ ...event })),
      recap: state.recap && { ...state.recap, ...(next ? { next } : {}) }, standings: standings(state), awards: state.awards, hush: state.settings.tvMap === 'off' || state.settings.tvMap === 'auto' && state.sawAr,
      settings: { scares: state.settings.scares, comfort: state.settings.comfort }, tuning: state.tuning,
    };
  },
  playerView: () => null,
  outcome(state) {
    // People only: the headset seat is a device. Alone, there are no people and the result lives in the finale screen.
    const rows = state.solo ? [] : standings(state);
    return { complete: state.complete, winners: rows.filter(row => row.rank === 1 && row.total > 0).map(row => row.id), rows: rows.map(row => ({ playerId: row.id, score: row.total, rank: row.rank, label: `${row.escapeMs !== null ? `Out in ${Math.round(row.escapeMs / 1000)} s` : row.wore ? `${row.cogs} of ${COGS} cogs` : 'Gremlin'} · ${row.mischief} mischief` })) };
  },
  dispose() {},
};
export default rules;
