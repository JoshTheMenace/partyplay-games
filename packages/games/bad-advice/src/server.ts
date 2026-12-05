/**
 * Bad Advice rules. One platform round is a whole evening: the party-xr turn director says who wears the glasses and
 * pauses when they come off; this file plays the turn (a few contraptions, then the accusation) and tells its ending
 * (the reveal).
 *
 * The information rule: `publicView` reaches every screen, the glasses and the TV included, so it carries what is on the
 * bench and what has been said and pointed at in public, and never which thing is right or who is lying until that is
 * over. Those travel in `playerView`, to the advisers' phones only. There is no display view: the TV knows what the
 * wearer knows, in AR and VR alike.
 */
import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { planFor, type Plan } from './bot';
import { HOLD, KINDS, PAY, PULL, TIME, cardTargets, dealClues, dealRig, gripProgress, liarsFor, optionTargets, reachOf, revealMs, roundShapes, stepHand, worth, type Action, type Clue, type Hand, type Result, type Reveal, type Rig, type Seat, type Secret, type Settings, type Stage, type View } from './model';

type Person = Seat & { connected: boolean; score: number; /** Turns spent as a liar, so the part goes round. */ lied: number };
type Adviser = { id: string; liar: boolean; clues: Clue[]; nudge: number; plan: Plan | null; said: boolean };
export type State = {
  headsetId: string;
  /** The people who score (in a solo room, the headset seat), then the computer advisers. */
  roster: Person[];
  settings: Settings; config: XrTurnConfig; turns: XrTurns; pose: XrPose | null;
  /** This turn's contraptions, dealt when the turn is; `round` is the one that is up. */
  rigs: Rig[]; round: number;
  stage: Stage | null;
  /** Milliseconds into the stage and left on its clock. Live turn time: they stop while paused. */
  t: number; left: number;
  /** Everyone but the wearer, in card order; who lies is fixed for the turn, clues are dealt per contraption. */
  advisers: Adviser[];
  done: number[]; hand: Hand; says: [number, string][]; result: Result | null;
  /** How each finished contraption went, for the sums: what the wearer did last and where everyone was pointing. */
  log: { ok: boolean; chosen: number; answer: number[]; nudges: number[] }[];
  reveal: Reveal | null;
  random: number; rev: number; complete: boolean;
};

const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const order = (state: State) => { const ids = state.roster.filter(person => !person.bot).map(person => person.id); return xrTurnOrder(ids, Math.floor(rand(state) * 0x7fffffff) + 1, Math.max(state.settings.laps, Math.ceil(2 / ids.length))); };
const seatOf = (state: State, id: string | null) => state.roster.findIndex(person => person.id === id);
const live = (state: State) => state.turns.phase === 'live' || state.turns.phase === 'paused';
const shuffled = <T,>(state: State, list: readonly T[]) => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand(state) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };

