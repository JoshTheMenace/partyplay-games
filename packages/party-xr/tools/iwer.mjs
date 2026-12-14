/** The same emulated device drives the session check and the in-game hand scenarios. Never shipped to a client. */
import { readFile } from 'node:fs/promises';

export const IWER_URL = 'https://cdn.jsdelivr.net/npm/iwer@2.9.2/build/iwer.min.js';
export async function xrInit(device = 'metaQuest3', oneHand = false, hand = 'right') {
  const bundle = process.env.IWER_BUNDLE;
  const runtime = bundle ? await readFile(bundle, 'utf8') : await (await fetch(IWER_URL)).text();
  if (!runtime.includes('XRDevice')) throw new Error(`Could not load the XR emulator from ${bundle || IWER_URL}.`);
  return `${runtime}\n;(() => {
    const device = new IWER.XRDevice(IWER[${JSON.stringify(device)}], { stereoEnabled: true });
    device.installRuntime({ forceInstall: true });
    device.position.set(0, 1.6, 0);
    device.primaryInputMode = 'hand';
    if (${oneHand}) {
      device.quaternion.set(0, 0, 0, 1);
      const hand = ${JSON.stringify(hand)};
      device.hands[hand === 'left' ? 'right' : 'left'].connected = false;
      device.hands[hand].position.set(hand === 'left' ? -.13 : .13, 1.32, -.33);
      device.hands[hand].quaternion.set(0, 0, 0, 1);
    }
    window.__xrDevice = device;
  })();`;
}
