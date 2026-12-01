# Task Away: notes for Claude

Self-hosted family task manager (AGPL-3.0). SvelteKit 3 + Svelte 5 runes, TypeScript, Drizzle on
Postgres, Tailwind. Plans and decisions: `docs/proj-mgmt/project-plan.md` (D1–D20) and
`docs/proj-mgmt/m1-plan.md` (M1-D1…). Cite decision IDs in code comments when a rule comes from one.

## Commands

- `pnpm db:up`: dev Postgres on port 5433 (`compose.dev.yaml`). If Docker needs the group: `sg docker -c "pnpm db:up"`.
- `pnpm check`, `pnpm lint` (Prettier + ESLint), `pnpm format`.
- `npx vitest --run`: unit (`*.spec.ts`), browser component tests, and integration (`*.int.spec.ts`, real DB created by `tests/integration/global-setup.ts`).
- `pnpm build && npx playwright test`: e2e. Files run in name order on one worker and share
  state, so run the **whole suite**: a single test or file on its own fails (e.g. at sign-in).

## Conventions

- Imports use `#lib/...` subpath imports **with the `.ts` extension**; env comes from `src/env.ts` via `$app/env/private`.
- Authorization lives only in `src/lib/server/policy/index.ts` (`can` / `assertCan`). Services call it; routes and components never re-implement rules.
- Accounts are Admin / Member / Supervised with oversight links (M1-D14). `locals.user` is the policy actor and carries `oversees`; lists filter with `taskScope(actor)`. In tests, build Member actors with `actorFor()` so their links are loaded.
- Services (`src/lib/server/tasks/service.ts` etc.) own all writes, in one transaction per user action. Anything a save creates (e.g. a new category) is created inside that transaction so a failed save leaves nothing behind.
- Service errors: `ValidationError(fields)`, `NotFoundError` (also for tasks the actor may not see, D12), `ConflictError` (stale `version`), `ForbiddenError`. Routes map them with `serviceFailure` from `src/lib/server/http.ts`.
- Forms send `''` for "not set". Validate IDs with `isUuid` before they reach SQL.
- Every page must work without JavaScript (form actions, post-redirect-get); `use:enhance` only improves it. List filters live in the URL; use the helpers in `src/lib/components/tasks/list-query.ts` to keep them through actions and redirects. Pages opened from the list get the list's query via `withListContext` (a `list` URL parameter, then a hidden `listSearch` field) and return with `listReturnHref` (+ `withBanner`).
- Svelte inputs use `defaultValue`, not `value` (hydration would wipe typed text). Because of that, re-key a form (`{#key version}`) when its data must replace what's on screen.
- Shallow-routed drawer: call `refreshAll()` (never `invalidateAll()`, which resets `page.state` and rebuilds the drawer) before `preloadData()` (the preload cache is stale otherwise), and leave the drawer with `replaceState: true` when its task is gone.
- `vite.config.ts` must not import from `tests/` (excluded by `.dockerignore`, breaks the image build).
- Write user-facing text in plain, friendly language.

## Workflow

- Work in slices on a branch (`m1/<slice>`), one PR each; merge with a merge commit and delete the branch.
- Commit, push and merge only when asked. Commits need DCO sign-off (`git commit -s`).
- Add a regression test with each bug fix (integration for services, e2e for UI flows).
- New pages go into `tests/e2e/08-accessibility.e2e.ts` (axe at desktop and 390 px, no sideways scrolling). New e2e files should sign in once and reuse the session (see `helpers.ts`). `09-performance` checks the 1,000-task list against 150 ms locally (600 ms on CI); set `PERF_BUDGET_MS` to override on a slow machine.
