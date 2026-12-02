# EnterpriseX – Deployment Architecture Guide

## Production Architecture
- **Nginx Reverse Proxy** (`infrastructure/nginx/conf.d/ssl.conf.template`): Terminates TLS 1.2/1.3, enforces HSTS/CSP/X-Frame-Options headers, and routes `/` to Next.js, `/api/` to Express, and `/analytics/` to FastAPI.
- **Production Compose Overlay** (`docker-compose.prod.yml`): Closes direct host port bindings for PostgreSQL and Redis and enables TLS Nginx + Prometheus (`infrastructure/monitoring/prometheus.yml`).
- **Backend API**: Express + Prisma with `Dockerfile` running `npx prisma migrate deploy` safely.
- **PostgreSQL 16**: Automated `pg_dump` / `pg_restore` scripts in `infrastructure/backups/backup.sh` and `infrastructure/backups/restore.sh`.
- **Redis 7**: BullMQ queues (`email-notifications`) and rate-limit/cache support.

> **External Cloud Dependencies**: Local/CI builds validate Docker images, Nginx TLS templates, and CI/CD tags (`v*` via `.github/workflows/cd.yml`). Deploying to a live public domain (`https://erp.example.com`) requires provisioning a cloud VM/managed host, DNS `A`/`AAAA` records pointing to the host, Let's Encrypt / CA-issued certificates (`infrastructure/nginx/generate-dev-certs.sh` generates self-signed dev/staging certs), and cloud secrets (`CLOUD_DEPLOY_HOST`, `CLOUD_DEPLOY_USER`, `CLOUD_DEPLOY_SSH_KEY`) in GitHub Actions.

## Backup & Recovery Procedure
```bash
# Generate self-signed certs for staging/local HTTPS verification
bash infrastructure/nginx/generate-dev-certs.sh localhost

# Validate and boot production stack locally
docker compose -f docker-compose.yml -f docker-compose.prod.yml config
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# Backup database (script)
bash infrastructure/backups/backup.sh

# Restore database (script)
bash infrastructure/backups/restore.sh /backups/enterprisex_latest.dump
```
