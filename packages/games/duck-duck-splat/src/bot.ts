/** Computer chefs, so one person with glasses and a TV can play. Server only: they ask to throw through the same `request` as a phone. */
import { AMMO, type Kind } from './model';

export type Bot = { /** Aim scatter in metres: smaller is a better shot. */ scatter: number; /** Longest wait once loaded, ms. */ patience: number; /** Taps a second on the big one. */ taps: number; idleUntil: number; windUntil: number; lead: number; offset: [number, number]; tapAt: number };
/** Three temperaments: a careful shot, a hasty one and one who guesses where you will dodge. */
const STYLES: readonly [number, number, number][] = [[.1, 1500, 3.6], [.17, 450, 4.4], [.13, 1000, 3]];
export const newBot = (index: number): Bot => { const [scatter, patience, taps] = STYLES[((index % 3) + 3) % 3]; return { scatter, patience, taps, idleUntil: 0, windUntil: 0, lead: 0, offset: [0, 0], tapAt: 0 }; };
export type BotContext = { now: number; readyAt: number; kind: Kind; /** The wearer's head on this chef's aim window, and how fast it is moving there (m/s). */ head: [number, number]; velocity: [number, number]; /** Flight time of the loaded item, seconds. */ flight: number; random(): number };
const noise = (bot: Bot, random: () => number) => (random() + random() + random() - 1.5) * 2 * bot.scatter;
/** One step of ordinary throwing. `aim` shows the arm winding up (the wearer's tell); `fire` lets go. */
export function botStep(bot: Bot, ctx: BotContext): { aim?: [number, number]; fire?: [number, number] } {
  if (ctx.now < ctx.readyAt) { bot.windUntil = bot.idleUntil = 0; return {}; }
  if (!bot.windUntil) {
    bot.idleUntil ||= ctx.now + ctx.random() * bot.patience;
    if (ctx.now < bot.idleUntil) return {};
    const guess = ctx.random(), shape = AMMO[ctx.kind].shape;
    // Sometimes aim where a dodge would end up: to one side, or low for a duck. What must be ducked wants the head's height and
    // what must be leaned around its line; a ring is thrown off-centre, so a head that stands still is under the band.
    bot.offset = [noise(bot, ctx.random) + (shape === 'ring' ? (guess < .5 ? .3 : -.3) : shape !== 'stick' && guess < .12 ? .28 : shape !== 'stick' && guess < .24 ? -.28 : 0), noise(bot, ctx.random) + (shape === 'ball' && guess > .88 ? -.25 : 0)];
    bot.lead = ctx.random() * .7; bot.windUntil = ctx.now + 450 + ctx.random() * 650;
  }
  const aim: [number, number] = [ctx.head[0] + ctx.velocity[0] * ctx.flight * bot.lead + bot.offset[0], ctx.head[1] + ctx.velocity[1] * ctx.flight * bot.lead * .5 + bot.offset[1]];
  if (ctx.now < bot.windUntil) return { aim };
  bot.windUntil = bot.idleUntil = 0; return { fire: aim };
}
/** Holding an aim for a volley: straight at the head, with this bot's scatter, steady rather than re-rolled every step. */
export function botVolley(bot: Bot, head: [number, number], random: () => number): [number, number] {
  if (!bot.windUntil) { bot.offset = [noise(bot, random) * 1.4, noise(bot, random) * 1.4]; bot.windUntil = 1; }
  return [head[0] + bot.offset[0], head[1] + bot.offset[1]];
}
/** Taps on the big one since the last step. */
export function botTaps(bot: Bot, now: number, random: () => number): number {
  if (!bot.tapAt) { bot.tapAt = now + random() * 300; return 0; }
  let taps = 0; while (now >= bot.tapAt) { taps++; bot.tapAt += 1000 / bot.taps * (.7 + random() * .6); }
  return taps;
}
