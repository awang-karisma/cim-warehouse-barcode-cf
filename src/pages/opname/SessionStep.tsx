import {
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  Show,
  type Accessor,
  type Component,
} from 'solid-js';
import { DataTable } from '~/components/DataTable';
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconSearch,
  IconUpload,
  IconX,
} from '~/components/icons';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { useI18n } from '~/i18n';
import type {
  StockCountSessionHeader,
  StockCountSessionListResponse,
} from '~/types';

export interface SessionStepProps {
  sessionsData: Accessor<StockCountSessionListResponse>;
  activeSessionId: number | undefined;
  page: number;
  onPageChange: (page: number) => void;
  canWrite: boolean;
  showImport: boolean;
  onToggleImport: (open: boolean) => void;
  isImporting: boolean;
  onImportSnapshot: (payload: {
    warehouse: string;
    snapshotAt: string;
    file: File | undefined;
  }) => Promise<void>;
  onSelectSession: (id: number) => void;
}

export const SessionStep: Component<SessionStepProps> = (props) => {
  const { t } = useI18n();

  const [sessionSearch, setSessionSearch] = createSignal('');
  const [sessionStatusFilter, setSessionStatusFilter] = createSignal<
    'all' | 'active' | 'completed'
  >('all');

  const [warehouse, setWarehouse] = createSignal('');
  const [snapshotAt, setSnapshotAt] = createSignal(
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16),
  );
  const [file, setFile] = createSignal<File | undefined>(undefined);

  const hasSessionFilters = createMemo(
    () =>
      sessionSearch().trim().length > 0 || sessionStatusFilter() !== 'all',
  );

  const resetSessionFilters = () => {
    setSessionSearch('');
    setSessionStatusFilter('all');
  };

  const handleImportSubmit = (e: Event) => {
    e.preventDefault();
    void props.onImportSnapshot({
      warehouse: warehouse(),
      snapshotAt: snapshotAt(),
      file: file(),
    });
  };

  const renderStatusBadge = (session: StockCountSessionHeader) => (
    <Badge
      variant={session.status === 'completed' ? 'success' : 'warning'}
      class="whitespace-nowrap font-medium"
    >
      {session.status === 'active'
        ? t('localCount.active')
        : t('localCount.completed')}
    </Badge>
  );

  return (
    <div class="space-y-4">
      <Show when={props.canWrite && props.showImport}>
        <Card>
          <CardHeader class="flex flex-row items-start justify-between gap-3 p-4 pb-3">
            <div class="space-y-1">
              <CardTitle class="text-sm font-semibold">
                {t('localCount.importTitle')}
              </CardTitle>
              <CardDescription class="text-xs">
                {t('localCount.required')}
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="size-8 shrink-0"
              aria-label={t('common.close')}
              onClick={() => props.onToggleImport(false)}
            >
              <IconX class="size-4" />
            </Button>
          </CardHeader>
          <CardContent class="p-4 pt-0">
            <form onSubmit={handleImportSubmit} class="space-y-3">
              <div class="grid gap-3 md:grid-cols-3">
                <div class="space-y-1">
                  <label
                    for="opname-import-warehouse"
                    class="block text-xs font-medium text-muted-foreground"
                  >
                    {t('localCount.warehouse')}
                  </label>
                  <input
                    id="opname-import-warehouse"
                    class="h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    list="warehouse-suggestions"
                    placeholder={t('localCount.warehouse')}
                    value={warehouse()}
                    onInput={(e) => setWarehouse(e.currentTarget.value)}
                  />
                </div>
                <div class="space-y-1">
                  <label
                    for="opname-import-snapshot-at"
                    class="block text-xs font-medium text-muted-foreground"
                  >
                    {t('localCount.snapshotAt')}
                  </label>
                  <input
                    id="opname-import-snapshot-at"
                    class="h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    type="datetime-local"
                    value={snapshotAt()}
                    onInput={(e) => setSnapshotAt(e.currentTarget.value)}
                  />
                </div>
                <div class="space-y-1">
                  <label
                    for="opname-import-file"
                    class="block text-xs font-medium text-muted-foreground"
                  >
                    {t('localCount.snapshotFile')}
                  </label>
                  <input
                    id="opname-import-file"
                    class="h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-2.5 py-1.5 text-sm file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    type="file"
                    accept=".xlsx"
                    onChange={(e) => setFile(e.currentTarget.files?.[0])}
                  />
                </div>
              </div>
              <Loading fallback={null}>
                <datalist id="warehouse-suggestions">
                  <For
                    each={[
                      ...new Set(
                        props
                          .sessionsData()
                          .items.map((session) => session.warehouse_name),
                      ),
                    ]}
                  >
                    {(name) => <option value={name} />}
                  </For>
                </datalist>
              </Loading>
              <div class="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  size="sm"
                  class="h-9 gap-1.5 text-xs"
                  disabled={props.isImporting}
                >
                  <IconPlus class="size-4" />
                  <span>
                    {props.isImporting
                      ? t('common.loading')
                      : t('localCount.import')}
                  </span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </Show>

      <Card>
        <CardHeader class="p-4 pb-3 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle class="text-base font-semibold">
                {t('localCount.sessions')}
              </CardTitle>
              <CardDescription class="text-xs">
                {t('localCount.selectSessionPrompt')}
              </CardDescription>
            </div>
            <Show when={props.canWrite && !props.showImport}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-9 gap-1.5 text-xs"
                onClick={() => props.onToggleImport(true)}
              >
                <IconUpload class="size-3.5" />
                <span>{t('localCount.importTitle')}</span>
              </Button>
            </Show>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div class="sm:col-span-8 space-y-1">
              <label
                for="opname-session-search"
                class="block text-xs font-medium text-muted-foreground"
              >
                {t('common.search')}
              </label>
              <div class="relative flex items-center">
                <IconSearch class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
                <input
                  id="opname-session-search"
                  type="search"
                  value={sessionSearch()}
                  onInput={(e) => setSessionSearch(e.currentTarget.value)}
                  placeholder={t('localCount.searchSessions')}
                  class="h-10 sm:h-9 w-full rounded-md border border-input bg-background pl-8 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Show when={sessionSearch().length > 0}>
                  <button
                    type="button"
                    aria-label={t('localCount.clearFilter')}
                    onClick={() => setSessionSearch('')}
                    class="absolute right-2 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <IconX class="size-4" />
                  </button>
                </Show>
              </div>
            </div>

            <div class="sm:col-span-4 space-y-1">
              <label
                for="opname-session-status"
                class="block text-xs font-medium text-muted-foreground"
              >
                {t('common.status')}
              </label>
              <select
                id="opname-session-status"
                value={sessionStatusFilter()}
                onChange={(e) =>
                  setSessionStatusFilter(
                    e.currentTarget.value as 'all' | 'active' | 'completed',
                  )
                }
                class="h-10 sm:h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="all">{t('common.all')}</option>
                <option value="active">{t('localCount.active')}</option>
                <option value="completed">{t('localCount.completed')}</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent class="p-4 pt-0 space-y-3">
          <Errored
            fallback={(err, reset) => {
              const e = err();
              return (
                <div
                  role="alert"
                  class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-500/35 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-200"
                >
                  <span>
                    {e instanceof Error
                      ? e.message
                      : t('localCount.requestFailed')}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-7 text-xs"
                    onClick={reset}
                  >
                    {t('common.retry')}
                  </Button>
                </div>
              );
            }}
          >
            <Loading
              fallback={
                <p class="py-10 text-center text-xs text-muted-foreground">
                  {t('common.loading')}
                </p>
              }
            >
              {(() => {
                const allItems = () => props.sessionsData().items;
                const filteredSessions = () => {
                  const q = sessionSearch().trim().toLowerCase();
                  const status = sessionStatusFilter();
                  return allItems().filter((s) => {
                    if (status !== 'all' && s.status !== status) return false;
                    if (!q) return true;
                    return (
                      s.warehouse_name.toLowerCase().includes(q) ||
                      s.source_filename.toLowerCase().includes(q)
                    );
                  });
                };

                return (
                  <>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="text-xs text-muted-foreground tabular-nums">
                        {t('localCount.showingSessions', {
                          shown: filteredSessions().length,
                          total: allItems().length,
                        })}
                      </span>
                      <Show when={hasSessionFilters()}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          class="h-7 text-xs text-muted-foreground hover:text-foreground"
                          onClick={resetSessionFilters}
                        >
                          {t('localCount.resetFilters')}
                        </Button>
                      </Show>
                    </div>

                    <Show
                      when={filteredSessions().length > 0}
                      fallback={
                        <div class="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 px-4 py-10 text-center">
                          <IconSearch class="size-7 text-muted-foreground/60" />
                          <div class="space-y-1">
                            <p class="text-sm font-semibold text-foreground">
                              {allItems().length === 0
                                ? t('localCount.emptySessions')
                                : t('localCount.noMatchingSessions')}
                            </p>
                            <p class="text-xs text-muted-foreground max-w-sm">
                              {allItems().length === 0
                                ? t('localCount.emptySessionsDesc')
                                : t('localCount.noMatchingSessionsDesc')}
                            </p>
                          </div>
                          <Show when={allItems().length === 0 && props.canWrite}>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              class="mt-1 h-8 gap-1.5 text-xs"
                              onClick={() => props.onToggleImport(true)}
                            >
                              <IconUpload class="size-3.5" />
                              <span>{t('localCount.importTitle')}</span>
                            </Button>
                          </Show>
                          <Show when={hasSessionFilters()}>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              class="mt-1 h-8 text-xs"
                              onClick={resetSessionFilters}
                            >
                              {t('localCount.resetFilters')}
                            </Button>
                          </Show>
                        </div>
                      }
                    >
                      {/* Mobile Stacked Cards (< md) */}
                      <div class="md:hidden space-y-2" role="list">
                        <For each={filteredSessions()}>
                          {(session) => {
                            const isSelected = () =>
                              props.activeSessionId === session.id;
                            return (
                              <button
                                type="button"
                                role="listitem"
                                aria-current={isSelected() ? 'true' : undefined}
                                onClick={() => props.onSelectSession(session.id)}
                                class={[
                                  'w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                  isSelected()
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border bg-card hover:bg-muted/40',
                                ]}
                              >
                                <div class="flex flex-wrap items-center justify-between gap-1.5">
                                  <span class="font-mono text-sm font-semibold text-foreground">
                                    {session.warehouse_name}
                                  </span>
                                  {renderStatusBadge(session)}
                                </div>
                                <p class="mt-1 truncate text-xs text-foreground">
                                  {session.source_filename}
                                </p>
                                <div class="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                                  <span class="truncate">
                                    {session.snapshot_at} ·{' '}
                                    {t('localCount.revision')}{' '}
                                    {session.revision}
                                  </span>
                                  <IconChevronRight class="size-4 shrink-0 text-muted-foreground" />
                                </div>
                              </button>
                            );
                          }}
                        </For>
                      </div>

                      {/* Desktop DataTable (>= md) */}
                      <div class="hidden md:block">
                        <DataTable>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('localCount.warehouse')}</TableHead>
                              <TableHead>{t('localCount.snapshotFile')}</TableHead>
                              <TableHead>{t('localCount.snapshotAt')}</TableHead>
                              <TableHead>{t('localCount.colLockedBy')}</TableHead>
                              <TableHead>{t('common.status')}</TableHead>
                              <TableHead class="text-right">
                                {t('common.action')}
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            <For each={filteredSessions()}>
                              {(session) => {
                                const isSelected = () =>
                                  props.activeSessionId === session.id;
                                return (
                                  <TableRow
                                    class={[
                                      'cursor-pointer',
                                      { 'bg-primary/5': isSelected() },
                                    ]}
                                    onClick={() =>
                                      props.onSelectSession(session.id)
                                    }
                                  >
                                    <TableCell class="font-mono text-xs font-semibold">
                                      <div>{session.warehouse_name}</div>
                                      <div class="text-[11px] font-normal text-muted-foreground tabular-nums">
                                        {t('localCount.revision')}{' '}
                                        {session.revision}
                                      </div>
                                    </TableCell>
                                    <TableCell class="max-w-xs truncate text-xs">
                                      {session.source_filename}
                                    </TableCell>
                                    <TableCell class="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                      {session.snapshot_at}
                                    </TableCell>
                                    <TableCell class="text-xs text-muted-foreground">
                                      {session.locked_by || '—'}
                                    </TableCell>
                                    <TableCell>
                                      {renderStatusBadge(session)}
                                    </TableCell>
                                    <TableCell class="text-right">
                                      <Button
                                        type="button"
                                        variant={
                                          isSelected() ? 'default' : 'outline'
                                        }
                                        size="sm"
                                        class="h-8 gap-1.5 text-xs"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          props.onSelectSession(session.id);
                                        }}
                                      >
                                        <Show
                                          when={isSelected()}
                                          fallback={
                                            <>
                                              <span>
                                                {t('localCount.openSession')}
                                              </span>
                                              <IconChevronRight class="size-3.5" />
                                            </>
                                          }
                                        >
                                          <IconCheck class="size-3.5" />
                                          <span>
                                            {t('localCount.selectedSession')}
                                          </span>
                                        </Show>
                                      </Button>
                                    </TableCell>
                                  </TableRow>
                                );
                              }}
                            </For>
                          </TableBody>
                        </DataTable>
                      </div>
                    </Show>

                    <Show when={props.page > 1 || props.sessionsData().has_more}>
                      <div class="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                        <span class="tabular-nums">
                          {t('localCount.pageLabel', { page: props.page })}
                        </span>
                        <div class="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            class="h-8 gap-1 text-xs"
                            disabled={props.page <= 1}
                            onClick={() => props.onPageChange(props.page - 1)}
                          >
                            <IconChevronLeft class="size-3.5" />
                            <span class="hidden sm:inline">
                              {t('common.previous')}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            class="h-8 gap-1 text-xs"
                            disabled={!props.sessionsData().has_more}
                            onClick={() => props.onPageChange(props.page + 1)}
                          >
                            <span class="hidden sm:inline">
                              {t('common.next')}
                            </span>
                            <IconChevronRight class="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </Show>
                  </>
                );
              })()}
            </Loading>
          </Errored>
        </CardContent>
      </Card>
    </div>
  );
};
