/** Computer throwers, so one person with glasses and a TV can play. Server only: they throw through the same `launch` as a phone. */
export type Bot = { /** Aim scatter in metres: smaller is a better shot. */ scatter: number; /** Longest wait once loaded, ms. */ patience: number; idleUntil: number; windUntil: number; lead: number; offset: [number, number] };
/** Three temperaments: a careful shot, a hasty one and one who guesses where you will dodge. */
const STYLES: readonly [number, number][] = [[.1, 1600], [.17, 500], [.13, 1100]];
export const newBot = (index: number): Bot => { const [scatter, patience] = STYLES[((index % 3) + 3) % 3]; return { scatter, patience, idleUntil: 0, windUntil: 0, lead: 0, offset: [0, 0] }; };
export type BotContext = { now: number; readyAt: number; /** The wearer's head on this booth's aim window, and how fast it is moving there (m/s). */ head: [number, number]; velocity: [number, number]; /** Flight time of the loaded item, seconds. */ flight: number; random(): number };
/** One step. `pull` shows the slingshot stretching (the wearer's tell); `fire` lets go. */
export function botStep(bot: Bot, ctx: BotContext): { pull?: [number, number]; fire?: [number, number] } {
  if (ctx.now < ctx.readyAt) { bot.windUntil = bot.idleUntil = 0; return {}; }
  if (!bot.windUntil) {
    bot.idleUntil ||= ctx.now + ctx.random() * bot.patience;
    if (ctx.now < bot.idleUntil) return {};
    const noise = () => (ctx.random() + ctx.random() + ctx.random() - 1.5) * 2 * bot.scatter, guess = ctx.random();
    // Sometimes aim where a dodge would end up: to one side, or low for a duck.
    bot.offset = [noise() + (guess < .12 ? .28 : guess < .24 ? -.28 : 0), noise() + (guess > .88 ? -.25 : 0)];
    bot.lead = ctx.random() * .7; bot.windUntil = ctx.now + 500 + ctx.random() * 700;
  }
  const aim: [number, number] = [ctx.head[0] + ctx.velocity[0] * ctx.flight * bot.lead + bot.offset[0], ctx.head[1] + ctx.velocity[1] * ctx.flight * bot.lead * .5 + bot.offset[1]];
  if (ctx.now < bot.windUntil) return { pull: aim };
  bot.windUntil = bot.idleUntil = 0; return { fire: aim };
}
