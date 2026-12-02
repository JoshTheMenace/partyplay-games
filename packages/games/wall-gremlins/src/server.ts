import type { GameRules } from '../../../party-contract/src/index';
import { FlinchMeter, XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, flinchScore, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrTurnOrder, xrWearer, type Flinch, type XrPose, type XrTurnConfig, type XrTurnEvent, type XrTurns } from '../../../party-xr/src/index';
import { chooseBotPlay } from './bot';
import { cellKey, distances, firstBlocked, generateMaze, hopPath, inBlock, inside, placeGoals, random, same, twist, twistBlock, walled, DIRS, type Cell, type Maze } from './maze';
import { DEFAULT_SETTINGS, PLAYS, PLAY_ORDER, TUNING, type Action, type GameEvent, type Gremlin, type PlayKind, type ScareKind, type Settings, type Standing, type Trap, type View } from './model';

type LiveTrap = Trap & { /** When the wearer first had a fake wall in view. */ seenAt: number | null };
type LiveGremlin = Omit<Gremlin, 'energy'> & { energy: number; nextBotAt: number };
type OpenFlinch = Flinch & { id: number; by: string; scare: ScareKind; dark: boolean };
export type State = {
  seed: number; random(): number; settings: Settings; headsetId: string; solo: boolean;
  people: { id: string; name: string; color: string; connected: boolean }[];
  turns: XrTurns; config: XrTurnConfig; pose: XrPose | null; meter: FlinchMeter;
  maze: Maze; rev: number; start: Cell; exit: Cell; key: Cell | null; symbol: number;
  wearer: View['wearer']; traps: LiveTrap[]; gremlins: LiveGremlin[]; nextId: number;
  twist: View['twist']; darkUntil: number; darkReadyAt: number; twistReadyAt: number;
  sprung: View['sprung']; flinches: OpenFlinch[]; flinch: View['flinch']; events: GameEvent[];
  recap: View['recap']; results: Map<string, { escapeMs: number | null; hasKey: boolean; escapeScore: number }>; mischief: Map<string, number>;
  complete: boolean;
};
const SCARES: readonly ScareKind[] = ['jack', 'chicken', 'ghost'];
const fail = (reason: string): never => { throw new Error(reason); };
const wearerCell = (state: State): Cell => [state.wearer.cx, state.wearer.cy];
const fake = (state: State) => (cell: Cell) => state.traps.some(trap => trap.kind === 'wall' && trap.cx === cell[0] && trap.cy === cell[1]);
const nameOf = (state: State, id: string | null) => state.people.find(person => person.id === id)?.name ?? (id === state.headsetId ? 'You' : 'Nobody');
function note(state: State, nowMs: number, event: Omit<GameEvent, 'id' | 'at'>) { state.events.push({ id: state.nextId++, at: nowMs, ...event }); if (state.events.length > 8) state.events.shift(); }
function award(state: State, gremlinId: string, points: number) { const gremlin = state.gremlins.find(item => item.id === gremlinId); if (gremlin && points > 0) gremlin.points += points; }

