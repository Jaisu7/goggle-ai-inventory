#!/bin/bash
# Fresh demo database and server for the feature walk-through.
set -e
cd "$(dirname "$0")/../.."
export PGHOST=127.0.0.1 PGUSER=postgres
pkill -f "node src/server.js" || true; sleep 1
dropdb --if-exists feat_test >/dev/null 2>&1; createdb feat_test
for f in database/0*.sql; do psql -q -v ON_ERROR_STOP=1 -d feat_test -f $f >/dev/null; done
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/feat_test
cd backend
BOOTSTRAP_USERNAME=admin BOOTSTRAP_PASSWORD='FeatAdminPass2026!' npm run -s bootstrap >/dev/null
npm run -s seed:demo >/dev/null 2>&1
pkill -f "node src/server.js" || true; sleep 1
PORT=3001 HOST=127.0.0.1 SERVE_FRONTEND=true BACKUP_DIR=/tmp/ft-backups MAIL_OUTBOX_DIR=/tmp/ft-mail setsid nohup node src/server.js > /tmp/srv.log 2>&1 < /dev/null &
sleep 4; curl -sf 127.0.0.1:3001/api/health
