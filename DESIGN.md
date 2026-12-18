# PersonalHub Design System and Architecture Tokens

## Reference research note

During Phase 0, the Mobbin MCP server refused search calls because the connected account requires a paid plan (`https://mobbin.com/pricing`). No Mobbin screens were fabricated or cited from memory. All layouts, navigation patterns, and visual rules below are derived directly from the `gemini-frontend-design` system, Swiss editorial grid discipline, and the user's 60/30/10 color brief.

## Brand and visual direction

**PersonalHub** is a personal finance and deadline hub built for daily clarity on desktop and mobile browsers, with an installable PWA shell ready for Android Trusted Web Activity (TWA) wrapping. The interface uses warm paper contrast, crisp 1px borders, generous whitespace, and tabular numerals so amounts, dates, and countdowns stay scannable without decorative clutter.

## Color tokens (60 / 30 / 10 rule)

All tokens map directly to Tailwind CSS v4 `@theme inline` and shadcn/ui CSS custom properties in `src/app/globals.css`. The Warm Ivory palette stays consistent across the app without swapping `:root` into a dark theme.

| Role                 | Token                       | Hex       | Usage                                                                    |
| -------------------- | --------------------------- | --------- | ------------------------------------------------------------------------ |
| 60% Canvas           | `--background`              | `#F2EBDD` | Primary page background (Warm Ivory)                                     |
| Elevated paper       | `--card`                    | `#F8F3E9` | Panels, chart frames, ledger surfaces                                    |
| Recessed surface     | `--muted`, `--secondary`    | `#E7DEC9` | Segmented control tracks, subtle hover rows                              |
| Hairline border      | `--border`                  | `#D5CBB8` | 1px section dividers, table rules, frame edges                           |
| Input border         | `--input`                   | `#C9BEA9` | Form fields, select controls                                             |
| 30% Primary ink      | `--foreground`, `--primary` | `#20201E` | Body text, headings, desktop sidebar, mobile bottom bar, primary buttons |
| Ink foreground       | `--primary-foreground`      | `#F2EBDD` | Text and icons on Ink Black surfaces                                     |
| Muted ink            | `--muted-foreground`        | `#5C5952` | Secondary labels and axis ticks (WCAG AA 5.9:1 on `#F2EBDD`)             |
| 10% Brand accent     | `--accent-red`              | `#E52620` | Swiss brand square, active nav bar, peak chart bar, urgent alert dot     |
| Accessible alert ink | `--destructive`             | `#B81D18` | Small-text error and delete actions (WCAG AA 5.5:1 on `#F2EBDD`)         |
| Alert foreground     | `--destructive-foreground`  | `#FFFFFF` | Text on destructive buttons                                              |

### Chart tonal series

- Peak bar or top spend driver: `#E52620` (Rush Red)
- Primary series and runner-up bars: `#20201E` (Ink Black)
- Tonal step-downs for secondary breakdown rows: `#4A4843`, `#757168`, `#9F988B`, `#BFB6A5`

## Typography and numeric formatting

- **Font families (maximum 2):**
  - `--font-display`: `Space Grotesk` loaded via `next/font/google` for `<h1>`, `<h2>`, brand wordmark, and hero KPI totals, with tight tracking (`-0.03em`).
  - `--font-sans`: `DM Sans` loaded via `next/font/google` for all body copy, form controls, navigation, and data tables.
- **No third monospace font:** All currency amounts, dates, counts, percentages, and countdowns apply `font-variant-numeric: tabular-nums` (`tabular-nums`) on `DM Sans` or `Space Grotesk`.
- **Body size discipline:** Three consistent body scales below the hero `<h1>` and wordmark:
  - Heading scale: `1.25rem` (`20px`, `text-xl`, font-semibold) for section headings (`<h2>` / `<h3>`).
  - Body scale: `0.9375rem` (`15px`, `text-[15px]`) for paragraphs, form inputs, and ledger titles.
  - Compact data scale: `0.8125rem` (`13px`, `text-[13px]`) for table headers, secondary metadata, and chart axis ticks. Never render text smaller than `13px` above the fold.
- **Copy hygiene:** Sentence case for all headings, labels, and table columns. Zero eyebrow kickers, zero decorative chips or non-interactive category pills, zero decorative `01`/`02` prefixes, and zero em dashes in generated copy.

## Navigation and layout shell (no double headers)

