import type { GameRules } from '../../../party-contract/src/index';
import { XR_TURN_DEFAULTS, createXrTurns, parseXrSeat, packPose, roundXrSeats, startXrTurn, stepXrTurns, unpackPose, validateXrStart, xrRemainingMs, xrTurnOrder, xrWearer, type XrPose, type XrTurns } from '../../../party-xr/src/index';
import { COLORS, STAGE, type Action, type Balloon, type Secret, type Settings, type View } from './model';
type State = { headsetId: string; people: View['people']; turns: XrTurns; config: typeof XR_TURN_DEFAULTS; pose: XrPose | null; balloons: Balloon[]; next: number; random: number; complete: boolean };
const WORDS = ['teapot', 'walrus', 'kazoo', 'pickle'];
function balloon(state: State): Balloon {
  const random = () => { state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0; return state.random / 4294967296; };
  const angle = random() * Math.PI * 2, reach = random() * (STAGE.radius - STAGE.balloon);
  return { id: state.next++, x: Math.cos(angle) * reach, y: .12 + random() * .3, z: Math.sin(angle) * reach, color: COLORS[state.next % COLORS.length] };
}
export const rules: GameRules<State, number[] | null, Action, Settings, View, Secret | null> = {
  validateSettings(raw) { const seconds = (raw as Partial<Settings> | null)?.seconds ?? 30; if (![15, 30, 60].includes(seconds)) throw new Error('Choose 15, 30 or 60 seconds.'); return { seconds }; },
  parseLobbyChoice: raw => parseXrSeat(raw),
  validateStart: players => validateXrStart(players, { maxPeople: 8 }),
  parseInput: raw => raw === null ? null : packPose(unpackPose(raw)),
  neutralInput: () => null,
  parseAction(raw) {
    const value = raw as Action;
    if (!value || !Number.isInteger(value.turn) || !['pop', 'add', 'start'].includes(value.kind) || value.kind === 'pop' && !Number.isInteger(value.id)) throw new Error('Invalid action.');
    return value.kind === 'pop' ? { kind: 'pop', turn: value.turn, id: value.id } : { kind: value.kind, turn: value.turn };
  },
  create(ctx, settings) {
    const { headset, people } = roundXrSeats(ctx.players);
    const state: State = { headsetId: headset.id, people: people.map(person => ({ id: person.id, name: person.name, color: person.color, pops: 0 })), turns: createXrTurns(xrTurnOrder(people.length ? people.map(person => person.id) : [headset.id], ctx.seed), ctx.nowMs), config: { ...XR_TURN_DEFAULTS, turnMs: settings.seconds * 1000, recapMs: 4000, finaleMs: 6000 }, pose: null, balloons: [], next: 1, random: ctx.seed >>> 0, complete: false };
    for (let i = 0; i < 5; i++) state.balloons.push(balloon(state));
    return state;
  },
  applyAction(state, playerId, action, nowMs) {
    if (action.turn !== state.turns.turn) throw new Error('That turn is over.');
    const wearer = xrWearer(state.turns);
    if (action.kind === 'start') { if (playerId !== wearer || !startXrTurn(state.turns, nowMs, state.config)) throw new Error('Only the wearer can start, once the glasses are on.'); return; }
    if (state.turns.phase !== 'live') throw new Error('Wait for the turn to start.');
    if (action.kind === 'pop') {
      if (playerId !== state.headsetId) throw new Error('Only the glasses can pop.');
      const index = state.balloons.findIndex(item => item.id === action.id); if (index < 0) throw new Error('Already popped.');
      state.balloons.splice(index, 1); const person = state.people.find(item => item.id === wearer); if (person) person.pops++;
    } else { if (playerId === state.headsetId || playerId === wearer) throw new Error('The wearer cannot blow balloons.'); if (state.balloons.length >= STAGE.max) throw new Error('The stage is full.'); state.balloons.push(balloon(state)); }
  },
  tick(state, inputs, _dt, nowMs) {
    const raw = inputs.get(state.headsetId); state.pose = raw ? unpackPose(raw) : null;
    for (const event of stepXrTurns(state.turns, nowMs, state.pose && { worn: state.pose.worn, selects: state.pose.selects }, state.config)) if (event === 'done') state.complete = true;
  },
  onPresenceChange() {},
  publicView: (state, ctx) => ({ headsetId: state.headsetId, pose: state.pose && packPose(state.pose), turn: { id: state.turns.turn, phase: state.turns.phase, wearer: xrWearer(state.turns), remainingMs: xrRemainingMs(state.turns, ctx.nowMs, state.config) }, balloons: state.balloons.map(item => ({ ...item })), people: state.people.map(person => ({ ...person })) }),
  playerView: (state, playerId) => playerId === state.headsetId ? { word: WORDS[state.turns.turn % WORDS.length] } : null,
  outcome(state) { const best = Math.max(0, ...state.people.map(person => person.pops)); return { complete: state.complete, winners: state.people.filter(person => person.pops === best).map(person => person.id), rows: [...state.people].sort((a, b) => b.pops - a.pops).map(person => ({ playerId: person.id, score: person.pops })) }; },
  dispose() {},
};
export default rules;
