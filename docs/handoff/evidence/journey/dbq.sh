#!/bin/bash
# usage: dbq.sh "SQL"  -- local acceptance DB only, read queries
set -a; . ~/workspace/tools/almeaa-stack/stack.env; set +a
PGBIN="$HOME/workspace/tools/almeaa-stack/node_modules/@embedded-postgres/linux-x64/native/bin"
# DATABASE_URL contains local test password; pass through env to psql via connection string, never print it
"$PGBIN/psql" "$DATABASE_URL" -At -F ' | ' -c "$1"
