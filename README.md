# personal-hub

PersonalHub is a personal expenses tracker and deadline reminders hub built with Next.js App Router, Cloudflare Workers (`@opennextjs/cloudflare`), Neon PostgreSQL (`eu-central-1`), Drizzle ORM, and Better Auth.

## Features

- **Expenses (`/expenses`):** CSV and PDF bank statement import with duplicate protection, weekly/monthly spending charts, and category/merchant breakdowns.
- **Reminders (`/reminders`):** Multi-alert deadline reminders, one-off reminders, inline image/PDF attachments, and email/Web Push notifications.
- **Account (`/account`):** Profile management, interface language switcher (`it` / `en`), JSON data export, and permanent account deletion.
- **Privacy (`/privacy`):** Data residency disclosures and cookie consent preferences.

## Prerequisites

- Node.js 22+ and `pnpm`
- `gitleaks` installed locally for the pre-commit secret scan in `lefthook.yml`

## Local setup

1. Copy `.env.example` to `.env.local` and fill in your Neon Frankfurt connection string, Better Auth secret (minimum 32 characters), and Google OAuth credentials.
2. Install dependencies and Git hooks:

   ```bash
   pnpm install
   ```

3. Push the Drizzle schema to your Neon database:

   ```bash
   pnpm db:push
   ```

4. Start the local development server:

   ```bash
   pnpm dev
   ```

## Scripts

- `pnpm typecheck`: Run `tsc --noEmit` with strict mode enabled.
- `pnpm lint`: Run `oxlint` and `oxfmt --check .` across the repository.
- `pnpm lint:fix`: Apply OXC lint and formatting fixes (`oxlint --fix && oxfmt --write .`).
- `pnpm format:fix`: Format files with Oxfmt (`oxfmt --write .`).
- `pnpm arch:check`: Enforce Vertical Slice boundaries with `dependency-cruiser`.
- `pnpm test`: Run Vitest behavior tests.
- `pnpm build`: Build the Next.js app and Cloudflare Worker bundle into `.open-next/`.
- `pnpm preview`: Run the compiled Worker bundle locally with Wrangler.
- `pnpm deploy`: Build and deploy to Cloudflare Workers.

## Architecture boundaries

- Domain features live in `src/features/<domain>/`. Sibling features do not import from each other.
- UI components and App Router pages do not import from `src/server/db/`.
- Shared modules under `src/lib/`, `src/components/`, and `src/server/` do not import from `src/features/` or `src/app/`.
- Violations fail `pnpm arch:check` and CI.
