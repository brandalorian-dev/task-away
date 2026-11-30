# Contributing to Task Away

Thanks for helping. This guide covers what you need to know before opening a pull request.

## Ground rules

- **Privacy first:** no telemetry, analytics, or third-party calls unless a user explicitly turns
  on a feature that needs them.
- **Permissions live in one place:** every authorization decision goes through
  `src/lib/server/policy/`. Never check `role === 'parent'` inline. If you change a rule, update
  `policy.spec.ts` in the same pull request.
- **Keep it light:** Task Away should run comfortably on a Raspberry Pi. Prefer small dependencies
  that ship arm64 prebuilt binaries.
- **Big changes:** open an issue first for new features or anything that changes the scope in
  the [project plan](docs/proj-mgmt/project-plan.md).

## Development setup

See [README.md](README.md#development). Before pushing, run:

```sh
pnpm lint && pnpm check && pnpm test
```

Schema changes: edit `src/lib/server/db/schema.ts`, run `pnpm db:generate --name <what-changed>`,
and commit the generated SQL in `drizzle/`. Don't edit migrations that have already been released.

## Developer Certificate of Origin (DCO)

Task Away uses the [Developer Certificate of Origin](https://developercertificate.org/) instead of a
CLA. Signing off a commit certifies that you wrote the change, or otherwise have the right to submit
it under the project's license (AGPL-3.0-or-later).

Sign off every commit with `-s`:

```sh
git commit -s -m "Add category filter"
```

This adds a trailer that uses your real name and an email address you control:

```
Signed-off-by: Your Name <you@example.com>
```

Pull requests with unsigned commits can't be merged. To fix the most recent commit, run
`git commit --amend -s`. For several commits, run `git rebase --signoff main`.

## Pull requests

- Keep each pull request focused on one change, with tests.
- Describe what changed and why. Link the issue if there is one.
- CI must pass: lint, type-check, unit tests, end-to-end tests, and the Docker build.

## Reporting security issues

Don't open a public issue. See [SECURITY.md](SECURITY.md).
