import { describe, expect, it } from 'vitest';
import { followUpKeys, followUpText } from './messages';

describe('follow-up messages', () => {
  it('has unique keys and resolves every key in en and ar', () => {
    expect(Object.keys(followUpKeys)).toHaveLength(new Set(followUpKeys).size);
    for (const key of followUpKeys) {
      expect(followUpText('en', key).length).toBeGreaterThan(0);
      expect(followUpText('ar', key).length).toBeGreaterThan(0);
    }
  });

  it('falls back to en for unknown locale', () => {
    expect(followUpText('fr', 'title')).toBe(followUpText('en', 'title'));
  });
});
