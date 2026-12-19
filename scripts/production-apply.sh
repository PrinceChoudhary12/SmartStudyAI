#!/bin/sh
set -eu
test "${CONFIRM_PRODUCTION_DEPLOYMENT:-}" = explicitly-approved || {
  echo 'Passing production deployment approval is required.' >&2
  exit 1
}
environment=${1:?Provide the environment file installed by the authorized deployment operator}
expected_commit=${2:?Provide the reviewed commit SHA}
case "$expected_commit" in *[!0-9a-f]*) exit 2;; esac
test "${#expected_commit}" -eq 40
if [ "$(git rev-parse HEAD)" != "$expected_commit" ]; then
  echo 'The checked-out commit must match the approved release.' >&2
  exit 2
fi
compose() { docker compose --env-file "$environment" -f compose.production.yml "$@"; }
images=$(compose config --images)
api_image=$(printf '%s\n' "$images" | sort -u | awk '/smartstudy.*api@sha256:[0-9a-f]+$/ { print }')
web_image=$(printf '%s\n' "$images" | sort -u | awk '/smartstudy.*web@sha256:[0-9a-f]+$/ { print }')
for image in "$api_image" "$web_image"; do
  printf '%s\n' "$image" | grep -Eq '@sha256:[a-f0-9]{64}$'
  docker pull "$image"
  test "$(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" = "$expected_commit"
done
compose --profile operations run --rm --no-deps migrate
compose up -d --wait --wait-timeout 90 --force-recreate api web
printf 'Production services started using approved revision %s. Run independent HTTPS acceptance before tagging.\n' "$expected_commit"
