import express from 'express';
import {audit} from './users.js';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const dupe=e=>e.code==='23505'?Object.assign(new Error('Already exists'),{status:409}):e;
const INUSE='COALESCE(SUM(b.available+b.issued),0)::int';
// Anything with sheets on it (available or issued) cannot be retired.
const usage={materials:`SELECT m.code,m.active,(SELECT ${INUSE} FROM stock_balances b WHERE b.material=m.code)+(SELECT count(*) FROM leftovers x WHERE x.material=m.code AND x.status IN ('available','reserved','issued'))::int AS in_use FROM catalog_materials m ORDER BY m.sort_order,m.code`,
 thicknesses:`SELECT trim_scale(t.mm)::text AS mm,t.active,(SELECT ${INUSE} FROM stock_balances b WHERE b.thickness_mm=t.mm)+(SELECT count(*) FROM leftovers x WHERE x.thickness_mm=t.mm AND x.status IN ('available','reserved','issued'))::int AS in_use FROM catalog_thicknesses t ORDER BY t.mm`,
 sizes:`SELECT s.code,s.width_mm,s.length_mm,s.active,(SELECT ${INUSE} FROM stock_balances b WHERE b.sheet_size=s.code) AS in_use FROM catalog_sizes s ORDER BY s.width_mm,s.length_mm`,
 locations:`SELECT l.code,l.kind,l.rack,l.shelf,l.active,(SELECT ${INUSE} FROM stock_balances b WHERE b.location_code=l.code)+(SELECT count(*) FROM leftovers x WHERE x.section=l.code AND x.status IN ('available','reserved'))::int AS in_use FROM locations l ORDER BY l.kind,l.rack,l.shelf,length(l.code),l.code`};
export async function activeCatalog(q){const[a,b,c,d,e]=await Promise.all([q('SELECT id,code,name FROM companies ORDER BY id'),q('SELECT code,kind FROM locations WHERE active ORDER BY kind,rack,shelf,length(code),code'),q('SELECT code FROM catalog_materials WHERE active ORDER BY sort_order,code'),q('SELECT trim_scale(mm)::text AS mm FROM catalog_thicknesses WHERE active ORDER BY mm'),q('SELECT code,width_mm,length_mm FROM catalog_sizes WHERE active ORDER BY width_mm,length_mm')]);
 return{companies:a.rows,locations:b.rows,materials:c.rows.map(x=>x.code),thicknesses:d.rows.map(x=>x.mm),sizes:e.rows.map(x=>x.code),size_details:e.rows}}
