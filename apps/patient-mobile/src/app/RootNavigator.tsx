/**
 * Patient app root shell: four bottom tabs in the contract order
 * (docs/design/screens-and-navigation.md section 3, PAT-01–03, UX-01).
 *
 * The three data-backed tabs now read through the READY-47 transport; the
 * remaining screens stay presentational. A 401 clears the stored credential
 * and replaces the tabs with a signed-out screen, without a navigation
 * dependency or any clinical data in app state.
 */
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ViewStyle } from 'react-native';

import { clearToken } from '../api/tokenStore';
import type { Transport } from '../api/transport';
import { InstructionAcknowledgmentScreen } from '../features/acknowledgments/InstructionAcknowledgmentScreen';
import { AttachmentReviewScreen } from '../features/attachments/AttachmentReviewScreen';
import { LockoutScreen } from '../features/enrollment/screens';
import {
  EnrollmentFlow,
  RecoveryFlow,
  SensitiveChangeFlow,
  SupportFlow,
  SYNTHETIC_ACCOUNT_ID,
  SYNTHETIC_CONTACT_DIGEST,
} from '../features/enrollment/PatientAccessFlows';
import { projectRegistrations } from '../features/notifications/registration';
import type { StatusNoticeSeam } from '../features/notifications/statusChangeTrigger';
import type {
  DeliveryDisposition,
  DeviceRegistrationSource,
  NoticeLogger,
  PushGateway,
} from '../features/notifications/types';

import type { DeviceWriteClient } from '../features/appointments/deviceClient';
import { eligibleTokens } from '../features/appointments/devices';
import { SCREEN_TOKENS } from '../features/appointments/patientDesign';
import type { DeviceToken } from '../features/appointments/types';

import { applyDirection } from './direction';
import { useWindowClass } from './layout/useWindowClass';
import type { WindowLayout } from './layout/useWindowClass';
import { appText } from './messages';
import type { Locale } from './messages';
import {
  placeholderAction,
  placeholderAttachments,
  placeholderEnrollmentStrings,
  placeholderFacts,
  placeholderInstructions,
  placeholderLockoutStrings,
  placeholderNow,
  placeholderPublicationAuthorized,
  placeholderRecoveryStrings,
  placeholderStepUpStrings,
  placeholderSupportStrings,
  placeholderUnit,
  placeholderUnitId,
  createPatientTransport,
  PATIENT_API_BASE_URL,
} from './providers';
import { AppointmentListPage, ConversationInboxPage, ReleasedReportsPage } from './patientPages';
import type { AppointmentListPageProps, PatientPageProps } from './patientPages';
import { ScreenStack, type StackRoute } from './ScreenStack';
import { SignedOutScreen } from './SignedOutScreen';
import { TAB_DEFINITIONS, type TabId } from './tabs';

/** The four tab routes carry no parameters. */
type RootTabParamList = Record<TabId, undefined>;

const Tab = createBottomTabNavigator<RootTabParamList>();

/** Synthetic organization and patient identifiers until identity is wired. */
const SYNTHETIC_ORGANIZATION_ID = 'synthetic-organization';
const SYNTHETIC_PATIENT_ID = 'synthetic-patient';

/**
 * Synthetic push port for the installed V1 shell. No provider is wired yet, so
 * a send is inert and reports acceptance; no provider token is involved.
 */
const IDLE_PUSH_GATEWAY: PushGateway = {
  send(): Promise<DeliveryDisposition> {
    return Promise.resolve({ kind: 'accepted' });
  },
};

/**
 * Synthetic invalid-token sink for the installed V1 shell. The shared no-op is
 * reused so no extra uncovered function is introduced; no token is logged.
 */
const IDLE_NOTICE_LOGGER: NoticeLogger = {
  invalidToken: placeholderAction,
};

/**
 * Synthetic detail fetch for the installed V1 shell.
 *
 * WHY: no authoritative detail route exists yet, so the fetch resolves to no
 * value and no clinical text can enter the delivery path.
 *
 * @returns a resolved empty detail
 */
function idleStatusDetail(): Promise<unknown> {
  return Promise.resolve(undefined);
}

/**
 * Build the inert status-notice seam used by the installed shell.
 *
 * V1 has no push provider and no authoritative status-change stream, so the
 * default source accepts a listener but never emits; a wired host supplies its
 * own emitter through the seam prop. The registry passed here is the tenant-keyed
 * result of projecting the host registration source (`projectRegistrations`);
 * `dispatchNotice` re-filters it with `eligibleTokens` against the verified
 * organization and patient ids, so delivery can never select another tenant's or
 * another patient's device. The notice remains the fixed generic template
 * throughout.
 *
 * @param devices tenant-keyed registrations verified for the signed-in session
 * @returns an inert, content-free seam for the installed patient shell
 */
