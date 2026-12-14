/**
 * Turn director for a whole evening inside one platform round. One person at a time wears the glasses: the director
 * names them, waits until the device is really on a head, lets them start with a select, runs the clock, pauses it when
 * the headset drops, shows a recap, and moves to the next person until a finale. Pure state plus a step function, so a
 * game keeps it inside its state and tests drive it with a fake clock. The game owns everything else about a turn.
 */
export type XrTurnPhase = 'handoff' | 'ready' | 'live' | 'paused' | 'recap' | 'finale' | 'done';
export type XrTurnConfig = {
  /** Play time of one turn. */
  turnMs: number;
  /** How long a finished turn's result stays up before the next handoff. */
  recapMs: number;
  /** How long the final standings stay up before the platform round completes. */
  finaleMs: number;
  /** A worn headset auto-starts after this long in `ready`; 0 waits for the wearer's select for ever. */
  readyMs: number;
  /** The headset must be worn this long before `ready`, and again before a paused turn resumes. */
  settleMs: number;
  /** A turn tolerates this long without the headset before it pauses (a Wi-Fi blip, a blink of tracking). */
  graceMs: number;
  /** A paused turn is forfeited after this long, so a dead headset cannot hold the room for ever. */
  abandonMs: number;
};
export const XR_TURN_DEFAULTS: XrTurnConfig = { turnMs: 150000, recapMs: 9000, finaleMs: 25000, readyMs: 30000, settleMs: 800, graceMs: 2000, abandonMs: 120000 };
export type XrTurns = {
  /** Who wears the glasses, in order. Person ids; a solo game lists the headset seat itself. */
  order: string[];
  index: number;
  /** Game-owned turn id carried by every action, unique within the round even after a rematch. */
  turn: number;
  phase: XrTurnPhase;
  phaseAt: number;
  /** Deadline of a live turn. */
  endsAt: number;
  /** Time left, frozen while paused. */
  remainingMs: number;
  wornSince: number | null;
  lostSince: number | null;
  /** Select counter seen when `ready` began; a different value is the wearer's go. */
  selects: number | null;
};
export type XrTurnEvent = 'ready' | 'start' | 'pause' | 'resume' | 'timeout' | 'abandon' | 'next' | 'finale' | 'done';
/** What the director needs from the headset each tick: `null` while its seat is disconnected or silent. */
export type XrPresence = { worn: boolean; selects: number } | null;

/** Wearing order: a seeded shuffle of the people, repeated `laps` times. An empty room (solo) passes the headset seat's id. */
export function xrTurnOrder(people: readonly string[], seed: number, laps = 1): string[] {
  const order = [...people]; let state = seed >>> 0 || 1;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return Array.from({ length: Math.max(1, Math.floor(laps)) }, () => order).flat();
}
export function createXrTurns(order: readonly string[], nowMs: number, firstTurn = 1): XrTurns {
  if (!order.length) throw new Error('A turn order needs at least one wearer.');
  return { order: [...order], index: 0, turn: firstTurn, phase: 'handoff', phaseAt: nowMs, endsAt: 0, remainingMs: 0, wornSince: null, lostSince: null, selects: null };
}
export const xrWearer = (turns: XrTurns): string | null => turns.phase === 'finale' || turns.phase === 'done' ? null : turns.order[turns.index] ?? null;
/** Time left in the current turn: the full turn before it starts, frozen while paused, zero once over. */
export function xrRemainingMs(turns: XrTurns, nowMs: number, config: XrTurnConfig): number {
  return turns.phase === 'live' ? Math.max(0, turns.endsAt - nowMs) : turns.phase === 'paused' ? turns.remainingMs : turns.phase === 'handoff' || turns.phase === 'ready' ? config.turnMs : 0;
}
const enter = (turns: XrTurns, phase: XrTurnPhase, nowMs: number) => { turns.phase = phase; turns.phaseAt = nowMs; turns.wornSince = turns.lostSince = null; };
/** The game ends a turn early (the wearer won or lost). No-op outside a running turn. */
export function finishXrTurn(turns: XrTurns, nowMs: number) {
  if (turns.phase !== 'live' && turns.phase !== 'paused') return false;
  turns.remainingMs = xrRemainingMs(turns, nowMs, XR_TURN_DEFAULTS); enter(turns, 'recap', nowMs); return true;
}
/** Start a `ready` turn without the wearer's select: the wearer's own phone can do it if a pinch is not being recognised. */
export function startXrTurn(turns: XrTurns, nowMs: number, config: XrTurnConfig = XR_TURN_DEFAULTS) {
  if (turns.phase !== 'ready') return false;
  enter(turns, 'live', nowMs); turns.endsAt = nowMs + config.turnMs; return true;
}
/** Skip missing phones when another wearer is waiting. Otherwise give the next phone time to rejoin. */
function nextIndex(turns: XrTurns, present: (id: string) => boolean) {
  for (let i = turns.index + 1; i < turns.order.length; i++) if (present(turns.order[i])) return i;
  return turns.index + 1;
}
/** Announce the same next wearer the director will choose if nobody joins or leaves before the handoff. */
export function xrNextWearer(turns: XrTurns, present: (id: string) => boolean = () => true): string | null {
  return turns.phase === 'finale' || turns.phase === 'done' ? null : turns.order[nextIndex(turns, present)] ?? null;
}
/**
 * Somebody does not want the glasses: move on from `handoff` or `ready` to the next person with no recap. Returns `'next'`,
 * or `'finale'` when they were the last, or null outside those phases. Handle the result as you handle the step's events.
 */
