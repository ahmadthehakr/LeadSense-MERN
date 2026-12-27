#!/usr/bin/env bash
# Pause writers before this database-specific logical export.
set -euo pipefail
umask 077
: "${BACKUP_CERT:?Choose a dedicated backup public certificate}"
: "${BACKUP_DIR:?Choose a private backup directory}"
mkdir -p "$BACKUP_DIR"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
node --env-file-if-exists=.env scripts/tool-config.js backup "$work/mongo.yaml"
out="$BACKUP_DIR/leadsense-$(date -u +%Y%m%dT%H%M%SZ).archive.gz.cms"
test ! -e "$out"
mongodump --config="$work/mongo.yaml" --archive --gzip --quiet | openssl cms -encrypt -binary -stream -aes-256-gcm -outform DER -out "$work/snapshot" "$BACKUP_CERT"
mv "$work/snapshot" "$out"
sha256sum "$out" | cut -c1-64 > "$out.sha256"
echo "Snapshot saved to $out"

