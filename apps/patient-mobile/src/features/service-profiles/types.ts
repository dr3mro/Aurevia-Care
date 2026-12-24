/**
 * MSG-06 service-profile projections for the patient app.
 *
 * These are transport-safe views of the server's authoritative values. The
 * server computes availability and stamps absolute instants in UTC; the app
 * renders them with the facility's IANA zone label. No wall-clock service-hours
 * arithmetic is duplicated on the device.
 */

/** One approved piece of static guidance copy in a supported language. */
export interface LocalizedText {
  /** BCP-47 language key supported by the patient app. */
  readonly language: 'en' | 'ar';
  /** Approved guidance text in that language. */
  readonly value: string;
}

/** A local wall-clock service window as published by the server. */
export interface ServiceWindowView {
  /** ISO weekday label, for example FRIDAY. */
  readonly weekday: string;
  /** Local start time (HH:mm). */
  readonly start: string;
  /** Local end time (HH:mm). */
  readonly end: string;
  /** Whether the window crosses local midnight. */
  readonly wraps: boolean;
}

/** The unit's published service hours in its own IANA zone. */
export interface ServiceHoursView {
  /** Facility IANA time-zone identifier, for display. */
  readonly timeZone: string;
  /** Published local service windows; empty means no routine handling promise. */
  readonly windows: readonly ServiceWindowView[];
}

/** A site-approved, non-clinical contact channel reference. */
export interface UrgentChannelView {
  /** Stable channel key from the approved site configuration. */
  readonly key: string;
  /** Site-localized, non-sensitive label for display. */
  readonly label: string;
  /** Contact value resolved by the site configuration, never a clinical detail. */
  readonly value: string;
}

/** The effective, named-approved service profile of one care unit. */
export interface ServiceProfileView {
  /** Care-unit identifier this profile belongs to. */
  readonly unitId: string;
  /** Owning organization identifier (tenant boundary). */
  readonly organizationId: string;
  /** Patient-facing unit name. */
  readonly unitName: string;
  /** Approved profile version number. */
  readonly version: number;
  /** Published service hours and facility time zone. */
  readonly serviceHours: ServiceHoursView;
  /** First-response target in minutes. */
  readonly responseTargetMinutes: number;
  /** Approved topic keys this unit handles. */
  readonly topics: readonly string[];
  /** Approved static urgent guidance. */
  readonly urgentInstructions: readonly LocalizedText[];
  /** Site-approved urgent and downtime channels. */
  readonly urgentChannels: readonly UrgentChannelView[];
  /** Named queue owner role/person label for routine handling. */
  readonly queueOwner: string;
  /** Named backup coverage roles/person labels. */
  readonly backupCoverage: readonly string[];
  /** Escalation channel used when response targets are missed. */
  readonly escalationChannel: string;
  /** ISO-8601 instant from which this version is effective. */
  readonly effectiveFrom: string;
}

/**
 * Server-computed availability at one instant.
 *
 * Availability is computed on the server; the app renders it and never uses the
 * device clock to decide whether the unit is open.
 */
export interface ServiceAvailabilityView {
  /** Whether the unit is currently open for routine handling. */
  readonly open: boolean;
  /** Absolute UTC ISO-8601 instant the routine queue next opens, if closed. */
  readonly nextHandlingAt?: string;
  /** Facility IANA time-zone identifier used for display formatting. */
  readonly timeZone: string;
}

/** A synthetic fixture for the in-memory service-information client. */
export interface ServiceInfoFixture {
  readonly profiles: readonly ServiceProfileView[];
  readonly availability: Readonly<Record<string, ServiceAvailabilityView>>;
  /** Default language for localized guidance, en or ar. */
  readonly language: 'en' | 'ar';
}
