# Task Away — Project Plan

> Status: Draft v0.3 (2026-11-29). All open questions resolved. M0 in progress.
> Source: [init-proj-summary.md](init-proj-summary.md) plus the scoping discussion that followed it.

## 1. Overview

Task Away is a simple, private family task manager that each household hosts itself. One install serves one household, and family members use parent or child accounts. It ships as a Docker Compose stack (web app + Postgres) and is used in a browser or as an installed Progressive Web App (PWA) on phones.

**Guiding principles**

- **Private by default:** no telemetry and no required third-party services. Every outbound integration (push, email) is opt-in.
- **Simple to use:** the interface shows only what's needed, and details appear on demand.
- **Simple to host:** one `docker compose up` on a modest machine, including a Raspberry Pi 4/5.
- **Easy to change:** the permission model is expected to evolve, so permission rules live in one place and have their own tests.

## 2. Decisions Log

| #   | Topic                    | Decision                                                                                                                                                                                                                                                                       |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Client platform          | PWA for the initial release. Native iOS/Android apps are deferred.                                                                                                                                                                                                             |
| D2  | Permissions              | Any parent can act on any task. Children can create tasks only for themselves. A parent can mark any task as _requires verification to close_. _Amended by M1-D14: "parent" now means an Admin, or a Member over the people they oversee; "child" means a Supervised account._ |
| D3  | Additional MVP features  | Recurring tasks, child logins without email, per-task activity history.                                                                                                                                                                                                        |
| D4  | Terminology              | "Groups" are called **categories** (task categories, not groups of users).                                                                                                                                                                                                     |
| D5  | Statuses                 | The app ships a default set. Households can customize statuses in Advanced Settings.                                                                                                                                                                                           |
| D6  | Due dates                | The household time zone is required. A due time is optional and defaults to 23:59 local time.                                                                                                                                                                                  |
| D7  | Tenancy                  | One household per install.                                                                                                                                                                                                                                                     |
| D8  | Live updates             | Required. Changes appear for other users without a page refresh.                                                                                                                                                                                                               |
| D9  | Database                 | PostgreSQL.                                                                                                                                                                                                                                                                    |
| D10 | License                  | AGPL-3.0.                                                                                                                                                                                                                                                                      |
| D11 | Stack                    | TypeScript full stack: SvelteKit + Drizzle + Postgres + pg-boss (Option A).                                                                                                                                                                                                    |
| D12 | Child visibility         | Children see only tasks assigned to them.                                                                                                                                                                                                                                      |
| D13 | Child self-created tasks | Children can freely edit the name, description, and due date of tasks they created. Tasks assigned by a parent need a change request.                                                                                                                                          |
| D14 | Child categories         | Children can pick existing categories for their own tasks and create new ones.                                                                                                                                                                                                 |
| D15 | Child closing tasks      | Children can move their own tasks to a `done` status, unless the task requires verification.                                                                                                                                                                                   |
| D16 | Time zone change         | Date-only tasks move to 23:59 in the new zone. Timed tasks keep their exact moment.                                                                                                                                                                                            |
| D17 | Assignees                | Single assignee in the MVP.                                                                                                                                                                                                                                                    |
| D18 | Contributions            | DCO sign-off.                                                                                                                                                                                                                                                                  |
| D19 | Time without date        | Not allowed. A due time requires a due date.                                                                                                                                                                                                                                   |
| D20 | Authentication           | Hand-rolled, database-backed sessions (no auth library). Logins use username + password/PIN with no email, which fits poorly with email-centric libraries such as Better Auth.                                                                                                 |

## 3. Scope

### 3.1 MVP (v1.0)

- **Setup and accounts:** a first-run setup wizard (household name, time zone, first parent account), parent and child accounts, username + password/PIN login, and parents resetting child credentials.
- **Tasks:** create, view, edit, and delete tasks, with all fields from §5. Single assignee.
- **Categories:** parents and children can create them, and parents manage them (rename, archive). A task has zero or one category.
- **Statuses:** a default set, customizable in Advanced Settings (§6.2).
- **Verification:** a per-task flag. When it is set, closing the task needs a parent's approval.
- **Change requests:** an assignee can propose changes to a task's restricted fields, and a parent approves or rejects them.
- **Comments and activity history** on every task.
- **Recurring tasks** (daily, weekly, monthly, and custom repeat rules).
- **Live updates** across sessions and devices, with conflict detection for simultaneous edits.
- **Notifications:** in-app notifications, Web Push, and ntfy. Email (SMTP) is optional. Each user sets their own preferences.
- **PWA:** installable, responsive, and readable offline (cached views).
- **Operations:** multi-architecture images (amd64/arm64), a Compose file, a health check, and documentation for backup and restore, HTTPS, and Raspberry Pi hosting.

