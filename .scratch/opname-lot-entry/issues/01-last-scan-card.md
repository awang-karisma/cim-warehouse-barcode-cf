# Last Scan card with Lot/ED entry, replacing the tracking capture panel

Status: needs-triage
Blocked by: none

See [Scan bar and Last Scan card](../spec.md#scan-bar-and-last-scan-card) and [Removed](../spec.md#removed).

## Acceptance

- [ ] Show a reserved Last Scan card under the scan input with item code and name, scan qty, running count (hidden in Blind Mode), Tracking Type and the "ED required" tag. Before the first scan, show its fields disabled.
- [ ] Tab loops only qty → scan → Lot → ED → qty. Enter in Lot moves to ED. Enter in ED saves and returns focus to scan. Tab or clicking away saves nothing.
- [ ] Scanning without touching the card keeps counting exactly as today. A new scan clears Lot/ED (no carry-over).
- [ ] Add a masked `dd/mm/yyyy` ED field that accepts `DDMMYYYY` and `DDMMYY`. Reject impossible dates.
- [ ] Save as an attach (never a second count) through `onRecordTracking` (`mode: 'attach'`) or `onSaveExpirationEntries`, queued behind its scan. Saving again before the next scan moves the units to the new Lot/ED.
- [ ] Remove the "Catat pelacakan saat menghitung" button, its panel, unused i18n strings and its UI tests. Add UI tests for the new loop.
