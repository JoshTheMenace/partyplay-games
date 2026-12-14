/** One shared XR round holds the whole visit. A change lives on the server and the meddlers' phones
 * until the detective catches it or the reveal starts. Even an opaque headset can switch back to AR. */
import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrNextWearer, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { createXrRotationStore, offerXrTurn, type XrRotation } from '../../../party-xr/src/rotation.server';
import { bait, choose, newMind, type BotMind } from './bot';
import { MAX_PHONES } from './manifest';
import { COLLECTIONS, COLS, CREWS, KINDS, PAY, PLAIN, PLACES, RATTLES, SEALS, SLOTS, STARE_DEG, THINGS, TIME, darkMs, detectivePay, gazeOff, kindValue, meddled, revealMs, saltOf, sameLook, slotOnRay, whyNot, type Action, type Found, type Happening, type Look, type Pick, type Receipt, type Reveal, type Seat, type Secret, type SecretChange, type Settings, type Stage, type View } from './model';

type Person = Seat & { connected: boolean; score: number };
type Change = SecretChange & { stared: number };
type Ballot = { crew: number; pick: Pick | null; forecast: number | null; left: number; nextAt: number; dared: boolean; bait: number };
type Match = {
  headsetId: string; roster: Person[]; rotation: XrRotation; collections: number[];
  settings: Settings; config: XrTurnConfig; turns: XrTurns; pose: XrPose | null; carried: boolean; headsetAwayAt: number | null;
  tickAt: number; random: number; seq: number; rev: number; complete: boolean;
};
type Turn = {
  base: Look[]; now: Look[]; collection: number; stage: Stage | null; left: number; hunted: number;
  saboteurs: string[]; changes: Change[]; crewSlots: number[][]; ballots: Map<string, Ballot>; minds: Map<string, BotMind>;
  baits: { by: string; slot: number; at: number; focus: number }[]; seals: number[]; scanned: boolean;
  accused: number[]; frozenUntil: number; events: Happening[]; tally: View['tally']; reveal: Reveal | null;
};
export type State = Match & Turn;

