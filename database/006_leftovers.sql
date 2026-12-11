-- Step 7: leftovers named FT-1, FT-2... shared by both companies, kept in sections L1-L5+. Safe to re-run.
BEGIN;
CREATE SEQUENCE IF NOT EXISTS leftover_name_seq;
CREATE TABLE IF NOT EXISTS leftovers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL UNIQUE,material text NOT NULL REFERENCES catalog_materials(code),thickness_mm numeric(6,2) NOT NULL REFERENCES catalog_thicknesses(mm),width_mm integer NOT NULL CHECK(width_mm BETWEEN 20 AND 6000),length_mm integer NOT NULL CHECK(length_mm BETWEEN 20 AND 6000),section text REFERENCES locations(code),status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','issued','used','scrapped')),parent_id uuid REFERENCES leftovers(id),source_program_id uuid REFERENCES programs(id),remarks text,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz,closed_reason text);
CREATE INDEX IF NOT EXISTS leftovers_open ON leftovers(material,thickness_mm) WHERE status IN ('available','reserved','issued');
ALTER TABLE programs ADD COLUMN IF NOT EXISTS leftover_id uuid REFERENCES leftovers(id);
COMMIT;
