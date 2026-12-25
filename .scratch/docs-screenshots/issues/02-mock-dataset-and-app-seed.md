# 02: Mock dataset and app seeding

**What to build:** Screenshots show realistic but fully fictional warehouse data that is the same on every run. A one-off generator reads the structure of the real Accurate exports kept in the private notes (columns, item code patterns, units, Lot and Serial Number formats, Expiration Dates, warehouses) and writes one committed fixture with invented values. The capture command loads that fixture into the local app before capturing, so documented screens have data: an Opname Session in counting, a Submitted Session and a Verified Session, Tracking References, Pending Dispatches and a print queue.

**Blocked by:** 01 (First app screenshot, end to end)

**Status:** ready-for-agent

- [ ] Generator is a separate script, not run by the build; real export files are never committed
- [ ] The fixture produces Snapshot and Tracking Reference workbooks in Accurate's native report format
- [ ] The capture command seeds the app through its own import paths (Snapshot, Tracking Reference) and its API (session states, Pending Dispatches, verification, print queue), not by writing the database directly
- [ ] Seam B (first half): the generated workbooks parsed by the existing native stock report and tracking report parsers yield exactly the fixture's items, quantities, Lot and Serial Numbers and Expiration Dates
- [ ] The tracer screenshot from 01 now shows the mock data
