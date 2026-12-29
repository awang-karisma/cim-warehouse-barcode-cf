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

<!-- impeccable:design-map -->
Name: Warehouse Barcode
Colors: primary: obsidian-primary hsl(240 5.9% 10%); neutral: pure-surface hsl(0 0% 100%); semantic: destructive-red hsl(0 84.2% 60.2%); primary: obsidian-foreground hsl(0 0% 98%) (+13 more in the sidecar)
Fonts: Inter (display, headline, title, body, label); ui-monospace (mono-code)
Spacing: xs 4px, sm 8px, md 16px, lg 24px, sheet-pad 10mm
Radius: sm 4px, md 6px, lg 8px, xl 12px, full 9999px
North Star: "The Dispatch Manifest"
Rules:
- The Monochrome Chrome Rule. Never introduce decorative brand hues or marketing gradients into workspace chrome; color enters the screen only for semantic status (the `success`, `warning` and `error` Badge variants in `src/components/ui/badge.tsx`, destructive actions, fit and validation errors) or user-authored label content.
- The Tabular Numerals Rule. Every dynamic count, stock quantity, variance, millimeter measurement, and stepper input must use `font-variant-numeric: tabular-nums` so columns never jitter as counts update.
- The Flat-By-Default Rule. Rest-state cards, tables, and metric strips rely on `1px` borders; shadows appear only on active tab pills, floating dialogs/menus, and on-screen paper previews.
Elevation:
- Subtle Card Lift: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)
- Active Segment Pill: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)
- Paper Sheet Preview: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)
- Modal Overlay: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)
Don't:
- Don't add marketing gradients, glassmorphism blur cards, decorative illustrations, or saturated brand accents to workspace chrome.
- Don't apply drop shadows to `.print-sheet` inside `@media print` or allow dark-mode colors to bleed onto printed labels.
- Don't use status hues for non-status decoration or generic buttons.
- Don't re-enable native browser number spinners on quantity inputs.
Do:
- Do preserve `1px` Subtle Rule borders as the primary structural separator for cards, tables, and metric strips.
- Do apply `tabular-nums` on SKUs, stock counts, variances, and millimeter measurements.
- Do keep physical millimeter (`mm`) geometry inside `.print-sheet` and `.barcode-label`, and mark screen-only controls with `.no-print`.
- (+2 more)
Map: src/components/ui/
Map: src/components/icons.tsx
Full: .impeccable/design-full.md (read a section when you need its detail)