/** A fresh maze and a fresh set of gremlins for whoever wears the glasses next. */
function beginTurn(state: State, nowMs: number) {
  const seed = (state.seed + state.turns.turn * 7919) >>> 0, wearer = xrWearer(state.turns), goals = placeGoals(state.maze = generateMaze(seed), seed);
  const humans = state.people.filter(person => person.id !== wearer), bots = state.settings.bots === 'auto' ? computerPlayers(computerFill(humans.length, 2)) : [];
  state.rev++; state.start = goals.start; state.exit = goals.exit; state.key = goals.key; state.symbol = seed % TUNING.symbols;
  state.wearer = { cx: goals.start[0], cy: goals.start[1], fromX: goals.start[0], fromY: goals.start[1], hopAt: 0, hopReadyAt: 0, hasKey: false, slimedUntil: 0 };
  state.traps = []; state.twist = null; state.darkUntil = 0; state.darkReadyAt = 0; state.twistReadyAt = 0; state.sprung = null; state.flinches = []; state.flinch = null; state.recap = null; state.events = [];
  state.gremlins = [...humans.map(person => ({ id: person.id, name: person.name, color: person.color, bot: false })), ...bots.map(bot => ({ id: bot.id, name: bot.name, color: bot.color, bot: true }))]
    .map((gremlin, index) => ({ ...gremlin, energy: TUNING.energyStart, points: 0, total: state.mischief.get(gremlin.id) ?? 0, nextBotAt: nowMs + 2500 + index * 1700 }));
}
/** Close the books on a turn: the wearer's result, the walls still fooling them, everyone's mischief. */
function endTurn(state: State, escaped: boolean, nowMs: number, elapsedMs: number, remainingMs: number) {
  const wearer = xrWearer(state.turns) ?? state.turns.order[state.turns.index];
  for (const trap of state.traps) if (trap.kind === 'wall' && trap.seenAt !== null) award(state, trap.by, Math.min(TUNING.wallMaxPoints, Math.floor((nowMs - trap.seenAt) / 1000)));
  for (const gremlin of state.gremlins) { gremlin.total += gremlin.points; state.mischief.set(gremlin.id, gremlin.total); }
  const score = escaped ? TUNING.escapeBase + Math.ceil(remainingMs / 1000) : state.wearer.hasKey ? TUNING.keyPoints : 0;
  state.results.set(wearer, { escapeMs: escaped ? elapsedMs : null, hasKey: state.wearer.hasKey, escapeScore: score });
  state.recap = { wearerName: nameOf(state, wearer), escaped, ms: elapsedMs, hasKey: state.wearer.hasKey, score };
  note(state, nowMs, { kind: escaped ? 'escape' : 'timeup', score: Math.round(elapsedMs / 1000) });
}
function standings(state: State): Standing[] {
  const seats = state.solo ? [{ id: state.headsetId, name: 'You', color: '#ffd24a' }] : state.people;
  return seats.map(seat => { const result = state.results.get(seat.id), mischief = state.gremlins.find(gremlin => gremlin.id === seat.id)?.total ?? state.mischief.get(seat.id) ?? 0, escapeScore = result?.escapeScore ?? 0; return { id: seat.id, name: seat.name, color: seat.color, escapeMs: result?.escapeMs ?? null, hasKey: result?.hasKey ?? false, escapeScore, mischief, total: escapeScore + mischief }; })
    .sort((a, b) => b.total - a.total || (a.escapeMs ?? Infinity) - (b.escapeMs ?? Infinity));
}
function react(state: State, events: readonly (XrTurnEvent | 'finale' | 'next')[], nowMs: number) {
  for (const event of events) {
    if (event === 'timeout' || event === 'abandon') endTurn(state, false, nowMs, state.config.turnMs, 0);
    if (event === 'next') beginTurn(state, nowMs);
    if (event === 'finale') { state.recap = null; state.traps = []; state.sprung = null; }
    if (event === 'done') state.complete = true;
  }
}
/** Spring a scare box: the thing pops up at its cell and the flinch meter opens. */
function spring(state: State, trap: LiveTrap, nowMs: number) {
  state.traps.splice(state.traps.indexOf(trap), 1);
  state.sprung = { id: trap.id, kind: trap.scare!, cx: trap.cx, cy: trap.cy, at: nowMs, by: trap.by };
  state.flinches.push({ ...state.meter.open(nowMs), id: trap.id, by: trap.by, scare: trap.scare!, dark: nowMs < state.darkUntil });
  note(state, nowMs, { kind: 'scare', by: trap.by, scare: trap.scare, cx: trap.cx, cy: trap.cy });
}
/** Move the wearer along a legal hop and meet whatever is on the way. */
function land(state: State, path: readonly Cell[], nowMs: number) {
  const from = wearerCell(state), to = path[path.length - 1];
  Object.assign(state.wearer, { cx: to[0], cy: to[1], fromX: from[0], fromY: from[1], hopAt: nowMs });
  for (const cell of path) {
    const trap = state.traps.find(item => item.cx === cell[0] && item.cy === cell[1]);
    if (trap?.kind === 'slime') { state.traps.splice(state.traps.indexOf(trap), 1); state.wearer.slimedUntil = nowMs + TUNING.slimeMs; award(state, trap.by, TUNING.slimePoints); note(state, nowMs, { kind: 'slimed', by: trap.by, points: TUNING.slimePoints, cx: cell[0], cy: cell[1] }); }
    if (trap?.kind === 'decoy') { state.traps.splice(state.traps.indexOf(trap), 1); state.turns.endsAt -= TUNING.decoyPenaltyMs; award(state, trap.by, TUNING.decoyPoints); note(state, nowMs, { kind: 'decoy', by: trap.by, points: TUNING.decoyPoints, score: TUNING.decoyPenaltyMs / 1000, cx: cell[0], cy: cell[1] }); }
    if (trap?.kind === 'scare') spring(state, trap, nowMs);
    if (state.key && same(cell, state.key)) { state.key = null; state.wearer.hasKey = true; note(state, nowMs, { kind: 'key' }); }
  }
  // Landing in slime is already sticky.
  state.wearer.hopReadyAt = nowMs + (nowMs < state.wearer.slimedUntil ? TUNING.slimedCooldownMs : TUNING.hopCooldownMs);
  // A scare box also springs when the wearer stops right beside it with nothing in between.
  for (const trap of state.traps.slice()) if (trap.kind === 'scare' && DIRS.some(([dx, dy], dir) => to[0] + dx === trap.cx && to[1] + dy === trap.cy && !walled(state.maze, to, dir))) spring(state, trap, nowMs);
  if (same(to, state.exit)) {
    if (!state.wearer.hasKey) { note(state, nowMs, { kind: 'locked' }); return; }
    const remaining = xrRemainingMs(state.turns, nowMs, state.config);
    if (finishXrTurn(state.turns, nowMs)) endTurn(state, true, nowMs, state.config.turnMs - remaining, remaining);
  }
}
/** A gremlin spends energy. Shared by people's actions and the bots; throws the sentence the phone shows. */
function play(state: State, gremlinId: string, kind: PlayKind, cell: Cell, nowMs: number) {
  const gremlin = state.gremlins.find(item => item.id === gremlinId) ?? fail('You are not a gremlin this turn.'), cost = PLAYS[kind].cost, wearer = wearerCell(state);
  if (gremlin.energy < cost) fail(`${PLAYS[kind].name} costs ${cost} energy.`);
  if (kind === 'dark') {
    if (nowMs < state.darkReadyAt) fail('The lights were just out. Give it a moment.');
    state.darkUntil = nowMs + TUNING.darkMs; state.darkReadyAt = nowMs + TUNING.darkCooldownMs; note(state, nowMs, { kind: 'dark', by: gremlinId });
  } else if (kind === 'twist') {
    if (nowMs < state.twistReadyAt) fail('The walls are still settling.');
    if (!inside(state.maze, cell)) fail('Pick a spot inside the maze.');
    const block = twistBlock(state.maze, cell), turned = twist(state.maze, block), objective = state.key ?? state.exit;
    if (inBlock(block, wearer)) fail('Too close. Twist a block they are not standing in.');
    const before = distances(state.maze, wearer), after = distances(turned, wearer);
    if (after[cellKey(turned, state.exit)] < 0 || state.key && after[cellKey(turned, state.key)] < 0) fail('That twist would seal them in.');
    const points = Math.max(0, Math.min(TUNING.twistMaxPoints, after[cellKey(turned, objective)] - before[cellKey(state.maze, objective)]));
    state.maze = turned; state.rev++; state.twist = { ...block, at: nowMs }; state.twistReadyAt = nowMs + TUNING.twistCooldownMs; award(state, gremlinId, points); note(state, nowMs, { kind: 'twist', by: gremlinId, points, cx: block.bx, cy: block.by });
  } else {
    if (kind === 'scare' && !state.settings.scares) fail('Jump scares are switched off for this game.');
    if (!inside(state.maze, cell)) fail('Pick a spot inside the maze.');
    if (Math.max(Math.abs(cell[0] - wearer[0]), Math.abs(cell[1] - wearer[1])) < TUNING.keepAway) fail('Too close. Drop it at least two squares away from them.');
    if (same(cell, state.start) || same(cell, state.exit) || state.key && same(cell, state.key)) fail('Not on the start, the key or the exit.');
    if (state.traps.some(trap => trap.cx === cell[0] && trap.cy === cell[1])) fail('Something is already there.');
    if (state.traps.filter(trap => trap.by === gremlinId).length >= TUNING.maxOwn) fail(`You already have ${TUNING.maxOwn} traps out.`);
    if (kind === 'decoy' && state.traps.filter(trap => trap.kind === 'decoy').length >= 2) fail('Two decoy doors are plenty.');
    state.traps.push({ id: state.nextId++, kind, cx: cell[0], cy: cell[1], by: gremlinId, seenAt: null, ...(kind === 'decoy' ? { symbol: (state.symbol + 1 + Math.floor(state.random() * (TUNING.symbols - 1))) % TUNING.symbols } : {}), ...(kind === 'scare' ? { scare: SCARES[Math.floor(state.random() * SCARES.length)] } : {}) });
    note(state, nowMs, { kind: 'placed', by: gremlinId, play: kind });
  }
  gremlin.energy -= cost;
}
const cellOf = (value: { cx: unknown; cy: unknown }) => Number.isInteger(value.cx) && Number.isInteger(value.cy) && Math.abs(value.cx as number) < 64 && Math.abs(value.cy as number) < 64 ? null : fail('Invalid square.');

