import { describe, expect, it } from 'vitest';
import type { EnvironmentResult } from '@/types/ai';
import { environmentActions, recommendedShotLabel } from './describe';

const base: EnvironmentResult = {
  sceneGuess: 'cafe', lightDirection: 'front', lightQuality: 'soft', clutter: 'clean', recommendedShotType: 'half',
  backgroundNote: '', suggestions: [], confidence: 0.8, lowConfidence: false,
};

describe('environmentActions', () => {
  it('has nothing to add for good light and a clean background', () => expect(environmentActions(base)).toEqual([]));
  it('warns about backlight, dim, harsh and busy', () => {
    expect(environmentActions({ ...base, lightDirection: 'back' })[0]).toContain('逆光');
    expect(environmentActions({ ...base, lightQuality: 'dim' })[0]).toContain('偏暗');
    expect(environmentActions({ ...base, lightQuality: 'harsh' })[0]).toContain('偏硬');
    expect(environmentActions({ ...base, lightDirection: 'top' })[0]).toContain('偏硬');
    expect(environmentActions({ ...base, clutter: 'busy' })[0]).toContain('背景偏雜');
  });
  it('gives several at once, in a stable order', () => {
    const a = environmentActions({ ...base, lightDirection: 'back', lightQuality: 'dim', clutter: 'busy' });
    expect(a).toHaveLength(3);
    expect(a[0]).toContain('逆光');
  });
  it('stays silent when the AI has no confidence (its fields are "unclear" anyway)', () => {
    expect(environmentActions({ ...base, lightDirection: 'back', clutter: 'busy', confidence: 0.2 })).toEqual([]);
  });
});

describe('recommendedShotLabel', () => {
  it('maps known and unknown', () => {
    expect(recommendedShotLabel('full')).toContain('全身');
    expect(recommendedShotLabel('unclear')).toBe('無法判斷');
  });
});
