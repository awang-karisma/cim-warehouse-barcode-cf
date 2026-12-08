import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { httpStatus } from '@solidjs/web';

export const route = {
  preload: () => httpStatus(404),
} satisfies RouteDefinition;

export default function NotFound() {
  return (
    <main class="p-6 space-y-2">
      <Title>Not Found - Warehouse Barcode</Title>
      <h1 class="text-xl font-semibold">Page Not Found</h1>
      <p class="text-sm text-muted-foreground">
        <a href="/" class="underline hover:text-foreground">
          Return to Warehouse Console
        </a>
      </p>
    </main>
  );
}
