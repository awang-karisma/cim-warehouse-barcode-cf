# Lot/ED per captured code in the camera dialog

Status: needs-triage
Blocked by: 02, 05

See [Camera dialog](../spec.md#camera-dialog).

## Acceptance

- [ ] Each captured code in the batch list has Lot/serial and ED fields, editable before Finish.
- [ ] A GS1 read fills the previous captured code's Lot/ED. With no previous capture it shows an error.
- [ ] On Finish, count the codes, then attach their Lot/ED with the issue 02 rules. Show problems per code.
