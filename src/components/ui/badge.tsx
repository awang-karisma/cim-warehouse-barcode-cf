import type { Component } from 'solid-js';
import { omit } from 'solid-js';
import type { ComponentProps } from '@solidjs/web';
import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';
import { cn } from '~/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'text-foreground',
        success:
          'border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/60 dark:text-emerald-300',
        warning:
          'border-amber-500/35 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-300',
        error:
          'border-red-500/35 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-950/60 dark:text-red-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

type BadgeProps = ComponentProps<'div'> &
  VariantProps<typeof badgeVariants> & {
    round?: boolean;
  };

const Badge: Component<BadgeProps> = (props) => {
  const others = omit(props, 'class', 'variant', 'round');
  return (
    <div
      class={cn(
        badgeVariants({ variant: props.variant }),
        props.round && 'rounded-full',
        props.class,
      )}
      {...others}
    />
  );
};

export type { BadgeProps };
export { Badge, badgeVariants };