### 3.2 Post-MVP candidates

- Native mobile apps (React Native or Capacitor; see §12).
- Offline edits with sync and conflict resolution.
- Multiple assignees per task.
- Points and rewards or allowance tracking.
- Calendar export (iCal feed).
- Internationalization (i18n).
- Single sign-on through an external identity provider (OIDC).
- Subtasks and checklists.

### 3.3 Out of scope

- Multiple households per install.
- A hosted SaaS offering run by the project.

## 4. Users and Permissions

> **Superseded in M1 (M1-D14):** parent/child became three access levels plus oversight links.
> The current model and its permission table are in [M1 plan §4.5](m1-plan.md). The matrix below
> is the original design; "Parent" now reads as Admin (or a Member, for the people they oversee)
> and "Child" as Supervised.

### 4.1 Roles

- **Admin** (was parent): full control of tasks, users, categories, statuses, and household settings. There can be several Admins, all with equal rights.
- **Member:** manages their own tasks and the tasks of anyone they oversee.
- **Supervised** (was child): works on tasks assigned to them and creates tasks for themselves.

### 4.2 Permission matrix (initial)

| Action                                        | Parent     | Child                                                         |
| --------------------------------------------- | ---------- | ------------------------------------------------------------- |
| View tasks                                    | All        | Own (assigned to them) only                                   |
| Create task                                   | For anyone | For self only                                                 |
| Edit name / description / due date            | Any task   | Tasks they created. Otherwise, a change request.              |
| Edit status                                   | Any task   | Own tasks. A `done` status is subject to verification (§6.3). |
| Edit category                                 | Any task   | Own tasks                                                     |
| Edit assignee / verification flag             | Any task   | No                                                            |
| Comment                                       | Any task   | Own tasks                                                     |
| Delete task                                   | Any task   | No                                                            |
| Approve/reject change requests                | Yes        | No                                                            |
| Verify (close) a task that needs verification | Yes        | No                                                            |
| Create categories                             | Yes        | Yes                                                           |
| Rename/archive categories                     | Yes        | No¹                                                           |
| Manage users, statuses, settings              | Yes        | No                                                            |

¹ Assumed: children can create categories but not rename or archive them, so they can't disrupt categories parents use. Revisit as the permission model evolves.

### 4.3 Implementation rule

All authorization goes through one policy module (`src/lib/server/policy/`) with functions like `can(user, action, task)`. API routes and UI controls call this module and never check roles inline, so a change to the permission model touches only that module and its tests.

## 5. Data Model (initial)

All timestamps are stored as `timestamptz` in UTC. Times are converted to the household time zone only for display and for due-date defaults.

| Entity                            | Key fields                                                                                                                                                                                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **household** (single row)        | name, time_zone (IANA), settings (jsonb), created_at                                                                                                                                                                                            |
| **user**                          | id, username (unique), display_name, role (`parent`/`child`), password_hash (argon2id), email (nullable), is_active, created_at, updated_at                                                                                                     |
| **session**                       | id, user_id, expires_at, user_agent, created_at                                                                                                                                                                                                 |
| **category**                      | id, name, color, sort_order, is_archived                                                                                                                                                                                                        |
| **status**                        | id, name, kind (`open`/`active`/`done`), sort_order, is_default, is_system                                                                                                                                                                      |
| **task**                          | id, name, description, status_id, category_id (nullable), assigner_id, assignee_id, due_at (nullable), due_has_time (bool), requires_verification (bool), recurrence_id (nullable), version (int), created_at, updated_at, closed_at (nullable) |
| **comment**                       | id, task_id, author_id, body, created_at, edited_at                                                                                                                                                                                             |
| **task_event** (activity history) | id, task_id, actor_id, type, payload (jsonb: field diffs and so on), created_at                                                                                                                                                                 |
| **change_request**                | id, task_id, requester_id, proposed (jsonb: field to new value), reason, state (`pending`/`approved`/`rejected`/`withdrawn`), reviewer_id, reviewed_at, created_at                                                                              |
| **recurrence**                    | id, rule (RFC 5545 RRULE), template fields, generation mode (see §6.5), next_run_at, is_active                                                                                                                                                  |
| **notification**                  | id, user_id, type, task_id, read_at, created_at                                                                                                                                                                                                 |
| **notification_pref**             | user_id, channel, event type, enabled, reminder lead times                                                                                                                                                                                      |
| **push_subscription**             | id, user_id, endpoint, keys, created_at (Web Push)                                                                                                                                                                                              |

