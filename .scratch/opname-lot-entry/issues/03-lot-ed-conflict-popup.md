# Popup when a Lot already has a different ED

Status: needs-triage
Blocked by: 02

See [What a save does](../spec.md#what-a-save-does).

## Acceptance

- [ ] Saving a Lot whose session ED differs opens a popup with the item, the Lot, the existing ED with its unit count, and the new ED.
- [ ] **Keep existing** attaches the scan with the stored ED. **Replace ED** changes it for all units of that Lot. **Cancel** leaves the scan counted without a Lot and focuses the Lot field.
- [ ] Block scanner input while the popup is open, with a visible error. Nothing reaches the scan queue.
