/** A turn runs entirely in the shared room. The TV and wearer receive only public facts. */
import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrNextWearer, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { createXrRotationStore, offerXrTurn, type XrRotation } from '../../../party-xr/src/rotation.server';
import { planFor, type Plan } from './bot';
import { dealClues, dealRig, lieAbout, shuffle, trueClues } from './deck.server';
import { MAX_PHONES } from './manifest';
import { CREWS, HOLD, KINDS, PAY, PULL, TIME, cardTargets, clueText, fitting, gripProgress, liarsFor, optionTargets, reachOf, revealMs, roundShapes, stepHand, turnCount, worth, type Action, type Clue, type Hand, type Payout, type Result, type Reveal, type Rig, type Seat, type Secret, type Settings, type Stage, type View } from './model';

type Person = Seat & { connected: boolean; score: number; lied: number };
type Adviser = {
  id: string; seat: number; desk: number; liar: boolean; clues: Clue[]; nudge: number; prediction: number;
  stamp: 'ready' | 'lit' | 'spent'; points: number; payout: Payout; plan: Plan | null; said: boolean;
};
export type State = {
  headsetId: string; roster: Person[]; rotation: XrRotation;
  settings: Settings; config: XrTurnConfig; turns: XrTurns; pose: XrPose | null; carried: boolean; headsetAwayAt: number | null;
  rigs: Rig[]; round: number; stage: Stage | null; t: number; left: number; stepAt: number;
  /** One adviser per person. In large rooms several advisers act together through the same public card. */
  advisers: Adviser[]; cards: string[]; crew: number[]; evidence: number[][]; scanner: boolean; scan: string | null;
  done: number[]; hand: Hand; says: [number, string][]; result: Result | null; tally: number[]; reveal: Reveal | null;
  random: number; rev: number; complete: boolean;
};

const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const rotations = createXrRotationStore();
const present = (state: State, id: string) => id === state.headsetId || !!state.roster.find(person => person.id === id)?.connected;
function order(state: State) {
  const queue = state.rotation.order, here = queue.filter(id => present(state, id));
  const ids = here.length ? here : queue;
  return [...ids, ...ids].slice(0, turnCount(ids.length, state.settings.rotation));
}
const live = (state: State) => state.turns.phase === 'live' || state.turns.phase === 'paused';
const roll = <T>(state: State, list: readonly T[]) => shuffle(list, () => rand(state));

// A phone can sleep while its owner reads the instructions in the glasses. A headset
// still worn from the previous turn alone is no sign the next person picked it up.
function passAt(state: State) {
  const { turns, headsetAwayAt } = state;
  if (turns.phase !== 'handoff' && turns.phase !== 'ready') return 0;
  if (state.rotation.order.length === 1) return headsetAwayAt === null ? 0 : Math.max(turns.phaseAt, headsetAwayAt) + 60000;
  const waiting = turns.phase === 'handoff' && !state.pose?.worn;
  if (!waiting && !state.carried) return 0;
  if (!present(state, xrWearer(turns)!)) return turns.phaseAt + 12000;
  return waiting ? turns.phaseAt + 60000 : 0;
}

