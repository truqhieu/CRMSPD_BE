#!/bin/sh
set -e

echo "Running Prisma migrate deploy..."
npx prisma migrate deploy

echo "Starting CRMSPĐ_BE..."
exec node dist/main.js
