#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"

pg_dump -h "${PGHOST:-postgres}" -U "${PGUSER:-erp_user}" -d "${PGDATABASE:-enterprisex}" \
  -F c -b -v -f "$BACKUP_DIR/enterprisex_${TIMESTAMP}.dump"

find "$BACKUP_DIR" -name "enterprisex_*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "Backup completed: $BACKUP_DIR/enterprisex_${TIMESTAMP}.dump"
