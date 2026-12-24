/**
 * Patient identity/banner summary for the chart workspace. Displays synthetic or
 * API-backed identity fields with mixed-script-safe name rendering.
 */
import type { ReactNode } from 'react';
import { Button } from '../../components/Button';
import { MixedScriptText } from '../../components/MixedScriptText';
import { displayLocalName, formatCivilDate } from '../../i18n/format';
import type { Locale } from '../../i18n/messages';
import { useTheme } from '../../theme/ThemeProvider';
import type { PatientSummary } from './domain';
import { chartText, verificationMessageKey } from './messages';

/** Props for the patient identity banner (CLN-03, UX-01). */
export interface PatientBannerProps {
  summary: PatientSummary;
  locale: Locale;
  /** Opaque local patient identifier shown beside the name; absent hides it. */
  patientId?: string | undefined;
  /** Rendered only when the hosting page owns a real order-creation route. */
  onNewOrder?: (() => void) | undefined;
  /** Rendered only when the hosting page owns a real prescribing route. */
  onPrescribe?: (() => void) | undefined;
}

interface ChipStyle {
  display: 'inline-flex';
  alignItems: 'center';
  gap: string;
  paddingBlock: string;
  paddingInline: string;
  border: string;
  borderRadius: string;
  color: string;
  background: string;
}

/**
 * Demographic segments that have a real wire value, in display order. Each
 * segment carries a stable key so the separators between them are keyed by
 * content, never by position.
 */
function demographicSegments(
  summary: PatientSummary,
  locale: Locale,
  patientId: string | undefined,
): readonly { key: string; node: ReactNode }[] {
  const segments: { key: string; node: ReactNode }[] = [];
  if (patientId !== undefined) {
    segments.push({
      key: 'patient-id',
      node: (
        <span>
          {chartText(locale, 'patientId')}: <code dir="ltr">{patientId}</code>
        </span>
      ),
    });
  }
  if (summary.age !== undefined) {
    segments.push({ key: 'age', node: <span>{summary.age}</span> });
  }
  if (summary.sex !== undefined) {
    segments.push({
      key: 'sex',
      node: <MixedScriptText text={summary.sex} lang={locale} />,
    });
  }
  if (summary.dateOfBirth !== undefined) {
    const dateOfBirth = summary.dateOfBirth;
    segments.push({
      key: 'born',
      node: (
        <span>
          {chartText(locale, 'born')}{' '}
          <time dateTime={dateOfBirth}>{formatCivilDate(dateOfBirth, locale)}</time>
        </span>
      ),
    });
  }
  if (summary.mrn !== '') {
    segments.push({
      key: 'mrn',
      node: (
        <span>
          {chartText(locale, 'mrn')} <bdi dir="ltr">{summary.mrn}</bdi> (
          {chartText(locale, 'issuer')}:{' '}
          <MixedScriptText text={summary.mrnIssuer} lang={locale} />)
        </span>
      ),
    });
  }
  return segments;
}

/** Allergy chip; reaction and verification segments appear only when carried. */
function AllergyChip({
  allergy,
  locale,
  style,
}: {
  allergy: NonNullable<PatientSummary['allergy']>;
  locale: Locale;
  style: ChipStyle;
}) {
  const detail: { key: string; node: ReactNode }[] = [];
  if (allergy.reaction !== undefined) {
    detail.push({
      key: 'reaction',
      node: (
        <span>
          {chartText(locale, 'reaction')}:{' '}
          <MixedScriptText text={allergy.reaction} lang={locale} />
        </span>
      ),
    });
  }
  if (allergy.verification !== undefined) {
    detail.push({
      key: 'verification',
      node: <span>{chartText(locale, verificationMessageKey[allergy.verification])}</span>,
    });
  }
  return (
    <span data-testid="allergy-chip" role="note" style={style}>
      <span aria-hidden="true">⚠</span>
      {chartText(locale, 'allergy')}: <MixedScriptText text={allergy.display} lang={locale} />
      {detail.length === 0 ? null : (
        <>
          {' ('}
          {detail.flatMap((part, index) =>
            index === 0
              ? [<span key={part.key}>{part.node}</span>]
              : [
                  <span key={`sep-${part.key}`} aria-hidden="true">
                    {', '}
                  </span>,
                  <span key={part.key}>{part.node}</span>,
                ],
          )}
          {')'}
        </>
      )}
    </span>
  );
}

