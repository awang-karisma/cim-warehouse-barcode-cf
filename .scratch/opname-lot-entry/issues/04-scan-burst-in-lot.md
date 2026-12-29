# Treat a scanner burst in Lot/ED as a new scan

Status: needs-triage
Blocked by: 01

See [Scans that arrive while typing](../spec.md#scans-that-arrive-while-typing).

## Acceptance

- [ ] A scanner-speed burst ending in Enter, typed into Lot or ED, whose text matches a Snapshot item code, discards the unsaved Lot/ED with a "Lot not saved" warning, counts the new scan and refreshes the card.
- [ ] Slow typing that matches a code stays as Lot text. Pick and test the timing threshold with fake timers.
