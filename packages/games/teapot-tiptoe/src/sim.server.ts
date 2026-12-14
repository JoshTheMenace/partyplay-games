/** The authoritative game: a turn, movement, sight, spotting, leads, ghosts, scoring, and what each screen is sent. Server only. */
import { createXrRotationStore, offerXrTurn, type XrRotation } from '../../../party-xr/src/rotation.server';
import type { Outcome, RoundContext, ViewContext } from '../../../party-contract/src/index';
import { packPose, type XrPose } from '../../../party-xr/src/pose';
import { computerPlayers, roundXrSeats } from '../../../party-xr/src/seats';
import { XR_TURN_DEFAULTS, createXrTurns, finishXrTurn, skipXrTurn, startXrTurn, stepXrTurns, xrRemainingMs, xrNextWearer, xrTurnOrder, xrWearer, type XrTurnConfig, type XrTurnEvent, type XrTurns } from '../../../party-xr/src/turns';
import { HOUSES, doorCrossed, floorOf, houseFor, openingHeading, roomAt, type House } from './houses';
import { DRILL, HX, HZ, MOUSE, RATTLE, RULES, RULE_IDS, SCALE, SPEED, TALL, TUNE_KEYS, catchPoints, gazeLevel, gazeOf, inSight, inTorch, low, padCount, packMouse, packProp, packTally, settle, snapTune, standable, stock, tableOver, tuned, type Action, type Cast, type Fx, type Gaze, type Own, type PropView, type Settings, type Stick, type Sub, type Tune, type View } from './model';
import { newMind, spook, think, type Mind } from './bot';

