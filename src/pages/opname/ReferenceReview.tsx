import { createEffect, createSignal, For, onSettled, Show, type Component } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { getStockReferenceReview } from '~/lib/stock-functions';
import type { NativeReferenceComparison } from '~/lib/native-report-review';
import { referenceMessage } from '~/lib/native-reference-message';

export const ReferenceReview: Component<{ sessionId: number; onIssues: (sessionId: number, codes: ReadonlySet<string>) => void }> = (props) => {
  const { t, locale } = useI18n();
  const [items, setItems] = createSignal<NativeReferenceComparison[]>();
  const [provenance, setProvenance] = createSignal<Array<{ warehouse: string | null; itemCode: string | null; sourceFilename: string; identitySource: string; mappedBy: string | null; groupRow: number }>>([]);
  const [error, setError] = createSignal('');
  const [loading, setLoading] = createSignal(false);
  let request = 0;
  onSettled(() => () => { request += 1; });
  const load = async (sessionId: number) => {
    const current = ++request;
    setLoading(true);
    setError('');
    const result = await getStockReferenceReview(sessionId);
    if (current !== request || props.sessionId !== sessionId) return;
    if (result.ok) {
      setItems(result.data.comparisons);
      setProvenance(result.data.provenance);
      props.onIssues(sessionId, new Set(result.data.comparisons.filter((item) => item.itemCode && item.issues.length > 0).map((item) => item.itemCode!.toUpperCase())));
    } else { setError(result.message); props.onIssues(sessionId, new Set()); }
    setLoading(false);
  };
  createEffect(() => props.sessionId, (id) => { setItems(undefined); setProvenance([]); props.onIssues(id, new Set()); void load(id); });
  return <section class="space-y-3 rounded-lg border border-border p-4">
    <Button type="button" variant="outline" size="sm" disabled={loading()} onClick={() => void load(props.sessionId)}>{t('nativeImport.openReview')}</Button>
    <Show when={error()}>{(message) => <p role="alert">{message()}</p>}</Show>
    <For each={provenance()}>{(value) => <p class="text-xs text-muted-foreground">{t('nativeImport.source')}: {value.sourceFilename} · {value.warehouse ?? t('nativeImport.missing')} · {t('excelImport.row')} {value.groupRow} · {value.itemCode ?? t('nativeImport.missing')} · {value.identitySource === 'manual' ? t('nativeImport.mappedBy') : t('nativeImport.reportIdentity')} {value.mappedBy ?? ''}</p>}</For>
    <Show when={items()}>{(comparisons) => <div class="space-y-3">
      <Show when={!comparisons().length}><p>{t('nativeImport.noIssues')}</p></Show>
      <For each={comparisons()}>{(item) => <div class="space-y-1 border-b border-border pb-3 text-sm">
        <p class="font-medium">{item.itemCode ?? t('nativeImport.missing')} · {item.itemName}</p>
        <p class="tabular-nums">{t('excelImport.expectedQty')}: {item.expected ?? t('nativeImport.missing')} · {t('nativeImport.comparison')}: {item.reference ?? t('nativeImport.missing')} · {t('nativeImport.difference')}: {item.difference ?? t('nativeImport.missing')}</p>
        <For each={item.issues}>{(issue) => <p>{referenceMessage(issue, locale() === 'id')}</p>}</For>
        <Show when={item.report}><details><summary>{t('nativeImport.source')}: {item.sourceFilename}</summary><For each={item.report!.entries}>{(entry) => <p class="tabular-nums">{t('excelImport.row')} {entry.row}: {entry.identifier} · {entry.quantity} · {entry.expirationDate ?? '—'}</p>}</For></details></Show>
      </div>}</For>
    </div>}</Show>
  </section>;
};
