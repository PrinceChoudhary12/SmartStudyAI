#!/bin/sh
# Operates only on the isolated Compose staging project and a newly created restore database.
set -eu
environment=${1:?Pass the isolated staging.env file}
output=${2:?Pass a new backup directory outside the source checkout}
test ! -e "$output"
umask 077
mkdir -p "$output"
compose() { docker compose -p smartstudy-v10-staging --env-file "$environment" -f compose.staging.yml "$@"; }
run_db() { compose exec -T db "$@"; }
backup="$output/staging-$(date -u +%Y%m%dT%H%M%SZ).dump"
start=$(date +%s)
run_db pg_dump -U smartstudy_staging -Fc --no-owner --no-privileges smartstudy_staging_test > "$backup"
run_db pg_restore --list < "$backup" > "$backup.contents"
shasum -a 256 "$backup" > "$backup.sha256"
shasum -a 256 -c "$backup.sha256"
restore_db="smartstudy_restore_$(date -u +%Y%m%d%H%M%S)_test"
run_db createdb -U smartstudy_staging "$restore_db"
run_db pg_restore -U smartstudy_staging --exit-on-error --single-transaction --no-owner --no-privileges -d "$restore_db" < "$backup"
fingerprint() {
  run_db psql -XAt -v ON_ERROR_STOP=1 -U smartstudy_staging -d "$1" -c 'SELECT json_build_object(
    '\''users'\'', (SELECT count(*) FROM "User"),
    '\''notes'\'', (SELECT count(*) FROM "Note"),
    '\''synthetic_note'\'', (SELECT count(*) FROM "Note" WHERE "content" = '\''Synthetic vector study notes for recovery.'\''),
    '\''xp'\'', (SELECT coalesce(sum("xp"),0) FROM "ProgressEvent"),
    '\''migrations'\'', (SELECT count(*) FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL)
  );'
}
original=$(fingerprint smartstudy_staging_test)
restored=$(fingerprint "$restore_db")
test "$original" = "$restored"
printf 'Backup and isolated restore verified in %ss. Restored database %s.\n%s\n' "$(( $(date +%s) - start ))" "$restore_db" "$restored"
