/** The authoritative game: a turn, movement, sight, spotting, scoring, and what each screen is sent. Server only. */
import type { Outcome, RoundContext, ViewContext } from '../../../party-contract/src/index';
import { packPose, type XrPose } from '../../../party-xr/src/pose';
import { computerPlayers, roundXrSeats } from '../../../party-xr/src/seats';
import { XR_TURN_DEFAULTS, createXrTurns, finishXrTurn, startXrTurn, stepXrTurns, xrRemainingMs, xrTurnOrder, xrWearer, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/turns';
import { CRUMB_SPOTS, HOLES, PROP_SPOTS, RULES, SPEED, TALL, gazeLevel, inSight, packMouse, packProp, settle, underTable, type Action, type Fx, type Own, type PropView, type Settings, type Stick, type Sub, type View } from './model';
import { newMind, think, type Mind } from './bot';

export type Input = { stick: Stick } | { pose: XrPose };
type Person = { id: string; name: string; color: string; bot: boolean; score: number; connected: boolean };
export type Hider = {
  person: Person; slot: number; x: number; z: number; heading: number; speed: number;
  /** Disguise: an index into KINDS, or −1 for a plain mouse. `id` is what the seeker's screens call it, fresh on every change. */
  kind: number; spin: number; id: number;
  carry: boolean; caught: boolean; exposedUntil: number; heat: number; seenAt: number; watch: 0 | 1 | 2 | 3; squeakAt: number; points: number; mind: Mind | null;
};
type Prop = PropView & { seenAt: number };
export type State = {
  settings: Settings; config: XrTurnConfig; seed: number; headset: string; headsetOn: boolean;
  /** People first, then computer mice. Solo, the only person is the headset's own seat. */
  cast: Person[]; turns: XrTurns; pose: XrPose | null;
  /** `tickAt` is the time of the latest live tick: only what was in sight on that tick is sent to the seeker's screens. */
  sub: Sub; hideUntil: number; pokeAt: number; crumbAt: number; seekPoints: number; tickAt: number;
  hiders: Hider[]; props: Prop[]; crumbs: { x: number; z: number }[]; fx: Fx[]; fxCount: number; ids: Set<number>; complete: boolean;
};
const NEVER = -1e9, ZERO: Stick = { x: 0, y: 0 };
const random = (s: State) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; };
function shuffle<T>(s: State, items: readonly T[]) { const out = [...items]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random(s) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
/** Ids on the seeker's screens are random, so a pretend prop's id says nothing about it. */
function freshId(s: State) { for (;;) { const id = 1 + Math.floor(random(s) * 4000); if (!s.ids.has(id)) { s.ids.add(id); return id; } } }
const fx = (s: State, at: number, t: Fx['t'], x = 0, z = 0, more: Partial<Fx> = {}) => { s.fx.push({ n: ++s.fxCount, at, t, x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000, ...more }); };
const seeker = (s: State) => s.cast.find(person => person.id === xrWearer(s.turns));

export function create(ctx: RoundContext, settings: Settings): State {
  const { headset, people } = roundXrSeats(ctx.players), seats = people.length ? people : [headset];
  // One of the people seeks each turn, so the rest hide; computer mice fill up to the setting, and a room never has none.
  const hiding = people.length ? people.length - 1 : 0, bots = computerPlayers(Math.max(settings.hiders - hiding, hiding ? 0 : 1));
  const cast = [...seats, ...bots].map(p => ({ id: p.id, name: p.name, color: p.color, bot: 'bot' in p, score: 0, connected: true }));
  const config = { ...XR_TURN_DEFAULTS, turnMs: RULES.hideMs + settings.seconds * 1000, recapMs: 8000, finaleMs: 9000, readyMs: 45000, settleMs: 600, graceMs: 2500, abandonMs: 90000 };
  return {
    settings, config, seed: ctx.seed >>> 0 || 1, headset: headset.id, headsetOn: true, cast, turns: createXrTurns(xrTurnOrder(seats.map(seat => seat.id), ctx.seed), ctx.nowMs), pose: null,
    sub: 'wait', hideUntil: 0, pokeAt: 0, crumbAt: 0, seekPoints: 0, tickAt: 0, hiders: [], props: [], crumbs: [], fx: [], fxCount: 0, ids: new Set(), complete: false,
  };
}

function begin(s: State, now: number) {
  const wearer = xrWearer(s.turns), hiding = s.cast.filter(person => person.id !== wearer);
  Object.assign(s, { sub: 'hide', hideUntil: now + RULES.hideMs, pokeAt: 0, crumbAt: now + RULES.crumbMs, seekPoints: 0, fx: [] }); s.ids.clear();
  s.hiders = hiding.map((person, slot) => {
    // Out of the two holes in turn, fanning along the wall.
    const hole = HOLES[slot % HOLES.length], rank = Math.floor(slot / HOLES.length), [x, z] = settle(hole.x + (Math.floor(rank / 2) + 1) * .07 * (rank % 2 ? -1 : 1), hole.z, false);
    return { person, slot, x, z, heading: hole.z < 0 ? 0 : Math.PI, speed: 0, kind: -1, spin: 0, id: freshId(s), carry: false, caught: false, exposedUntil: 0, heat: 0, seenAt: NEVER, watch: 0, squeakAt: 0, points: 0, mind: person.bot ? newMind(() => random(s)) : null };
  });
  s.props = shuffle(s, PROP_SPOTS).slice(0, Math.max(9, Math.min(14, 6 + hiding.length))).map(([x, z], i) => ({ id: freshId(s), kind: i % 3, x: x + (random(s) - .5) * .03, z: z + (random(s) - .5) * .03, turn: random(s) * Math.PI * 2, seenAt: NEVER }));
  s.crumbs = shuffle(s, CRUMB_SPOTS).slice(0, RULES.crumbs).map(([x, z]) => ({ x, z }));
}
function end(s: State, now: number, survived: boolean) {
  if (survived) for (const hider of s.hiders) if (!hider.caught) award(hider, RULES.points.survive);
  s.sub = 'over'; fx(s, now, 'over');
}
const award = (hider: Hider, points: number) => { hider.points += points; hider.person.score += points; };
const drop = (s: State, hider: Hider) => { if (hider.carry) { hider.carry = false; s.crumbs.push({ x: hider.x, z: hider.z }); } };

function disguise(s: State, hider: Hider, on: boolean, now: number) {
  if (s.turns.phase !== 'live' || hider.caught) throw Error('Not now.');
  if (on === hider.kind >= 0) return;
  if (on && now < hider.exposedUntil) throw Error('You are spotted. Run!');
  if (on && underTable(hider.x, hider.z)) throw Error('No room to disguise under a table.');
  // Become the kind of prop standing nearest.
  hider.kind = on ? [...s.props].sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0]?.kind ?? 0 : -1;
  hider.spin = random(s) * Math.PI * 2; hider.id = freshId(s);
}
function squeak(s: State, hider: Hider, now: number) {
  if (s.turns.phase !== 'live' || s.sub !== 'hunt' || hider.caught) throw Error('Squeak once the hunt is on.');
  if (now < hider.squeakAt) throw Error('Catch your breath first.');
  // The bolder the squeak, the more it pays: from cover, in sight, inside the gaze.
  const tier = hider.watch === 3 ? 2 : hider.watch ? 1 : 0, angle = random(s) * Math.PI * 2, reach = random(s) * RULES.blur;
  hider.squeakAt = now + RULES.squeakMs; award(hider, RULES.points.squeak[tier]);
  fx(s, now, 'squeak', hider.x + Math.cos(angle) * reach, hider.z + Math.sin(angle) * reach, { tier });
}
function poke(s: State, id: number, now: number) {
  if (s.turns.phase !== 'live' || s.sub !== 'hunt') throw Error('Nothing to poke yet.');
  if (now < s.pokeAt) throw Error('Too quick.');
  // Only what the seeker's screens were just shown can be poked: the pinch may land a moment after it slipped out of sight.
  const shown = (seenAt: number) => now - seenAt <= RULES.graceMs;
  const hider = s.hiders.find(item => item.id === id && !item.caught && (shown(item.seenAt) || now < item.exposedUntil)), prop = s.props.find(item => item.id === id && shown(item.seenAt));
  if (!hider && !prop) throw Error('It slipped out of sight.');
  s.pokeAt = now + RULES.pokeMs;
  if (!hider) { s.turns.endsAt -= RULES.missMs; fx(s, now, 'miss', prop!.x, prop!.z, { kind: prop!.kind }); return; }
  drop(s, hider); hider.caught = true; hider.exposedUntil = 0;
  fx(s, now, 'catch', hider.x, hider.z, { slot: hider.slot, kind: hider.kind });
  let points = RULES.points.catch;
  if (s.hiders.every(item => item.caught)) { points += RULES.points.sweep; finishXrTurn(s.turns, now); end(s, now, false); }
  s.seekPoints += points; const person = seeker(s); if (person) person.score += points;
}
export function act(s: State, playerId: string, action: Action, now: number) {
  if (action.turn !== s.turns.turn) throw Error('That turn is over.');
  const wearing = playerId === s.headset || playerId === xrWearer(s.turns), hider = s.hiders.find(item => item.person.id === playerId);
  if (action.t === 'start') { if (!wearing || !startXrTurn(s.turns, now, s.config)) throw Error('The glasses are not ready.'); begin(s, now); }
  else if (action.t === 'poke') { if (playerId !== s.headset) throw Error('Only the glasses can poke.'); poke(s, action.id, now); }
  else if (!hider) throw Error('You are not hiding this turn.');
  else if (action.t === 'disguise') disguise(s, hider, action.on, now);
  else squeak(s, hider, now);
}
export function presence(s: State, playerId: string, connected: boolean) {
  if (playerId === s.headset) s.headsetOn = connected;
  const person = s.cast.find(item => item.id === playerId); if (person) person.connected = connected;
}