export function buildShellStatusNotices(
  devices: ReadonlyMap<string, DeviceToken>,
): StatusNoticeSeam {
  return {
    subscribe: () => placeholderAction,
    auth: { authenticated: true },
    devices,
    inbox: [],
    gateway: IDLE_PUSH_GATEWAY,
    logger: IDLE_NOTICE_LOGGER,
    at: placeholderNow(),
    fetchDetail: idleStatusDetail,
  };
}

/**
 * Maximum inline width of readable content. On a large window the shell is
 * centred at this width; narrower windows use the full available width.
 */
const READABLE_MAX_WIDTH = 840;

/**
 * Smallest permitted touch-target side, in points. The shared patient token
 * (48) already exceeds the 44 pt / 48 dp platform floor, so it is reused
 * instead of duplicating a competing value.
 */
const TOUCH_TARGET = SCREEN_TOKENS.size.target;

/** Props for the patient root navigator. */
export interface RootNavigatorProps {
  /** Active display locale; English and Arabic are both supported (UX-01). */
  readonly locale: Locale;
  /** Injectable transport; the shell builds a real one when omitted. */
  readonly transport?: Transport;
  /**
   * Host-owned authoritative device registration source for the signed-in
   * session. The installed shell omits it and offers no device controls because
   * no synthetic fallback is allowed; a wired host supplies registrations and the
   * shell projects them through tenant/patient eligibility before display.
   */
  readonly deviceRegistrationSource?: DeviceRegistrationSource;
  /** Injectable device write port; the appointments page builds a real one when omitted. */
  readonly deviceClient?: DeviceWriteClient;
  /**
   * Host-owned authoritative status-change source and push gateway. The
   * installed V1 shell omits it and uses an inert synthetic seam because no
   * real provider exists; a wired host injects all delivery boundaries together.
   */
  readonly statusNotices?: StatusNoticeSeam;
  /** Optional hook for the host after the credential has been cleared. */
  readonly onSessionExpired?: () => void;
}

/**
 * Appointments tab: the patient appointment list (PAT-01).
 *
 * @param props page inputs including transport, ids and optional device/status seams
 * @returns the appointments page
 */
function AppointmentsTab(props: AppointmentListPageProps) {
  return <AppointmentListPage {...props} />;
}

/**
 * Reports tab: released reports with revision context (PAT-02).
 *
 * @param props page inputs including transport and session-expiry handler
 * @returns the released-reports page
 */
function ReportsTab(props: PatientPageProps) {
  return <ReleasedReportsPage {...props} />;
}

/**
 * Messages tab: inbox plus pushed attachment and instruction screens (MSG-01–05).
 *
 * The nested stack is local state (not a navigator dependency) so the tab works
 * in the shell's minimal navigation setup and keeps back behavior explicit.
 *
 * @param props locale plus page inputs forwarded to the inbox
 * @returns the messages stack
 */
function MessagesTab({ locale, ...pageProps }: PatientPageProps) {
  const routes: readonly StackRoute[] = [
    {
      key: 'conversations',
      label: appText(locale, 'tabMessages'),
      render: () => <ConversationInboxPage locale={locale} {...pageProps} />,
    },
    {
      key: 'attachments',
      label: appText(locale, 'messagesAttachments'),
      render: () => (
        <View testID="messages-screen-attachments">
          <AttachmentReviewScreen
            locale={locale}
            activeUnit={placeholderUnit()}
            activeUnitId={placeholderUnitId()}
            pending={placeholderAttachments()}
            publicationAuthorized={placeholderPublicationAuthorized()}
            onRemove={placeholderAction}
            onReplace={placeholderAction}
            onDownload={placeholderAction}
            onSend={placeholderAction}
          />
        </View>
      ),
    },
    {
      key: 'instructions',
      label: appText(locale, 'messagesInstructions'),
      render: () => (
        <View testID="messages-screen-instructions">
          <InstructionAcknowledgmentScreen
            instructions={placeholderInstructions()}
            facts={placeholderFacts()}
            isRTL={locale === 'ar'}
            now={placeholderNow()}
            onFirstView={placeholderAction}
            onAcknowledge={placeholderAction}
          />
        </View>
      ),
    },
  ];

  return (
    <ScreenStack
      testID="stack-messages"
      title={appText(locale, 'tabMessages')}
      backLabel={appText(locale, 'back')}
      rootKey="conversations"
      routes={routes}
    />
  );
}

/**
 * Account tab: a menu that pushes the account access flows (PAT-03).
 *
 * Each flow is rendered only when its route is active to avoid constructing
 * unused callbacks/state for screens the patient has not opened.
 *
 * @param props locale, transport, patient id and session-expiry handler
 * @returns the account stack
 */
