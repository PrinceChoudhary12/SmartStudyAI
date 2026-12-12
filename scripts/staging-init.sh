#!/bin/sh
set -eu
directory=${1:?Provide a new directory outside the repository for staging credentials}
test ! -e "$directory"
umask 077
mkdir -p "$directory/tls"
directory=$(cd "$directory" && pwd)
case "$directory" in
  *[!a-zA-Z0-9_./-]*) echo 'Use a staging directory without spaces or special characters.' >&2; exit 1;;
esac
db_password=$(openssl rand -hex 24)
auth_secret=$(openssl rand -hex 32)
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 7 -subj '/CN=localhost' \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout "$directory/tls/tls.key" -out "$directory/tls/tls.crt" 2>/dev/null
# Docker Desktop mounts a test-only private key into a non-root nginx container.
# The containing directory remains private to the local operator.
chmod 755 "$directory/tls"
chmod 644 "$directory/tls/tls.key" "$directory/tls/tls.crt"
cat > "$directory/staging.env" <<EOF_ENV
STAGING_DB_PASSWORD=$db_password
STAGING_DATABASE_URL=postgresql://smartstudy_staging:$db_password@db:5432/smartstudy_staging_test?schema=public&connection_limit=8&pool_timeout=5
STAGING_AUTH_SECRET=$auth_secret
STAGING_TLS_DIR=$directory/tls
EOF_ENV
printf 'Staging environment file: %s/staging.env\n' "$directory"
