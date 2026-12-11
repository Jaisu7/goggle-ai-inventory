-- Field review, 8 Dec 2026. Safe to re-run.
--  1. The office sets the cutting order by hand: queue_rank orders programs inside one priority.
--  2. Leftovers are named per material and thickness (FT-SS05-1, FT-MS1-1 ...) and written on the
--     piece with a marker. No QR stickers. Each name prefix has its own counter; numbers never repeat.
BEGIN;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS queue_rank integer;
CREATE TABLE IF NOT EXISTS leftover_counters(prefix text PRIMARY KEY,last integer NOT NULL CHECK(last>0));
COMMIT;