The task fields match the original requirements: name, description, status, due date, assigner, assignee, created, last modified, closed date/time, and comments.

## 6. Feature Specifications

### 6.1 Due dates

- The household time zone is set in the setup wizard and is required.
- A due date without a time is stored as **23:59 household-local time** and `due_has_time = false`. The UI then shows only the date.
- A due time requires a due date. A time can't be set without one.
- If the household time zone changes, timed tasks keep their absolute UTC instant, and date-only tasks are recomputed to 23:59 in the new zone.

### 6.2 Statuses

- **Defaults:** `To Do` (open), `In Progress` (active), `Awaiting Verification` (active, system), `Done` (done).
- Households can rename, reorder, add, or archive statuses. Every status has a **kind**, so the app's logic (reminders, closing, verification) works with custom statuses.
- System statuses (`Awaiting Verification`) can be renamed but not deleted.
- Exactly one status is the default for new tasks. The database prevents a second default; status editing must also prevent zero (change the default in one transaction), and the default status can't be archived. (Until then, reopening a task falls back to the first open status.)
- Moving a task into a `done`-kind status sets `closed_at`. Moving it out clears `closed_at`.

### 6.3 Verification flow

1. A parent sets `requires_verification` on a task.
2. When the assignee moves the task to a `done`-kind status, it goes to **Awaiting Verification** instead, and parents are notified.
3. A parent approves the task, which closes it, or sends it back with an optional comment, which returns it to its previous status.
4. A parent who marks the task done directly skips verification.

### 6.4 Change requests

- An assignee proposes new values for restricted fields (name, description, due date), with an optional reason. This applies to tasks a parent assigned to a child. A child edits tasks they created directly.
- Any parent can approve, reject, or edit and approve. The requester can withdraw a request while it is pending.
- Approving applies the changes atomically. Both the request and the outcome are recorded in the activity history.
- A task has at most one pending request. A new request replaces the old one.

### 6.5 Recurring tasks

- Repeat rules use RRULE (daily, weekly on selected days, monthly by date or weekday, with an optional end).
- **Generation mode** (chosen per recurrence):
  - _Fixed schedule:_ the next instance is created on schedule, whether or not the previous one is finished.
  - _After completion:_ the next instance is created when the current one closes.
- pg-boss jobs create instances ahead of time. Repeat rules are calculated in the household time zone, so daylight-saving changes don't shift due times.

### 6.6 Notifications

- **Events:** assigned to me, due soon (lead times set by each user), overdue, comment on my task, change request submitted or resolved, verification needed or resolved.
- **Channels:**
  - In-app (always on).
  - Web Push (VAPID keys are generated on first run).
  - ntfy (user-supplied server and topic).
  - Email (only if SMTP is configured).
- pg-boss schedules reminders. Delivery is retried, and repeat sends are suppressed.
- Documentation must cover iOS limits: Web Push on iOS requires iOS 16.4+ and the PWA added to the Home Screen.

### 6.7 Live updates and concurrency

- **Transport:** Server-Sent Events (SSE). Each signed-in client keeps a stream open.
- **Fan-out:** the app uses Postgres `LISTEN/NOTIFY` to send events to clients. This lets the app scale to more than one process later without changes.
- **Events:** each event carries the IDs of changed entities. Clients then fetch the new data, which keeps permission checks on the server.
- **Optimistic concurrency** (detecting simultaneous edits): each task has a `version`. Every update sends the version it was based on. A mismatch returns HTTP 409, and the UI shows a "this task was changed by someone else" prompt.

### 6.8 Authentication

- Local accounts only: username + password. Children may use a PIN whose minimum length a parent sets. Email is never required.
- Passwords and PINs are hashed with argon2id (`@node-rs/argon2`, which has prebuilt arm64 binaries).
- Sessions are stored in the database and identified by an HttpOnly, SameSite=Lax cookie (Secure whenever the site is served over HTTPS). A new session token is issued on every sign-in and password change.
- Login attempts are rate-limited per username + address and per username. Browsers that have signed in before get a **trusted-device cookie** with their own limit, so another family member hammering a username can't lock its owner out of a device they already use. The change-password form limits current-password guesses per user.
- After an admin reset (CLI), the user must choose a new password before using the app.
- Parents reset child credentials in the UI.
- Parent recovery without email: a CLI command, `docker compose exec app task-away reset-password <username>`.