export function tick(s: State, inputs: ReadonlyMap<string, Input>, dt: number, now: number) {
  if (s.complete) return;
  const held = inputs.get(s.headset);
  s.pose = s.headsetOn && held && 'pose' in held ? held.pose : null;
  if (s.fx.length && now - s.fx[0].at > 5000) s.fx.shift();
  // The wearer starts a turn with the bell (an action), never with a stray pinch, so the director sees no selects.
  for (const event of stepXrTurns(s.turns, now, s.pose && { worn: s.pose.worn, selects: 0 }, s.config, id => !!s.cast.find(person => person.id === id)?.connected)) {
    if (event === 'start') begin(s, now); else if (event === 'timeout' || event === 'abandon') end(s, now, event === 'timeout');
    else if (event === 'next') { s.sub = 'wait'; s.hiders = []; s.props = []; s.crumbs = []; } else if (event === 'done') s.complete = true;
  }
  if (s.turns.phase !== 'live') return;
  s.tickAt = now;
  if (s.sub === 'hide' && now >= s.hideUntil) { s.sub = 'hunt'; fx(s, now, 'hunt'); }
  const hunt = s.sub === 'hunt', eye = hunt && s.pose?.worn ? s.pose.head : null;
  for (const prop of s.props) if (eye && inSight(eye.p, prop.x, prop.z, TALL.prop)) prop.seenAt = now;
  for (const hider of s.hiders) {
    if (hider.caught) continue;
    let stick = ZERO; const input = inputs.get(hider.person.id);
    if (hider.mind) {
      const move = think(hider.mind, { x: hider.x, z: hider.z, kind: hider.kind, carry: hider.carry, exposed: now < hider.exposedUntil, watch: hider.watch, squeakReady: now >= hider.squeakAt }, { now, hunt, hideLeft: s.hideUntil - now, eye: eye?.p ?? null, crumbs: s.crumbs, random: () => random(s) });
      stick = move;
      // A bot's wish the rules refuse is simply not granted.
      for (const wish of [() => disguise(s, hider, move.disguise, now), () => { if (move.squeak) squeak(s, hider, now); }]) try { wish(); } catch { /* Refused. */ }
    } else if (input && 'stick' in input && hider.person.connected) stick = input.stick;
    const pace = (hider.kind >= 0 ? SPEED.slide : SPEED.run) * (hider.carry ? SPEED.carry : 1), [x, z] = settle(hider.x + stick.x * pace * dt, hider.z + stick.y * pace * dt, hider.kind >= 0);
    hider.speed = Math.hypot(x - hider.x, z - hider.z) / dt; if (hider.speed > .01) hider.heading = Math.atan2(x - hider.x, z - hider.z);
    hider.x = x; hider.z = z;
    if (hider.carry) { if (HOLES.some(hole => Math.hypot(hole.x - x, hole.z - z) < RULES.drop)) { hider.carry = false; award(hider, RULES.points.crumb); } }
    else { const crumb = s.crumbs.findIndex(item => Math.hypot(item.x - x, item.z - z) < RULES.pick); if (crumb >= 0) { s.crumbs.splice(crumb, 1); hider.carry = true; } }
    const sight = !!eye && inSight(eye.p, x, z, hider.kind >= 0 ? TALL.prop : TALL.mouse);
    if (sight) hider.seenAt = now;
    hider.watch = sight ? (1 + gazeLevel(eye!, x, z)) as 1 | 2 | 3 : 0;
    // Moving under the gaze heats up; holding still cools down. A full bar is a spotting.
    hider.heat = Math.max(0, Math.min(1, hider.heat + (hider.watch === 3 && hider.speed > .012 ? dt / RULES.heatUp : -dt / RULES.heatDown)));
    if (hider.heat >= 1 && now >= hider.exposedUntil) { drop(s, hider); Object.assign(hider, { heat: 0, exposedUntil: now + RULES.exposedMs, kind: -1, id: freshId(s) }); fx(s, now, 'spot', x, z, { slot: hider.slot }); }
  }
  if (now >= s.crumbAt && s.crumbs.length + s.hiders.filter(hider => hider.carry).length < RULES.crumbs) {
    const free = shuffle(s, CRUMB_SPOTS).find(([x, z]) => ![...s.crumbs, ...s.hiders].some(item => Math.hypot(item.x - x, item.z - z) < .12));
    if (free) s.crumbs.push({ x: free[0], z: free[1] }); s.crumbAt = now + RULES.crumbMs;
  }
}