/** Order/prescribe actions, shown only for handlers the host page supplies. */
function BannerActions({
  locale,
  onNewOrder,
  onPrescribe,
}: {
  locale: Locale;
  onNewOrder: (() => void) | undefined;
  onPrescribe: (() => void) | undefined;
}) {
  if (onNewOrder === undefined && onPrescribe === undefined) {
    return null;
  }
  return (
    <span className="cluster" style={{ marginInlineStart: 'auto' }}>
      {onNewOrder === undefined ? null : (
        <Button onClick={onNewOrder}>{chartText(locale, 'newOrder')}</Button>
      )}
      {onPrescribe === undefined ? null : (
        <Button variant="secondary" onClick={onPrescribe}>
          {chartText(locale, 'prescribe')}
        </Button>
      )}
    </span>
  );
}

/**
 * Present the patient identity, demographics and alert chips above the chart.
 * Every segment is conditional on a real wire value: age, sex, reaction,
 * verification and results count are omitted when the API does not carry
 * them, and the order/prescribe actions appear only when the host page
 * supplies real handlers. Allergy, language and results chips carry a word
 * and a distinct glyph as well as status-token colour, because colour alone
 * cannot carry clinical meaning (WCAG 1.4.1).
 */
export function PatientBanner({
  summary,
  locale,
  patientId,
  onNewOrder,
  onPrescribe,
}: PatientBannerProps) {
  const { tokens } = useTheme();
  const chipStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingBlock: tokens.spacing.sm,
    paddingInline: tokens.spacing.md,
    border: `2px solid ${tokens.border}`,
    borderRadius: tokens.spacing.md,
    color: tokens.foreground,
    background: tokens.background,
  } as const;
  const toneChip = (tone: { surface: string; border: string }): ChipStyle => ({
    ...chipStyle,
    border: `2px solid ${tone.border}`,
    background: tone.surface,
  });
  const demographics = demographicSegments(summary, locale, patientId);

  return (
    <section
      className="page"
      data-part="patient-banner"
      aria-label={chartText(locale, 'patientBanner')}
      style={{
        maxInlineSize: 'none',
        display: 'grid',
        gap: tokens.spacing.md,
        background: tokens.background,
        color: tokens.foreground,
      }}
    >
      <h3
        style={{
          marginBlock: 0,
          fontSize: 'var(--sc-font-size-heading-md, 1.5rem)',
          minInlineSize: 0,
          overflowWrap: 'anywhere',
        }}
      >
        <MixedScriptText text={displayLocalName(summary.name, locale)} lang={locale} />
      </h3>
      <p className="cluster" data-part="demographics" style={{ marginBlock: 0 }}>
        {demographics.flatMap((segment, index) =>
          index === 0
            ? [<span key={segment.key}>{segment.node}</span>]
            : [
                <span key={`sep-${segment.key}`} aria-hidden="true">
                  ·
                </span>,
                <span key={segment.key}>{segment.node}</span>,
              ],
        )}
      </p>
      <div className="cluster" data-part="chips">
        {summary.allergy === undefined ? null : (
          <AllergyChip
            allergy={summary.allergy}
            locale={locale}
            style={toneChip(tokens.status.critical)}
          />
        )}
        {summary.language === undefined ? null : (
          <span data-testid="language-chip" role="note" style={toneChip(tokens.status.info)}>
            <span aria-hidden="true">◍</span>
            {chartText(locale, 'language')}:{' '}
            {chartText(locale, summary.language === 'en' ? 'languageEn' : 'languageAr')}
          </span>
        )}
        {summary.resultsToReview === undefined || summary.resultsToReview === 0 ? null : (
          <span data-testid="results-chip" role="note" style={toneChip(tokens.status.warning)}>
            <span aria-hidden="true">!</span>
            {summary.resultsToReview} {chartText(locale, 'resultsToReview')}
          </span>
        )}
        <BannerActions locale={locale} onNewOrder={onNewOrder} onPrescribe={onPrescribe} />
      </div>
    </section>
  );
}
