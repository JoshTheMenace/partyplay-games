import { writeFile } from 'node:fs/promises';

/** Reuse the compositor's JPEG at each step of the recorder. A web page can paint twice
 * (DOM, then WebGL) or not at all. Never wait indefinitely for a still compositor. */
export function frameCamera(quality = 90) {
  const screens = new Map(), jpeg = { format: 'jpeg', quality };
  let direct = 0;
  return {
    get direct() { return direct; },
    add(page, cdp) {
      const state = { cdp, data: null, at: 0, stamp: 0, wake: null };
      screens.set(page, state);
      cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
        state.data = data;
        state.at = (metadata?.timestamp ?? 0) * 1000;
        state.stamp++;
        state.wake?.();
      });
    },
    start: () => Promise.all([...screens.values()].map(({ cdp }) => cdp.send('Page.startScreencast', { ...jpeg, everyNthFrame: 1 }))),
    stop: () => Promise.all([...screens.values()].map(({ cdp }) => cdp.send('Page.stopScreencast').catch(() => {}))),
    async capture(page, file, drewAt = 0) {
      const state = screens.get(page);
      const next = ms => new Promise(resolve => {
        state.wake = () => { clearTimeout(timer); state.wake = null; resolve(); };
        const timer = setTimeout(state.wake, ms);
      });
      const deadline = Date.now() + 550;
      while (state.at < drewAt && Date.now() < deadline) await next(deadline - Date.now());
      for (let seen = -1; seen !== state.stamp && Date.now() < deadline;) {
        seen = state.stamp;
        await next(drewAt ? 55 : 35);
      }
      if (!state.data || state.at < drewAt) {
        state.data = (await state.cdp.send('Page.captureScreenshot', { ...jpeg, optimizeForSpeed: true })).data;
        direct++;
      }
      await writeFile(file, Buffer.from(state.data, 'base64'));
    },
  };
}
