# AGENTS.md

pnpm monorepo (ESM, Node >=24). Active packages:

- `apps/api` — `@alfahd/api`, NestJS 12 REST API, SWC build, Vitest.
- `apps/web` — `fahd-dashboard`, Next.js 16 / React 19 App Router, Tailwind v4, Vitest.
- `packages/types` — `@alfahd/types`, shared TS enums (`Role`, `TicketStatus`, `RouterStatus`, etc.), tsc build.

`apps/mobile` not yet exists; do not reference it.

## Critical gotchas

- `apps/api` depends on `@alfahd/types` via `workspace:*`, resolved from its **built** `dist/` (not `src/`). Always build types _before_ anything that compiles/imports them: `pnpm --filter @alfahd/types build` (or `types:dev` watch). CI runs this exact order: types build -> api lint -> api build -> api test. A fresh `pnpm install` alone is NOT enough.
- ESM: relative imports in API source require the explicit `.js` extension (`./app.module.js`, not `./app.module`). Omit it and it breaks at runtime.
- `nest build -b swc` and `nest start --watch -b swc` skip type checking. Run `pnpm typecheck` yourself after edits.
- The API validates `apps/api/.env` with Zod at boot (`src/config/env.validation.ts`). Copy `apps/api/.env.example` first: dev, single e2e files, and full e2e all compile the real `AppModule`, so missing env vars fail even when no Docker service is running.
- Redis is required at startup (`RedisModule.onModuleInit` pings it); the Postgres pool connects lazily. `pnpm api:dev` therefore needs `pnpm infra:up`, while unit/e2e tests stub Redis and do not need Docker.
- The web auth guard is `apps/web/src/proxy.ts` — Next.js 16 renamed middleware to `proxy`. Do not create `middleware.ts`; it will not run. The guard only checks refresh-cookie presence; the API is the sole enforcement point.
- Web UI is shadcn `base-nova` built on `@base-ui/react` primitives, not Radix. Use the shadcn CLI with the existing `components.json`; do not introduce `@radix-ui/*`.

## Commands (from repo root)

- `pnpm dev` — builds types, then runs all `dev` scripts in parallel (types watch + api + web)
- `pnpm api:dev` — canonical api watch server (builds types first, then `start:dev`; reads `PORT`, default 3000)
- `pnpm web:dev` — Next.js dev server (`fahd-dashboard`). Its script pins `--port 3001`, so it cannot collide with the API. Do **not** drop that flag: Next.js also defaults to 3000, and if the dashboard takes 3000 the API cannot start and `API_URL` points the rewrite back at the dashboard itself, so every login fails with a generic connection error.
- `pnpm infra:up` / `pnpm infra:down` — start/stop local services (`docker compose up -d` / `down`)
- `pnpm api:build` — SWC build; `pnpm web:build` — Next.js build; `pnpm types:build` — build shared types; `pnpm build` — recursive build
- `pnpm typecheck` — `tsc --noEmit` via `pnpm -r typecheck` (types, api, and web all define it)
- `pnpm lint` / `pnpm test` — must stay as `pnpm -r` delegation. Do NOT replace with direct `eslint`/`vitest` calls: no ESLint config or vitest binary exists at root (they live in the workspace packages only). This broke PR #18.
- Focused checks:
  - `pnpm --filter @alfahd/api typecheck` — type-check only the api package
  - `pnpm --filter @alfahd/api test` — unit tests (`**/*.spec.ts` via `vitest.config.ts`)
  - `pnpm --filter @alfahd/api test -- src/auth/auth.service.spec.ts` — single unit file
  - `pnpm --filter @alfahd/api test:e2e` — e2e (`**/*.e2e-spec.ts` via `vitest.config.e2e.ts`, runs serially)
  - `pnpm --filter @alfahd/api test:e2e -- test/auth.e2e-spec.ts` — single e2e file
  - `pnpm --filter fahd-dashboard test` — web tests (`*.spec.ts`/`*.spec.tsx`); add ` -- <path>` for one file
  - `pnpm --filter @alfahd/api lint` / `pnpm --filter fahd-dashboard lint`
