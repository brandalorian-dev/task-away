# Task Away

A simple, private task manager for families and shared households. You host it yourself, and
everyone uses it from any browser or as an app installed on their phone (PWA).

> **Status: first preview (v0.1, milestone M1).** The core task features work, but it is early
> software: expect rough edges, and back up your data. See the
> [project plan](docs/proj-mgmt/project-plan.md) for scope and milestones.

## What works in v0.1

- A setup wizard, then accounts for everyone in the household: Admins, Members, and Supervised
  accounts (which can sign in with a PIN), with oversight links saying who manages whose tasks.
- Tasks with categories, due dates (with optional times), comments, and a full history.
- A task list grouped by when things are due, with filters that live in the URL, a quick "done"
  tick, and a detail drawer for editing. Deleting a task can be undone.
- Category management (rename, recolor, reorder, archive) and household settings, including a
  time zone change that keeps date-only tasks on their date.
- Works on phones and without JavaScript, and passes automated accessibility checks.

## Features (planned for v1.0)

- Accounts that fit your household: Admins run it, Members manage their own tasks plus anyone
  they oversee (kids, a relative they help), and Supervised accounts see only their own tasks.
  Supervised accounts can sign in with a username and PIN, so no email is needed.
- Tasks with categories, due dates, comments, and a full activity history.
- Overseers can require a task to be verified before it counts as done.
- Supervised accounts can ask for changes to their tasks, and an overseer approves them.
- Recurring tasks for chores.
- Live updates across every device in the household.
- Reminders by in-app notice, Web Push, [ntfy](https://ntfy.sh), or email (optional).
- No telemetry and no required third-party services.

## Self-hosting

Requirements: Docker with Compose, on any 64-bit Linux machine. A Raspberry Pi 4 or 5 with 2 GB
or more RAM is plenty.

```sh
curl -O https://raw.githubusercontent.com/brandalorian-dev/task-away/main/compose.yaml
curl -o .env https://raw.githubusercontent.com/brandalorian-dev/task-away/main/.env.example
# Edit .env: set TASK_AWAY_ORIGIN and a strong POSTGRES_PASSWORD
docker compose up -d
```

Open the address you set as `TASK_AWAY_ORIGIN`, then follow the setup wizard to create your household.

- **HTTPS:** the installable app and push notifications only work over HTTPS. If your domain
  points at the server, download [compose.https.yaml](compose.https.yaml) too and run
  `docker compose -f compose.yaml -f compose.https.yaml up -d`. Caddy gets a certificate
  automatically, and the app is then reachable only through Caddy.
- **Forgotten Admin password:** run `docker compose exec app task-away reset-password <username>`.
- **Backups:** run `docker compose exec db pg_dump -U task_away task_away > task-away.sql`.

## Development

You need Node 26+, pnpm 12+, and Docker for the development database.

```sh
pnpm install
cp .env.example .env
pnpm db:up          # Postgres on localhost:5433 (plus a task_away_test database for e2e)
pnpm dev            # http://localhost:5173. Migrations run automatically at startup.
```

| Command              | Purpose                                                   |
| -------------------- | --------------------------------------------------------- |
| `pnpm check`         | Type-check (svelte-check)                                 |
| `pnpm lint`          | Prettier + ESLint                                         |
| `pnpm test:unit`     | Vitest (server and component tests)                       |
| `pnpm test:e2e`      | Playwright, run against `task_away_test` (wiped each run) |
| `pnpm db:generate`   | Generate a migration after editing the schema             |
| `pnpm cli <command>` | Admin CLI (e.g. `reset-password`)                         |

Stack: SvelteKit 3 (Svelte 5), TypeScript, Drizzle ORM, PostgreSQL 18, and Tailwind CSS 4.
See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

[GNU AGPL-3.0-or-later](LICENSE). If you run a modified version for other people over a network,
you must offer them your source code.