export type Input = { stick: Stick } | { pose: XrPose; scale: number };
type Person = { id: string; name: string; color: string; bot: boolean; score: number; connected: boolean; awayAt: number };
type Prop = PropView & { seenAt: number; by: Hider | null; rideUntil: number; foolUntil: number };
export type Hider = {
  person: Person; slot: number; x: number; z: number; heading: number; speed: number;
  /** Disguise: an index into KINDS, or −1 for a plain mouse. `id` is what the seeker's screens call it, fresh on every change. */
  kind: number; spin: number; id: number;
  scouted: number; tried: boolean; quiet: number;
  /** `done`: a bit for each gadget set off this turn. `trail`: metres run since the last puff of dust. */
  carry: 0 | 1 | 2; caught: boolean; exposedUntil: number; heat: number; seenAt: number; watch: 0 | 1 | 2 | 3; squeakAt: number; points: number; done: number; trail: number;
  /** A computer mouse's mind; `auto` minds a person's mouse while their phone is away. A ghost: when it may haunt again, the prop it is moving, and when this phone was last sent the props. */
  mind: Mind | null; auto: Mind | null; hauntAt: number; riding: Prop | null; propsAt: number;
};
type Seen = { x: number; z: number; seenAt: number };
export type State = {
  settings: Settings; tune: Tune; gaze: Gaze; rev: number; roster: Cast[]; config: XrTurnConfig; seed: number; tour: number; headset: string; headsetOn: boolean;
  /** People first, then computer mice. Solo, the only person is the headset's own seat. */
  cast: Person[]; rotation: XrRotation; turns: XrTurns; pose: XrPose | null; scale: number; house: House; stock: ReturnType<typeof stock>;
  /** `tickAt` is the time of the latest live tick: only what was in sight on that tick is sent to the seeker's screens. `movedAt`: when a real prop last moved. */
  sub: Sub; pokeAt: number; crumbAt: number; goldAt: number; seekPoints: number; clock: number; pausedMs: number; tickAt: number; movedAt: number;
  hiders: Hider[]; props: Prop[]; crumbs: (Seen & { gold: boolean })[]; dust: (Seen & { at: number })[]; fx: Fx[]; fxCount: number; ids: Set<number>; complete: boolean;
  /** The warm-up target on the dust sheet, when the next one appears and how many were popped; Shakes left, and when one lands (0: none coming). */
  drill: { id: number; x: number; z: number } | null; drillAt: number; popped: number; shakes: number; quakeAt: number;
};
const rotations = createXrRotationStore();
const here = (s: State, id: string) => !!s.cast.find(person => person.id === id)?.connected;
const NEVER = -1e9, ZERO: Stick = { x: 0, y: 0 }, PASS_MS = 20000;
const random = (s: State) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; };
function shuffle<T>(s: State, items: readonly T[]) { const out = [...items]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random(s) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
/** Ids on the seeker's screens are random, so a pretend prop's id says nothing about it. */
function freshId(s: State) { for (;;) { const id = 1 + Math.floor(random(s) * 8000); if (!s.ids.has(id)) { s.ids.add(id); return id; } } }
// The director and sound cues use room time. Only time with the glasses on counts for the simulation.
const waiting = (s: State) => s.turns.phase === 'paused' || s.turns.phase === 'live' && s.turns.lostSince !== null;
const playTime = (s: State, roomMs: number) => (waiting(s) ? s.clock : roomMs) - s.pausedMs;
const fx = (s: State, at: number, t: Fx['t'], x = 0, z = 0, more: Partial<Fx> = {}) => { s.fx.push({ n: ++s.fxCount, at: at + s.pausedMs, t, x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000, ...more }); };
const seeker = (s: State) => s.cast.find(person => person.id === xrWearer(s.turns));
/** A noise is heard from roughly where it was made, never exactly. */
const blurred = (s: State, x: number, z: number, reach: number): [number, number] => { const angle = random(s) * Math.PI * 2, far = random(s) * reach; return [x + Math.cos(angle) * far, z + Math.sin(angle) * far]; };

export function create(ctx: RoundContext, settings: Settings): State {
  const { headset, people } = roundXrSeats(ctx.players), seats = people.length ? people : [headset];
  // One of the people seeks each turn, so the rest hide; computer mice fill up to the setting, and a house never has none.
  const hiding = people.length ? people.length - 1 : 0, bots = computerPlayers(Math.max(settings.hiders - hiding, hiding ? 0 : 1)), tune = tuned(settings.tune), seed = ctx.seed >>> 0 || 1;
  const cast = [...seats, ...bots].map(p => ({ id: p.id, name: p.name, color: p.color, bot: 'bot' in p, score: 0, connected: true, awayAt: 0 }));
  const config = { ...XR_TURN_DEFAULTS, turnMs: (settings.hide + settings.seconds) * 1000, recapMs: 9000, finaleMs: 9000, readyMs: 45000, settleMs: 600, graceMs: 2500, abandonMs: 90000 };
  const rotation = rotations.start(ctx, xrTurnOrder(seats.map(seat => seat.id), ctx.seed));
  const order = rotation.order.slice(0, settings.seekers || seats.length);
  offerXrTurn(rotation, order[0]);
  return {
    settings, tune, gaze: gazeOf(tune), rev: 1, roster: cast.map(({ id, name, color, bot }) => ({ id, name, color, bot })), config, seed, tour: seed % HOUSES.length, headset: headset.id, headsetOn: true, cast, rotation, turns: createXrTurns(order, ctx.nowMs), pose: null, scale: SCALE.start,
    house: houseFor(settings.house, 1, seed % HOUSES.length), stock: stock(1, 1, false), sub: 'wait', pokeAt: 0, crumbAt: 0, goldAt: 0, seekPoints: 0, clock: ctx.nowMs, pausedMs: 0, tickAt: 0, movedAt: 0, hiders: [], props: [], crumbs: [], dust: [], fx: [], fxCount: 0, ids: new Set(), complete: false,
    drill: null, drillAt: 0, popped: 0, shakes: 0, quakeAt: 0,
  };
}

function begin(s: State, now: number) {
  const wearer = xrWearer(s.turns), hiding = s.cast.filter(person => person.id !== wearer), h = s.house, floor = floorOf(h);
  Object.assign(s, { sub: 'hide', stock: stock(hiding.length, h.rooms.length, s.settings.rule === 'feast'), pokeAt: 0, goldAt: 0, seekPoints: 0, movedAt: now, fx: [], dust: [], drill: null, drillAt: now + 1500, popped: 0, shakes: 1, quakeAt: 0 }); s.ids.clear();
  s.hiders = hiding.map((person, slot) => {
    const door = (slot + s.turns.turn) % h.holes.length;
    const [x, z] = floor.starts[door][Math.floor(slot / h.holes.length)];
    return { person, slot, x, z, heading: openingHeading(h, x, z), speed: 0, kind: -1, spin: 0, id: freshId(s), carry: 0 as const, caught: false, exposedUntil: 0, heat: 0, seenAt: NEVER, watch: 0 as const, squeakAt: 0, points: 0, done: 0, trail: 0, scouted: 0, tried: false, quiet: 0, mind: person.bot ? newMind(() => random(s)) : null, auto: null, hauntAt: 0, riding: null, propsAt: NEVER };
  });
  // Three props in every room and more anywhere, each of a kind that belongs to its room.
  const spots = h.rooms.map((room, index) => shuffle(s, floor.props.filter(spot => spot[2] === index)).map(([x, z], i) => ({ x, z, kind: room.kinds[i % room.kinds.length] })));
  s.props = [...spots.flatMap(room => room.slice(0, 3)), ...shuffle(s, spots.flatMap(room => room.slice(3)))].slice(0, s.stock.props).map(({ x, z, kind }) => ({ id: freshId(s), kind, x, z, turn: random(s) * Math.PI * 2, haunted: false, seenAt: NEVER, by: null, rideUntil: 0, foolUntil: 0 }));
  s.crumbs = shuffle(s, floor.crumbs).slice(0, s.stock.crumbs).map(([x, z]) => ({ x, z, gold: false, seenAt: NEVER }));
}
function end(s: State, now: number, survived: boolean) {
  if (survived) for (const hider of s.hiders) if (!hider.caught) award(hider, RULES.points.survive);
  Object.assign(s, { sub: 'over', drill: null, quakeAt: 0 }); fx(s, now, 'over');
}
function follow(s: State, event: XrTurnEvent | null, now: number) {
  if (event === 'start') begin(s, now); else if (event === 'timeout' || event === 'abandon') end(s, now, event === 'timeout');
  else if (event === 'next') {
    offerXrTurn(s.rotation, xrWearer(s.turns)!);
    Object.assign(s, { sub: 'wait', hiders: [], props: [], crumbs: [], dust: [], drill: null, quakeAt: 0, house: houseFor(s.settings.house, s.turns.turn, s.tour) });
  }
  else if (event === 'done') s.complete = true;
}
/** Computer mice are quarry and company, not rivals: they earn nothing, so nobody is ever out-scored by one. */
const award = (hider: Hider, points: number) => { if (hider.person.bot || hider.auto && !hider.person.connected) return; hider.points += points; hider.person.score += points; };
const reward = (s: State, points: number) => { s.seekPoints += points; const person = seeker(s); if (person) person.score += points; };
const drop = (s: State, hider: Hider) => { if (hider.carry) { s.crumbs.push({ x: hider.x, z: hider.z, gold: hider.carry === 2, seenAt: NEVER }); hider.carry = 0; } };
const unmask = (s: State, hider: Hider) => { hider.kind = -1; hider.id = freshId(s); };
/** Spotted: the disguise and the crumb are gone and the mouse shows through furniture for a while. */
function expose(s: State, hider: Hider, now: number) {
  // A second rattle must not change the id mid-pinch, refresh the glow, or award the same find again.
  if (now < hider.exposedUntil) return;
  if (!hider.exposedUntil) reward(s, RULES.points.spot);
  drop(s, hider); unmask(s, hider);
  hider.heat = 0; hider.exposedUntil = now + RULES.exposedMs;
  fx(s, now, 'spot', hider.x, hider.z, { slot: hider.slot });
}
/** The real prop a ghost could move from where it floats. */
const hauntable = (s: State, hider: Hider, now: number) => s.props.filter(prop => now >= prop.rideUntil && Math.hypot(prop.x - hider.x, prop.z - hider.z) <= RULES.haunt).sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0];

