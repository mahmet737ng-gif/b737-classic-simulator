#!/usr/bin/env bash
# Run only on a trusted local machine with PostgreSQL 18 tools and age installed.
# PGSERVICE entries are private; never put connection URLs or secrets in Git.
set -euo pipefail
umask 077
mode="${1:-}"
archive="${2:-}"
[[ -n "$archive" ]] || { echo "Usage: $0 export|restore ARCHIVE.age" >&2; exit 2; }
# Final cutover: source writes must be stopped before export and remain stopped
# until destination is accepted; a dry run can use a separate empty database.
case "$mode" in
 export)
  : "${AGE_RECIPIENT:?Set the offline backup public recipient}"
  [[ ! -e "$archive" ]] || { echo "Archive already exists" >&2; exit 1; }
  tmp="$(mktemp "${archive}.partial.XXXXXX")"
  trap 'rm -f -- "$tmp"' EXIT
  PGSERVICE=unified-source pg_dump --format=custom --no-owner --no-acl |
    age -r "$AGE_RECIPIENT" -o "$tmp"
  [[ -s "$tmp" ]]
  mv -n -- "$tmp" "$archive"
  sha256sum -- "$archive" > "$archive.sha256"
  ;;
 restore)
  : "${AGE_IDENTITY_FILE:?Set the path to the offline backup identity}"
  sha256sum --check "$archive.sha256"
  # Inspect the archive before changing the destination. Never clear a database.
  age -d -i "$AGE_IDENTITY_FILE" "$archive" | pg_restore --list >/dev/null
  count="$(PGSERVICE=unified-target psql -X -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_%' AND c.relkind IN ('r','p','S','v','m','f')")"
  [[ "$count" = 0 ]] || { echo "Target not empty; refusing to restore" >&2; exit 1; }
  age -d -i "$AGE_IDENTITY_FILE" "$archive" |
    PGSERVICE=unified-target pg_restore --dbname="service=unified-target" --exit-on-error --single-transaction --no-owner --no-acl
  ;;
 *) echo "Use export or restore" >&2; exit 2 ;;
esac
