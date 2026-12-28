import { useActiveOrganization } from '../../api/activeOrganization';
import { useSession } from '../../components/SessionContext';
import { useI18n } from '../../i18n/I18nProvider';
import { FollowUpsPanel } from './FollowUpsPanel';
import { followUpText } from './messages';

/**
 * Tenant-scoped follow-up page (CLN-06, WEB-09).
 *
 * Mounts the follow-up panel and clears tenant-owned state when the active
 * organization changes by keying the panel on the organization id.
 */
export function FollowUpsPage() {
  const organizationId = useActiveOrganization();
  const session = useSession();
  const { locale } = useI18n();

  return (
    <main className="page" aria-label={followUpText(locale, 'title')}>
      <h1>{followUpText(locale, 'title')}</h1>
      <FollowUpsPanel
        key={organizationId}
        organizationId={organizationId}
        onSignIn={session.onSignIn}
      />
    </main>
  );
}
