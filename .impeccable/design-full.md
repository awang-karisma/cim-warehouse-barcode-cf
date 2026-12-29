---
name: Warehouse Barcode
description: Utilitarian monochrome workstation for millimeter-accurate barcode printing and warehouse stock opname operations.
colors:
  obsidian-primary: "hsl(240 5.9% 10%)"
  obsidian-foreground: "hsl(0 0% 98%)"
  pure-surface: "hsl(0 0% 100%)"
  ink-foreground: "hsl(240 10% 3.9%)"
  muted-zinc: "hsl(240 4.8% 95.9%)"
  muted-slate-text: "hsl(240 3.8% 46.1%)"
  subtle-rule: "hsl(240 5.9% 90%)"
  destructive-red: "hsl(0 84.2% 60.2%)"
  sidebar-tray: "hsl(0 0% 98%)"
  sidebar-text: "hsl(240 5.3% 26.1%)"
  sidebar-rule: "hsl(220 13% 91%)"
  sidebar-focus-blue: "hsl(217.2 91.2% 59.8%)"
  status-success: "#10b981"
  status-warning: "#f59e0b"
  status-error: "#ef4444"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
  mono-code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  sheet-pad: "10mm"
components:
  button-primary:
    backgroundColor: "{colors.obsidian-primary}"
    textColor: "{colors.obsidian-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-destructive:
    backgroundColor: "{colors.destructive-red}"
    textColor: "{colors.obsidian-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  input-field:
    backgroundColor: "transparent"
    textColor: "{colors.ink-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  card-container:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.ink-foreground}"
    rounded: "{rounded.lg}"
    padding: "24px"
  metric-chip:
    backgroundColor: "hsl(240 4.8% 95.9% / 0.5)"
    textColor: "{colors.ink-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
---

# Design System: Warehouse Barcode

## Overview

**Creative North Star: "The Dispatch Manifest"**

Warehouse Barcode is engineered like a physical dispatch ledger and thermal-print instrument: monochrome, high-contrast, and strictly utilitarian. Every surface stays quiet so dense SKU tables, local stock opname counts, and millimeter-scaled barcode sheets command immediate visual attention.

The interface avoids consumer SaaS decoration—no gradients, glassmorphism, decorative illustrations, or playful rounded bloat. Instead, crisp 1px structural borders, tabular monospace readouts, and disciplined semantic status hues turn barcode sheet layouts, camera/HID scanning, and warehouse stock counts into fast, scannable daily workflows on desktop print stations and mobile floor browsers.

**Key Characteristics:**
- Monochrome zinc ink-on-paper hierarchy where black-and-white barcodes and physical `.print-sheet` previews dominate.
- Tabular monospace metrics, SKU codes, and millimeter coordinates paired with compact `Inter` operational labels.
- Flat-by-default containers framed by `1px` borders, reserving elevation for overlays, active tab pills, and paper previews.
- Strict separation between screen workstation chrome (`.no-print`) and physical millimeter (`mm`) print output (`@media print`).

## Colors

A technical-neutral monochrome palette anchored in near-black ink and pure white paper, paired with three semantic status hues reserved strictly for operational state.

### Primary
- **Obsidian Primary**: Primary action buttons, brand header badge, and focus states in light mode; flips to near-white in dark mode for equal contrast.
- **Obsidian Foreground**: High-contrast text and icon stroke layered over Obsidian Primary and destructive surfaces.

### Neutral
- **Pure Surface**: Primary canvas for the application shell, cards, dialogs, and printable sheets (shifts to dark zinc in dark mode).
- **Ink Foreground**: Primary heading, body, and table cell ink.
- **Muted Zinc**: Secondary button fills, segmented tab trays, metric chip surfaces, and subtle row hover fills.
- **Muted Slate Text**: Secondary descriptions, table column headers, and inactive tab labels.
- **Subtle Rule**: Standard `1px` structural hairline separating cards, inputs, segmented trays, and table rows.
- **Sidebar Tray**, **Sidebar Text**, and **Sidebar Rule**: Slightly recessed navigation rail distinguishing persistent tools from the active workspace.
- **Sidebar Focus Blue**: Keyboard focus-ring accent inside sidebar navigation controls.

