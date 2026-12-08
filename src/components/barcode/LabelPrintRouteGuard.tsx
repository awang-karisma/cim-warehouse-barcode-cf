import { type ParentComponent, Show } from 'solid-js';
import { useAuth } from '~/auth';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { useI18n } from '~/i18n';

export const LabelPrintRouteGuard: ParentComponent = (props) => {
  const auth = useAuth();
  const { t } = useI18n();

  return (
    <Show
      when={auth.hasPermission('label_print_manual:read')}
      fallback={
        <Alert variant="destructive" class="m-6">
          <AlertTitle>{t('labelPrinting.accessDeniedTitle')}</AlertTitle>
          <AlertDescription>{t('labelPrinting.accessDenied')}</AlertDescription>
        </Alert>
      }
    >
      {props.children}
    </Show>
  );
};
