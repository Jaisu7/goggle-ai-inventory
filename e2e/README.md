# Browser smoke test

Checks the real screens in a real browser: sign in, "Switch employee", the operator's
CUT THIS FIRST flow (one "Cut done", name a leftover and show what to write on it, a ruined sheet),
the manager's approvals and loan ledger, and that the accountant is read-only.

Run it against a **freshly seeded test** database, never the live one. It creates users and a
job named `E2E-*`, and the operator steps act on whatever the laser screen shows as CUT THIS
FIRST, so leftover jobs from an earlier run change what it does. Reseed between runs:

```
dropdb fastrack_test && createdb fastrack_test
psql -d fastrack_test -f ../database/001_init.sql   # and the rest, in order
cd ../backend && npm run bootstrap && npm run seed:demo
```

If the queue is not clean the test stops at once and says so, instead of timing out.

```
cd e2e
npm install
npx playwright install chromium
E2E_BASE_URL=http://127.0.0.1:3001 E2E_ADMIN=admin E2E_ADMIN_PASSWORD='your-test-admin-password' npm test
```