/** A new turn: who advises, who among them lies, and the contraptions. */
function deal(state: State) {
  const wearer = xrWearer(state.turns), around = state.roster.filter(person => person.id !== wearer), shapes = roundShapes(state.settings.rounds), kinds = shuffled(state, KINDS.map((_, kind) => kind));
  // The liars: whoever has lied least so far, so the part goes round the room.
  const liars = new Set(shuffled(state, around).sort((a, b) => a.lied - b.lied).slice(0, liarsFor(around.length)).map(person => person.id));
  state.advisers = around.map(person => ({ id: person.id, liar: liars.has(person.id), clues: [], nudge: -1, plan: null, said: false }));
  state.rigs = shapes.map(([count, steps], round) => dealRig(kinds[round % kinds.length], count, steps, () => rand(state)));
  state.round = 0; state.stage = null; state.t = 0; state.left = 0; state.done = []; state.hand = { grip: null, latch: false }; state.says = []; state.result = null; state.log = []; state.reveal = null;
}
/** The next contraption comes up: clues go out to the helpers, and the computer advisers decide what to say. */
function beginRound(state: State, round: number) {
  const rig = state.rigs[round], helpers = state.advisers.filter(adviser => !adviser.liar), hands = dealClues(rig, helpers.length, () => rand(state)), adviceMs = state.settings.pace * 1000;
  helpers.forEach((adviser, index) => { adviser.clues = hands[index]; });
  if (!round) for (const adviser of state.advisers) if (adviser.liar) state.roster[seatOf(state, adviser.id)].lied++;
  for (const adviser of state.advisers) {
    if (adviser.liar) adviser.clues = [];
    adviser.nudge = -1; adviser.said = false;
    adviser.plan = state.roster[seatOf(state, adviser.id)].bot ? planFor(rig, adviser.clues, adviser.liar, round === state.rigs.length - 1, adviceMs, () => rand(state)) : null;
  }
  state.round = round; state.stage = 'intro'; state.t = 0; state.left = adviceMs; state.done = []; state.hand = { grip: null, latch: state.hand.latch }; state.says = []; state.result = null;
}
function endRound(state: State, ok: boolean, chosen: number, why: Result['why']) {
  const answer = [...state.rigs[state.round].answer];
  state.result = { ok, chosen, answer, why }; state.log.push({ ok, chosen, answer, nudges: state.advisers.map(adviser => adviser.nudge) });
  state.stage = 'result'; state.t = 0; state.hand.grip = null;
}
/** The wearer has done something to thing `option`. */
function deed(state: State, option: number) {
  const rig = state.rigs[state.round];
  if (option !== rig.answer[state.done.length]) { endRound(state, false, option, 'wrong'); return; }
  state.done.push(option); if (state.done.length === rig.answer.length) endRound(state, true, option, 'done');
}
/** The turn is over: the sums and the reveal. */
function settle(state: State, accused: string | null, nowMs: number, abandoned = false) {
  const gains = state.roster.map(() => 0), wearer = seatOf(state, xrWearer(state.turns)), liars = state.advisers.filter(adviser => adviser.liar).map(adviser => adviser.id), caught = !!accused && liars.includes(accused);
  if (!abandoned) {
    state.log.forEach((round, index) => {
      if (round.ok && wearer >= 0) gains[wearer] += worth(index);
      state.advisers.forEach((adviser, at) => {
        const seat = seatOf(state, adviser.id), nudged = round.nudges[at];
        // A helper is paid when it works, and again when the wearer did the very thing they pointed at; a liar when it does not.
        if (adviser.liar) { if (!round.ok) gains[seat] += worth(index) + (nudged >= 0 && nudged === round.chosen ? PAY.fooled : 0); }
        else if (round.ok) gains[seat] += PAY.help + (round.answer.includes(nudged) ? PAY.believed : 0);
      });
    });
    if (caught && wearer >= 0) gains[wearer] += PAY.catch;
    for (const id of liars) if (id !== accused) gains[seatOf(state, id)] += PAY.escape;
    gains.forEach((points, seat) => { state.roster[seat].score += points; });
  }
  state.reveal = { liars, accused, caught, rounds: state.log.map(round => round.ok ? 1 : 0), gains, ...(abandoned ? { abandoned: true as const } : {}) };
  state.stage = null; state.hand.grip = null; state.config.recapMs = revealMs(state.reveal); finishXrTurn(state.turns, nowMs);
}
/** One tick of a live turn. */
function step(state: State, ms: number, nowMs: number) {
  const rig = state.rigs[state.round], reach = state.pose ? reachOf(state.pose) : null;
  state.t += ms; if (!reach?.select) state.hand.latch = false;
  if (state.stage === 'intro') { if (state.t >= TIME.intro) { state.stage = 'advice'; state.t = 0; } }
  else if (state.stage === 'advice') {
    state.left -= ms;
    state.advisers.forEach((adviser, index) => {
      const plan = adviser.plan; if (!plan) return;
      if (!adviser.said && state.t >= plan.sayAt) { adviser.said = true; state.says.push([index, plan.text]); }
      if (adviser.nudge < 0 && plan.nudge >= 0 && state.t >= plan.nudgeAt) adviser.nudge = plan.nudge;
    });
    const kind = KINDS[rig.kind], done = stepHand(state.hand, reach, optionTargets(kind, rig.options.length), option => !state.done.includes(option), ms, PULL[kind]);
    if (done >= 0) deed(state, done); else if (state.left <= 0) endRound(state, false, -1, 'time');
  } else if (state.stage === 'result') {
    if (state.t < (state.result!.ok ? TIME.good : TIME.bad)) return;
    if (state.round + 1 < state.rigs.length) beginRound(state, state.round + 1); else { state.stage = 'accuse'; state.t = 0; state.left = TIME.accuse; state.hand.grip = null; }
  } else if (state.stage === 'accuse') {
    state.left -= ms;
    const card = stepHand(state.hand, reach, cardTargets(state.advisers.length), () => true, ms, 0, HOLD.card);
    if (card >= 0) settle(state, state.advisers[card].id, nowMs); else if (state.left <= 0) settle(state, null, nowMs);
  }
}

