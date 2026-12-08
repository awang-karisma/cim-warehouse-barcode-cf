import { createEffect, type Component } from 'solid-js';
import { useColorMode } from '@kobalte/core/color-mode';
import {
  IconCheck,
  IconDeviceDesktop,
  IconMoon,
  IconSun,
} from '~/components/icons';
import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { useI18n } from '~/i18n';

export const ModeToggle: Component = () => {
  const { colorMode, setColorMode } = useColorMode();
  const { t } = useI18n();

  createEffect(
    () => colorMode(),
    (mode) => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', mode === 'dark');
      }
    },
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        as={Button<'button'>}
        variant="ghost"
        size="icon"
        class="size-9 rounded-md border border-input bg-background hover:bg-accent"
        aria-label={t('theme.toggle')}
      >
        <span class="sr-only">{t('theme.toggle')}</span>
        <span class="relative size-4 flex items-center justify-center">
          <IconSun class="size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0 text-foreground" />
          <IconMoon class="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100 text-foreground" />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent class="min-w-[8.5rem]">
        <DropdownMenuItem
          onSelect={() => setColorMode('light')}
          class="cursor-pointer gap-2 flex items-center"
        >
          <IconSun class="size-4 text-muted-foreground" />
          <span class="flex-1">{t('theme.light')}</span>
          {colorMode() === 'light' && <IconCheck class="size-3.5 text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => setColorMode('dark')}
          class="cursor-pointer gap-2 flex items-center"
        >
          <IconMoon class="size-4 text-muted-foreground" />
          <span class="flex-1">{t('theme.dark')}</span>
          {colorMode() === 'dark' && <IconCheck class="size-3.5 text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => setColorMode('system')}
          class="cursor-pointer gap-2 flex items-center"
        >
          <IconDeviceDesktop class="size-4 text-muted-foreground" />
          <span class="flex-1">{t('theme.system')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
