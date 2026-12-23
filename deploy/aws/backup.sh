#!/usr/bin/env bash
# Called under the deployment lock, from the selected environment's directory.
set -Eeuo pipefail
umask 077
case "${1:-}" in
  '') [[ $# == 0 && $CENIT_RUN_NUMBER =~ ^[1-9][0-9]*$ ]]; label=$CENIT_RUN_NUMBER ;;
  --scheduled) [[ $# == 2 ]]; CENIT_ENV=$2; label=daily ;;
  *) exit 2 ;;
esac
[[ $CENIT_ENV == staging || $CENIT_ENV == production ]]
[[ $CENIT_BACKUP_BUCKET =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]]
[[ $CENIT_BACKUP_AGE_RECIPIENT =~ ^age1[0-9a-z]+$ ]]
install -d -m 700 backups
work=$(mktemp -d backups/.pending.XXXXXX)
trap 'rm -rf -- "$work"' EXIT
trap 'exit 143' TERM
dc() { docker compose --project-name "cenit-$CENIT_ENV" --env-file .env -f compose.yaml "$@"; }
dump="$work/cenit.dump"
encrypted="$work/cenit.dump.age"
dc exec -T db pg_dump -U cenit_admin -d cenit_demo --lock-wait-timeout=10s -Fc > "$dump"
dc exec -T db pg_restore --list < "$dump" >/dev/null
age -r "$CENIT_BACKUP_AGE_RECIPIENT" -o "$encrypted" "$dump"
rm -- "$dump"
name="$label-$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}.dump.age"
uri="s3://$CENIT_BACKUP_BUCKET/cenit/$CENIT_ENV/$name"
if ! aws --region "$CENIT_AWS_REGION" s3 cp --no-progress --only-show-errors --sse AES256 "$encrypted" "$uri" ||
   ! aws --region "$CENIT_AWS_REGION" s3 cp --no-progress --only-show-errors "$uri" - | cmp -s "$encrypted" -; then
  echo 'Encrypted backup upload or readback failed.' >&2
  exit 1
fi
checksum=$(sha256sum "$encrypted")
if [[ $label != daily ]]; then
  mv "$encrypted" "backups/$name"
fi
printf '%s %s\n' "$uri" "${checksum%% *}"
