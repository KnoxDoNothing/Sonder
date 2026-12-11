import { describe, expect, it } from 'vitest';
import { formatBytes, isIOS } from './platform';

describe('isIOS', () => {
  it('detects iPhone Safari', () => expect(isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit', 5)).toBe(true));
  it('detects iPadOS posing as Mac', () => expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true));
  it('does not flag a real Mac', () => expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false));
  it('does not flag Android', () => expect(isIOS('Mozilla/5.0 (Linux; Android 14)', 5)).toBe(false));
});

describe('formatBytes', () => {
  it('formats units', () => {
    expect(formatBytes(null)).toBe('未知');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5 * 1024 ** 2)).toBe('5.0 MB');
  });
});
