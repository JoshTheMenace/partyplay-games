/**
 * Something's Off rules. One platform round is a whole evening: the party-xr turn director says who wears the glasses and
 * pauses when they come off; this file plays the turn (study, dark, hunt) and tells its story afterwards (the reveal).
 *
 * The information rule: `publicView` reaches every screen, the glasses included, so it carries the cabinet as it now looks
 * and never which things changed or who changed them, until a change is found or the turn is over. Those travel in
 * `playerView` to the meddlers' phones only, and in `displayView` to the TV only when the wearer cannot see it.
 */
import type { GameRules, ViewContext } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrTurnOrder, xrWearer, type XrMode, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { bait, choose, newMind, type BotMind } from './bot';
import { KINDS, PAY, PLAIN, RATTLES, SLOTS, STARE_DEG, THINGS, TIME, gazeOff, kindValue, meddled, revealMs, saltOf, sameLook, whyNot, type Action, type Happening, type Look, type Reveal, type Seat, type Secret, type Settings, type Stage, type View } from './model';

type Person = Seat & { connected: boolean; score: number };
/** One meddler's change. `n` is the number of the event that made it (0 until the dark does). */
type Change = { by: string; kind: number; a: number; b?: number; applied: boolean; n: number; found: boolean; dares: number; stared: number };
export type State = {
  headsetId: string;
  /** The people who score (in a solo room, the headset seat), then the computer meddlers. */
  roster: Person[];
  settings: Settings; config: XrTurnConfig; turns: XrTurns; pose: XrPose | null;
  /** What the glasses last said they are: decides whether the TV may be told the secrets. */
  mode: XrMode | null;
  /** The cabinet as dealt and as it stands. */
  base: Look[]; now: Look[];
  stage: Stage | null;
  /** Milliseconds left of the study or the hunt, and milliseconds of dark so far. Live turn time: they stop while paused. */
  left: number; dark: number; nextMeddle: number; hunted: number;
  /** Who meddles this turn (everyone but the wearer), their changes in the order they were chosen, and the computer ones' plans. */
  saboteurs: string[]; changes: Change[]; minds: Map<string, BotMind>;
  /** Rattles left and the earliest next one per meddler; rattles on innocent things, waiting for a wrong accusation; who made each rattle. */
  rattlers: Map<string, { left: number; nextAt: number }>; baits: { slot: number; by: string; at: number }[]; who: [number, string][];
  /** Innocent things already accused, and when the wearer's pinch thaws. */
  accused: number[]; frozenUntil: number;
  events: Happening[]; seq: number; tally: View['tally'];
  /** Points won this turn, aligned with `roster`; banked when the turn ends. */
  gains: number[]; reveal: Reveal | null;
  random: number; rev: number; complete: boolean;
};

const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const order = (state: State) => { const ids = state.roster.filter(person => !person.bot).map(person => person.id); return xrTurnOrder(ids, Math.floor(rand(state) * 0x7fffffff) + 1, Math.max(state.settings.laps, Math.ceil(2 / ids.length))); };
const seatOf = (state: State, id: string) => state.roster.findIndex(person => person.id === id);
const happen = (state: State, nowMs: number, event: Omit<Happening, 'n' | 't'>) => { state.events.push({ n: ++state.seq, t: Math.round(nowMs), ...event }); if (state.events.length > 16) state.events.shift(); return state.seq; };
/** Slots some change has claimed, optionally leaving one meddler's own out. */
const taken = (state: State, except?: string) => new Set(state.changes.flatMap(change => change.by === except ? [] : change.b === undefined ? [change.a] : [change.a, change.b]));
const live = (state: State) => state.turns.phase === 'live' || state.turns.phase === 'paused';

