import { describe, expect, it, afterEach } from 'vitest';
import { E2E_ROLE_GLOBAL, resolveRole, useRole } from './useRole';

describe('useRole', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, E2E_ROLE_GLOBAL);
  });

  it('returns the default synthetic role when no override is present', () => {
    Reflect.deleteProperty(globalThis, E2E_ROLE_GLOBAL);
    expect(useRole()).toBe('reception');
  });

  it('returns the valid E2E override role when global is a known role', () => {
    (globalThis as Record<string, unknown>)[E2E_ROLE_GLOBAL] = 'clinician';
    expect(useRole()).toBe('clinician');
  });

  it('falls back to default for an unknown role string', () => {
    (globalThis as Record<string, unknown>)[E2E_ROLE_GLOBAL] = 'superuser';
    expect(resolveRole('superuser')).toBe('reception');
  });

  it('falls back to default for non-string values', () => {
    expect(resolveRole(undefined)).toBe('reception');
    expect(resolveRole(null)).toBe('reception');
    expect(resolveRole('')).toBe('reception');
    expect(resolveRole(42)).toBe('reception');
  });
});