/** A private practice lap. Never trigger a gadget, reveal a position or award points here. */
function practice(house: House, hider: Hider) {
  if (hider.mind || hider.auto || hider.quiet) return;
  if (padCount(hider.scouted) < 2) {
    const pad = house.gadgets.findIndex(g => Math.hypot(g.x - hider.x, g.z - hider.z) < RULES.reach);
    if (pad >= 0) hider.scouted |= 1 << pad;
  }
  if (hider.tried && padCount(hider.scouted) === 2) hider.quiet = RULES.quietMs;
}

function disguise(s: State, hider: Hider, on: boolean, now: number) {
  if (s.turns.phase !== 'live' || hider.caught) throw Error('Not now.');
  if (on === hider.kind >= 0) return;
  if (on && now < hider.exposedUntil) throw Error('You are spotted. Run!');
  if (on && tableOver(s.house.furniture, hider.x, hider.z) >= 0) throw Error('No room to disguise under here.');
  // Become the kind of the nearest prop in this room, so the disguise belongs where it stands.
  const here = roomAt(s.house, hider.x, hider.z), near = s.props.filter(prop => roomAt(s.house, prop.x, prop.z) === here).sort((a, b) => Math.hypot(a.x - hider.x, a.z - hider.z) - Math.hypot(b.x - hider.x, b.z - hider.z))[0];
  hider.kind = on ? near?.kind ?? s.house.rooms[here]?.kinds[0] ?? 0 : -1; hider.spin = random(s) * Math.PI * 2; hider.id = freshId(s);
  if (on && s.sub === 'hide' && !hider.mind && !hider.auto) { hider.tried = true; practice(s.house, hider); }
}
function squeak(s: State, hider: Hider, now: number) {
  if (s.turns.phase !== 'live' || s.sub !== 'hunt') throw Error('Squeak once the hunt is on.');
  if (now < hider.squeakAt) throw Error('Catch your breath first.');
  // The bolder the squeak, the more it pays: from cover, in sight, inside the gaze. A ghost's squeak pays nothing and sounds the same.
  const tier = hider.caught ? 0 : hider.watch === 3 ? 2 : hider.watch ? 1 : 0;
  hider.squeakAt = now + RULES.squeakMs; if (!hider.caught) award(hider, RULES.points.squeak[tier]);
  fx(s, now, 'squeak', ...blurred(s, hider.x, hider.z, RULES.blur), { tier });
}
/** A ghost takes hold of the nearest real prop and slides it about: to the seeker it is a disguised mouse on the move. */
function haunt(s: State, hider: Hider, now: number) {
  if (s.turns.phase !== 'live' || s.sub !== 'hunt' || !hider.caught) throw Error('Only a ghost can haunt, once the hunt is on.');
  if (now < hider.hauntAt) throw Error('Gather your strength first.');
  const prop = hauntable(s, hider, now); if (!prop) throw Error('Float up to a prop first.');
  Object.assign(prop, { by: hider, rideUntil: now + RULES.rideMs, foolUntil: now + RULES.fooledMs }); Object.assign(hider, { riding: prop, hauntAt: now + RULES.rideMs + RULES.hauntMs, x: prop.x, z: prop.z }); s.movedAt = now;
}
function shake(s: State, now: number) {
  if (s.turns.phase !== 'live' || s.sub !== 'hunt') throw Error('Shake the house once the hunt is on.');
  if (!s.shakes) throw Error('No shakes left.');
  if (s.quakeAt) throw Error('It is shaking already.');
  s.shakes--; s.quakeAt = now + RULES.quakeMs; fx(s, now, 'quake');
}
function poke(s: State, id: number, now: number) {
  if (s.turns.phase !== 'live' || s.sub === 'over') throw Error('Nothing to poke yet.');
  if (now < s.pokeAt) throw Error('Too quick.');
  if (s.sub === 'hide') {
    // The warm-up: pop the target on the dust sheet. Enough of them earn more Shakes for the hunt.
    if (!s.drill || id !== s.drill.id) throw Error('Nothing to poke yet.');
    if ((RULES.drill as readonly number[]).includes(++s.popped)) s.shakes++;
    fx(s, now, 'pop', s.drill.x, s.drill.z, { tier: s.popped }); s.drill = null; s.drillAt = s.pokeAt = now + RULES.drillMs; return;
  }
  const furniture = s.house.furniture;
  if (id >= RATTLE) {
    // Rattle a table, bed or bench: whoever is under it is spotted. An empty one costs a little time.
    const table = furniture[id - RATTLE]; if (!table || !low(table)) throw Error('That does not rattle.');
    const under = s.hiders.filter(hider => !hider.caught && tableOver(furniture, hider.x, hider.z) === id - RATTLE);
    s.pokeAt = now + RULES.pokeMs; fx(s, now, 'rattle', (table.x0 + table.x1) / 2, (table.z0 + table.z1) / 2, { kind: id - RATTLE, tier: under.length });
    if (under.length) for (const hider of under) expose(s, hider, now); else s.turns.endsAt -= RULES.rattleMs;
    return;
  }
  // Only what the seeker's screens were just shown can be poked: the pinch may land a moment after it slipped out of sight.
  const shown = (seenAt: number) => now - seenAt <= s.tune.grace;
  const hider = s.hiders.find(item => item.id === id && !item.caught && (shown(item.seenAt) || now < item.exposedUntil)), prop = s.props.find(item => item.id === id && shown(item.seenAt));
  if (!hider && !prop) throw Error('It slipped out of sight.');
  s.pokeAt = now + RULES.pokeMs;
  if (!hider) {
    s.turns.endsAt -= RULES.missMs; fx(s, now, 'miss', prop!.x, prop!.z, { kind: prop!.kind });
    // Fooled: a ghost had just been moving it.
    if (prop!.by && now < prop!.foolUntil) { award(prop!.by, RULES.points.fool); fx(s, now, 'fool', prop!.x, prop!.z, { slot: prop!.by.slot }); prop!.foolUntil = 0; }
    return;
  }
  fx(s, now, 'catch', hider.x, hider.z, { slot: hider.slot, kind: hider.kind }); reward(s, catchPoints(s.hiders.length));
  drop(s, hider); unmask(s, hider); Object.assign(hider, { caught: true, exposedUntil: 0, heat: 0, watch: 0, quiet: 0, hauntAt: now + 2500 });
  if (s.hiders.every(item => item.caught)) { reward(s, RULES.points.sweep); finishXrTurn(s.turns, now + s.pausedMs); end(s, now, false); }
}
export function act(s: State, playerId: string, action: Action, roomMs: number) {
  const now = playTime(s, roomMs);
  const wearer = xrWearer(s.turns), wearing = playerId === s.headset || playerId === wearer, hider = s.hiders.find(item => item.person.id === playerId);
  // Tuning is the wearer's, at any moment of the evening.
  if (action.t === 'tune') {
    if (!wearing) throw Error('Tuning is for whoever wears the glasses.');
    if (action.key === 'reset') s.tune = tuned(s.settings.tune); else s.tune[action.key] = snapTune(action.key, action.value);
    s.gaze = gazeOf(s.tune); s.rev++; return;
  }
  if (action.turn !== s.turns.turn) throw Error('That turn is over.');
  if (waiting(s)) throw Error('Paused. Put the glasses back on.');
  if (action.t === 'start') { if (!wearing || !s.pose?.worn || !startXrTurn(s.turns, roomMs, s.config)) throw Error('The glasses are not ready.'); begin(s, now); }
  else if (action.t === 'pass') {
    // Somebody does not want their turn. Theirs to say; anybody's once their phone is gone or the glasses have sat unworn a while.
    const person = s.cast.find(item => item.id === wearer);
    if (!wearing && person?.connected && roomMs - s.turns.phaseAt < PASS_MS) throw Error(`Give ${person.name} a moment: it is their turn to pass on.`);
    const event = skipXrTurn(s.turns, roomMs, id => here(s, id)); if (!event) throw Error('The turn has begun.');
    follow(s, event === 'next' ? 'next' : null, now); fx(s, now, 'skip');
  }
  else if (action.t === 'poke' || action.t === 'shake') { if (playerId !== s.headset) throw Error('Only the glasses can do that.'); if (action.t === 'poke') poke(s, action.id, now); else shake(s, now); }
  else if (!hider) throw Error('You are not hiding this turn.');
  else if (action.t === 'disguise') disguise(s, hider, action.on, now);
  else if (action.t === 'haunt') haunt(s, hider, now);
  else squeak(s, hider, now);
}
export function presence(s: State, playerId: string, connected: boolean, now: number) {
  if (playerId === s.headset) s.headsetOn = connected;
  const person = s.cast.find(item => item.id === playerId); if (person) Object.assign(person, { connected, awayAt: now });
}

