/**
 * Thin Air rules. One platform round is a whole evening: the party-xr turn director says who wears the glasses and runs
 * the clock; this file owns the word, the ink, the guesses and the score. The word exists in two places only: this state
 * and the private view of the headset seat.
 */
import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, skipXrTurn, splitXrSeats, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrTurnOrder, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { planBot, type BotGuess } from './bot';
import { LOOKALIKES, WORDS } from './content';
import { INK, addTail, isPacked, pointCount, simplify, tailOf, type Growing } from './ink';
import { judge, knownWords, type Entry } from './match';
import { COLORS, DRAWER_POINTS, GUESS_MAX, LAST_CALL_MS, type Action, type FeedItem, type Pen, type PrivateView, type PublicView, type Seat, type Settings, type Verdict } from './types';

const KNOWN = knownWords(WORDS, LOOKALIKES);
type Stroke = { k: number; c: number; d: string };
type Person = Seat & { connected: boolean; score: number };
type Turn = {
  choices: Entry[]; entry: Entry | null; hint: number[];
  /** The wearer has confirmed the glasses are on their own head: until then the previous wearer may still be looking. */
  unlocked: boolean;
  strokes: Stroke[]; open: Stroke & Growing | null;
  /** The highest stroke number this turn has finished with: the glasses drop their local copy up to here. */
  closed: number;
  /** Points in closed strokes. */
  points: number;
  got: string[]; gains: number[]; feed: FeedItem[]; feedN: number; wrong: string[];
  mine: Map<string, { at: number; list: { text: string; kind: Verdict }[] }>;
  bots: { id: string; plan: BotGuess[] }[];
  /** Milliseconds of this turn with real ink on show: the computer guessers' clock. */
  inkMs: number;
  lastCall: boolean;
};
export type Input = { pose: XrPose; tip: string; pen: Pen | null } | null;
export type State = {
  headsetId: string;
  /** The people who score (in a solo room, the headset seat), then the computer guessers. */
  roster: Person[];
  settings: Settings; config: XrTurnConfig; turns: XrTurns; turn: Turn;
  random: number; used: Set<string>; rev: number; input: Input; complete: boolean;
};

const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const order = (state: State) => { const ids = state.roster.filter(person => !person.bot).map(person => person.id); return xrTurnOrder(ids, Math.floor(rand(state) * 0x7fffffff) + 1, Math.max(state.settings.laps, Math.ceil(3 / ids.length))); };
/** A fresh turn: one unused word of each difficulty, an empty sky. */
function deal(state: State): Turn {
  const choices = (state.settings.words === 'easy' ? [0, 1, 2] as const : [1, 2, 3] as const).map(level => {
    const fresh = WORDS.filter(entry => entry.level === level && !state.used.has(entry.word)), pool = fresh.length ? fresh : WORDS.filter(entry => entry.level === level);
    const entry = pool[Math.floor(rand(state) * pool.length)]; state.used.add(entry.word); return entry;
  });
  state.rev++;
  return { choices, entry: null, hint: [], unlocked: state.roster[0].id === state.headsetId, strokes: [], open: null, closed: 0, points: 0, got: [], gains: state.roster.map(() => 0), feed: [], feedN: 0, wrong: [], mine: new Map(), bots: [], inkMs: 0, lastCall: false };
}
/** The turn goes live. A wearer who started from their phone gets one of the three at random. */
function begin(state: State) {
  const turn = state.turn; turn.entry ??= turn.choices[Math.floor(rand(state) * turn.choices.length)];
  turn.bots = state.roster.filter(person => person.bot).map(person => ({ id: person.id, plan: planBot(() => rand(state), turn.entry!, WORDS, KNOWN) }));
}
function close(state: State) {
  const turn = state.turn, stroke = turn.open; if (!stroke) return;
  turn.open = null; turn.closed = Math.max(turn.closed, stroke.k);
  if (!stroke.d) return;
  turn.strokes.push({ k: stroke.k, c: stroke.c, d: simplify(stroke.d) }); turn.points += pointCount(turn.strokes.at(-1)!.d); state.rev++;
}
/** Feed the pen's held state into the drawing. Tails overlap, so a dropped or repeated input changes nothing. */
function draw(state: State, held: Pen | null) {
  const turn = state.turn, pen = held?.t === state.turns.turn ? held : null;
  if (turn.open && pen?.k !== turn.open.k) close(state);
  if (!pen || pen.k <= turn.closed) return;
  if (!turn.open) {
    if (turn.strokes.length >= INK.strokes) { if (!pen.on) turn.closed = pen.k; return; }
    turn.open = { k: pen.k, c: pen.c, d: '', lost: 0 };
  }
  addTail(turn.open, pen.i, pen.d, Math.min(INK.strokePoints, INK.points - turn.points) - pointCount(turn.open.d));
  if (!pen.on) close(state);
}
/** One guess, from a person or a computer guesser. Only a wrong guess keeps its text in public. */
function guess(state: State, id: string, text: string, nowMs: number): Verdict {
  const turn = state.turn, kind = judge(text, turn.entry!, KNOWN), index = state.roster.findIndex(person => person.id === id);
  if (kind === 'correct') {
    const points = Math.round((100 + 400 * xrRemainingMs(state.turns, nowMs, state.config) / state.config.turnMs) / 10) * 10 + (turn.got.length ? 0 : 100);
    turn.got.push(id); turn.gains[index] += points; state.roster[index].score += points;
  } else if (kind === 'wrong' && turn.wrong.length < 24 && !turn.wrong.includes(text)) turn.wrong.push(text);
  turn.feed.push({ n: ++turn.feedN, by: id, kind, ...(kind === 'wrong' ? { text } : {}) }); if (turn.feed.length > 8) turn.feed.shift();
  return kind;
}
/** The turn is over: the wearer scores for everyone who got it. */
function settle(state: State) {
  const turn = state.turn, index = state.roster.findIndex(person => person.id === xrWearer(state.turns));
  close(state);
  if (!turn.entry || index < 0) return;
  const points = turn.got.length * DRAWER_POINTS[turn.entry.level]; turn.gains[index] += points; state.roster[index].score += points;
}
const mask = (word: string, hint: readonly number[] | null) => [...word].map((char, index) => /[a-z]/.test(char) && hint && !hint.includes(index) ? '_' : char).join(' ');
const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

