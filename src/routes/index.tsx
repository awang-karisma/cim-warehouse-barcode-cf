import { createEffect, Show, type Component } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { useAuth } from '~/auth';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { BARCODE_PAGE_GRANT, USER_ROLE } from '~/domain';
import { useI18n } from '~/i18n';
import { ROUTES } from '~/routes';

const ConsoleLanding: Component = () => {
  const auth = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  const fallback = [
    [ROUTES.opname, 'opname:read'],
    [ROUTES.opname, 'opname:read-all'],
    [ROUTES.barcode, BARCODE_PAGE_GRANT],
    [ROUTES.users, 'user:read'],
    [ROUTES.roles, 'role:read'],
  ] as const;

  const target = () =>
    fallback.find(([, permission]) => auth.hasPermission(permission))?.[0];

  createEffect(
    () => [auth.user(), target()] as const,
    ([user, nextPath]) => {
      if (!user || user.role === USER_ROLE.GUEST) return;
      if (nextPath) {
        navigate(nextPath, { replace: true });
      }
    },
  );

  return (
    <Show when={!target()}>
      <Alert class="m-6">
        <AlertTitle>{t('routes.console')}</AlertTitle>
        <AlertDescription>{t('routes.noPageAccess')}</AlertDescription>
      </Alert>
    </Show>
  );
};

export default ConsoleLanding;