/** A new arrangement for the next wearer: 27 of the things, each in one of its paints, a few already small, large, upside down or wearing a face, so nothing gives itself away. */
function deal(state: State) {
  const things = [...PLAIN]; for (let i = things.length - 1; i > 0; i--) { const j = Math.floor(rand(state) * (i + 1)); [things[i], things[j]] = [things[j], things[i]]; }
  state.base = things.slice(0, SLOTS).map(item => { const thing = THINGS[item], size = rand(state); return [item, thing.colors[Math.floor(rand(state) * thing.colors.length)], size < .14 ? 0 : size > .86 ? 2 : 1, thing.flip && rand(state) < .07 ? 1 : 0, thing.face && rand(state) < .1 ? 1 : 0]; });
  const wearer = xrWearer(state.turns), hunt = state.settings.hunt * 1000;
  state.now = state.base.map(look => [...look] as Look); state.stage = null; state.left = 0; state.dark = 0; state.nextMeddle = 0; state.hunted = 0;
  state.saboteurs = state.roster.filter(person => person.id !== wearer).map(person => person.id); state.changes = [];
  state.minds = new Map(state.roster.filter(person => person.bot).map(person => [person.id, newMind(() => rand(state), hunt)]));
  state.rattlers = new Map(state.saboteurs.map(id => [id, { left: RATTLES, nextAt: 0 }])); state.baits = []; state.who = [];
  state.accused = []; state.frozenUntil = 0; state.events = []; state.tally = { found: 0, wrong: 0, gain: 0 }; state.gains = state.roster.map(() => 0); state.reveal = null;
}
/** Record a meddler's choice. Throws with a sentence for the phone when it is not allowed. */
function pick(state: State, by: string, a: number, kind: number, b?: number) {
  const mine = state.changes.find(change => change.by === by), busy = taken(state, by), name = KINDS[kind];
  if (mine?.applied) throw new Error('Your change is already made.');
  if (busy.has(a) || b !== undefined && busy.has(b)) throw new Error('Somebody else has taken that one. Pick another.');
  if (name === 'swap') { if (b === undefined || b === a) throw new Error('Tap the thing to swap it with.'); if (sameLook(state.now[a], state.now[b])) throw new Error('Those two look the same.'); }
  else { if (b !== undefined) throw new Error('Only a swap takes two things.'); const why = whyNot(name, state.now[a]); if (why) throw new Error(why); }
  const change: Change = { by, kind, a, ...(b === undefined ? {} : { b }), applied: false, n: 0, found: false, dares: 0, stared: 0 };
  if (mine) state.changes[state.changes.indexOf(mine)] = change; else state.changes.push(change);
}
const autoPick = (state: State, by: string) => { const { slot, change, other } = choose(state.now, taken(state), () => rand(state)); pick(state, by, slot, change, other); };
function rattle(state: State, by: string, slot: number, nowMs: number) {
  const own = state.changes.find(change => change.by === by && (change.a === slot || change.b === slot)), rattler = state.rattlers.get(by)!;
  if (own) own.dares++; else state.baits.push({ slot, by, at: nowMs });
  rattler.left--; rattler.nextAt = nowMs + TIME.rattleEvery; state.who.push([happen(state, nowMs, { k: 'rattle', s: slot }), by]);
}
/** The turn is over: pay the survivors, bank everyone's points and write the reveal. */
function settle(state: State, abandoned = false) {
  const wearer = seatOf(state, xrWearer(state.turns) ?? ''), made = state.changes.filter(change => change.applied), sweep = !abandoned && made.length > 0 && made.every(change => change.found);
  const items = made.map(change => { const pay = change.found || abandoned ? 0 : kindValue(change.kind) + change.dares * PAY.dare; state.gains[seatOf(state, change.by)] += pay; return { by: change.by, kind: change.kind, a: change.a, ...(change.b === undefined ? {} : { b: change.b }), found: change.found, stared: Math.round(change.stared), dares: change.dares, pay: change.found ? kindValue(change.kind) : pay }; })
    // The story is told caught ones first, then the ones that got away, the best paid last.
    .sort((x, y) => Number(y.found) - Number(x.found) || x.pay - y.pay);
  if (wearer >= 0) state.gains[wearer] += abandoned ? 0 : Math.max(0, state.tally.gain + (sweep ? PAY.sweep : 0));
  if (abandoned) state.gains.fill(0);
  state.gains.forEach((points, seat) => { state.roster[seat].score += points; });
  state.reveal = { base: state.base.map(look => [...look] as Look), items, wrongs: state.tally.wrong, sweep, gains: [...state.gains], ...(abandoned ? { abandoned: true as const } : {}) };
  state.stage = null; state.config.recapMs = abandoned ? 6000 : revealMs(items.length);
}
/** One tick of a live turn. */
function step(state: State, ms: number, nowMs: number) {
  const missing = () => state.saboteurs.filter(id => !state.changes.some(change => change.by === id));
  if (state.stage === 'study') {
    state.left -= ms;
    for (const id of missing()) { const mind = state.minds.get(id); if (mind && TIME.study - state.left >= mind.pickAt) autoPick(state, id); }
    if (state.left <= 0) { state.stage = 'dark'; state.dark = 0; state.nextMeddle = TIME.darkLead; }
  } else if (state.stage === 'dark') {
    state.dark += ms;
    // Computer meddlers never keep the wearer waiting; people get until `darkWait`, then the dark chooses for them.
    for (const id of missing()) if (state.minds.has(id) || state.dark >= TIME.darkWait) autoPick(state, id);
    const next = state.changes.find(change => !change.applied);
    if (next && state.dark >= state.nextMeddle) {
      if (next.b === undefined) state.now[next.a] = meddled(state.now[next.a], KINDS[next.kind], saltOf(next.a, state.turns.turn)); else [state.now[next.a], state.now[next.b]] = [state.now[next.b], state.now[next.a]];
      next.applied = true; next.n = happen(state, nowMs, { k: 'meddle', kind: next.kind }); state.nextMeddle = state.dark + TIME.darkEach;
    } else if (!next && !missing().length && state.dark >= state.nextMeddle - TIME.darkEach + TIME.darkTail) { state.stage = 'hunt'; state.left = state.settings.hunt * 1000; state.hunted = 0; }
  } else if (state.stage === 'hunt') {
    state.left -= ms; state.hunted += ms;
    const head = state.pose?.head, hidden = state.changes.filter(change => !change.found);
    // "Walked right past it": time the wearer's head pointed straight at a change without accusing it.
    if (head) for (const change of hidden) if (gazeOff(head, change.a) < STARE_DEG || change.b !== undefined && gazeOff(head, change.b) < STARE_DEG) change.stared += ms;
    for (const [id, mind] of state.minds) {
      const rattler = state.rattlers.get(id); if (!rattler?.left || !mind.rattles.length || state.hunted < mind.rattles[0] || nowMs < rattler.nextAt) continue;
      mind.rattles.shift();
      const own = state.changes.find(change => change.by === id && !change.found), busy = taken(state), innocent = Array.from({ length: SLOTS }, (_, slot) => slot).filter(slot => !busy.has(slot) && !state.accused.includes(slot));
      let facing = -1, off = 25; if (head) for (let slot = 0; slot < SLOTS; slot++) { const angle = gazeOff(head, slot); if (angle < off) { facing = slot; off = angle; } }
      // A bold bot dares its own change; the rest set bait.
      if (own && rand(state) < mind.bold * .5) rattle(state, id, own.a, nowMs); else if (innocent.length) rattle(state, id, bait(innocent, facing, () => rand(state)), nowMs);
    }
    // Everything found: a moment for the last cheer, then the reveal.
    if (!hidden.length) state.left = Math.min(state.left, 1200);
    if (state.left <= 0) { finishXrTurn(state.turns, nowMs); settle(state); }
  }
}
function secret(state: State, me: string | null, nowMs: number): Secret {
  const rattler = me ? state.rattlers.get(me) : undefined;
  return {
    base: state.base.map(look => [...look] as Look), now: state.now.map(look => [...look] as Look),
    changes: state.changes.map(({ by, kind, a, b, applied, found, dares }) => ({ by, kind, a, ...(b === undefined ? {} : { b }), applied, found, dares })),
    left: rattler?.left ?? 0, cool: Math.max(0, Math.round((rattler?.nextAt ?? 0) - nowMs)), who: state.who.map(([n, by]) => [n, by]),
  };
}
/** The TV may be told the secrets only when the wearer cannot see it: an opaque VR session, or the host said so. */
const spoilers = (state: State) => state.settings.tv === 'all' || state.settings.tv === 'auto' && state.mode === 'vr';