### 6.9 UI principles

- The main view is a task list per person, filterable by category and status, with due-soon and overdue items at the top.
- Tasks open in a detail drawer. Comments, history, and advanced fields are collapsed by default.
- Designed for mobile first, with large touch targets. Children get a simplified view.
- Targets WCAG 2.1 AA (the standard web accessibility guidelines), with light and dark themes.

## 7. Architecture and Tech Stack

```
Browser / installed PWA
   │  HTTPS (reverse proxy: Caddy, Tailscale, etc.)
   ▼
app container (Node 26 LTS)
   ├─ SvelteKit (adapter-node): server-side rendering, form actions, JSON API
   ├─ SSE endpoint  ◄── Postgres LISTEN/NOTIFY
   ├─ pg-boss workers: recurrence, reminders, notification delivery
   └─ Drizzle ORM
   ▼
postgres container (Postgres 18)
```

| Concern            | Choice                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| Language           | TypeScript (strict)                                                                                       |
| Framework          | SvelteKit 3 (Svelte 5), `adapter-node`. Stable form actions; remote functions are still experimental.     |
| ORM / migrations   | Drizzle ORM + drizzle-kit                                                                                 |
| Database           | PostgreSQL 18                                                                                             |
| Background jobs    | pg-boss (uses Postgres, so no extra service)                                                              |
| Validation         | Zod (shared by client and server)                                                                         |
| Auth               | Hand-rolled database sessions (D20): SHA-256-hashed tokens in an HttpOnly cookie, 30-day sliding expiry   |
| Password hashing   | `@node-rs/argon2`                                                                                         |
| PWA                | `@vite-pwa/sveltekit` (Workbox)                                                                           |
| Push               | `web-push` (VAPID). ntfy over plain HTTP. `nodemailer` for SMTP.                                          |
| Dates / recurrence | Temporal polyfill or Luxon, plus `rrule`                                                                  |
| UI                 | Tailwind CSS + Bits UI / shadcn-svelte                                                                    |
| Testing            | Vitest (unit and policy tests), Playwright (end-to-end), Testcontainers or a Compose service for Postgres |
| Quality            | ESLint, Prettier, `svelte-check`, Renovate                                                                |
| Package manager    | pnpm                                                                                                      |

The app runs the web server and the pg-boss workers in **a single process** to keep the memory footprint small. They can be split into separate containers later if needed.

### 7.1 Proposed repository layout

```
task-away/
├─ src/
│  ├─ lib/
│  │  ├─ server/        # db, auth, policy, jobs, notifications, realtime
│  │  ├─ components/
│  │  └─ shared/        # zod schemas, types
│  └─ routes/
├─ drizzle/             # migrations
├─ tests/               # e2e
├─ docker/              # Dockerfile, entrypoint
├─ docs/
│  ├─ proj-mgmt/
│  └─ hosting/          # install, HTTPS, backups, Raspberry Pi
├─ compose.yaml
├─ LICENSE              # AGPL-3.0
└─ CONTRIBUTING.md
```

## 8. Deployment and Operations

