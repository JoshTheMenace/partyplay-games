/**
 * In-process game for rule tests: a fake 30 Hz clock, a seed, the real parse functions, and on every tick a sample of the views
 * checked for transport and for secrets (see `check`).
 */
import assert from 'node:assert/strict';
import { assertSerializable } from '../../../party-contract/src/serializable';
import { packPose, quatFromYawPitch, restPose, type XrMode } from '../../../party-xr/src/pose';
import { KINDS, PLACES, SLOTS, whyNot, type Kind, type Look, type Secret, type View } from '../src/model';
import { rules, type State } from '../src/server';

export const SPECS = 'specs', STEP = 1000 / 30;
const COLORS = ['#ffd24a', '#ff5748', '#28c6e7', '#78d955', '#b58aff', '#ff9f43', '#f368e0', '#48dbfb'];
export type Game = ReturnType<typeof game>;
/** Where a head at the wearer's spot must point to look straight at a slot. */
export const bearing = (slot: number, lift = .1) => { const [x, y, z] = PLACES[slot].p; return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y + lift - 1.6, Math.hypot(x, z)) }; };
export function game(options: { phones?: number; settings?: unknown; seed?: number; mode?: XrMode } = {}) {
  const players = [{ id: SPECS, name: 'Glasses', color: '#ffffff', lobbyChoice: { xr: 'headset', standIn: true } }, ...Array.from({ length: options.phones ?? 3 }, (_, i) => ({ id: `p${i}`, name: `WWWWWWWWWWWWWW${String(i).padStart(2, '0')}`, color: COLORS[i % COLORS.length] }))];
  let now = 1000, selects = 0;
  const inputs = new Map(players.map(player => [player.id, rules.neutralInput()]));
  const state: State = rules.create({ roomId: 'room', roundId: 'round', players, seed: options.seed ?? 7, nowMs: now }, rules.validateSettings(options.settings ?? {}));
  const ctx = () => ({ nowMs: now, phase: 'playing' as const });
  const g = {
    state, players, inputs,
    get now() { return now; },
    get turn() { return state.turns.turn; },
    /** Whoever wears the glasses this turn (in a solo room, the headset seat), and the people who meddle. */
    get wearer() { return state.turns.order[state.turns.index]; },
    get meddlers() { return state.saboteurs.filter(id => !id.startsWith('bot-')); },
    view: (): View => rules.publicView(state, ctx()),
    secret: (id: string): Secret | null => rules.playerView(state, id, ctx()),
    tv: (): Secret | null => rules.displayView!(state, ctx()),
    /** The glasses' held input: a head at the wearer's spot looking along `yaw` and `pitch`. `pinch` counts one select. */
    wear(yaw = 0, pitch = 0, pinch = false, worn = true) {
      if (pinch) selects = selects + 1 & 255;
      const q = quatFromYawPitch(yaw, pitch); inputs.set(SPECS, rules.parseInput(packPose({ ...restPose(options.mode ?? 'standin'), worn, head: { p: [0, 1.6, 0], q }, ray: { o: [0, 1.6, 0], d: [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)] }, selects })));
    },
    stareAt(slot: number) { const { yaw, pitch } = bearing(slot); g.wear(yaw, pitch); },
    off() { inputs.set(SPECS, rules.neutralInput()); },
    act(id: string, action: unknown) { rules.applyAction(state, id, rules.parseAction(action), now); g.check(); },
    refuses(id: string, action: unknown, why: RegExp) { assert.throws(() => rules.applyAction(state, id, rules.parseAction(action), now), why); },
    pick(id: string, slot: number, kind: Kind, other?: number) { g.act(id, { kind: 'pick', turn: g.turn, slot, change: KINDS.indexOf(kind), ...(other === undefined ? {} : { other }) }); },
    accuse(slot: number) { g.act(SPECS, { kind: 'accuse', turn: g.turn, slot }); },
    rattle(id: string, slot: number) { g.act(id, { kind: 'rattle', turn: g.turn, slot }); },
    /** A slot nobody has claimed where this kind is legal, counting from `from`. */
    free(kind: Kind, from = 0, avoid: readonly number[] = []) { const busy = new Set(state.changes.flatMap(change => [change.a, change.b ?? -1])); for (let slot = from; slot < SLOTS; slot++) if (!busy.has(slot) && !avoid.includes(slot) && !whyNot(kind, state.now[slot])) return slot; throw new Error(`no free slot for ${kind}`); },
    happened: (kind: string) => state.events.filter(event => event.k === kind),
    advance(ms: number, each?: (elapsedMs: number) => void) {
      for (let elapsed = 0; elapsed < ms - 1e-6; elapsed += STEP) { now += STEP; each?.(elapsed + STEP); rules.tick(state, inputs, STEP / 1000, now); g.check(); }
    },
    until(done: () => boolean, maxMs = 300000) { for (const end = now + maxMs; !done();) { assert(now < end, 'timed out waiting'); g.advance(STEP); } },
    /** Handoff to the study: the glasses go on and the wearer pinches. */
    start() { g.wear(); g.until(() => state.turns.phase === 'ready'); g.wear(0, 0, true); g.until(() => state.turns.phase === 'live'); assert.equal(state.stage, 'study'); },
    toDark() { g.until(() => state.stage === 'dark'); },
    toHunt() { g.until(() => state.stage === 'hunt'); },
    /** Every tick: the views travel, and nothing the wearer must not know is in anything the wearer's devices are sent. */
    check() {
      const view = g.view(), tv = g.tv(), wearer = g.wearer; assertSerializable(view); assertSerializable(tv); assertSerializable(rules.outcome(state));
      for (const player of players) if (players.length <= 8 || player.id === players[Math.round(now / STEP) % players.length].id) assertSerializable(rules.playerView(state, player.id, ctx()));
      assert.equal(g.secret(SPECS), null, 'the glasses get no private view'); if (state.turns.phase !== 'finale' && state.turns.phase !== 'done') assert.equal(g.secret(wearer), null, 'nor does the phone of whoever wears them');
      assert.equal(view.scores.length, view.roster.length);
      const waiting = view.phase === 'recap' ? state.turns.order.slice(state.turns.index + 1) : [];
      const next = waiting.find(id => state.roster.some(p => p.id === id && p.connected)) ?? waiting[0];
      assert.equal(view.next, next && next !== SPECS ? next : null);
      // The public view: nothing but the listed fields, the scene as it stands or nothing, and events that name no meddler until it is no secret.
      assert.deepEqual(Object.keys(view).sort(), PUBLIC);
      const playing = view.phase === 'live' || view.phase === 'paused';
      assert.deepEqual(view.scene, view.phase === 'recap' || playing && view.stage === 'hunt' ? state.now : playing && view.stage === 'study' ? state.base : null);
      assert.equal(!!view.reveal, view.phase === 'recap', 'the reveal is told when the turn is over, not before');
      assert.deepEqual(view.found.map(found => found.a).sort(), state.changes.filter(change => change.found).map(change => change.a).sort(), 'only found changes are named');
      for (const event of view.events) {
        if (event.k === 'meddle') assert.deepEqual(Object.keys(event).sort(), ['k', 'kind', 'n', 't'], 'a change made in the dark says its kind and nothing else');
        if (event.k === 'rattle') assert.deepEqual(Object.keys(event).sort(), ['k', 'n', 's', 't'], 'a rattle never says who');
      }
      assert.equal(tv, null, 'the TV never receives a secret');
    },
  };
  g.check();
  return g;
}
const PUBLIC = ['rev', 'roster', 'headsetId', 'turn', 'index', 'turns', 'phase', 'phaseAt', 'wearer', 'next', 'stage', 'left', 'total', 'scene', 'pose', 'saboteurs', 'locked', 'heard', 'found', 'events', 'frozen', 'tally', 'scores', 'away', 'accused', 'grouped', 'collection', 'seals', 'scan', 'reveal'].sort();
/** The slots where two cabinets differ. */
export const differs = (a: readonly Look[], b: readonly Look[]) => a.flatMap((look, slot) => look.some((value, index) => value !== b[slot][index]) ? [slot] : []);
