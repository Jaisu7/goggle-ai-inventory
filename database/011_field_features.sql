-- New features, 8 Dec 2026. Safe to re-run.
--  1. Laser time: the operator presses Start; each Cut done adds the time since then to the program.
--     planned_minutes is the Lantek cutting time for one sheet of the program (optional).
--  2. A photo of a ruined sheet, linked to the SHEET_SCRAPPED line of the activity log.
--  3. Who gets the weekly report by email, and when it was last sent.
BEGIN;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS planned_minutes numeric(7,1) CHECK(planned_minutes IS NULL OR (planned_minutes>0 AND planned_minutes<=1440));
ALTER TABLE programs ADD COLUMN IF NOT EXISTS cut_started_at timestamptz;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS cut_seconds integer NOT NULL DEFAULT 0 CHECK(cut_seconds>=0);
CREATE TABLE IF NOT EXISTS ruined_photos(
 audit_id bigint PRIMARY KEY REFERENCES audit_log(id),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 data bytea NOT NULL,
 taken_by uuid NOT NULL REFERENCES users(id),
 taken_at timestamptz NOT NULL DEFAULT now());
INSERT INTO app_settings(key,value) VALUES('report_emails','') ON CONFLICT DO NOTHING;
COMMIT;
