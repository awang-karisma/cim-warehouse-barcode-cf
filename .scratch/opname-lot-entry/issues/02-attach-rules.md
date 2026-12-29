# Attach rules by Tracking Type, serials and ED without Lot

Status: needs-triage
Blocked by: 01

See [What a save does](../spec.md#what-a-save-does).

## Acceptance

- [ ] `lot`/`serial` line: a Lot creates or adds to the Tracking Entry with its ED. ED alone is rejected ("enter Lot first").
- [ ] `unknown` line: a Lot makes the line `lot` for this session. ED alone goes to the line's expiration list.
- [ ] `none` line: a Lot is accepted and the line gets a tracking-mismatch issue shown in item review. ED alone goes to the expiration list.
- [ ] Serial: reject when the scan's qty is not 1 or the serial already exists for the item in the session. The scan stays counted.
- [ ] Enforce the rules on the server. Rejections keep the typed values in the card with the message beside them. Cover them with repository tests.
