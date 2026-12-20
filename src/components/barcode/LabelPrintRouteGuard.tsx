import { type ParentComponent, Show } from 'solid-js';
import { useAuth } from '~/auth';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { BARCODE_PAGE_GRANT } from '~/domain';
import { useI18n } from '~/i18n';

export const LabelPrintRouteGuard: ParentComponent = (props) => {
  const auth = useAuth();
  const { t } = useI18n();

  return (
    <Show
      when={auth.hasPermission(BARCODE_PAGE_GRANT)}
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