- Opt-in real-service suites (`*.pg.spec.ts`, `*.redis.pg.spec.ts`, `*-real.e2e-spec.ts`) skip unless their own env vars are set (e.g. `INVENTORY_TEST_DATABASE_URL` + `IMPORT_TEST_REDIS_URL`, or `RUN_REAL_STATUS_TESTS=1`). Read the spec header before assuming they cover the change.
- Local services: `docker compose up -d` starts postgres:16 (user `alfahd`, db `alfahd_ems`, port 5432) and redis:7.
- Database: `pnpm db:setup` — migrate + seed. Individual scripts in `@alfahd/api`: `db:generate` (drizzle-kit generate, writes to `drizzle/`; no DB needed), `db:migrate`, `db:seed`, `db:studio`. Unlike tests, `db:migrate`/`db:seed` DO require the Docker Postgres running. `db:seed` inserts `admin@alfahd.local`, `warehouse@alfahd.local`, `cs@alfahd.local`, `tech@alfahd.local` (all `password123`) with `onConflictDoNothing`, and runs plain `node src/database/seed.ts` using Node's native type stripping.

- Git hooks (installed via root `prepare: husky` on `pnpm install`):
  - `pre-commit` (`.husky/pre-commit` -> `pnpm exec lint-staged`): uses isolated per-package `.lintstagedrc.json` in `apps/api` and `apps/web` (no root config, no ESLint/Prettier in `packages/types`, and 1-file onboarding for the upcoming mobile workspace `#229`).
  - `pre-push` (`.husky/pre-push` -> `scripts/pre-push.mjs`): scoped typecheck that reads pushed ref ranges, falls back to merge-base against `origin/master` on new branches, falls back to full `@alfahd/types` build + all workspace typechecks when diff cannot be resolved, auto-builds `@alfahd/types` if `dist/index.d.ts` is missing, never runs tests, and uses a 1-line `WORKSPACE_TYPECHECK_MAP` entry for `#229` mobile.
  - CI (`.github/workflows/ci.yml`): triggered on `pull_request` and `push` to `master`; runs path-scoped `api` (typecheck, lint, `format:check`, build, unit tests), parallel `api-e2e`, `web` (typecheck, lint, `format:check`, build, unit tests), full-stack `e2e-browser` (Playwright Chromium with Postgres 16 + Redis 7, migrate/seed, built API & web, local report storage), `contracts-and-scripts` (Phase 2 OpenAPI snapshot check + `scripts/pre-push.test.mjs`), and `audit` (on dependency changes), all gated by an always-reporting `ci-gate` job. Do not bypass it; keep it green before pushing.
- Phase 2 OpenAPI snapshot: CI runs `node --test docs/contracts/phase-2-openapi.test.mjs`. The snapshot is hand-curated, not generated from Nest metadata; after an intentional contract change, regenerate with `node docs/contracts/generate-phase-2-openapi.mjs` and review the diff.

## Env & data layer

- Backend template is `apps/api/.env.example` (copy to `apps/api/.env`; both exist, `.env` is gitignored).
- Web template is `apps/web/.env.example` (copy to `apps/web/.env.local`). It needs **`API_URL`** — the server-only rewrite target for `/api/*` in `apps/web/next.config.ts`, which **throws at build time if unset**. Since `.env.local` is gitignored, CI writes it explicitly (see the `Write Web environment config` step in `.github/workflows/ci.yml`); any fresh clone or `pnpm build` needs it. Do **not** use `NEXT_PUBLIC_API_URL`: it is inlined into the client bundle and leaks the internal host.
- **`PORT` in `apps/web/.env.local` does not set the Next.js port.** Next.js ignores it; `next dev` binds 3000, colliding with the API. Always pass `--port 3001` (see "Commands" above).
- API env schema also requires: `REDIS_HOST`+`REDIS_PORT` (or `REDIS_URL`), `EMAIL_PROVIDER=smtp` plus the four `SMTP_*` vars, and — in production only — all three Cloudinary vars. `REFRESH_COOKIE_SAME_SITE=none` requires `REFRESH_COOKIE_SECURE=true` or startup is rejected.
- Backend routes are unversioned (`/auth/login`); the web rewrite maps `/api/:path*` to them. A 404 usually means the request hit the dashboard instead of the API (check `API_URL` and port 3001).
- Local port conflicts are the most common cause of a mysterious 500: a **native PostgreSQL service on 5432 shadows the `postgres` container**, so the API reaches a different database and auth routes 500 with `password authentication failed`. Diagnose with `Get-NetTCPConnection -LocalPort 5432 -State Listen`.

