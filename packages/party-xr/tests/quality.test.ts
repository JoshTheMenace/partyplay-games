import assert from 'node:assert/strict';
import test from 'node:test';
import { setXrQuality, xrQuality } from '../src/quality';

test('XR graphics inherit the screen default, persist separately and tolerate unavailable storage', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map<string, string>([['party.sceneQuality', 'low']]);
  const storage = { getItem: (key: string) => data.get(key), setItem: (key: string, value: string) => data.set(key, value) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else Reflect.deleteProperty(globalThis, 'localStorage'); });
  assert.equal(xrQuality(), 'low');
  setXrQuality('balanced'); assert.equal(xrQuality(), 'balanced');
  assert.equal(data.get('party.sceneQuality'), 'low');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('Disabled'); } });
  assert.equal(xrQuality(), 'balanced');
  setXrQuality('low'); assert.equal(xrQuality(), 'low');
});
