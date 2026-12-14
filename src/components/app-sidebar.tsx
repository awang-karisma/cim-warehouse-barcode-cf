import { createMemo, For, Show, type Component } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { useAuth } from '~/auth';
import { LABEL_PRINT_LINKS } from '~/components/barcode/labelPrintLinks';
import {
  IconClipboardCheck,
  IconPackage,
  IconShieldCog,
  IconTemplate,
  IconTestPipe,
  IconUserCog,
  type IconProps,
} from '~/components/icons';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '~/components/ui/sidebar';
import { useI18n } from '~/i18n';
import { AppVersion } from '~/components/app-version';
import { APP_COMMIT } from '~/lib/version';
import { ROUTES } from '~/routes';

interface NavItem {
  href: string;
  label: string;
  icon: Component<IconProps>;
  exact?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export const AppSidebar: Component = () => {
  const location = useLocation();
  const auth = useAuth();
  const { t } = useI18n();
  const sidebar = useSidebar();
  const { isMobile, setOpenMobile } = sidebar;

  const handleNavClick = () => {
    if (isMobile()) {
      setOpenMobile(false);
    }
  };

  const canManageUsers = createMemo(() => auth.hasPermission('user:read'));
  const canManageRoles = createMemo(() => auth.hasPermission('role:read'));
  const canViewOpname = createMemo(() => auth.hasPermission('opname:read'));

  const adminItems = createMemo<NavItem[]>(() => {
    const items: NavItem[] = [];
    if (canManageUsers()) {
      items.push({
        href: ROUTES.users,
        label: t('nav.userManagement'),
        icon: IconUserCog,
      });
    }
    if (canManageRoles()) {
      items.push({
        href: ROUTES.roles,
        label: t('nav.roleManagement'),
        icon: IconShieldCog,
      });
      items.push({
        href: ROUTES.rbacTemplate,
        label: t('nav.rbacTemplate'),
        icon: IconTestPipe,
      });
    }
    return items;
  });

  const labelPrintItems = createMemo<NavItem[]>(() =>
    LABEL_PRINT_LINKS.filter(() =>
      auth.hasPermission('label_print_manual:read'),
    ).map((link) => ({
      href: link.href,
      label: t(link.labelKey),
      icon: link.icon,
      exact: true,
    })),
  );

  const toolItems = createMemo<NavItem[]>(() => {
    const items: NavItem[] = [];
    if (canViewOpname()) {
      items.push({
        href: ROUTES.opname,
        label: t('nav.opname'),
        icon: IconClipboardCheck,
      });
    }
    items.push({
      href: ROUTES.manual,
      label: t('nav.manual'),
      icon: IconTemplate,
      exact: true,
    });
    return items;
  });

  const currentNavGroups = createMemo<NavGroup[]>(() => [
    ...(labelPrintItems().length > 0
      ? [{ label: t('navGroups.labelPrinting'), items: labelPrintItems() }]
      : []),
    { label: t('navGroups.tools'), items: toolItems() },
    ...(adminItems().length > 0
      ? [{ label: t('navGroups.administration'), items: adminItems() }]
      : []),
  ]);

  const isActive = (item: NavItem) =>
    item.exact
      ? location.pathname === item.href
      : location.pathname.startsWith(item.href);

  const NavLinks: Component<{ items: NavItem[] }> = (props) => (
    <SidebarMenu>
      <For each={props.items}>
        {(item) => {
          const Icon = item.icon;
          const opensNewTab = () => item.href === ROUTES.manual && !isActive(item);
          const linkLabel = () => opensNewTab()
            ? `${item.label} (${t('manual.openNewTab')})`
            : item.label;
          return (
            <SidebarMenuItem>
              <SidebarMenuButton
                as="a"
                href={item.href}
                target={opensNewTab() ? '_blank' : undefined}
                rel={opensNewTab() ? 'noopener' : undefined}
                aria-label={opensNewTab() ? linkLabel() : undefined}
                isActive={isActive(item)}
                tooltip={linkLabel()}
                onClick={handleNavClick}
              >
                <Icon class="size-4 shrink-0" />
                <span>{item.label}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        }}
      </For>
    </SidebarMenu>
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              class="cursor-default hover:bg-transparent"
            >
              <div class="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <IconPackage class="size-4" />
              </div>
              <div class="grid flex-1 text-left text-sm leading-tight">
                <span class="truncate font-semibold">Warehouse Barcode</span>
                <span class="truncate text-xs text-muted-foreground">
                  {t('common.adminConsole')}
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent class="group-data-[collapsible=icon]:overflow-y-auto group-data-[collapsible=icon]:overflow-x-hidden">
        <For each={currentNavGroups()}>
          {(group) => (
            <SidebarGroup>
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <NavLinks items={group.items} />
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </For>
      </SidebarContent>
      <SidebarFooter class="border-t border-sidebar-border px-3 py-2 group-data-[collapsible=icon]:hidden">
        <div class="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
          <AppVersion />
          <Show when={APP_COMMIT}>
            <span class="opacity-70">{APP_COMMIT}</span>
          </Show>
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
};