- **Public routes (`/`, `/privacy`, and `/account` when signed out):** Rendered inside `PublicShell`, which provides one compact top bar (`h-16`) with the PersonalHub Swiss mark, concise links (`Privacy`, `Account`), and a clean footer.
- **Authenticated workspace (`/expenses`, `/reminders`, and `/account` when signed in):** Rendered inside `AppShell` with zero global top header.
  - **Desktop (`lg:` and wider):** Fixed Ink Black (`#20201E`) left sidebar (`w-64`) containing the PersonalHub mark, 3 navigation links (`Expenses`, `Reminders`, `Account`) with a `3px` Rush Red left active bar, and a compact user identity + sign-out footer.
  - **Mobile (`< lg`):** Content opens directly with the page `<h1>` at the top. A fixed Ink Black bottom navigation bar (`h-16` plus `env(safe-area-inset-bottom)`) holds 3 equal-width tabs (`Expenses`, `Reminders`, `Account`) with `44px` minimum tap targets and a Rush Red active top indicator. Main workspace content adds `pb-24 lg:pb-10` so the bottom bar never covers actions or table rows.

## Responsive chart container rules

- Every chart lives inside a `w-full min-w-0` container with explicit overflow protection so neither `1440px` desktop nor `390px` mobile develops horizontal page scroll.
- **Spending over time chart (SVG + HTML):**
  - Reserves a fixed left Y-axis rail (`56px`) for compact currency ticks (for example `CHF 1.2k`) so labels never clip at the SVG edge.
  - Automatically thins X-axis labels on narrow viewports or dense weekly series while keeping every bar interactive.
  - Updates an in-flow detail readout row above the chart on hover, focus, or tap instead of rendering floating tooltips that can clip outside viewport bounds.
- **Category and merchant breakdown list:**
  - Each row uses a CSS grid with `min-w-0` on the label column (`truncate`) and right-aligned `tabular-nums whitespace-nowrap` totals and share percentages.
  - Caps initial visible rows at `7` with an inline "Show all N" toggle button so long merchant lists never stretch or overflow the chart card.

## Currency formatting and multi-currency handling

- Store monetary amounts as signed or unsigned integer minor units (`amountCents`) paired with an uppercase 3-letter ISO currency code (`CHF` default).
- Format standard figures via `Intl.NumberFormat("de-CH", { style: "currency", currency })` with `tabular-nums whitespace-nowrap`.
- Format compact chart axis figures via `formatMoneyCompact(amountCents, currency)` (for example `CHF 1.4k`).
- Never sum different currencies into a single number. Compute the primary currency by highest total spend (or `CHF` fallback) for the headline total and show any secondary currencies in an inline breakdown note directly beneath it.

## Latest-active-month overview behavior

- When `/expenses` loads without a `month` query parameter, query the user's expenses for the latest `occurredDate` and resolve its `YYYY-MM` month as the active month.
- If the user has zero recorded expenses, default to the current calendar month and show an immediate empty state with CSV/PDF import and sample-data actions.
- When the automatically selected month differs from the current calendar month, display a calm inline indicator beside the month picker (for example: `Showing 2026-11, latest month with activity`).

## Inline image and PDF preview rules

- Validate uploads on both client and server: allow `image/jpeg`, `image/png`, `image/webp`, and `application/pdf` up to `10 MB`.
- Stream stored files from `GET /api/reminders/attachments/[id]` only after verifying `attachment.userId === session.user.id`, with `Content-Type`, `Content-Disposition: inline; filename="..."`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, max-age=3600`.
- Render image attachments inside a bounded Warm Ivory frame (`max-h-[420px] w-full object-contain bg-[#F2EBDD]`) with `alt` text equal to the original filename.
- Render PDF attachments inside a fixed-height `<iframe>` (`h-[420px] sm:h-[460px] w-full`) paired with direct `Open in new tab` and `Download` links so mobile browsers that block inline PDF embeds still open the file in one tap.

## Free-tier infrastructure choices (no idle hard-pause)

- **Database:** Neon PostgreSQL (`eu-central-1`, Frankfurt) via Drizzle ORM and `@neondatabase/serverless`.
- **File storage:** Cloudflare R2 EU bucket (`ATTACHMENTS_BUCKET`) with automatic local filesystem fallback (`.data/attachments/`) when running outside Workers bindings.
- **Scheduled reminder dispatch:** Cloudflare Workers Cron Triggers (`*/15 * * * *`) calling the worker's `scheduled` handler, backed by `POST /api/cron/reminders` and a manual "Run due alerts now" button for local development.
- **Email delivery:** Resend HTTP API when `RESEND_API_KEY` is present, falling back to structured console logs and in-app `notification_log` preview entries when unset.
- **Browser and mobile push:** Web Push with VAPID ES256 signing via Web Crypto (`crypto.subtle`) sending privacy-preserving empty-body tickle notifications, falling back to Service Worker local notifications and in-app preview logs when VAPID keys are unset.
- **PDF statement parsing:** Pure-TypeScript `node:zlib` FlateDecode and PDF `BT/ET` text-operator parser to keep the Cloudflare Worker bundle well under the 3 MB free-tier limit, with optional `AI_PARSER_API_KEY` enhancement.