function deal(state: State) {
  const wearer = xrWearer(state.turns)!, around = state.roster.filter(person => person.id !== wearer);
  state.carried = !!state.pose?.worn;
  if (present(state, wearer)) offerXrTurn(state.rotation, wearer);
  const groups = around.length > CREWS.length;
  const list = groups ? roll(state, around) : around;
  const desks = groups ? CREWS.slice(0, Math.min(7, Math.ceil(list.length / 2))) : list;
  const members = desks.map((_, desk) => list.filter((_, i) => i % desks.length === desk));
  // Deal by crew, never by member. Prefer connected voices, then the least recent liars.
  const bias = members.map(crew => crew.reduce((sum, p) => sum + p.lied, 0) / crew.length + (crew.some(p => p.connected) ? 0 : 100));
  const liars = roll(state, desks.map((_, i) => i)).sort((a, b) => bias[a] - bias[b]).slice(0, liarsFor(desks.length));
  state.cards = desks.map(desk => desk.id);
  state.crew = groups ? state.roster.map(person => members.findIndex(group => group.includes(person))) : [];
  state.advisers = list.map((person, i) => ({
    id: person.id, seat: state.roster.indexOf(person), desk: i % desks.length, liar: liars.includes(i % desks.length),
    clues: [], nudge: -1, stamp: 'ready', prediction: -1, points: 0, payout: { flags: 0, stamp: 0, machine: 0 }, plan: null, said: false,
  }));
  const kinds = roll(state, KINDS.map((_, kind) => kind));
  state.rigs = roundShapes(state.settings.rounds).map(([count, steps], round) => dealRig(kinds[round], count, steps, () => rand(state)));
  state.round = 0; state.stage = null; state.t = state.stepAt = state.left = 0; state.done = [];
  state.hand = { grip: null, latch: false }; state.says = []; state.result = null; state.tally = []; state.reveal = null;
  state.scan = null; state.scanner = true; state.evidence = []; state.rev++;
}

function nextDeed(state: State) {
  state.says = []; state.scan = null; state.stepAt = state.t;
  let order = 0;
  for (const a of roll(state, state.advisers)) {
    if (a.stamp === 'lit') a.stamp = 'spent';
    a.nudge = -1; a.said = false;
    const person = state.roster[a.seat];
    a.plan = person.bot || (!person.connected && !state.crew.length)
      ? planFor(state.rigs[state.round], a.clues, a.liar, state.round === state.rigs.length - 1, state.left, () => rand(state), state.done.length, order++)
      : null;
  }
}
function beginRound(state: State, round: number) {
  const rig = state.rigs[round], helpers = state.advisers.filter(a => !a.liar);
  const hands = dealClues(rig, helpers.length, () => rand(state));
  helpers.forEach((a, i) => { a.clues = hands[i]; });
  for (const a of state.advisers) if (a.liar) {
    a.clues = rig.answer.map((_, i) => lieAbout(rig, i, () => rand(state)).clue);
    if (!round) state.roster[a.seat].lied++;
  }
  for (const a of state.advisers) a.payout = { flags: 0, stamp: 0, machine: 0 };
  state.round = round; state.stage = 'intro'; state.t = 0; state.left = state.settings.pace * 1000;
  state.done = []; state.hand.grip = null; state.result = null;
  nextDeed(state);
}

/** A stamp doubles the flag's weight. A tie stays with the first option in the crew's seeded seat order. */
function crewVotes(state: State, desk: number) {
  const votes = state.rigs[state.round].options.map(() => 0);
  let voters = 0;
  for (const a of state.advisers) if (a.desk === desk && a.nudge >= 0) {
    votes[a.nudge] += a.stamp === 'lit' ? 2 : 1;
    voters++;
  }
  return { votes, voters };
}
function flags(state: State) {
  return state.cards.map((_, desk) => {
    const { votes } = crewVotes(state, desk);
    const top = Math.max(...votes);
    return state.advisers.find(a => a.desk === desk && votes[a.nudge] === top)?.nudge ?? -1;
  });
}

/** Score the individual flags now. The wearer's evidence only describes the public crew flags. */
function deed(state: State, chosen: number) {
  const answer = state.rigs[state.round].answer, target = answer[state.done.length], right = chosen === target;
  state.evidence.push(flags(state).map(n => n < 0 ? 0 : n === target ? 1 : -1));
  for (const a of state.advisers) {
    const hit = a.liar ? !right && chosen >= 0 && a.nudge === chosen : a.nudge === target;
    if (hit && !a.plan) {
      const reward = a.liar ? PAY.fooled : PAY.believed, stamp = a.stamp === 'lit' ? PAY.stamp : 0;
      a.payout.flags += reward; a.payout.stamp += stamp; a.points += reward + stamp;
    }
  }
  if (right) state.done.push(chosen);
  if (right && state.done.length < answer.length) {
    state.left = Math.max(TIME.retry, state.left);
    nextDeed(state); return;
  }
  for (const a of state.advisers) if (!a.plan && (state.roster[a.seat].connected || a.nudge >= 0)) {
    a.payout.machine = a.liar ? right ? 0 : PAY.spoiled : right ? PAY.help : 0;
    a.points += a.payout.machine;
  }
  state.result = { ok: right, chosen, answer: [...answer], why: right ? 'done' : chosen < 0 ? 'time' : 'wrong' };
  state.tally.push(Number(right)); state.stage = 'result'; state.t = 0; state.hand.grip = null;
}

