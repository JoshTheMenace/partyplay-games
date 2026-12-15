/**
 * Wall Gremlins' phone side for the platform's socket bots (scripts/qa/room-bots.ts). A bot that holds its gremlin's paw
 * plays the way a computer gremlin does (src/bot.ts), through the same actions a phone sends; a bot in a pack without the
 * paw winds the spring and rattles now and then. Every bot is a phone, so none of them ever wears: whoever joined as the
 * glasses plays every turn. To fill a room around real glasses, from the platform root:
 *
 *   node --import tsx scripts/qa/room-bots.ts --port <port> --code <ROOM> --players 30 --hook packages/games/wall-gremlins/tools/room-bots.ts
 */
import { think } from '../src/bot';
import { houseOf } from '../src/houses/index';
import type { Action, View } from '../src/model';

type Bot = { index: number; playerId: string; act(payload: unknown): Promise<{ accepted: boolean; reason?: string }> };
export type Crowd = { /** Called with each action a bot sends and what the server said. */ sent?: (bot: Bot, action: Action, result: { accepted: boolean; reason?: string }) => void; /** False holds every bot still (a QA driver that wants the house to itself). */ busy?: () => boolean };
export function gremlins({ sent, busy = () => true }: Crowd = {}) {
  const minds = new Map<Bot, { turn: number; at: number; seed: number }>();
  return {
    snapshot(bot: Bot, snapshot: { publicView: unknown }) {
      const view = snapshot.publicView as View | null, seat = view?.people.find(person => person.id === bot.playerId), me = seat && view!.gremlins[seat.pack];
      if (!view || !me || view.turn.phase !== 'live' || view.openAt || !busy()) return;
      // The game's own clock, from the turn's: a stepped room moves it only when its driver does.
      const elapsed = view.turn.totalMs - view.turn.remainingMs, now = view.turn.phaseAt + elapsed;
      let mind = minds.get(bot); if (!mind || mind.turn !== view.turn.id) minds.set(bot, mind = { turn: view.turn.id, at: elapsed + 1500 + bot.index % 7 * 400, seed: bot.index * 7919 + view.turn.id * 104729 + 1 });
      if (elapsed < mind.at) return;
      const random = () => { mind!.seed = Math.imul(mind!.seed, 1664525) + 1013904223 >>> 0; return mind!.seed / 4294967296; }, send = (action: Action) => void bot.act(action).then(result => sent?.(bot, action, result));
      if (me.paw !== bot.playerId) { mind.at = elapsed + 450 + random() * 500; send(random() < .04 && now >= Math.max(me.rattleReadyAt, me.arriveAt, me.dazedUntil) ? { k: 'play', turn: view.turn.id, kind: 'rattle' } : { k: 'wind', turn: view.turn.id }); return; }
      mind.at = elapsed + 2500 + random() * 3000;
      if (now < me.dazedUntil || now < me.arriveAt) return;
      const house = houseOf(view.turn.house), energy = me.energy / 10;
      const idea = think({ house, vent: me.vent, energy, wearer: view.wearer.node, cogs: view.cogs, machines: view.machines, traps: view.traps, own: view.traps.filter(trap => trap.by === me.id).length, scares: !view.turn.gentle, darkReady: now >= view.darkReadyAt, leverReady: () => true, bugReady: !view.bugs.some(bug => bug.by === me.id), pounceReady: !view.sprung, snatchReady: view.wearer.cogs > 0 && !view.grab, stuck: now < view.wearer.gooUntil || now < view.wearer.tiedUntil, random });
      if (idea?.k === 'go') send({ k: 'go', turn: view.turn.id, vent: idea.vent }); else if (idea) send({ ...idea, turn: view.turn.id } as Action);
    },
  };
}
export default gremlins();
