import { describe, expect, it } from 'vitest';
import { REPEAT_MS, shouldSpeak } from './useSpeaker';

describe('shouldSpeak', () => {
  it('speaks new text, never empty text, never while already speaking', () => {
    expect(shouldSpeak(null, '退後一步', 0, false)).toBe(true);
    expect(shouldSpeak(null, '', 0, false)).toBe(false);
    expect(shouldSpeak(null, '退後一步', 0, true)).toBe(false);
  });
  it('does not repeat the same command until the repeat window passes', () => {
    const last = { text: '退後一步', at: 1000 };
    expect(shouldSpeak(last, '退後一步', 1000 + REPEAT_MS - 1, false)).toBe(false);
    expect(shouldSpeak(last, '退後一步', 1000 + REPEAT_MS, false)).toBe(true);
    expect(shouldSpeak(last, '再靠近一步', 1100, false)).toBe(true);
  });
});
