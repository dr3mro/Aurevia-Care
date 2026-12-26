import { describe, expect, it } from 'vitest';
import { radreportKeys, radreportText } from './labels';

const ARABIC_LETTER = /[\u0600-\u06FF]/;

describe('radreport labels', () => {
  it('has identical en/ar key coverage with trimmed values and Arabic letters', () => {
    // The record type enforces parity at compile time; this test locks the key list.
    expect(radreportKeys.length).toBeGreaterThan(0);
    for (const key of radreportKeys) {
      const en = radreportText('en', key);
      const ar = radreportText('ar', key);
      expect(en.trim().length).toBeGreaterThan(0);
      expect(en).toBe(en.trim());
      expect(ar.trim().length).toBeGreaterThan(0);
      expect(ar).toBe(ar.trim());
      expect(ARABIC_LETTER.test(ar)).toBe(true);
    }
  });

  it('returns specific known labels', () => {
    expect(radreportText('en', 'title')).toBe('Imaging report');
    expect(radreportText('ar', 'publish')).toBe('نشر التقرير الموقّع');
    expect(radreportText('en', 'invalidSignedAt')).toContain('UTC ISO-8601');
    expect(radreportText('en', 'criticalFindingAlert')).toContain('critical-result workflow');
  });
});
