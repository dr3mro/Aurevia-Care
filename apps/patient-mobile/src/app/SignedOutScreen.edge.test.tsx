/**
 * Edge-case acceptance for the signed-out destination (PAT-01, UX-01).
 *
 * Proves the existing session-expired screen keeps its real Arabic content and
 * right-to-left direction, and remains readable at 200% system text size. The
 * screen is presentational (no network, input, AppState or logging), so the
 * offline/HTTP-error/background cases named in the task are not assertable here
 * and are recorded as not applicable in the task notes.
 */
import { jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { appText } from './messages';
import { SignedOutScreen } from './SignedOutScreen';

describe('SignedOutScreen edge cases', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the real Arabic session message with right-to-left direction', async () => {
    const onSignIn = jest.fn();
    const view = await render(<SignedOutScreen locale="ar" onSignIn={onSignIn} />);

    expect(view.getByTestId('signed-out-title')).toHaveTextContent(appText('ar', 'signedOutTitle'));
    expect(view.getByTestId('signed-out-body')).toHaveTextContent(appText('ar', 'signedOutBody'));

    const contentStyle = Object.assign(
      {},
      ...(Array.isArray(view.getByTestId('signed-out-content').props.style)
        ? (view.getByTestId('signed-out-content').props.style as unknown[])
        : [view.getByTestId('signed-out-content').props.style]
      ).filter(Boolean),
    ) as Record<string, unknown>;
    expect(contentStyle.direction).toBe('rtl');

    expect(view.getByTestId('signed-out-title').props.accessibilityLanguage).toBe('ar');
    expect(view.getByTestId('signed-out-body').props.accessibilityLanguage).toBe('ar');
    const control = view.getByTestId('sign-in-action');
    expect(control.props.accessibilityLabel).toBe(appText('ar', 'signIn'));
    expect(control.props.accessibilityLanguage).toBe('ar');

    await fireEvent.press(control);
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('keeps the full session message readable at 200% system text size', async () => {
    jest.spyOn(Dimensions, 'get').mockImplementation(
      () => ({ width: 390, height: 844, scale: 2, fontScale: 2 }) as ReturnType<typeof Dimensions.get>,
    );
    const onSignIn = jest.fn();
    const view = await render(<SignedOutScreen locale="en" onSignIn={onSignIn} />);

    expect(view.getByTestId('signed-out-title')).toHaveTextContent(appText('en', 'signedOutTitle'));
    expect(view.getByTestId('signed-out-body')).toHaveTextContent(appText('en', 'signedOutBody'));

    for (const testId of ['signed-out-title', 'signed-out-body']) {
      const text = view.getByTestId(testId);
      expect(text.props.numberOfLines).toBeUndefined();
      expect(text.props.maxFontSizeMultiplier).toBeUndefined();
      expect(text.props.allowFontScaling).not.toBe(false);
    }

    const control = view.getByTestId('sign-in-action');
    expect(control.props.accessibilityLabel).toBe(appText('en', 'signIn'));
    await fireEvent.press(control);
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });
});