const rand = (state: Match) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
function shuffle<T>(state: Match, values: T[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(rand(state) * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
const rotations = createXrRotationStore();
const present = (state: Match, id: string) => id === state.headsetId || !!state.roster.find(person => person.id === id)?.connected;
/** Small rooms all get a go. A rematch starts at the front of the remaining queue. */
function order(rotation: string[], length: Settings['length']) {
  if (length === 'single') return rotation.slice(0, 1);
  if (rotation.length === 1) return Array<string>(length === 'tour' ? 2 : 3).fill(rotation[0]);
  return rotation.slice(0, length === 'tour' ? 4 : 6);
}
const happen = (state: State, nowMs: number, event: Omit<Happening, 'n' | 't'>) => {
  state.events.push({ n: ++state.seq, t: Math.round(nowMs), ...event });
  // Keep a full cabinet's worth of simultaneous rattles plus a few accusation/scan cues.
  if (state.events.length > SLOTS + 5) state.events.shift();
};
const taken = (state: State, except = -1) => new Set(state.changes.flatMap(c => c.crew === except ? [] : c.b === undefined ? [c.a] : [c.a, c.b]));
const live = (state: State) => state.turns.phase === 'live' || state.turns.phase === 'paused';
const find = (state: State, slot: number) => state.changes.find(change => change.a === slot || change.b === slot);
const samePick = (a: Pick, b: Pick) => a.a === b.a && a.b === b.b && a.kind === b.kind;
const copy = (looks: readonly Look[]) => looks.map(look => [...look] as Look);

// A phone can sleep while its owner reads the instructions in the glasses. A headset
// still worn from the previous turn alone is no sign the next person picked it up.
function passAt(state: Match) {
  const { turns, headsetAwayAt } = state;
  if (turns.phase !== 'handoff' && turns.phase !== 'ready') return 0;
  if (state.rotation.order.length === 1) return headsetAwayAt === null ? 0 : Math.max(turns.phaseAt, headsetAwayAt) + 90000;
  const waiting = turns.phase === 'handoff' && !state.pose?.worn;
  if (!waiting && !state.carried) return 0;
  if (!present(state, xrWearer(turns)!)) return turns.phaseAt + 12000;
  return waiting ? turns.phaseAt + 90000 : 0;
}

function deal(state: Match): Turn {
  const wearer = xrWearer(state.turns)!;
  state.carried = !!state.pose?.worn;
  if (present(state, wearer)) offerXrTurn(state.rotation, wearer);
  state.rev++;
  const collection = state.collections[(state.turns.turn - 1) % state.collections.length], stock = COLLECTIONS[collection].stock.split(' ');
  const themed = PLAIN.filter(item => stock.includes(THINGS[item].id)), rest = shuffle(state, PLAIN.filter(item => !themed.includes(item)));
  const base = shuffle(state, [...themed, ...rest.slice(0, SLOTS - themed.length)]).map((item): Look => {
    const thing = THINGS[item], size = rand(state), trim = rand(state);
    return [item, thing.colors[Math.floor(rand(state) * thing.colors.length)], size < .14 ? 0 : size > .86 ? 2 : 1,
      Number(thing.flip && rand(state) < .1), trim < .06 ? 2 : trim < .12 ? 3 : thing.face && trim < .2 ? 1 : 0];
  });
  const saboteurs = state.roster.filter(person => person.id !== wearer).map(person => person.id);
  // Large parties get five independent, interleaved hands. Nobody races another crew for a slot.
  const grouped = saboteurs.length > CREWS.length;
  const crewSlots = Array.from({ length: Math.min(saboteurs.length, CREWS.length) }, (): number[] => []);
  if (grouped) {
    shuffle(state, saboteurs);
    shuffle(state, PLACES.map((_, slot) => slot)).forEach((slot, index) => crewSlots[index % crewSlots.length].push(slot));
    crewSlots.forEach(slots => slots.sort((a, b) => a - b));
  }
  return {
    collection, base, now: copy(base), stage: null, left: 0, hunted: 0, crewSlots, saboteurs, changes: [],
    ballots: new Map(saboteurs.map((id, i) => [id, { crew: i % crewSlots.length, pick: null, forecast: null, left: RATTLES, nextAt: 0, dared: false, bait: 0 }])),
    minds: new Map(state.roster.filter(p => p.bot).map(p => [p.id, newMind(() => rand(state), state.settings.hunt * 1000)])),
    baits: [], seals: [], scanned: false, accused: [], frozenUntil: 0, events: [], tally: { found: 0, wrong: 0, gain: 0 }, reveal: null,
  };
}

function pick(state: State, by: string, a: number, kind: number, b?: number) {
  const ballot = state.ballots.get(by)!, crew = ballot.crew, slots = state.crewSlots[crew], busy = taken(state, crew), name = KINDS[kind];
  if (slots.length && (!slots.includes(a) || b !== undefined && !slots.includes(b))) throw new Error('Pick from your crew’s exhibits.');
  if (busy.has(a) || b !== undefined && busy.has(b)) throw new Error('Somebody else has taken that one. Pick another.');
  if (name === 'swap') {
    if (b === undefined || b === a) throw new Error('Tap the thing to swap it with.');
    if (sameLook(state.base[a], state.base[b])) throw new Error('Those two look the same.');
    if (b < a) [a, b] = [b, a];
  } else {
    if (b !== undefined) throw new Error('Only a swap takes two things.');
    const why = whyNot(name, state.base[a]);
    if (why) throw new Error(why);
  }
  const next = { a, ...(b === undefined ? {} : { b }), kind };
  if (ballot.pick && samePick(ballot.pick, next)) throw new Error('That vote is already in.');
  ballot.pick = next;
  // Deleting and reinserting orders currently held votes by arrival. First vote breaks a tie.
  state.ballots.delete(by); state.ballots.set(by, ballot);
  const options: (Found & { votes: number })[] = [];
  for (const [id, vote] of state.ballots) if (vote.crew === crew && vote.pick) {
    const match = options.find(option => samePick(option, vote.pick!));
    if (match) match.votes++;
    else options.push({ ...vote.pick, by: id, votes: 1 });
  }
  const winner = options.reduce((best, item) => item.votes > best.votes ? item : best);
  const change = { ...winner, crew, applied: false, found: false, stared: 0 };
  const index = state.changes.findIndex(c => c.crew === crew);
  if (index < 0) state.changes.push(change);
  else state.changes[index] = change;
}

function autoPick(state: State, by: string) {
  const ballot = state.ballots.get(by)!, hand = state.crewSlots[ballot.crew], busy = taken(state);
  if (hand.length) PLACES.forEach((_, slot) => { if (!hand.includes(slot)) busy.add(slot); });
  const choice = choose(state.base, busy, () => rand(state));
  pick(state, by, choice.slot, choice.change, choice.other);
  // Unanswered hands get a house move to keep the puzzle intact. No absent player takes its credit.
  if (!state.minds.has(by)) {
    ballot.pick = null;
    Object.assign(state.changes.at(-1)!, { by: '', votes: 0 });
  }
}

function rattle(state: State, by: string, slot: number, nowMs: number) {
  const ballot = state.ballots.get(by)!, target = find(state, slot);
  if (!ballot.left) throw new Error('You are out of rattles.');
  if (state.hunted < ballot.nextAt) throw new Error('Give it a second.');
  if (target?.found || state.accused.includes(slot)) throw new Error('They already know about that one.');
  if (target && target.crew !== ballot.crew) throw new Error('That one is somebody else’s handiwork.');
  if (target && ballot.dared) throw new Error('One dare per hunt. Try a decoy.');
  if (target) ballot.dared = true;
  else {
    if (state.baits.some(bait => bait.by === by && bait.slot === slot)) throw new Error('Already rattling. Try another decoy.');
    state.baits.push({ slot, by, at: state.hunted, focus: 0 });
  }
  ballot.left--; ballot.nextAt = state.hunted + TIME.rattleEvery;
  // Echoes on one slot merge, including personal dares. The public effect never identifies its source.
  if (!state.events.some(e => e.k === 'rattle' && e.s === slot && nowMs - e.t < 500)) happen(state, nowMs, { k: 'rattle', s: slot });
}

/** A little credit for drawing the detective's ray, even when they resist the bait.
 * The server measures continuous attention, excluding dropped frames and frozen hands. */
function noticeBait(state: State, ms: number) {
  if (!state.baits.length) return;
  const aim = state.pose?.worn && state.hunted >= state.frozenUntil ? slotOnRay(state.pose.ray, state.now) : -1;
  state.baits = state.baits.filter(bait => {
    if (state.hunted - bait.at > TIME.decoy) return false;
    if (bait.focus < TIME.notice) {
      bait.focus = aim === bait.slot && ms <= 150 ? bait.focus + ms : 0;
      if (bait.focus >= TIME.notice) state.ballots.get(bait.by)!.bait += PAY.notice;
    }
    return true;
  });
}

function settle(state: State, abandoned = false) {
  const made = state.changes.filter(change => change.applied);
  const sweep = !abandoned && made.length > 0 && made.every(change => change.found);
  const items = made.map(({ by, kind, a, b, crew, found, stared }) => ({
    by, kind, a, ...(b === undefined ? {} : { b }), crew, found, stared: Math.round(stared),
    pay: found || abandoned || !by ? 0 : kindValue(kind, state.collection),
  })).sort((x, y) => Number(y.found) - Number(x.found) || x.pay - y.pay);
  const receipts: Receipt[] = [], gains = state.roster.map(person => {
    const ballot = state.ballots.get(person.id), move = items.find(item => item.crew === ballot?.crew);
    const receipt = {
      survival: ballot?.pick ? move?.pay ?? 0 : 0, bait: ballot?.bait ?? 0,
      dare: ballot?.dared && move && !move.found ? PAY.dare : 0, forecast: ballot?.forecast === state.tally.found ? PAY.forecast : 0,
    };
    receipts.push(receipt);
    const gain = abandoned ? 0 : ballot ? Math.min(PAY.cap, receipt.survival + receipt.bait + receipt.dare + receipt.forecast) : state.tally.gain;
    person.score += gain;
    return gain;
  });
  state.reveal = { base: copy(state.base), items, wrongs: state.tally.wrong, sweep, gains, receipts, ...(abandoned ? { abandoned: true as const } : {}) };
  state.rev++; state.stage = null; state.config.recapMs = abandoned ? 6000 : revealMs(items.length);
}

function study(state: State) {
  state.rev++; state.stage = 'study'; state.left = TIME.study;
}
function dark(state: State) {
  for (const [id, vote] of state.ballots) if (!state.changes.some(c => c.crew === vote.crew)) autoPick(state, id);
  state.rev++; state.stage = 'dark'; state.left = darkMs(state.changes.length);
}
function advance(state: State, ms: number, nowMs: number) {
  state.left -= ms;
  if (state.stage === 'study') {
    for (const [id, mind] of state.minds) if (!state.ballots.get(id)!.pick && TIME.study - state.left >= mind.pickAt) autoPick(state, id);
    if (state.left <= 0) dark(state);
  } else if (state.stage === 'dark') {
    const elapsed = darkMs(state.changes.length) - state.left;
    state.changes.forEach((change, i) => {
      if (change.applied || elapsed < TIME.darkLead + i * TIME.darkEach) return;
      const { a, b, kind } = change;
      if (b === undefined) state.now[a] = meddled(state.base[a], KINDS[kind], saltOf(a, state.turns.turn));
      else [state.now[a], state.now[b]] = [state.now[b], state.now[a]];
      change.applied = true; happen(state, nowMs, { k: 'meddle', kind });
    });
    if (state.left <= 0) { state.rev++; state.stage = 'hunt'; state.left = state.settings.hunt * 1000; }
  } else if (state.stage === 'hunt') {
    state.hunted += ms;
    noticeBait(state, ms);
    const head = state.pose?.head, hidden = state.changes.filter(c => !c.found);
    if (head) for (const c of hidden) if (gazeOff(head, c.a) < STARE_DEG || c.b !== undefined && gazeOff(head, c.b) < STARE_DEG) c.stared += ms;
    for (const [id, mind] of state.minds) {
      const ballot = state.ballots.get(id)!;
      if (!hidden.length || !ballot.left || !mind.rattles.length || state.hunted < mind.rattles[0] || state.hunted < ballot.nextAt) continue;
      mind.rattles.shift();
      const own = hidden.find(c => c.by === id), busy = taken(state), innocent = PLACES.map((_, slot) => slot).filter(slot => !busy.has(slot) && !state.accused.includes(slot));
      let facing = -1, off = 25;
      if (head) for (let slot = 0; slot < SLOTS; slot++) { const angle = gazeOff(head, slot); if (angle < off) { facing = slot; off = angle; } }
      if (own && !ballot.dared && rand(state) < mind.bold * .5) rattle(state, id, own.a, nowMs);
      else {
        const fresh = innocent.filter(slot => !state.baits.some(prev => prev.by === id && prev.slot === slot));
        if (fresh.length) rattle(state, id, bait(fresh, facing, () => rand(state)), nowMs);
      }
    }
    if (state.left <= 0) { finishXrTurn(state.turns, nowMs); settle(state); }
  }
}

function secret(state: State, ballot: Ballot, id: string): Secret {
  const { crew, pick, forecast, left, nextAt, dared, bait } = ballot;
  return {
    base: copy(state.base), now: copy(state.now), changes: state.changes.map(({ a, b, by, kind, crew, votes, applied, found }) => ({ a, ...(b === undefined ? {} : { b }), by, kind, crew, votes, applied, found })),
    crew, slots: [...state.crewSlots[crew]], members: [...state.ballots.values()].filter(vote => vote.crew === crew).length,
    pick: pick && { ...pick }, forecast, left, dared, bait, cool: Math.max(0, Math.round(nextAt - state.hunted)),
    decoys: state.baits.filter(entry => entry.by === id).map(entry => ({
      slot: entry.slot, noticed: entry.focus >= TIME.notice, left: Math.max(0, Math.ceil(TIME.decoy - state.hunted + entry.at)),
    })),
  };
}

const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const oneOf = <T,>(value: unknown, options: readonly T[], message: string): T => { if (!options.includes(value as T)) throw new Error(message); return value as T; };

export const rules: GameRules<State, XrPose | null, Action, Settings, View, Secret | null> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['hunt', 'length', 'collection', 'bots', 'xr']);
    const collection = value.collection ?? -1;
    if (!whole(collection, -1, COLLECTIONS.length - 1)) throw new Error('Choose an exhibition or a mystery tour.');
    return {
      hunt: oneOf(value.hunt ?? 45, [30, 45, 60] as const, 'The hunt lasts 30, 45 or 60 seconds.'),
      length: oneOf(value.length ?? 'tour', ['single', 'tour', 'long'] as const, 'Choose a visit length.'), collection,
      bots: oneOf(value.bots ?? 'auto', ['auto', 'off'] as const, 'Computer meddlers are auto or off.'),
      xr: oneOf(value.xr ?? 'vr', ['vr', 'ar'] as const, 'The glasses show the shop (VR) or your own room (AR).'),
    };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: MAX_PHONES }),
  parseInput: raw => raw === null ? null : unpackPose(raw),
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn', 'slot', 'change', 'other', 'found']), { kind, turn, slot, change, other, found } = value;
    if (!whole(turn, 1, 1e6)) throw new Error('Invalid action.');
    if (kind === 'forecast' && whole(found, 0, CREWS.length) && slot === undefined && change === undefined && other === undefined) return { kind, turn, found };
    if (found !== undefined) throw new Error('Invalid action.');
    if ((kind === 'start' || kind === 'skip' || kind === 'again' || kind === 'scan') && slot === undefined && change === undefined && other === undefined) return { kind, turn };
    if ((kind === 'accuse' || kind === 'rattle' || kind === 'seal') && whole(slot, 0, SLOTS - 1) && change === undefined && other === undefined) return { kind, turn, slot };
    if (kind === 'pick' && whole(slot, 0, SLOTS - 1) && whole(change, 0, KINDS.length - 1) && (other === undefined || whole(other, 0, SLOTS - 1))) return { kind, turn, slot, change, ...(other === undefined ? {} : { other }) };
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), bots = settings.bots === 'auto' || people.length < 2 ? computerPlayers(computerFill(Math.max(0, people.length - 1), 3)) : [];
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, score: 0 });
    const participants = people.length ? people : [headset], rotation = rotations.start(ctx, xrTurnOrder(participants.map(player => player.id), ctx.seed));
    const match: Match = {
      headsetId: headset.id, roster: [...participants.map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))], settings,
      config: { ...XR_TURN_DEFAULTS, turnMs: 180000, recapMs: revealMs(3), finaleMs: 12000, abandonMs: 45000 },
      turns: createXrTurns(order(rotation.order, settings.length), ctx.nowMs), rotation, collections: [],
      pose: null, carried: false, headsetAwayAt: null, tickAt: ctx.nowMs, random: ctx.seed >>> 0 || 1, rev: 0, seq: 0, complete: false,
    };
    match.collections = settings.collection < 0 ? shuffle(match, COLLECTIONS.map((_, i) => i)) : [settings.collection];
    return Object.assign(match, deal(match));
  },
  applyAction(state, playerId, action, nowMs) {
    const { turns, config } = state, headset = playerId === state.headsetId, person = state.roster.find(item => item.id === playerId && !item.bot);
    if (action.turn !== turns.turn) throw new Error('That turn is over.');
    if (!headset && !person) throw new Error('Only players can do that.');
    const ballot = state.ballots.get(playerId);
    switch (action.kind) {
      case 'start':
        if (!headset && playerId !== xrWearer(turns)) throw new Error('Only whoever wears the glasses can start the turn.');
        if (!state.pose?.worn || !startXrTurn(turns, nowMs, config)) throw new Error(turns.phase === 'handoff' || !state.pose?.worn ? 'Put the glasses on first.' : 'The turn has already started.');
        study(state); return;
      case 'skip': {
        if (playerId !== xrWearer(turns) && nowMs - turns.phaseAt < 12000) throw new Error('Give them a moment. Anyone can skip after 12 seconds.');
        const next = skipXrTurn(turns, nowMs, id => present(state, id));
        if (!next) throw new Error('Too late to skip. The turn has started.');
        if (next === 'next') Object.assign(state, deal(state));
        else state.rev++;
        return;
      }
      case 'again': {
        if (turns.phase !== 'finale') throw new Error('The visit is not over yet.');
        for (const item of state.roster) item.score = 0;
        const here = state.rotation.order.filter(id => present(state, id));
        restartXrTurns(turns, order(here.length ? here : state.rotation.order, state.settings.length), nowMs);
        Object.assign(state, deal(state)); return;
      }
      case 'pick':
        if (!ballot) throw new Error('You are wearing the glasses this turn.');
        if (turns.phase !== 'live' || state.stage !== 'study') throw new Error(state.stage === 'hunt' || state.stage === 'dark' ? 'Too late. Votes are locked.' : 'Wait for the turn to start or resume.');
        pick(state, playerId, action.slot, action.change, action.other); return;
      case 'forecast':
        if (!ballot || turns.phase !== 'live' || state.stage !== 'dark') throw new Error('Meddlers predict during lights out.');
        if (action.found > state.changes.length) throw new Error('That’s more than the number of tricks.');
        if (ballot.forecast !== null) throw new Error('Your prediction is locked.');
        ballot.forecast = action.found; return;
      case 'rattle':
        if (!ballot) throw new Error('You are wearing the glasses this turn.');
        if (turns.phase !== 'live' || state.stage !== 'hunt' || state.tally.found === state.changes.length) throw new Error('Rattles are for the hunt.');
        rattle(state, playerId, action.slot, nowMs); return;
      case 'seal': {
        if (!headset || turns.phase !== 'live' || state.stage !== 'study') throw new Error('Only the glasses can mark shelves during study.');
        const shelf = Math.floor(action.slot / COLS);
        if (state.seals.includes(shelf)) throw new Error('This shelf is already marked.');
        if (state.seals.length === SEALS) throw new Error('Both shelves are marked.');
        state.seals.push(shelf); happen(state, nowMs, { k: 'seal', s: shelf * COLS + 1 }); return;
      }
      case 'scan':
        if (!headset || turns.phase !== 'live' || state.stage !== 'hunt') throw new Error('Scan during the hunt with the glasses.');
        if (state.scanned) throw new Error('The scan is already active.');
        state.scanned = true; happen(state, nowMs, { k: 'scan' }); return;
      case 'accuse': {
        if (!headset) throw new Error('Only the glasses can accuse.');
        if (turns.phase !== 'live' || state.stage !== 'hunt') throw new Error('Nothing to accuse yet.');
        if (state.hunted < state.frozenUntil) throw new Error('Your hands are still frozen.');
        const slot = action.slot, change = find(state, slot);
        if (change?.found || state.accused.includes(slot)) throw new Error('You have already tried that one.');
        if (state.left <= 0 || state.tally.found === state.changes.length) throw new Error('The hunt is complete.');
        if (change) {
          change.found = true; state.tally.found++;
          if (state.tally.found === state.changes.length) state.left = Math.min(state.left, 1200);
          happen(state, nowMs, { k: 'found', s: slot, kind: change.kind, by: change.by });
        } else {
          const baiters = state.baits.filter(item => item.slot === slot);
          for (const entry of baiters) state.ballots.get(entry.by)!.bait += PAY.decoy - (entry.focus >= TIME.notice ? PAY.notice : 0);
          state.baits = state.baits.filter(item => item.slot !== slot);
          state.accused.push(slot); state.tally.wrong++; state.left -= TIME.wrongCost; state.frozenUntil = state.hunted + TIME.lockout;
          happen(state, nowMs, { k: 'wrong', s: slot, ...(baiters.length ? { by: baiters[0].by } : {}) });
        }
        state.tally.gain = detectivePay(state.tally.found, state.changes.length, state.tally.wrong);
        return;
      }
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    // The fixed step can shed catch-up ticks after a stall. Timers still use elapsed server time.
    const ms = Math.max(0, nowMs - state.tickAt);
    state.tickAt = nowMs;
    const { turns, config } = state, pose = state.pose = inputs.get(state.headsetId) ?? null;
    const here = (id: string) => present(state, id);
    if (!pose?.worn) state.carried = false;
    const pass = passAt(state);
    if (pass && nowMs >= pass) {
      if (skipXrTurn(turns, nowMs, here) === 'next') Object.assign(state, deal(state));
      return;
    }
    for (const event of stepXrTurns(turns, nowMs, pose && { worn: pose.worn, selects: pose.selects }, config, here)) {
      if (event === 'start') study(state);
      else if (event === 'timeout' || event === 'abandon') settle(state, true);
      else if (event === 'next') Object.assign(state, deal(state));
      else if (event === 'finale') state.rev++;
      else if (event === 'done') state.complete = true;
    }
    if (turns.phase === 'live' && pose?.worn) advance(state, Math.min(ms, nowMs - turns.phaseAt + dtSeconds * 1000), nowMs);
  },
  onPresenceChange(state, playerId, connected, nowMs) {
    if (playerId === state.headsetId) state.headsetAwayAt = connected ? null : nowMs;
    const person = state.roster.find(item => item.id === playerId); if (person) person.connected = connected;
  },
  publicView(state, { nowMs }) {
    // Before play, a positive clock means the turn will pass to the next player.
    const pass = passAt(state);
    const { turns, pose, stage, collection } = state, playing = live(state), over = turns.phase === 'recap';
    const shown = over || playing && stage === 'hunt' ? state.now : playing && stage === 'study' ? state.base : null;
    const hidden = stage === 'hunt' ? state.changes.flatMap(c => c.found ? [] : c.b === undefined ? [c.a] : [c.a, c.b]) : [];
    const scan = state.scanned && stage === 'hunt' ? [0, 1, 2].map(n => hidden.filter(slot => PLACES[slot][COLLECTIONS[collection].scan] === n).length) : null;
    const next = turns.phase === 'recap' && turns.order.length > 1 ? xrNextWearer(turns, id => present(state, id)) : null;
    return {
      rev: state.rev, roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns), next: next === state.headsetId ? null : next, collection,
      stage: playing ? stage : null, left: pass ? Math.max(1, Math.ceil(pass - nowMs)) : Math.max(0, Math.round(state.left)), total: stage === 'study' ? TIME.study : stage === 'dark' ? darkMs(state.changes.length) : state.settings.hunt * 1000,
      scene: shown && copy(shown), pose: pose && packPose(pose), grouped: !!state.crewSlots[0]?.length,
      saboteurs: state.crewSlots.length, locked: state.changes.length, heard: state.changes.filter(c => c.applied).map(c => c.kind),
      seals: state.seals.map(row => [row, stage === 'hunt' ? hidden.filter(slot => Math.floor(slot / COLS) === row).length : -1]), scan,
      found: state.changes.filter(change => change.found).map(({ a, b, kind, by }) => ({ a, ...(b === undefined ? {} : { b }), kind, by })),
      accused: [...state.accused], events: state.events.map(event => ({ ...event })), frozen: Math.max(0, Math.round(state.frozenUntil - state.hunted)),
      tally: { ...state.tally }, scores: state.roster.map(person => person.score), reveal: over ? state.reveal : null,
      away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
    };
  },
  playerView(state, playerId) {
    const ballot = state.ballots.get(playerId);
    return live(state) && state.stage && ballot ? secret(state, ballot, playerId) : null;
  },
  displayView: () => null,
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    return { complete: state.complete, winners: people.filter(person => person.score === best).map(person => person.id), rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.findIndex(other => other.score === person.score) })) };
  },
  dispose() {},
};
export default rules;
