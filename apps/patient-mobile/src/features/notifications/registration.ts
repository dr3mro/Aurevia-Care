/**
 * Session-driven push registration commands.
 *
 * Registration is derived only from verified session transitions and applied
 * through tenant/patient-scoped device helpers, preventing cross-tenant or
 * cross-patient device mutation and ensuring sign-out revokes push delivery.
 */
import { withRegisteredDevice, withRevokedDevice } from '../appointments/devices';
import type { DeviceToken, OrganizationId } from '../appointments/types';
import type { RegistrationCommand, SessionEvent } from './types';

/**
 * Translate a verified session transition into one registration side effect.
 *
 * Sign-in registers the device for push; sign-out unregisters it so no further
 * push can be delivered to a signed-out patient (PAT-01).
 *
 * @param event verified session transition
 * @returns the command the app must apply
 */
export function commandForSession(event: SessionEvent): RegistrationCommand {
  if (event.kind === 'signed_in') {
    return { kind: 'register', organizationId: event.organizationId, device: event.device };
  }
  return { kind: 'unregister', organizationId: event.organizationId, device: event.device };
}

/**
 * Apply a registration command to the tenant-keyed device registry.
 *
 * Both branches reuse the appointments domain's tenant- and patient-scoped
 * helpers, so a command can never register or revoke another patient's device
 * or a device in another organization.
 *
 * @param devices tenant-keyed registry to update
 * @param command registration side effect to apply
 * @returns a new registry with the device registered or unregistered
 */
export function applyRegistration(
  devices: ReadonlyMap<string, DeviceToken>,
  command: RegistrationCommand,
): Map<string, DeviceToken> {
  if (command.kind === 'register') {
    return withRegisteredDevice(devices, command.organizationId, command.device);
  }
  return withRevokedDevice(
    devices,
    command.organizationId,
    command.device.id,
    command.device.patientId,
  );
}

/**
 * Project host-supplied device registrations into a tenant-keyed registry.
 *
 * The host owns the authoritative registration source; this function only
 * projects each supplied registration through the verified session command and
 * the tenant/patient-scoped registration helpers. It does not bypass
 * {@link commandForSession} or {@link applyRegistration}, and it never marks a
 * device eligible on its own. Callers must still filter the result with
 * {@link ../appointments/devices.eligibleTokens} for the verified patient.
 *
 * @param organizationId active organization that owns the tenant key
 * @param registrations host-supplied registrations to project
 * @returns a new tenant-keyed registry containing the projected registrations
 */
export function projectRegistrations(
  organizationId: OrganizationId,
  registrations: readonly DeviceToken[],
): ReadonlyMap<string, DeviceToken> {
  let devices: ReadonlyMap<string, DeviceToken> = new Map<string, DeviceToken>();
  for (const device of registrations) {
    devices = applyRegistration(
      devices,
      commandForSession({ kind: 'signed_in', organizationId, device }),
    );
  }
  return devices;
}
