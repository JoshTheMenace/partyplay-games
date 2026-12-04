/**
 * The phones at the four sizes the platform asks for, in a real room on the stepped stage (see stage.mjs). Before the clock
 * starts, the card on each phone must not spill sideways. Then the turn goes live and the gremlin's phone is resized through
 * each size, measured (nothing off the screen, every button big enough for a thumb, no word broken in two) and photographed,
 * first with the plan and then steering a clatterbug.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node --import tsx packages/games/wall-gremlins/tools/qa-layout.mjs \
 *     [--build wall-gremlins] [--port 4415] [--out output/xr-prototypes/wall-gremlins/qa-layout] [--css try.css]
 *
 * --css swaps the game's two small-phone media blocks for a stylesheet of yours, to try a layout before building it.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { NODES, VENTS } from '../src/house.ts';
import { readHouse, readView, runTo } from './driver.mjs';
import { openStage } from './stage.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string', default: 'wall-gremlins' }, port: { type: 'string', default: '4415' }, out: { type: 'string', default: 'output/xr-prototypes/wall-gremlins/qa-layout' }, css: { type: 'string' } } });
const SIZES = [[320, 568], [667, 375], [844, 390], [390, 844]], out = resolve(args.out), css = args.css && readFileSync(args.css, 'utf8');
const measure = page => page.evaluate(() => {
  const box = item => item.getBoundingClientRect(), all = selector => [...document.querySelectorAll(selector)], size = selector => all(selector).map(item => [Math.round(box(item).width), Math.round(box(item).height)])[0] ?? null;
  // A word is broken when its letters sit on more than one line.
  const broken = label => { const range = document.createRange(); let at = 0; return label.textContent.split(' ').some(word => { range.setStart(label.firstChild, at); range.setEnd(label.firstChild, at + word.length); at += word.length + 1; return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size > 1; }); };
  return {
    off: all('.wg-board header, .wg-vent, .wg-phone-plan, .kp-steer-pad, .wg-drive b, .wg-meter, .wg-token, .wg-pull, .wg-toast').filter(item => box(item).bottom > innerHeight + .5 || box(item).right > innerWidth + .5 || box(item).left < -.5 || !box(item).width).map(item => `${item.className || item.tagName} ${item.textContent.slice(0, 16)}`.trim()),
    small: all('.wg-token, .wg-pull').filter(item => box(item).height < 43.5 || box(item).width < 43.5).map(item => item.textContent), broken: all('.wg-token b, .wg-pull b').filter(broken).map(item => item.textContent),
    vent: size('.wg-vent'), plan: size('.wg-phone-plan'), pad: size('.kp-steer-pad'), buttons: all('.wg-token, .wg-pull').length,
  };
});
const ctx = await openStage({ build: args.build, port: args.port, people: ['Sam', 'Bo'] });
let failed = 0;
try {
  const { tv, phones } = ctx, wait = (label, test, seconds = 60) => ctx.skip(seconds, { ms: 200, every: 1, test: async () => { const view = await readView(tv); return view && test(view) && view; } }).then(view => view ?? Promise.reject(new Error(`Timed out waiting for ${label}`)));
  await ctx.tap(tv, 'Start game'); let game = await wait('a turn to be ready', view => view.turn.phase === 'ready'); const page = phones.find(phone => phone.name !== game.turn.wearerName).page;
  // Before the clock starts each phone shows a card. It may scroll, but not sideways, and its buttons must be thumb sized.
  for (const [width, height] of SIZES) for (const phone of phones) {
    await phone.page.setViewportSize({ width, height }); await ctx.skip(.3, { every: 1 }); const role = phone.page === page ? 'waiting' : 'wearer', seen = await phone.page.evaluate(() => ({ wide: document.documentElement.scrollWidth, small: [...document.querySelectorAll('.wg-phone button')].filter(item => item.getBoundingClientRect().height < 43.5).map(item => item.textContent), text: document.querySelector('.wg-phone h1')?.textContent ?? null })), ok = seen.wide <= width + 1 && !seen.small.length && !!seen.text;
    await ctx.snap(phone.page, `${out}/${role}-${width}x${height}.png`); console.log(ok ? 'ok:' : 'FAILED:', role, `${width}x${height}`, JSON.stringify(seen)); failed += !ok;
  }
  await ctx.standIn('tap'); game = await wait('the turn to go live', view => view.turn.phase === 'live', 10); await ctx.skip(1, { every: 1 });
  if (css) await page.evaluate(text => { for (const sheet of document.styleSheets) for (let i = sheet.cssRules.length - 1; i >= 0; i--) { const rule = sheet.cssRules[i]; if (rule instanceof CSSMediaRule && /max-height: (700|520)px/.test(rule.conditionText) && rule.cssText.includes('.wg-')) sheet.deleteRule(i); } document.head.append(Object.assign(document.createElement('style'), { textContent: text })); }, css);
  for (const mode of ['plan', 'drive']) {
    if (mode === 'drive') {
      // A clatterbug has to be wound up well away from the wearer: run to the vent furthest from them first.
      const far = VENTS.map((vent, index) => [Math.hypot(NODES[vent.node].x - NODES[game.wearer.node].x, NODES[vent.node].z - NODES[game.wearer.node].z), index]).sort((a, b) => b[0] - a[0])[0][1];
      await page.setViewportSize({ width: 390, height: 844 }); await ctx.skip(.4, { every: 1 }); await runTo(page, await readHouse(tv), far); await ctx.skip(8, { every: 2 }); await ctx.tap(page, { selector: '.wg-pull[data-kind=bug]' }); await ctx.skip(.6, { every: 1 });
    }
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height }); await ctx.skip(.8, { every: 1 }); const seen = await measure(page), ok = !seen.off.length && !seen.small.length && !seen.broken.length && seen.buttons >= 5 && !!(mode === 'drive' ? seen.pad : seen.plan);
      // A canvas is cleared when the browser gets round to a resize, which can be after the last stepped frame: one photograph flushes that, a step redraws.
      const file = `${out}/${mode}-${width}x${height}.png`; await ctx.snap(page, file); await ctx.skip(.2, { every: 1 }); await ctx.snap(page, file); console.log(ok ? 'ok:' : 'FAILED:', mode, `${width}x${height}`, JSON.stringify(seen)); failed += !ok;
    }
  }
  const errors = ctx.errors(); failed += Object.keys(errors).length;
  console.log(failed ? 'NOT PASSED' : `PASSED: ${SIZES.length * 4} layouts`, JSON.stringify(errors));
} finally { await ctx.close(); }
process.exit(failed ? 1 : 0);
