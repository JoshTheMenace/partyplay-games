/**
 * Thin Air rules. One platform round is a whole evening: the party-xr turn director says who wears the glasses and runs
 * the clock; this file owns the word, the ink, the guesses and the score. The word exists in three places only: this
 * state, the private view of the headset seat, and (for a word out of the hat) the private view of whoever wrote it.
 */
import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, computerFill, computerPlayers, createXrTurns, finishXrTurn, packPose, parseXrSeat, restartXrTurns, roundXrSeats, skipXrTurn, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrWearer, type XrPose, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/index';
import { createXrRotationStore, offerXrTurn, type XrRotation } from '../../../party-xr/src/rotation.server';
import { planBot, type BotGuess } from './bot';
import { BLEEP, isRude } from './clean';
import { LOOKALIKES, WORDS } from './content';
import { INK, addTail, isPacked, pointCount, simplify, tailOf, type Growing } from './ink';
import { fold, judge, knownWords, type Entry } from './match';
import { cleanTuning, type Tuning } from './tuning';
import { COLORS, DEFAULT_SETTINGS, FADE_MS, GUESS_MAX, HAT, HINT_AT, LAST_CALL_MS, LAUGH_POINTS, LEVEL_FACTOR, NUDGE_MS, PACKS, SCORE, TWISTS, TWIST_FACTOR, turnCount, type Action, type Award, type FeedItem, type GalleryItem, type Pen, type PrivateView, type PublicView, type Seat, type Settings, type TwistId, type Verdict, type WrongGuess } from './types';

const KNOWN = knownWords(WORDS, LOOKALIKES);
/** A twist comes up this often under "some": about one turn in three, never the first and never twice running. */
const TWIST_CHANCE = .35, TWIST_IDS = Object.keys(TWISTS) as TwistId[];
/** A phone gone this long is passed over when the glasses move on; it gets one more chance at the end of the evening. */
const AWAY_MS = 20000, GALLERY_POINTS = 400;
type Stroke = { k: number; c: number; d: string; at: number };
type Person = Seat & { connected: boolean; awayAt: number; score: number; hits: number; fastest: number; close: number; laughs: number };
type HatWord = { word: string; by: string };
type Drawn = GalleryItem & { size: number };
type Turn = {
  /** The last sign of life before the turn starts (dealt, glasses on, lesson done): the nudge counts from here. */
  at: number;
  choices: Entry[]; offered: HatWord | null; entry: Entry | null; author: number; twist: TwistId | null;
  packShown: boolean; hints: number; hint: number[];
  /** The wearer has confirmed the glasses are on their own head: until then the previous wearer may still be looking. */
  unlocked: boolean;
  /** Steps of the first-time lesson this wearer has done, for the room to follow. */
  step: number;
  /** Ink on show, and ink a twist has wiped: the reveal and the gallery bring it back. */
  strokes: Stroke[]; faded: Stroke[]; open: (Omit<Stroke, 'at'> & Growing) | null;
  /** The highest stroke number this turn has finished with: the glasses drop their local copy up to here. */
  closed: number;
  /** Points in closed strokes, wiped ones included. */
  points: number;
  /** Roster indexes in the order they got it; `times` holds each one's points for speed alone. */
  got: number[]; times: number[]; gains: number[]; feed: FeedItem[]; feedN: number; wrong: WrongGuess[];
  mine: Map<string, { at: number; list: { text: string; kind: Verdict }[] }>; votes: Map<string, number>;
  bots: { index: number; plan: BotGuess[] }[];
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
  rotation: XrRotation; requeued: Set<string>;
  /** The room remembers cards, tuning, lessons and volunteers between rounds. */
  sitting: Set<string>;
  used: Set<string>; hat: HatWord[]; tuning: Partial<Tuning>; taught: Set<string>;
  records: Drawn[]; gallery: GalleryItem[]; awards: Award[] | null; fave: { by: number; text: string } | null;
  twisted: boolean; lastTwist: TwistId | null;
  random: number; rev: number; input: Input; complete: boolean;
};

/** What a room has already drawn and what is still in its hat, kept between rounds so "Play again" brings fresh words. */
const rotations = createXrRotationStore();
const ROOMS = new Map<string, Pick<State, 'used' | 'hat' | 'tuning' | 'taught' | 'sitting'>>();
export const forgetRooms = () => { ROOMS.clear(); rotations.clear(); };
function remember(roomId: string) {
  const memory = ROOMS.get(roomId) ?? { used: new Set<string>(), hat: [], tuning: {}, taught: new Set<string>(), sitting: new Set<string>() };
  ROOMS.delete(roomId); ROOMS.set(roomId, memory);
  if (ROOMS.size > 200) ROOMS.delete(ROOMS.keys().next().value!);
  return memory;
}

