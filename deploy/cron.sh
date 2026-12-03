#!/bin/sh
# Scheduler for the two jobs (docs/DEPLOYMENT.md):
#   POST /api/cron/bookings       every 5 minutes  (payment / confirmation timeouts, completions)
#   POST /api/cron/notifications  every 10 minutes (reminders + email / SMS outbox)
# APP_INTERNAL_URL defaults to the "app" service of deploy/docker-compose.prod.yml.
BASE="${APP_INTERNAL_URL:-http://app:3000}"
i=0
sleep 30 # let the app start
while true; do
  curl -fsS -m 120 -X POST -H "Authorization: Bearer ${CRON_SECRET}" "${BASE}/api/cron/bookings" \
    || echo "cron: bookings job failed"
  if [ $((i % 2)) -eq 0 ]; then
    curl -fsS -m 120 -X POST -H "Authorization: Bearer ${CRON_SECRET}" "${BASE}/api/cron/notifications" \
      || echo "cron: notifications job failed"
  fi
  echo
  i=$((i + 1))
  sleep 300
done
