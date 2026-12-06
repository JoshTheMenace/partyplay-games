/** The authoritative game: a turn, movement, sight, spotting, leads, scoring, and what each screen is sent. Server only. */
import type { Outcome, RoundContext, ViewContext } from '../../../party-contract/src/index';
import { packPose, type XrPose } from '../../../party-xr/src/pose';
import { computerPlayers, roundXrSeats } from '../../../party-xr/src/seats';
import { XR_TURN_DEFAULTS, createXrTurns, finishXrTurn, startXrTurn, stepXrTurns, xrRemainingMs, xrTurnOrder, xrWearer, type XrTurnConfig, type XrTurns } from '../../../party-xr/src/turns';
import { CRUMB_SPOTS, DOORS, FURNITURE, GADGETS, HOLES, MOUSE, PROP_SPOTS, RATTLE, ROOMS, RULES, SCALE, SPEED, TALL, doorCrossed, gazeLevel, inSight, low, packMouse, packProp, roomAt, settle, standable, tableOver, underTable, type Action, type Fx, type Own, type PropView, type Settings, type Stick, type Sub, type View } from './model';
import { newMind, think, type Mind } from './bot';

export type Input = { stick: Stick } | { pose: XrPose; scale: number };
type Person = { id: string; name: string; color: string; bot: boolean; score: number; connected: boolean };
export type Hider = {
  person: Person; slot: number; x: number; z: number; heading: number; speed: number;
  /** Disguise: an index into KINDS, or −1 for a plain mouse. `id` is what the seeker's screens call it, fresh on every change. */
  kind: number; spin: number; id: number;
  /** `done`: a bit for each gadget set off this turn. `trail`: metres run since the last puff of dust. */
  carry: boolean; caught: boolean; exposedUntil: number; heat: number; seenAt: number; watch: 0 | 1 | 2 | 3; squeakAt: number; points: number; done: number; trail: number; mind: Mind | null;
};
type Seen = { x: number; z: number; seenAt: number };
type Prop = PropView & { seenAt: number };
export type State = {
  settings: Settings; config: XrTurnConfig; seed: number; headset: string; headsetOn: boolean;
  /** People first, then computer mice. Solo, the only person is the headset's own seat. */
  cast: Person[]; turns: XrTurns; pose: XrPose | null; scale: number;
  /** `tickAt` is the time of the latest live tick: only what was in sight on that tick is sent to the seeker's screens. */
  sub: Sub; hideUntil: number; pokeAt: number; crumbAt: number; seekPoints: number; tickAt: number;
  hiders: Hider[]; props: Prop[]; crumbs: Seen[]; dust: (Seen & { at: number })[]; fx: Fx[]; fxCount: number; ids: Set<number>; complete: boolean;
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
  // One of the people seeks each turn, so the rest hide; computer mice fill up to the setting, and a house never has none.
  const hiding = people.length ? people.length - 1 : 0, bots = computerPlayers(Math.max(settings.hiders - hiding, hiding ? 0 : 1));
  const cast = [...seats, ...bots].map(p => ({ id: p.id, name: p.name, color: p.color, bot: 'bot' in p, score: 0, connected: true }));
  const config = { ...XR_TURN_DEFAULTS, turnMs: RULES.hideMs + settings.seconds * 1000, recapMs: 9000, finaleMs: 9000, readyMs: 45000, settleMs: 600, graceMs: 2500, abandonMs: 90000 };
  return {
    settings, config, seed: ctx.seed >>> 0 || 1, headset: headset.id, headsetOn: true, cast, turns: createXrTurns(xrTurnOrder(seats.map(seat => seat.id), ctx.seed), ctx.nowMs), pose: null, scale: SCALE.start,
    sub: 'wait', hideUntil: 0, pokeAt: 0, crumbAt: 0, seekPoints: 0, tickAt: 0, hiders: [], props: [], crumbs: [], dust: [], fx: [], fxCount: 0, ids: new Set(), complete: false,
  };
}

