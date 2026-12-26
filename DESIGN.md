# PersonalHub design system and architecture tokens

## Brand and visual direction

PersonalHub is a personal finance and deadline hub built for daily clarity on desktop and mobile browsers, with an installable PWA shell ready for Android Trusted Web Activity (TWA) wrapping. The interface uses a unified Light and Dark token system: Warm Ivory paper in Light Mode and Warm Espresso-Obsidian in Dark Mode. Both polarities share 1px hairline borders, `10px` (`0.625rem`) card corners, pill-shaped primary CTAs and filter chips, and tabular numerals so amounts, dates, and countdowns stay scannable without decorative clutter.

## Color tokens

All tokens map to Tailwind CSS v4 `@theme inline` and CSS custom properties in `src/app/globals.css`, with `@custom-variant dark (&:where(.dark, .dark *));` enabling class-based dark mode.

| Role                 | Token                       | Light Mode (Warm Ivory)  | Dark Mode (Warm Espresso-Obsidian) | Usage                                                                     |
| -------------------- | --------------------------- | ------------------------ | ---------------------------------- | ------------------------------------------------------------------------- |
| Canvas               | `--background`              | `#f2ebdd`                | `#121110`                          | Primary page background                                                   |
| Elevated surface     | `--card`                    | `#f8f3e9`                | `#1a1816`                          | Panels, chart frames, ledger and reminder lists                           |
| Sidebar rail         | `--sidebar`                 | `#ebe3d2`                | `#171514`                          | Desktop left rail and mobile bottom bar                                   |
| Active nav pill      | `--sidebar-active`          | `#f8f3e9`                | `#24211e`                          | Active navigation item surface                                            |
| Sidebar ink          | `--sidebar-foreground`      | `#4a4843`                | `#a8a29e`                          | Inactive navigation items and footer metadata                             |
| Sidebar rule         | `--sidebar-border`          | `#d5cbb8`                | `#2c2825`                          | Rail divider and footer rules                                             |
| Recessed surface     | `--muted`, `--secondary`    | `#e7dec9`                | `#24211e`                          | Segmented control tracks, subtle hover rows                               |
| Hairline border      | `--border`                  | `#d5cbb8`                | `#2c2825`                          | 1px section dividers, table rules, card edges                             |
| Input border         | `--input`                   | `#c9bea9`                | `#3d3834`                          | Form fields and select controls                                           |
| Primary ink          | `--foreground`, `--primary` | `#20201e`                | `#f5f2eb` / `#f2ede4`              | Headings, body copy, and primary buttons                                  |
| Primary button ink   | `--primary-foreground`      | `#f2ebdd`                | `#121110`                          | Text and icons on primary buttons                                         |
| Muted ink            | `--muted-foreground`        | `#5c5952`                | `#a8a29e`                          | Secondary labels and axis ticks                                           |
| Accent red           | `--accent-red`              | `#e52620`                | `#f87171`                          | Reserved for overdue alerts, destructive actions, and peak chart bar only |
| Accessible alert ink | `--destructive`             | `#b81d18`                | `#f87171`                          | Small-text error messages, overdue chips, and delete actions              |
| Alert foreground     | `--destructive-foreground`  | `#ffffff`                | `#121110`                          | Text on destructive buttons                                               |
| Soft danger tint     | `--danger-soft`             | `rgba(229, 38, 32, 0.1)` | `rgba(248, 113, 113, 0.14)`        | Overdue badge pills and danger-zone backgrounds                           |

### Chart tonal series

Charts read CSS custom properties instead of hardcoded hex strings so every bar and progress track stays legible in both themes:

- `--chart-1`: Peak bar or top spend driver (`#e52620` light, `#f87171` dark)
- `--chart-2` through `--chart-6`: Descending neutral tonal scale (`#20201e` to `#bfb6a5` in light; `#f2ede4` to `#57514c` in dark)

## Theme hydration and zero FOUC

- `ThemeProvider` (`src/components/theme/theme-provider.tsx`) supports `light`, `dark`, and `system` modes persisted in `localStorage` under `personalhub-theme`.
- `src/app/layout.tsx` includes a blocking inline script in `<head>` (with `suppressHydrationWarning` on `<html>`) that applies the `.dark` class and `color-scheme` before first paint so reloading in Dark Mode never flashes Light Mode.
- `viewport.themeColor` provides separate media entries for light (`#f2ebdd`) and dark (`#121110`).
- Users can toggle theme from the desktop `PublicShell` header (`lg:` and wider), the desktop `AppShell` sidebar footer, or the `Appearance` card in `/account` Preferences (mobile users manage both theme and language in `/account` Preferences).

## Radii and interactive controls

- Card, modal, and grouped list containers use `--radius: 0.625rem` (`10px`).
- Primary CTAs, quick actions, segmented selectors, filter chips, overdue badges, and compact `Open slip` triggers use `rounded-full`.

## Typography and numeric formatting

