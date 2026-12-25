import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import { canAccessRoute, routeAccessRoles } from '../src/app/navigation';
import type { Role } from '../src/app/navigation';
import { E2E_ROLE_GLOBAL } from '../src/app/useRole';
import { stateViewMessages } from '../src/components/stateViewMessages';

/**
 * Responsive WCAG 2.2 AA sweep of every registered staff-web route (WEB-07,
 * WEB-10, UX-01). The matrix is route x layout width x locale; each generated
 * test also runs under every configured Playwright project, and the project name
 * is part of every failure message so a browser-matrix failure is attributable.
 *
 * This is a synthetic sweep. The in-page API boundary is stubbed and every
 * identifier is an opaque test value; no patient record, credential or real
 * endpoint is contacted. The shell's signed-in role is supplied through a
 * test-only window global so a role-gated route renders its real screen with an
 * authorized synthetic role (never read from URL/query/browser storage). Each
 * scan asserts that a real settled screen, not a loading/error/denial state
 * panel, reached the DOM before the axe scan.
 */

/** Axe rule groups that together make up the WCAG 2.2 AA gate for this sweep. */
const WCAG_22_AA_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
] as const;

/**
 * Medium-breakpoint boundary: widths below this (the compact band) hide the
 * language control behind the User menu, while 768 and above expose it in the
 * header. Mirrors `BREAKPOINT_WIDTHS.medium` in `src/theme/breakpoints.ts`.
 */
const COMPACT_MAX_WIDTH = 768;

/** Default synthetic signed-in role used when a route is open to reception. */
const DEFAULT_HARNESS_ROLE: Role = 'reception';

// E2E_ROLE_GLOBAL is imported from the app seam to avoid harness drift.

/**
 * Headings of substitute state surfaces, derived from the shared bilingual
 * labels so a translation change cannot silently disable this guard. A scan
 * that lands on one of these has not reached the route's own screen. The polite
 * empty state is excluded on purpose: it is an intended screen state.
 */
const SUBSTITUTE_HEADINGS: ReadonlySet<string> = new Set(
  Object.values(stateViewMessages).flatMap((message) => [
    message.loading,
    message.error,
    message.forbidden,
    message.sessionExpired,
    message.conflict,
  ]),
);

/** Opaque, synthetic identifiers for the four parameterised route patterns. */
const SYNTHETIC_IDS = {
  patient: 'patient-00000000-0000-0000-0000-000000000001',
  note: 'note-00000000-0000-0000-0000-000000000001',
  prescription: 'prescription-00000000-0000-0000-0000-000000000001',
} as const;

/** One layout band from decision 0004 (compact, medium and expanded bands). */
interface ViewportBand {
  readonly name: 'phone' | 'tablet' | 'desktop';
  readonly width: number;
  readonly height: number;
}

/** The three widths required by the story, each at its representative height. */
const VIEWPORT_BANDS: readonly ViewportBand[] = [
  { name: 'phone', width: 360, height: 740 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 720 },
];

/** A locale and the document direction its provider must apply (UX-01). */
interface LocaleCase {
  readonly locale: 'en' | 'ar';
  readonly direction: 'ltr' | 'rtl';
}

const LOCALES: readonly LocaleCase[] = [
  { locale: 'en', direction: 'ltr' },
  { locale: 'ar', direction: 'rtl' },
];

/** A concrete route to scan, with a stable short name for the test title. */
interface ScanTarget {
  readonly name: string;
  /** Concrete path with synthetic ids; the `*` catch-all is not a route. */
  readonly path: string;
  /** Registered pattern when the path carries parameters; otherwise the path. */
  readonly pattern?: string | undefined;
  /** True when a state view IS the intended screen for this target. */
  readonly isStateScreen?: boolean | undefined;
}