function begin(s: State, now: number) {
  const wearer = xrWearer(s.turns), hiding = s.cast.filter(person => person.id !== wearer);
  Object.assign(s, { sub: 'hide', hideUntil: now + RULES.hideMs, pokeAt: 0, crumbAt: now + RULES.crumbMs, seekPoints: 0, fx: [], dust: [] }); s.ids.clear();
  s.hiders = hiding.map((person, slot) => {
    // Out of the five holes in turn, a different one each turn, queueing along the wall.
    const hole = HOLES[(slot + s.turns.turn) % HOLES.length], rank = Math.floor(slot / HOLES.length), [x, z] = settle(hole.x + hole.nx * .07 + hole.nz * rank * .08, hole.z + hole.nz * .07 + hole.nx * rank * .08, false);
    return { person, slot, x, z, heading: Math.atan2(hole.nx, hole.nz), speed: 0, kind: -1, spin: 0, id: freshId(s), carry: false, caught: false, exposedUntil: 0, heat: 0, seenAt: NEVER, watch: 0, squeakAt: 0, points: 0, done: 0, trail: 0, mind: person.bot ? newMind(() => random(s)) : null };
  });
  // Three props in every room and a few more anywhere, each of a kind that belongs to its room.
  const spots = PROP_SPOTS.map((room, index) => shuffle(s, room).map(([x, z], i) => ({ x, z, kind: ROOMS[index].kinds[i % ROOMS[index].kinds.length] })));
  s.props = [...spots.flatMap(room => room.slice(0, 3)), ...shuffle(s, spots.flatMap(room => room.slice(3)))].slice(0, RULES.props).map(({ x, z, kind }) => ({ id: freshId(s), kind, x: x + (random(s) - .5) * .03, z: z + (random(s) - .5) * .03, turn: random(s) * Math.PI * 2, seenAt: NEVER }));
  s.crumbs = shuffle(s, CRUMB_SPOTS).slice(0, RULES.crumbs).map(([x, z]) => ({ x, z, seenAt: NEVER }));
}
function end(s: State, now: number, survived: boolean) {
  if (survived) for (const hider of s.hiders) if (!hider.caught) award(hider, RULES.points.survive);
  s.sub = 'over'; fx(s, now, 'over');
}
/** Computer mice are quarry and company, not rivals: they earn nothing, so nobody is ever out-scored by one. */
const award = (hider: Hider, points: number) => { if (hider.person.bot) return; hider.points += points; hider.person.score += points; };
const reward = (s: State, points: number) => { s.seekPoints += points; const person = seeker(s); if (person) person.score += points; };
const drop = (s: State, hider: Hider) => { if (hider.carry) { hider.carry = false; s.crumbs.push({ x: hider.x, z: hider.z, seenAt: NEVER }); } };
/** Spotted: the disguise and the crumb are gone and the mouse shows through furniture for a while. */
const expose = (s: State, hider: Hider, now: number) => { drop(s, hider); Object.assign(hider, { heat: 0, exposedUntil: now + RULES.exposedMs, kind: -1, id: freshId(s) }); fx(s, now, 'spot', hider.x, hider.z, { slot: hider.slot }); reward(s, RULES.points.spot); };