/** The seeker's view: the TV and the glasses. Nothing here may place a mouse the head has no line of sight to. */
export function publicView(s: State, ctx: ViewContext): View {
  const now = ctx.nowMs, hunt = s.sub === 'hunt', over = s.sub === 'over', wearer = xrWearer(s.turns), shown = (seenAt: number) => s.turns.phase === 'live' && seenAt === s.tickAt;
  const pretend = s.hiders.filter(hider => hider.kind >= 0 && !hider.caught && shown(hider.seenAt)).map(hider => ({ id: hider.id, kind: hider.kind, x: hider.x, z: hider.z, turn: hider.spin }));
  const props = hunt ? [...s.props.filter(prop => shown(prop.seenAt)), ...pretend].sort((a, b) => a.id - b.id) : over ? s.props : [];
  const mice = over ? s.hiders : hunt ? s.hiders.filter(hider => hider.kind < 0 && !hider.caught && (shown(hider.seenAt) || now < hider.exposedUntil)) : [];
  return {
    turn: s.turns.turn, phase: s.turns.phase, sub: s.sub, wearer, headset: s.headset, seconds: s.settings.seconds,
    left: Math.min(s.settings.seconds * 1000, s.turns.phase === 'recap' ? s.turns.remainingMs : xrRemainingMs(s.turns, now, s.config)), hide: s.sub === 'hide' ? Math.max(0, s.hideUntil - now) : 0,
    pose: s.pose ? packPose(s.pose) : null, props: props.flatMap(packProp), mice: mice.flatMap(hider => mouse(hider, now)), crumbs: s.sub === 'hide' ? [] : s.crumbs.flatMap(crumb => [Math.round(crumb.x * 1000), Math.round(crumb.z * 1000)]),
    cast: s.cast.map(person => { const hider = s.hiders.find(item => item.person === person); return { id: person.id, name: person.name, color: person.color, bot: person.bot, score: person.score, turn: person.id === wearer ? s.seekPoints : hider?.points ?? 0, role: person.id === wearer ? 'seek' as const : hider ? 'hide' as const : 'idle' as const, caught: !!hider?.caught, slot: hider?.slot ?? -1 }; }),
    fx: s.fx,
  };
}
const mouse = (hider: Hider, now: number, id = hider.id) => packMouse({ id, slot: hider.slot, x: hider.x, z: hider.z, heading: hider.heading, exposed: now < hider.exposedUntil, carry: hider.carry, caught: hider.caught, kind: hider.kind });
/** A phone's own view. A hider sees every mouse; the wearer's phone is the seeker's device too and sees none. */
export function playerView(s: State, playerId: string, ctx: ViewContext): Own | null {
  if (playerId === s.headset) return null;
  const now = ctx.nowMs, hider = s.hiders.find(item => item.person.id === playerId), nothing = { me: null, mice: [], props: [] };
  if (playerId === xrWearer(s.turns)) return { role: 'seek', ...nothing };
  if (!hider) return { role: s.cast.some(person => person.id === playerId) ? 'hide' : 'idle', ...nothing };
  return {
    role: 'hide', mice: s.hiders.flatMap(item => mouse(item, now, 0)), props: s.props.flatMap(prop => packProp({ ...prop, id: 0 })),
    me: { slot: hider.slot, kind: hider.kind, carry: hider.carry, caught: hider.caught, exposed: Math.max(0, hider.exposedUntil - now), watch: hider.watch, heat: Math.round(hider.heat * 100), squeak: Math.max(0, hider.squeakAt - now), table: underTable(hider.x, hider.z), points: hider.points },
  };
}
/** Results list people. Computer mice have scores on the TV during play but no row here. */
export function outcome(s: State): Outcome {
  const people = s.cast.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
  return { complete: s.complete, winners: s.complete ? people.filter(person => person.score === best).map(person => person.id) : [], rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
}
