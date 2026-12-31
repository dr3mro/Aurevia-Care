import { eligibleTokens } from '../appointments/devices';
import { tenantKey } from '../appointments/tenancy';
import type { DeviceToken, SessionEvent } from './types';
import { applyRegistration, commandForSession, projectRegistrations } from './registration';

/** PAT-01: register after sign-in and unregister at sign-out. */
const device: DeviceToken = {
  id: 'dev-1',
  patientId: 'patient-1',
  state: 'active',
  token: 'synthetic-token',
};

describe('commandForSession', () => {
  it('commands registration for a verified sign-in', () => {
    const event: SessionEvent = {
      kind: 'signed_in',
      organizationId: 'org-a',
      device,
    };
    expect(commandForSession(event)).toEqual({
      kind: 'register',
      organizationId: 'org-a',
      device,
    });
  });

  it('commands unregistration for a sign-out', () => {
    const event: SessionEvent = {
      kind: 'signed_out',
      organizationId: 'org-a',
      device,
    };
    expect(commandForSession(event)).toEqual({
      kind: 'unregister',
      organizationId: 'org-a',
      device,
    });
  });
});

describe('applyRegistration', () => {
  it('registers a device under the active tenant key so it becomes eligible', () => {
    const command = commandForSession({
      kind: 'signed_in',
      organizationId: 'org-a',
      device,
    });
    const source = new Map<string, DeviceToken>();
    const next = applyRegistration(source, command);

    expect(next.get(tenantKey('org-a', 'dev-1'))).toEqual(device);
    expect(eligibleTokens(next, 'org-a', 'patient-1')).toEqual([device]);
    expect(source.size).toBe(0);
  });

  it('unregisters the device at sign-out so it stops receiving pushes', () => {
    const source = new Map<string, DeviceToken>([[tenantKey('org-a', 'dev-1'), device]]);
    const command = commandForSession({
      kind: 'signed_out',
      organizationId: 'org-a',
      device,
    });
    const next = applyRegistration(source, command);

    expect(next.get(tenantKey('org-a', 'dev-1'))?.state).toBe('revoked');
    expect(eligibleTokens(next, 'org-a', 'patient-1')).toEqual([]);
    expect(source.get(tenantKey('org-a', 'dev-1'))).toEqual(device);
  });

  it('does not unregister a peer tenant or another patient device', () => {
    const foreign = { ...device, id: 'dev-2', patientId: 'patient-2' };
    const source = new Map<string, DeviceToken>([
      [tenantKey('org-b', 'dev-1'), device],
      [tenantKey('org-a', 'dev-2'), foreign],
    ]);
    const command = commandForSession({
      kind: 'signed_out',
      organizationId: 'org-a',
      device,
    });
    const next = applyRegistration(source, command);

    expect(next.get(tenantKey('org-b', 'dev-1'))).toEqual(device);
    expect(next.get(tenantKey('org-a', 'dev-2'))).toEqual(foreign);
  });
});

describe('projectRegistrations', () => {
  it('returns an empty registry for an empty host source', () => {
    const registrations: readonly DeviceToken[] = [];

    const projected = projectRegistrations('org-a', registrations);

    expect([...projected.entries()]).toEqual([]);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([]);
  });

  it('projects a signed-in active device so it is eligible for the same org and patient', () => {
    const projected = projectRegistrations('org-a', [device]);

    expect(projected.get(tenantKey('org-a', 'dev-1'))).toEqual(device);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([device]);
  });

  it('preserves a revoked registration so it is stored but not eligible', () => {
    const revoked: DeviceToken = { ...device, state: 'revoked' };

    const projected = projectRegistrations('org-a', [revoked]);

    expect(projected.get(tenantKey('org-a', 'dev-1'))).toEqual(revoked);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([]);
  });

  it('preserves an invalid registration so it is stored but not eligible', () => {
    const invalid: DeviceToken = { ...device, state: 'invalid' };

    const projected = projectRegistrations('org-a', [invalid]);

    expect(projected.get(tenantKey('org-a', 'dev-1'))).toEqual(invalid);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([]);
  });

  it('keeps a device for another patient out of eligibility for the verified patient', () => {
    const foreign: DeviceToken = { ...device, id: 'dev-2', patientId: 'patient-2' };

    const projected = projectRegistrations('org-a', [foreign]);

    expect(projected.get(tenantKey('org-a', 'dev-2'))).toEqual(foreign);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([]);
    expect(eligibleTokens(projected, 'org-a', 'patient-2')).toEqual([foreign]);
  });

  it('does not mutate the host registrations and resolves same-patient duplicate ids by last entry', () => {
    const first: DeviceToken = { ...device, state: 'revoked', token: 'first-token' };
    const last: DeviceToken = { ...device, state: 'active', token: 'last-token' };
    const registrations: readonly DeviceToken[] = Object.freeze([first, last]);
    const snapshot = registrations.map((entry) => ({ ...entry }));

    const projected = projectRegistrations('org-a', registrations);

    expect(projected.get(tenantKey('org-a', 'dev-1'))).toEqual(last);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([last]);
    expect(registrations).toEqual(snapshot);
  });

  it('does not let a same-id registration for a different patient displace the original owner', () => {
    const owner: DeviceToken = { ...device, id: 'dev-1', patientId: 'patient-1' };
    const intruder: DeviceToken = { ...device, id: 'dev-1', patientId: 'patient-2', token: 'intruder-token' };

    const projected = projectRegistrations('org-a', [owner, intruder]);

    expect(projected.get(tenantKey('org-a', 'dev-1'))).toEqual(owner);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([owner]);
    expect(eligibleTokens(projected, 'org-a', 'patient-2')).toEqual([]);
  });

  it('does not rebind a device id to a different patient when the conflicting entry comes first', () => {
    const owner: DeviceToken = { ...device, id: 'dev-1', patientId: 'patient-1' };
    const intruder: DeviceToken = { ...device, id: 'dev-1', patientId: 'patient-2', token: 'intruder-token' };

    const projected = projectRegistrations('org-a', [intruder, owner]);

    expect(projected.get(tenantKey('org-a', 'dev-1'))).toEqual(intruder);
    expect(eligibleTokens(projected, 'org-a', 'patient-1')).toEqual([]);
    expect(eligibleTokens(projected, 'org-a', 'patient-2')).toEqual([intruder]);
  });
});
