/**
 * Seats in an XR game. The glasses join the room like a phone and take a player seat. That seat is a player: whoever
 * joined as the glasses wears them for the whole game, scores and is in the results. Everyone else is a phone seat and is
 * never offered the glasses. A seat says what it is with its lobby choice.
 * Pure: shared by server rules, the lobby and tests.
 */
import { MAX_ROOM_PLAYERS } from '../../party-contract/src/index';

export type XrSeat = { xr: 'phone' } | { xr: 'headset'; standIn: boolean };
type Seated = { id: string; lobbyChoice?: unknown };

/** `rules.parseLobbyChoice` for an XR game. A seat that never chose is a phone, so the standard Ready flow keeps working. */
export function parseXrSeat(raw: unknown): XrSeat {
  if (raw === undefined || raw === null) return { xr: 'phone' };
  const value = raw as { xr?: unknown; standIn?: unknown };
  if (typeof raw !== 'object' || Array.isArray(raw) || Object.keys(value).some(key => key !== 'xr' && key !== 'standIn')) throw new Error('Invalid seat choice.');
  if (value.xr === 'phone' && value.standIn === undefined) return { xr: 'phone' };
  if (value.xr === 'headset' && (value.standIn === undefined || typeof value.standIn === 'boolean')) return { xr: 'headset', standIn: value.standIn === true };
  throw new Error('Choose phone or glasses for this device.');
}
const seatOf = (player: { lobbyChoice?: unknown }): XrSeat => { try { return parseXrSeat(player.lobbyChoice); } catch { return { xr: 'phone' }; } };
/** Takes anything with a `lobbyChoice`: a roster player, a round player, or the seat passed to `sceneSeat`. */
export const isHeadsetSeat = (player: object) => seatOf(player).xr === 'headset';
export const isStandInSeat = (player: object) => { const seat = seatOf(player); return seat.xr === 'headset' && seat.standIn; };
/** The wearer's seat and the people on phones. `headset` is the first seat that claimed the glasses; `validateXrStart` rejects a second. */
export function splitXrSeats<P extends Seated>(players: readonly P[]): { headset: P | null; people: P[] } {
  return { headset: players.find(isHeadsetSeat) ?? null, people: players.filter(player => !isHeadsetSeat(player)) };
}
/** Keep the start instructions useful after a disconnect or when the room has no free device slots. */
export function headsetWait(players: (Seated & { name: string; connected: boolean; ready: boolean; standby?: true })[]) {
  const seat = players.find(isHeadsetSeat);
  const spare = players.find(player => player.standby && player.connected);
  if (!seat && spare && players.length < MAX_ROOM_PLAYERS) return `Choose the glasses seat on ${spare.name} or another device.`;
  if (!seat) return players.length >= MAX_ROOM_PLAYERS
    ? 'Room full. Choose the glasses seat on a joined device, or disconnect a phone and remove its seat here.'
    : 'Join on the glasses or a spare screen and choose the glasses seat.';
  if (!seat.connected) return `Reconnect ${seat.name} or remove that seat to switch glasses.`;
  return seat.ready ? '' : `Tap Ready on ${seat.name}’s glasses.`;
}

/**
 * The same split for `rules.create`, where a headset always exists: `validateStart` guarantees one in a real room, and the
 * platform's contract test (which creates rounds from bare players) gets the first seat as the wearer.
 */
export function roundXrSeats<P extends Seated>(players: readonly P[]): { headset: P; people: P[] } {
  const headset = players.find(isHeadsetSeat) ?? players[0];
  if (!headset) throw new Error('An XR round needs at least the headset seat.');
  return { headset, people: players.filter(player => player.id !== headset.id && !isHeadsetSeat(player)) };
}
/** `rules.validateStart` for an XR game: exactly one device is the glasses, and enough people hold phones. */
export function validateXrStart(players: readonly Seated[], options: { minPeople?: number; maxPeople?: number } = {}) {
  const headsets = players.filter(isHeadsetSeat).length, people = players.length - headsets;
  if (headsets === 0) throw new Error('No glasses yet. Open this room on the XR glasses, or on any spare device as a stand-in, and choose “This device is the glasses”.');
  if (headsets > 1) throw new Error('Two devices say they are the glasses. Switch one back to phone.');
  if (people < (options.minPeople ?? 0)) throw new Error(`This game needs at least ${options.minPeople} ${options.minPeople === 1 ? 'person' : 'people'} on phones besides the glasses.`);
  if (options.maxPeople !== undefined && people > options.maxPeople) throw new Error(`This game seats ${options.maxPeople} people on phones besides the glasses.`);
}

/** A computer-controlled phone player, so one person with glasses and a TV can try a game alone. Never a room seat. */
export type ComputerPlayer = { id: string; name: string; color: string; bot: true };
const BOTS: readonly [string, string][] = [['Bot Pip', '#56decd'], ['Bot Zap', '#ffa260'], ['Bot Nib', '#ff90ba'], ['Bot Fizz', '#97aeff'], ['Bot Moth', '#e2ef93'], ['Bot Dot', '#b58aff']];
/** `count` computer players with ids `bot-1`…; names and colours are fixed so tests and demos are stable. */
export const computerPlayers = (count: number): ComputerPlayer[] => BOTS.slice(0, Math.max(0, Math.min(BOTS.length, Math.floor(count)))).map(([name, color], index) => ({ id: `bot-${index + 1}`, name, color, bot: true as const }));
/** How many computer players to add so that `humans` reach `wanted`. */
export const computerFill = (humans: number, wanted: number) => Math.max(0, Math.min(BOTS.length, wanted - humans));
