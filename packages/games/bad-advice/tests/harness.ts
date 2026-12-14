/**
 * In-process game for rule tests: a fake 30 Hz clock, a seed, the real parse functions, a wearer who points and pinches,
 * and on every tick every view checked for transport and for secrets (see `check`).
 */
import assert from 'node:assert/strict';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { normalize, packPose, quatFromYawPitch, restPose, sub, type Vec3, type XrMode } from '../../../party-xr/src/pose';
import { KINDS, cardTargets, optionTargets, type Secret, type View } from '../src/model';
import { rules, type State } from '../src/server';

export const SPECS = 'specs', STEP = 1000 / 30, EYE: Vec3 = [0, 1.6, 0];
const COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'];
export type Game = ReturnType<typeof game>;
export function game(options: { phones?: number; settings?: unknown; seed?: number; mode?: XrMode } = {}) {
  const players = [{ id: SPECS, name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: options.phones ?? 4 }, (_, i) => ({ id: `p${i}`, name: `WWWWWWWWWWWWWW${String(i).padStart(2, '0')}`, color: COLORS[i % COLORS.length] }))];
  let now = 1000, selects = 0, holding = false;
  const inputs = new Map(players.map(player => [player.id, rules.neutralInput()]));
  const state: State = rules.create({ roomId: 'room', roundId: 'round', players, seed: options.seed ?? 7, nowMs: now }, rules.validateSettings(options.settings ?? {}));
  const ctx = () => ({ nowMs: now, phase: 'playing' as const });
  const g = {
    state, players, inputs,
    get now() { return now; },
    get turn() { return state.turns.turn; },
    /** Whoever wears the glasses this turn (in a solo room, the headset seat). */
    get wearer() { return state.turns.order[state.turns.index]; },
    get rig() { return state.rigs[state.round]; },
    get liars() { return state.advisers.filter(adviser => adviser.liar).map(adviser => adviser.id); },
    get helpers() { return state.advisers.filter(adviser => !adviser.liar).map(adviser => adviser.id); },
    view: (): View => rules.publicView(state, ctx()),
    secret: (id: string): Secret | null => rules.playerView(state, id, ctx()),
    /** The glasses' held input: a head at the wearer's spot, pointing at `at` (straight ahead without), pinching or not. `drop` lowers the pinching hand. */
    wear(at: Vec3 | null = null, pinch = false, drop = 0, worn = true) {
      if (pinch && !holding) selects = selects + 1 & 255; holding = pinch;
      const d = at ? normalize(sub(at, EYE)) : [0, 0, -1] as Vec3, hand: Vec3 = [d[0] * .45, EYE[1] + d[1] * .45 - drop, d[2] * .45];
      inputs.set(SPECS, rules.parseInput(packPose({ ...restPose(options.mode ?? 'standin'), worn, head: { p: EYE, q: quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.asin(d[1])) }, ray: { o: EYE, d }, select: pinch, selects, hands: { right: hand } })));
    },
    off() { holding = false; inputs.set(SPECS, rules.neutralInput()); },
    /** Where thing `option` on the bench, or adviser card `card`, is. */
    thing: (option: number) => optionTargets(KINDS[g.rig.kind], g.rig.options.length)[option].p,
    card: (card: number) => cardTargets(state.cards.length)[card].p,
    act(id: string, action: unknown) { rules.applyAction(state, id, rules.parseAction(action), now); g.check(); },
    refuses(id: string, action: unknown, why: RegExp) { assert.throws(() => rules.applyAction(state, id, rules.parseAction(action), now), why); },
    nudge(id: string, option: number) { g.act(id, { kind: 'nudge', turn: g.turn, round: state.round, step: state.done.length, option }); },
    advance(ms: number, each?: (elapsedMs: number) => void) {
      for (let elapsed = 0; elapsed < ms - 1e-6; elapsed += STEP) { now += STEP; each?.(elapsed + STEP); rules.tick(state, inputs, STEP / 1000, now); g.check(); }
    },
    until(done: () => boolean, maxMs = 300000) { for (const end = now + maxMs; !done();) { assert(now < end, 'timed out waiting'); g.advance(STEP); } },
    /** Handoff to the first contraption: the glasses go on, the wearer pinches and lets go. */
    start() { g.wear(); g.until(() => state.turns.phase === 'ready'); g.wear(null, true); g.until(() => state.turns.phase === 'live'); g.wear(); assert.equal(state.stage, 'intro'); },
    toAdvice() { g.until(() => state.stage === 'advice'); },
    /** Point at a spot, pinch and hold, then let go. */
    hold(at: Vec3, ms = 1100) { g.wear(at); g.advance(100); g.wear(at, true); g.advance(ms); g.wear(at); g.advance(100); },
    /** Do the right thing (every step of it), or a wrong one. */
    solve() { g.toAdvice(); for (const option of g.rig.answer) g.hold(g.thing(option)); assert.equal(state.stage, 'result'); assert.equal(state.result!.ok, true); },
    wrong: () => g.rig.options.findIndex((_, option) => !g.rig.answer.includes(option)),
    flunk() { g.toAdvice(); g.hold(g.thing(g.wrong())); assert.equal(state.stage, 'result'); assert.equal(state.result!.ok, false); },
    /** Play the next contraptions, each solved or botched; after the turn's last, wait for the accusation. */
    play(oks: readonly boolean[]) { for (const ok of oks) { g.until(() => state.stage === 'intro' || state.stage === 'advice'); if (ok) g.solve(); else g.flunk(); } if (state.round === state.rigs.length - 1) g.until(() => state.stage === 'accuse'); },
    /** Point at an adviser's card and hold: that is who the wearer thinks lied. Null lets the clock run out. */
    accuse(id: string | null) { if (id === null) { g.wear(); g.until(() => state.turns.phase === 'recap'); return; } g.hold(g.card(state.cards.indexOf(id)), 900); assert.equal(state.turns.phase, 'recap'); },
    score: (id: string) => state.roster.find(person => person.id === id)!.score,
    /** Every tick: the views travel, and nothing that says which thing is right or who lies is in anything but the right phones' views. */
    check() {
      const view = g.view(), wearer = xrWearerOf(state), playing = (view.phase === 'live' || view.phase === 'paused') && view.stage !== null;
      assertSerializable(view); assertSerializable(rules.outcome(state));
      assert.deepEqual(Object.keys(view).sort(), [...PUBLIC, ...(view.reveal ? ['reveal'] : [])].sort());
      assert.equal(view.scores.length, view.roster.length);
      const waiting = view.phase === 'recap' ? state.turns.order.slice(state.turns.index + 1) : [];
      const next = waiting.find(id => state.roster.some(p => p.id === id && p.connected)) ?? waiting[0];
      assert.equal(view.next, next && next !== SPECS ? next : null);
      for (const player of players) {
        const secret = rules.playerView(state, player.id, ctx()); assertSerializable(secret);
        assert.equal(secret !== null, playing && player.id !== SPECS && player.id !== wearer, `${player.id}: an adviser's phone is told its part during the turn; the glasses and their wearer's phone never`);
      }
      assert.equal(!!view.reveal, view.phase === 'recap', 'who lied is told when the turn is over, not before');
      assert.equal(!!view.result, playing && view.stage === 'result', 'the right thing is told when the contraption is done, not before');
      assert.equal(!!view.rig, playing && view.stage !== 'accuse');
      // Outside those two, the public view has no field that could carry a role or an answer.
      assert(!/"(liar|liars|answer|clues|partners|told|plan)"/.test(JSON.stringify({ ...view, result: null, reveal: undefined })), 'nothing public names a liar or an answer');
    },
  };
  g.check();
  return g;
}
const xrWearerOf = (state: State) => state.turns.phase === 'finale' || state.turns.phase === 'done' ? null : state.turns.order[state.turns.index];
const PUBLIC = ['rev', 'roster', 'headsetId', 'turn', 'index', 'turns', 'phase', 'phaseAt', 'wearer', 'next', 'round', 'rounds', 'stage', 't', 'left', 'total', 'rig', 'done', 'grip', 'advisers', 'nudges', 'says', 'result', 'tally', 'pose', 'scores', 'away', 'crew', 'evidence', 'stamps', 'scanner', 'scan', 'ballots'];
