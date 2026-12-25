import { formatStockQuantity, parseStockQuantity, stockCodeKey } from './stock-quantity';
import type { NativeSnapshotRow } from './native-stock-report';
import type { NativeTrackingReport } from './native-tracking-report';

export interface NativeReferenceComparison {
  itemCode: string | null;
  itemName: string;
  expected: string | null;
  reference: string | null;
  difference: string | null;
  issues: string[];
  report: NativeTrackingReport | null;
  sourceFilename: string | null;
}

export function reviewNativeReference(rows: NativeSnapshotRow[], reports: Array<{ report: NativeTrackingReport; sourceFilename: string }>): NativeReferenceComparison[] {
  const comparisons: NativeReferenceComparison[] = [];
  const matchedCodes = new Set<string>();
  const rowsByCode = new Map(rows.map((row) => [stockCodeKey(row.item_code), row]));
  for (const { report, sourceFilename } of reports) {
    const matched = report.itemCode ? rowsByCode.get(stockCodeKey(report.itemCode)) : undefined;
    const issues: string[] = [];
    if (report.itemCode) {
      const key = stockCodeKey(report.itemCode);
      if (matchedCodes.has(key)) issues.push('duplicate reference item group');
      matchedCodes.add(key);
    }
    if (!report.itemCode) issues.push('unresolved item code; never match by name alone');
    else if (!matched) issues.push('item is not present in the Snapshot');
    const seen = new Set<string>();
    let total = 0n;
    for (const entry of report.entries) {
      const key = stockCodeKey(entry.identifier);
      if (seen.has(key)) issues.push(`duplicate identifier ${entry.identifier} on row ${entry.row}`);
      seen.add(key);
      const quantity = parseStockQuantity(entry.quantity);
      total += quantity;
      if (matched?.trackingType === 'serial' && quantity !== 1000000n) issues.push(`serial ${entry.identifier} has quantity ${entry.quantity}`);
    }
    if (matched?.trackingType === 'none') issues.push('reference is incompatible with untracked item');
    if (matched?.trackingType === 'unknown') issues.push('tracking type is unknown');
    const expected = matched ? parseStockQuantity(matched.expected_qty) : null;
    if (expected !== null && total !== expected) issues.push('reference total differs from Snapshot');
    comparisons.push({ itemCode: report.itemCode, itemName: report.itemName, expected: matched?.expected_qty ?? null, reference: formatStockQuantity(total), difference: expected === null ? null : formatStockQuantity(total - expected), issues, report, sourceFilename });
  }
  for (const row of rows) {
    if ((row.trackingType === 'lot' || row.trackingType === 'serial') && !matchedCodes.has(stockCodeKey(row.item_code))) comparisons.push({ itemCode: row.item_code, itemName: row.item_name, expected: row.expected_qty, reference: null, difference: null, issues: ['Tracking Reference missing'], report: null, sourceFilename: null });
  }
  return comparisons;
}
