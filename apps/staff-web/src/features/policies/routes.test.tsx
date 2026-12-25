import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { canAccessRoute } from '../../app/navigation';
import { defined } from '../../components/invariant';
import { routes } from './routes';

vi.mock('./PolicyPage', () => ({ PolicyPage: () => <p>Synthetic policy page</p> }));

describe('policies routes', () => {
  it('lazily renders the policy page on its administration route', async () => {
    const route = defined(routes[0], 'policy route');
    const Page = route.component;

    render(
      <Suspense fallback={null}>
        <Page />
      </Suspense>,
    );

    expect(routes.map((item) => item.pattern)).toEqual(['/admin/policies']);
    expect(await screen.findByText('Synthetic policy page')).toBeTruthy();
  });

  it('is open to the tenant administrator only', () => {
    expect(canAccessRoute('tenant_admin', '/admin/policies')).toBe(true);
    expect(canAccessRoute('clinician', '/admin/policies')).toBe(false);
    expect(canAccessRoute('privacy_auditor', '/admin/policies')).toBe(false);
  });
});
