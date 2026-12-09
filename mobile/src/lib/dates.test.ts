import { describe, expect, it } from 'vitest';
import { relativeTime } from './dates';

describe('relativeTime', () => {
  const now = 10_000_000_000;
  it('says how long ago in plain Turkish', () => {
    expect(relativeTime(now - 20_000, now)).toBe('az önce');
    expect(relativeTime(now + 5_000, now)).toBe('az önce');
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 dk önce');
    expect(relativeTime(now - 3 * 3_600_000 - 1000, now)).toBe('3 sa önce');
    expect(relativeTime(now - 2 * 86_400_000, now)).toBe('2 gün önce');
  });
});
