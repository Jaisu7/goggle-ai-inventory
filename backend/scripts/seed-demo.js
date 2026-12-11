// Fills an EMPTY database with made-up data so the app can be shown to people.
// Refuses to run if any stock already exists, so it can never touch real factory records.
//   npm run seed:demo
import 'dotenv/config';
import pg from 'pg';
import {hashPassword} from '../src/security.js';
import {nextLeftoverName} from '../src/leftover-names.js';

const PASSWORD = process.env.DEMO_PASSWORD || 'DemoPass2026!';
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL});
const q = (text, params) => pool.query(text, params);

try {
  // These accounts share one documented password and never ask for a change, so they must
  // never reach the factory database. A newly installed server has an admin but no stock
  // yet, which the old stock-only check would have waved through.
  const dbName = decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1));
  const looksLikeDemo = /(^|[_-])(demo|test|sample|sandbox)([_-]|$)/i.test(dbName);
  if (!looksLikeDemo && process.env.SEED_DEMO_CONFIRM !== 'yes') {
    console.error(`Refusing: "${dbName}" is not named as a demo or test database.`);
    console.error('Demo accounts share one password that is written down in the docs, so they');
    console.error('must never go into the factory database. Use a database whose name contains');
    console.error('"demo" or "test", or set SEED_DEMO_CONFIRM=yes if you are certain.');
    process.exit(1);
  }
  const used = await q(`SELECT (SELECT count(*) FROM stock_balances) AS s,
                               (SELECT count(*) FROM jobs) AS j,
                               (SELECT count(*) FROM users WHERE role<>'admin') AS u`);
  const {s, j, u} = used.rows[0];
  if (Number(s) > 0 || Number(j) > 0 || Number(u) > 0) {
    console.error('Refusing: this database is already in use.');
    console.error(`  stock lines: ${s}   jobs: ${j}   staff accounts: ${u}`);
    console.error('Demo data only goes into an empty database. Make a separate one for samples.');
    process.exit(1);
  }

  // The real team, so the demo reads like the factory. These are DEMO accounts that all share
  // one password: fine for showing people, never for real stock. Real accounts get made in
  // Users, one at a time, each with its own temporary password.
  // Sign-in names are name@role (Jaise, 7 Dec 2026).
  const people = [
    ['prasad@owner', 'Prasad', 'owner'],
    ['naveen@owner', 'Naveen', 'owner'],
    ['jithin@manager', 'Jithin', 'manager'],
    ['jaise@admin', 'Jaise', 'admin'],
    ['aneesh@programmer', 'Aneesh', 'programmer'],
    ['amal@designer', 'Amal', 'designer'],
    ['biju@designer', 'Biju', 'designer'],
    ['arun@designer', 'Arun', 'designer'],
    ['kiran@designer', 'Kiran', 'designer'],
    ['stemil@accountant', 'Stemil', 'accountant'],
    ['franklin@store', 'Franklin', 'store_manager'],
    ['rahul@operator', 'Rahul', 'operator'],
    ['siva@operator', 'Siva', 'operator'],
    ['jishan@operator', 'Jishan', 'operator'],
    ['satya@operator', 'Satya', 'operator'],
  ];
  const ids = {};
  for (const [username, name, role] of people) {
    const r = await q(
      `INSERT INTO users(username,display_name,role,password_hash,must_change)
       VALUES($1,$2,$3,$4,false)
       ON CONFLICT(username) DO UPDATE SET display_name=EXCLUDED.display_name RETURNING id`,
      [username, name, role, hashPassword(PASSWORD)]);
    ids[username] = r.rows[0].id;
  }
  const store = ids['franklin@store'], prog = ids['aneesh@programmer'];

  const stock = [
    ['FASTRACK', 'SS304', 1.2, '4x8', 'A0', 12], ['FASTRACK', 'SS304', 1.5, '4x8', 'A1', 6],
    ['FASTRACK', 'MS', 3, '4x8', 'B2', 2],       ['FASTRACK', 'SS316', 2, '5x10', 'C3', 4],
    ['FASTRACK', 'ALUMINIUM', 2, '4x8', 'A3', 5],
    ['PROMED', 'SS304', 1.2, '4x8', 'B5', 3],    ['PROMED', 'MS', 3, '4x8', 'B4', 9],
    ['PROMED', 'SS304', 2, '4x10', 'C1', 1],
  ];
  for (const [company, material, th, size, loc, qty] of stock) {
    const b = await q(
      `INSERT INTO stock_balances(company_id,material,thickness_mm,sheet_size,location_code,available)
       SELECT id,$2,$3,$4,$5,$6 FROM companies WHERE code=$1
       ON CONFLICT(company_id,material,thickness_mm,sheet_size,location_code)
       DO UPDATE SET available=stock_balances.available+$6 RETURNING id`,
      [company, material, th, size, loc, qty]);
    await q(`INSERT INTO stock_transactions(action,balance_id,qty,note,actor_id) VALUES('OPENING',$1,$2,$3,$4)`,
      [b.rows[0].id, qty, 'Demo opening stock', store]);
  }

  for (const [m, th, w, l, sec] of [['SS304',1.2,600,1200,'L1'],['SS304',1.2,450,900,'L1'],
                                    ['SS304',1.2,1000,1500,'L2'],['SS316',2,300,700,'L3'],['MS',3,800,1100,'L2']]) {
    await q(`INSERT INTO leftovers(name,material,thickness_mm,width_mm,length_mm,section,created_by)
             VALUES($1,$2,$3,$4,$5,$6,$7)`, [await nextLeftoverName(pool, m, th), m, th, w, l, sec, store]);
  }

  const today = new Date().toISOString().slice(0, 10);
  const addJob = async (company, name, date, remarks, programs) => {
    const j = await q(`INSERT INTO jobs(name,dispatch_date,remarks,created_by,company_id,designer_id)
                       VALUES($1,$2,$3,$4,(SELECT id FROM companies WHERE code=$5),$6) RETURNING id`,
      [name, date, remarks, prog, company, ids['amal@designer']]);
    for (const p of programs) {
      await q(`INSERT INTO programs(job_id,program_no,material,thickness_mm,sheet_size,quantity,priority,created_by)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [j.rows[0].id, p.no, p.material, p.th, p.size, p.qty, p.priority, prog]);
    }
  };
  await addJob('FASTRACK', '1000-110-11', today, 'Kitchen panels', [
    {no: '01', material: 'SS304', th: 1.2, size: '4x8', qty: 3, priority: 'Urgent'},
    {no: '02', material: 'MS', th: 3, size: '4x8', qty: 1, priority: 'Normal'}]);
  // Needs SS316 2 mm 5x10, which only Fastrack stocks: shows the cross-company warning at the laser.
  await addJob('PROMED', '2000-310-07', null, 'PROMED trolley frames', [
    {no: '01', material: 'SS316', th: 2, size: '5x10', qty: 2, priority: 'High'}]);

  console.log('Demo data added. Everyone below signs in with the password: ' + PASSWORD);
  for (const [u, n, r] of people) console.log('  ' + u.padEnd(12) + n.padEnd(12) + r.replace('_', ' '));
  console.log('\nThese are demo accounts sharing one password, for showing people only.');
  console.log('Before any real stock goes in: delete them and create real accounts in Users,');
  console.log('each with its own temporary password that the person changes on first sign-in.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