/** Every registered route from `src/app/routes.tsx` and the feature route modules. */
const SCAN_TARGETS: readonly ScanTarget[] = [
  { name: 'welcome', path: '/' },
  { name: 'design-preview', path: '/design-preview' },
  { name: 'schedule', path: '/schedule' },
  { name: 'schedule-book', path: '/schedule/book' },
  { name: 'patients', path: '/patients' },
  {
    name: 'patient-overview',
    path: `/patients/${SYNTHETIC_IDS.patient}`,
    pattern: '/patients/:id',
  },
  {
    name: 'patient-chart',
    path: `/patients/${SYNTHETIC_IDS.patient}/chart`,
    pattern: '/patients/:id/chart',
  },
  {
    name: 'patient-note',
    path: `/patients/${SYNTHETIC_IDS.patient}/notes/${SYNTHETIC_IDS.note}`,
    pattern: '/patients/:id/notes/:noteId',
  },
  { name: 'lab-results-entry', path: '/lab/results/entry' },
  { name: 'admin-facilities', path: '/admin/facilities' },
  { name: 'admin-staff', path: '/admin/staff' },
  { name: 'admin-config', path: '/admin/config' },
  { name: 'admin-audit', path: '/admin/audit' },
  { name: 'messages', path: '/messages' },
  { name: 'lab-release', path: '/lab/release' },
  { name: 'signed-out', path: '/signed-out' },
  { name: 'session-expired', path: '/session-expired', isStateScreen: true },
  { name: 'forbidden', path: '/forbidden', isStateScreen: true },
  { name: 'not-found', path: '/not-found' },
  { name: 'partner-board', path: '/operations/partner-board' },
  { name: 'results', path: '/results' },
  { name: 'critical-results', path: '/results/critical' },
  { name: 'lab-turnaround-board', path: '/lab/turnaround-board' },
  { name: 'lab-accessions', path: '/lab/accessions' },
  { name: 'radiology', path: '/radiology' },
  { name: 'pharmacy', path: '/pharmacy' },
  {
    name: 'pharmacy-item',
    path: `/pharmacy/${SYNTHETIC_IDS.prescription}`,
    pattern: '/pharmacy/:id',
  },
  { name: 'operations-exports', path: '/operations/exports' },
  { name: 'operations-imports', path: '/operations/imports' },
  { name: 'operations-queues', path: '/operations/queues' },
];

/** A shape-valid but content-free prescription for the pharmacy detail route. */
const SYNTHETIC_PRESCRIPTION = {
  id: SYNTHETIC_IDS.prescription,
  version: 1,
  patientId: 'synthetic-dispensing-reference',
  medication: 'Synthetic medication',
  strength: '10 mg',
  dose: '1 tablet',
  route: 'oral',
  frequency: 'daily',
  quantity: 10,
  state: 'submitted',
  submissionId: 'synthetic-submission-0001',
  prescriberSubject: 'synthetic.prescriber',
  destinationPharmacy: 'Synthetic Pharmacy',
  createdAt: '2026-03-08T06:30:00Z',
} as const;

/** A shape-valid status projection with an empty append-only fact trail. */
const SYNTHETIC_PHARMACY_STATUS = {
  organizationId: '11111111-1111-1111-1111-111111111111',
  prescriptionId: SYNTHETIC_IDS.prescription,
  version: 1,
  accepted: false,
  dispensed: false,
  events: [],
} as const;

/** Synthetic patient projection returned by patient lookup endpoints. */
const SYNTHETIC_PATIENT = {
  id: SYNTHETIC_IDS.patient,
  version: 1,
  mrn: 'SYN-0001',
  mrnIssuer: 'SYN-ISSUER',
  displayName: 'Synthetic Patient',
  normalizedName: 'synthetic patient',
  dob: '1990-01-01',
  dobUnknownReason: null,
  language: 'en',
  contacts: '[]',
  identifiers: '[]',
  consents: '[]',
} as const;

/** Synthetic patient view (patient plus duplicate candidates). */
const SYNTHETIC_PATIENT_VIEW = {
  patient: SYNTHETIC_PATIENT,
  duplicates: [],
} as const;

