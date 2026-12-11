-- Grades are listed in the order the shop uses them (10 Dec 2026): SS304, SS316, MS, Galvanized,
-- Aluminium, Wooden sheet. A material added later goes to the end. Safe to run more than once.
ALTER TABLE catalog_materials ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 100;
UPDATE catalog_materials m SET sort_order=v.n FROM (VALUES('SS304',10),('SS316',20),('MS',30),('GALVANIZED',40),('ALUMINIUM',50),('WOODEN SHEET',60)) v(code,n) WHERE m.code=v.code AND m.sort_order=100;