function settle(state: State, accused: string | null, nowMs: number, abandoned = false) {
  const gains = state.roster.map(() => 0), wearer = state.roster.findIndex(p => p.id === xrWearer(state.turns));
  const liars = state.cards.filter((_, i) => state.advisers.some(a => a.desk === i && a.liar)), caught = !!accused && liars.includes(accused);
  if (!abandoned) {
    gains[wearer] = state.tally.reduce((sum, ok, i) => sum + ok * worth(state.rigs[i].answer.length), caught ? PAY.catch : 0);
    for (const a of state.advisers) {
      const escaped = a.liar && state.cards[a.desk] !== accused && state.roster[a.seat].connected;
      const predicted = a.prediction >= 0 && state.cards[a.prediction] === accused;
      gains[a.seat] = a.points + (escaped ? PAY.escape : 0) + (predicted ? PAY.predict : 0);
    }
    gains.forEach((points, seat) => { state.roster[seat].score += points; });
  }
  state.reveal = { liars, accused, caught, rounds: [...state.tally], gains, ...(abandoned ? { abandoned: true as const } : {}) };
  state.stage = null; state.hand.grip = null; state.config.recapMs = revealMs(state.reveal); finishXrTurn(state.turns, nowMs);
}

function step(state: State, ms: number, nowMs: number) {
  const rig = state.rigs[state.round], reach = state.pose ? reachOf(state.pose) : null;
  state.t += ms; if (!reach?.select) state.hand.latch = false;
  if (state.stage === 'intro') {
    if (state.t >= TIME.intro) { state.stage = 'advice'; state.t = 0; state.hand.latch = !!reach?.select; }
  } else if (state.stage === 'advice') {
    state.left -= ms;
    for (const a of state.advisers) {
      const plan = a.plan; if (!plan) continue;
      const elapsed = state.t - state.stepAt;
      if (!a.said && elapsed >= plan.sayAt) { a.said = true; state.says.push([a.desk, plan.text]); }
      if (a.nudge < 0 && elapsed >= plan.nudgeAt) a.nudge = plan.nudge;
    }
    const kind = KINDS[rig.kind], done = stepHand(state.hand, reach, optionTargets(kind, rig.options.length), option => !state.done.includes(option), ms, PULL[kind]);
    if (done >= 0 || state.left <= 0) deed(state, done);
  } else if (state.stage === 'result') {
    if (state.t < (state.result!.ok ? TIME.good : TIME.bad)) return;
    if (state.round + 1 < state.rigs.length) beginRound(state, state.round + 1);
    else if (state.t < TIME.predict && state.advisers.some(a => a.prediction < 0 && !state.roster[a.seat].bot && state.roster[a.seat].connected)) return;
    else { state.stage = 'accuse'; state.t = 0; state.left = TIME.accuse; state.hand.grip = null; state.hand.latch = !!reach?.select; }
  } else if (state.stage === 'accuse') {
    state.left -= ms;
    const card = stepHand(state.hand, reach, cardTargets(state.cards.length), () => true, ms, 0, HOLD.card);
    if (card >= 0) settle(state, state.cards[card], nowMs); else if (state.left <= 0) settle(state, null, nowMs);
  }
}

const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
const oneOf = <T,>(value: unknown, options: readonly T[], message: string): T => { if (!options.includes(value as T)) throw new Error(message); return value as T; };

