## Global instructions (read first)

Before doing any work, read the global `AGENTS.md` at `~/.claude/AGENTS.md` (also symlinked at `~/.gemini/AGENTS.md`). It defines the global defaults, writing rules, vault paths, and safety guardrails.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Environment setup log

When you finish setting up environment or infrastructure items for this project, append a short entry to the vault log:

- Windows: `C:/Notes/agents/documents/technical/personal-hub-design/setup-log.md`
- WSL: `/mnt/c/Notes/agents/documents/technical/personal-hub-design/setup-log.md`

Create the file if it does not exist.

Log only environment and infrastructure work, such as:

- Authentication (for example, Google OAuth, Better Auth dashboard)
- Logging, monitoring, and error tracking (for example, Sentry)
- Analytics
- Database and storage
- Deployments, CI/CD, domains, and environment variables

Do not log regular application features, UI changes, new buttons, refactors, or bug fixes.

Keep each entry short, one to three lines, with:

- Date (`YYYY-MM-DD`) and area
- What was set up and where (service name, env var names without secret values, PR or commit if known)
- Optional note on what is left or comes next

When the user asks to continue setup from where things stand, read this log first.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
