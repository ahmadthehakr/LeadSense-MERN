#!/usr/bin/env bash
# Restore into an isolated database. Never overwrite the running application.
set -euo pipefail
umask 077
: "${RESTORE_URI:?Provide a separate isolated MongoDB URI without a database path}"
: "${SOURCE_DB:?Provide the database name inside the backup}"
: "${ARCHIVE:?Provide encrypted snapshot filename}"
[[ "$SOURCE_DB" =~ ^[a-zA-Z0-9_-]+$ ]]
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
node scripts/tool-config.js restore "$work/mongo.yaml"
target="restore_$(date -u +%Y%m%dT%H%M%SZ)_$RANDOM"
[[ "$(sha256sum "$ARCHIVE" | cut -c1-64)" == "$(cat "$ARCHIVE.sha256")" ]]
openssl cms -decrypt -binary -inform DER -in "$ARCHIVE" -out "$work/archive.gz" -recip "$BACKUP_CERT" -inkey "$BACKUP_KEY"
mongorestore --config="$work/mongo.yaml" --archive="$work/archive.gz" --gzip --nsInclude="$SOURCE_DB.*" --nsFrom="$SOURCE_DB.*" --nsTo="$target.*" --stopOnError --quiet
echo "Restored into $target. Keep outbound jobs disabled until reviewed."

