/**
 * Domain types for accessible, RTL-aware patient flows on iOS and
 * Android (PAT-01–03, MSG-01–07, UX-01).
 *
 * Every value here is a transport-safe projection of a server-authoritative
 * presentation policy. The app never decides its own locale rules, clinical
 * content or authorization: it renders what the server published and applies
 * the shared direction and accessibility mapping. Keeping these types narrow
 * prevents UI code from inventing unsupported locales, platforms or notices.
 */

/** Supported application locales that the mobile shell can render (UX-01). */
export type AppLocale = 'en' | 'ar';

/** Supported patient platforms; both are exercised in the mobile test suite. */
export type AppPlatform = 'ios' | 'android';

/**
 * Approved generic notification kinds.
 *
 * Values are intentionally content-free: the push payload may only signal that
 * the patient should open the authenticated app, never carry clinical detail,
 * appointment details or identifiers (PAT-01, MSG-05).
 */
export type NoticeKind =
  | 'appointment_status'
  | 'new_message'
  | 'new_instruction'
  | 'reauth_required'
  | 'account_locked'
  | 'support_reply';

/** Patient-facing flows composed by this slice. */
export type PatientFlow = 'appointments' | 'reports' | 'messages' | 'enrollment';

/**
 * Client request for the server-authored presentation policy.
 *
 * Fields are plain strings at the trust boundary so the client can parse and
 * reject unsupported values before applying a locale/platform policy.
 */
export interface PresentationQuery {
  /** Requested locale wire key (for example `en` or `ar`). */
  readonly locale: string;
  /** Requested platform wire key (for example `ios` or `android`). */
  readonly platform: string;
  /** IANA time-zone identifier used for patient-visible time context. */
  readonly timeZone: string;
}

/**
 * The server-authoritative presentation policy applied by the app.
 *
 * The screen treats this as read-only display policy: direction, labels and
 * approved notice kinds come from the server/fixture contract, not local
 * inference, so tenant policy changes do not fork client logic.
 */
export interface FlowPresentation {
  /** Tenant that owns this policy; used to keep presentation tenant-scoped. */
  readonly organizationId: string;
  /** Resolved locale after server/client validation. */
  readonly locale: AppLocale;
  /** Resolved platform after server/client validation. */
  readonly platform: AppPlatform;
  /** Convenience RTL flag derived from the resolved locale. */
  readonly rtl: boolean;
  /** Layout direction to apply to mirrored patient surfaces. */
  readonly direction: 'ltr' | 'rtl';
  /** Localized, platform-appropriate OS settings label for re-auth flows. */
  readonly settingsLabel: string;
  /** Localized label describing OS-backed credential protection. */
  readonly secureStorageLabel: string;
  /** Tenant policy version so clients can detect presentation policy changes. */
  readonly policyVersion: number;
  /** Server UTC instant this policy was issued (UX-01: UTC with zone context). */
  readonly issuedAt: string;
  /** IANA zone the patient asked to view times in. */
  readonly timeZoneContext: string;
  /** Accessibility conformance profile published with the policy. */
  readonly accessibilityProfile: string;
  /** Notice kinds the tenant has approved for generic push previews. */
  readonly noticeKinds: readonly NoticeKind[];
}

/**
 * Result of requesting a presentation policy.
 *
 * Failure codes are explicit so the UI can distinguish missing auth, denied
 * membership and invalid input without guessing from thrown errors.
 */
export type PresentationResult =
  | { readonly ok: true; readonly presentation: FlowPresentation }
  | { readonly ok: false; readonly code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'INVALID_INPUT' };

/**
 * Result of resolving an approved generic notice.
 *
 * Success carries only generic text; failure codes mirror presentation access
 * checks so notification preview and policy loading behave consistently.
 */
export type NoticeResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'INVALID_INPUT' };

/**
 * Synthetic, deterministic fixture for the in-memory flow policy client.
 *
 * This is test/demo data only. It encodes tenant membership and policy versions
 * so flows can be exercised without a backend or real patient data.
 */
export interface PresentationFixture {
  /** Owning tenant of this synthetic installation. */
  readonly organizationId: string;
  /** Subjects whose membership is currently active for this tenant. */
  readonly activeMembers: readonly string[];
  /** Policy versions keyed by `${organizationId}|${locale}|${platform}`. */
  readonly policyVersions: Readonly<Record<string, number>>;
  /** Notice kinds the tenant has approved for generic push notifications. */
  readonly approvedNotices: readonly NoticeKind[];
  /** Server instant used only for deterministic fixtures. */
  readonly now: string;
}

/**
 * Typed boundary for the patient flow presentation client.
 *
 * Implementations must enforce authentication/membership and return only
 * server-approved presentation and notice data. The UI depends on this narrow
 * contract instead of transport details.
 */
export interface FlowPresentationClient {
  /**
   * Resolve the presentation policy for a subject.
   *
   * @param subject authenticated subject identifier, or null when unauthenticated
   * @param query locale/platform/time-zone request to validate
   * @returns success with policy or a typed failure code
   */
  presentation(subject: string | null, query: PresentationQuery): PresentationResult;
  /**
   * Resolve generic notification text for an approved notice kind.
   *
   * @param subject authenticated subject identifier, or null when unauthenticated
   * @param kind requested notice kind wire value
   * @param locale requested locale wire value
   * @returns generic text or a typed failure code
   */
  notificationText(subject: string | null, kind: string, locale: string): NoticeResult;
}
