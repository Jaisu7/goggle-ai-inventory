-- Step 3: editable catalog (materials, thicknesses, sheet sizes in mm, racks/shelves, leftover sections). Safe to re-run.
BEGIN;
CREATE TABLE IF NOT EXISTS catalog_materials (code text PRIMARY KEY,active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS catalog_thicknesses (mm numeric(6,2) PRIMARY KEY CHECK(mm>0),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS catalog_sizes (code text PRIMARY KEY,width_mm integer NOT NULL CHECK(width_mm>0),length_mm integer NOT NULL CHECK(length_mm>0),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO catalog_materials(code) VALUES('SS304'),('SS316'),('ALUMINIUM'),('WOODEN SHEET'),('MS'),('GALVANIZED') ON CONFLICT DO NOTHING;
INSERT INTO catalog_thicknesses(mm) VALUES(0.5),(0.8),(1),(1.2),(1.5),(2),(2.5),(3),(5) ON CONFLICT DO NOTHING;
INSERT INTO catalog_sizes(code,width_mm,length_mm) VALUES('4x8',1220,2440),('4x10',1220,3050),('5x10',1500,3000) ON CONFLICT DO NOTHING;
ALTER TABLE stock_balances DROP CONSTRAINT IF EXISTS stock_balances_material_check;
ALTER TABLE stock_balances DROP CONSTRAINT IF EXISTS stock_balances_sheet_size_check;
DO $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_balances_material_fk') THEN ALTER TABLE stock_balances ADD CONSTRAINT stock_balances_material_fk FOREIGN KEY(material) REFERENCES catalog_materials(code);END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_balances_size_fk') THEN ALTER TABLE stock_balances ADD CONSTRAINT stock_balances_size_fk FOREIGN KEY(sheet_size) REFERENCES catalog_sizes(code);END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='stock_balances_thickness_fk') THEN ALTER TABLE stock_balances ADD CONSTRAINT stock_balances_thickness_fk FOREIGN KEY(thickness_mm) REFERENCES catalog_thicknesses(mm);END IF;
END$$;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS rack text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS shelf integer;
UPDATE locations SET rack=left(code,1),shelf=substr(code,2)::int WHERE kind='FULL' AND rack IS NULL AND code ~ '^[A-Z][0-9]+$';
INSERT INTO locations(code,kind) VALUES('L4','LEFTOVER'),('L5','LEFTOVER') ON CONFLICT DO NOTHING;
COMMIT;
