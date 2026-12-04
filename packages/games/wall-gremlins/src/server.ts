import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurnEvent, type XrTurns } from '../../../party-xr/src/index';
import { steerBug, think } from './bot';
import { FLINCH, flinchScore, headSample, remember, type HeadSample } from './flinch';
import { EXIT, NODES, PROP_SPOTS, ROOM, START, VENTS, arrange, crawl, headingTo, hops, machineAt, nextGoal, nextTo, onLane, pulled, random, sees, solvable, type MachineId, type Machines } from './house';
import { BOO_KINDS, DEFAULT_SETTINGS, PLAYS, TRAP_KINDS, TUNING, atVent, type Action, type Bug, type GameEvent, type Gremlin, type Held, type PlayKind, type ScareKind, type Settings, type Standing, type Trap, type TrapKind, type View } from './model';

type LiveGremlin = Omit<Gremlin, 'energy'> & { energy: number; nextBotAt: number; bugReadyAt: number; pounceReadyAt: number };
type LiveBug = Bug & { caught: boolean };
type OpenFlinch = { id: number; by: string; scare: ScareKind; at: number; dark: boolean };
export type State = {
  seed: number; random(): number; settings: Settings; headsetId: string; solo: boolean;
  people: { id: string; name: string; color: string; connected: boolean }[];
  turns: XrTurns; config: XrTurnConfig; pose: XrPose | null; head: HeadSample[];
  machines: Machines; moved: Record<MachineId, number>; drumFrom: number; leverReadyAt: Record<MachineId, number>;
  cogs: number[]; wearer: View['wearer']; traps: Trap[]; bugs: LiveBug[]; gremlins: LiveGremlin[]; nextId: number;
  darkUntil: number; darkReadyAt: number; awake: boolean; openAt: number;
  sprung: View['sprung']; flinches: OpenFlinch[]; flinch: View['flinch']; bonk: View['bonk']; events: GameEvent[]; lastHit: { by: string; at: number } | null;
  recap: View['recap']; results: Map<string, { escapeMs: number | null; cogs: number; escapeScore: number }>; mischief: Map<string, number>;
  complete: boolean;
};
const fail = (reason: string): never => { throw new Error(reason); };
const nameOf = (state: State, id: string | null) => state.people.find(person => person.id === id)?.name ?? (id === state.headsetId ? 'You' : 'Nobody');
function note(state: State, nowMs: number, event: Omit<GameEvent, 'id' | 'at'>) { state.events.push({ id: state.nextId++, at: nowMs, ...event }); if (state.events.length > 10) state.events.shift(); }
const gremlinOf = (state: State, id: string) => state.gremlins.find(item => item.id === id);
/**
 * Mischief that landed. Two different gremlins landing something within a few seconds of each other is a combo, and pays
 * both of them: the trap that catches a wearer sent round by someone else's lever, the pounce in someone else's dark.
 */
function hit(state: State, by: string, points: number, nowMs: number) {
  const gremlin = gremlinOf(state, by); if (!gremlin) return;
  gremlin.points += Math.max(0, points);
  const last = state.lastHit, partner = last && last.by !== by && nowMs - last.at <= TUNING.comboMs ? gremlinOf(state, last.by) : null;
  if (partner) { gremlin.points += TUNING.comboPoints; partner.points += TUNING.comboPoints; note(state, nowMs, { kind: 'combo', by, with: partner.id, points: TUNING.comboPoints }); }
  state.lastHit = { by, at: nowMs };
}