/** Synthetic chart page with no entries. */
const SYNTHETIC_CHART_PAGE = {
  entries: [],
  nextCursor: null,
} as const;

/** Synthetic clinical note revision for the note editor route. */
const SYNTHETIC_NOTE_REVISION = {
  id: SYNTHETIC_IDS.note,
  version: 1,
  state: 'draft',
  patientId: SYNTHETIC_IDS.patient,
  encounterId: null,
  title: 'Synthetic note',
  content: '{"subjective":"","objective":"","assessment":"","plan":""}',
  language: 'en',
  templateCode: 'SOAP',
  templateVersion: 1,
  clinicalAuthorSubject: 'synthetic.clinician',
  dataEntrySubject: 'synthetic.clinician',
  effectiveAt: null,
  signedAt: null,
  signerSubject: null,
  attestation: null,
  contentChecksum: null,
  supersedesVersion: null,
  enteredErrorReason: null,
  enteredErrorActor: null,
  affectedRecipients: null,
  createdAt: '2026-03-08T06:30:00Z',
} as const;

/** Synthetic note view (current revision plus history). */
const SYNTHETIC_NOTE_VIEW = {
  current: SYNTHETIC_NOTE_REVISION,
  history: [SYNTHETIC_NOTE_REVISION],
} as const;

/** Synthetic unit inbox view for the messages route. */
const SYNTHETIC_INBOX_VIEW = {
  unit: {
    name: 'Synthetic Unit',
    serviceHours: '08:00-16:00 UTC',
    responseTarget: '1 business day',
    owner: 'Synthetic Owner',
    backup: 'Synthetic Backup',
  },
  threads: [],
  pendingFileNames: [],
} as const;

/** Synthetic operations queues view. */
const SYNTHETIC_QUEUES_VIEW = {
  rows: [],
  missingCoverage: { unit: 'Synthetic Unit', window: '00:00-00:00 UTC', version: 1 },
} as const;

/**
 * Pick the synthetic role used to render a route. Routes open to reception keep
 * the default reception role; role-gated routes use the first non-staff role
 * declared by the screen map so the real screen (not a denial page) renders.
 *
 * @param pattern registered route pattern or concrete path
 * @returns a synthetic role that is authorized for the pattern
 */
function roleForPattern(pattern: string): Role {
  if (canAccessRoute(DEFAULT_HARNESS_ROLE, pattern)) {
    return DEFAULT_HARNESS_ROLE;
  }
  const roles = routeAccessRoles(pattern);
  const authorized = roles?.find((role) => role !== 'staff');
  return authorized ?? DEFAULT_HARNESS_ROLE;
}

/** Empty cursor page used by list endpoints. */
const EMPTY_PAGE = { items: [], nextCursor: null } as const;

/** Empty audit page shape. */
const EMPTY_AUDIT_PAGE = { events: [], nextCursor: null } as const;

/** Synthetic configuration entry/history used by the config screen. */
const SYNTHETIC_CONFIG_ENTRY = {
  key: 'appointment_duration_minutes',
  version: 1,
  value: '15',
  status: 'approved',
  effectiveFrom: null,
  createdBy: null,
  approvedBy: null,
  approvedAt: null,
  note: null,
} as const;

const SYNTHETIC_CONFIG_HISTORY = { key: 'appointment_duration_minutes', entries: [] } as const;

/** Synthetic chart entry returned by the single-entry endpoint. */
const SYNTHETIC_CHART_ENTRY = {
  ...SYNTHETIC_NOTE_REVISION,
  type: 'PROBLEM',
  originalText: 'Synthetic entry',
  originalCode: null,
  codeSystem: null,
  mappedCode: null,
  mappedText: null,
  catalogVersion: null,
  source: 'CLINICIAN_OBSERVED',
  presence: 'PRESENT',
  unknownReason: null,
  verification: 'UNVERIFIED',
  verifiedBy: null,
  verifiedAt: null,
  effectiveFrom: null,
  effectiveTo: null,
  measuredAt: null,
  value: null,
  unit: null,
  clinicalAuthor: null,
  dataEntryActor: 'synthetic.clinician',
  recordedAt: '2026-03-08T06:30:00Z',
} as const;