- **Font families (maximum 2):**
  - `--font-display`: `Space Grotesk` loaded via `next/font/google` for `<h1>`, `<h2>`, brand wordmark, and hero KPI totals, with tight tracking (`-0.03em`).
  - `--font-sans`: `DM Sans` loaded via `next/font/google` for body copy, form controls, navigation, and data tables.
- **No third monospace font for numbers:** Currency amounts, dates, counts, percentages, and countdowns apply `font-variant-numeric: tabular-nums` (`tabular-nums`) on `DM Sans` or `Space Grotesk`.
- **Body size discipline:** Three body scales below the hero `<h1>` and wordmark:
  - Heading scale: `1.25rem` (`20px`, `text-xl`, font-semibold) for section headings (`<h2>` / `<h3>`).
  - Body scale: `0.9375rem` (`15px`, `text-[15px]`) for paragraphs, form inputs, and ledger titles.
  - Compact data scale: `0.8125rem` (`13px`, `text-[13px]`) for table headers, secondary metadata, and chart axis ticks.
- **Copy hygiene:** Sentence case for headings, labels, and table columns. Zero eyebrow kickers, zero decorative non-interactive pills, zero decorative numeric prefixes, and zero em dashes in generated copy.

## Navigation and layout shell

- **Public routes (`/`, `/privacy`, and `/account` when signed out):** Rendered inside `PublicShell`, which provides one compact top bar (`h-16`) with the PersonalHub mark, `Open hub`, desktop-only (`lg:`) `ThemeToggle`, `LocaleSwitcher`, and a clean footer.
- **Authenticated workspace (`/expenses`, `/reminders`, and `/account` when signed in):** Rendered inside `AppShell` with zero global top header.
  - **Desktop (`lg:` and wider):** Fixed recessed sidebar (`w-64`, `bg-sidebar`, `border-sidebar-border`) containing the PersonalHub mark, 3 navigation links (`Expenses`, `Reminders`, `Account`), an elevated active pill (`bg-sidebar-active text-foreground shadow-xs`) with no red active left bar, a soft danger badge (`bg-danger-soft text-destructive`) next to `Reminders` when overdue items exist, and a footer with `ThemeToggle`, `LocaleSwitcher`, user identity, and sign-out.
  - **Mobile (`< lg`):** Content opens directly with the page `<h1>` at the top. A fixed bottom navigation bar (`h-16` plus `env(safe-area-inset-bottom)`) styled with `bg-sidebar/95` and `border-sidebar-border` holds 3 equal-width tabs with `44px` minimum tap targets and a subtle `bg-foreground` active top indicator. Main workspace content adds `pb-24 lg:pb-5` on the footer so the bottom bar never covers actions or table rows.

## Expenses workspace layout and controls

- The header pairs `Expenses` with an inline interactive month switcher (`< [Month] >`) and a concise `Latest active` note when fallback selects the latest month with recorded spend.
- `ImportStatementPanel` stays collapsed inside an accessible Radix `Dialog` modal (`src/components/ui/dialog.tsx`) opened from the header `Import statement` button (available on both desktop and mobile), while manual creation, full-field editing, and two-step delete confirmation live inside a slide-over `ExpenseSheet` drawer (`src/components/ui/sheet.tsx`).
- When a user has zero expenses, `/expenses` hides the KPI ribbon and tabs and displays a focused empty-state card with direct `Import statement` and `Add expense` actions.
- When expenses exist, `/expenses` renders one hairline-divided KPI ribbon (with month-over-month delta, synced filtered state, and a `4px` proportional category bar) above underline tabs (`Transactions` | `Analytics`, matching `/account`).
- `Transactions` is the default tab and leads with live debounced search, Date/Amount sorting, horizontally scrollable active-month category chips (`44px` minimum height on mobile), and clickable ledger rows without per-row `<select>` clutter.
- `Analytics` houses `Weekly / Monthly` spending and `Where money goes / Top merchants` with header-local segmented controls (`size="responsive"`), click-to-filter jump into `Transactions`, and a collapsed one-line `Recent imports` disclosure card.

## Reminders workspace layout and controls

