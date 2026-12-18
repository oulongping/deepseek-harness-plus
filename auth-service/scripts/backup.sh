#!/usr/bin/env bash
set -euo pipefail

# Back up the identity-service PostgreSQL database, verify the archive header, and prune old dumps.
# Optional object storage mirror: set MINIO_ALIAS and run `mc alias set` beforehand.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
RETAIN_DAYS="${BACKUP_RETAIN_DAYS:-14}"
DB_USER="${DB_USERNAME:-dsh}"
DB_NAME="${DB_NAME:-dsh_auth}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE="$BACKUP_DIR/dsh-auth-$STAMP.dump"

mkdir -p "$BACKUP_DIR"
docker compose exec -T postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$ARCHIVE"

if [[ ! -s "$ARCHIVE" ]] || [[ "$(head -c 5 "$ARCHIVE")" != "PGDMP" ]]; then
  echo "backup validation failed: $ARCHIVE is not a PostgreSQL custom-format archive" >&2
  rm -f "$ARCHIVE"
  exit 1
fi

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"
else
  shasum -a 256 "$ARCHIVE" > "$ARCHIVE.sha256"
fi

if [[ -n "${MINIO_ALIAS:-}" ]] && command -v mc >/dev/null 2>&1; then
  MINIO_TARGET="$BACKUP_DIR/minio-$STAMP"
  mkdir -p "$MINIO_TARGET"
  mc mirror --overwrite "$MINIO_ALIAS/${MINIO_BUCKET:-dsh-plugins}" "$MINIO_TARGET"
fi

find "$BACKUP_DIR" -maxdepth 1 -name 'dsh-auth-*.dump' -mtime +"$RETAIN_DAYS" -print -delete
find "$BACKUP_DIR" -maxdepth 1 -name 'dsh-auth-*.dump.sha256' -mtime +"$RETAIN_DAYS" -delete

echo "backup written: $ARCHIVE"
