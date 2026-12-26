/**
 * Appointment loading and lifecycle command handlers for the clinic visit screen.
 *
 * Keeps `If-Match` version caching, abortable appointment reads, stale-response
 * protection, tenant-switch resets, and reschedule/no-show/encounter transitions
 * cohesive and cleanly typed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { TransportError } from '../../api/transport';
import { navigate } from '../../app/router';
import type { ActionFormState, ClinicVisitTranslator } from './ClinicVisitSections';
import {
  checkInAppointment, completeAppointment, getAppointment,
  noShowAppointment, openEncounter, rescheduleAppointment, startAppointment,
} from './api';
import type { AppointmentSummary } from './domain';
import { validateReschedule } from './domain';

const INITIAL_ACTION: ActionFormState = { reason: '', rescheduleTime: '' };
const RESCHEDULE_ERROR_KEYS = {
  'time-required': 'fieldRequired', 'invalid-time': 'invalidTime', 'reason-too-long': 'reasonTooLong',
} as const;

/** Normalizes unexpected failures to a typed TransportError for StateView. */
export function toClinicTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) { return failure; }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

/** Options supplied by `ClinicVisitPage` to {@link useClinicVisitAppointment}. */
export interface UseClinicVisitAppointmentOptions {
  /** Active tenant organization identifier. */
  organizationId: string;
  /** Feature translator function. */
  t: ClinicVisitTranslator;
  /** Shared command wrapper managing status, in-flight lock, and transport errors. */
  runCommand: (fn: () => Promise<void>) => Promise<void>;
  /** Refreshes the facility worklist query. */
  reloadWorklist: () => void;
  /** Current appointment action form values. */
  actionForm: ActionFormState;
  /** Updates appointment action form state. */
  setActionForm: Dispatch<SetStateAction<ActionFormState>>;
  /** Updates the action section inline validation alert. */
  setActionError: (message: string) => void;
  /** Updates the live-region status message. */
  setStatus: (message: string) => void;
}

/** Appointment cache and action handlers returned by {@link useClinicVisitAppointment}. */
export interface ClinicVisitAppointmentController {
  /** Cached appointment summary for versioned commands. */
  appointment: AppointmentSummary | null;
  /** Transport failure from the most recent appointment load, if any. */
  appointmentError: TransportError | undefined;
  /** Fetch the latest appointment summary and update the cache if not superseded. */
  loadAppointment: (appointmentId: string) => Promise<AppointmentSummary | null>;
  /** Abort any in-flight load and clear cached appointment state and errors. */
  clearAppointment: () => void;
  /** Check in a verified appointment. */
  onCheckIn: (appointmentId: string) => void;
  /** Open the encounter and navigate to the patient chart. */
  onOpenEncounter: (appointmentId: string) => void;
  /** Start an appointment encounter. */
  onStart: (appointmentId: string) => void;
  /** Complete an appointment encounter. */
  onComplete: (appointmentId: string) => void;
  /** Record a no-show with a required reason. */
  onNoShow: (appointmentId: string) => void;
  /** Reschedule an appointment with safe timestamp parsing and optional override reason. */
  onReschedule: (appointmentId: string) => void;
}

/** Manages abortable appointment reads and versioned lifecycle commands for a clinic visit row. */
export function useClinicVisitAppointment(
  options: UseClinicVisitAppointmentOptions,
): ClinicVisitAppointmentController {
  const { organizationId, t, runCommand, reloadWorklist, actionForm, setActionForm, setActionError, setStatus } = options;
  const [trackedOrg, setTrackedOrg] = useState(organizationId);
  const [appointment, setAppointment] = useState<AppointmentSummary | null>(null);
  const [appointmentError, setAppointmentError] = useState<TransportError | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  if (trackedOrg !== organizationId) {
    setTrackedOrg(organizationId);
    setAppointment(null);
    setAppointmentError(undefined);
  }
  useEffect(() => () => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, [organizationId]);

  const loadAppointment = useCallback(async (appointmentId: string): Promise<AppointmentSummary | null> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    try {
      const view = await getAppointment(appointmentId, organizationId, controller.signal);
      if (controller.signal.aborted || seq !== requestSeqRef.current) { return null; }
      setAppointment(view.appointment);
      setAppointmentError(undefined);
      return view.appointment;
    } catch (failure) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) { return null; }
      const err = toClinicTransportError(failure);
      setAppointmentError(err);
      throw err;
    }
  }, [organizationId]);

  const clearAppointment = useCallback(() => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setAppointment(null);
    setAppointmentError(undefined);
  }, []);

  const withAppointment = useCallback(async (appointmentId: string, fn: (appt: AppointmentSummary) => Promise<void>) => {
    await runCommand(async () => {
      const appt = appointment?.id === appointmentId ? appointment : await loadAppointment(appointmentId);
      if (appt?.id !== appointmentId) { return; }
      await fn(appt);
    });
  }, [appointment, loadAppointment, runCommand]);

  const onCheckIn = (appointmentId: string) => {
    void withAppointment(appointmentId, async (appt) => {
      await checkInAppointment(appt.id, appt.version, organizationId);
      setStatus(t('checkedIn'));
      reloadWorklist();
      await loadAppointment(appt.id).catch(() => undefined);
    });
  };
  const onOpenEncounter = (appointmentId: string) => {
    void withAppointment(appointmentId, async (appt) => {
      const opened = await openEncounter(appt.id, appt.version, organizationId);
      setAppointment(opened);
      setStatus(t('encounterOpened'));
      navigate(`/patients/${encodeURIComponent(opened.patientId)}/chart`);
    });
  };
  const onStart = (appointmentId: string) => {
    void withAppointment(appointmentId, async (appt) => {
      setAppointment(await startAppointment(appt.id, appt.version, organizationId));
      setStatus(t('actionDone'));
      reloadWorklist();
    });
  };
  const onComplete = (appointmentId: string) => {
    void withAppointment(appointmentId, async (appt) => {
      setAppointment(await completeAppointment(appt.id, appt.version, organizationId));
      setStatus(t('actionDone'));
      reloadWorklist();
    });
  };
  const onNoShow = (appointmentId: string) => {
    if (actionForm.reason.trim().length === 0) { setActionError(t('reasonRequired')); return; }
    setActionError('');
    void withAppointment(appointmentId, async (appt) => {
      setAppointment(await noShowAppointment(appt.id, appt.version, actionForm.reason.trim(), organizationId));
      setStatus(t('actionDone'));
      setActionForm((prev) => ({ ...prev, reason: '' }));
      reloadWorklist();
    });
  };
  const onReschedule = (appointmentId: string) => {
    const result = validateReschedule({ startsAt: actionForm.rescheduleTime, overrideReason: actionForm.reason });
    if (!result.ok) { setActionError(t(RESCHEDULE_ERROR_KEYS[result.error])); return; }
    setActionError('');
    void withAppointment(appointmentId, async (appt) => {
      setAppointment(await rescheduleAppointment({ appointmentId: appt.id, version: appt.version, startsAt: result.value.startsAt, overrideReason: result.value.overrideReason, organizationId }));
      setStatus(t('actionDone'));
      setActionForm(INITIAL_ACTION);
      reloadWorklist();
    });
  };

  return { appointment, appointmentError, loadAppointment, clearAppointment, onCheckIn, onOpenEncounter, onStart, onComplete, onNoShow, onReschedule };
}