export function skipXrTurn(turns: XrTurns, nowMs: number, present: (id: string) => boolean = () => true): 'next' | 'finale' | null {
  if (turns.phase !== 'handoff' && turns.phase !== 'ready') return null;
  turns.index = nextIndex(turns, present);
  if (turns.index >= turns.order.length) { enter(turns, 'finale', nowMs); return 'finale'; }
  turns.turn++; enter(turns, 'handoff', nowMs); return 'next';
}
/** Start another evening inside the same round, so the wearer never leaves XR. Turn ids keep counting up. */
export function restartXrTurns(turns: XrTurns, order: readonly string[], nowMs: number) { Object.assign(turns, createXrTurns(order, nowMs, turns.turn + 1)); }
/**
 * Advance the director. Call once per `rules.tick` with the headset's presence. Returns what happened, in order; the game
 * reacts (build the next level on `next`, start its own clocks on `start`, complete its outcome on `done`).
 * `present` lets the director skip people whose phones are gone when it picks the next wearer.
 */
export function stepXrTurns(turns: XrTurns, nowMs: number, headset: XrPresence, config: XrTurnConfig = XR_TURN_DEFAULTS, present: (id: string) => boolean = () => true): XrTurnEvent[] {
  const events: XrTurnEvent[] = [], worn = !!headset?.worn;
  const held = (since: 'wornSince' | 'lostSince', active: boolean, ms: number) => { if (!active) { turns[since] = null; return false; } turns[since] ??= nowMs; return nowMs - turns[since]! >= ms; };
  switch (turns.phase) {
    case 'handoff':
      if (held('wornSince', worn, config.settleMs)) { enter(turns, 'ready', nowMs); turns.selects = headset!.selects; events.push('ready'); }
      break;
    case 'ready':
      if (held('lostSince', !worn, config.graceMs)) { enter(turns, 'handoff', nowMs); break; }
      if (worn && headset!.selects !== turns.selects || config.readyMs > 0 && worn && nowMs - turns.phaseAt >= config.readyMs) { enter(turns, 'live', nowMs); turns.endsAt = nowMs + config.turnMs; events.push('start'); }
      break;
    case 'live':
      if (nowMs >= turns.endsAt) { turns.remainingMs = 0; enter(turns, 'recap', nowMs); events.push('timeout'); break; }
      // The clock is credited back to the moment the headset went quiet.
      if (held('lostSince', !worn, config.graceMs)) { turns.remainingMs = Math.max(0, turns.endsAt - turns.lostSince!); enter(turns, 'paused', nowMs); events.push('pause'); }
      break;
    case 'paused':
      if (held('wornSince', worn, config.settleMs)) { const left = turns.remainingMs; enter(turns, 'live', nowMs); turns.endsAt = nowMs + left; events.push('resume'); }
      else if (nowMs - turns.phaseAt >= config.abandonMs) { enter(turns, 'recap', nowMs); events.push('abandon'); }
      break;
    case 'recap':
      if (nowMs - turns.phaseAt < config.recapMs) break;
      turns.index = nextIndex(turns, present);
      if (turns.index >= turns.order.length) { enter(turns, 'finale', nowMs); events.push('finale'); }
      else { turns.turn++; enter(turns, 'handoff', nowMs); events.push('next'); }
      break;
    case 'finale':
      if (nowMs - turns.phaseAt >= config.finaleMs) { enter(turns, 'done', nowMs); events.push('done'); }
      break;
  }
  return events;
}