- **Images:** published to GHCR (GitHub's container registry) as multi-architecture builds (`linux/amd64`, `linux/arm64`) via GitHub Actions and `docker buildx`. Users never build on their own device.
- **Compose:** `app` + `postgres`, plus an optional `compose.https.yaml` override (Caddy) for automatic HTTPS that unpublishes the app port. Named volumes for data. Memory limits on both services.
- **Configuration:** environment variables (`DATABASE_URL`, `ORIGIN`, optional SMTP settings). Secrets such as VAPID keys and the session secret are generated on first run if not provided.
- **Migrations:** run automatically when the app starts, guarded by an advisory lock.
- **Health:** a `/healthz` endpoint used by the Compose health check.
- **Backups:** a documented `pg_dump` recipe (cron or an optional sidecar container) and tested restore steps.
- **Upgrades:** semantic versioning, a changelog, and notes on breaking changes. Users pull the new image and restart.

### 8.1 Raspberry Pi guidance

- **Minimum:** Pi 4 or Pi 5 with 2 GB+ RAM and **64-bit** Raspberry Pi OS. A Pi 3 (1 GB) works, but without much headroom.
- **Expected footprint:** about 150–250 MB RAM at idle (Node about 80–150 MB, tuned Postgres about 50–100 MB).
- **Storage:** a USB SSD or NVMe is strongly recommended over an SD card, because of write wear and corruption on power loss.
- **Clock:** make sure NTP (network time sync) is working. The app shows a warning in the admin panel if the clock looks wrong.
- **Configuration:** ship Postgres settings tuned for small memory and a Node heap limit (`--max-old-space-size`).

## 9. Milestones

No dates are set. Each milestone ends with a working, demonstrable build.

| Milestone                                                          | Deliverables                                                                                                                                                                                              |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M0: Foundation**                                                 | Repo, AGPL-3.0 LICENSE, CONTRIBUTING (DCO sign-off), CI (lint, type-check, tests), multi-arch image build, Compose file, Drizzle baseline schema, setup wizard, auth and sessions, policy module skeleton |
| **M1: Core tasks** ([detailed plan](m1-plan.md)), complete: v0.1.0 | Task create/view/edit/delete, categories, default statuses, due dates and time zone handling, the permission matrix, comments, activity history, the basic responsive UI                                  |
| **M2: Collaboration**                                              | SSE live updates, optimistic concurrency, change requests, the verification flow, parent user management (including child credential reset)                                                               |
| **M3: Recurrence and notifications**                               | pg-boss integration, recurring tasks (both generation modes), reminders, in-app, Web Push, ntfy, and optional email, notification preferences                                                             |
| **M4: PWA and polish**                                             | Installable PWA, offline read, custom statuses in Advanced Settings, accessibility pass, dark mode, hosting docs (HTTPS, backups, Pi)                                                                     |
| **v1.0 release**                                                   | Release candidate testing on amd64 and a Pi, security review, tagged release, published images                                                                                                            |

## 10. Quality and Security

- **Tests:** policy and permission rules get full unit-test coverage. End-to-end tests cover the main parent and child flows. Integration tests run against a real Postgres.
- **Security:** CSRF protection (built into SvelteKit form actions, plus origin checks), rate limiting on authentication, input validation with Zod, Content Security Policy (CSP) headers, and no secrets in images. `SECURITY.md` explains how to report vulnerabilities.
- **Privacy:** no analytics or telemetry. External calls happen only for channels a user enables.
- **Dependencies:** Renovate updates, `pnpm audit` in CI, and only dependencies with arm64 prebuilt binaries.

## 11. Risks

| Risk                                            | Impact                                     | Mitigation                                                                                  |
| ----------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| HTTPS setup is hard for self-hosters            | PWA install and push don't work without it | Caddy override file, Tailscale guide, clear docs                                            |
| iOS PWA limitations (push, storage eviction)    | Weaker iPhone experience                   | Document the requirements, offer ntfy as an alternative, consider native apps after the MVP |
| Permission model changes                        | Rework                                     | Centralized policy module and tests (§4.3)                                                  |
| Time zone, daylight-saving, and recurrence bugs | Wrong due dates or reminders               | Calculate in the household zone, test around daylight-saving changes                        |
| SD card failure on a Pi                         | Data loss                                  | Recommend SSD storage, document and test backups                                            |
| Live-update connections behind some proxies     | Stale UI                                   | Heartbeat pings, automatic reconnect, fall back to periodic refresh                         |

## 12. Contribution and Licensing

- **License:** AGPL-3.0-or-later for the server and web app.
- **Contributions:** Developer Certificate of Origin (DCO) sign-off, a lightweight per-commit statement that the contributor has the right to submit the code. Proposed instead of a CLA (Contributor License Agreement). Note that future relicensing would then need contributor consent.
- **Native apps:** GPL-family licenses conflict with Apple App Store terms. If a native iOS app is built, consider a separate license or a store exception for the app repository only.

## 13. Open Questions

| #   | Question                                                    | Status                                                |
| --- | ----------------------------------------------------------- | ----------------------------------------------------- |
| Q1  | Can children see siblings' tasks?                           | Resolved (D12): no, own tasks only.                   |
| Q2  | Can children edit restricted fields on tasks they created?  | Resolved (D13): yes.                                  |
| Q3  | What can children do with categories?                       | Resolved (D14): pick and create.                      |
| Q4  | Can children move their own tasks to `done`?                | Resolved (D15): yes, unless verification is required. |
| Q5  | What happens to date-only tasks when the time zone changes? | Resolved (D16): they move to 23:59 in the new zone.   |
| Q6  | Single assignee in the MVP?                                 | Resolved (D17): yes.                                  |
| Q7  | Auth library: hand-rolled sessions or Better Auth?          | Resolved (D20): hand-rolled sessions.                 |
| Q8  | DCO or CLA for contributions?                               | Resolved (D18): DCO.                                  |
| Q9  | Can a task have a time but no date?                         | Resolved (D19): no.                                   |