function syntheticPatientBody(pathname: string): unknown {
  if (pathname.endsWith('/api/v1/patients/search') || pathname.endsWith('/api/v1/patients')) {
    return [];
  }
  if (/\/api\/v1\/patients\/[^/]+$/.test(pathname)) {
    return SYNTHETIC_PATIENT_VIEW;
  }
  return undefined;
}

function syntheticPharmacyBody(pathname: string): unknown {
  if (pathname.endsWith('/api/v1/pharmacy/inbox')) {
    return EMPTY_PAGE;
  }
  if (pathname.includes('/api/v1/pharmacy/inbox/')) {
    return SYNTHETIC_PRESCRIPTION;
  }
  if (pathname.includes('/api/v1/pharmacy/status/')) {
    return SYNTHETIC_PHARMACY_STATUS;
  }
  return undefined;
}

function syntheticAdminBody(pathname: string): unknown {
  if (pathname.endsWith('/api/v1/facilities') || pathname.endsWith('/api/v1/staff')) {
    return EMPTY_PAGE;
  }
  if (pathname.includes('/api/v1/audit-events')) {
    return EMPTY_AUDIT_PAGE;
  }
  if (pathname.includes('/catalogs/')) {
    return [];
  }
  if (pathname.includes('/api/v1/configuration/') && pathname.endsWith('/history')) {
    return SYNTHETIC_CONFIG_HISTORY;
  }
  if (pathname.includes('/api/v1/configuration/') || pathname.endsWith('/api/v1/configuration')) {
    return SYNTHETIC_CONFIG_ENTRY;
  }
  return undefined;
}

function syntheticClinicalBody(pathname: string): unknown {
  if (pathname.includes('/api/v1/chart/records/patients/') && pathname.endsWith('/entries')) {
    return SYNTHETIC_CHART_PAGE;
  }
  if (/\/api\/v1\/chart\/records\/entries\/[^/]+$/.test(pathname)) {
    return SYNTHETIC_CHART_ENTRY;
  }
  if (/\/api\/v1\/clinical-notes\/[^/]+$/.test(pathname)) {
    return SYNTHETIC_NOTE_VIEW;
  }
  if (pathname.includes('/api/v1/conversations/inbox')) {
    return SYNTHETIC_INBOX_VIEW;
  }
  if (pathname.includes('/api/v1/lab/accessions')) {
    return EMPTY_PAGE;
  }
  if (pathname.endsWith('/api/v1/operations/queues')) {
    return SYNTHETIC_QUEUES_VIEW;
  }
  if (pathname.includes('/api/v1/radiology/worklist')) {
    return [];
  }
  return undefined;
}

/**
 * Build the synthetic payload for one versioned API request. Shapes match the
 * real wire contracts of reachable API-backed screens so pages reach a settled
 * screen without a backend. Every payload is deterministic and contains no real
 * patient record, credential or identifier (WEB-10).
 *
 * @param url requested API URL
 * @returns a deterministic, empty JSON-serialisable body
 */
function syntheticBody(url: URL): unknown {
  const { pathname } = url;
  if (pathname.endsWith('/api/v1/appointments')) {
    return url.searchParams.has('site') ? [] : EMPTY_PAGE;
  }
  return (
    syntheticPatientBody(pathname) ??
    syntheticPharmacyBody(pathname) ??
    syntheticAdminBody(pathname) ??
    syntheticClinicalBody(pathname) ??
    {}
  );
}

/**
 * Answer every versioned API request from this page with deterministic, empty
 * synthetic JSON so a loader reaches its `ready` state on the real transport
 * path without a backend or a network timeout (WEB-10).
 *
 * @param route intercepted API request
 */