/** At Done, a computer guesser whose answer was due within this much more drawing time gives it in the last call. */
const BOT_RUSH_MS = 20000;
const rand = (state: State) => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
const pick = <T,>(state: State, list: readonly T[]) => list[Math.floor(rand(state) * list.length)];
const tens = (points: number) => Math.round(points / 10) * 10;
const fresh = (state: State) => { const wearer = xrWearer(state.turns); return state.settings.tutorial && !!wearer && !state.taught.has(wearer); };
const present = (person: Person, nowMs: number) => person.connected || nowMs - person.awayAt < AWAY_MS;
/** Somebody who can take the glasses now: not sitting out, and their phone not long gone. */
const usable = (state: State, id: string, nowMs: number) => { const person = state.roster.find(item => item.id === id); return id === state.headsetId || !!person && !state.sitting.has(id) && present(person, nowMs); };
function order(state: State, nowMs: number) {
  const ids = state.rotation.order.filter(id => usable(state, id, nowMs));
  return ids.length ? Array.from({ length: turnCount(state.settings.length, ids.length) }, (_, i) => ids[i % ids.length]) : [];
}
/** A hat word needs somebody besides the artist and the writer to guess it. */
const canOffer = (state: State, word: HatWord, nowMs: number) => state.roster.some(person => person.id !== xrWearer(state.turns) && person.id !== word.by && present(person, nowMs));
function cards(state: State, nowMs: number) {
  const { choices, offered } = state.turn;
  return offered && !canOffer(state, offered, nowMs) ? choices.slice(0, 3) : choices;
}