export const rules: GameRules<State, XrPose | null, Action, Settings, View, Secret | null> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['pace', 'rounds', 'rotation', 'xr']);
    return {
      pace: oneOf(value.pace ?? 30, [20, 30, 45] as const, 'A contraption gets 20, 30 or 45 seconds.'),
      rounds: oneOf(value.rounds ?? 3, [2, 3, 4] as const, 'A turn has 2, 3 or 4 contraptions.'),
      rotation: oneOf(value.rotation ?? 'party', ['quick', 'party', 'tour'] as const, 'Choose Quick, Party or Tour.'),
      xr: oneOf(value.xr ?? 'vr', ['vr', 'ar'] as const, 'Choose the workshop or your own room.'),
    };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { maxPeople: MAX_PHONES }),
  parseInput: raw => raw === null ? null : unpackPose(raw),
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn', 'round', 'option', 'step', 'stamp', 'card']);
    const { turn, kind, round, option, step, stamp, card } = value;
    if (!whole(turn, 1e6) || !turn) throw new Error('Invalid turn.');
    if ((kind === 'start' || kind === 'skip' || kind === 'again') && Object.keys(value).length === 2) return { kind, turn };
    if (kind === 'predict' && whole(card, 6) && Object.keys(value).length === 3) return { kind, turn, card };
    if (whole(round, 3) && card === undefined) {
      if (kind === 'scan' && whole(step, 1) && Object.keys(value).length === 4) return { kind, turn, round, step };
      if (kind === 'nudge' && whole(option, 5) && (step === undefined || whole(step, 1)) && (stamp === undefined || typeof stamp === 'boolean'))
        return { kind, turn, round, option, ...(step !== undefined && { step }), ...(stamp !== undefined && { stamp }) };
    }
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), bots = computerPlayers(computerFill(Math.max(0, people.length - 1), 3));
    const roster = [...(people.length ? people : [headset]), ...bots].map(({ id, name, color }, i) => ({
      id, name, color, bot: i >= Math.max(1, people.length), connected: true, score: 0, lied: 0,
    }));
    const state: State = {
      headsetId: headset.id, roster, rotation: null!, settings, turns: createXrTurns([headset.id], ctx.nowMs),
      config: { ...XR_TURN_DEFAULTS, turnMs: 300000, recapMs: 10000, finaleMs: 14000, abandonMs: 45000 },
      pose: null, carried: false, headsetAwayAt: null, rigs: [], stage: null, t: 0, left: 0, stepAt: 0, round: 0, hand: { grip: null, latch: false },
      advisers: [], cards: [], crew: [], evidence: [], scanner: true, scan: null, done: [], says: [], result: null, tally: [], reveal: null,
      random: ctx.seed >>> 0 || 1, rev: 0, complete: false,
    };
    const seeded = xrTurnOrder(roster.filter(p => !p.bot).map(p => p.id), Math.floor(rand(state) * 0x7fffffff) + 1);
    state.rotation = rotations.start(ctx, seeded);
    state.turns = createXrTurns(order(state), ctx.nowMs); deal(state);
    return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const { turns, config } = state, headset = playerId === state.headsetId;
    if (action.turn !== turns.turn) throw new Error('That turn is over.');
    if (!headset && !state.roster.some(p => p.id === playerId && !p.bot && p.connected)) throw new Error('Only players can do that.');
    const adviser = state.advisers.find(item => item.id === playerId);
    switch (action.kind) {
      case 'start':
        if (!headset && playerId !== xrWearer(turns)) throw new Error('Only whoever wears the glasses can start the turn.');
        if (!state.pose?.worn || !startXrTurn(turns, nowMs, config)) throw new Error(turns.phase === 'handoff' || !state.pose?.worn ? 'Put the glasses on first.' : 'The turn has already started.');
        beginRound(state, 0); return;
      case 'skip': {
        if (playerId !== xrWearer(turns) && nowMs - turns.phaseAt < 12000) throw new Error('Give them a moment. Anyone can skip after 12 seconds.');
        const next = skipXrTurn(turns, nowMs, id => present(state, id));
        if (!next) throw new Error('The turn has already started.');
        if (next === 'next') deal(state);
        return;
      }
      case 'again':
        if (turns.phase !== 'finale') throw new Error('The evening is not over yet.');
        for (const item of state.roster) item.score = 0;
        restartXrTurns(turns, order(state), nowMs); deal(state); return;
      case 'predict':
        if (!adviser) throw new Error('The advisers make predictions.');
        if (state.stage === 'accuse') throw new Error('Predictions closed when the cards appeared.');
        if (turns.phase !== 'live' || state.stage !== 'result' || state.round !== state.rigs.length - 1)
          throw new Error('Predict after the last contraption.');
        if (adviser.prediction >= 0) throw new Error('Your prediction is locked.');
        if (action.card >= state.cards.length) throw new Error('Choose a card on the bench.');
        adviser.prediction = action.card; return;
      case 'scan': {
        if (!headset) throw new Error('Only the glasses can scan.');
        if (turns.phase !== 'live' || state.stage !== 'advice' || action.round !== state.round || action.step !== state.done.length) throw new Error('That step is over.');
        if (!state.scanner) throw new Error('One scan each turn.');
        const rig = state.rigs[state.round], step = state.done.length, pool = roll(state, trueClues(rig, step));
        // Prefer a two-way hint that complements a helper, without releasing any private card or answer.
        const pair = pool.find(c => fitting([c], rig.options, step).length === 2 && state.advisers.some(a =>
          !a.liar && fitting([c, a.clues[step]], rig.options, step).length === 1));
        state.scan = clueText(pair ?? pool[0]); state.scanner = false; state.hand = { grip: null, latch: true }; return;
      }
      case 'nudge':
        if (!adviser) throw new Error('You are wearing the glasses this turn.');
        if (turns.phase !== 'live' || action.round !== state.round || (action.step ?? 0) !== state.done.length || state.stage !== 'intro' && state.stage !== 'advice')
          throw new Error('Too late. That step is over.');
        if (action.option >= state.rigs[state.round].options.length || state.done.includes(action.option)) throw new Error('There is no such thing left on the bench.');
        if (adviser.nudge >= 0) throw new Error('One flag per step. You have used it.');
        if (action.stamp && adviser.stamp !== 'ready') throw new Error('You already used your stamp.');
        if (action.stamp) adviser.stamp = 'lit';
        adviser.nudge = action.option; return;
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const { turns, config } = state, pose = state.pose = inputs.get(state.headsetId) ?? null;
    const here = (id: string) => present(state, id);
    if (!pose?.worn) state.carried = false;
    const pass = passAt(state);
    if (pass && nowMs >= pass) {
      if (skipXrTurn(turns, nowMs, here) === 'next') deal(state);
      return;
    }
    for (const event of stepXrTurns(turns, nowMs, pose && { worn: pose.worn, selects: pose.selects }, config, here)) {
      if (event === 'start') { state.hand.latch = true; beginRound(state, 0); }
      else if (event === 'pause' || event === 'resume') state.hand = { grip: null, latch: true };
      else if (event === 'timeout' || event === 'abandon') settle(state, null, nowMs, true);
      else if (event === 'next') deal(state);
      else if (event === 'done') state.complete = true;
    }
    if (turns.phase === 'live' && state.stage && pose?.worn) step(state, dtSeconds * 1000, nowMs);
  },
  onPresenceChange(state, playerId, connected, nowMs) {
    if (playerId === state.headsetId) state.headsetAwayAt = connected ? null : nowMs;
    const person = state.roster.find(p => p.id === playerId);
    if (person) person.connected = connected;
    if (playerId === state.headsetId && !connected) { state.pose = null; state.hand = { grip: null, latch: true }; }
    const a = state.advisers.find(item => item.id === playerId);
    if (!a || state.crew.length || (state.stage !== 'intro' && state.stage !== 'advice')) return;
    if (connected && a.plan) {
      // A returning adviser may replace a temporary computer flag. Their own accepted flag always stays locked.
      a.plan = null; a.nudge = -1;
    } else if (!connected && a.nudge < 0 && !a.plan) {
      a.plan = planFor(state.rigs[state.round], a.clues, a.liar, state.round === state.rigs.length - 1, state.left, () => rand(state), state.done.length);
      const elapsed = state.stage === 'advice' ? state.t - state.stepAt : 0;
      a.plan.sayAt += elapsed + 1000; a.plan.nudgeAt += elapsed + 1000;
    }
  },
  publicView(state, { nowMs }) {
    // Before play, a positive clock means the turn will pass to the next player.
    const pass = passAt(state);
    const { turns, pose, stage } = state, playing = live(state) && !!stage;
    const rig = playing && stage !== 'accuse' ? state.rigs[state.round] : null, grip = playing ? state.hand.grip : null;
    const picks = rig ? flags(state) : [];
    const next = turns.phase === 'recap' && turns.order.length > 1 ? xrNextWearer(turns, id => present(state, id)) : null;
    return {
      rev: state.rev, roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns), next: next === state.headsetId ? null : next,
      round: state.round, rounds: state.rigs.length, stage: playing ? stage : null, t: Math.round(state.t), left: pass ? Math.max(1, Math.ceil(pass - nowMs)) : Math.max(0, Math.round(state.left)), total: stage === 'accuse' ? TIME.accuse : state.settings.pace * 1000,
      rig: rig && { kind: rig.kind, options: rig.options.map(option => [...option] as [number, number]), steps: rig.answer.length }, done: rig ? [...state.done] : [],
      grip: grip && [grip.target, Math.round(gripProgress(grip, stage === 'accuse' ? HOLD.card : HOLD.ms) * 100)],
      advisers: [...state.cards], crew: [...state.crew], nudges: picks.flatMap((pick, index): [number, number][] => pick >= 0 ? [[index, pick]] : []),
      stamps: picks.flatMap((pick, i) => state.advisers.some(a => a.stamp === 'lit' && a.desk === i && a.nudge === pick) ? [i] : []),
      evidence: state.evidence.map(row => [...row]), scanner: state.scanner, scan: rig ? state.scan : null,
      ballots: state.advisers.filter(a => a.prediction >= 0).length,
      says: rig ? state.says.map(([index, text]) => [index, text]) : [],
      result: playing && stage === 'result' && state.result ? { ...state.result, answer: [...state.result.answer] } : null,
      tally: [...state.tally], pose: pose && packPose(pose), scores: state.roster.map(person => person.score),
      ...(turns.phase === 'recap' && state.reveal ? { reveal: state.reveal } : {}),
      away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
    };
  },
  playerView(state, playerId) {
    const a = live(state) && state.stage ? state.advisers.find(item => item.id === playerId) : undefined;
    if (!a || state.roster[a.seat].bot) return null;
    const told = state.stage === 'intro' || state.stage === 'advice';
    const common = { ...(state.stage === 'result' ? { payout: { ...a.payout } } : {}), ...(told && state.crew.length ? crewVotes(state, a.desk) : {}), nudge: a.nudge, stamped: a.stamp !== 'ready', prediction: a.prediction, earned: a.points };
    if (!a.liar) return { ...common, liar: false, clues: told ? a.clues.map(clue => ({ ...clue })) : [] };
    return {
      ...common, liar: true, clues: [],
      partners: state.cards.filter((_, i) => i !== a.desk && state.advisers.some(other => other.desk === i && other.liar)),
      ...(told ? { answer: [...state.rigs[state.round].answer], bluff: a.clues.map(clue => ({ ...clue })) } : {}),
    };
  },
  outcome(state) {
    const people = state.roster.filter(p => !p.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    let rank = 1;
    return {
      complete: state.complete, winners: people.filter(p => p.score === best).map(p => p.id),
      rows: people.map(({ id, score }, i) => {
        if (i && people[i - 1].score !== score) rank = i + 1;
        return { playerId: id, score, rank };
      }),
    };
  },
  dispose() {},
};
export default rules;
