/**
 * Patient report access contracts (PAT-02, ARC-07).
 *
 * These types describe only the patient-visible projection of a released report. Rendered clinical
 * bytes and credentials are never placed in these objects, so the app has no persistent clinical
 * cache to leak.
 */

/** Language of the immutable rendered report. */
export type ReportLanguage = 'en' | 'ar';

/**
 * Lifecycle of a released document revision at download time (PAT-02).
 *
 * A withdrawn release has ended future patient access: even a previously issued revision must no
 * longer produce a document reference. The server asserts this on every authorization because it
 * can change between listing the report and the patient tapping download.
 */
export type ReleaseState = 'current' | 'withdrawn';

/**
 * One released revision as shown in the patient inbox.
 *
 * Correction context is part of the projection so a patient can tell a corrected revision from the
 * original without opening the document (PAT-02, XCH-06).
 */
export interface ReleasedReport {
  /** Stable report identifier scoped to the patient projection. */
  readonly reportId: string;
  /** Immutable revision number for this released document. */
  readonly revision: number;
  /** Organization that issued the report; always shown to the patient. */
  readonly issuingOrganization: string;
  /** Clinical effective date (YYYY-MM-DD) for the release. */
  readonly effectiveDate: string;
  /** Language of the rendered report, used for direction/layout. */
  readonly language: ReportLanguage;
  /** Human-readable correction reason, or null when not a correction. */
  readonly correctionReason: string | null;
  /** Revision number this release supersedes, or null when original. */
  readonly supersedesRevision: number | null;
  /** Optional document title; the issuer remains shown even when present. */
  readonly title?: string;
  /** One patient-visible result value shown on a second card, when released. */
  readonly result?: {
    /** Result label (e.g. test name). */
    readonly label: string;
    /** Result value as displayed to the patient. */
    readonly value: string;
    /** Reference range shown alongside the value. */
    readonly referenceRange: string;
  };
  /** Current releases may be downloaded; withdrawn releases may not (XCH-06). */
  readonly releaseState?: ReleaseState;
}

/**
 * Server-issued authority to fetch one exact document revision.
 *
 * The client never derives this locally: every download is authorized by the server against the
 * current verified link and current release (PAT-02).
 */
export interface DownloadAuthorization {
  /** Report identifier the authorization is bound to. */
  readonly reportId: string;
  /** Exact revision the authorization is bound to. */
  readonly revision: number;
  /** Server document identifier for the authorized revision. */
  readonly documentId: string;
  /** Checksum of the authorized document bytes for integrity verification. */
  readonly checksum: string;
  /** Language of the authorized document. */
  readonly language: ReportLanguage;
  /** Patient the document is linked to; must equal the authenticated patient. */
  readonly patientId: string;
  /** Whether the release is still current; a withdrawn release grants no access. */
  readonly releaseState: ReleaseState;
}

/** Minimal typed transport; the production adapter supplies the authenticated HTTP client. */
export interface ReportTransport {
  /** Fetch JSON from a protected GET route. */
  getJson(path: string, token: string): Promise<unknown>;
  /** Send JSON to a protected command route. */
  postJson(path: string, token: string, body: unknown): Promise<unknown>;
}

/** OS-backed credential storage boundary. */
export interface TokenStore {
  /** Read the current session credential, or {@code null} when absent. */
  read(): Promise<string | null>;
  /** Store a credential using OS-backed protection. */
  save(token: string): Promise<void>;
  /** Remove the stored credential. */
  clear(): Promise<void>;
}