async function answerSyntheticApi(route: Route): Promise<void> {
  const url = new URL(route.request().url());
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(syntheticBody(url)),
  });
}

/**
 * Switch the document to Arabic through the supported in-page control. The
 * compact band hides that control behind the user menu; the medium and expanded
 * bands expose it in the header, so the locator must follow the width band
 * (WEB-07, UX-01).
 *
 * @param page browser page already showing the English document
 * @param bandWidth measured viewport width that decides the control's location
 */
async function switchToArabic(page: Page, bandWidth: number): Promise<void> {
  if (bandWidth < COMPACT_MAX_WIDTH) {
    await page.getByRole('button', { name: 'User menu' }).click();
  }
  await page.getByRole('button', { name: 'Language' }).click();
}

for (const target of SCAN_TARGETS) {
  const pattern = target.pattern ?? target.path;
  const role = roleForPattern(pattern);
  for (const band of VIEWPORT_BANDS) {
    for (const localeCase of LOCALES) {
      const title = `WCAG 2.2 AA: ${target.name} ${target.path} at ${band.width}px (${localeCase.locale}) [role ${role}]`;
      test(title, async ({ page }: { page: Page }): Promise<void> => {
        const project = test.info().project.name;
        const context = `route ${target.path} | ${band.name} ${band.width}px | ${localeCase.locale}-${localeCase.direction} | project ${project} | role ${role}`;
        await page.addInitScript(
          ({ key, value }: { key: string; value: string }) => {
            (globalThis as unknown as Record<string, unknown>)[key] = value;
          },
          { key: E2E_ROLE_GLOBAL, value: role },
        );
        await page.route('**/api/v1/**', answerSyntheticApi);

        await page.setViewportSize({ width: band.width, height: band.height });
        await page.goto(target.path);

        await expect(page.locator('html'), context).toHaveAttribute('lang', 'en');
        await expect(page.locator('html'), context).toHaveAttribute('dir', 'ltr');
        if (localeCase.locale === 'ar') {
          await switchToArabic(page, band.width);
          await expect(page.locator('html'), context).toHaveAttribute('lang', 'ar');
          await expect(page.locator('html'), context).toHaveAttribute('dir', 'rtl');
        }

        const pathname = await page.evaluate(() => window.location.pathname);
        expect(pathname, `rendered path at ${context}`).toBe(target.path);
        const measuredWidth = await page.evaluate(() => window.innerWidth);
        expect(measuredWidth, `measured width at ${context}`).toBe(band.width);

        await expect(page.locator('main#main'), context).toBeVisible();
        // System notice pages expose an h1 and every state panel an h2, so
        // accept either as the screen title. For ordinary routes, wait until a
        // transient loading or error heading has been replaced before scanning;
        // a state panel is never a result for a different route.
        const heading = page.locator('main#main h1, main#main h2').first();
        await expect(heading, context).toBeVisible();
        if (target.isStateScreen !== true) {
          const substituteHeadings = [...SUBSTITUTE_HEADINGS];
          await expect
            .poll(
              async () => {
                const isStateHeading = await heading.evaluate(
                  (element, headings) =>
                    element.tagName === 'H2' &&
                    headings.includes(element.textContent.trim()),
                  substituteHeadings,
                );
                return !isStateHeading;
              },
              { message: `settled screen at ${context}` },
            )
            .toBe(true);
        }

        const results = await new AxeBuilder({ page }).withTags([...WCAG_22_AA_TAGS]).analyze();
        const blocking = results.violations.filter(
          (violation) => violation.impact === 'serious' || violation.impact === 'critical',
        );
        expect(
          blocking.map((violation) => `${violation.id}: ${violation.help}`),
          `serious/critical WCAG 2.2 AA violations at ${context}`,
        ).toEqual([]);
      });
    }
  }
}
