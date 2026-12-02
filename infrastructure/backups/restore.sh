#!/usr/bin/env bash
set -euo pipefail
if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-dump-file>"
  exit 1
fi
pg_restore -h "${PGHOST:-postgres}" -U "${PGUSER:-erp_user}" -d "${PGDATABASE:-enterprisex}" --clean --if-exists -v "$1"
echo "Restore completed from $1"
