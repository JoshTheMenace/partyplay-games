/** Local browser QA only. Keep sizes and elapsed times, never message bodies, room codes or player names. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const runs = new WeakMap();
const round = value => Math.round(value * 10) / 10;
const stats = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = p => round(sorted[Math.ceil(sorted.length * p) - 1]);
  return { n: sorted.length, median: at(.5), p95: at(.95), max: at(1) };
};

/** Counts one synchronous WebGL submission, including a mirror's inset and any overlays.
 * The gaps can be deliberately stepped by a scenario. They do not predict headset FPS. */
function observeDraws() {
  let calls = 0, triangles = 0, start = 0, previous = 0;
  let samples = [], idle;
  function flush() {
    clearTimeout(idle);
    if (samples.length) console.debug('party-xr-draws ' + JSON.stringify(samples));
    samples = [];
  }
  addEventListener('pagehide', flush);
  const finish = () => {
    samples.push([calls, Math.round(triangles), previous ? Math.round(start - previous) : 0]);
    previous = start;
    calls = triangles = 0;
    if (samples.length === 1) idle = setTimeout(flush, 1500);
    if (samples.length >= 24) flush();
  };
  for (const gl of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!gl) continue;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = gl.prototype[name];
      if (!original) continue;
      const index = name.startsWith('drawArrays') ? 2 : 1, instanced = name.endsWith('Instanced');
      gl.prototype[name] = function (...args) {
        if (!calls++) { start = performance.now(); queueMicrotask(finish); }
        if (args[0] === 4) triangles += args[index] / 3 * (instanced ? args.at(-1) : 1);
        return original.apply(this, args);
      };
    }
  }
}

export async function collectRoomStats(page, folder, screen) {
  const browser = page.context().browser();
  if (!runs.has(browser)) {
    const reports = [];
    runs.set(browser, reports);
    browser.once('disconnected', () => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(resolve(folder, 'browser-stats.json'), JSON.stringify(reports.map(read => read()), null, 2));
    });
  }
  const draws = [], bytes = [], ack = [], load = [], pending = new Map(), intervals = [];
  let preparing, last;
  page.on('console', message => {
    if (message.type() === 'debug' && message.text().startsWith('party-xr-draws ')) draws.push(...JSON.parse(message.text().slice(15)));
  });
  await page.addInitScript(observeDraws);
  page.on('websocket', socket => {
    const read = ({ payload }) => {
      if (typeof payload !== 'string' || payload[0] !== '{') return;
      const { type, actionId, serverTime } = JSON.parse(payload);
      if (type === 'round.prepare') { preparing = performance.now(); last = undefined; }
      if (type === 'round.ready' && preparing !== undefined) { load.push(performance.now() - preparing); preparing = undefined; }
      if (type === 'game.action') pending.set(actionId, performance.now());
      if (type === 'action.ack' && pending.has(actionId)) { ack.push(performance.now() - pending.get(actionId)); pending.delete(actionId); }
      if (type === 'game.snapshot') {
        bytes.push(Buffer.byteLength(payload));
        if (last !== undefined && serverTime > last) intervals.push(serverTime - last);
        last = serverTime;
      }
    };
    socket.on('framereceived', read);
    socket.on('framesent', read);
  });
  runs.get(browser).push(() => ({
    ...screen, prepareToReadyRealMs: stats(load), ackRealMs: stats(ack), unanswered: pending.size,
    snapshotBytes: stats(bytes), snapshotGameMs: stats(intervals),
    drawCalls: stats(draws.map(d => d[0])), triangles: stats(draws.map(d => d[1])), drawGapPageMs: stats(draws.map(d => d[2]).filter(Boolean)),
  }));
}
