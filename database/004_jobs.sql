-- Step 5: jobs, programs (one Lantek program = one sheet, quantity N = N sheets), notices. Safe to re-run.
BEGIN;
CREATE TABLE IF NOT EXISTS jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL,designer_id uuid REFERENCES users(id),dispatch_date date,remarks text,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz);
CREATE TABLE IF NOT EXISTS programs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,seq bigserial,program_no text NOT NULL,material text NOT NULL REFERENCES catalog_materials(code),thickness_mm numeric(6,2) NOT NULL REFERENCES catalog_thicknesses(mm),sheet_size text NOT NULL REFERENCES catalog_sizes(code),sheet_source text NOT NULL DEFAULT 'FULL' CHECK(sheet_source IN ('FULL','LEFTOVER')),leftover_ref text,quantity integer NOT NULL CHECK(quantity>0 AND quantity<=1000),cut_done integer NOT NULL DEFAULT 0 CHECK(cut_done>=0),priority text NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Urgent','High','Normal','Low')),status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','completed')),created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,CHECK(cut_done<=quantity));
CREATE INDEX IF NOT EXISTS programs_open ON programs(status) WHERE status<>'completed';
CREATE INDEX IF NOT EXISTS programs_job ON programs(job_id);
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES programs(id);
CREATE TABLE IF NOT EXISTS notifications (id bigserial PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,message text NOT NULL,job_id uuid REFERENCES jobs(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id,created_at DESC);
COMMIT;