export function tick(s: State, inputs: ReadonlyMap<string, Input>, dt: number, roomMs: number) {
  if (s.complete) return;
  const held = inputs.get(s.headset), h = s.house, floor = floorOf(h);
  // Freeze at the first missed sample. Even a short loss can span the last second of hiding.
  if (waiting(s)) {
    const elapsed = roomMs - s.clock;
    s.pausedMs += elapsed;
    if (s.turns.phase === 'live') s.turns.endsAt += elapsed;
    dt = 0;
  }
  s.clock = roomMs;
  const now = roomMs - s.pausedMs;
  s.pose = s.headsetOn && held && 'pose' in held ? held.pose : null; if (held && 'pose' in held) s.scale = held.scale;
  while (s.fx.length > 48 || s.fx.length && roomMs - s.fx[0].at > 5000) s.fx.shift();
  // The wearer starts a turn with Start (an action), never with a stray pinch, so the director sees no selects.
  for (const event of stepXrTurns(s.turns, roomMs, s.pose && { worn: s.pose.worn, selects: 0 }, s.config, id => here(s, id))) {
    // The grace period is already in endsAt. Do not credit it a second time on pause.
    if (event === 'pause') s.turns.remainingMs = s.turns.endsAt - roomMs;
    follow(s, event, now);
  }
  if (s.turns.phase !== 'live' || !s.pose?.worn) return;
  s.tickAt = now;
  if (s.sub === 'hide') {
    // The hide is the first part of the turn's own clock, which stops while the glasses are off: nothing shortens it.
    if (s.turns.endsAt - roomMs <= s.settings.seconds * 1000) { Object.assign(s, { sub: 'hunt', drill: null, goldAt: now + RULES.goldMs[0], crumbAt: now + s.stock.crumbMs }); fx(s, now, 'hunt'); }
    // The first target stands in the middle; the rest anywhere, so the wearer learns to slide the house to them.
    else if (!s.drill && now >= s.drillAt) { const far = s.popped ? 1 : .3; s.drill = { id: DRILL + s.popped, x: (random(s) * 2 - 1) * (HX - .35) * far, z: (random(s) * 2 - 1) * (HZ - .3) * far }; }
  }
  const hunt = s.sub === 'hunt', eye = hunt && s.pose?.worn ? s.pose.head : null, torch = s.settings.rule === 'torch';
  const sees = (x: number, z: number, tall: number) => !!eye && inSight(h, eye.p, x, z, tall) && (!torch || inTorch(eye, x, z));
  while (s.dust.length && (now - s.dust[0].at > RULES.dustMs || s.dust.length > 120)) s.dust.shift();
  for (const hider of s.hiders) {
    const person = hider.person, input = inputs.get(person.id);
    // A phone that has been gone a moment: the computer hides its mouse until it is back.
    hider.auto = !person.bot && !person.connected && roomMs - person.awayAt >= RULES.absentMs ? hider.auto ?? { ...newMind(() => random(s)), appetite: 0, squeakAt: Infinity } : null;
    // Put even a golden crumb back in play when the computer takes over.
    if (hider.auto && hider.carry) drop(s, hider);
    const mind = hider.mind ?? hider.auto; let stick = !mind && input && 'stick' in input && person.connected ? input.stick : ZERO;
    if (hider.caught) {
      const prop = hider.riding && now < hider.riding.rideUntil ? hider.riding : hider.riding = null;
      if (hider.mind) { const move = spook(hider.mind, { x: hider.x, z: hider.z, riding: !!prop, ready: hunt && now >= hider.hauntAt }, { now, props: s.props, random: () => random(s) }); stick = move; if (move.haunt) try { haunt(s, hider, now); } catch { /* Refused. */ } }
      if (prop) {
        const [x, z] = settle(h, prop.x + stick.x * SPEED.slide * dt, prop.z + stick.y * SPEED.slide * dt, true);
        if (standable(h, x, z, true, MOUSE - 1e-6) && (x !== prop.x || z !== prop.z)) { prop.x = hider.x = x; prop.z = hider.z = z; s.movedAt = now; }
      } else { hider.x = Math.max(.04 - HX, Math.min(HX - .04, hider.x + stick.x * SPEED.ghost * dt)); hider.z = Math.max(.04 - HZ, Math.min(HZ - .04, hider.z + stick.y * SPEED.ghost * dt)); }
      hider.speed = Math.hypot(stick.x, stick.y) * SPEED.ghost; if (hider.speed > .01) hider.heading = Math.atan2(stick.x, stick.y);
      continue;
    }
    if (mind) {
      const move = think(mind, { x: hider.x, z: hider.z, kind: hider.kind, carry: hider.carry > 0, exposed: now < hider.exposedUntil, watch: hider.watch, squeakReady: now >= hider.squeakAt, done: hider.done }, { now, hunt, house: h, hideLeft: s.turns.endsAt - roomMs - s.settings.seconds * 1000, quake: s.quakeAt ? s.quakeAt - now : 0, eye: eye?.p ?? null, crumbs: hunt ? s.crumbs : [], random: () => random(s) });
      stick = move;
      // A bot's wish the rules refuse is simply not granted.
      for (const wish of [() => disguise(s, hider, move.disguise, now), () => { if (move.squeak) squeak(s, hider, now); }]) try { wish(); } catch { /* Refused. */ }
    }
    const pace = (hider.kind >= 0 ? SPEED.slide : SPEED.run) * (hider.carry === 2 ? SPEED.gold : hider.carry ? SPEED.carry : 1); let [x, z] = settle(h, hider.x + stick.x * pace * dt, hider.z + stick.y * pace * dt, hider.kind >= 0);
    if (!standable(h, x, z, hider.kind >= 0, MOUSE - 1e-6)) { x = hider.x; z = hider.z; }
    const step = Math.hypot(x - hider.x, z - hider.z);
    hider.speed = dt ? step / dt : 0; if (hider.speed > .01) hider.heading = Math.atan2(x - hider.x, z - hider.z);
    // Leads the seeker can follow, both left only by a mouse that runs flat out: a door set swinging and a trail of dust. A tiptoe leaves neither.
    const running = hunt && dusty(hider), leavesTrail = running && !hider.quiet;
    if (running && hider.quiet) hider.quiet = Math.max(0, hider.quiet - dt * 1000);
    const door = leavesTrail ? doorCrossed(h, hider.x, hider.z, x, z) : -1;
    if (door >= 0 && !s.fx.some(item => item.t === 'door' && item.kind === door && roomMs - item.at < 1500)) fx(s, now, 'door', h.doors[door].x, h.doors[door].z, { kind: door });
    hider.trail = leavesTrail ? hider.trail + step : 0;
    // A crowd leaves a thinner trail each, or the floor would be nothing but dust.
    if (hider.trail >= RULES.dustGap * Math.max(1, s.hiders.length / 8)) { hider.trail = 0; s.dust.push({ x: hider.x, z: hider.z, at: now, seenAt: NEVER }); }
    hider.x = x; hider.z = z;
    if (!hunt) practice(h, hider);
    if (hider.carry) {
      const hole = h.holes.findIndex(item => Math.hypot(item.x - x, item.z - z) < RULES.drop);
      if (hole >= 0) { award(hider, hider.carry === 2 ? RULES.points.gold : RULES.points.crumb); if (hider.carry === 2) s.goldAt = now + RULES.goldMs[1]; if (hunt) fx(s, now, 'home', h.holes[hole].x, h.holes[hole].z, { kind: hole, tier: hider.carry }); hider.carry = 0; }
    }
    // Crumbs wait for the hunt: the hide is for hiding, not for scoring unseen.
    else if (hunt && !hider.auto) { const crumb = s.crumbs.findIndex(item => Math.hypot(item.x - x, item.z - z) < RULES.pick); if (crumb >= 0) hider.carry = s.crumbs.splice(crumb, 1)[0].gold ? 2 : 1; }
    // Mischief: step up to a room's gadget and it goes off, once a turn for each mouse. It pays, and everybody hears it.
    const gadget = hunt && !hider.auto ? h.gadgets.findIndex((item, i) => !(hider.done >> i & 1) && Math.hypot(item.x - x, item.z - z) < RULES.reach) : -1;
    if (gadget >= 0) { hider.done |= 1 << gadget; award(hider, RULES.points.gadget + (hider.done === (1 << h.gadgets.length) - 1 ? RULES.points.tour : 0)); fx(s, now, 'prank', h.gadgets[gadget].at[0], h.gadgets[gadget].at[2], { kind: gadget }); }
    const sight = sees(x, z, hider.kind >= 0 ? TALL.prop : TALL.mouse);
    if (sight) hider.seenAt = now;
    hider.watch = sight ? (1 + gazeLevel(eye!, x, z, s.gaze)) as 1 | 2 | 3 : 0;
    // Moving under the gaze heats up; holding still cools down. A full bar is a spotting.
    hider.heat = Math.max(0, Math.min(1, hider.heat + (hider.watch === 3 && hider.speed > .012 ? dt * 1000 / s.tune.stare : -dt / RULES.heatDown)));
    if (hider.heat >= 1 && now >= hider.exposedUntil) expose(s, hider, now);
  }
  // Props and crumbs after the mice, so a prop a ghost has just slid is tested where it now stands.
  for (const prop of s.props) if (sees(prop.x, prop.z, TALL.prop)) prop.seenAt = now;
  for (const item of [...s.crumbs, ...s.dust]) if (sees(item.x, item.z, TALL.dust)) item.seenAt = now;
  if (s.quakeAt && now >= s.quakeAt) {
    // The Shake lands: every mouse still on the move yelps and loses its disguise. The ones that froze in time are safe.
    const moving = s.hiders.filter(hider => !hider.caught && hider.speed > .012);
    for (const hider of moving) { if (hider.kind >= 0) unmask(s, hider); fx(s, now, 'yelp', ...blurred(s, hider.x, hider.z, RULES.yelp)); }
    s.quakeAt = 0; fx(s, now, 'quake', 0, 0, { tier: 1 + moving.length });
  }
  if (!hunt) return;
  const free = (gap: number) => shuffle(s, floor.crumbs).filter(([x, z]) => h.holes.every(hole => Math.hypot(hole.x - x, hole.z - z) >= gap) && ![...s.crumbs, ...s.hiders].some(item => Math.hypot(item.x - x, item.z - z) < .2))[0];
  if (now >= s.crumbAt) {
    const spot = s.crumbs.filter(crumb => !crumb.gold).length + s.hiders.filter(hider => hider.carry === 1).length < s.stock.crumbs && free(0);
    if (spot) s.crumbs.push({ x: spot[0], z: spot[1], gold: false, seenAt: NEVER }); s.crumbAt = now + s.stock.crumbMs;
  }
  if (s.goldAt && now >= s.goldAt) {
    // The golden crumb: far from any hole, and announced by its room to everybody, the seeker too.
    const spot = free(1) ?? free(0), at = spot ? roomAt(h, spot[0], spot[1]) : -1; s.goldAt = 0;
    if (spot && at >= 0) { s.crumbs.push({ x: spot[0], z: spot[1], gold: true, seenAt: NEVER }); fx(s, now, 'gold', (h.rooms[at].x0 + h.rooms[at].x1) / 2, (h.rooms[at].z0 + h.rooms[at].z1) / 2, { kind: at }); }
  }
}
/** A plain mouse running flat out leaves dust; a tiptoe or a sliding disguise does not. */
const dusty = (hider: Hider) => hider.kind < 0 && !hider.caught && hider.speed > SPEED.run * SPEED.dust * (hider.carry === 2 ? SPEED.gold : hider.carry ? SPEED.carry : 1);
const mm = (n: number) => Math.round(n * 1000);