function disguise(s: State, hider: Hider, on: boolean, now: number) {
  if (s.turns.phase !== 'live' || hider.caught) throw Error('Not now.');
  if (on === hider.kind >= 0) return;
  if (on && now < hider.exposedUntil) throw Error('You are spotted. Run!');
  if (on && underTable(hider.x, hider.z)) throw Error('No room to disguise under here.');
  // Become the kind of the nearest prop in this room, so the disguise belongs where it stands.
  const here = roomAt(hider.x, hider.z), near = s.props.filter(prop => roomAt(prop.x, prop.z) === here).sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0];
  hider.kind = on ? near?.kind ?? ROOMS[here]?.kinds[0] ?? 0 : -1; hider.spin = random(s) * Math.PI * 2; hider.id = freshId(s);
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
  if (id >= RATTLE) {
    // Rattle a table, bed or bench: whoever is under it is spotted. An empty one costs a little time.
    const table = FURNITURE[id - RATTLE]; if (!table || !low(table)) throw Error('That does not rattle.');
    const under = s.hiders.filter(hider => !hider.caught && tableOver(hider.x, hider.z) === id - RATTLE);
    s.pokeAt = now + RULES.pokeMs; fx(s, now, 'rattle', (table.x0 + table.x1) / 2, (table.z0 + table.z1) / 2, { kind: id - RATTLE, tier: under.length });
    if (under.length) for (const hider of under) expose(s, hider, now); else s.turns.endsAt -= RULES.rattleMs;
    return;
  }
  // Only what the seeker's screens were just shown can be poked: the pinch may land a moment after it slipped out of sight.
  const shown = (seenAt: number) => now - seenAt <= RULES.graceMs;
  const hider = s.hiders.find(item => item.id === id && !item.caught && (shown(item.seenAt) || now < item.exposedUntil)), prop = s.props.find(item => item.id === id && shown(item.seenAt));
  if (!hider && !prop) throw Error('It slipped out of sight.');
  s.pokeAt = now + RULES.pokeMs;
  if (!hider) { s.turns.endsAt -= RULES.missMs; fx(s, now, 'miss', prop!.x, prop!.z, { kind: prop!.kind }); return; }
  drop(s, hider); hider.caught = true; hider.exposedUntil = 0;
  fx(s, now, 'catch', hider.x, hider.z, { slot: hider.slot, kind: hider.kind }); reward(s, RULES.points.catch);
  if (s.hiders.every(item => item.caught)) { reward(s, RULES.points.sweep); finishXrTurn(s.turns, now); end(s, now, false); }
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
  s.pose = s.headsetOn && held && 'pose' in held ? held.pose : null; if (held && 'pose' in held) s.scale = held.scale;
  if (s.fx.length && now - s.fx[0].at > 5000) s.fx.shift();
  // The wearer starts a turn with Start (an action), never with a stray pinch, so the director sees no selects.
  for (const event of stepXrTurns(s.turns, now, s.pose && { worn: s.pose.worn, selects: 0 }, s.config, id => !!s.cast.find(person => person.id === id)?.connected)) {
    if (event === 'start') begin(s, now); else if (event === 'timeout' || event === 'abandon') end(s, now, event === 'timeout');
    else if (event === 'next') { s.sub = 'wait'; s.hiders = []; s.props = []; s.crumbs = []; s.dust = []; } else if (event === 'done') s.complete = true;
  }
  if (s.turns.phase !== 'live') return;
  s.tickAt = now;
  if (s.sub === 'hide' && now >= s.hideUntil) { s.sub = 'hunt'; fx(s, now, 'hunt'); }
  const hunt = s.sub === 'hunt', eye = hunt && s.pose?.worn ? s.pose.head : null;
  while (s.dust.length && (now - s.dust[0].at > RULES.dustMs || s.dust.length > 90)) s.dust.shift();
  if (eye) {
    for (const prop of s.props) if (inSight(eye.p, prop.x, prop.z, TALL.prop)) prop.seenAt = now;
    for (const item of [...s.crumbs, ...s.dust]) if (inSight(eye.p, item.x, item.z, TALL.dust)) item.seenAt = now;
  }
  for (const hider of s.hiders) {
    if (hider.caught) continue;
    let stick = ZERO; const input = inputs.get(hider.person.id);
    if (hider.mind) {
      const move = think(hider.mind, { x: hider.x, z: hider.z, kind: hider.kind, carry: hider.carry, exposed: now < hider.exposedUntil, watch: hider.watch, squeakReady: now >= hider.squeakAt, done: hider.done }, { now, hunt, hideLeft: s.hideUntil - now, eye: eye?.p ?? null, crumbs: hunt ? s.crumbs : [], random: () => random(s) });
      stick = move;
      // A bot's wish the rules refuse is simply not granted.
      for (const wish of [() => disguise(s, hider, move.disguise, now), () => { if (move.squeak) squeak(s, hider, now); }]) try { wish(); } catch { /* Refused. */ }
    } else if (input && 'stick' in input && hider.person.connected) stick = input.stick;
    const pace = (hider.kind >= 0 ? SPEED.slide : SPEED.run) * (hider.carry ? SPEED.carry : 1); let [x, z] = settle(hider.x + stick.x * pace * dt, hider.z + stick.y * pace * dt, hider.kind >= 0);
    if (!standable(x, z, hider.kind >= 0, MOUSE - 1e-6)) { x = hider.x; z = hider.z; }
    const step = Math.hypot(x - hider.x, z - hider.z);
    hider.speed = step / dt; if (hider.speed > .01) hider.heading = Math.atan2(x - hider.x, z - hider.z);
    // Leads the seeker can follow, both left only by a mouse that runs flat out: a door set swinging and a trail of dust. A tiptoe leaves neither.
    const door = hunt && dusty(hider) ? doorCrossed(hider.x, hider.z, x, z) : -1;
    if (door >= 0 && !s.fx.some(item => item.t === 'door' && item.kind === door && now - item.at < 1500)) fx(s, now, 'door', DOORS[door].x, DOORS[door].z, { kind: door });
    hider.trail = hunt && dusty(hider) ? hider.trail + step : 0;
    if (hider.trail >= RULES.dustGap) { hider.trail = 0; s.dust.push({ x: hider.x, z: hider.z, at: now, seenAt: NEVER }); }
    hider.x = x; hider.z = z;
    if (hider.carry) { const hole = HOLES.findIndex(item => Math.hypot(item.x - x, item.z - z) < RULES.drop); if (hole >= 0) { hider.carry = false; award(hider, RULES.points.crumb); if (hunt) fx(s, now, 'home', HOLES[hole].x, HOLES[hole].z, { kind: hole }); } }
    // Crumbs wait for the hunt: the hide is for hiding, not for scoring unseen.
    else if (hunt) { const crumb = s.crumbs.findIndex(item => Math.hypot(item.x - x, item.z - z) < RULES.pick); if (crumb >= 0) { s.crumbs.splice(crumb, 1); hider.carry = true; } }
    // Mischief: step up to a room's gadget and it goes off, once a turn for each mouse. It pays, and everybody hears it.
    const gadget = hunt ? GADGETS.findIndex((item, i) => !(hider.done >> i & 1) && Math.hypot(item.x - x, item.z - z) < RULES.reach) : -1;
    if (gadget >= 0) { hider.done |= 1 << gadget; award(hider, RULES.points.gadget + (hider.done === (1 << GADGETS.length) - 1 ? RULES.points.tour : 0)); fx(s, now, 'prank', GADGETS[gadget].at[0], GADGETS[gadget].at[2], { kind: gadget }); }
    const sight = !!eye && inSight(eye.p, x, z, hider.kind >= 0 ? TALL.prop : TALL.mouse);
    if (sight) hider.seenAt = now;
    hider.watch = sight ? (1 + gazeLevel(eye!, x, z)) as 1 | 2 | 3 : 0;
    // Moving under the gaze heats up; holding still cools down. A full bar is a spotting.
    hider.heat = Math.max(0, Math.min(1, hider.heat + (hider.watch === 3 && hider.speed > .012 ? dt / RULES.heatUp : -dt / RULES.heatDown)));
    if (hider.heat >= 1 && now >= hider.exposedUntil) expose(s, hider, now);
  }
  if (now >= s.crumbAt && s.crumbs.length + s.hiders.filter(hider => hider.carry).length < RULES.crumbs) {
    const free = shuffle(s, CRUMB_SPOTS).find(([x, z]) => ![...s.crumbs, ...s.hiders].some(item => Math.hypot(item.x - x, item.z - z) < .2));
    if (free) s.crumbs.push({ x: free[0], z: free[1], seenAt: NEVER }); s.crumbAt = now + RULES.crumbMs;
  }
}
/** A plain mouse running flat out leaves dust; a tiptoe or a sliding disguise does not. */
const dusty = (hider: Hider) => hider.kind < 0 && hider.speed > SPEED.run * SPEED.dust * (hider.carry ? SPEED.carry : 1);

