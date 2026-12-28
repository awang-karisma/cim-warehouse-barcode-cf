# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Warehouse clerks (desktop/laptop):** Build a Print Queue (by hand or from an Excel column import), design Label Layouts and print item labels on A4 sticker sheets or thermal Label Rolls.
- **Warehouse floor staff (phones/tablets, USB/Bluetooth or camera scanning):** Count stock during a Stock Opname, scan items, and record Tracking Entries, Pending Dispatches and Pending Receipts on the floor.
- **Inventory & operations admins:** Import Accurate Online Snapshots, verify Submitted Sessions, export the Accurate Import, the Reconciliation Report and the Stok Opname Form, authorize Session Replacement from an edited Stok Opname Form, manage Print Presets, and administer users, roles and permissions.

## Product Purpose

Warehouse Barcode is an internal warehouse workstation for two jobs: printing millimetre-accurate barcode labels, and running Stock Opname against Accurate Online. Accurate stays the system of record; the app exchanges data with it only through Accurate's own report workbooks (import) and import workbooks (export), never through an API.

Success means clerks go from a Print Queue to correctly aligned labels without wasting Media, and an Opname Session ends with an Accurate Import and a Reconciliation Report that explain every Quantity Variance.

## Positioning

A self-hosted or Cloudflare-hosted internal workstation built around Indonesian warehouse sticker formats (Tom & Jerry A4 sheets with Skipped Slots, continuous thermal rolls printed as ZPL through the local Helper) and a Stock Opname flow that reconciles physical counts with Accurate Online Snapshots, including Pending Dispatches and Pending Receipts.

## Operating Context

- **Deployment:** Cloudflare Worker with a D1 database (`wrangler.jsonc`), deployed by GitHub Actions to `dev` and `prod`, or self-hosted as a Docker image running workerd (`Dockerfile`, `SELF_HOSTING.md`). Google sign-in; with no `GOOGLE_CLIENT_ID` the app runs without sign-in (auth bypass, trusted local use only).
- **Printing workflows:** Browser printing with `@media print` millimetre geometry for A4 sticker grids (with Skipped Slots for partly used sheets) and Label Rolls; raw ZPL to a Label Printer through the local Helper (`127.0.0.1:17980`) with Media Tracking; Test Print to check a Print Preset against Media without touching the Print Queue; a drag-and-drop millimetre Label Layout designer.
- **Stock Opname workflows:** Import an Accurate warehouse quantity report as the Snapshot (previewed and mapped in a shared import popup), optionally import Previous Results from an earlier Stok Opname Form or Accurate Import as Lot, Serial and Expiration Date suggestions, count (optionally in Blind Mode) with Scan Events, record lot/expiry/serial Tracking Entries, Pending Dispatches and Pending Receipts, submit, verify, then export the Accurate Import, the Reconciliation Report and the protected Stok Opname Form. An authorized operator can replace a Verified Session's results from its edited Stok Opname Form (Session Replacement).
- **Devices & input:** Desktop/laptop browsers at Print Stations, and phone/tablet browsers with HID or camera barcode scanning on the floor.

## Capabilities and Constraints

- **Label engine:** 5 barcode symbologies (`CODE128`, `CODE39`, `EAN13`, `QRCODE`, `DATAMATRIX`), 8 element types (`company`, `itemName`, `barcode`, `barcodeText`, `itemCode`, `unit`, `separator`, `customText`), built-in presets (`tj-108`, `tj-121`, `thermal-50-30`, `thermal-40-20`), and saved page designs and Print Presets.
- **Accurate boundary:** Only workbook files cross to Accurate: native report imports (`src/lib/native-stock-report.ts`, `src/lib/native-tracking-report.ts`) and the Accurate Import export (`src/lib/warehouse-xlsx-export.ts`). The Stok Opname Form (`src/lib/opname-form.ts`) is a human-readable workbook, not an Accurate import file. No Accurate credentials are stored.
- **Stock Opname constraints:** Opname Sessions are independent (Session Independence); Counting Locks, the Submitted → Verified lifecycle and self-approval rules must hold on the server, not only in the UI. Reconciled Quantity = Physical Quantity + Pending Dispatches − Pending Receipts; Previous Results are suggestions, never evidence of current stock; Session Replacement is validated against the protected form and its accepted result takes precedence.
- **Security & RBAC constraints:** Preserve permission enforcement for `design`, `preset`, `opname` (read, read-all, write, delete-all, override-lock, review, self-approve, export, replace), `label_print_manual`, `user`, `role` and `system` (`src/domain.ts`) in server handlers (`executeAuthorizedCall`) and in the UI (`<PermissionGuard>`, navigation gating).
- **Localization:** Bilingual English (`en`) and Indonesian (`id`) UI via `@solid-primitives/i18n` (`src/i18n/`), and bilingual user docs (`docs/`).
- **Platform boundaries:** Solid 2.0 + Vite + Tailwind CSS v4 frontend served by the same Worker as the API. Label Rolls print as ZPL only; there is no ESC/POS output.

## Brand Commitments

- **Product name:** `Warehouse Barcode` (preserved across page title, navigation, and workspace copy).
- **Legal/policy routes:** Existing `/privacy` and `/terms` pages remain part of the app shell.

## Evidence on Hand

- **Working application:** Routes `/barcode` (Print Queue, Designer, Presets), `/opname`, `/admin/users` and `/admin/roles` (`src/routes.ts`); Worker API under `src/server/`; D1 migrations in `migrations/`; built-in presets in `src/stores/barcodeWorkspace.tsx`.
- **Docs:** Bilingual Starlight user and setup docs in `docs/`, domain terms in `GLOSSARY.md`, design system in `DESIGN.md`, self-hosting in `SELF_HOSTING.md`.
- **Absences not to fabricate:** No external customer testimonials, third-party SaaS pricing, public marketing benchmarks, or custom brand logo image files exist in the repository.

## Product Principles

1. **Physical accuracy over screen approximation:** Label coordinates, print previews and presets stay anchored in millimetres so printed labels match physical Media; Test Print checks that before a real job.
2. **Explicit reconciliation with Accurate:** Never hide where a quantity came from: every Quantity Variance traces to counts, Scan Events, Verified Pending Dispatches, Pending Receipts or an authorized Session Replacement, and exports are deterministic workbooks the user imports into Accurate themselves.
3. **Speed at the desk and on the floor:** Keep queue entry, Skipped Slot printing, scanning and counting fast and scannable on desktop workstations and mobile devices.
4. **Role-scoped clarity:** Surface only the sessions, mutations and admin controls the operator's permissions allow.