/** The seeker's view: the TV and the glasses. Nothing here may place anything the head has no line of sight to. */
export function publicView(s: State, ctx: ViewContext): View {
  const now = playTime(s, ctx.nowMs), hunt = s.sub === 'hunt', over = s.sub === 'over', wearer = xrWearer(s.turns), shown = (item: { seenAt: number }) => s.turns.phase === 'live' && !waiting(s) && item.seenAt === s.tickAt, left = s.turns.phase === 'recap' ? s.turns.remainingMs : xrRemainingMs(s.turns, waiting(s) ? s.clock : ctx.nowMs, s.config);
  // A pretend prop and a real one are told apart by nothing here: not by id, not by order, not by a flag.
  const pretend = s.hiders.filter(hider => hider.kind >= 0 && !hider.caught && shown(hider)).map(hider => ({ id: hider.id, kind: hider.kind, x: hider.x, z: hider.z, turn: hider.spin }));
  const props = hunt ? [...s.props.filter(shown), ...pretend].sort((a, b) => a.id - b.id) : over ? s.props : [];
  const mice = over ? s.hiders : hunt ? s.hiders.filter(hider => hider.kind < 0 && !hider.caught && (shown(hider) || now < hider.exposedUntil)) : [];
  return {
    rev: s.rev, cast: s.roster, tune: TUNE_KEYS.map(key => s.tune[key]), house: s.house.index, rule: RULE_IDS.indexOf(s.settings.rule), turn: s.turns.turn, phase: waiting(s) ? 'paused' : s.turns.phase, sub: s.sub, wearer, headset: s.headset,
    next: xrNextWearer(s.turns, id => here(s, id)), nth: Math.min(s.turns.index + 1, s.turns.order.length), of: s.turns.order.length,
    seconds: s.settings.seconds, hides: s.settings.hide, left: Math.min(s.settings.seconds * 1000, left), hide: s.sub === 'hide' ? Math.max(0, left - s.settings.seconds * 1000) : 0,
    pose: s.pose ? packPose(s.pose) : null, scale: mm(s.scale), props: props.flatMap(prop => packProp({ ...prop, haunted: false })), mice: mice.flatMap(hider => mouse(hider, now)),
    crumbs: (over ? s.crumbs : hunt ? s.crumbs.filter(shown) : []).flatMap(crumb => [mm(crumb.x), mm(crumb.z), +crumb.gold]), dust: hunt ? s.dust.filter(shown).flatMap(puff => [mm(puff.x), mm(puff.z), Math.round((now - puff.at) / 100)]) : [],
    tally: s.cast.flatMap(person => { const hider = s.hiders.find(item => item.person === person); return packTally({ score: person.score, turn: person.id === wearer ? s.seekPoints : hider?.points ?? 0, role: person.id === wearer ? 'seek' : hider ? 'hide' : 'idle', caught: !!hider?.caught, slot: hider?.slot ?? -1 }); }),
    drill: s.sub === 'hide' && s.drill ? [s.drill.id, mm(s.drill.x), mm(s.drill.z)] : [], popped: s.popped, shakes: s.shakes, quake: s.quakeAt ? Math.max(1, s.quakeAt - now) : 0, fx: s.fx,
  };
}
const mouse = (hider: Hider, now: number, id = hider.id) => packMouse({ id, slot: hider.slot, x: hider.x, z: hider.z, heading: hider.heading, exposed: now < hider.exposedUntil, carry: hider.carry, caught: hider.caught, kind: hider.kind });
/** A phone's own view. A hider sees every mouse, prop and crumb; the wearer's phone is the seeker's device too and sees none. */
export function playerView(s: State, playerId: string, ctx: ViewContext): Own | null {
  if (playerId === s.headset) return null;
  const now = playTime(s, ctx.nowMs), hider = s.hiders.find(item => item.person.id === playerId), nothing = { me: null, mice: [], props: [], crumbs: [] };
  if (playerId === xrWearer(s.turns)) return { role: 'seek', ...nothing };
  if (!hider) return { role: s.cast.some(person => person.id === playerId) ? 'hide' : 'idle', ...nothing };
  // Props hardly ever move, and in a full house they are most of a snapshot: a phone is sent them once a second, and at once while a ghost is sliding one.
  const fresh = now - hider.propsAt >= 1000 || s.movedAt >= hider.propsAt; if (fresh) hider.propsAt = now;
  return {
    role: 'hide', mice: s.hiders.flatMap(item => mouse(item, now, 0)), crumbs: s.crumbs.flatMap(crumb => [mm(crumb.x), mm(crumb.z), +crumb.gold]), ...(fresh ? { props: s.props.flatMap(prop => packProp({ ...prop, id: 0, haunted: now < prop.rideUntil })) } : {}),
    me: {
      scouted: hider.scouted, tried: hider.tried, quiet: Math.ceil(hider.quiet),
      slot: hider.slot, kind: hider.kind, carry: hider.carry, caught: hider.caught, exposed: Math.max(0, hider.exposedUntil - now), watch: hider.watch, heat: Math.round(hider.heat * 100), squeak: Math.max(0, hider.squeakAt - now),
      table: tableOver(s.house.furniture, hider.x, hider.z) >= 0, points: hider.points, done: hider.done, dusty: s.sub === 'hunt' && !hider.quiet && dusty(hider), haunt: hider.caught ? hauntable(s, hider, now)?.kind ?? -1 : -1, rest: Math.max(0, hider.hauntAt - now), ride: hider.riding ? Math.max(0, hider.riding.rideUntil - now) : 0,
    },
  };
}
/** Results list people. Computer mice have no score and no row. */
export function outcome(s: State): Outcome {
  const people = s.cast.filter(person => !person.bot).sort((a, b) => b.score - a.score), best = people[0]?.score ?? 0;
  return { complete: s.complete, winners: s.complete ? people.filter(person => person.score === best).map(person => person.id) : [], rows: people.map(person => ({ playerId: person.id, score: person.score, rank: 1 + people.filter(other => other.score > person.score).length })) };
}
