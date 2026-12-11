-- Step 5b: cancel a job entered by mistake (only when nothing was issued or cut). Safe to re-run.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS cancel_reason text;
