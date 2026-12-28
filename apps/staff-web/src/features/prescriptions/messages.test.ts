import { describe, expect, it } from 'vitest';
import { PrescribingPanel } from './index';
import { prescriptionText } from './messages';
import { loadPrescriptionPage, routes } from './routes';

describe('prescriptions messages and routes', () => {
  it('returns English and Arabic labels', () => {
    expect(prescriptionText('en', 'prescriptions')).toBe('Prescriptions');
    expect(prescriptionText('ar', 'prescriptions')).toBe('الوصفات الطبية');
  });

  it('exports the prescription route and lazy loader', async () => {
    expect(routes[0]?.pattern).toBe('/pharmacy/prescriptions/:id');
    const mod = await loadPrescriptionPage();
    expect(typeof mod.default).toBe('function');
    expect(typeof PrescribingPanel).toBe('function');
  });
});
