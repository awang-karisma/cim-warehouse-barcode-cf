import { Show, type Component } from 'solid-js';
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip';
import { useI18n } from '~/i18n';
import { cn } from '~/lib/utils';
import {
  APP_BUILD_DATE,
  APP_BUILD_MODE,
  APP_COMMIT,
  APP_DEPLOY_TARGET,
  APP_VERSION,
} from '~/lib/version';

/** `v1.2.3` label; hover/focus shows build mode, commit, build date and runtime. */
export const AppVersion: Component<{ class?: string }> = (props) => {
  const { t, formatDate } = useI18n();
  return (
    <Tooltip>
      <TooltipTrigger
        as="span"
        tabindex="0"
        class={cn(
          'cursor-default font-mono rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          props.class,
        )}
        aria-label={t('version.label', { version: APP_VERSION })}
      >
        v{APP_VERSION}
      </TooltipTrigger>
      <TooltipContent class="text-xs">
        <dl class="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
          <dt class="text-muted-foreground">{t('version.buildMode')}</dt>
          <dd>{APP_BUILD_MODE === 'development' ? t('version.modeDevelopment') : t('version.modeProduction')}</dd>
          <Show when={APP_COMMIT}>
            <dt class="text-muted-foreground">{t('version.commit')}</dt>
            <dd class="font-mono">{APP_COMMIT}</dd>
          </Show>
          <Show when={APP_BUILD_DATE}>
            <dt class="text-muted-foreground">{t('version.built')}</dt>
            <dd>{formatDate(APP_BUILD_DATE, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
          </Show>
          <dt class="text-muted-foreground">{t('version.runtime')}</dt>
          <dd>{APP_DEPLOY_TARGET === 'docker' ? t('version.runtimeDocker') : t('version.runtimeCloudflare')}</dd>
        </dl>
      </TooltipContent>
    </Tooltip>
  );
};