/** A fresh arrangement of the house and a fresh pack of gremlins for whoever wears the glasses next. */
function beginTurn(state: State, nowMs: number) {
  const wearer = xrWearer(state.turns), humans = state.people.filter(person => person.id !== wearer), bots = state.settings.bots === 'auto' ? computerPlayers(computerFill(humans.length, 2)) : [], before = JSON.stringify([state.cogs, state.machines]);
  // Never the same house twice running.
  let layout = arrange((state.seed + state.turns.turn * 7919) >>> 0); for (let again = 1; JSON.stringify([layout.cogs, layout.machines]) === before; again++) layout = arrange((state.seed + state.turns.turn * 7919 + again * 104729) >>> 0);
  state.cogs = layout.cogs; state.machines = layout.machines; state.moved = { bookcase: 0, bridge: 0, drum: 0, trap: 0 }; state.drumFrom = layout.machines.drum; state.leverReadyAt = { bookcase: 0, bridge: 0, drum: 0, trap: 0 };
  state.wearer = { node: START, from: START, hopAt: 0, hopReadyAt: 0, cogs: 0, score: 0, gooUntil: 0, tiedUntil: 0, bonkReadyAt: 0 };
  state.traps = []; state.bugs = []; state.darkUntil = 0; state.darkReadyAt = 0; state.awake = false; state.openAt = 0; state.sprung = null; state.flinches = []; state.flinch = null; state.bonk = null; state.recap = null; state.events = []; state.lastHit = null;
  // Spread through the house, none of them in the room the wearer starts in.
  const homes = VENTS.map((vent, index) => ({ vent, index })).filter(item => item.vent.room !== NODES[START].room).map(item => item.index);
  state.gremlins = [...humans.map(person => ({ id: person.id, name: person.name, color: person.color, bot: false })), ...bots.map(bot => ({ id: bot.id, name: bot.name, color: bot.color, bot: true }))]
    .map((gremlin, index) => { const vent = homes[(index * 5 + state.turns.turn * 3) % homes.length]; return { ...gremlin, energy: TUNING.energyStart, points: 0, total: state.mischief.get(gremlin.id) ?? 0, vent, from: vent, leftAt: 0, arriveAt: 0, dazedUntil: 0, safeUntil: 0, peekUntil: 0, nextBotAt: nowMs + 2500 + index * 1700, bugReadyAt: 0, pounceReadyAt: 0 }; });
}
/** Close the books on a turn: the wearer's result and everyone's mischief. */
function endTurn(state: State, escaped: boolean, nowMs: number, elapsedMs: number, remainingMs: number) {
  const wearer = xrWearer(state.turns) ?? state.turns.order[state.turns.index];
  for (const gremlin of state.gremlins) { gremlin.total += gremlin.points; state.mischief.set(gremlin.id, gremlin.total); }
  const score = state.wearer.score + (escaped ? TUNING.escapeBase + Math.ceil(remainingMs / 1000) : 0);
  state.results.set(wearer, { escapeMs: escaped ? elapsedMs : null, cogs: state.wearer.cogs, escapeScore: score });
  state.recap = { wearerName: nameOf(state, wearer), escaped, ms: elapsedMs, cogs: state.wearer.cogs, score }; state.bugs = [];
  note(state, nowMs, { kind: escaped ? 'escape' : 'timeup', score: Math.round(elapsedMs / 1000) });
}
function standings(state: State): Standing[] {
  const seats = state.solo ? [{ id: state.headsetId, name: 'You', color: '#ffd24a' }] : state.people;
  return seats.map(seat => { const result = state.results.get(seat.id), mischief = gremlinOf(state, seat.id)?.total ?? state.mischief.get(seat.id) ?? 0, escapeScore = result?.escapeScore ?? 0; return { id: seat.id, name: seat.name, color: seat.color, escapeMs: result?.escapeMs ?? null, cogs: result?.cogs ?? 0, escapeScore, mischief, total: escapeScore + mischief }; })
    .sort((a, b) => b.total - a.total || (a.escapeMs ?? Infinity) - (b.escapeMs ?? Infinity));
}
function react(state: State, events: readonly (XrTurnEvent | 'finale' | 'next')[], nowMs: number) {
  for (const event of events) {
    if (event === 'timeout' || event === 'abandon') endTurn(state, false, nowMs, state.config.turnMs, 0);
    if (event === 'next') beginTurn(state, nowMs);
    if (event === 'finale') { state.recap = null; state.traps = []; state.bugs = []; state.sprung = null; }
    if (event === 'done') state.complete = true;
  }
}
/** Something jumps out: it goes on stage and the flinch meter opens. */
function scare(state: State, kind: ScareKind, by: string, node: number, vent: number, nowMs: number) {
  const id = state.nextId++; state.sprung = { id, kind, node, vent, at: nowMs, by };
  state.flinches.push({ id, by, scare: kind, at: nowMs, dark: nowMs < state.darkUntil }); note(state, nowMs, { kind: 'sprung', by, scare: kind, node });
}
function spring(state: State, trap: Trap, nowMs: number) { state.traps.splice(state.traps.indexOf(trap), 1); scare(state, trap.boo!, trap.by, trap.node, 0, nowMs); }
/** The wearer arrives at a hop spot and meets whatever is there. Only the landing counts: a long hop clears what it passes. */
function land(state: State, node: number, nowMs: number) {
  const wearer = state.wearer; wearer.from = wearer.node; wearer.node = node; wearer.hopAt = nowMs;
  const trap = state.traps.find(item => item.node === node), cog = state.cogs.indexOf(node);
  if (cog >= 0) {
    state.cogs.splice(cog, 1); wearer.cogs++; wearer.score += TUNING.cogPoints; note(state, nowMs, { kind: 'cog', node, score: wearer.cogs });
    if (!state.cogs.length) { state.awake = true; note(state, nowMs, { kind: 'awake' }); }
  }
  if (trap?.kind === 'goo') { state.traps.splice(state.traps.indexOf(trap), 1); wearer.gooUntil = nowMs + TUNING.gooMs; hit(state, trap.by, TUNING.gooPoints, nowMs); note(state, nowMs, { kind: 'goo', by: trap.by, points: TUNING.gooPoints, node }); }
  if (trap?.kind === 'decoy') { state.traps.splice(state.traps.indexOf(trap), 1); state.turns.endsAt -= TUNING.decoyPenaltyMs; hit(state, trap.by, TUNING.decoyPoints, nowMs); note(state, nowMs, { kind: 'decoy', by: trap.by, points: TUNING.decoyPoints, score: TUNING.decoyPenaltyMs / 1000, node }); }
  wearer.hopReadyAt = nowMs + (nowMs < wearer.gooUntil ? TUNING.gooCooldownMs : TUNING.hopCooldownMs);
  // A boo trap springs when the wearer lands on its spot or the next one along: one at a time, so each gets its moment.
  const near = nextTo(node, state.machines), boo = state.sprung ? undefined : state.traps.find(item => item.kind === 'boo' && (item.node === node || near.includes(item.node)));
  if (boo) spring(state, boo, nowMs);
  if (node !== EXIT || state.openAt) return;
  if (!state.awake) note(state, nowMs, { kind: 'locked', score: state.cogs.length });
  else { state.openAt = nowMs; note(state, nowMs, { kind: 'open' }); }
}
/** The wearer's glove. A miss is not an error: the glove still flies, and the cooldown still runs. */
function bonk(state: State, action: Extract<Action, { k: 'bonk' }>, nowMs: number) {
  const wearer = state.wearer, here = wearer.node, at = (hit: NonNullable<View['bonk']>['hit'], x: number, y: number, z: number) => { state.bonk = { id: state.nextId++, at: nowMs, hit, x, y, z }; };
  if (nowMs < wearer.bonkReadyAt) fail('The glove is still winding back.');
  wearer.bonkReadyAt = nowMs + TUNING.bonkCooldownMs;
  if (action.hit === 'gremlin') {
    const gremlin = gremlinOf(state, action.id), vent = gremlin && VENTS[gremlin.vent];
    if (gremlin && vent && atVent(gremlin, nowMs) && nowMs >= gremlin.safeUntil && sees(here, vent.node, state.machines)) {
      gremlin.dazedUntil = nowMs + TUNING.dazeMs; gremlin.safeUntil = gremlin.dazedUntil + TUNING.safeMs; gremlin.peekUntil = 0; gremlin.energy = Math.max(0, gremlin.energy - TUNING.bonkEnergy); wearer.score += TUNING.bonkPoints;
      at('gremlin', vent.x + vent.nx * .2, vent.y, vent.z + vent.nz * .2); note(state, nowMs, { kind: 'bonk', by: gremlin.id, hit: 'gremlin', points: TUNING.bonkPoints, node: vent.node }); return;
    }
  } else if (action.hit === 'trap') {
    const trap = state.traps.find(item => item.id === action.id);
    if (trap && trap.kind !== 'goo' && sees(here, trap.node, state.machines)) {
      const node = NODES[trap.node], room = ROOM[node.room], spot = PROP_SPOTS[trap.node];
      state.traps.splice(state.traps.indexOf(trap), 1); wearer.score += TUNING.defusePoints;
      if (trap.kind === 'decoy') at('decoy', node.x, node.y + 1.25, node.z); else at('boo', spot[0], trap.boo === 'spider' ? room.y + room.h - .25 : room.y + .5, spot[1]);
      note(state, nowMs, { kind: 'bonk', by: trap.by, hit: trap.kind === 'decoy' ? 'decoy' : 'boo', points: TUNING.defusePoints, node: trap.node }); return;
    }
  } else if (action.hit === 'bug') {
    const bug = state.bugs.find(item => item.id === action.id);
    if (bug && !bug.flippedAt && Math.hypot(bug.x - NODES[here].x, bug.z - NODES[here].z) < TUNING.bonkReach) {
      bug.flippedAt = nowMs; bug.until = Math.min(bug.until, nowMs + 1600); wearer.score += TUNING.bonkPoints;
      at('bug', bug.x, bug.y + .25, bug.z); note(state, nowMs, { kind: 'bonk', by: bug.by, hit: 'bug', points: TUNING.bonkPoints }); return;
    }
  }
  const ray = state.pose?.ray, node = NODES[here];
  if (ray) at('nothing', ray.o[0] + ray.d[0] * 3, ray.o[1] + ray.d[1] * 3, ray.o[2] + ray.d[2] * 3); else at('nothing', node.x, node.y + 1.4, node.z - 2);
  note(state, nowMs, { kind: 'bonk', hit: 'nothing' });
}
/** A gremlin runs to another vent. */
function go(state: State, gremlinId: string, vent: number, nowMs: number) {
  const gremlin = gremlinOf(state, gremlinId) ?? fail('You are not a gremlin this turn.');
  if (nowMs < gremlin.dazedUntil) fail('Still seeing stars.');
  if (!atVent(gremlin, nowMs)) fail('Already on the move.');
  if (vent === gremlin.vent) return;
  Object.assign(gremlin, { from: gremlin.vent, vent, leftAt: nowMs, arriveAt: nowMs + Math.max(400, crawl(gremlin.vent, vent).total / TUNING.scurry * 1000), peekUntil: 0 });
}
/** A gremlin spends energy. Shared by people's phones and the computer gremlins; throws the sentence the phone shows. */
function play(state: State, gremlinId: string, kind: PlayKind, node: number, nowMs: number) {
  const gremlin = gremlinOf(state, gremlinId) ?? fail('You are not a gremlin this turn.'), cost = PLAYS[kind].cost, wearer = state.wearer, vent = VENTS[gremlin.vent];
  if (nowMs < gremlin.dazedUntil) fail('Still seeing stars.');
  if (gremlin.energy < cost) fail(`${PLAYS[kind].name} costs ${cost} energy.`);
  if (kind === 'dark') {
    if (nowMs < state.darkReadyAt) fail('The lights were just out. Give it a moment.');
    state.darkUntil = nowMs + TUNING.darkMs; state.darkReadyAt = nowMs + TUNING.darkCooldownMs; note(state, nowMs, { kind: 'dark', by: gremlinId });
    gremlin.energy -= cost; return;
  }
  // Everything else is done through the grille, in the room it looks into.
  if (!atVent(gremlin, nowMs)) fail('Get to a vent first.');
  if (kind === 'lever') {
    const id = machineAt(gremlin.vent) ?? fail('There is no machine in this room.'), next = pulled(state.machines, id);
    if (nowMs < state.leverReadyAt[id]) fail('That machine is still settling.');
    // The house must stay solvable from where the wearer stands: every cog left, and the way out.
    if (!solvable(wearer.node, state.cogs, next)) fail('That would seal them in.');
    const points = Math.max(0, Math.min(TUNING.leverMaxPoints, Math.round((nextGoal(wearer.node, state.cogs, next).metres - nextGoal(wearer.node, state.cogs, state.machines).metres) / 2)));
    state.drumFrom = state.machines.drum; state.machines = next; state.moved[id] = nowMs; state.leverReadyAt[id] = nowMs + TUNING.leverCooldownMs;
    if (points) hit(state, gremlinId, points, nowMs); note(state, nowMs, { kind: 'lever', by: gremlinId, machine: id, points, node: vent.node });
  } else if (kind === 'bug') {
    const spot = NODES[vent.node], from = NODES[wearer.node];
    if (state.bugs.some(bug => bug.by === gremlinId)) fail('Your clatterbug is still out.');
    if (nowMs < gremlin.bugReadyAt) fail('Still winding the next one up.');
    if (Math.hypot(spot.x - from.x, spot.z - from.z) < 2.5) fail('Too close. Wind it up further off.');
    state.bugs.push({ id: state.nextId++, by: gremlinId, x: spot.x, y: spot.y, z: spot.z, yaw: headingTo(spot.x, spot.z, from.x, from.z), until: nowMs + TUNING.bugMs, flippedAt: 0, caught: false });
    note(state, nowMs, { kind: 'bugout', by: gremlinId, node: vent.node });
  } else if (kind === 'pounce') {
    if (!state.settings.scares) fail('Jump scares are switched off for this game.');
    if (nowMs < gremlin.pounceReadyAt) fail('Catch your breath first.');
    if (wearer.node !== vent.node && !nextTo(vent.node, state.machines).includes(wearer.node)) fail('They are not close enough to your vent.');
    if (state.sprung) fail('Let the last scare finish.');
    gremlin.pounceReadyAt = nowMs + TUNING.pounceCooldownMs; scare(state, 'pounce', gremlinId, vent.node, gremlin.vent, nowMs);
  } else {
    if (kind === 'boo' && !state.settings.scares) fail('Jump scares are switched off for this game.');
    if (!NODES[node] || NODES[node].room !== vent.room) fail('You can only reach into the room your vent looks into.');
    if (node === wearer.node) fail('Not right under their feet.');
    if (node === EXIT) fail('Not on the doorstep of the Great Door.');
    if (state.traps.some(trap => trap.node === node)) fail('Something is already there.');
    if (kind === 'decoy' && state.cogs.includes(node)) fail('There is a real cog there already.');
    if (state.traps.filter(trap => trap.by === gremlinId).length >= TUNING.maxOwn) fail(`You already have ${TUNING.maxOwn} traps out.`);
    if (kind === 'decoy' && state.traps.filter(trap => trap.kind === 'decoy').length >= TUNING.maxDecoys) fail('Two fake cogs are plenty.');
    state.traps.push({ id: state.nextId++, kind, node, by: gremlinId, ...(kind === 'boo' ? { boo: BOO_KINDS[Math.floor(state.random() * BOO_KINDS.length)] } : {}) });
    note(state, nowMs, { kind: 'placed', by: gremlinId, play: kind, node });
  }
  // Whatever it was, it was done with a paw through the grille: the gremlin shows itself for a moment.
  gremlin.energy -= cost; gremlin.peekUntil = Math.max(gremlin.peekUntil, nowMs + TUNING.peekMs);
}
/** Wind-up bugs: driven by their owner's held stick (or the computer), kept to the lanes the wearer can walk. */
function runBugs(state: State, inputs: ReadonlyMap<string, Held>, dt: number, nowMs: number) {
  const wearer = NODES[state.wearer.node], out = { x: 0, y: 0, z: 0 };
  for (const bug of state.bugs.slice()) {
    const owner = gremlinOf(state, bug.by);
    if (nowMs >= bug.until || !owner) { state.bugs.splice(state.bugs.indexOf(bug), 1); if (owner) owner.bugReadyAt = nowMs + TUNING.bugCooldownMs; continue; }
    if (bug.flippedAt || bug.caught) continue;
    const held = inputs.get(bug.by), stick = owner.bot ? steerBug(bug, state.wearer.node, state.machines) : held && !Array.isArray(held) ? held : { sx: 0, sy: 0 };
    bug.yaw -= stick.sx * TUNING.bugTurn * dt;
    const speed = (stick.sy > 0 ? stick.sy : stick.sy * .5) * TUNING.bugSpeed * dt; onLane(bug.x - Math.sin(bug.yaw) * speed, bug.z - Math.cos(bug.yaw) * speed, state.machines, out);
    bug.x = out.x; bug.y = out.y; bug.z = out.z;
    if (Math.hypot(bug.x - wearer.x, bug.z - wearer.z) > TUNING.bugCatch || Math.abs(bug.y - wearer.y) > .5) continue;
    // Caught: laces tied, and (unless the game is on gentle) a fright that is scored like any other.
    bug.caught = true; bug.until = Math.min(bug.until, nowMs + 1300); state.wearer.tiedUntil = nowMs + TUNING.tiedMs; hit(state, bug.by, TUNING.tanglePoints, nowMs);
    note(state, nowMs, { kind: 'caught', by: bug.by, points: TUNING.tanglePoints, node: state.wearer.node });
    if (state.settings.scares && !state.sprung) scare(state, 'bug', bug.by, state.wearer.node, 0, nowMs);
  }
}
const whole = (value: unknown, limit: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < limit ? value as number : fail('Invalid action.');

export const rules: GameRules<State, Held, Action, Settings, View, null> = {
  validateSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Settings must be an object.');
    const value = { ...DEFAULT_SETTINGS, ...raw as Partial<Settings> };
    if (Object.keys(value).some(key => !(key in DEFAULT_SETTINGS)) || ![60, 120, 150, 180].includes(value.seconds) || typeof value.scares !== 'boolean' || !['blink', 'glide'].includes(value.comfort) || typeof value.tvMap !== 'boolean' || !['auto', 'off'].includes(value.bots)) throw new Error('Unknown Wall Gremlins setting.');
    return { seconds: value.seconds, scares: value.scares, comfort: value.comfort, tvMap: value.tvMap, bots: value.bots };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players, settings) {
    validateXrStart(players, { maxPeople: 8 });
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
    if (!value || typeof value !== 'object' || !Number.isInteger(value.turn)) throw new Error('Invalid action.');
    const turn = value.turn as number;
    if (value.k === 'start' || value.k === 'pass' || value.k === 'again') return { k: value.k, turn };
    if (value.k === 'hop') return { k: 'hop', turn, node: whole(value.node, NODES.length) };
    if (value.k === 'go') return { k: 'go', turn, vent: whole(value.vent, VENTS.length) };
    if (value.k === 'bonk') return value.hit === 'gremlin' && typeof value.id === 'string' && value.id.length < 80 ? { k: 'bonk', turn, hit: 'gremlin', id: value.id } : value.hit === 'trap' || value.hit === 'bug' ? { k: 'bonk', turn, hit: value.hit, id: whole(value.id, 1e9) } : value.hit === 'nothing' ? { k: 'bonk', turn, hit: 'nothing' } : fail('Invalid action.');
    if (value.k === 'play' && TRAP_KINDS.includes(value.kind as TrapKind)) return { k: 'play', turn, kind: value.kind as TrapKind, node: whole(value.node, NODES.length) };
    if (value.k === 'play' && (value.kind === 'lever' || value.kind === 'dark' || value.kind === 'bug' || value.kind === 'pounce')) return { k: 'play', turn, kind: value.kind };
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), solo = people.length === 0;
    const state = { seed: ctx.seed >>> 0, random: random(ctx.seed ^ 0x51ed27), settings, headsetId: headset.id, solo, people: people.map(person => ({ id: person.id, name: person.name, color: person.color, connected: true })),
      turns: createXrTurns(xrTurnOrder(solo ? [headset.id] : people.map(person => person.id), ctx.seed), ctx.nowMs), config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 8000, finaleMs: 60000 },
      pose: null, head: [], cogs: [], nextId: 1, results: new Map(), mischief: new Map(), complete: false } as unknown as State;
    beginTurn(state, ctx.nowMs); return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const wearer = xrWearer(state.turns), phase = state.turns.phase;
    if (action.k === 'again') { if (phase !== 'finale') fail('The evening is not over yet.'); state.results.clear(); state.mischief.clear(); restartXrTurns(state.turns, state.turns.order, nowMs); beginTurn(state, nowMs); return; }
    if (action.turn !== state.turns.turn) fail('That turn is over.');
    // The wearer's own phone can start the turn or pass the glasses on; alone, the headset seat is that person.
    if (action.k === 'start') { if (playerId !== wearer || !startXrTurn(state.turns, nowMs, state.config)) fail('Put the glasses on first; then the wearer starts the turn.'); return; }
    if (action.k === 'pass') { if (playerId !== wearer || state.solo) fail('Only the person who is up can pass the glasses on.'); const moved = skipXrTurn(state.turns, nowMs) ?? fail('The turn has already started.'); react(state, [moved], nowMs); return; }
    if (phase !== 'live') fail(phase === 'paused' ? 'Paused until the glasses are back on.' : 'Wait for the turn to start.');
    if (action.k === 'play' || action.k === 'go') {
      if (playerId === state.headsetId || playerId === wearer) fail('The wearer cannot play gremlin.');
      if (action.k === 'go') go(state, playerId, action.vent, nowMs); else play(state, playerId, action.kind, 'node' in action ? action.node : -1, nowMs);
      return;
    }
    if (playerId !== state.headsetId) fail('Only the glasses move through the house.');
    if (state.openAt) fail('The Great Door is opening.');
    if (action.k === 'bonk') { bonk(state, action, nowMs); return; }
    if (nowMs < state.wearer.tiedUntil) fail('Your laces are tied together.');
    if (nowMs < state.wearer.hopReadyAt) fail('Still landing.');
    if (!hops(state.wearer.node, state.machines, nowMs < state.wearer.gooUntil ? 1 : 2).includes(action.node)) fail('You cannot hop there.');
    land(state, action.node, nowMs);
  },
  tick(state, inputs, dt, nowMs) {
    const raw = inputs.get(state.headsetId); state.pose = Array.isArray(raw) ? unpackPose(raw) : null;
    if (state.pose) remember(state.head, headSample(nowMs, state.pose));
    // A closed flinch window becomes points for the gremlin behind the scare.
    for (const flinch of state.flinches.filter(item => nowMs > item.at + FLINCH.toMs)) {
      const score = flinchScore(state.head, flinch.at), points = Math.round(score / 10 * (flinch.dark ? TUNING.darkBonus : 1));
      state.flinches.splice(state.flinches.indexOf(flinch), 1); hit(state, flinch.by, points, nowMs);
      state.flinch = { id: flinch.id, by: flinch.by, score, points, scare: flinch.scare, at: nowMs }; note(state, nowMs, { kind: 'flinch', by: flinch.by, score, points, scare: flinch.scare });
    }
    react(state, stepXrTurns(state.turns, nowMs, state.pose && { worn: state.pose.worn, selects: state.pose.selects }, state.config, id => state.solo || !!state.people.find(person => person.id === id)?.connected), nowMs);
    if (state.sprung && nowMs - state.sprung.at > TUNING.scareShowMs) state.sprung = null;
    if (state.turns.phase !== 'live') return;
    // Out: the Great Door has finished opening.
    if (state.openAt && nowMs >= state.openAt + TUNING.openMs) { const remaining = xrRemainingMs(state.turns, nowMs, state.config); if (finishXrTurn(state.turns, nowMs)) endTurn(state, true, nowMs, state.config.turnMs - remaining, remaining); return; }
    runBugs(state, inputs, dt, nowMs);
    const refill = Math.max(TUNING.refillMinMs, Math.min(TUNING.refillMaxMs, TUNING.refillMs * state.gremlins.length)) / (state.awake ? TUNING.awakeRefill : 1);
    for (const gremlin of state.gremlins) {
      gremlin.energy = Math.min(TUNING.energyMax, gremlin.energy + dt * 1000 / refill);
      if (!gremlin.bot || nowMs < gremlin.nextBotAt) continue;
      gremlin.nextBotAt = nowMs + (state.awake ? 2200 : 3000) + state.random() * 3000;
      if (nowMs < gremlin.dazedUntil || !atVent(gremlin, nowMs)) continue;
      const idea = think({ vent: gremlin.vent, energy: gremlin.energy, wearer: state.wearer.node, cogs: state.cogs, machines: state.machines, traps: state.traps, own: state.traps.filter(trap => trap.by === gremlin.id).length, scares: state.settings.scares, darkReady: nowMs >= state.darkReadyAt, leverReady: id => nowMs >= state.leverReadyAt[id], bugReady: nowMs >= gremlin.bugReadyAt && !state.bugs.some(bug => bug.by === gremlin.id), pounceReady: nowMs >= gremlin.pounceReadyAt && !state.sprung, random: state.random });
      // An illegal idea costs the computer nothing but this think.
      try { if (idea?.k === 'go') go(state, gremlin.id, idea.vent, nowMs); else if (idea) play(state, gremlin.id, idea.kind, 'node' in idea ? idea.node : -1, nowMs); } catch { /* next time */ }
    }
  },
  onPresenceChange(state, playerId, connected) { const person = state.people.find(item => item.id === playerId); if (person) person.connected = connected; },
  publicView(state, ctx) {
    const wearer = xrWearer(state.turns);
    return {
      headsetId: state.headsetId, pose: state.pose && packPose(state.pose),
      turn: { id: state.turns.turn, phase: state.turns.phase, wearer, wearerName: nameOf(state, wearer), remainingMs: Math.round(xrRemainingMs(state.turns, ctx.nowMs, state.config)), totalMs: state.config.turnMs, index: Math.min(state.turns.index, state.turns.order.length - 1), count: state.turns.order.length },
      people: state.people.map(({ id, name, color }) => ({ id, name, color })),
      gremlins: state.gremlins.map(({ nextBotAt: _next, bugReadyAt: _bug, pounceReadyAt: _pounce, energy, ...gremlin }) => ({ ...gremlin, energy: Math.floor(energy * 10) })),
      machines: { ...state.machines }, moved: { ...state.moved }, drumFrom: state.drumFrom, cogs: [...state.cogs], wearer: { ...state.wearer },
      traps: state.traps.map(trap => ({ ...trap })), bugs: state.bugs.map(({ caught: _caught, ...bug }) => ({ ...bug, x: Math.round(bug.x * 100) / 100, z: Math.round(bug.z * 100) / 100, yaw: Math.round(bug.yaw * 100) / 100 })),
      darkUntil: state.darkUntil, darkReadyAt: state.darkReadyAt, awake: state.awake, openAt: state.openAt, sprung: state.sprung && { ...state.sprung }, flinch: state.flinch && { ...state.flinch }, bonk: state.bonk && { ...state.bonk }, events: state.events.map(event => ({ ...event })),
      recap: state.recap && { ...state.recap }, standings: standings(state), settings: { scares: state.settings.scares, comfort: state.settings.comfort, tvMap: state.settings.tvMap },
    };
  },
  playerView: () => null,
  outcome(state) {
    // People only: the headset seat is a device. Alone, there are no people and the result lives in the finale screen.
    const rows = state.solo ? [] : standings(state), escapes = rows.filter(row => row.escapeMs !== null), fastest = escapes.reduce<Standing | null>((best, row) => !best || row.escapeMs! < best.escapeMs! ? row : best, null), top = rows.reduce<Standing | null>((best, row) => row.mischief > 0 && (!best || row.mischief > best.mischief) ? row : best, null);
    return { complete: state.complete, winners: [...new Set([fastest?.id, top?.id].filter((id): id is string => !!id))], rows: rows.map((row, index) => ({ playerId: row.id, score: row.total, rank: index + 1, label: `${row.escapeMs === null ? `${row.cogs} of ${TUNING.cogs} cogs` : `Out in ${Math.round(row.escapeMs / 1000)} s`} · ${row.mischief} mischief` })) };
  },
  dispose() {},
};
export default rules;