/** A fresh turn: one unused word of each difficulty from different packs, perhaps one out of the hat, an empty sky. */
function deal(state: State, nowMs: number): Turn {
  const { settings, turns } = state, wearer = xrWearer(turns), packs = new Set<string>();
  if (wearer) offerXrTurn(state.rotation, wearer);
  const choices = !wearer ? [] : (settings.words === 'easy' ? [0, 1, 2] : [1, 2, 3]).map(level => {
    const all = WORDS.filter(entry => entry.level === level && (settings.pack === 'mix' || entry.cat === settings.pack));
    const unused = all.filter(entry => !state.used.has(entry.word)), varied = unused.filter(entry => !packs.has(entry.cat));
    const entry = pick(state, varied.length ? varied : unused.length ? unused : all);
    state.used.add(entry.word); packs.add(entry.cat); return entry;
  });
  const hat = wearer && settings.hat ? state.hat.filter(item => item.by !== wearer && canOffer(state, item, nowMs)) : [], offered = hat.length ? pick(state, hat) : null;
  if (offered) choices.push({ word: offered.word, level: 2, cat: 'hat' });
  // A first-time wearer has enough to learn without a twist.
  const twist = !wearer || settings.twists === 'off' || settings.twists === 'some' && (turns.index === 0 || state.twisted || fresh(state) || rand(state) >= TWIST_CHANCE) ? null : pick(state, TWIST_IDS.filter(id => id !== state.lastTwist));
  state.twisted = !!twist; state.lastTwist = twist ?? state.lastTwist; state.rev++;
  state.config.turnMs = twist === 'rush' ? Math.max(25000, settings.seconds * 500) : settings.seconds * 1000;
  return {
    at: nowMs, choices, offered, entry: null, author: -1, twist, packShown: false, hints: 0, hint: [], unlocked: state.roster[0].id === state.headsetId, step: 0,
    strokes: [], faded: [], open: null, closed: 0, points: 0, got: [], times: state.roster.map(() => 0), gains: state.roster.map(() => 0), feed: [], feedN: 0, wrong: [],
    mine: new Map(), votes: new Map(), bots: [], inkMs: 0, lastCall: false,
  };
}
/** The director has moved the glasses on: pass over anyone who cannot take them, then deal. Someone whose phone was only asleep is asked once more at the end. */
function arrive(state: State, nowMs: number) {
  const { turns } = state;
  for (let id = xrWearer(turns); id && !usable(state, id, nowMs); id = xrWearer(turns)) {
    if (!state.sitting.has(id) && !state.requeued.has(id)) { state.requeued.add(id); turns.order.push(id); }
    if (skipXrTurn(turns, nowMs) === 'finale') return finish(state);
  }
  state.turn = deal(state, nowMs);
}
/** The turn goes live. A wearer who started from their phone gets one of the cards at random. */
function begin(state: State) {
  const turn = state.turn, entry = turn.entry ??= pick(state, turn.choices.slice(0, 3));
  if (entry.cat === 'hat' && turn.offered) { turn.author = state.roster.findIndex(person => person.id === turn.offered!.by); state.hat.splice(state.hat.indexOf(turn.offered), 1); }
  turn.bots = state.roster.flatMap((person, index) => person.bot ? [{ index, plan: planBot(() => rand(state), entry, WORDS, KNOWN) }] : []);
}
function close(state: State, nowMs: number) {
  const turn = state.turn, stroke = turn.open; if (!stroke) return;
  turn.open = null; turn.closed = Math.max(turn.closed, stroke.k);
  if (!stroke.d) return;
  const d = simplify(stroke.d);
  turn.strokes.push({ k: stroke.k, c: stroke.c, d, at: nowMs }); turn.points += pointCount(d); state.rev++;
}
/** Feed the pen's held state into the drawing. Tails overlap, so a dropped or repeated input changes nothing. */
function draw(state: State, held: Pen | null, nowMs: number) {
  const turn = state.turn, pen = held?.t === state.turns.turn ? held : null;
  if (turn.open && pen?.k !== turn.open.k) close(state, nowMs);
  if (!pen || pen.k <= turn.closed) return;
  if (!turn.open) {
    if (turn.strokes.length + turn.faded.length >= INK.strokes) { if (!pen.on) turn.closed = pen.k; return; }
    turn.open = { k: pen.k, c: pen.c, d: '', lost: 0 };
  }
  addTail(turn.open, pen.i, pen.d, Math.min(INK.strokePoints, INK.points - turn.points) - pointCount(turn.open.d));
  // One line at a time: a real new line (not a twitch of the fingers) wipes the one before.
  if (turn.twist === 'oneline' && turn.strokes.length && pointCount(turn.open.d) >= 4) { turn.faded.push(...turn.strokes); turn.strokes = []; state.rev++; }
  if (!pen.on) close(state, nowMs);
}
/** One guess, from a person or a computer guesser. Only a wrong guess keeps its text in public, and a rude one not even then. */
function guess(state: State, index: number, text: string, nowMs: number): Verdict {
  const { turn, turns, config } = state, person = state.roster[index], kind = judge(text, turn.entry!, KNOWN), rude = kind === 'wrong' && isRude(text), n = ++turn.feedN;
  if (kind === 'correct') {
    const left = xrRemainingMs(turns, nowMs, config), time = tens(SCORE.base + SCORE.speed * left / config.turnMs), points = time + (turn.got.length ? 0 : SCORE.first);
    turn.got.push(index); turn.times[index] = time; turn.gains[index] += points; person.score += points; person.hits++; person.fastest = Math.min(person.fastest, config.turnMs - left);
  } else if (kind === 'close') person.close++;
  else if (!rude && turn.wrong.length < 24 && !turn.wrong.some(item => fold(item.text).compact === fold(text).compact)) turn.wrong.push({ n, by: index, text, laughs: 0 });
  turn.feed.push({ n, by: index, kind, ...(kind === 'wrong' ? { text: rude ? BLEEP : text } : {}) }); if (turn.feed.length > 8) turn.feed.shift();
  return kind;
}
/** A drawing cut down to a few hundred points for the gallery. */
function thin(strokes: readonly Stroke[]): string[] {
  for (let tolerance = .005; ; tolerance *= 1.6) {
    const ink = strokes.map(stroke => stroke.c + simplify(stroke.d, tolerance));
    if (tolerance > .1 || ink.reduce((sum, item) => sum + pointCount(item.slice(1)), 0) <= GALLERY_POINTS) return ink;
  }
}
/** A brief reload keeps an unsolved phone in play. A correct guess always counts. */
const guessers = (state: State, nowMs: number) => { const wearer = xrWearer(state.turns); return state.roster.flatMap((person, index) => person.id !== wearer && index !== state.turn.author && (present(person, nowMs) || state.turn.got.includes(index)) ? [index] : []); };
/** The turn is over. The artist (and whoever wrote the word) scores the room's average speed, weighted by how hard the card was. */
function settle(state: State, nowMs: number) {
  const { turn, roster } = state, by = roster.findIndex(person => person.id === xrWearer(state.turns));
  close(state, nowMs);
  if (!turn.entry || by < 0) return;
  const room = guessers(state, nowMs), mean = room.reduce((sum, index) => sum + turn.times[index], 0) / Math.max(1, room.length);
  const points = tens(mean * (turn.entry.cat === 'hat' ? LEVEL_FACTOR[2] : LEVEL_FACTOR[turn.entry.level]) * (turn.twist ? TWIST_FACTOR : 1));
  for (const index of new Set([by, turn.author])) if (index >= 0) { turn.gains[index] += points; roster[index].score += points; }
  // The reveal shows everything that was drawn, whatever a twist wiped.
  if (turn.faded.length) { turn.strokes = [...turn.faded, ...turn.strokes].sort((a, b) => a.k - b.k); turn.faded = []; state.rev++; }
  state.records.push({ word: turn.entry.word, by, got: turn.got.length, of: room.length, ink: thin(turn.strokes), size: turn.points, ...(turn.twist ? { twist: turn.twist } : {}), ...(turn.author >= 0 ? { author: turn.author } : {}) });
}
/** The reveal is over: the wrong guess the room laughed at most earns its points. */
function applaud(state: State) {
  const { turn, roster } = state, top = turn.wrong.reduce<WrongGuess | null>((best, item) => item.laughs > (best?.laughs ?? 0) ? item : best, null), record = state.records.at(-1);
  for (const item of turn.wrong) roster[item.by].laughs += item.laughs;
  if (top) roster[top.by].score += LAUGH_POINTS;
  state.fave = top && { by: top.by, text: top.text };
  if (record && turn.entry && record.word === turn.entry.word && turn.wrong.length) record.best = (top ?? turn.wrong[0]).text;
}
/** The evening is over: hang the gallery and hand out the awards. */
function finish(state: State) {
  const { roster, records } = state, awards: Award[] = [];
  const best = <T,>(list: readonly T[], value: (item: T) => number, min: number) => list.reduce<T | null>((top, item) => value(item) >= min && (!top || value(item) > value(top)) ? item : top, null);
  const drawn = records.filter(item => item.size >= 12), unseen = best(drawn.filter(item => !item.got && item.of), item => item.size, 0);
  const hits = drawn.filter(item => item.got).sort((a, b) => b.got / b.of - a.got / a.of || b.got - a.got);
  // Awards are for the people in the room: a computer guesser takes one only when no person earned it.
  const people = roster.filter(person => !person.bot), pick = (value: (person: Person) => number, min: number) => best(people, value, min) ?? best(roster, value, min);
  const eyes = pick(person => person.hits, 2), thumbs = pick(person => -person.fastest, -1e9), clown = pick(person => person.laughs, 1), near = pick(person => person.close, 2);
  const ghost = best(records.filter(item => item.author !== undefined), item => item.got, 0);
  if (eyes) awards.push({ title: 'Sharpest eyes', to: roster.indexOf(eyes), note: `${eyes.hits} right` });
  if (thumbs) awards.push({ title: 'Lightning thumbs', to: roster.indexOf(thumbs), note: `${(thumbs.fastest / 1000).toFixed(1)} seconds` });
  if (hits[0]) awards.push({ title: 'Clearest hand', to: hits[0].by, note: `${hits[0].got} of ${hits[0].of} got “${hits[0].word}”` });
  if (unseen) awards.push({ title: 'Abstract genius', to: unseen.by, note: `Nobody got “${unseen.word}”` });
  if (clown) awards.push({ title: 'Class clown', to: roster.indexOf(clown), note: `${clown.laughs} laugh${clown.laughs === 1 ? '' : 's'}` });
  if (ghost) awards.push({ title: 'Ghostwriter', to: ghost.author!, note: `wrote “${ghost.word}”` });
  if (near) awards.push({ title: 'So close', to: roster.indexOf(near), note: `${near.close} near misses` });
  state.awards = awards; state.gallery = [...hits.slice(0, 3), ...(unseen ? [unseen] : [])].map(({ ...item }): GalleryItem => { delete (item as Partial<Drawn>).size; return item; });
  state.turn.strokes = []; state.rev++;
}
const mask = (word: string, hint: readonly number[] | null) => [...word].map((char, index) => /[a-z]/.test(char) && hint && !hint.includes(index) ? '_' : char).join('');
const teamTotals = (roster: readonly Person[]) => [0, 1].map(team => { const members = roster.filter(person => person.team === team); return Math.round(members.reduce((sum, person) => sum + person.score, 0) / Math.max(1, members.length)); }) as [number, number];
const record = (raw: unknown, keys: readonly string[]) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw new Error('Invalid message.'); return raw as Record<string, unknown>; };
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
/** Typed text made safe to show on every screen: letters, digits and plain punctuation only, one line. */
const tidy = (raw: string, max: number) => raw.normalize('NFKC').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N} '’!?&.,-]/gu, ' ').replace(/’/g, "'").replace(/\s+/g, ' ').trim().slice(0, max).trim();