- The header pairs `Reminders` with tabular active and overdue `Badge` pills and places `+ New reminder` in the desktop header (`lg:`) while rendering a thumb-zone floating `+ New reminder` pill above the mobile bottom bar (`< lg`).
- When a user has zero reminders, `/reminders` hides the week strip, filter tabs, and search bar and displays a guided empty-state card (with `+ New reminder` and quick-start presets), a 1-line quick-add card for tomorrow, and a collapsible delivery-channels card.
- When overdue active reminders exist and no specific calendar day is selected, the `Overdue` group is pinned directly below the header ahead of the 7-day calendar strip so urgent deadlines stay above the fold on mobile and desktop.
- `ReminderWeekStrip` renders a Monday-through-Sunday navigable week grid with solid dots for due dates (`--accent-red` for overdue or due today, `--primary` for future due dates), hollow rings for advance-alert-only days, a `Next scheduled` jump when the visible week is empty, and a `Show all` reset.
- Compact `rounded-full` quick-start presets (`+ Bill`, `+ Deadline`, `+ Appointment`) open the create `Sheet` with mode, date, time, alerts, and placeholder pre-configured while leaving `Title` empty and focused; the same presets appear at the top of `ReminderForm` in create mode.
- Grouped `divide-y` reminder rows display a `44x44px` completion toggle with Undo toast, local date and `HH:MM` time, inline deadline alert offset pills, channel icons, a thumb-safe `Open slip` attachment pill, and an urgency badge.
- `ReminderForm` inside `Sheet` provides a 2-card `One-off` / `Deadline` selector, `DatePicker` and `TimePicker`, preset and custom alert chips with a live computed send-schedule preview (flagging past trigger timestamps with `--accent-red` and explicit text), interactive `Email` and `Push` channel cards, a dashed optional attachment picker, and a sticky thumb-zone footer.

## Responsive chart container rules

- Every chart lives inside a `w-full min-w-0` container with explicit overflow protection so neither `1440px` desktop nor `390px` mobile develops horizontal page scroll.
- **Spending over time chart:**
  - Reserves a fixed left Y-axis rail (`64px`) for compact currency ticks (for example `CHF 1.2k`) so labels never clip.
  - Automatically thins X-axis labels on narrow viewports or dense weekly series while keeping every bar interactive.
  - Updates an in-flow detail readout row above the chart on hover, focus, or tap instead of rendering floating tooltips.
- **Category and merchant breakdown list:**
  - Each row uses `min-w-0` on the label column (`truncate`) and right-aligned `tabular-nums whitespace-nowrap` totals and share percentages.
  - Caps initial visible rows at `7` with an inline "Show all N" toggle button.

## Currency formatting and multi-currency handling

- Store monetary amounts as signed or unsigned integer minor units (`amountCents`) paired with an uppercase 3-letter ISO currency code (`EUR` default).
- Format standard figures via cached `Intl.NumberFormat` instances using one consistent locale per UI language (`en-GB` for English, `it-IT` for Italian) with `style: "currency"` and `currencyDisplay: "narrowSymbol"`, paired with `tabular-nums whitespace-nowrap`.
- Format compact chart axis figures via `formatMoneyCompact(amountCents, currency, locale)` using the same UI locale and `narrowSymbol` currency display (for example `€1.4k` or `CHF 1.4k`).
- Never sum different currencies into a single number. Compute the primary currency by highest total spend (or `EUR` fallback) for the headline total and show secondary currencies in an inline note beneath it.

## Latest-active-month overview behavior

- When `/expenses` loads without a `month` query parameter, query the user's expenses for the latest `occurredDate` and resolve its `YYYY-MM` month as the active month.
- If the user has zero recorded expenses, default to the current calendar month and show an immediate empty state with CSV/PDF import and manual entry actions.
- When the automatically selected month differs from the current calendar month, display a calm inline indicator beside the month heading.

## Inline image and PDF preview rules

- Validate uploads on both client and server: allow `image/jpeg`, `image/png`, `image/webp`, and `application/pdf` up to `10 MB`.
- Stream stored files from `GET /api/reminders/attachments/[id]` only after verifying `attachment.userId === session.user.id`, with `Content-Type`, `Content-Disposition: inline; filename="..."`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, max-age=3600`.
- Render image and PDF attachments inside bounded semantic containers (`border border-border bg-background rounded-[var(--radius)]`) paired with direct `Open in new tab` and `Download` links so both Light and Dark Mode remain readable.

## Free-tier infrastructure choices

- **Database:** Neon PostgreSQL (`eu-central-1`, Frankfurt) via Drizzle ORM and `@neondatabase/serverless`.
- **File storage:** Cloudflare R2 EU bucket (`ATTACHMENTS_BUCKET`) with automatic local filesystem fallback (`.data/attachments/`) outside Workers bindings.
- **Scheduled reminder dispatch:** Cloudflare Workers Cron Triggers (`*/15 * * * *`) calling the worker's `scheduled` handler, backed by `POST /api/cron/reminders` and a manual "Run due alerts now" button for local development.
- **Email delivery:** Resend HTTP API when `RESEND_API_KEY` is present, falling back to structured console logs and in-app `notification_log` preview entries when unset.
- **Browser and mobile push:** Web Push with VAPID ES256 signing via Web Crypto (`crypto.subtle`) sending empty-body tickle notifications, falling back to Service Worker local notifications and in-app preview logs when VAPID keys are unset.
- **PDF statement parsing:** Pure-TypeScript `node:zlib` FlateDecode and PDF `BT/ET` text-operator parser to keep the Cloudflare Worker bundle under the 3 MB free-tier limit, with optional `AI_PARSER_API_KEY` enhancement.
