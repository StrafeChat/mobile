/**
 * The web's speaking detector (web/src/lib/voice/speaking.ts), which the app runs as is: the
 * phone reads levels from react-native-webrtc's getStats, so that path is tested here too.
 */
import { describe, expect, test } from '@jest/globals';
import {
  SPEAKING_HOLD_MS,
  SPEAKING_LEVEL,
  createSpeakingDetector,
  ownLevel,
  receiverLevel,
  rmsLevel,
} from '@web/lib/voice/speaking';

const LOUD = SPEAKING_LEVEL * 2;
const QUIET = SPEAKING_LEVEL / 4;

describe('createSpeakingDetector', () => {
  test('lights at once, holds through a pause, then lets go', () => {
    const d = createSpeakingDetector();
    expect([...d.update(new Map([['a', LOUD]]), 0)]).toEqual(['a']);
    expect([...d.update(new Map([['a', QUIET]]), SPEAKING_HOLD_MS - 1)]).toEqual(['a']);
    expect([...d.update(new Map([['a', QUIET]]), SPEAKING_HOLD_MS + 1)]).toEqual([]);
  });

  test('someone who left drops at once, even inside the hold', () => {
    const d = createSpeakingDetector();
    d.update(new Map([['a', LOUD], ['b', LOUD]]), 0);
    expect([...d.update(new Map([['b', LOUD]]), 10)]).toEqual(['b']);
  });

  test('quiet never lights', () => {
    const d = createSpeakingDetector();
    expect(d.update(new Map([['a', QUIET]]), 0).size).toBe(0);
  });
});

describe('levels', () => {
  test("react-native-webrtc's stats report: the inbound audio level", async () => {
    const report = new Map<string, Record<string, unknown>>([
      ['v', { type: 'inbound-rtp', kind: 'video', audioLevel: 0.9 }],
      ['a', { type: 'inbound-rtp', kind: 'audio', audioLevel: 0.2 }],
      ['t', { type: 'transport' }],
    ]);
    await expect(receiverLevel({ getStats: async () => report })).resolves.toBe(0.2);
  });

  test('a stats report as a plain object, or a failing one', async () => {
    await expect(receiverLevel({ getStats: async () => ({ x: { type: 'inbound-rtp', kind: 'audio', audioLevel: 0.05 } }) })).resolves.toBe(0.05);
    await expect(receiverLevel({ getStats: async () => Promise.reject(new Error('gone')) })).resolves.toBe(0);
    await expect(receiverLevel(undefined)).resolves.toBe(0);
  });

  test('sync sources without a level fall through to the stats', async () => {
    const receiver = {
      getSynchronizationSources: () => [{ timestamp: Date.now() }],
      getStats: async () => new Map([['a', { type: 'inbound-rtp', kind: 'audio', audioLevel: 0.3 }]]),
    };
    await expect(receiverLevel(receiver)).resolves.toBe(0.3);
  });

  test('our own level counts only while the gate is open', () => {
    expect(ownLevel(-20, false)).toBe(0);
    expect(ownLevel(-20, true)).toBeCloseTo(0.1);
  });

  test('rms of a block', () => {
    expect(rmsLevel([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5);
    expect(rmsLevel([])).toBe(0);
  });
});
