import {
  ColorModeProvider,
  ColorModeScript,
  createLocalStorageManager,
  useColorMode,
} from '@kobalte/core/color-mode';
import { useLocation } from '@solidjs/router';
import {
  createEffect,
  createMemo,
  Errored,
  Loading,
  Show,
  type Component,
  type ParentProps,
} from 'solid-js';
import { AuthProvider, useAuth } from '~/auth';
import { AppSidebar } from '~/components/app-sidebar';
import { IconLogout } from '~/components/icons';
import { LanguageToggle } from '~/components/language-toggle';
import { ModeToggle } from '~/components/mode-toggle';
import { PageTransition } from '~/components/PageTransition';
import { Spinner } from '~/components/Spinner';
import { Avatar, AvatarFallback, AvatarImage } from '~/components/ui/avatar';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from '~/components/ui/breadcrumb';
import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { Separator } from '~/components/ui/separator';
import { Toaster } from '~/components/ui/toast';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '~/components/ui/sidebar';
import { USER_ROLE } from '~/domain';
import { I18nProvider, useI18n } from '~/i18n';
import { Login } from '~/pages/Login';
import { PendingApproval } from '~/pages/PendingApproval';
import { Privacy } from '~/pages/Privacy';
import { Terms } from '~/pages/Terms';
import { Router } from '~/router';
import { ROUTES } from '~/routes';
import { BarcodeWorkspaceProvider } from '~/stores/barcodeWorkspace';
import './App.css';

const storageManager = createLocalStorageManager('warehouse-barcode-ui-theme');

const DarkClassSync: Component = () => {
  const { colorMode } = useColorMode();
  createEffect(
    () => colorMode(),
    (mode) => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', mode === 'dark');
      }
    },
  );
  return null;
};

