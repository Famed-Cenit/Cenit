#!/usr/bin/env bash
# Run only on the Cenit node, after a normal reviewed deployment to staging.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 && $# -ge 2 && $# -le 4 ]]
archive=$(realpath -- "$1")
action=$2
confirmation=${3:-}
backup=${4:-}
[[ -f $archive && -r $archive && ${CENIT_ENV:-staging} == staging ]]
case "$action" in
  preview) [[ $# == 2 ]] ;;
  apply) [[ $# == 4 && $confirmation =~ ^[0-9a-f]{64}$ && -s $backup && -r $backup ]] ;;
  *) exit 2 ;;
esac
if [[ $action == apply ]]; then backup=$(realpath -- "$backup"); fi
command -v docker >/dev/null
python3 -c 'import sys; assert sys.version_info >= (3,11)'
exec 9>/run/lock/cenit-aws.lock
flock -w 600 9
exec 8>/run/lock/cenit-azure.lock
flock -w 600 8
cd /opt/cenit/staging
[[ $(pwd -P) == /opt/cenit/staging && -f .env && -f compose.yaml ]]
dc(){ docker compose --project-name cenit-staging --env-file .env -f compose.yaml "$@"; }
app=$(dc ps -q app)
db=$(dc ps -q db)
for id in "$app" "$db"; do
  [[ $id =~ ^[0-9a-f]{12,64}$ ]]
  [[ $(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$id") == cenit-staging ]]
done
[[ $(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "$db") == db ]]
migrator_image=$(dc --profile migration config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["migrate"]["image"])')
[[ $(docker image inspect --format '{{.Id}}' "$migrator_image") == "$(docker inspect --format '{{.Image}}' "$app")" ]]
work=$(mktemp -d /tmp/cenit-nutrition.XXXXXX)
trap '[[ $work == /tmp/cenit-nutrition.* && -d $work ]] && rm -rf -- "$work"' EXIT
mkdir -p "$work/deploy"
docker cp "$app:/app/deploy/scripts" "$work/deploy/scripts"
backup_hash=''
if [[ $action == apply ]]; then backup_hash=$(sha256sum -- "$backup"); backup_hash=${backup_hash%% *}; fi
arguments=("$action")
if [[ $action == apply ]]; then arguments+=("$confirmation" "$backup_hash"); fi
# Only source code is copied to the temporary directory. Personal rows travel through a pipe.
CENIT_IMPORT_PIPE=1 PYTHONDONTWRITEBYTECODE=1 python3 "$work/deploy/scripts/prepare_nutrition_import.py" --archive "$archive" --stream |
  dc --profile migration run --rm --no-deps -T -e CENIT_ENV=staging --entrypoint node migrate \
    /app/operations/db/import/cli-argos-staging.js "${arguments[@]}"
