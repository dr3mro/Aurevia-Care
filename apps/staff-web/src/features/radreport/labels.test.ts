import { describe, expect, it } from 'vitest';
import { radreportKeys, radreportText } from './labels';

describe('radreport labels', () => {
  it('has identical en/ar key coverage', () => {
    // The record type enforces parity at compile time; this test locks the key list.
    expect(radreportKeys.length).toBeGreaterThan(0);
    for (const key of radreportKeys) {
      expect(radreportText('en', key).length).toBeGreaterThan(0);
      expect(radreportText('ar', key).length).toBeGreaterThan(0);
    }
  });

  it('returns specific known labels', () => {
    expect(radreportText('en', 'title')).toBe('Imaging report');
    expect(radreportText('ar', 'publish')).toBe('نشر التقرير الموقّع');
  });
});