const AppShell: Component<ParentProps> = (props) => {
  const location = useLocation();
  const { t } = useI18n();
  const auth = useAuth();

  const routeTitle = createMemo(() => {
    const path = location.pathname;
    if (path.startsWith(ROUTES.barcode)) return t('nav.barcodePrinter');
    if (path.startsWith(ROUTES.opname)) return t('nav.opname');
    if (path === ROUTES.manual) return t('nav.manual');
    if (path.startsWith(ROUTES.users)) return t('nav.userManagement');
    if (path.startsWith(ROUTES.roles)) return t('nav.roleManagement');
    if (path.startsWith(ROUTES.rbacTemplate)) return t('nav.rbacTemplate');
    if (path.startsWith(ROUTES.privacy)) return t('nav.privacyPolicy');
    if (path.startsWith(ROUTES.terms)) return t('nav.termsOfService');
    return t('routes.console');
  });

  const currentUser = () => auth.user();
  const workspaceOwnerKey = () => {
    const u = currentUser();
    if (!u || u.role === USER_ROLE.GUEST) return undefined;
    return u.email || '__dev__';
  };

  return (
    <Show
      when={
        location.pathname !== ROUTES.privacy &&
        location.pathname !== ROUTES.terms
      }
      fallback={
        <PageTransition>
          {location.pathname === ROUTES.privacy ? <Privacy /> : <Terms />}
        </PageTransition>
      }
    >
      <Show
        when={!auth.loading() || currentUser() !== undefined}
        fallback={
          <div class="min-h-screen w-full flex items-center justify-center bg-background">
            <div class="flex flex-col items-center gap-3">
              <Spinner size="lg" />
              <span class="text-sm text-muted-foreground font-medium">
                {t('common.loadingSession')}
              </span>
            </div>
          </div>
        }
      >
        <Show when={currentUser() !== null} fallback={<Login />}>
          <Show
            when={currentUser()?.role !== USER_ROLE.GUEST}
            fallback={<PendingApproval />}
          >
            <Show when={workspaceOwnerKey()} keyed>
              {(_ownerKey) => (
                <BarcodeWorkspaceProvider>
                  <SidebarProvider
                    id="app-root"
                    style={{ '--sidebar-width': '16rem' }}
                  >
                    <AppSidebar />
                    <SidebarInset>
                      <header class="flex h-16 shrink-0 items-center justify-between gap-2 border-b px-4 bg-background">
                        <div class="flex items-center gap-2 min-w-0">
                          <SidebarTrigger class="-ml-1 shrink-0" />
                          <Separator
                            orientation="vertical"
                            class="mr-2 h-4 shrink-0"
                          />
                          <Breadcrumb class="min-w-0">
                            <BreadcrumbList class="flex-nowrap">
                              <BreadcrumbItem class="hidden sm:inline-flex shrink-0">
                                <BreadcrumbLink href="/">
                                  {t('common.warehouse')}
                                </BreadcrumbLink>
                              </BreadcrumbItem>
                              <BreadcrumbSeparator class="hidden sm:inline-flex shrink-0" />
                              <BreadcrumbItem class="min-w-0">
                                <span class="font-medium text-foreground truncate block">
                                  {routeTitle()}
                                </span>
                              </BreadcrumbItem>
                            </BreadcrumbList>
                          </Breadcrumb>
                        </div>
                        <div class="flex items-center gap-3 shrink-0">
                          <LanguageToggle />
                          <ModeToggle />
                          <Show when={currentUser() && currentUser()?.email}>
                            <div class="flex items-center gap-2">
                              <div class="hidden sm:flex flex-col items-end text-right">
                                <span class="text-sm font-medium leading-tight truncate max-w-[140px]">
                                  {currentUser()?.name || t('common.user')}
                                </span>
                                <span class="text-[10px] font-mono uppercase text-muted-foreground">
                                  {currentUser()?.role}
                                </span>
                              </div>
                              <DropdownMenu>
                                <DropdownMenuTrigger class="rounded-full ring-offset-background transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
                                  <Avatar class="h-8 w-8 cursor-pointer border border-border">
                                    <AvatarImage
                                      src={currentUser()?.picture}
                                      alt={currentUser()?.name}
                                    />
                                    <AvatarFallback class="text-xs font-semibold bg-primary/10 text-primary">
                                      {(
                                        currentUser()?.name ||
                                        currentUser()?.email ||
                                        'U'
                                      )
                                        .charAt(0)
                                        .toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent class="w-56 p-2">
                                  <div class="flex flex-col space-y-1 p-2">
                                    <p class="text-xs leading-none text-muted-foreground font-mono truncate">
                                      {currentUser()?.email}
                                    </p>
                                  </div>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    class="cursor-pointer gap-2 text-destructive focus:text-destructive"
                                    onSelect={() => void auth.logout()}
                                  >
                                    <IconLogout class="h-4 w-4" />
                                    <span>{t('common.signOut')}</span>
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </Show>
                        </div>
                      </header>
                      <main class="flex flex-1 flex-col gap-4 p-4 md:p-6 min-w-0 bg-background">
                        <PageTransition>{props.children}</PageTransition>
                      </main>
                    </SidebarInset>
                  </SidebarProvider>
                </BarcodeWorkspaceProvider>
              )}
            </Show>
          </Show>
        </Show>
      </Show>
    </Show>
  );
};

export default function App() {
  return (
    <>
      <ColorModeScript
        storageType={storageManager.type}
        storageKey="warehouse-barcode-ui-theme"
      />
      <ColorModeProvider storageManager={storageManager}>
        <DarkClassSync />
        <AuthProvider>
          <I18nProvider>
            <Toaster />
            <Errored
              fallback={(err, reset) => {
                const e = err();
                return (
                  <div class="min-h-screen w-full flex items-center justify-center p-6 bg-background">
                    <div class="max-w-md rounded-lg border p-6 space-y-3">
                      <h2 class="text-base font-semibold text-destructive">
                        Application Error
                      </h2>
                      <p class="text-sm text-muted-foreground">
                        {e instanceof Error ? e.message : 'Unexpected error'}
                      </p>
                      <Button variant="outline" size="sm" onClick={reset}>
                        Retry
                      </Button>
                    </div>
                  </div>
                );
              }}
            >
              <Loading
                fallback={
                  <div class="min-h-screen w-full flex items-center justify-center bg-background">
                    <Spinner size="lg" />
                  </div>
                }
              >
                <Router>
                  {(props) => <AppShell>{props.children}</AppShell>}
                </Router>
              </Loading>
            </Errored>
          </I18nProvider>
        </AuthProvider>
      </ColorModeProvider>
    </>
  );
}
