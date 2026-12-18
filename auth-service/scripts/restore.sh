#!/usr/bin/env bash
set -euo pipefail

# Restore a verified PostgreSQL custom-format dump into the compose database.
# Usage: RESTORE_CONFIRM=YES ./scripts/restore.sh backups/dsh-auth-YYYYMMDDTHHMMSSZ.dump

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ "${RESTORE_CONFIRM:-}" != "YES" ]]; then
  echo "refusing to restore without RESTORE_CONFIRM=YES" >&2
  exit 2
fi
ARCHIVE="${1:-}"
if [[ -z "$ARCHIVE" || ! -f "$ARCHIVE" ]]; then
  echo "usage: RESTORE_CONFIRM=YES $0 <backup.dump>" >&2
  exit 2
fi
if [[ -f "$ARCHIVE.sha256" ]]; then
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$(dirname "$ARCHIVE")" && sha256sum -c "$(basename "$ARCHIVE.sha256")")
  else
    (cd "$(dirname "$ARCHIVE")" && shasum -a 256 -c "$(basename "$ARCHIVE.sha256")")
  fi
fi
if [[ "$(head -c 5 "$ARCHIVE")" != "PGDMP" ]]; then
  echo "invalid PostgreSQL custom-format archive: $ARCHIVE" >&2
  exit 1
fi

DB_USER="${DB_USERNAME:-dsh}"
DB_NAME="${DB_NAME:-dsh_auth}"

docker compose stop admin-web auth-backend
docker compose exec -T postgres pg_restore --clean --if-exists --no-owner -U "$DB_USER" -d "$DB_NAME" < "$ARCHIVE"
docker compose up -d auth-backend admin-web
echo "restore complete; verify http://localhost:8080/actuator/health"