## Style

- Swagger: the API mounts Swagger UI at `/` (OpenAPI JSON at `/-json`) in non-production only. New endpoints/DTOs get `@nestjs/swagger` decorators (see `auth/` and `users/` for the pattern).
- Nested agent docs: `apps/web/AGENTS.md` contains auto-generated Next.js rules ("this is NOT the Next.js you know" — check `node_modules/next/dist/docs/` before writing web code). Its marker block is **re-added by `next dev`** — do not remove it from a diff; committing it alongside your work keeps the tree clean. `apps/web/CLAUDE.md` is just `@AGENTS.md`.
- Prettier config is per package: `apps/api` uses single quotes, `trailingComma: all`; `apps/web` uses double quotes, `trailingComma: es5`, and enforces semicolons. Both use printWidth 100 and 2-space indent. `.editorconfig` mandates LF.
- `apps/api/eslint.config.mjs`: Prettier recommended; `@typescript-eslint/no-explicit-any` is error (strictly enforced across all files); unused vars warn, ignore args prefixed `_`. Web lint is `eslint-config-next` and makes unused vars an error.
- Default branch is `master`. CI (`ci.yml`) runs path-scoped jobs (`api`, `api-e2e`, `web`, `e2e-browser`, `contracts-and-scripts`, `audit`, gated by `ci-gate`) on `pull_request` and `push` to `master`; `deploy.yml` builds/pushes both `api` and `web` images to GHCR, auto-deploys `staging` on pushes to `master`, and deploys `prod` via manual `workflow_dispatch` (see `docs/adr/0003-self-hosted-vps-deployment.md`).
- CI uses `packageManager` from `package.json` (pnpm 12.30.1, Node 24) with `--frozen-lockfile` via `.github/actions/setup-workspace`; `pnpm audit --audit-level=high` runs on dependency changes (`deps`) and does not fail the build.
- Use `git switch <branch>` instead of `git checkout` for branch switching (safer, explicit intent).
- Update feature branches with `git rebase origin/master`, never `git merge origin/master`: merge commits break GitHub's rebase button (`This branch can't be rebased`). On pnpm conflicts, union both sides' `allowBuilds` in `pnpm-workspace.yaml`, then regenerate (never hand-edit markers): `pnpm install --no-frozen-lockfile && git add pnpm-workspace.yaml pnpm-lock.yaml && git rebase --continue`.
- Commit messages must use conventional prefix + useful what/why, e.g. `feat: introduce JWT guard to help protect routes`, `fix: restore root lint delegation to help unbreak CI`. Never vague (`fix stuff`, `update`). Only commit, amend, push, or open PRs when explicitly asked.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for Marwan-Mamdouh/alfahd-ems. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: root `GLOSSARY.md`, existing decisions in `docs/decisions/`, and `docs/adr/` as the planned ADR location. See `docs/agents/domain.md`. Use glossary terms; flag contradictions instead of silently overriding a recorded decision.

### Phase 2 contracts

Before proposing or changing Phase 2 contracts or behavior, read `docs/contracts/phase-2-handoff.md`, `docs/contracts/phase-2-review-agenda.md` and `docs/contracts/phase-2-proposed-contracts.md`; consult `docs/contracts/phase-2-wire-contracts.md` and `docs/contracts/phase-2-openapi.json` for the source snapshot. Distinguish user-confirmed directions from unapproved proposals and verify against current code and owning developers before implementation.

### Skills and specs

Reusable skills live in `.agents/skills/`; speckit commands live in `.opencode/commands/speckit.*` and write feature specs under `specs/NNN-name/`. Long-running orchestration notes (Windows worktrees, test-evidence rules) are in `.opencode/orchestrator/learnings.md`.
