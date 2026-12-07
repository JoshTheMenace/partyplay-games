/**
 * Thin Air's phone side for the platform's socket bots (scripts/qa/room-bots.ts): they guess while someone draws, laugh at
 * a wrong guess at the reveal and drop words in the hat. To fill a room around real glasses, from the platform root:
 *
 *   node --import tsx scripts/qa/room-bots.ts --port <port> --code <ROOM> --players 30 --hook packages/games/thin-air/tools/room-bots.ts
 *
 * A bot cannot see the drawing, so on its own it only ever guesses wrong: enough to watch the feed, the laugh vote and the
 * standings at size. A QA driver that reads the word off the glasses passes it in (`guessers({ word })`) and most bots
 * then get there, each at its own moment. A bot whose turn it is to wear does nothing: whoever holds the glasses draws.
 */
type Snapshot = { publicView: unknown; privateView: unknown };
type Bot = { index: number; playerId: string; snapshot: Snapshot | null; act(payload: unknown): Promise<{ accepted: boolean; reason?: string }> };
type Pub = { turn: number; phase: string; wearer: string | null; remainingMs: number; turnMs: number; hat?: number; wrong?: { n: number; by: number }[]; roster: { id: string }[] };
type Mine = { seat: string; points: number | null; authored: string | null; voted: number | null; hat: string[] };
const WRONG = ['a hat', 'spaghetti', 'the moon', 'angry toaster', 'a very tall dog', 'sad trombone', 'two snakes', 'upside down chair', 'my uncle', 'wifi', 'a haunted sock', 'soup', 'the letter q', 'bagpipes', 'lost balloon', 'a small volcano'];
const HAT = ['grandma on a skateboard', 'a cat stuck in a tree', 'the last slice of pizza', 'singing in the shower', 'a dog walking its owner', 'falling asleep in a meeting'];
/** A number in 0–1 that is always the same for one bot, one turn and one question. */
const chance = (bot: Bot, turn: number, salt: number) => { let n = Math.imul(bot.index * 7919 + turn * 104729 + salt * 1299709 + 12345, 2654435761) >>> 0; n ^= n >>> 15; n = Math.imul(n, 2246822519) >>> 0; return ((n ^ n >>> 13) >>> 0) % 10000 / 10000; };

export type Guessers = { /** The word being drawn, when the driver knows it. */ word?: () => string | null; /** Share of the room that gets it (default .7). */ solve?: number; /** Called with each action a bot sends and what the server said. */ sent?: (bot: Bot, action: { kind: string }, result: { accepted: boolean; reason?: string }, ms: number) => void };
export function guessers({ word = () => null, solve = .7, sent }: Guessers = {}) {
  const done = new Map<Bot, Set<string>>();
  return {
    snapshot(bot: Bot, snapshot: Snapshot) {
      const pub = snapshot.publicView as Pub, mine = snapshot.privateView as Mine | null; if (!pub || mine?.seat !== 'phone') return;
      const once = (key: string, action: { kind: string } & Record<string, unknown>) => { let set = done.get(bot); if (!set) done.set(bot, set = new Set()); if (set.has(key)) return; set.add(key); const at = Date.now(); void bot.act(action).then(result => sent?.(bot, action, result, Date.now() - at)); };
      const elapsed = pub.turnMs - pub.remainingMs, turn = pub.turn;
      if (pub.phase === 'live' && pub.wearer !== bot.playerId && !mine.authored && mine.points === null) {
        // One or two wrong guesses early, then (for most) the word, spread over the turn.
        if (elapsed > 2500 + chance(bot, turn, 1) * 14000) once(`w1:${turn}`, { kind: 'guess', turn, text: WRONG[Math.floor(chance(bot, turn, 2) * WRONG.length)] });
        if (chance(bot, turn, 3) < .5 && elapsed > 9000 + chance(bot, turn, 4) * 20000) once(`w2:${turn}`, { kind: 'guess', turn, text: WRONG[Math.floor(chance(bot, turn, 5) * WRONG.length)] });
        const answer = word(); if (answer && chance(bot, turn, 6) < solve && elapsed > 6000 + chance(bot, turn, 7) * 30000) once(`r:${turn}`, { kind: 'guess', turn, text: answer });
      } else if (pub.phase === 'recap' && mine.voted === null && pub.wrong?.length) {
        const me = pub.roster.findIndex(seat => seat.id === bot.playerId), others = pub.wrong.filter(item => item.by !== me);
        if (others.length && chance(bot, turn, 8) < .6) once(`l:${turn}`, { kind: 'laugh', turn, n: others[Math.floor(chance(bot, turn, 9) * others.length)].n });
      } else if ((pub.phase === 'handoff' || pub.phase === 'ready') && pub.hat !== undefined && !mine.hat.length && bot.index % 9 === 4) once(`h:${Math.floor(turn / 4)}`, { kind: 'hat', text: HAT[bot.index % HAT.length] });
    },
  };
}
export default guessers();
