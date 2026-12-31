# Self-hosted Hostinger VPS deployment with Caddy edge and isolated Compose stacks

Alfahd EMS is an internal ISP operations app serving fewer than 100 users per day (<50 concurrent sessions). To keep recurring hosting cost low while preserving clean ownership handover, we replace Railway with a single **client-owned Hostinger VPS** (registered to the client from day one, with the team added as operators). On the VPS we run three isolated Docker Compose projects:

- **`edge`**: Caddy only, owning ports `80` and `443` with automatic HTTPS and zero-config WebSocket proxying for Socket.io `/tracking`, attached to two separate proxy-only Docker networks (`edge-prod` and `edge-staging`) so `staging` containers cannot reach `prod`.
- **`prod`** (`ems.<client-domain>`) and **`staging`** (`staging.ems.<client-domain>`, protected by Caddy basic auth; seed/test data only — never production data): each runs its own API (with in-process BullMQ workers per [ADR 0002](0002-single-node-runtime-for-low-scale.md)), Next.js web container, PostgreSQL 16, Redis 7, volumes, `.env`, and explicit CPU/memory limits (production prioritized). PostgreSQL and Redis are never exposed publicly.

## Considered Options

- **Railway (managed PaaS).** Rejected due to higher recurring monthly cost across API, web, PostgreSQL, and Redis for both staging and production.
- **Nginx + certbot / `nginx-acme`.** Rejected because Caddy provides automatic HTTPS certificate issuance/renewal and zero-config WebSocket proxying with minimal configuration; at `<100 users/day`, Nginx's peak throughput advantage is irrelevant.
- **Separate staging and production VPSes.** Deferred for cost; separate Compose stacks, isolated proxy networks (`edge-prod` vs `edge-staging`), and container CPU/memory limits mitigate cross-impact on a single host.
- **Hostinger VPS snapshots alone for backups.** Rejected because Hostinger overwrites the single previous snapshot whenever a new snapshot is created, and restoring a snapshot or backup rewinds the entire VM (affecting both staging and production).

## Consequences

- **Backups:** Run off-server per-database `pg_dump` backups to **Cloudflare R2** (production nightly, 14-day retention; staging weekly, 7-day retention) with a recorded test restore into a throwaway database before M5b. Take manual Hostinger snapshots before high-risk deploys as a quick whole-VM rollback.
- **Media storage:** Keep **Cloudinary** as the primary production store for photos and reports (with explicitly configured local disk fallback for reports only) so the VPS disk holds no irreplaceable media.
- **Sizing:** Running `edge`, `prod`, and `staging` together (including peak `exceljs`/`pdfkit` report jobs) needs at least **2 vCPU / 8 GB RAM** (e.g., Hostinger KVM 2); a 4 GB tier is too tight for both environments on one host. Cap `prod` at ~4.5 GB and `staging` at ~2 GB total container memory.
- **CI/CD & migrations:** GitHub Actions builds and pushes `api` and `web` Docker images to **GitHub Container Registry (`ghcr.io`)**, auto-deploys `staging` on pushes to `master` over SSH, and promotes `production` only via manual `workflow_dispatch` (or a version tag) after staging verification. Normal deploys keep boot-time `migrate.cli.js` (advisory-locked); destructive or constraint gates such as M4a require a pre-deploy `pg_dump` and a reviewed audit report.
