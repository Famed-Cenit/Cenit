#!/usr/bin/env bash
# Called by deploy.sh under the deployment lock, after a successful delivery. Removes the Cenit images
# that no environment needs anymore. It never prunes, forces or touches volumes or other repositories.
set -Eeuo pipefail
root=$1
for environment in staging production; do
  if [[ -e $root/$environment/recovery-required.json || -e $root/$environment/migration-blocked ]]; then
    echo "Old images kept: $environment needs inspection or recovery."
    exit 0
  fi
done
# Without the images just delivered there is no reliable picture of what to keep.
keep=' '
for image in "$CENIT_APP_IMAGE" "$CENIT_OCR_IMAGE"; do
  id=$(docker image inspect --format '{{.Id}}' "$image")
  keep+="$id "
done
# Each environment keeps what it runs and what it ran before.
for file in "$root"/staging/.env "$root"/staging/previous.env "$root"/production/.env "$root"/production/previous.env; do
  [[ -f $file ]] || continue
  while IFS='=' read -r key image || [[ -n $key ]]; do
    [[ $key == CENIT_APP_IMAGE || $key == CENIT_OCR_IMAGE ]] || continue
    if id=$(docker image inspect --format '{{.Id}}' "$image" 2>/dev/null); then keep+="$id "; fi
  done < "$file"
done
removed=0
for repository in "${CENIT_APP_IMAGE%@*}" "${CENIT_OCR_IMAGE%@*}"; do
  images=$(docker image ls --no-trunc --digests --format '{{.ID}} {{.Repository}}@{{.Digest}}' "$repository")
  while read -r id image; do
    [[ -n $id && $image != *'<none>' && $keep != *" $id "* ]] || continue
    # Docker refuses to remove an image that a container still uses; that one simply stays.
    if docker image rm "$image" >/dev/null; then removed=$((removed + 1)); fi
  done <<< "$images"
done
echo "Old Cenit images removed: $removed."
