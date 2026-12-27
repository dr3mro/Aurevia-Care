import { describe, expect, it } from 'vitest';
import { prescriptionText } from './messages';
import { routes } from './routes';

describe('prescriptions messages and routes', () => {
  it('returns English and Arabic labels', () => {
    expect(prescriptionText('en', 'prescriptions')).toBe('Prescriptions');
    expect(prescriptionText('ar', 'prescriptions')).toBe('الوصفات الطبية');
  });

  it('exports the prescription route', () => {
    expect(routes[0]?.pattern).toBe('/pharmacy/prescriptions/:id');
  });
});
