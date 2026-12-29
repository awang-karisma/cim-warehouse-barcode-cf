import * as ToastPrimitive from '@kobalte/core/toast';
import { Show, type Component } from 'solid-js';
import { Portal } from '@solidjs/web';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconClipboardCheck,
  IconX,
} from '~/components/icons';
import { cn } from '~/lib/utils';

export type ToastVariant = 'default' | 'success' | 'warning' | 'error';

export interface ToastOptions {
  title?: string;
  description: string;
  variant?: ToastVariant;
  duration?: number;
}

const variantContainerClasses: Record<ToastVariant, string> = {
  default: 'border-border bg-card text-card-foreground',
  success:
    'border-emerald-500/40 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950 dark:text-emerald-50',
  warning:
    'border-amber-500/45 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950 dark:text-amber-50',
  error:
    'border-red-500/45 bg-red-50 text-red-950 dark:border-red-500/40 dark:bg-red-950 dark:text-red-50',
};

const variantIconClasses: Record<ToastVariant, string> = {
  default: 'text-muted-foreground',
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  error: 'text-red-600 dark:text-red-400',
};

const variantProgressClasses: Record<ToastVariant, string> = {
  default: 'bg-primary/60',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  error: 'bg-red-500',
};

const variantCloseClasses: Record<ToastVariant, string> = {
  default:
    'text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring',
  success:
    'text-emerald-700/80 hover:bg-emerald-500/15 hover:text-emerald-950 dark:text-emerald-300/80 dark:hover:text-emerald-50 focus-visible:ring-emerald-500',
  warning:
    'text-amber-800/80 hover:bg-amber-500/15 hover:text-amber-950 dark:text-amber-300/80 dark:hover:text-amber-50 focus-visible:ring-amber-500',
  error:
    'text-red-700/80 hover:bg-red-500/15 hover:text-red-950 dark:text-red-300/80 dark:hover:text-red-50 focus-visible:ring-red-500',
};

const defaultDurations: Record<ToastVariant, number> = {
  default: 4500,
  success: 4000,
  warning: 6000,
  error: 7000,
};

const ToastIcon: Component<{ variant: ToastVariant }> = (props) => {
  const iconClass = () => cn('size-4 shrink-0 mt-0.5', variantIconClasses[props.variant]);
  return (
    <Show
      when={props.variant === 'error'}
      fallback={
        <Show
          when={props.variant === 'warning'}
          fallback={
            <Show
              when={props.variant === 'success'}
              fallback={<IconClipboardCheck class={iconClass()} />}
            >
              <IconCheck class={iconClass()} />
            </Show>
          }
        >
          <IconAlertTriangle class={iconClass()} />
        </Show>
      }
    >
      <IconAlertCircle class={iconClass()} />
    </Show>
  );
};

export function showToast(options: ToastOptions): number {
  const variant = options.variant ?? 'default';
  const duration = options.duration ?? defaultDurations[variant];
  return ToastPrimitive.toaster.show((toastProps) => (
    <ToastPrimitive.Root
      toastId={toastProps.toastId}
      duration={duration}
      class={cn(
        'pointer-events-auto relative flex w-full flex-col overflow-hidden rounded-lg border p-3.5 shadow-lg transition-all',
        'data-[opened]:animate-in data-[closed]:animate-out data-[swipe=end]:animate-out',
        'data-[closed]:fade-out-80 data-[opened]:fade-in-0',
        'data-[opened]:slide-in-from-top-2 sm:data-[opened]:slide-in-from-right-4',
        'data-[closed]:slide-out-to-right-full data-[swipe=move]:translate-x-[var(--kb-toast-swipe-move-x)] data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--kb-toast-swipe-end-x)]',
        variantContainerClasses[variant],
      )}
    >
      <div class="flex items-start gap-2.5">
        <ToastIcon variant={variant} />
        <div class="min-w-0 flex-1 space-y-0.5">
          <Show when={options.title}>
            <ToastPrimitive.Title class="text-xs font-semibold leading-tight">
              {options.title}
            </ToastPrimitive.Title>
          </Show>
          <ToastPrimitive.Description class="text-xs leading-snug whitespace-pre-line break-words opacity-95">
            {options.description}
          </ToastPrimitive.Description>
        </div>
        <ToastPrimitive.CloseButton
          class={cn(
            'inline-flex size-6 shrink-0 items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2',
            variantCloseClasses[variant],
          )}
        >
          <IconX class="size-3.5" />
        </ToastPrimitive.CloseButton>
      </div>
      <ToastPrimitive.ProgressTrack class="mt-2.5 h-0.5 w-full overflow-hidden rounded-full bg-current/10">
        <ToastPrimitive.ProgressFill
          class={cn('h-full w-[var(--kb-toast-progress-fill-width)] transition-[width] duration-100 ease-linear', variantProgressClasses[variant])}
        />
      </ToastPrimitive.ProgressTrack>
    </ToastPrimitive.Root>
  ));
}

export const toast = {
  info(description: string, title?: string, duration?: number) {
    return showToast({ variant: 'default', title, description, duration });
  },
  success(description: string, title?: string, duration?: number) {
    return showToast({ variant: 'success', title, description, duration });
  },
  warning(description: string, title?: string, duration?: number) {
    return showToast({ variant: 'warning', title, description, duration });
  },
  error(description: string, title?: string, duration?: number) {
    return showToast({ variant: 'error', title, description, duration });
  },
  dismiss(id: number) {
    return ToastPrimitive.toaster.dismiss(id);
  },
  clear() {
    ToastPrimitive.toaster.clear();
  },
};

export const Toaster: Component = () => (
  <Portal>
    <ToastPrimitive.Region
      limit={4}
      swipeDirection="right"
      translations={{
        notifications: (hotkey) => `Notifications (${hotkey})`,
      }}
      class="no-print fixed top-3 inset-x-3 sm:inset-x-auto sm:top-4 sm:right-4 z-50 flex w-auto sm:w-full sm:max-w-sm flex-col pointer-events-none"
    >
      <ToastPrimitive.List class="flex flex-col gap-2 outline-none" />
    </ToastPrimitive.Region>
  </Portal>
);
