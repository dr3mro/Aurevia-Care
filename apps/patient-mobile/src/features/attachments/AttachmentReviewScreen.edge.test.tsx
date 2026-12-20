/**
 * Edge-case coverage for the attachment review screen (PAT-01, PAT-02, UX-01).
 * Exercises only behavior the screen has today: long mixed Arabic/Latin content,
 * RTL/LTR alignment on data-bearing nodes, and 200% font-scale actionability.
 * Cases with no screen behavior (network/error states, text input, AppState,
 * logging) are intentionally not asserted and are recorded in task notes.
 */
import { jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import type { RenderResult } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { sha256Hex } from './domain';
import type { PendingAttachment } from './domain';
import { AttachmentReviewScreen } from './AttachmentReviewScreen';
import type { AttachmentReviewScreenProps } from './AttachmentReviewScreen';

type WindowClass = 'compact' | 'regular' | 'large';

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface WindowSize {
  width: number;
  height: number;
  scale: number;
  fontScale: number;
}

const mockInsets: Insets = { top: 12, right: 24, bottom: 36, left: 48 };
const LONG_ARABIC =
  'مرفق-اصطناعي-طويل-جداً-بدون-مسافات-'.repeat(6) +
  ' وصف عربي طويل لمؤسسة ومنشأة ووحدة رعاية افتراضية للاختبار فقط ';
const LONG_LATIN_TOKEN = 'SYNTHETIC-LONG-LATIN-TOKEN-WITHOUT-SPACES-'.repeat(6);
const LONG_UNIT: AttachmentReviewScreenProps['activeUnit'] = {
  organizationId: `${LONG_ARABIC} ORG-${LONG_LATIN_TOKEN}`,
  facilityCode: `${LONG_ARABIC} FAC-${LONG_LATIN_TOKEN}`,
  unitName: `${LONG_ARABIC} UNIT-${LONG_LATIN_TOKEN}`,
};
const LONG_UPLOADED_AT = `2026-11-19T12:00:00Z-synthetic-edge-${LONG_LATIN_TOKEN}`;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

let mockWindowClass: WindowClass = 'compact';
let mockWindow: WindowSize = { width: 390, height: 844, scale: 2, fontScale: 1 };

jest.mock('../../app/layout/useWindowClass', () => ({
  windowClassFor: (): WindowClass => mockWindowClass,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: (): Insets => mockInsets,
}));

function bytes(prefix: readonly number[], length: number): Uint8Array {
  const result = new Uint8Array(prefix.length + length);
  result.set(prefix);
  return result;
}

function fixture(overrides: Partial<PendingAttachment> = {}): PendingAttachment {
  const payload = bytes(PDF_MAGIC, 32);
  return {
    id: 'file-1',
    declaredMimeType: 'application/pdf',
    bytes: payload,
    declaredSha256: sha256Hex(payload),
    scanState: 'clean',
    unitId: 'unit-1',
    uploadedAt: LONG_UPLOADED_AT,
    senderSubject: 'synthetic-patient',
    ...overrides,
  };
}

/** Merge a React Native style prop (an object or an array) into one object. */
function styleOf(element: { props: { style?: unknown } }): Record<string, unknown> {
  const style = element.props.style;
  const list = Array.isArray(style) ? style : [style];
  return Object.assign({}, ...list.filter(Boolean)) as Record<string, unknown>;
}

/** Assert that no rendered text node is shrunk, capped or clipped by props. */
function expectUnclippedText(rendered: RenderResult): void {
  const nodes = rendered.root?.queryAll((node) => node.type === 'Text') ?? [];
  expect(nodes.length).toBeGreaterThan(0);
  for (const node of nodes) {
    expect(node.props.numberOfLines).toBeUndefined();
    expect(node.props.maxFontSizeMultiplier).toBeUndefined();
    expect(node.props.adjustsFontSizeToFit).toBeUndefined();
    expect(node.props.allowFontScaling).not.toBe(false);
  }
}

async function screen(
  overrides: Partial<AttachmentReviewScreenProps> = {},
): Promise<RenderResult> {
  const props: AttachmentReviewScreenProps = {
    locale: 'en',
    activeUnit: LONG_UNIT,
    activeUnitId: 'unit-1',
    pending: [fixture()],
    publicationAuthorized: true,
    onRemove: () => undefined,
    onReplace: () => undefined,
    onDownload: () => undefined,
    onSend: () => undefined,
    ...overrides,
  };
  return render(<AttachmentReviewScreen {...props} />);
}

describe('AttachmentReviewScreen edge cases', () => {
  beforeEach(() => {
    mockWindowClass = 'compact';
    mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
    jest.spyOn(Dimensions, 'get').mockImplementation(() => mockWindow);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders very long Arabic and Latin recipient and provenance content without clipping', async () => {
    mockWindowClass = 'large';
    mockWindow = { width: 844, height: 390, scale: 2, fontScale: 2 };

    const view = await screen({
      locale: 'ar',
      pending: [fixture(), fixture({ id: 'file-other', unitId: 'unit-2' })],
    });

    expect(view.getByTestId('recipient-organization').children.join('')).toContain(
      LONG_UNIT.organizationId,
    );
    expect(view.getByTestId('recipient-facility').children.join('')).toContain(
      LONG_UNIT.facilityCode,
    );
    expect(view.getByTestId('recipient-unit-name').children.join('')).toContain(LONG_UNIT.unitName);
    expect(view.getByTestId('provenance-file-1').children.join('')).toContain(LONG_UPLOADED_AT);
    expect(view.getByTestId('hidden-other-unit')).toBeTruthy();
    expectUnclippedText(view);
  });

  it('mirrors RTL and LTR alignment on data-bearing long-content nodes', async () => {
    const rtl = await screen({ locale: 'ar' });

    expect(styleOf(rtl.getByTestId('attachment-review')).direction).toBe('rtl');
    expect(styleOf(rtl.getByTestId('attachment-review-content')).direction).toBeUndefined();
    for (const testId of [
      'pending-heading',
      'recipient-organization',
      'recipient-facility',
      'recipient-unit-name',
      'provenance-file-1',
      'send-hint',
    ]) {
      expect(styleOf(rtl.getByTestId(testId)).textAlign).toBe('right');
    }
    expect(rtl.getByTestId('recipient-organization').children.join('')).toContain(
      LONG_UNIT.organizationId,
    );
    expect(rtl.getByTestId('recipient-facility').children.join('')).toContain(
      LONG_UNIT.facilityCode,
    );
    expect(rtl.getByTestId('recipient-unit-name').children.join('')).toContain(
      LONG_UNIT.unitName,
    );
    expect(rtl.getByTestId('provenance-file-1').children.join('')).toContain(LONG_UPLOADED_AT);

    const ltr = await screen({ locale: 'en' });
    expect(styleOf(ltr.getByTestId('attachment-review')).direction).toBe('ltr');
    expect(styleOf(ltr.getByTestId('attachment-review-content')).direction).toBeUndefined();
    for (const testId of [
      'pending-heading',
      'recipient-organization',
      'recipient-facility',
      'recipient-unit-name',
      'provenance-file-1',
      'send-hint',
    ]) {
      expect(styleOf(ltr.getByTestId(testId)).textAlign).toBe('left');
    }
  });

  it('keeps controls actionable at 200% font scale with long content', async () => {
    mockWindowClass = 'large';
    mockWindow = { width: 844, height: 390, scale: 2, fontScale: 2 };
    const calls = { remove: 0, replace: 0, download: 0, send: 0 };
    const handlers = {
      onRemove: (): void => {
        calls.remove += 1;
      },
      onReplace: (): void => {
        calls.replace += 1;
      },
      onDownload: (): void => {
        calls.download += 1;
      },
      onSend: (): void => {
        calls.send += 1;
      },
    };

    const clean = await screen({ pending: [fixture()], ...handlers });
    fireEvent.press(clean.getByTestId('download-file-1'));
    fireEvent.press(clean.getByTestId('send'));

    const failed = await screen({ pending: [fixture({ scanState: 'failed' })], ...handlers });
    fireEvent.press(failed.getByTestId('remove-file-1'));
    fireEvent.press(failed.getByTestId('replace-file-1'));

    expect(calls).toEqual({ remove: 1, replace: 1, download: 1, send: 1 });
    expectUnclippedText(failed);
  });
});