export const rules: GameRules<State, Input, Action, Settings, PublicView, PrivateView> = {
  validateSettings(raw) {
    const value = record(raw ?? {}, ['seconds', 'laps', 'bots', 'words']), seconds = value.seconds ?? 70, laps = value.laps ?? 1, bots = value.bots ?? 'auto', words = value.words ?? 'hard';
    if (seconds !== 45 && seconds !== 70 && seconds !== 90) throw new Error('Choose 45, 70 or 90 seconds a turn.');
    if (laps !== 1 && laps !== 2) throw new Error('Everyone wears the glasses once or twice.');
    if (bots !== 'auto' && bots !== 'off') throw new Error('Computer guessers are auto or off.');
    if (words !== 'hard' && words !== 'easy') throw new Error('Words are hard or easy.');
    return { seconds, laps, bots, words };
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: 8 }),
  parseInput(raw) {
    if (raw === null) return null;
    const value = record(raw, ['pose', 'tip', 'pen']), pose = unpackPose(value.pose);
    if (value.tip !== '' && !(isPacked(value.tip, 1) && value.tip.length === 6)) throw new Error('Invalid pen tip.');
    if (value.pen === null) return { pose, tip: value.tip, pen: null };
    const pen = record(value.pen, ['t', 'k', 'c', 'i', 'd', 'on']);
    if (!whole(pen.t, 1, 1e6) || !whole(pen.k, 1, 1e6) || !whole(pen.c, 0, COLORS.length - 1) || !whole(pen.i, 0, 4096) || !isPacked(pen.d, INK.tail) || typeof pen.on !== 'boolean') throw new Error('Invalid pen.');
    return { pose, tip: value.tip, pen: { t: pen.t, k: pen.k, c: pen.c, i: pen.i, d: pen.d, on: pen.on } };
  },
  neutralInput: () => null,
  parseAction(raw) {
    const value = record(raw, ['kind', 'turn', 'index', 'text', 'tool']), turn = value.turn;
    if (!whole(turn, 1, 1e6)) throw new Error('Invalid turn.');
    if (value.kind === 'pick' && whole(value.index, 0, 2)) return { kind: 'pick', turn, index: value.index };
    if (value.kind === 'tool' && (value.tool === 'undo' || value.tool === 'clear' || value.tool === 'done')) return { kind: 'tool', turn, tool: value.tool };
    if (value.kind === 'again' || value.kind === 'here' || value.kind === 'go' || value.kind === 'skip') return { kind: value.kind, turn };
    if (value.kind === 'guess' && typeof value.text === 'string' && value.text.length <= GUESS_MAX * 2) {
      const text = value.text.normalize('NFKC').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, GUESS_MAX).trim();
      if (text) return { kind: 'guess', turn, text };
      throw new Error('Type a guess first.');
    }
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const split = splitXrSeats(ctx.players);
    // The registry contract creates rounds without lobby choices: the first seat then stands in as the glasses.
    const headset = split.headset ?? ctx.players[0], people = split.headset ? split.people : ctx.players.slice(1), bots = settings.bots === 'auto' ? computerPlayers(computerFill(Math.max(0, people.length - 1), 3)) : [];
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, score: 0 });
    const state: State = {
      headsetId: headset.id, roster: [...(people.length ? people : [headset]).map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))], settings,
      // readyMs 0: the glasses may still be changing heads, so only the wearer starts a turn.
      config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 9000, finaleMs: 20000, readyMs: 0, abandonMs: 60000 },
      turns: null!, turn: null!, random: ctx.seed >>> 0 || 1, used: new Set(), rev: 0, input: null, complete: false,
    };
    state.turns = createXrTurns(order(state), ctx.nowMs); state.turn = deal(state);
    return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const { turns, turn, config } = state, headset = playerId === state.headsetId, person = state.roster.find(item => item.id === playerId && !item.bot);
    if (action.turn !== turns.turn) throw new Error('That turn is over.');
    switch (action.kind) {
      case 'here':
        if (!headset) throw new Error('Only the glasses can say they are on.');
        if (turns.phase !== 'ready') throw new Error('Put the glasses on first.');
        turn.unlocked = true; return;
      case 'skip': {
        if (playerId !== xrWearer(turns) || headset) throw new Error('Only the person whose turn it is can pass.');
        const next = skipXrTurn(turns, nowMs);
        if (!next) throw new Error('Too late to pass: the turn has started.');
        if (next === 'next') state.turn = deal(state);
        return;
      }
      case 'pick': case 'go':
        if (action.kind === 'pick' ? !headset : playerId !== xrWearer(turns)) throw new Error(action.kind === 'pick' ? 'Only the glasses choose the word.' : 'Only the person wearing the glasses can start.');
        if (turns.phase !== 'ready') throw new Error(turn.entry ? 'The word is already chosen.' : 'Put the glasses on first.');
        if (action.kind === 'pick') { if (!turn.unlocked) throw new Error('Pinch the big button first.'); turn.entry = turn.choices[action.index]; }
        startXrTurn(turns, nowMs, config); begin(state); return;
      case 'tool':
        if (!headset) throw new Error('Only the glasses hold the pen.');
        if (turns.phase !== 'live') throw new Error('The pen is down.');
        if (action.tool === 'done') { if (!turn.lastCall) { turn.lastCall = true; turns.endsAt = Math.min(turns.endsAt, nowMs + LAST_CALL_MS); } return; }
        // An unfinished stroke is thrown away with the rest.
        if (turn.open) { turn.closed = Math.max(turn.closed, turn.open.k); turn.open = null; if (action.tool === 'undo') { state.rev++; return; } }
        if (action.tool === 'undo') turn.points -= pointCount(turn.strokes.pop()?.d ?? ''); else { turn.strokes = []; turn.points = 0; }
        state.rev++; return;
      case 'guess': {
        if (headset || !person) throw new Error('The glasses draw. Phones guess.');
        if (turns.phase !== 'live' && turns.phase !== 'paused') throw new Error('Wait for the drawing to start.');
        if (playerId === xrWearer(turns)) throw new Error('You are drawing this one.');
        if (turn.got.includes(playerId)) throw new Error('You already got it.');
        const mine = turn.mine.get(playerId) ?? { at: -Infinity, list: [] };
        if (nowMs - mine.at < 400) throw new Error('One guess at a time.');
        mine.at = nowMs; mine.list.push({ text: action.text, kind: guess(state, playerId, action.text, nowMs) }); if (mine.list.length > 6) mine.list.shift();
        turn.mine.set(playerId, mine); return;
      }
      case 'again':
        if (!headset && !person) throw new Error('Only players can start another evening.');
        if (turns.phase !== 'finale') throw new Error('The evening is not over yet.');
        for (const item of state.roster) item.score = 0;
        restartXrTurns(turns, order(state), nowMs); state.turn = deal(state); return;
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const input = state.input = inputs.get(state.headsetId) ?? null, { turns, config } = state;
    const here = (id: string) => id === state.headsetId || !!state.roster.find(person => person.id === id)?.connected;
    // `selects: 0` keeps a stray pinch from starting the turn: here the wearer starts it by choosing a word.
    for (const event of stepXrTurns(turns, nowMs, input && { worn: input.pose.worn, selects: 0 }, config, here)) {
      if (event === 'start') begin(state);
      else if (event === 'timeout' || event === 'abandon') settle(state);
      else if (event === 'next') state.turn = deal(state);
      else if (event === 'done') state.complete = true;
    }
    const turn = state.turn;
    if (turns.phase !== 'live') { close(state); return; }
    draw(state, input?.pen ?? null);
    const word = turn.entry!.word;
    if (!turn.hint.length && word.length > 3 && xrRemainingMs(turns, nowMs, config) <= config.turnMs / 2) { const letters = [...word].flatMap((char, index) => /[a-z]/.test(char) ? [index] : []); turn.hint = [letters[Math.floor(rand(state) * letters.length)]]; }
    if (turn.points + pointCount(turn.open?.d ?? '') >= 12) turn.inkMs += dtSeconds * 1000;
    for (const bot of turn.bots) while (bot.plan.length && bot.plan[0].at <= turn.inkMs && !turn.got.includes(bot.id)) guess(state, bot.id, bot.plan.shift()!.text, nowMs);
    const wearer = xrWearer(turns), guessers = state.roster.filter(person => person.id !== wearer && (person.bot || person.connected));
    if (guessers.length && guessers.every(person => turn.got.includes(person.id)) && finishXrTurn(turns, nowMs)) settle(state);
  },
  onPresenceChange(state, playerId, connected) { const person = state.roster.find(item => item.id === playerId); if (person) person.connected = connected; },
  publicView(state, ctx) {
    const { turns, turn, config, input } = state, shown = !!turn.entry && (turns.phase === 'recap' || turns.phase === 'finale' || turns.phase === 'done'), drawing = !!turn.entry && (shown || turns.phase === 'live' || turns.phase === 'paused');
    return {
      rev: state.rev, ink: turn.strokes.map(stroke => stroke.c + stroke.d), roster: state.roster.map(({ id, name, color, bot }) => ({ id, name, color, bot })), headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns),
      endsAt: turns.endsAt, remainingMs: xrRemainingMs(turns, ctx.nowMs, config), turnMs: config.turnMs,
      mask: drawing ? mask(turn.entry!.word, shown ? null : turn.hint) : '', level: drawing ? turn.entry!.level : null,
      ...(shown ? { word: turn.entry!.word, wrong: [...turn.wrong], gains: [...turn.gains] } : {}),
      got: [...turn.got], feed: turn.feed.map(item => ({ ...item })), scores: state.roster.map(person => person.score), away: state.roster.filter(person => !person.bot && !person.connected).map(person => person.id),
      pose: input ? packPose(input.pose) : null, tip: input?.tip ?? '', pen: turn.open ? { t: turns.turn, k: turn.open.k, c: turn.open.c, ...tailOf(turn.open.d) } : null,
      used: Math.min(1, (turn.points + pointCount(turn.open?.d ?? '')) / INK.points), lastCall: turn.lastCall,
    };
  },
  playerView(state, playerId) {
    const { turns, turn } = state;
    if (playerId === state.headsetId) return {
      seat: 'headset', closed: turn.closed,
      choices: turns.phase === 'ready' && turn.unlocked ? turn.choices.map(({ word, level }) => ({ word, level })) : null,
      word: turn.entry && (turns.phase === 'live' || turns.phase === 'paused' || turns.phase === 'recap') ? turn.entry.word : null,
    };
    const index = state.roster.findIndex(person => person.id === playerId);
    return { seat: 'phone', mine: (turn.mine.get(playerId)?.list ?? []).map(item => ({ ...item })), points: turn.got.includes(playerId) ? turn.gains[index] : null };
  },
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
    return { complete: state.complete, winners: people.filter(person => person.score === best).map(person => person.id), rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
  },
  dispose() {},
};
export default rules;
