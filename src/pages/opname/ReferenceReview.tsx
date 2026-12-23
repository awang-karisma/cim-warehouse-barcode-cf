import { createSignal, For, Show, type Component } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { getStockReferenceReview } from '~/lib/stock-functions';
import type { NativeReferenceComparison } from '~/lib/native-report-review';
import { referenceMessage } from '~/lib/native-reference-message';

export const ReferenceReview: Component<{ sessionId: number }> = (props) => {
  const { t, locale } = useI18n();
  const [items, setItems] = createSignal<NativeReferenceComparison[]>();
  const [provenance, setProvenance] = createSignal<Array<{ warehouse: string; itemCode: string | null; sourceFilename: string; identitySource: string; mappedBy: string | null; groupRow: number }>>([]);
  const [error, setError] = createSignal('');
  const [loading, setLoading] = createSignal(false);
  const load = async () => {
    setLoading(true);
    setError('');
    const result = await getStockReferenceReview(props.sessionId);
    if (result.ok) { setItems(result.data.comparisons); setProvenance(result.data.provenance); }
    else setError(result.message);
    setLoading(false);
  };
  return <section class="space-y-3 rounded-md border p-4">
    <Button type="button" variant="outline" size="sm" disabled={loading()} onClick={() => void load()}>{t('nativeImport.openReview')}</Button>
    <Show when={error()}>{(message) => <p role="alert">{message()}</p>}</Show>
    <For each={provenance()}>{(value) => <p class="text-xs">{t('nativeImport.source')}: {value.sourceFilename} · {value.warehouse} · {t('excelImport.row')} {value.groupRow} · {value.itemCode ?? t('nativeImport.missing')} · {value.identitySource === 'manual' ? t('nativeImport.mappedBy') : t('nativeImport.reportIdentity')} {value.mappedBy ?? ''}</p>}</For>
    <Show when={items()}>{(comparisons) => <div class="space-y-3">
      <Show when={!comparisons().length}><p>{t('nativeImport.noIssues')}</p></Show>
      <For each={comparisons()}>{(item) => <div class="space-y-1 border-b pb-3 text-sm">
        <p class="font-medium">{item.itemCode ?? t('nativeImport.missing')} · {item.itemName}</p>
        <p class="tabular-nums">{t('excelImport.expectedQty')}: {item.expected ?? t('nativeImport.missing')} · {t('nativeImport.comparison')}: {item.reference ?? t('nativeImport.missing')} · {t('nativeImport.difference')}: {item.difference ?? t('nativeImport.missing')}</p>
        <For each={item.issues}>{(issue) => <p>{referenceMessage(issue, locale() === 'id')}</p>}</For>
        <Show when={item.report}><details><summary>{t('nativeImport.source')}: {item.sourceFilename}</summary><For each={item.report!.entries}>{(entry) => <p class="tabular-nums">{t('excelImport.row')} {entry.row}: {entry.identifier} · {entry.quantity} · {entry.expirationDate ?? '—'}</p>}</For></details></Show>
      </div>}</For>
    </div>}</Show>
  </section>;
};
