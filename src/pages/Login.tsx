import {
  createEffect,
  createSignal,
  onSettled,
  Show,
  type Component,
} from 'solid-js';
import { useAuth } from '~/auth';
import { IconAlertCircle, IconPackage } from '~/components/icons';
import { Spinner } from '~/components/Spinner';
import { Button } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { useI18n } from '~/i18n';
import { ROUTES } from '~/routes';
import { APP_VERSION } from '~/lib/version';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: string;
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: number;
            },
          ) => void;
        };
      };
    };
  }
}

export const Login: Component = () => {
  const { t } = useI18n();
  const auth = useAuth();
  const [error, setError] = createSignal<string | null>(null);
  const [gisLoaded, setGisLoaded] = createSignal(false);
  const [buttonHost, setButtonHost] = createSignal<HTMLDivElement | undefined>(
    undefined,
  );

  onSettled(() => {
    if (document.getElementById('google-gis-script')) {
      setGisLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-gis-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      setGisLoaded(true);
    };
    script.onerror = () => {
      setError(t('login.gisError'));
    };
    document.head.appendChild(script);
  });

  createEffect(
    () =>
      [
        auth.authConfig()?.google_client_id,
        gisLoaded(),
        buttonHost(),
      ] as const,
    ([clientId, isLoaded, btnRef]) => {
      if (!isLoaded || !clientId || !btnRef || !window.google?.accounts?.id) {
        return;
      }

      try {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            try {
              setError(null);
              await auth.login(response.credential);
            } catch (err: unknown) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Login failed. Please try again.',
              );
            }
          },
        });

        const renderGoogleBtn = () => {
          if (!btnRef || !window.google?.accounts?.id) return;
          const availableWidth = btnRef.clientWidth
            ? Math.floor(btnRef.clientWidth)
            : 280;
          const targetWidth = Math.min(280, Math.max(200, availableWidth));
          btnRef.innerHTML = '';
          window.google.accounts.id.renderButton(btnRef, {
            theme: 'outline',
            size: 'large',
            text: 'signin_with',
            shape: 'rectangular',
            width: targetWidth,
          });
        };

        renderGoogleBtn();

        const handleResize = () => {
          renderGoogleBtn();
        };
        window.addEventListener('resize', handleResize);
        return () => {
          window.removeEventListener('resize', handleResize);
        };
      } catch {
        setError('Error initializing Google Sign-In button.');
      }
    },
  );

  const displayError = () => error() || auth.authError();

  return (
    <div class="min-h-screen w-full flex items-center justify-center p-4 bg-muted/30">
      <Card class="w-full max-w-md shadow-lg border-border">
        <CardHeader class="text-center space-y-2 p-4 sm:p-6 pb-4 sm:pb-6">
          <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
            <IconPackage class="h-8 w-8" />
          </div>
          <CardTitle class="text-2xl font-bold tracking-tight">
            {t('login.signIn')}
          </CardTitle>
          <CardDescription>{t('login.signInDesc')}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col items-center justify-center space-y-4 p-4 sm:p-6 pt-0 sm:pt-0 pb-6 sm:pb-8">
          <Show when={displayError()}>
            <div class="w-full flex flex-col gap-2 p-3 text-sm rounded-md bg-destructive/15 text-destructive border border-destructive/20">
              <div class="flex items-center gap-2">
                <IconAlertCircle class="h-5 w-5 shrink-0" />
                <span>{displayError()}</span>
              </div>
              <Show when={auth.authError()}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="self-start h-7 text-xs"
                  onClick={() => void auth.refetch()}
                >
                  {t('common.retry')}
                </Button>
              </Show>
            </div>
          </Show>

          <Show when={auth.loading()}>
            <div class="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <Spinner size="sm" />
              <span>{t('common.loading')}</span>
            </div>
          </Show>

          <div
            ref={(el) => setButtonHost(el)}
            class="min-h-[44px] flex items-center justify-center w-full"
          />

          <Show
            when={
              !auth.authConfig()?.google_client_id &&
              !auth.loading() &&
              !auth.authError()
            }
          >
            <p class="text-xs text-muted-foreground text-center">
              Google Client ID is not configured on the server.
            </p>
          </Show>
        </CardContent>
        <div class="p-4 sm:p-6 pt-0 sm:pt-0 pb-4 sm:pb-6 flex flex-col items-center gap-2 text-xs text-muted-foreground">
          <div class="flex items-center justify-center gap-3">
            <a
              href={ROUTES.privacy}
              class="underline hover:text-foreground transition-colors"
            >
              {t('nav.privacyPolicy')}
            </a>
            <span>·</span>
            <a
              href={ROUTES.terms}
              class="underline hover:text-foreground transition-colors"
            >
              {t('nav.termsOfService')}
            </a>
          </div>
          <span class="font-mono text-[11px] opacity-75">v{APP_VERSION}</span>
        </div>
      </Card>
    </div>
  );
};