const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const oneOf = <T,>(value: unknown, options: readonly T[], message: string): T => { if (!options.includes(value as T)) throw new Error(message); return value as T; };

export const rules: GameRules<State, XrPose | null, Action, Settings, View, Secret | null> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['hunt', 'laps', 'bots', 'tv', 'xr']);
    return {
      hunt: oneOf(value.hunt ?? 45, [30, 45, 60] as const, 'The hunt lasts 30, 45 or 60 seconds.'), laps: oneOf(value.laps ?? 1, [1, 2] as const, 'Everyone wears the glasses once or twice.'),
      bots: oneOf(value.bots ?? 'auto', ['auto', 'off'] as const, 'Computer meddlers are auto or off.'), tv: oneOf(value.tv ?? 'auto', ['auto', 'all', 'safe'] as const, 'The TV shows the secrets automatically, always or never.'),
      xr: oneOf(value.xr ?? 'vr', ['vr', 'ar'] as const, 'The glasses show the shop (VR) or your own room (AR).'),
    };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: 8 }),
  parseInput: raw => raw === null ? null : unpackPose(raw),
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn', 'slot', 'change', 'other']), turn = value.turn, kind = value.kind;
    if (!whole(turn, 1, 1e6)) throw new Error('Invalid action.');
    if ((kind === 'start' || kind === 'skip' || kind === 'again') && value.slot === undefined && value.change === undefined && value.other === undefined) return { kind, turn };
    if ((kind === 'accuse' || kind === 'rattle') && whole(value.slot, 0, SLOTS - 1) && value.change === undefined && value.other === undefined) return { kind, turn, slot: value.slot };
    if (kind === 'pick' && whole(value.slot, 0, SLOTS - 1) && whole(value.change, 0, KINDS.length - 1) && (value.other === undefined || whole(value.other, 0, SLOTS - 1))) return { kind, turn, slot: value.slot, change: value.change, ...(value.other === undefined ? {} : { other: value.other }) };
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), bots = settings.bots === 'auto' || people.length < 2 ? computerPlayers(computerFill(Math.max(0, people.length - 1), 3)) : [];
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, score: 0 });
    const state = {
      headsetId: headset.id, roster: [...(people.length ? people : [headset]).map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))], settings,
      // The director never times a turn out: the stages keep their own clocks. It still pauses when the glasses come off.
      config: { ...XR_TURN_DEFAULTS, turnMs: 30 * 60000, recapMs: revealMs(3), finaleMs: 20000, abandonMs: 60000 },
      pose: null, mode: null, random: ctx.seed >>> 0 || 1, rev: 0, seq: 0, complete: false,
    } as unknown as State;
    state.turns = createXrTurns(order(state), ctx.nowMs); deal(state);
    return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const { turns, config } = state, headset = playerId === state.headsetId, person = state.roster.find(item => item.id === playerId && !item.bot);
    if (action.turn !== turns.turn) throw new Error('That turn is over.');
    if (!headset && !person) throw new Error('Only players can do that.');
    switch (action.kind) {
      case 'start':
        if (!headset && playerId !== xrWearer(turns)) throw new Error('Only whoever wears the glasses can start the turn.');
        if (!startXrTurn(turns, nowMs, config)) throw new Error(turns.phase === 'handoff' ? 'Put the glasses on first.' : 'The turn has already started.');
        state.stage = 'study'; state.left = TIME.study; return;
      case 'skip': {
        // The named wearer may pass; so may anyone once the room has waited a while for them.
        if (playerId !== xrWearer(turns) && nowMs - turns.phaseAt < 12000) throw new Error('Give them a moment: anyone can skip after 12 seconds.');
        const next = skipXrTurn(turns, nowMs);
        if (!next) throw new Error('Too late to skip: the turn has started.');
        if (next === 'next') deal(state);
        return;
      }
      case 'again':
        if (turns.phase !== 'finale') throw new Error('The evening is not over yet.');
        for (const item of state.roster) item.score = 0;
        restartXrTurns(turns, order(state), nowMs); deal(state); return;
      case 'pick':
        if (!state.saboteurs.includes(playerId)) throw new Error('You are wearing the glasses this turn: no meddling.');
        if (!live(state) || state.stage !== 'study' && state.stage !== 'dark') throw new Error(state.stage === 'hunt' ? 'Too late: the lights are back on.' : 'Wait for the turn to start.');
        pick(state, playerId, action.slot, action.change, action.other); return;
      case 'rattle': {
        if (!state.saboteurs.includes(playerId)) throw new Error('You are wearing the glasses this turn.');
        if (turns.phase !== 'live' || state.stage !== 'hunt') throw new Error('Rattles are for the hunt.');
        const rattler = state.rattlers.get(playerId)!, theirs = state.changes.find(change => change.a === action.slot || change.b === action.slot);
        if (!rattler.left) throw new Error('You are out of rattles.');
        if (nowMs < rattler.nextAt) throw new Error('Give it a second.');
        if (theirs?.found || state.accused.includes(action.slot)) throw new Error('They already know about that one.');
        if (theirs && theirs.by !== playerId) throw new Error('That one is somebody else’s handiwork. Leave it be.');
        rattle(state, playerId, action.slot, nowMs); return;
      }
      case 'accuse': {
        if (!headset) throw new Error('Only the glasses can accuse.');
        if (turns.phase !== 'live' || state.stage !== 'hunt') throw new Error('Nothing to accuse yet.');
        if (nowMs < state.frozenUntil) throw new Error('Your hands are still frozen.');
        const change = state.changes.find(item => item.a === action.slot || item.b === action.slot);
        if (change?.found || state.accused.includes(action.slot)) throw new Error('You have already tried that one.');
        if (change) { change.found = true; state.tally.found++; state.tally.gain += kindValue(change.kind); happen(state, nowMs, { k: 'found', s: action.slot, kind: change.kind, by: change.by }); return; }
        // Wrong: it costs the wearer a point and a slice of the hunt, pays every meddler, and pays whoever baited it two more.
        const baited = state.baits.filter(item => item.slot === action.slot && nowMs - item.at <= TIME.decoy).pop();
        state.accused.push(action.slot); state.tally.wrong++; state.tally.gain -= PAY.wrong; state.left -= TIME.wrongCost; state.frozenUntil = nowMs + TIME.lockout;
        for (const id of state.saboteurs) state.gains[seatOf(state, id)] += PAY.room + (id === baited?.by ? PAY.decoy : 0);
        happen(state, nowMs, { k: 'wrong', s: action.slot, ...(baited ? { by: baited.by } : {}) }); return;
      }
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const { turns, config } = state, pose = state.pose = inputs.get(state.headsetId) ?? null; if (pose) state.mode = pose.mode;
    const here = (id: string) => id === state.headsetId || !!state.roster.find(person => person.id === id)?.connected;
    for (const event of stepXrTurns(turns, nowMs, pose && { worn: pose.worn, selects: pose.selects }, config, here)) {
      if (event === 'start') { state.stage = 'study'; state.left = TIME.study; }
      else if (event === 'timeout' || event === 'abandon') settle(state, event === 'abandon');
      else if (event === 'next') deal(state);
      else if (event === 'done') state.complete = true;
    }
    if (turns.phase === 'live') step(state, dtSeconds * 1000, nowMs);
  },
  onPresenceChange(state, playerId, connected) { const person = state.roster.find(item => item.id === playerId); if (person) person.connected = connected; },
  publicView(state, ctx) {
    const { turns, pose, stage } = state, playing = live(state), over = turns.phase === 'recap', shown = over || playing && stage === 'hunt' ? state.now : playing && stage === 'study' ? state.base : null;
    return {
      rev: state.rev, roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns),
      stage: playing ? stage : null, left: Math.max(0, Math.round(stage === 'dark' ? TIME.darkWait - state.dark : state.left)), total: stage === 'study' ? TIME.study : stage === 'dark' ? TIME.darkWait : state.settings.hunt * 1000,
      scene: shown && shown.map(look => [...look] as Look), pose: pose && packPose(pose),
      saboteurs: state.saboteurs.length, locked: state.changes.length, heard: state.changes.filter(change => change.applied).sort((a, b) => a.n - b.n).map(change => change.kind),
      found: state.changes.filter(change => change.found).map(({ a, b, kind, by }) => ({ a, ...(b === undefined ? {} : { b }), kind, by })), events: state.events.map(event => ({ ...event })),
      frozen: Math.max(0, Math.round(state.frozenUntil - ctx.nowMs)), tally: { ...state.tally }, scores: state.roster.map(person => person.score), ...(over && state.reveal ? { reveal: state.reveal } : {}),
      spoilers: spoilers(state), away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
    };
  },
  /** A meddler's phone knows everything. The glasses, and the phone of whoever wears them, know nothing more than the public view. */
  playerView: (state, playerId, ctx) => live(state) && state.stage && state.saboteurs.includes(playerId) ? secret(state, playerId, ctx.nowMs) : null,
  /** The TV is not a seat, so it has no player view: this is what it is sent instead. */
  displayView: (state: State, ctx: ViewContext) => live(state) && state.stage && spoilers(state) ? secret(state, null, ctx.nowMs) : null,
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    return { complete: state.complete, winners: people.filter(person => person.score === best).map(person => person.id), rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
  },
  dispose() {},
};
export default rules;
