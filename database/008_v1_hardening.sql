-- v1.0 hardening: job company, scrapped sheets, cross-company loans from the laser,
-- per-material low-stock levels, app settings, receipt void/correction. Safe to re-run.
BEGIN;
-- 1. Every new job belongs to Fastrack or PROMED (older jobs stay NULL = "not set").
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS company_id smallint REFERENCES companies(id);

-- 2. Scrapped / failed cut sheets. A scrapped sheet is also counted in "consumed"
--    (it has left stock), but it does not count as a cut for the program.
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS scrapped integer NOT NULL DEFAULT 0;
DO $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_issues_scrapped_ok') THEN
  ALTER TABLE stock_issues ADD CONSTRAINT stock_issues_scrapped_ok CHECK(scrapped>=0 AND scrapped<=consumed);
 END IF;
 IF EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_transactions_action_v2') THEN
  ALTER TABLE stock_transactions DROP CONSTRAINT stock_transactions_action_v2;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_transactions_action_v3') THEN
  ALTER TABLE stock_transactions ADD CONSTRAINT stock_transactions_action_v3 CHECK(action IN ('OPENING','RECEIPT','ISSUE','RETURN','CUT_COMPLETE','LOAN_OUT','LOAN_IN','REPAY_OUT','REPAY_IN','COUNT_UP','COUNT_DOWN','SCRAP','RECEIPT_VOID'));
 END IF;
END$$;

-- 3. Receipts entered into the wrong rack can be voided (with a reason), never below zero.
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS voided_at timestamptz;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS void_reason text;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS voids_id bigint REFERENCES stock_transactions(id);

-- 4. Loans created automatically when the laser takes a sheet of the other company.
ALTER TABLE loans ADD COLUMN IF NOT EXISTS from_laser boolean NOT NULL DEFAULT false;
ALTER TABLE loans ADD COLUMN IF NOT EXISTS issue_id uuid REFERENCES stock_issues(id);
ALTER TABLE loans ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES programs(id);

-- 5. Low-stock level per material / thickness / size (missing row = default 2).
CREATE TABLE IF NOT EXISTS low_stock_levels (
 material text NOT NULL REFERENCES catalog_materials(code),
 thickness_mm numeric(6,2) NOT NULL REFERENCES catalog_thicknesses(mm),
 sheet_size text NOT NULL REFERENCES catalog_sizes(code),
 min_qty integer NOT NULL CHECK(min_qty>=0 AND min_qty<=10000),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(material,thickness_mm,sheet_size));

-- 6. Small app settings (fit finder safety margin, default low-stock level).
CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY,value text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO app_settings(key,value) VALUES('fit_margin_mm','10'),('low_stock_default','2') ON CONFLICT DO NOTHING;
COMMIT;
