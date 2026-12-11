-- Step 8: inter-company loans, stock counts, approvals. Safe to re-run.
DO $$ DECLARE n text; BEGIN
 FOR n IN SELECT conname FROM pg_constraint WHERE conrelid='stock_transactions'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%OPENING%' LOOP
  EXECUTE 'ALTER TABLE stock_transactions DROP CONSTRAINT '||quote_ident(n);
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_transactions_action_v2') THEN
  ALTER TABLE stock_transactions ADD CONSTRAINT stock_transactions_action_v2 CHECK(action IN ('OPENING','RECEIPT','ISSUE','RETURN','CUT_COMPLETE','LOAN_OUT','LOAN_IN','REPAY_OUT','REPAY_IN','COUNT_UP','COUNT_DOWN'));
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS loans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 lender_id smallint NOT NULL REFERENCES companies(id),
 borrower_id smallint NOT NULL REFERENCES companies(id),
 material text NOT NULL REFERENCES catalog_materials(code),
 thickness_mm numeric(6,2) NOT NULL REFERENCES catalog_thicknesses(mm),
 sheet_size text NOT NULL REFERENCES catalog_sizes(code),
 qty integer NOT NULL CHECK(qty>0 AND qty<=100000),
 repaid_qty integer NOT NULL DEFAULT 0 CHECK(repaid_qty>=0),
 repay_pending_qty integer NOT NULL DEFAULT 0 CHECK(repay_pending_qty>=0),
 status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','open','repay_pending','repaid','rejected','cancelled')),
 reason text, note text,
 requested_by uuid NOT NULL REFERENCES users(id), requested_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid REFERENCES users(id), decided_at timestamptz, self_approved boolean NOT NULL DEFAULT false,
 location_out text, decision_note text,
 repay_requested_by uuid REFERENCES users(id), repay_location text,
 closed_at timestamptz,
 CHECK(lender_id<>borrower_id), CHECK(repaid_qty+repay_pending_qty<=qty));
CREATE INDEX IF NOT EXISTS loans_status ON loans(status);
CREATE TABLE IF NOT EXISTS stock_counts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 balance_id bigint NOT NULL REFERENCES stock_balances(id),
 system_qty integer NOT NULL, counted_qty integer NOT NULL CHECK(counted_qty>=0 AND counted_qty<=100000),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','matched','approved','rejected')),
 note text, submitted_by uuid NOT NULL REFERENCES users(id), submitted_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid REFERENCES users(id), decided_at timestamptz, self_approved boolean NOT NULL DEFAULT false, decision_note text);
CREATE UNIQUE INDEX IF NOT EXISTS stock_counts_one_pending ON stock_counts(balance_id) WHERE status='pending';
