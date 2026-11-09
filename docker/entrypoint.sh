#!/bin/sh
set -eu
mkdir -p "${FILE_STORAGE_DIR:-/data/uploads}"
echo "应用数据库迁移..."
attempts=0
until npx prisma migrate deploy; do
  attempts=$((attempts + 1))
  if [ "$attempts" -ge 30 ]; then
    echo "数据库迁移失败"
    exit 1
  fi
  echo "等待数据库... (${attempts})"
  sleep 2
done
if [ "${SEED_ON_BOOT:-true}" = "true" ]; then
  echo "写入种子数据..."
  npx tsx prisma/seed.ts
fi
exec npx next start -H 0.0.0.0 -p "${PORT:-43123}"
