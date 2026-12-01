# M1: Core Tasks — Milestone Plan

> Status: v1.0 (2026-11-29). Approved; all questions in §11 resolved. Builds on M0 (`0f3a186`).
> Parent document: [project-plan.md](project-plan.md) (section numbers like §6.1 refer to it).

## 1. Goal

By the end of M1, a household can use Task Away for real day-to-day tasks:

- Parents create tasks for anyone, children create tasks for themselves, and everyone sees a clear
  list of what's overdue, due today, and coming up.
- Tasks have categories, statuses, due dates (with optional times), comments, and a complete
  activity history.
- Every rule in the permission matrix (§4.2, D12–D15) is enforced on the server and reflected in
  the UI.

Live updates, change requests, verification, recurrence, notifications, and custom statuses stay
in later milestones (§9). M1 lays their foundations so those milestones don't need rework.

## 2. Scope Decisions

These either change M1's scope relative to the project plan or settle details the plan leaves
open. All were confirmed on 2026-11-29 (see §11).

| #      | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1-D1  | **Pull basic family-member creation into M1.** Tasks need assignees, and child permissions can't be used or tested without child accounts. M1 adds "add a parent or child" and a member list; editing, deactivating, and resetting credentials in the UI stay in M2.                                                                                                                                                                                                                               |
| M1-D2  | **Soft delete with Undo.** Deleting a task sets `deleted_at` and shows an Undo toast; deleted tasks disappear from every view but keep their history. Permanent purge after 30 days arrives with the M3 job runner.                                                                                                                                                                                                                                                                                |
| M1-D3  | **Optimistic concurrency now, polished conflict UI in M2.** Every task update checks its `version` and returns 409 on mismatch. M1 shows a simple "This task was changed by someone else. Reload to see the latest." message; M2 adds live updates and a merge-friendly prompt.                                                                                                                                                                                                                    |
| M1-D4  | **Household settings page in M1** (name and time zone), including the D16 recompute of date-only due dates. Without it, a wrong time zone chosen at setup can't be fixed.                                                                                                                                                                                                                                                                                                                          |
| M1-D5  | **Verification is not in M1.** The `requires_verification` column, the `Awaiting Verification` status, and the flow all arrive together in M2. In M1, moving a task to `Done` closes it for anyone allowed to change its status.                                                                                                                                                                                                                                                                   |
| M1-D6  | **Default statuses only.** `To Do` (open), `In Progress` (active), `Done` (done) are created at setup. The status table and `kind` field exist now so custom statuses (M4) and `Awaiting Verification` (M2) need no schema rework.                                                                                                                                                                                                                                                                 |
| M1-D7  | **"Assigner" means creator.** `assigner_id` is set once when the task is created and never changes, even if a parent reassigns the task. The UI labels it "Created by". This keeps D13 ("tasks they created") stable.                                                                                                                                                                                                                                                                              |
| M1-D8  | **Form actions, no JSON API yet.** All mutations use SvelteKit form actions with progressive enhancement, so every flow works without JavaScript. A JSON/SSE layer arrives with live updates in M2.                                                                                                                                                                                                                                                                                                |
| M1-D9  | **Plain-text comments.** Up to 2,000 characters, links made clickable, no Markdown. Authors can edit or delete their own comments; parents can delete any comment.                                                                                                                                                                                                                                                                                                                                 |
| M1-D10 | **Due-date math on the server with `Temporal`** (built into Node 26). Browsers send a local date and optional time; the server converts using the household time zone. Display uses `Intl.DateTimeFormat`, which every target browser supports.                                                                                                                                                                                                                                                    |
| M1-D11 | **Child PINs default to 6 digits.** `pinMinLength` defaults to 6 (was 4). Parents can change it once household settings grow in M4.                                                                                                                                                                                                                                                                                                                                                                |
| M1-D12 | **Completed tasks stay visible until the end of the day.** Tasks closed today (household time zone) remain in the list, struck through, so children see their progress; older completed tasks appear only with "Show completed".                                                                                                                                                                                                                                                                   |
| M1-D13 | **New task is a page, not a sheet** (decided while building M1.7). `/tasks/new` is a normal page linked from the list's "+ New task" button; the task detail keeps the drawer. A sheet can be layered on later without server changes.                                                                                                                                                                                                                                                             |
| M1-D14 | **Access levels and oversight replace parent/child** (decided 2026-11-30, slice M1.8b). Each account has an access level: **Admin** (runs the household; sees and manages everything), **Member** (an independent account: own tasks, plus the people they oversee), or **Supervised** (today's child rules, D12–D15). Explicit **oversight links** say which Admin/Member accounts oversee which others, so one install fits families, co-parents, caregivers, and shared homes. Details in §4.5. |
| M1-D15 | **No relationship labels.** Accounts show name and access level only; labels like "Mom" or "Roommate" aren't stored (decided 2026-11-30).                                                                                                                                                                                                                                                                                                                                                          |
| M1-D16 | **"Members", not "Family".** The people page is `/members` ("Household members"); `/family` redirects there. Wording elsewhere avoids assuming a family (decided 2026-11-30).                                                                                                                                                                                                                                                                                                                      |
| M1-D17 | **Phone-width coverage by page, not a second suite run** (decided in M1.10). The e2e files share one database and change it in order, so running them all again at 390 px would fail on duplicates. Instead `08-accessibility` scans every page and the drawer at 390 px and desktop (axe, no serious or critical violations) and checks there is no sideways scrolling, and key flows have their own phone tests.                                                                                 |
| M1-D18 | **Performance budget per environment** (decided in M1.10). The §7.4 check (`09-performance`) asserts 150 ms on a developer machine; shared CI runners use 600 ms (`PERF_BUDGET_MS` overrides). Measured locally: about 75 ms median for 1,000 tasks.                                                                                                                                                                                                                                               |

## 3. Data Model Changes

One migration, `0001_core_tasks`, which also seeds the default statuses. Statuses are
install-wide, so the migration seeds them for new and existing installs alike.

```
category ──┐
status ────┼──< task >── user (assignee, assigner)
           │     │
           │     ├──< comment >── user (author)
           │     └──< task_event >── user (actor)
```

| Table          | Columns                                                                                                                                                                     | Notes                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **status**     | id (uuid), name, kind (`open`/`active`/`done`), sort_order, is_default, is_system, is_archived, created_at, updated_at                                                      | Exactly one `is_default` status (partial unique index). Seeded: To Do (default), In Progress, Done.          |
| **category**   | id, name, color (one of 8 palette keys), sort_order, is_archived, created_by, created_at, updated_at                                                                        | Unique on `lower(name)` among non-archived. Archived categories stay on existing tasks but leave the picker. |
| **task**       | id, name, description, status_id, category_id (nullable), assigner_id, assignee_id, due_at (nullable), due_has_time, version, created_at, updated_at, closed_at, deleted_at | Check: `due_has_time` implies `due_at` is set (D19). Name 1–200 chars, description ≤ 5,000.                  |
| **comment**    | id, task_id, author_id, body, created_at, edited_at, deleted_at                                                                                                             | Soft delete shows "Comment deleted" in the timeline.                                                         |
| **task_event** | id, task_id, actor_id, type, payload (jsonb), created_at                                                                                                                    | Append-only. Never updated or deleted (except with its task, via cascade, at purge).                         |

**Indexes:** `task (assignee_id) where deleted_at is null`, `task (due_at) where deleted_at is null
and closed_at is null`, `task_event (task_id, created_at)`, `comment (task_id, created_at)`.

**Event types** (`task_event.type`) and payloads:

| Type              | Payload                                                                 |
| ----------------- | ----------------------------------------------------------------------- |
| `task.created`    | snapshot of the initial fields                                          |
| `task.updated`    | `{ changes: { field: [old, new] } }`, only fields that actually changed |
| `task.deleted`    | `{}`                                                                    |
| `task.restored`   | `{}`                                                                    |
| `comment.added`   | `{ commentId }`                                                         |
| `comment.edited`  | `{ commentId }`                                                         |
| `comment.deleted` | `{ commentId }`                                                         |

Payloads store IDs, not display names. Names are resolved when the timeline is read, so renaming a
category or person updates the history.

## 4. Server Design

### 4.1 Task service (`src/lib/server/tasks/`)

All task logic lives in a service layer; routes only parse input and render results.

```ts
createTask(actor, input): Promise<Task>
updateTask(actor, taskId, expectedVersion, patch): Promise<Task>   // throws ConflictError, ForbiddenError
deleteTask(actor, taskId) / restoreTask(actor, taskId)
listTasks(actor, filters): Promise<TaskListItem[]>
getTask(actor, taskId): Promise<TaskDetail>                         // includes timeline
addComment / editComment / deleteComment(actor, ...)
```

Each mutation runs in **one transaction** that:

1. Loads the task `FOR UPDATE`.
2. Checks permissions through `can()`, **one check per changed field** (see 4.2).
3. Applies the change with `WHERE version = expectedVersion`, incrementing `version`.
4. Updates `closed_at` when the status moves into or out of a `done`-kind status.
5. Writes the `task_event` row.

`listTasks` and `getTask` apply visibility rules in SQL: children only get rows where
`assignee_id = actor.id` (D12). Hidden tasks return 404, not 403, so their existence isn't revealed.

### 4.2 Field-level authorization

| Patch field                 | Policy action          |
| --------------------------- | ---------------------- |
| name, description, due date | `task:edit-details`    |
| status                      | `task:edit-status`     |
| category                    | `task:edit-category`   |
| assignee                    | `task:edit-assignment` |

On create, a child's `assignee_id` is forced to themselves (`task:create` already enforces this).
The UI hides or disables controls for denied fields, using a `permissions` object computed by the
same policy and sent with the page data.

### 4.3 Due dates (`src/lib/shared/due-date.ts` + `src/lib/server/due-date.ts`)

- Input: `dueDate` (`YYYY-MM-DD`, optional) and `dueTime` (`HH:MM`, optional; requires `dueDate`).
- Store: `Temporal.PlainDateTime` in the household zone → `ZonedDateTime` → UTC instant. A missing
  time becomes 23:59 with `due_has_time = false` (D6).
- Daylight saving: a nonexistent local time (spring-forward gap) resolves forward
  (`disambiguation: 'later'`); an ambiguous one (fall-back) takes the first occurrence.
- Display buckets, computed in the household zone: **Overdue** (past due, not closed),
  **Today**, **Tomorrow**, **This week**, **Later**, **No due date**.
- Time zone change (D16): one transaction updates the household and rewrites every date-only
  `due_at` to 23:59 in the new zone. Timed tasks keep their instant.

### 4.4 Household members (M1-D1, M1-D16)

- `/members` (was `/family`): Admins see all members; other accounts don't see this page.
- **Add member:** display name, username, access level, who oversees them (§4.5), and credential.
  Admin and Member accounts require a password (8+ chars); a Supervised account can have a PIN
  (digits only, `pinMinLength` to 12) or a password.
- **Edit member (M1.8b):** an Admin can change a member's access level and oversight. Renaming,
  deactivating, and resetting credentials stay in M2.
- `credential_kind` is stored so the login page and future reset flows know which one applies.

### 4.5 Access levels and oversight (M1-D14)

**Data.** `user.role` (`parent`/`child`) becomes `user.access_level` (`admin`/`member`/
`supervised`). A new table `oversight (overseer_id, member_id, created_at)`, primary key on the
pair, records who oversees whom. Rules, enforced by the member service and checked by constraints
where possible:

- The overseer is an Admin or Member; the overseen account is a Member or Supervised. Nobody
  oversees themselves. Admins oversee everyone implicitly, so links to or from Admins aren't stored.
- At least one active Admin must remain: the last Admin can't be changed to another level.
- The first account (setup) is an Admin. Migration: `parent` → `admin`, `child` → `supervised`;
  no links are needed because Admins oversee everyone.

**Scope.** An account's _scope_ is itself plus everyone it oversees (everyone, for an Admin). The
policy actor becomes `{ id, accessLevel, oversees: Set<id> }`, loaded once per request in
`hooks.server.ts`, and every rule below is decided in `policy/index.ts` as before.

| Action                               | Admin     | Member                                  | Supervised                   |
| ------------------------------------ | --------- | --------------------------------------- | ---------------------------- |
| See a task                           | any       | assignee in scope                       | own (D12)                    |
| Create a task for                    | anyone    | anyone in scope                         | self (D2)                    |
| Edit name, details, due date         | any       | assignee in scope                       | self-created own tasks (D13) |
| Change status, category              | any       | assignee in scope                       | own (D14, D15)               |
| Reassign                             | to anyone | within scope (from and to)              | no                           |
| Delete / restore                     | any       | assignee in scope                       | no                           |
| Comment                              | any       | assignee in scope                       | own                          |
| Delete someone else's comment        | any       | assignee overseen by them               | no                           |
| Verify, review change requests (M2)  | any       | assignee overseen (not their own tasks) | no                           |
| Create categories                    | yes       | yes                                     | yes (D14)                    |
| Manage members, categories, settings | yes       | no                                      | no                           |

So a Member with no links is an independent adult (a roommate) who sees only their own tasks; a
Member who oversees others gets parent-like powers over exactly those people. Removing a link
takes effect on the overseer's next request; tasks are never moved or deleted by it.

**UI.** The list greets with "Hi, name" when the scope includes others and "My tasks" otherwise;
the Who filter and assignee pickers list the scope. Add/edit member shows the access level as
three radio options with a one-line explanation each, and, for Member and Supervised, "Overseen
by" checkboxes listing the Member accounts (Admins are implied and shown as a note).

## 5. UI Plan

Mobile first; every flow works without JavaScript (M1-D8).

| Route               | Who           | Purpose                                                                                                                                                                                                                                                                           |
| ------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                 | Everyone      | **Task list.** Grouped by due bucket. Parents: filter chips for person, category, status; children see only their own tasks with a category filter. Tasks completed today stay visible, struck through (M1-D12); "Show completed" reveals older ones (last 50, then "Load more"). |
| `/tasks/new`        | Everyone      | Create form: name, description, assignee (parents), category (with inline "New category"), due date and optional time. Opens as a sheet from the list's "+ New task" button.                                                                                                      |
| `/tasks/[id]`       | Visible tasks | **Detail drawer** via SvelteKit shallow routing (full page on direct visit or without JS). Shows fields, inline edit for permitted fields, status control, comments, and a collapsed "History" timeline.                                                                          |
| `/categories`       | Parents       | Rename, recolor, reorder, archive/unarchive.                                                                                                                                                                                                                                      |
| `/family`           | Parents       | Member list and "Add member".                                                                                                                                                                                                                                                     |
| `/settings`         | Parents       | Household name and time zone (M1-D4).                                                                                                                                                                                                                                             |
| `/account/password` | Everyone      | Already built in M0.                                                                                                                                                                                                                                                              |

**Shared layout:** top bar with household name; navigation (Tasks, plus Categories, Family and Settings for parents); account
menu (change password, sign out). Bottom navigation on narrow screens.

**Task row:** checkbox-style quick "Done" toggle (if `task:edit-status`), name, due badge
(red when overdue), category color dot, assignee avatar initial (parents' view). Large touch targets
(44 px).

**Child view:** "My tasks" title, no person filter, bigger rows, friendlier empty state
("Nothing to do. Nice!").

**Accessibility:** the drawer traps focus and returns it on close; the status toggle is a labeled
checkbox; colors always come with text (the due badge says "Overdue", the category shows its name on
the detail view). Checked automatically with axe in e2e.

## 6. Work Breakdown

Each slice is one pull request with its own tests. Sizes are relative: **S** ≈ 1 day,
**M** ≈ 2–3 days, **L** ≈ 4–5 days.

| #     | Slice                                                                                                                                                           | Size | Depends on |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---------- |
| M1.1  | **Schema and seed:** tables from §3, migration with default-status seed, integration-test harness (§7)                                                          | M    | —          |
| M1.2  | **Due-date module:** parse, convert, bucket, format; DST and time zone tests                                                                                    | S    | —          |
| M1.3  | **Family members:** `/family` list and add-member (parents and children, password/PIN), login accepts PINs                                                      | M    | M1.1       |
| M1.4  | **Task service:** create, update (field-level auth, version check, events), delete/restore, list, get; integration tests for every row of the permission matrix | L    | M1.1, M1.2 |
| M1.5  | **App shell:** shared layout, navigation, account menu, toast component, error pages                                                                            | S    | —          |
| M1.6  | **Task list:** buckets, filters (URL query params), show completed, quick Done toggle, child view                                                               | M    | M1.4, M1.5 |
| M1.7  | **Create and edit:** new-task sheet, inline category creation, detail drawer with shallow routing, inline edits, conflict message, delete + Undo                | L    | M1.6       |
| M1.8  | **Comments and history:** comment add/edit/delete, timeline rendering with resolved names                                                                       | M    | M1.7       |
| M1.8b | **Access levels and oversight (M1-D14):** migration from parent/child, oversight table, scoped policy and queries, add/edit member UI, `/members` rename        | M    | M1.8       |
| M1.9  | **Categories and settings:** `/categories` management, `/settings` with time zone change + recompute                                                            | M    | M1.4, M1.5 |
| M1.10 | **Hardening:** full e2e suite (§7.3), axe accessibility checks, 1,000-task performance check, docs, plan updates                                                | M    | all        |

Total: roughly 4–5 weeks of focused work for one developer.

```
M1.1 ──┬── M1.3
       └── M1.4 ──┬── M1.6 ── M1.7 ── M1.8 ──┐
M1.2 ─────┘       └── M1.9 ─────────────────┼── M1.10
M1.5 ─────────────────┴─────────────────────┘
```

M1.2 and M1.5 can start right away, in parallel with M1.1.

## 7. Testing Strategy

### 7.1 Unit (Vitest, server project)

- Due-date module: date-only defaults, timed dates, D19 rejection, DST gaps and overlaps
  (America/Chicago, Europe/London, Australia/Lord_Howe's 30-minute shift), bucket boundaries at
  midnight, time zone change recompute.
- Patch → policy-action mapping (§4.2).
- Validation schemas for task, comment, category, member.

### 7.2 Integration (new Vitest project, real Postgres)

- Files named `*.int.spec.ts` run in the `integration` Vitest project against
  `task_away_integration_test`. A global setup creates that database if it's missing (dev and CI
  alike), wipes it, and applies all migrations, so no manual setup is needed.
- Tests call `resetData()` before each case, which truncates household data but keeps the
  migration-seeded statuses. Files run one at a time against the shared database.
- Coverage: every permission-matrix row against the service (allowed and denied), version
  conflicts, `closed_at` transitions, event payloads, visibility (children never receive siblings'
  tasks from `listTasks`/`getTask`), soft delete/restore.

### 7.3 End-to-end (Playwright)

| Flow                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------- |
| Parent adds a child (PIN) and a second parent                                                                     |
| Parent creates a task for the child with a due date and category; it appears in the right bucket                  |
| Child signs in with a PIN, sees only their own tasks, marks one done                                              |
| Child cannot edit the name/description/due date of a parent-assigned task (controls hidden; forged POST gets 403) |
| Child creates a task for themselves, edits its details, creates a new category inline                             |
| Comments: add, edit own, parent deletes a child's comment; history shows each change                              |
| Delete + Undo; deleted task is gone from lists and its URL returns 404                                            |
| Two parents edit the same task; the second save shows the conflict message                                        |
| Changing the household time zone moves date-only tasks and keeps timed ones                                       |
| Everything above runs at a 390 px viewport (phone) as well as desktop, plus an axe scan of each page              |

### 7.4 Performance check

Seed 1,000 tasks across 5 members; the task list must render server-side in under 150 ms on a
developer machine (a proxy for staying comfortably under a second on a Raspberry Pi 4).

## 8. Definition of Done

- [x] All slices merged; CI green (lint, type check, unit, integration, e2e, image build).
- [x] Every permission-matrix row has an allowed and a denied test (policy unit tests, plus integration tests against the service).
- [x] Every page works without JavaScript and passes the axe scan with no serious violations (M1-D17).
- [x] The performance check passes (M1-D18).
- [ ] Verified by hand on a phone (installed browser, 390 px) and on the arm64 image.
- [x] README feature list and project plan updated; any decisions made along the way added to the
      decisions log.
- [ ] Tagged `v0.1.0` (first public preview), which also publishes the `:latest` image.

## 9. Explicitly Deferred

| Item                                                              | Milestone |
| ----------------------------------------------------------------- | --------- |
| Live updates (SSE) and the polished conflict prompt               | M2        |
| Change requests                                                   | M2        |
| Verification flag, `Awaiting Verification` status, approval flow  | M2        |
| Rename, deactivate, and reset members in the UI                   | M2        |
| Recurring tasks, reminders, notifications, purge of deleted tasks | M3        |
| Custom statuses (Advanced Settings), PWA install, offline reading | M4        |

## 10. Risks

| Risk                                                                   | Mitigation                                                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Field-level permission bugs leak or allow edits                        | Service-layer checks per field, integration tests for every matrix row, and forged-POST e2e tests          |
| Time zone and DST mistakes shift due dates                             | All conversions in one module with explicit DST tests; UTC storage; household-zone rendering               |
| Shallow-routing drawer adds complexity and accessibility issues        | Build it as a normal page first, then enhance; e2e and axe on both paths                                   |
| Short child PINs are guessable by a determined sibling                 | Default PIN length raised to 6 digits (M1-D11); rate limits cap attempts at about 4,800 a day per username |
| Scope creep from M2 features (verification, change requests) during M1 | Section 9 is the boundary; anything new goes to the decisions log first                                    |

## 11. Questions (resolved 2026-11-29)

| #   | Question                                                                 | Answer                                                 |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| Q1  | Pull basic "add family member" into M1?                                  | Yes (M1-D1).                                           |
| Q2  | Soft delete with Undo, or permanent delete?                              | Soft delete with Undo (M1-D2).                         |
| Q3  | Enforce version conflicts in M1?                                         | Yes, with a simple message; full prompt in M2 (M1-D3). |
| Q4  | Household settings (name, time zone) in M1?                              | Yes (M1-D4).                                           |
| Q5  | Default minimum PIN length for children?                                 | 6 digits (M1-D11).                                     |
| Q6  | Keep completed tasks visible until the end of the day they're completed? | Yes, struck through (M1-D12).                          |