const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const oneOf = <T,>(value: unknown, options: readonly T[], message: string): T => { if (!options.includes(value as T)) throw new Error(message); return value as T; };

export const rules: GameRules<State, XrPose | null, Action, Settings, View, Secret | null> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['pace', 'rounds', 'laps', 'xr']);
    return {
      pace: oneOf(value.pace ?? 30, [20, 30, 45] as const, 'A contraption gets 20, 30 or 45 seconds.'), rounds: oneOf(value.rounds ?? 3, [2, 3, 4] as const, 'A turn has 2, 3 or 4 contraptions.'),
      laps: oneOf(value.laps ?? 1, [1, 2] as const, 'Everyone wears the glasses once or twice.'), xr: oneOf(value.xr ?? 'vr', ['vr', 'ar'] as const, 'The glasses show the workshop (VR) or your own room (AR).'),
    };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: 8 }),
  parseInput: raw => raw === null ? null : unpackPose(raw),
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn', 'round', 'option']), turn = value.turn, kind = value.kind;
    if (!whole(turn, 1, 1e6)) throw new Error('Invalid action.');
    if ((kind === 'start' || kind === 'skip' || kind === 'again') && value.round === undefined && value.option === undefined) return { kind, turn };
    if (kind === 'nudge' && whole(value.round, 0, 3) && whole(value.option, 0, 5)) return { kind, turn, round: value.round, option: value.option };
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    // Three advisers is the fewest that makes a liar worth looking for: computer ones make up the number.
    const { headset, people } = roundXrSeats(ctx.players), bots = computerPlayers(computerFill(Math.max(0, people.length - 1), 3));
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, score: 0, lied: 0 });
    const state = {
      headsetId: headset.id, roster: [...(people.length ? people : [headset]).map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))], settings,
      // The director never times a turn out: the stages keep their own clocks. It still pauses when the glasses come off.
      config: { ...XR_TURN_DEFAULTS, turnMs: 30 * 60000, recapMs: 12000, finaleMs: 20000, abandonMs: 60000 },
      pose: null, hand: { grip: null, latch: false }, random: ctx.seed >>> 0 || 1, rev: 0, complete: false,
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
        beginRound(state, 0); return;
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
        for (const item of state.roster) { item.score = 0; item.lied = 0; }
        restartXrTurns(turns, order(state), nowMs); deal(state); return;
      case 'nudge': {
        const adviser = state.advisers.find(item => item.id === playerId);
        if (!adviser) throw new Error('You are wearing the glasses this turn: no nudging.');
        if (turns.phase !== 'live' || action.round !== state.round || state.stage !== 'intro' && state.stage !== 'advice') throw new Error('Too late: that contraption is done.');
        if (action.option >= state.rigs[state.round].options.length) throw new Error('There is no such thing on the bench.');
        if (adviser.nudge >= 0) throw new Error('One nudge a contraption, and you have used it.');
        adviser.nudge = action.option; return;
      }
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const { turns, config } = state, pose = state.pose = inputs.get(state.headsetId) ?? null;
    const here = (id: string) => id === state.headsetId || !!state.roster.find(person => person.id === id)?.connected;
    for (const event of stepXrTurns(turns, nowMs, pose && { worn: pose.worn, selects: pose.selects }, config, here)) {
      // A pinch started the turn: it must be let go before it can take hold of anything.
      if (event === 'start') { state.hand.latch = true; beginRound(state, 0); }
      else if (event === 'pause') state.hand.grip = null;
      else if (event === 'timeout' || event === 'abandon') settle(state, null, nowMs, true);
      else if (event === 'next') deal(state);
      else if (event === 'done') state.complete = true;
    }
    // The stage clocks run only while the glasses are on: taking them off costs the wearer nothing.
    if (turns.phase === 'live' && state.stage && pose?.worn) step(state, dtSeconds * 1000, nowMs);
  },
  onPresenceChange(state, playerId, connected) { const person = state.roster.find(item => item.id === playerId); if (person) person.connected = connected; },
  publicView(state) {
    const { turns, pose, stage } = state, playing = live(state) && !!stage, rig = playing && stage !== 'accuse' ? state.rigs[state.round] : null, grip = playing ? state.hand.grip : null;
    return {
      rev: state.rev, roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns),
      round: state.round, rounds: state.rigs.length, stage: playing ? stage : null, t: Math.round(state.t), left: Math.max(0, Math.round(state.left)), total: stage === 'accuse' ? TIME.accuse : state.settings.pace * 1000,
      rig: rig && { kind: rig.kind, options: rig.options.map(option => [...option] as [number, number]), steps: rig.answer.length }, done: rig ? [...state.done] : [],
      grip: grip && [grip.target, Math.round(gripProgress(grip, stage === 'accuse' ? HOLD.card : HOLD.ms) * 100)],
      advisers: state.advisers.map(adviser => adviser.id), nudges: rig ? state.advisers.flatMap((adviser, index): [number, number][] => adviser.nudge >= 0 ? [[index, adviser.nudge]] : []) : [], says: rig ? state.says.map(([index, text]) => [index, text]) : [],
      result: playing && stage === 'result' && state.result ? { ...state.result, answer: [...state.result.answer] } : null, tally: state.log.map(round => round.ok ? 1 : 0),
      pose: pose && packPose(pose), scores: state.roster.map(person => person.score), ...(turns.phase === 'recap' && state.reveal ? { reveal: state.reveal } : {}),
      away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
    };
  },
  /** An adviser's phone knows its part. The glasses, and the phone of whoever wears them, know nothing more than the public view. */
  playerView(state, playerId) {
    const adviser = live(state) && state.stage ? state.advisers.find(item => item.id === playerId) : undefined; if (!adviser) return null;
    const told = state.stage !== 'accuse';
    if (!adviser.liar) return { liar: false, clues: told ? adviser.clues.map(clue => ({ ...clue })) : [], nudge: adviser.nudge };
    return {
      liar: true, clues: [], nudge: adviser.nudge, partners: state.advisers.filter(item => item.liar && item.id !== playerId).map(item => item.id),
      ...(told ? { answer: [...state.rigs[state.round].answer], told: state.advisers.filter(item => !item.liar).map((item): [string, Clue[]] => [item.id, item.clues.map(clue => ({ ...clue }))]) } : {}),
    };
  },
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    return { complete: state.complete, winners: people.filter(person => person.score === best).map(person => person.id), rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
  },
  dispose() {},
};
export default rules;
