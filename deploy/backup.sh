#!/bin/sh
# Daily database backup (SPEC §8: daily backups kept 30 days). Writes a
# pg_dump custom-format file to /backups and removes files older than
# BACKUP_KEEP_DAYS. Copy /backups off the server too (docs/DEPLOYMENT.md).
KEEP="${BACKUP_KEEP_DAYS:-30}"
while true; do
  file="/backups/munasaba-$(date -u +%Y%m%d-%H%M).dump"
  if pg_dump --format=custom --file="$file"; then
    echo "backup: wrote $file"
  else
    echo "backup: FAILED"
  fi
  find /backups -name 'munasaba-*.dump' -type f -mtime +"$KEEP" -exec rm -f {} \;
  sleep 86400
done