### Semantic Status
- **Status Success**: The `success` Badge variant (emerald tint) for verified and completed states.
- **Status Warning**: The `warning` Badge variant (amber tint) for variances and states that need attention.
- **Status Error**: The `error` Badge variant (red tint) for rejected states, fit errors, and validation errors; destructive actions use **Destructive Red**.

### Named Rules
**The Monochrome Chrome Rule.** Never introduce decorative brand hues or marketing gradients into workspace chrome; color enters the screen only for semantic status (the `success`, `warning` and `error` Badge variants in `src/components/ui/badge.tsx`, destructive actions, fit and validation errors) or user-authored label content.

**The Print-Black Invariant.** Inside `@media print`, all chrome backgrounds strip to transparent and all foreground ink forces to `#000000` regardless of active dark mode.

## Typography

**Display & Body Font:** `Inter` (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` fallback)
**Label / Mono Font:** `ui-monospace` (`SFMono-Regular, Menlo, Monaco, Consolas, monospace` fallback)

**Character:** Compact geometric sans-serif clarity for bilingual (`en` / `id`) labels, paired with tabular numerals (`tabular-nums`) so SKUs, stock counts, and millimeter coordinates align vertically across dense rows.

### Hierarchy
- **Display** (`600`, `1.5rem`, `1.25`, `-0.025em`): Top-level page titles.
- **Headline** (`600`, `1.125rem`, `1.2`, `-0.025em`): Card titles and dialog headers.
- **Title** (`600`, `0.875rem`, `1.35`): Compact summary strip headers and sidebar brand titles.
- **Body** (`400`, `0.875rem`, `1.5`): Standard table cells, form inputs, descriptions, and alerts.
- **Label** (`500`, `0.75rem`, `1.35`): Field labels, small buttons, badges, and metric chips.
- **Mono Code** (`600`, `0.6875rem`, `1.2`, monospace): Role tags (`10px` uppercase), barcode text strings, SKU codes, and inline counters.

### Named Rules
**The Tabular Numerals Rule.** Every dynamic count, stock quantity, variance, millimeter measurement, and stepper input must use `font-variant-numeric: tabular-nums` so columns never jitter as counts update.

## Layout

The workstation uses a collapsible left sidebar (`16rem` expanded, `3rem` icon-collapsed, switching to an `18rem` slide-out sheet below `768px`) paired with a full-height `SidebarInset` workspace.

Inside `SidebarInset`, a `64px` (`h-16`) top bar anchors the sidebar trigger, vertical separator, route breadcrumb, `EN`/`ID` language toggle, theme toggle, and user avatar menu. Below it, `<main>` applies `16px` padding on mobile and `24px` on `md:` desktop with `16px` vertical gap (`gap-4`), while workspaces like `/barcode` (`Queue` / `Designer` / `Presets` / `Preview`) and `/opname` use `space-y-6` vertical rhythm.

## Elevation & Depth

Surfaces sit flat by default on `1px` structural borders. Depth is communicated through crisp border contrast and subtle neutral tray shifts rather than heavy drop shadows.

### Shadow Vocabulary
- **Subtle Card Lift** (`0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): Applied lightly to `Card` containers (Tailwind v4 `shadow-sm`).
- **Active Segment Pill** (`0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)`): Lifts the selected `TabsTrigger` above its muted tray.
- **Floating Menu** (`0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): Dropdown menus, Select listboxes, and tooltips.
- **Paper Sheet Preview** (`0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)`): Applied exclusively to `.print-sheet` previews on screen; stripped in `@media print`.
- **Modal Overlay** (`0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)`): Applied to floating `DialogContent` and `AlertDialogContent` over an 80% background-tinted backdrop.

### Named Rules
**The Flat-By-Default Rule.** Rest-state cards, tables, and metric strips rely on `1px` borders; shadows appear only on active tab pills, floating dialogs/menus, and on-screen paper previews.

## Shapes

The geometry follows a `0.5rem` (`8px`) base radius scale:
- **Containers & Dialogs (`8px` / `lg`)**: Cards, alerts, dialogs, and segmented `TabsList` trays.
- **Interactive Controls (`6px` / `md`)**: Buttons, inputs, select triggers, active tab triggers, and compact opname metric chips.
- **Micro-Targets (`4px` / `sm`)**: Dialog close buttons and compact focus targets.
- **Avatars & Round Badges (`9999px` / `full`)**: User profile avatars and optional pill badges.
- **Physical Print Artifacts (`0px`)**: `.print-sheet`, and `.barcode-label` cells stay strictly square to match die-cut sticker and receipt geometry.

## Components

Controls are built on Kobalte primitives (`src/components/ui/`) with `1px` borders, `2px` focus rings (`2px` offset), and `16px` inline SVG stroke icons (`src/components/icons.tsx`).

### Buttons
- **Shape:** Medium rounded rectangle (`6px` radius).
- **Primary:** Solid Obsidian Primary fill with Obsidian Foreground text (`40px` height, `8px 16px` padding; `sm` drops to `36px` height, `0 12px` padding, `12px` text).
- **Hover / Focus:** Primary softens to `90%` opacity; Outline/Ghost fill with Muted Zinc; all variants enforce a `2px` focus-visible ring.
- **Outline / Destructive:** Outline uses `1px` Subtle Rule border with transparent fill; Destructive uses Destructive Red for irreversible deletes.

### Chips & Badges
- **Badge:** `6px` radius (`9999px` when `round`), `2px 10px` padding, `12px` semibold text across `default`, `secondary`, `outline`, `success`, `warning`, and `error` variants.
- **Opname Metric Chip:** Compact `4px 10px` bordered pill (`6px` radius, Muted Zinc at 50% opacity) displaying `tabular-nums` physical, pending, expected, and variance counts.

### Cards / Containers
- **Corner Style:** `8px` radius on Pure Surface with `1px` Subtle Rule border, Subtle Card Lift shadow, and `24px` internal padding (`12px`–`16px` in dense opname panels).

### Inputs / Fields
- **Style:** `40px` height (`36px` on `sm:` opname toolbars), `6px` radius, `1px` Subtle Rule border, transparent or Pure Surface fill, `8px 12px` padding, `14px` text. Native number spinners are suppressed.
- **Focus & Invalid:** `2px` focus-visible ring; `data-[invalid]` switches border and error text to error foreground.

### Navigation
- **Sidebar Rail:** Collapsible left rail (`16rem` expanded, `3rem` icon-collapsed) grouping Label Printing (`/barcode`), Tools (`/opname`), and Administration (`/admin/users`, `/admin/roles`).
- **Workspace Tabs:** `36px` (`h-9`) Muted Zinc tray (`8px` radius, `4px` padding) containing `6px`-radius triggers; active tab switches to Pure Surface with Active Segment Pill shadow.

### Signature Component: Millimeter Print Sheet (`.print-sheet`)
- Physical `mm`-dimensioned canvas rendering die-cut `.barcode-label` cells (with dashed `.screen-border` guides and `.skip-placeholder` slots for partially used A4 sheets).

## Do's and Don'ts

### Do:
- **Do** preserve `1px` Subtle Rule borders as the primary structural separator for cards, tables, and metric strips.
- **Do** apply `tabular-nums` on SKUs, stock counts, variances, and millimeter measurements.
- **Do** keep physical millimeter (`mm`) geometry inside `.print-sheet` and `.barcode-label`, and mark screen-only controls with `.no-print`.
- **Do** support both light and dark themes through semantic CSS custom properties (`--background`, `--card`, `--border`, `--muted`).
- **Do** keep toolbar labels, `16px` SVG icons, and badges concise so bilingual `EN`/`ID` text never wraps awkwardly.

### Don't:
- **Don't** add marketing gradients, glassmorphism blur cards, decorative illustrations, or saturated brand accents to workspace chrome.
- **Don't** apply drop shadows to `.print-sheet` inside `@media print` or allow dark-mode colors to bleed onto printed labels.
- **Don't** use status hues for non-status decoration or generic buttons.
- **Don't** re-enable native browser number spinners on quantity inputs.