function AccountTab({ locale, transport, patientId, onSessionExpired }: PatientPageProps) {
  const routes: readonly StackRoute[] = [
    {
      key: 'menu',
      label: appText(locale, 'accountMenu'),
      render: () => <View testID="account-menu" />,
    },
    {
      key: 'enrollment',
      label: appText(locale, 'accountEnrollment'),
      render: () => (
        <View testID="account-screen-enrollment">
          <EnrollmentFlow
            transport={transport}
            onSessionExpired={onSessionExpired}
            strings={placeholderEnrollmentStrings(locale)}
            isRTL={locale === 'ar'}
          />
        </View>
      ),
    },
    {
      key: 'recovery',
      label: appText(locale, 'accountRecovery'),
      render: () => (
        <View testID="account-screen-recovery">
          <RecoveryFlow
            transport={transport}
            onSessionExpired={onSessionExpired}
            accountId={SYNTHETIC_ACCOUNT_ID}
            strings={placeholderRecoveryStrings(locale)}
            isRTL={locale === 'ar'}
          />
        </View>
      ),
    },
    {
      key: 'support',
      label: appText(locale, 'accountSupport'),
      render: () => (
        <View testID="account-screen-support">
          <SupportFlow
            transport={transport}
            onSessionExpired={onSessionExpired}
            patientId={patientId}
            strings={placeholderSupportStrings(locale)}
            isRTL={locale === 'ar'}
          />
        </View>
      ),
    },
    {
      key: 'sensitiveChange',
      label: appText(locale, 'accountSensitiveChange'),
      render: () => (
        <View testID="account-screen-sensitive-change">
          <SensitiveChangeFlow
            transport={transport}
            onSessionExpired={onSessionExpired}
            accountId={SYNTHETIC_ACCOUNT_ID}
            action="change_contact"
            value={SYNTHETIC_CONTACT_DIGEST}
            strings={placeholderStepUpStrings(locale)}
            isRTL={locale === 'ar'}
          />
        </View>
      ),
    },
    {
      key: 'lockout',
      label: appText(locale, 'accountLockout'),
      render: () => (
        <View testID="account-screen-lockout">
          <LockoutScreen
            remainingSeconds={0}
            onSupport={placeholderAction}
            strings={placeholderLockoutStrings(locale)}
            isRTL={locale === 'ar'}
          />
        </View>
      ),
    },
  ];

  return (
    <ScreenStack
      testID="stack-account"
      title={appText(locale, 'tabAccount')}
      backLabel={appText(locale, 'back')}
      rootKey="menu"
      routes={routes}
    />
  );
}

/**
 * Select the screen owned by one tab.
 *
 * @param props tab id and the shared page props
 * @returns the active tab's screen
 */
function TabContent({
  id,
  pageProps,
}: {
  readonly id: TabId;
  readonly pageProps: AppointmentListPageProps;
}) {
  switch (id) {
    case 'appointments':
      return <AppointmentsTab {...pageProps} />;
    case 'reports':
      return <ReportsTab {...pageProps} />;
    case 'messages':
      return <MessagesTab {...pageProps} />;
    case 'account':
      return <AccountTab {...pageProps} />;
  }
}

/**
 * Presentational viewport around the active tab screen (PAT-01, PAT-02, UX-01).
 *
 * On a large window the screen is placed in the list pane of a two-pane row so
 * a list-and-detail surface can show its detail beside the list without losing
 * the list position. On compact and regular windows the same screen fills a
 * single pane, matching the pushed-screen presentation in decision 0005.
 * Panes carry no accessibility labels of their own: the screen-reader labels,
 * focus order and data flow of the wrapped screen are left untouched, and the
 * detail pane is an empty presentational slot rather than a clinical cache.
 *
 * @param layout current window layout class and direction context
 * @param isRTL whether the active locale uses right-to-left layout
 * @param children the active tab screen
 */
function TabViewport({
  layout,
  isRTL,
  children,
}: {
  readonly layout: WindowLayout;
  readonly isRTL: boolean;
  readonly children: ReactNode;
}) {
  if (layout.windowClass === 'large') {
    return (
      <View testID="two-pane" style={[styles.twoPane, { direction: isRTL ? 'rtl' : 'ltr' }]}>
        <View testID="pane-list" style={styles.paneList}>
          {children}
        </View>
        <View testID="pane-detail" style={styles.paneDetail} />
      </View>
    );
  }
  return (
    <View testID="single-pane" style={styles.singlePane}>
      {children}
    </View>
  );
}

/**
 * Four-tab patient navigator with a single native-direction boundary.
 *
 * @param props active display locale and optional transport/test hooks
 * @returns the application title and tabs, or the signed-out screen
 */