export const rules: GameRules<State, Input, Action, Settings, PublicView, PrivateView> = {
  validateSettings(raw) {
    const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    // Unknown keys are dropped rather than refused: a room may still hold settings from an older build.
    const settings = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([key, fallback]) => [key, value[key] ?? fallback])) as Record<keyof Settings, unknown>;
    const one = (key: keyof Settings, allowed: readonly unknown[], message: string) => { if (!allowed.includes(settings[key])) throw new Error(message); };
    one('seconds', [45, 70, 90], 'Choose 45, 70 or 90 seconds a turn.'); one('length', ['quick', 'standard', 'long'], 'Choose a quick, standard or long evening.');
    one('words', ['hard', 'easy'], 'Words are hard or easy.'); one('pack', PACKS.map(pack => pack[0]), 'Choose a word pack.'); one('twists', ['off', 'some', 'all'], 'Twists are off, some or all.');
    one('bots', ['auto', 'off'], 'Computer guessers are auto or off.');
    for (const key of ['hat', 'teams', 'tutorial'] as const) one(key, [true, false], 'Invalid setting.');
    return settings as Settings;
  },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart(players, settings) {
    validateXrStart(players, { minPeople: 0, maxPeople: 63 });
    if (settings.bots === 'off' && players.length < 3) throw new Error('You need two phones so one person can guess. Add a phone or switch on computer guessers.');
    if (settings.teams && players.length < 5) throw new Error('Teams need at least four people on phones. Turn teams off, or wait for more players.');
  },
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
    const value = record(raw, ['kind', 'turn', 'index', 'text', 'tool', 'n', 'on', 'values', 'step']), turn = value.turn, kind = value.kind;
    if (kind === 'tune' && Object.keys(cleanTuning(value.values)).length) return { kind, values: cleanTuning(value.values) };
    if (kind === 'sit' && typeof value.on === 'boolean') return { kind, on: value.on };
    if ((kind === 'hat' || kind === 'unhat') && typeof value.text === 'string' && value.text.length <= HAT.max * 4) {
      const text = tidy(value.text.normalize('NFKD').replace(/[̀-ͯ]/g, ''), HAT.max).toLowerCase().replace(/[!?.,]/g, '').trim();
      if (kind === 'hat' && (!/^[a-z0-9 '&-]+$/.test(text) || (text.match(/[a-z]/g) ?? []).length < HAT.min)) throw new Error('Use plain letters, at least two.');
      return { kind, text };
    }
    if (!whole(turn, 1, 1e6)) throw new Error('Invalid turn.');
    if (kind === 'pick' && whole(value.index, 0, 3)) return { kind, turn, index: value.index };
    if (kind === 'tool' && (value.tool === 'undo' || value.tool === 'clear' || value.tool === 'done')) return { kind, turn, tool: value.tool };
    if (kind === 'laugh' && whole(value.n, 1, 1e6)) return { kind, turn, n: value.n };
    if (kind === 'step' && whole(value.step, 1, 3)) return { kind, turn, step: value.step };
    if (kind === 'again' || kind === 'here' || kind === 'taught' || kind === 'go' || kind === 'skip') return { kind, turn };
    if (kind === 'guess' && typeof value.text === 'string' && value.text.length <= GUESS_MAX * 4) {
      const text = tidy(value.text, GUESS_MAX);
      if (text) return { kind, turn, text };
      throw new Error('Type a guess first.');
    }
    throw new Error('Invalid action.');
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players), bots = settings.bots === 'auto' ? computerPlayers(computerFill(Math.max(0, people.length - 1), 3)) : [], memory = remember(ctx.roomId);
    const seat = (person: { id: string; name: string; color: string }, bot: boolean): Person => ({ id: person.id, name: person.name, color: person.color, bot, connected: true, awayAt: 0, score: 0, hits: 0, fastest: Infinity, close: 0, laughs: 0 });
    const state: State = {
      headsetId: headset.id, roster: [...(people.length ? people : [headset]).map(person => seat(person, false)), ...bots.map(bot => seat(bot, true))],
      settings: { ...settings, hat: settings.hat && people.length >= 2 && people.length + bots.length >= 3 },
      // readyMs 0: the glasses may still be changing heads, so only the wearer starts a turn.
      config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 11000, finaleMs: 48000, readyMs: 0, abandonMs: 60000 },
      turns: null!, turn: null!, rotation: null!, requeued: new Set(), ...memory, records: [], gallery: [], awards: null, fave: null, twisted: false, lastTwist: null,
      // Neighbouring seeds must not deal neighbouring evenings.
      random: Math.imul(ctx.seed ^ 0x9e3779b9, 2654435761) >>> 0 || 1, rev: 0, input: null, complete: false,
    };
    // Words wait in the hat for the people who wrote them; most of the list must be left to deal from.
    memory.hat.splice(0, Infinity, ...memory.hat.filter(item => state.roster.some(person => person.id === item.by)));
    if (memory.used.size > WORDS.length * .7) memory.used.clear();
    const seeded = state.roster.filter(person => !person.bot).map(person => person.id);
    for (let i = seeded.length - 1; i > 0; i--) { const j = Math.floor(rand(state) * (i + 1)); [seeded[i], seeded[j]] = [seeded[j], seeded[i]]; }
    state.rotation = rotations.start(ctx, seeded);
    for (const ids of [memory.sitting, memory.taught]) for (const id of ids) if (!seeded.includes(id)) ids.delete(id);
    // Teams alternate down the wearing order, so the glasses pass from one side to the other.
    if (settings.teams) state.rotation.order.forEach((id, index) => { state.roster.find(person => person.id === id)!.team = (index % 2) as 0 | 1; });
    const lineup = order(state, ctx.nowMs);
    // If everyone opted out last round, open the finale so a phone can volunteer without dealing any cards.
    state.turns = createXrTurns(lineup.length ? lineup : [headset.id], ctx.nowMs);
    if (!lineup.length) skipXrTurn(state.turns, ctx.nowMs);
    state.turn = deal(state, ctx.nowMs);
    if (!lineup.length) finish(state);
    return state;
  },
  applyAction(state, playerId, action, nowMs) {
    const { turns, turn, config, roster } = state, headset = playerId === state.headsetId, index = roster.findIndex(item => item.id === playerId && !item.bot), person = roster[index], phone = !!person && !headset;
    if (action.kind === 'tune') {
      if (!headset && !phone) throw new Error('Only people in the room can tune the glasses.');
      Object.assign(state.tuning, action.values); state.rev++; return;
    }
    if (action.kind === 'sit') {
      if (!phone) throw new Error('Only phones can sit out.');
      if (action.on) state.sitting.add(playerId); else state.sitting.delete(playerId);
      if (action.on && playerId === xrWearer(turns) && skipXrTurn(turns, nowMs)) { if (turns.phase === 'finale') finish(state); else arrive(state, nowMs); }
      return;
    }
    if (action.kind === 'hat' || action.kind === 'unhat') {
      if (!phone) throw new Error('Words for the hat come from phones.');
      const at = state.hat.findIndex(item => fold(item.word).compact === fold(action.text).compact);
      if (action.kind === 'unhat') {
        if (at < 0 || state.hat[at].by !== playerId) throw new Error('That word isn’t in your hat.');
        if (state.hat[at] === turn.offered && (turns.phase === 'handoff' || turns.phase === 'ready')) throw new Error('That word is on a card. Try again after the pick.');
        state.hat.splice(at, 1); return;
      }
      if (!state.settings.hat) throw new Error('The hat is switched off for this room.');
      if (isRude(action.text)) throw new Error('Keep it friendly: that one is not going in the hat.');
      if (at >= 0) throw new Error('That one is already in the hat.');
      if (state.hat.filter(item => item.by === playerId).length >= HAT.mine) throw new Error(`You have ${HAT.mine} words waiting. They need drawing first.`);
      if (state.hat.length >= HAT.size) throw new Error('The hat is full.');
      state.hat.push({ word: action.text, by: playerId }); return;
    }
    if (action.turn !== turns.turn) throw new Error('That turn is over.');
    switch (action.kind) {
      case 'here':
        if (!headset) throw new Error('Only the glasses can say they are on.');
        if (turns.phase !== 'ready') throw new Error('Put the glasses on first.');
        turn.unlocked = true; turn.at = nowMs; return;
      case 'step':
        if (!headset || turns.phase !== 'ready' || !turn.unlocked) throw new Error('Only the glasses take the lesson.');
        turn.step = Math.max(turn.step, action.step); turn.at = nowMs; return;
      case 'taught':
        if (!headset) throw new Error('Only the glasses take the lesson.');
        if (turns.phase !== 'ready' || !turn.unlocked) throw new Error('Put the glasses on first.');
        state.taught.add(xrWearer(turns)!); turn.at = nowMs; return;
      case 'skip': {
        const wearer = xrWearer(turns), mine = playerId === wearer && !headset;
        if (!mine && !(phone && nowMs - turn.at >= NUDGE_MS)) throw new Error('Only the person whose turn it is can pass.');
        if (!wearer || turns.phase !== 'handoff' && turns.phase !== 'ready') throw new Error('Too late to pass: the turn has started.');
        // Passing by choice is final; someone the room passed over is asked once more at the end.
        if (!mine && !state.requeued.has(wearer)) turns.order.push(wearer);
        state.requeued.add(wearer);
        if (skipXrTurn(turns, nowMs) === 'finale') finish(state); else arrive(state, nowMs);
        return;
      }
      case 'pick': case 'go':
        if (action.kind === 'pick' ? !headset : playerId !== xrWearer(turns) || headset) throw new Error(action.kind === 'pick' ? 'Only the glasses choose the word.' : 'Only the person wearing the glasses can start.');
        if (turns.phase !== 'ready') throw new Error(turn.entry ? 'The word is already chosen.' : 'Put the glasses on first.');
        if (action.kind === 'pick') {
          if (!turn.unlocked || fresh(state)) throw new Error(turn.unlocked ? 'Finish the lesson first.' : 'Pinch the big button first.');
          const entry = cards(state, nowMs)[action.index];
          if (!entry) throw new Error('There is no such card.');
          turn.entry = entry;
        }
        startXrTurn(turns, nowMs, config); begin(state); return;
      case 'tool':
        if (!headset) throw new Error('Only the glasses hold the pen.');
        if (turns.phase !== 'live') throw new Error('The pen is down.');
        if (action.tool === 'done') {
          if (turn.lastCall) return;
          turn.lastCall = true; turns.endsAt = Math.min(turns.endsAt, nowMs + LAST_CALL_MS);
          // A computer guesser that was nearly there says so in the last call, rather than be cut off by a quick artist.
          for (const bot of turn.bots) { const last = bot.plan.at(-1); if (last && last.text === turn.entry?.word && last.at - turn.inkMs < BOT_RUSH_MS) bot.plan = [{ at: Math.min(last.at, turn.inkMs + 1500 + rand(state) * (LAST_CALL_MS - 4000)), text: last.text }]; }
          return;
        }
        // An unfinished stroke is thrown away with the rest.
        if (turn.open) { turn.closed = Math.max(turn.closed, turn.open.k); turn.open = null; if (action.tool === 'undo') { state.rev++; return; } }
        if (action.tool === 'undo') turn.points -= pointCount(turn.strokes.pop()?.d ?? ''); else { turn.strokes = []; turn.faded = []; turn.points = 0; }
        state.rev++; return;
      case 'guess': {
        if (!phone) throw new Error('The glasses draw. Phones guess.');
        if (turns.phase !== 'live' && turns.phase !== 'paused') throw new Error('Wait for the drawing to start.');
        if (playerId === xrWearer(turns)) throw new Error('You are drawing this one.');
        if (index === turn.author) throw new Error('You wrote this one. Sit back and enjoy it.');
        if (turn.got.includes(index)) throw new Error('You already got it.');
        const mine = turn.mine.get(playerId) ?? { at: -Infinity, list: [] };
        if (nowMs - mine.at < 400) throw new Error('One guess at a time.');
        const kind = guess(state, index, action.text, nowMs);
        mine.at = nowMs; mine.list.push({ text: kind === 'wrong' && isRude(action.text) ? BLEEP : action.text, kind }); if (mine.list.length > 6) mine.list.shift();
        turn.mine.set(playerId, mine); return;
      }
      case 'laugh': {
        if (!phone) throw new Error('Phones vote for the funniest guess.');
        if (turns.phase !== 'recap') throw new Error('Voting is closed.');
        const item = turn.wrong.find(wrong => wrong.n === action.n), before = turn.wrong.find(wrong => wrong.n === turn.votes.get(playerId));
        if (!item) throw new Error('That guess is not on the list.');
        if (item.by === index) throw new Error('You cannot vote for your own guess.');
        if (before) before.laughs--;
        item.laughs++; turn.votes.set(playerId, item.n); return;
      }
      case 'again': {
        if (!headset && !person) throw new Error('Only players can start another evening.');
        if (turns.phase !== 'finale') throw new Error('The evening is not over yet.');
        const lineup = order(state, nowMs);
        if (!lineup.length) throw new Error('Someone needs to opt in on their phone first.');
        for (const item of roster) Object.assign(item, { score: 0, hits: 0, fastest: Infinity, close: 0, laughs: 0 });
        Object.assign(state, { records: [], gallery: [], awards: null, fave: null, requeued: new Set() });
        restartXrTurns(turns, lineup, nowMs); arrive(state, nowMs); return;
      }
    }
  },
  tick(state, inputs, dtSeconds, nowMs) {
    if (state.complete) return;
    const input = state.input = inputs.get(state.headsetId) ?? null, { turns, config } = state;
    // `selects: 0` keeps a stray pinch from starting the turn: here the wearer starts it by choosing a word.
    for (const event of stepXrTurns(turns, nowMs, input && { worn: input.pose.worn, selects: 0 }, config)) {
      if (event === 'start') begin(state);
      else if (event === 'timeout' || event === 'abandon') settle(state, nowMs);
      else if (event === 'next') { applaud(state); arrive(state, nowMs); }
      else if (event === 'finale') { applaud(state); finish(state); }
      else if (event === 'done') state.complete = true;
    }
    const turn = state.turn;
    if (turns.phase !== 'live') { close(state, nowMs); return; }
    draw(state, input?.pen ?? null, nowMs);
    if (turn.twist === 'fade' && turn.strokes.some(stroke => nowMs - stroke.at >= FADE_MS)) { turn.faded.push(...turn.strokes.filter(stroke => nowMs - stroke.at >= FADE_MS)); turn.strokes = turn.strokes.filter(stroke => nowMs - stroke.at < FADE_MS); state.rev++; }
    // Hints: first what kind of thing it is, then a letter or two, twice.
    const word = turn.entry!.word, share = 1 - xrRemainingMs(turns, nowMs, config) / config.turnMs;
    if (share >= HINT_AT[0]) turn.packShown = true;
    while (turn.hints < 2 && share >= HINT_AT[turn.hints + 1]) {
      const letters = [...word].flatMap((char, index) => /[a-z]/.test(char) ? [index] : []), hidden = letters.filter(index => !turn.hint.includes(index));
      turn.hints++;
      for (let left = Math.min(Math.max(1, Math.round(letters.length / 7)), hidden.length - 2); left > 0; left--) turn.hint.push(...hidden.splice(Math.floor(rand(state) * hidden.length), 1));
    }
    if (turn.points + pointCount(turn.open?.d ?? '') >= 12) turn.inkMs += dtSeconds * 1000;
    for (const bot of turn.bots) while (bot.plan.length && bot.plan[0].at <= turn.inkMs && !turn.got.includes(bot.index)) guess(state, bot.index, bot.plan.shift()!.text, nowMs);
    const room = guessers(state, nowMs);
    if (room.length && room.every(index => turn.got.includes(index)) && finishXrTurn(turns, nowMs)) settle(state, nowMs);
  },
  onPresenceChange(state, playerId, connected, nowMs) { const person = state.roster.find(item => item.id === playerId); if (person) { person.connected = connected; person.awayAt = nowMs; } },
  publicView(state, ctx) {
    const { turns, turn, config, input, roster } = state, over = turns.phase === 'finale' || turns.phase === 'done', shown = !!turn.entry && (turns.phase === 'recap' || over), drawing = !!turn.entry && (shown || turns.phase === 'live' || turns.phase === 'paused');
    const waiting = turns.phase === 'handoff' || turns.phase === 'ready', next = over ? -1 : roster.findIndex(person => person.id === turns.order.slice(turns.index + 1).find(id => usable(state, id, ctx.nowMs)));
    return {
      rev: state.rev, ink: turn.strokes.map(stroke => stroke.c + stroke.d), roster: roster.map(({ id, name, color, bot, team }) => ({ id, name, color, bot, ...(team === undefined ? {} : { team }) })), gallery: state.gallery, tuning: state.tuning, headsetId: state.headsetId,
      turn: turns.turn, index: turns.index, turns: turns.order.length, phase: turns.phase, phaseAt: turns.phaseAt, wearer: xrWearer(turns), ...(next >= 0 ? { next } : {}),
      endsAt: turns.endsAt, remainingMs: xrRemainingMs(turns, ctx.nowMs, config), turnMs: config.turnMs,
      mask: drawing ? mask(turn.entry!.word, shown ? null : turn.hint) : '', level: drawing ? turn.entry!.level : null,
      ...(drawing && (shown || turn.packShown || turn.entry!.cat === 'hat' || state.settings.pack !== 'mix') ? { pack: turn.entry!.cat } : {}),
      ...(turn.twist && !over ? { twist: turn.twist } : {}),
      ...(shown ? { word: turn.entry!.word, wrong: turn.wrong.map(item => ({ ...item })), gains: [...turn.gains], ...(turn.author >= 0 ? { author: turn.author } : {}) } : {}),
      got: [...turn.got], of: shown ? state.records.at(-1)?.of ?? 0 : guessers(state, ctx.nowMs).length, feed: turn.feed.map(item => ({ ...item })), scores: roster.map(person => person.score), away: roster.flatMap((person, index) => !person.bot && !person.connected ? [index] : []),
      ...(state.settings.teams ? { teams: teamTotals(roster) } : {}),
      pose: input ? packPose(input.pose) : null, tip: input?.tip ?? '', pen: turn.open ? { t: turns.turn, k: turn.open.k, c: turn.open.c, ...tailOf(turn.open.d) } : null,
      used: Math.min(1, Math.max((turn.strokes.length + turn.faded.length) / INK.strokes, (turn.points + pointCount(turn.open?.d ?? '')) / INK.points)), lastCall: turn.lastCall, ...(state.settings.hat ? { hat: state.hat.length } : {}),
      ...(turns.phase === 'finale' && !state.rotation.order.some(id => usable(state, id, ctx.nowMs)) ? { needsArtist: true } : {}),
      nudge: waiting && ctx.nowMs - turn.at >= NUDGE_MS, lesson: turns.phase === 'ready' && turn.unlocked && fresh(state), ...(turn.step && turns.phase === 'ready' && fresh(state) ? { step: turn.step } : {}),
      ...(state.fave && (waiting || over) ? { fave: state.fave } : {}), ...(over && state.awards ? { awards: state.awards } : {}),
    };
  },
  playerView(state, playerId, ctx) {
    const { turns, turn } = state, running = turns.phase === 'live' || turns.phase === 'paused';
    if (playerId === state.headsetId) return {
      seat: 'headset', closed: turn.closed, locked: !turn.unlocked, fresh: fresh(state),
      choices: turns.phase === 'ready' && turn.unlocked && !fresh(state) ? cards(state, ctx.nowMs).map(({ word, level, cat }) => ({ word, level, pack: cat })) : null,
      word: turn.entry && (running || turns.phase === 'recap') ? turn.entry.word : null,
    };
    const index = state.roster.findIndex(person => person.id === playerId);
    return {
      seat: 'phone', mine: (turn.mine.get(playerId)?.list ?? []).map(item => ({ ...item })), points: turn.got.includes(index) ? turn.gains[index] : null,
      hat: state.hat.filter(item => item.by === playerId).map(item => item.word), authored: index >= 0 && index === turn.author && running ? turn.entry!.word : null,
      voted: turn.votes.get(playerId) ?? null, sit: state.sitting.has(playerId),
    };
  },
  outcome(state) {
    const people = state.roster.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0, totals = teamTotals(state.roster), side = totals[0] === totals[1] ? -1 : totals[0] > totals[1] ? 0 : 1;
    return {
      complete: state.complete, winners: people.filter(person => state.settings.teams ? side < 0 || person.team === side : person.score === best).map(person => person.id),
      rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })),
    };
  },
  dispose() {},
};
export default rules;