export function catalogRouter({pool,auth,requirePerm}){
 const r=express.Router();r.use(auth,requirePerm('catalog.edit'));const racks=requirePerm('racks.manage');
 const run=fn=>async(req,res,next)=>{const c=await pool.connect();try{await c.query('BEGIN');const out=await fn(c,req);await c.query('COMMIT');res.json(out)}catch(e){await c.query('ROLLBACK').catch(()=>{});next(dupe(e))}finally{c.release()}};
 const log=(c,req,action,target,detail)=>audit(c,req.user.id,action,target,detail);
 r.get('/',async(req,res,next)=>{try{const out={};for(const[k,sql]of Object.entries(usage))out[k]=(await pool.query(sql)).rows;res.json(out)}catch(e){next(e)}});
 // generic retire/restore with the "only when empty" rule
 async function toggle(c,req,table,col,val,use,label){if(typeof req.body.active!=='boolean')fail(400,'active must be true or false');
  const row=(await c.query(`SELECT active FROM ${table} WHERE ${col}=$1 FOR UPDATE`,[val])).rows[0];if(!row)fail(404,'Not found');
  if(!req.body.active){const n=(await c.query(use,[val])).rows[0].n;if(n>0)fail(409,`Cannot retire ${label}: it is still in use (${n} sheet(s) or open program(s)). Move, use or finish them first.`)}
  await c.query(`UPDATE ${table} SET active=$2 WHERE ${col}=$1`,[val,req.body.active]);await log(c,req,req.body.active?'CATALOG_RESTORED':'CATALOG_RETIRED',label,{});return{ok:true}}
 const lcol={material:'material',thickness_mm:'thickness_mm',location_code:'section'};
const sumSql=(col,pcol)=>`SELECT (COALESCE(SUM(available+issued),0)${lcol[col]?`+(SELECT count(*) FROM leftovers x WHERE x.${lcol[col]}=$1 AND x.status IN ('available','reserved','issued'))`:''}${pcol?`+(SELECT count(*) FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.${pcol}=$1 AND p.status<>'completed' AND j.cancelled_at IS NULL)`:''})::int AS n FROM stock_balances WHERE ${col}=$1`;
 r.post('/materials',run(async(c,req)=>{const code=String(req.body.code||'').trim().toUpperCase().replace(/\s+/g,' ');if(!/^[A-Z0-9][A-Z0-9 ._-]{1,29}$/.test(code))fail(400,'Material name: 2-30 letters or numbers');await c.query('INSERT INTO catalog_materials(code) VALUES($1)',[code]);await log(c,req,'CATALOG_ADDED','material '+code,{});return{ok:true}}));
 r.patch('/materials/:code',run((c,req)=>toggle(c,req,'catalog_materials','code',req.params.code,sumSql('material','material'),'material '+req.params.code)));
 r.post('/thicknesses',run(async(c,req)=>{const mm=Number(req.body.mm);if(!(mm>0&&mm<=100)||Math.round(mm*100)/100!==mm)fail(400,'Thickness: a number in mm between 0.01 and 100');await c.query('INSERT INTO catalog_thicknesses(mm) VALUES($1)',[mm]);await log(c,req,'CATALOG_ADDED','thickness '+mm+' mm',{});return{ok:true}}));
 r.patch('/thicknesses/:mm',run((c,req)=>{const mm=Number(req.params.mm);if(!(mm>0))fail(400,'Invalid thickness');return toggle(c,req,'catalog_thicknesses','mm',mm,sumSql('thickness_mm','thickness_mm'),'thickness '+mm+' mm')}));
 r.post('/sizes',run(async(c,req)=>{const w=Number(req.body.width_mm),l=Number(req.body.length_mm),code=String(req.body.code||'').trim().toLowerCase().replace(/\s+/g,'');
  if(!Number.isInteger(w)||!Number.isInteger(l)||w<100||l<100||w>10000||l>20000)fail(400,'Width and length in whole mm');if(!/^[a-z0-9][a-z0-9x._-]{1,19}$/.test(code))fail(400,'Size code: 2-20 letters or numbers, e.g. 4x12');
  await c.query('INSERT INTO catalog_sizes(code,width_mm,length_mm) VALUES($1,$2,$3)',[code,w,l]);await log(c,req,'CATALOG_ADDED','size '+code,{width_mm:w,length_mm:l});return{ok:true}}));
 r.patch('/sizes/:code',run((c,req)=>toggle(c,req,'catalog_sizes','code',req.params.code,sumSql('sheet_size','sheet_size'),'size '+req.params.code)));
 r.post('/racks',racks,run(async(c,req)=>{const rack=String(req.body.rack||'').trim().toUpperCase(),n=Number(req.body.shelves);if(!/^[A-Z]$/.test(rack))fail(400,'Rack is a single letter, e.g. D');if(!Number.isInteger(n)||n<1||n>30)fail(400,'Shelves: 1 to 30');
  if((await c.query('SELECT 1 FROM locations WHERE rack=$1',[rack])).rowCount)fail(409,'That rack already exists');
  for(let i=0;i<n;i++)await c.query("INSERT INTO locations(code,kind,rack,shelf) VALUES($1,'FULL',$2,$3)",[rack+i,rack,i]);await log(c,req,'CATALOG_ADDED','rack '+rack,{shelves:n});return{ok:true}}));
 r.post('/racks/:rack/shelves',racks,run(async(c,req)=>{const rack=req.params.rack;await c.query('SELECT 1 FROM locations WHERE rack=$1 FOR UPDATE',[rack]);const m=(await c.query('SELECT max(shelf) AS m FROM locations WHERE rack=$1',[rack])).rows[0].m;if(m===null)fail(404,'Rack not found');if(m>=99)fail(400,'Too many shelves');
  const code=rack+(m+1);await c.query("INSERT INTO locations(code,kind,rack,shelf) VALUES($1,'FULL',$2,$3)",[code,rack,m+1]);await log(c,req,'CATALOG_ADDED','shelf '+code,{});return{ok:true,code}}));
 r.post('/sections',racks,run(async(c,req)=>{await c.query("LOCK TABLE locations IN SHARE ROW EXCLUSIVE MODE");const m=(await c.query("SELECT COALESCE(max(substr(code,2)::int),0) AS m FROM locations WHERE kind='LEFTOVER' AND code ~ '^L[0-9]+$'")).rows[0].m;
  const code='L'+(m+1);await c.query("INSERT INTO locations(code,kind) VALUES($1,'LEFTOVER')",[code]);await log(c,req,'CATALOG_ADDED','leftover section '+code,{});return{ok:true,code}}));
 r.patch('/locations/:code',racks,run((c,req)=>toggle(c,req,'locations','code',req.params.code,sumSql('location_code'),'location '+req.params.code)));
 // Delete a rack shelf or leftover section. It must be empty. One that was never used goes for good;
 // one with past deliveries or cuts is hidden instead, so its history stays correct in reports.
 r.delete('/locations/:code',racks,run(async(c,req)=>{const code=String(req.params.code||'').trim().toUpperCase();
  const l=(await c.query('SELECT * FROM locations WHERE code=$1 FOR UPDATE',[code])).rows[0];if(!l)fail(404,'Not found');
  const n=(await c.query(sumSql('location_code'),[code])).rows[0].n;if(n>0)fail(409,`${code} still holds ${n} sheet(s) or leftover piece(s). Move or use them first.`);
  await c.query('SAVEPOINT del');
  try{await c.query('DELETE FROM stock_balances b WHERE b.location_code=$1 AND b.available=0 AND b.issued=0 AND NOT EXISTS(SELECT 1 FROM stock_transactions t WHERE t.balance_id=b.id)',[code]);
   await c.query('DELETE FROM locations WHERE code=$1',[code]);await log(c,req,'CATALOG_DELETED','location '+code,{});return{ok:true,deleted:true,message:`${code} deleted.`}}
  catch(e){if(e.code!=='23503')throw e;await c.query('ROLLBACK TO SAVEPOINT del');
   await c.query('UPDATE locations SET active=false WHERE code=$1',[code]);await log(c,req,'CATALOG_RETIRED','location '+code,{reason:'has history, hidden instead of deleted'});
   return{ok:true,deleted:false,message:`${code} has past deliveries or cuts recorded, so it is hidden instead of deleted. Its history stays in reports.`}}}));
 return r;
}
