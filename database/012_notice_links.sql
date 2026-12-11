-- A notice can point at the laser problem it is about, so the bell can open it with "View" (9 Dec 2026).
-- Safe to run more than once.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS problem_id bigint REFERENCES laser_problems(id) ON DELETE CASCADE;
-- "Only my jobs" for designers on the Job Done page.
CREATE INDEX IF NOT EXISTS jobs_designer ON jobs(designer_id) WHERE designer_id IS NOT NULL;
