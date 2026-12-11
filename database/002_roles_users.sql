-- Step 2: eight roles, forced password change, audit log. Safe to run more than once.
BEGIN;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role='designer' WHERE role='viewer';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN ('owner','manager','accountant','admin','programmer','designer','store_manager','operator'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS audit_log (id bigserial PRIMARY KEY,actor_id uuid REFERENCES users(id),action text NOT NULL,target text,detail jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS audit_log_created ON audit_log(created_at DESC);
COMMIT;