/** The seeker's view: the TV and the glasses. Nothing here may place anything the head has no line of sight to. */
export function publicView(s: State, ctx: ViewContext): View {
  const now = ctx.nowMs, hunt = s.sub === 'hunt', over = s.sub === 'over', wearer = xrWearer(s.turns), shown = (item: { seenAt: number }) => s.turns.phase === 'live' && item.seenAt === s.tickAt, mm = (n: number) => Math.round(n * 1000);
  const pretend = s.hiders.filter(hider => hider.kind >= 0 && !hider.caught && shown(hider)).map(hider => ({ id: hider.id, kind: hider.kind, x: hider.x, z: hider.z, turn: hider.spin }));
  const props = hunt ? [...s.props.filter(shown), ...pretend].sort((a, b) => a.id - b.id) : over ? s.props : [];
  const mice = over ? s.hiders : hunt ? s.hiders.filter(hider => hider.kind < 0 && !hider.caught && (shown(hider) || now < hider.exposedUntil)) : [];
  return {
    turn: s.turns.turn, phase: s.turns.phase, sub: s.sub, wearer, headset: s.headset, seconds: s.settings.seconds,
    left: Math.min(s.settings.seconds * 1000, s.turns.phase === 'recap' ? s.turns.remainingMs : xrRemainingMs(s.turns, now, s.config)), hide: s.sub === 'hide' ? Math.max(0, s.hideUntil - now) : 0,
    pose: s.pose ? packPose(s.pose) : null, scale: mm(s.scale), props: props.flatMap(packProp), mice: mice.flatMap(hider => mouse(hider, now)),
    crumbs: (over ? s.crumbs : hunt ? s.crumbs.filter(shown) : []).flatMap(crumb => [mm(crumb.x), mm(crumb.z)]), dust: hunt ? s.dust.filter(shown).flatMap(puff => [mm(puff.x), mm(puff.z), Math.round((now - puff.at) / 100)]) : [],
    cast: s.cast.map(person => { const hider = s.hiders.find(item => item.person === person); return { id: person.id, name: person.name, color: person.color, bot: person.bot, score: person.score, turn: person.id === wearer ? s.seekPoints : hider?.points ?? 0, role: person.id === wearer ? 'seek' as const : hider ? 'hide' as const : 'idle' as const, caught: !!hider?.caught, slot: hider?.slot ?? -1 }; }),
    fx: s.fx,
  };
}
const mouse = (hider: Hider, now: number, id = hider.id) => packMouse({ id, slot: hider.slot, x: hider.x, z: hider.z, heading: hider.heading, exposed: now < hider.exposedUntil, carry: hider.carry, caught: hider.caught, kind: hider.kind });
/** A phone's own view. A hider sees every mouse, prop and crumb; the wearer's phone is the seeker's device too and sees none. */
export function playerView(s: State, playerId: string, ctx: ViewContext): Own | null {
  if (playerId === s.headset) return null;
  const now = ctx.nowMs, hider = s.hiders.find(item => item.person.id === playerId), nothing = { me: null, mice: [], props: [], crumbs: [] };
  if (playerId === xrWearer(s.turns)) return { role: 'seek', ...nothing };
  if (!hider) return { role: s.cast.some(person => person.id === playerId) ? 'hide' : 'idle', ...nothing };
  return {
    role: 'hide', mice: s.hiders.flatMap(item => mouse(item, now, 0)), props: s.props.flatMap(prop => packProp({ ...prop, id: 0 })), crumbs: s.crumbs.flatMap(crumb => [Math.round(crumb.x * 1000), Math.round(crumb.z * 1000)]),
    me: { slot: hider.slot, kind: hider.kind, carry: hider.carry, caught: hider.caught, exposed: Math.max(0, hider.exposedUntil - now), watch: hider.watch, heat: Math.round(hider.heat * 100), squeak: Math.max(0, hider.squeakAt - now), table: underTable(hider.x, hider.z), points: hider.points, done: hider.done, dusty: dusty(hider) },
  };
}
/** Results list people. Computer mice have no score and no row. */
export function outcome(s: State): Outcome {
  const people = s.cast.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
  return { complete: s.complete, winners: s.complete ? people.filter(person => person.score === best).map(person => person.id) : [], rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
}