export const rules: GameRules<State, number[] | null, Action, Settings, View, null> = {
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
  parseInput: raw => raw === null ? null : packPose(unpackPose(raw)),
  neutralInput: () => null,
  parseAction(raw) {
    const value = raw as Record<string, unknown>;
    if (!value || typeof value !== 'object' || !Number.isInteger(value.turn)) throw new Error('Invalid action.');
    const turn = value.turn as number;
    if (value.k === 'start' || value.k === 'pass' || value.k === 'again') return { k: value.k, turn };
    cellOf(value as { cx: unknown; cy: unknown });
    if (value.k === 'hop' || value.k === 'poke') return { k: value.k, turn, cx: value.cx as number, cy: value.cy as number };
    if (value.k === 'play' && PLAY_ORDER.includes(value.kind as PlayKind)) return { k: 'play', turn, kind: value.kind as PlayKind, cx: value.cx as number, cy: value.cy as number };
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), solo = people.length === 0;
    const state = { seed: ctx.seed >>> 0, random: random(ctx.seed ^ 0x51ed27), settings, headsetId: headset.id, solo, people: people.map(person => ({ id: person.id, name: person.name, color: person.color, connected: true })),
      turns: createXrTurns(xrTurnOrder(solo ? [headset.id] : people.map(person => person.id), ctx.seed), ctx.nowMs), config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 8000, finaleMs: 60000 },
      pose: null, meter: new FlinchMeter(), rev: 0, nextId: 1, results: new Map(), mischief: new Map(), complete: false } as unknown as State;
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
    const cell: Cell = [action.cx, action.cy];
    if (action.k === 'play') { if (playerId === state.headsetId || playerId === wearer) fail('The wearer cannot play gremlin.'); play(state, playerId, action.kind, cell, nowMs); return; }
    if (playerId !== state.headsetId) fail('Only the glasses move through the maze.');
    if (nowMs < state.wearer.hopReadyAt) fail('Still landing.');
    const slimed = nowMs < state.wearer.slimedUntil, range = slimed ? TUNING.slimedRange : TUNING.hopRange;
    if (action.k === 'hop') { land(state, hopPath(state.maze, wearerCell(state), cell, range, fake(state)) ?? fail('You cannot hop there.'), nowMs); return; }
    // A poke pops a fake wall if that is what stands at the end of the corridor; a real wall just goes bonk.
    const trap = state.traps.find(item => item.kind === 'wall' && item.cx === cell[0] && item.cy === cell[1]), reachable = DIRS.some((_, dir) => { const found = firstBlocked(state.maze, wearerCell(state), dir, TUNING.hopRange, fake(state)); return !!found && same(found, cell); });
    state.wearer.hopReadyAt = nowMs + TUNING.hopCooldownMs;
    if (!trap || !reachable) { note(state, nowMs, { kind: 'bonk' }); return; }
    const points = trap.seenAt === null ? 0 : Math.min(TUNING.wallMaxPoints, Math.floor((nowMs - trap.seenAt) / 1000));
    state.traps.splice(state.traps.indexOf(trap), 1); award(state, trap.by, points); note(state, nowMs, { kind: 'pop', by: trap.by, points, cx: cell[0], cy: cell[1] });
  },
  tick(state, inputs, _dt, nowMs) {
    const raw = inputs.get(state.headsetId); state.pose = raw ? unpackPose(raw) : null;
    state.meter.feed(nowMs, state.pose?.jolt ?? null, state.flinches);
    // A closed flinch window becomes points for the gremlin who set the scare.
    for (const flinch of state.flinches.filter(item => nowMs > item.until)) {
      const score = flinchScore(flinch), points = Math.round(score / 10 * (flinch.dark ? TUNING.darkFlinchBonus : 1));
      state.flinches.splice(state.flinches.indexOf(flinch), 1); award(state, flinch.by, points);
      state.flinch = { id: flinch.id, by: flinch.by, score, points, scare: flinch.scare, at: nowMs }; note(state, nowMs, { kind: 'flinch', by: flinch.by, score, points, scare: flinch.scare });
    }
    react(state, stepXrTurns(state.turns, nowMs, state.pose && { worn: state.pose.worn, selects: state.pose.selects }, state.config, id => state.solo || !!state.people.find(person => person.id === id)?.connected), nowMs);
    if (state.sprung && nowMs - state.sprung.at > TUNING.scareShowMs) state.sprung = null;
    if (state.twist && nowMs - state.twist.at > TUNING.twistMs) state.twist = null;
    if (state.turns.phase !== 'live') return;
    const refill = Math.max(TUNING.refillMinMs, Math.min(TUNING.refillMaxMs, TUNING.refillMs * state.gremlins.length)), wearer = wearerCell(state), isFake = fake(state);
    for (const trap of state.traps) if (trap.kind === 'wall' && trap.seenAt === null && DIRS.some((_, dir) => { const found = firstBlocked(state.maze, wearer, dir, TUNING.hopRange, isFake); return !!found && found[0] === trap.cx && found[1] === trap.cy; })) trap.seenAt = nowMs;
    for (const gremlin of state.gremlins) {
      gremlin.energy = Math.min(TUNING.energyMax, gremlin.energy + 1000 / 30 / refill);
      if (!gremlin.bot || nowMs < gremlin.nextBotAt) continue;
      gremlin.nextBotAt = nowMs + 3500 + state.random() * 3500;
      const choice = chooseBotPlay({ maze: state.maze, wearer, objective: state.key ?? state.exit, start: state.start, exit: state.exit, key: state.key, traps: state.traps, energy: gremlin.energy, scares: state.settings.scares, darkReady: nowMs >= state.darkReadyAt, twistReady: nowMs >= state.twistReadyAt, own: state.traps.filter(trap => trap.by === gremlin.id).length, random: state.random });
      if (choice) { try { play(state, gremlin.id, choice.kind, choice.cell, nowMs); } catch { /* An illegal idea costs the bot nothing but this think. */ } }
    }
  },
  onPresenceChange(state, playerId, connected) { const person = state.people.find(item => item.id === playerId); if (person) person.connected = connected; },
  publicView(state, ctx) {
    const wearer = xrWearer(state.turns);
    return {
      headsetId: state.headsetId, pose: state.pose && packPose(state.pose),
      turn: { id: state.turns.turn, phase: state.turns.phase, wearer, wearerName: nameOf(state, wearer), remainingMs: Math.round(xrRemainingMs(state.turns, ctx.nowMs, state.config)), totalMs: state.config.turnMs, index: Math.min(state.turns.index, state.turns.order.length - 1), count: state.turns.order.length },
      people: state.people.map(({ id, name, color }) => ({ id, name, color })),
      gremlins: state.gremlins.map(({ id, name, color, bot, energy, points, total }) => ({ id, name, color, bot, energy: Math.floor(energy * 10), points, total })),
      maze: { w: state.maze.w, h: state.maze.h, hWalls: [...state.maze.hWalls], vWalls: [...state.maze.vWalls] }, rev: state.rev, start: [state.start[0], state.start[1]], exit: [state.exit[0], state.exit[1]], key: state.key && [state.key[0], state.key[1]], symbol: state.symbol,
      wearer: { ...state.wearer }, traps: state.traps.map(({ seenAt: _seenAt, ...trap }) => trap), twist: state.twist && { ...state.twist },
      darkUntil: state.darkUntil, darkReadyAt: state.darkReadyAt, twistReadyAt: state.twistReadyAt, sprung: state.sprung && { ...state.sprung }, flinch: state.flinch && { ...state.flinch }, events: state.events.map(event => ({ ...event })),
      recap: state.recap && { ...state.recap }, standings: standings(state), settings: { scares: state.settings.scares, comfort: state.settings.comfort, tvMap: state.settings.tvMap },
    };
  },
  playerView: () => null,
  outcome(state) {
    // People only: the headset seat is a device. Alone, there are no people and the result lives in the finale screen.
    const rows = state.solo ? [] : standings(state), escapes = rows.filter(row => row.escapeMs !== null), fastest = escapes.reduce<Standing | null>((best, row) => !best || row.escapeMs! < best.escapeMs! ? row : best, null), top = rows.reduce<Standing | null>((best, row) => row.mischief > 0 && (!best || row.mischief > best.mischief) ? row : best, null);
    return { complete: state.complete, winners: [...new Set([fastest?.id, top?.id].filter((id): id is string => !!id))], rows: rows.map((row, index) => ({ playerId: row.id, score: row.total, rank: index + 1, label: `${row.escapeMs === null ? row.hasKey ? 'Found the key' : 'Still in there' : `Out in ${Math.round(row.escapeMs / 1000)} s`} · ${row.mischief} mischief` })) };
  },
  dispose() {},
};
export default rules;
