---
version: 1
slug: "src-pages-localopname-tsx"
primary_target: "src/pages/LocalOpname.tsx"
related_targets: ["src/pages/opname/SessionStep.tsx","src/pages/opname/CountingStep.tsx","src/pages/opname/TrackingStep.tsx","src/pages/opname/ReferenceReview.tsx","src/pages/opname/ExportReadiness.tsx","src/pages/opname/opname-utils.ts","src/components/ui/toast.tsx","src/components/ui/badge.tsx"]
---

# Surface Brief: Stock Opname (`/opname`)

- **Mode:** operate
- **Scope:** `src/pages/LocalOpname.tsx`, its step components in `src/pages/opname/` (`SessionStep.tsx`, `CountingStep.tsx`, `TrackingStep.tsx`, `ReferenceReview.tsx`, `ExportReadiness.tsx`, plus `opname-utils.ts`), `src/components/ui/toast.tsx`, `src/components/ui/badge.tsx`
- **Audience:** Warehouse floor operators (tablets/phones + HID/camera scanners) and inventory reviewers (desktops).
- **Task:** Three-stage local stock opname workflow: (1) select or import a snapshot session, (2) execute barcode scanning and physical count entry, and (3) assign lot/serial tracking identifiers and record Pending Dispatches (`pending_issues`), then Submit → Verify (Submitted Session → Verified Session, accepting Verified Pending Dispatches) → download the Accurate Import and the Reconciliation Report.
- **Constraints:** Preserve all stock-count permissions (every `opname` verb in `src/domain.ts`: `opname:read`, `opname:read-all`, `opname:write`, `opname:delete-all`, `opname:override-lock`, `opname:review`, `opname:self-approve`, `opname:export`), lease lock ownership (`sessionStorage` token), scan queue integrity, and `buildExportRows` invariants.

## Direction contract

- **THESIS:** Replace the cramped split-screen session/table view and buried row accordions with a three-stage operational manifest (`1. Session` → `2. Count & Scan` → `3. Track & Dispatch`) so each warehouse role gets full-width clarity and zero competing panels.
- **OWN-WORLD:** Inherits `Warehouse Barcode` ("The Dispatch Manifest") monochrome zinc chrome (`Pure Surface`, `Muted Zinc`, `1px` `Subtle Rule` borders, `Inter` + `ui-monospace` `tabular-nums`) with semantic status color restricted strictly to operational state badges and toast notifications (emerald success, amber warning, red error).
- **STORY:** The operator picks or imports a warehouse snapshot, scans and counts physical stock with live progress metrics, and then resolves where every counted unit belongs—lot/serial numbers and Pending Dispatches (Verified Pending Dispatches once a reviewer verifies the session)—then submits the session for verification, and after verification downloads the Accurate Import and the Reconciliation Report.
- **FIRST VIEWPORT:** Page header (`Stock Opname` + `Import warehouse snapshot` trigger) directly above a full-width 3-step segmented workflow bar (`1 Select Session`, `2 Count & Scan`, `3 Track & Dispatch`) and, once a session is loaded, a compact single-row Active Session Strip with warehouse code, status badge, lock owner, and `tabular-nums` progress counters. Below sits Step 1's session search/status toolbar and clean session list.
- **FORM:** Full-width 3-step progressive stepper (`seed:ce094bc047c531ca`, pinned via user selection: `full_width_stepper`, `tracking_dispatches_export`, `toast_plus_actionable_inline`).
- **SIGNATURE MOVE:** A single-source readiness & reconciliation strip across Step 2 and Step 3—showing `Physical + Pending = Export Total` and live tracking/dispatch completeness (`Ready` vs `Needs Tracking` / `Qty Mismatch`) in `tabular-nums`, paired with color-coded `@kobalte/core/toast` notifications for every mutation, warning, and error while keeping blocking recovery actions (discard failed scan, take over lock) inline at the point of action.
