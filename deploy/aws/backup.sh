#!/usr/bin/env bash
# Called under the deployment lock, from the selected environment's directory.
set -Eeuo pipefail
umask 077
work=$(mktemp -d backups/.pending.XXXXXX)
trap 'rm -rf -- "$work"' EXIT
trap 'exit 143' TERM
dc() { docker compose --env-file .env -f compose.yaml "$@"; }
dump="$work/cenit.dump"
encrypted="$work/cenit.dump.age"
dc exec -T db pg_dump -U cenit_admin -d cenit_demo -Fc > "$dump"
dc exec -T db pg_restore --list < "$dump" >/dev/null
age -r "$CENIT_BACKUP_AGE_RECIPIENT" -o "$encrypted" "$dump"
rm -- "$dump"
name="$CENIT_RUN_NUMBER-$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}.dump.age"
uri="s3://$CENIT_BACKUP_BUCKET/cenit/$CENIT_ENV/$name"
if ! aws --region "$CENIT_AWS_REGION" s3 cp --no-progress --only-show-errors --sse AES256 "$encrypted" "$uri" ||
   ! aws --region "$CENIT_AWS_REGION" s3 cp --no-progress --only-show-errors "$uri" - | cmp -s "$encrypted" -; then
  echo 'Encrypted backup upload or readback failed; migration was not started.' >&2
  exit 1
fi
mv "$encrypted" "backups/$name"
checksum=$(sha256sum "backups/$name")
printf '%s %s\n' "$uri" "${checksum%% *}"