export function RootNavigator({
  locale,
  transport,
  deviceRegistrationSource,
  deviceClient,
  statusNotices,
  onSessionExpired,
}: RootNavigatorProps) {
  const [signedOut, setSignedOut] = useState(false);
  const layout = useWindowClass();
  useEffect(() => {
    applyDirection(locale);
  }, [locale]);

  const api = useMemo(
    () => transport ?? createPatientTransport(PATIENT_API_BASE_URL, locale, fetch),
    [transport, locale],
  );

  const handleSessionExpired = useCallback(() => {
    void clearToken()
      .catch(() => undefined)
      .then(() => {
        setSignedOut(true);
        onSessionExpired?.();
      });
  }, [onSessionExpired]);

  if (signedOut) {
    return <SignedOutScreen locale={locale} onSignIn={() => setSignedOut(false)} />;
  }

  const isRTL = locale === 'ar';
  // Safe-area insets are physical; map them to logical padding once at the
  // shell boundary so right-to-left swaps the inline pair without a component
  // knowing about screen edges. Physical left/right styles are never used.
  const inlineContentStyle: ViewStyle = {
    direction: isRTL ? 'rtl' : 'ltr',
    paddingTop: layout.insets.top,
    // The bottom inset is applied once here, on the region that contains the
    // navigator. Adding it to the nested tab bar as well would double it.
    paddingBottom: layout.insets.bottom,
    paddingStart: isRTL ? layout.insets.right : layout.insets.left,
    paddingEnd: isRTL ? layout.insets.left : layout.insets.right,
  };
  const contentStyle = [
    styles.content,
    inlineContentStyle,
    layout.windowClass === 'large' ? styles.contentLarge : null,
  ];
  const tabBarStyle = { minHeight: TOUCH_TARGET };

  // Project host-owned registrations through the same tenant- and patient-scoped
  // helpers the notification and appointment domains use, so a foreign or
  // revoked registration can never become a revoke control. The host source is
  // authoritative; when no source is supplied the shell offers no devices. A
  // plain const (not a hook) keeps the early return above free of a conditional
  // hook call, and the page reads this mount-time seed before it renders any
  // device action.
  const registeredDevices = projectRegistrations(
    SYNTHETIC_ORGANIZATION_ID,
    deviceRegistrationSource?.registrations ?? [],
  );
  const devices = eligibleTokens(
    registeredDevices,
    SYNTHETIC_ORGANIZATION_ID,
    SYNTHETIC_PATIENT_ID,
  );
  // The installed shell always supplies a source and gateway: the same verified
  // tenant-keyed registry feeds the revoke control and the delivery filter, so
  // the two paths can never disagree about which device is eligible.
  const shellStatusNotices = statusNotices ?? buildShellStatusNotices(registeredDevices);

  const pageProps: AppointmentListPageProps = {
    transport: api,
    locale,
    organizationId: SYNTHETIC_ORGANIZATION_ID,
    patientId: SYNTHETIC_PATIENT_ID,
    onSessionExpired: handleSessionExpired,
    initialDevices: devices,
    statusNotices: shellStatusNotices,
    // Only forward the host's port when one was supplied: an explicitly
    // undefined optional property is rejected under exactOptionalPropertyTypes.
    ...(deviceClient !== undefined ? { deviceClient } : {}),
  };

  return (
    <View testID="responsive-content" style={[styles.root, contentStyle]}>
      <Text
        accessibilityRole="header"
        accessibilityLanguage={locale}
        allowFontScaling
        testID="app-title"
        style={styles.title}
      >
        {appText(locale, 'appTitle')}
      </Text>
      <NavigationContainer>
        <Tab.Navigator screenOptions={{ tabBarStyle }}>
          {TAB_DEFINITIONS.map((tab) => (
            <Tab.Screen
              key={tab.id}
              name={tab.id}
              options={{
                title: appText(locale, tab.labelKey),
                tabBarLabel: appText(locale, tab.labelKey),
                tabBarAccessibilityLabel: appText(locale, tab.accessibilityLabelKey),
                tabBarButtonTestID: `tab-button-${tab.id}`,
              }}
            >
              {() => (
                <TabViewport layout={layout} isRTL={isRTL}>
                  <TabContent id={tab.id} pageProps={pageProps} />
                </TabViewport>
              )}
            </Tab.Screen>
          ))}
        </Tab.Navigator>
      </NavigationContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1, width: '100%' },
  contentLarge: { alignSelf: 'center', maxWidth: READABLE_MAX_WIDTH },
  title: {
    flexShrink: 1,
    fontSize: SCREEN_TOKENS.font.headingMd,
    minHeight: TOUCH_TARGET,
    textAlign: 'center',
  },
  singlePane: { flex: 1 },
  twoPane: { flex: 1, flexDirection: 'row' },
  paneList: { flex: 1, minWidth: 0 },
  paneDetail: { borderStartWidth: SCREEN_TOKENS.border.thin, flex: 1, minWidth: 0 },
});
