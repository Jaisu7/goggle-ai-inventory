-- Problems the laser operator reports on the job in front of him (5 Dec 2026).
-- The operator cannot change the order of the queue; he reports, the office decides.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS laser_problems(
 id bigserial PRIMARY KEY,
 program_id uuid NOT NULL REFERENCES programs(id),
 kind text NOT NULL CHECK(kind IN ('no_sheet','program','machine','website','other')),
 note text,
 reported_by uuid NOT NULL REFERENCES users(id),
 reported_at timestamptz NOT NULL DEFAULT now(),
 solved_by uuid REFERENCES users(id),
 solved_at timestamptz,
 solution text
);
-- At most one open problem per program: a second report updates nothing until the first is solved.
CREATE UNIQUE INDEX IF NOT EXISTS laser_problems_one_open ON laser_problems(program_id) WHERE solved_at IS NULL;
