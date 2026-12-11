# Design: the AppaHouse glass look

APPMAP uses the glass design that aidj shipped in its 1.6 release, so the
AppaHouse apps read as one family. The rules live in code in
`src/styles/glass.css`; this page says when to use which piece.

## Surfaces

| Use | Class | Notes |
| --- | --- | --- |
| Panels, widgets, tables, cards | `glass-surface` + `rounded-2xl` | Frosted: blurs the glow behind the app. `Card` and `WidgetContainer` already use it. |
| A card inside a card | nothing to add | Nested `[data-slot="card"]` turns flat automatically, so blur never stacks. Use `glass-inset` for a plain div. |
| Controls on a surface: inputs, chips, link pills, segmented controls | `glass-flat` | Same tint, no blur. Hover: `hover:bg-[var(--glass-flat-bg-hover)]`. |
| Menus, popovers, selects, dialogs, sheets | `glass-popover` | Built into the `ui/` primitives. |

The glow behind everything is `AppBackdrop` (aidj's violet top-left, cyan
top-right). All tints are mixed from the theme's background and foreground,
so every theme preset keeps working.

## Shape

- Cards and panels: 16 px (`rounded-2xl`). Dialogs: 24 px (`rounded-3xl`).
- Inputs and selects: 12 px (`rounded-xl`). Menu items: `rounded-lg`.
- Buttons, chips, badges, tabs and nav items: pills (`rounded-full`).

## Type

- Body: Inter. Display (titles, card titles, h1 to h3): Plus Jakarta Sans.
  Numbers, ports, hosts and eyebrows: JetBrains Mono with `tabular-nums`.
- Page title: `page-title` (26 px, extra bold, tight), with an optional
  `eyebrow` line above it (mono, 11 px caps), as on the dashboard.
- Section heading: `section-title` (17 px bold). Column and panel labels:
  `panel-label`.

## State

- Selected chip, tab or segment: solid foreground pill
  (`bg-foreground text-background`). Everything else stays glass.
- Current page in the nav and an active filter: primary tint
  (`bg-primary/15 text-primary`).
- Status colours (`status-online`, `status-offline`, and so on) are unchanged
  and only ever mean health.

## Motion

- One soft ease-out curve for transitions; sheets use `ease-glass`.
- Buttons press to 97 %; clickable cards lift 2 px on hover.
- `prefers-reduced-motion` turns motion off globally.

## Colour

The default preset ("AppaHouse") takes aidj's cool neutrals and gives APPMAP
its own accent, cyan from aidj's palette. Other presets and custom colours in
Settings still apply on top; the glass surfaces follow them.

## Shared across apps

These pieces are meant to move into appahouse-kit's shared UI package once it
exists: the glass tokens and utilities, `AppBackdrop`, the header bar and the
theme toggle. Until then, copy from here or from aidj.
