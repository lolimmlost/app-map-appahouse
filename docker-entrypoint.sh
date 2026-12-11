#!/bin/sh
# Apply database migrations, then start the server.
# Set MIGRATE_ON_START=false to skip migrations (for example when you run
# them as a separate release step).
set -e

if [ "${MIGRATE_ON_START:-true}" != "false" ]; then
    node .output/migrate/migrate.mjs
fi

exec node .output/server/index.mjs
