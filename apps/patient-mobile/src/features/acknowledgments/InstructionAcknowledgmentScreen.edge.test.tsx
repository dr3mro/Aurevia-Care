import { fireEvent, render } from '@testing-library/react-native';

import {
  InstructionAcknowledgmentScreen,
  MESSAGE_FACT_LABELS,
} from './InstructionAcknowledgmentScreen';
import type { DeliveryFacts, InstructionView } from './types';

const ORG = '11111111-1111-1111-1111-111111111111';
const INSTRUCTION = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const PATIENT = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const UNIT = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const NOW = '2026-11-19T12:00:00Z';
const DUE = '2026-11-19T11:00:00Z';
const EMPTY: DeliveryFacts = {
  publication: null,
  dispatch: null,
  firstView: null,
  acknowledgment: null,
};

/** Builds a pending instruction view with caller-controlled title and revision. */
function view(overrides: Partial<InstructionView> = {}): InstructionView {
  return {
    id: INSTRUCTION,
    organizationId: ORG,
    patientId: PATIENT,
    unitId: UNIT,
    revision: 2,
    latestRevision: 2,
    withdrawn: false,
    title: 'Collection instructions',
    request: { revision: 2, dueAt: DUE },
    ...overrides,
  };
}

describe('MSG-05 patient acknowledgment screen edge cases', () => {
  it('renders a very long instruction title as accessible text', async () => {
    const longTitle = 'A'.repeat(500);
    const tree = await render(
      <InstructionAcknowledgmentScreen
        instructions={[view({ title: longTitle })]}
        facts={{ [INSTRUCTION]: EMPTY }}
        isRTL={false}
        now={NOW}
        onFirstView={() => undefined}
        onAcknowledge={() => undefined}
      />,
    );

    expect(tree.getByLabelText(MESSAGE_FACT_LABELS.inbox)).toBeTruthy();
    expect(tree.getByText(longTitle)).toBeTruthy();
    expect(tree.getByText(MESSAGE_FACT_LABELS.revision(2))).toBeTruthy();
    expect(tree.getByLabelText(MESSAGE_FACT_LABELS.inbox).props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ direction: 'ltr' })]),
    );
  });

  it('renders Arabic mixed-script text with RTL direction (UX-01)', async () => {
    const arabicTitle = 'تعليمات ما قبل الإجراء — Preparation ١٢٣';
    const tree = await render(
      <InstructionAcknowledgmentScreen
        instructions={[view({ title: arabicTitle })]}
        facts={{ [INSTRUCTION]: EMPTY }}
        isRTL
        now={NOW}
        onFirstView={() => undefined}
        onAcknowledge={() => undefined}
      />,
    );

    expect(tree.getByText(arabicTitle)).toBeTruthy();
    expect(tree.getByLabelText(MESSAGE_FACT_LABELS.inbox).props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ direction: 'rtl' })]),
    );
    expect(tree.getByText(MESSAGE_FACT_LABELS.overdue)).toBeTruthy();
  });

  it('reports first view once for the same Arabic-titled instruction across rerenders', async () => {
    const seen: [string, number][] = [];
    let acknowledged: [string, number] | null = null;
    const arabicInstruction = view({
      id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      title: 'تعليمات الصيام قبل الفحص',
    });
    const tree = await render(
      <InstructionAcknowledgmentScreen
        instructions={[arabicInstruction]}
        facts={{ [arabicInstruction.id]: EMPTY }}
        isRTL
        now={NOW}
        onFirstView={(id, revision) => {
          seen.push([id, revision]);
        }}
        onAcknowledge={(id, revision) => {
          acknowledged = [id, revision];
        }}
      />,
    );

    expect(seen).toEqual([[arabicInstruction.id, 2]]);

    await tree.rerender(
      <InstructionAcknowledgmentScreen
        instructions={[arabicInstruction]}
        facts={{ [arabicInstruction.id]: EMPTY }}
        isRTL
        now={NOW}
        onFirstView={(id, revision) => {
          seen.push([id, revision]);
        }}
        onAcknowledge={(id, revision) => {
          acknowledged = [id, revision];
        }}
      />,
    );

    expect(seen).toEqual([[arabicInstruction.id, 2]]);
    expect(tree.getByText('تعليمات الصيام قبل الفحص')).toBeTruthy();
    fireEvent.press(tree.getByLabelText(MESSAGE_FACT_LABELS.acknowledge(2)));
    expect(acknowledged).toEqual([arabicInstruction.id, 2]);
  });
});
