# Hostinger VPS Deployment (ADR 0003)

This directory contains the three isolated Docker Compose stacks and off-server backup tooling for deploying Alfahd EMS onto a single client-owned Hostinger VPS (KVM 2+, 2 vCPU / 8 GB RAM).

## Layout

- `edge/` — Caddy reverse proxy (owns ports `80`/`443`), automatic HTTPS, zero-config WebSocket proxying for Socket.io `/tracking`, and HTTP Basic Auth on `staging`. Attached to two separate proxy-only networks (`edge-prod`, `edge-staging`).
- `prod/` — Production stack (`alfahd-prod`, ~4.5 GB memory cap): API (in-process BullMQ workers per ADR 0002), Next.js standalone web app, PostgreSQL 16, Redis 7. Postgres and Redis are internal-only and never exposed publicly.
- `staging/` — Isolated staging stack (`alfahd-staging`, ~2.0 GB memory cap): separate DB, Redis, network, volumes, and `.env`. **Seed/test data only — never copy production data into staging.**
- `scripts/backup-pg-to-r2.sh` — Per-database `pg_dump` backup to Cloudflare R2 with retention pruning.

## Initial VPS Setup Order

Copy `deploy/` to the VPS (e.g. `/opt/alfahd-ems/deploy`) and start the stacks in order so `edge-prod` and `edge-staging` exist before `prod` and `staging` attach to them:

1. **Edge (`edge/`)**

   ```bash
   cd /opt/alfahd-ems/deploy/edge
   cp .env.example .env
   # Generate staging basic-auth bcrypt hash:
   docker run --rm caddy:2.10-alpine caddy hash-password --plaintext 'CHANGE_ME'
   # Edit .env with ACME_EMAIL, PROD_DOMAIN, STAGING_DOMAIN, STAGING_BASIC_AUTH_USER, STAGING_BASIC_AUTH_HASH
   docker compose up -d
   ```

2. **Staging (`staging/`)**

   ```bash
   cd /opt/alfahd-ems/deploy/staging
   cp .env.example .env
   chmod 600 .env
   # Fill in staging-only secrets (matching apps/api/src/config/env.validation.ts)
   docker compose pull && docker compose up -d
   ```

3. **Production (`prod/`)**

   ```bash
   cd /opt/alfahd-ems/deploy/prod
   cp .env.example .env
   chmod 600 .env
   # Fill in production secrets (distinct JWT secrets, Cloudinary, FCM, SMTP, Postgres)
   docker compose pull && docker compose up -d
   ```

## GitHub Actions Secrets & Environments

`.github/workflows/deploy.yml` builds and pushes `api` and `web` images to GHCR (`ghcr.io/<owner>/alfahd-ems-{api,web}`), auto-deploys `staging` on pushes to `master`, and deploys `prod` only via manual `workflow_dispatch`.

Configure these GitHub Environments:

- `staging` — auto-deployed on `master` pushes.
- `production` — add required reviewers / protection rules for manual promotion.

Required repository/environment secrets:

| Secret | Purpose |
| --- | --- |
| `VPS_HOST` | Hostinger VPS IP or hostname |
| `VPS_USER` | SSH deployment user (member of `docker` group) |
| `VPS_SSH_KEY` | Private SSH key authorized on the VPS |
| `VPS_SSH_KNOWN_HOSTS` | Output of `ssh-keyscan -H <VPS_HOST>` |
| `VPS_DEPLOY_DIR` | Path to `deploy/` on the VPS (e.g. `/opt/alfahd-ems/deploy`) |
| `GHCR_USERNAME` | GitHub username or org bot account with `read:packages` |
| `GHCR_READ_TOKEN` | Token with `read:packages` used by the VPS to pull GHCR images |

To promote a verified staging build to production without rebuilding, trigger **Actions → Deploy → Run workflow**, choose `environment: prod`, and pass the verified `sha-<commit>` tag as `image_tag`.

## VPS `.env` Keys Summary

- `edge/.env`: `ACME_EMAIL`, `PROD_DOMAIN`, `STAGING_DOMAIN`, `STAGING_BASIC_AUTH_USER`, `STAGING_BASIC_AUTH_HASH`.
- `prod/.env` & `staging/.env`: `API_IMAGE`, `WEB_IMAGE`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL`, `CORS_ORIGINS`, `EMAIL_PROVIDER`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `PUSH_PROVIDER`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (plus optional attendance/tracking/report-fallback vars documented in each `.env.example`).
- `scripts/.env.backup`: `R2_ENDPOINT_URL`, `R2_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`.

## Off-Server Backups (Cloudflare R2)

Requires `aws` CLI v2 on the VPS. Configure `scripts/.env.backup` (`chmod 600`) from `scripts/.env.backup.example` and install cron entries:

```cron
# Production nightly at 02:30 UTC (14-day retention)
30 2 * * * /opt/alfahd-ems/deploy/scripts/backup-pg-to-r2.sh --env prod >> /var/log/alfahd-backup-prod.log 2>&1

# Staging weekly on Sundays at 03:30 UTC (7-day retention)
30 3 * * 0 /opt/alfahd-ems/deploy/scripts/backup-pg-to-r2.sh --env staging >> /var/log/alfahd-backup-staging.log 2>&1
```

### Test Restore Verification

Download a dump from R2 and restore it into a throwaway PostgreSQL 16 container before M5b:

```bash
aws s3 cp s3://<R2_BUCKET>/prod/<dump-file>.dump ./restore-test.dump --endpoint-url "$R2_ENDPOINT_URL"
docker run -d --name pg-restore-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=restore_test postgres:16-alpine
# Wait until ready, then:
docker exec -i pg-restore-test pg_restore -U postgres -d restore_test --no-owner --no-acl < ./restore-test.dump
docker exec pg-restore-test psql -U postgres -d restore_test -c '\dt'
docker rm -f pg-restore-test && rm -f ./restore-test.dump
```
