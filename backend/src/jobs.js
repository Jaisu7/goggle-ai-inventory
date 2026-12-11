import express from 'express';
import {audit} from './users.js';
import {releaseLoanForReturn} from './loan-return.js';
import {normaliseLeftoverName} from './leftover-names.js';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const str=(s,max=120)=>typeof s==='string'?s.trim().slice(0,max):'';
const PRIORITIES=['Urgent','High','Normal','Low'];
const OVERRIDE_ROLES=['manager','admin','programmer'];
const UUID=/^[0-9a-f-]{36}$/i;
// A problem with THIS program (no sheet, a wrong program, other) sets it aside: it drops to the end of
// the queue and the next program comes up, so the laser never waits. Machine and website problems are
// not about one program, so they do not move it. Marking the problem solved puts it back (field review, 8 Dec 2026).
const HOLD_KINDS=['no_sheet','program','other'];
const HOLD_SQL=HOLD_KINDS.map(k=>`'${k}'`).join(',');
const RANK_SQL="CASE priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 WHEN 'Normal' THEN 3 ELSE 4 END";
// The cutting order. Set aside last; then priority; inside one priority the office's own order
// (queue_rank, set with the up and down arrows), then dispatch date, then the order jobs were added.
const QUEUE_ORDER=`on_hold,${RANK_SQL},queue_rank NULLS LAST,dispatch_date NULLS LAST,created_at,seq`;
const PROGRAM_COLS=`p.id,p.job_id,(SELECT c.code FROM companies c WHERE c.id=j.company_id) AS job_company,p.program_no,p.material,trim_scale(p.thickness_mm)::text AS thickness_mm,p.sheet_size,p.sheet_source,p.leftover_ref,p.quantity,p.cut_done,p.priority,p.status,p.completed_at,trim_scale(p.planned_minutes)::text AS planned_minutes,p.cut_started_at,p.cut_seconds,((SELECT COALESCE(SUM(i.quantity-i.returned-i.consumed),0)::int FROM stock_issues i WHERE i.program_id=p.id)+(SELECT count(*)::int FROM leftovers l WHERE l.id=p.leftover_id AND l.status='issued')) AS issued_open,p.leftover_id,(SELECT l.name FROM leftovers l WHERE l.id=p.leftover_id) AS leftover_name,(SELECT l.width_mm||' x '||l.length_mm||' mm' FROM leftovers l WHERE l.id=p.leftover_id) AS leftover_size,(SELECT l.section FROM leftovers l WHERE l.id=p.leftover_id) AS leftover_section,(SELECT s.width_mm||' × '||s.length_mm FROM catalog_sizes s WHERE s.code=p.sheet_size) AS sheet_dims,p.queue_rank,EXISTS(SELECT 1 FROM laser_problems h WHERE h.program_id=p.id AND h.solved_at IS NULL AND h.kind IN (${HOLD_SQL})) AS on_hold`;
const notify=async(c,userIds,message,jobId,problemId=null)=>{for(const u of new Set(userIds))await c.query('INSERT INTO notifications(user_id,message,job_id,problem_id) VALUES($1,$2,$3,$4)',[u,message,jobId,problemId])};
// Laser time (8 Dec 2026): Start marks when cutting begins; Cut done, Pause or starting another program
// adds the time since then to the program. One stretch counts at most 8 hours, so a timer left on
// overnight does not ruin the figures. restart:true keeps the clock running for the next sheet.
export const MAX_STRETCH_S=8*3600;
export async function addLaserTime(c,programId,restart){
 await c.query(`UPDATE programs SET cut_seconds=cut_seconds+LEAST(${MAX_STRETCH_S},GREATEST(0,extract(epoch FROM now()-cut_started_at)))::int,cut_started_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1 AND cut_started_at IS NOT NULL`,[programId,!!restart])}
const minutes=v=>{if(v===undefined)return undefined;if(v===null||v==='')return null;const n=Number(v);if(!Number.isFinite(n)||n<=0||n>1440)fail(400,'Planned time must be from 0.1 to 1440 minutes per sheet');return Math.round(n*10)/10};
// Called whenever a sheet of a program is confirmed cut (from the queue or the Settle Issues page).
export async function afterCut(c,programId,actorId,qty=1){
 const p=(await c.query('UPDATE programs SET cut_done=cut_done+$2,status=CASE WHEN cut_done+$2>=quantity THEN \'completed\' ELSE \'in_progress\' END,completed_at=CASE WHEN cut_done+$2>=quantity THEN now() ELSE NULL END WHERE id=$1 RETURNING *',[programId,qty])).rows[0];
 let jobCompleted=false;
 // Finished by any route (Cut done, legacy cut, Settle Issues, quantity cut down): stop its laser clock.
 if(p.status==='completed')await addLaserTime(c,p.id,false);
 // A program set aside with a problem and then cut anyway (the sheet came): finishing it closes the problem.
 if(p.status==='completed'){const lp=(await c.query("UPDATE laser_problems SET solved_by=$2,solved_at=now(),solution='Cut at the laser: the program is finished' WHERE program_id=$1 AND solved_at IS NULL RETURNING kind",[p.id,actorId])).rows[0];
  if(lp)await audit(c,actorId,'LASER_PROBLEM_SOLVED',`program ${p.program_no}`,{kind:lp.kind,note:'Closed when the program was finished'})}
 if(p.status==='completed'){const open=await c.query("SELECT 1 FROM programs WHERE job_id=$1 AND status<>'completed' LIMIT 1",[p.job_id]);
  if(!open.rowCount){const j=(await c.query('UPDATE jobs SET closed_at=now() WHERE id=$1 AND closed_at IS NULL RETURNING id,name,designer_id',[p.job_id])).rows[0];
   if(j){jobCompleted=true;const mgr=(await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer')")).rows.map(x=>x.id);await notify(c,[...(j.designer_id?[j.designer_id]:[]),...mgr],`Cutting completed: ${j.name}`,j.id);await audit(c,actorId,'JOB_COMPLETED',j.name,{})}}}
 return{program:p,jobCompleted};
}
export function jobsRouter({pool,auth,requirePerm,transaction,can}){
 const r=express.Router();r.use(auth);
 const view=requirePerm('jobs.view'),edit=requirePerm('jobs.edit'),cut=requirePerm('jobs.cut');
 // ---- queue
 const queueRows=db=>db.query(`WITH q AS (SELECT ${PROGRAM_COLS},p.seq,p.created_at,j.name AS job_name,j.dispatch_date::text AS dispatch_date,j.remarks,u.display_name AS designer,
   (SELECT COALESCE(sum(b.available),0)::int FROM stock_balances b WHERE b.material=p.material AND b.thickness_mm=p.thickness_mm AND b.sheet_size=p.sheet_size) AS in_stock,
   (SELECT row_to_json(x) FROM (SELECT lp.id,lp.kind,lp.note,lp.reported_at,ru.display_name AS reported_by FROM laser_problems lp JOIN users ru ON ru.id=lp.reported_by WHERE lp.program_id=p.id AND lp.solved_at IS NULL) x) AS problem
  FROM programs p JOIN jobs j ON j.id=p.job_id LEFT JOIN users u ON u.id=j.designer_id WHERE p.status<>'completed' AND j.cancelled_at IS NULL) SELECT * FROM q ORDER BY ${QUEUE_ORDER}`);
 r.get('/queue',view,async(req,res,next)=>{try{const q=await queueRows(pool);
  // Problems from the laser are for the office and the operator only (owner, store, designer, accountant do not see them).
  const seesProblems=can(req.user.role,'jobs.cut');
  const rows=q.rows.map((x,i)=>({...x,problem:seesProblems?x.problem:null,position:i+1}));res.json({items:rows,counts:{pending:rows.filter(x=>x.status==='pending').length,in_progress:rows.filter(x=>x.status==='in_progress').length,urgent:rows.filter(x=>x.priority==='Urgent').length,on_hold:rows.filter(x=>x.on_hold).length}})}catch(e){next(e)}});
 // ---- the office sets the cutting order (field review, 8 Dec 2026)
 // up / down swap with the neighbour; top puts it first. Moving into another priority takes that
 // priority, so the list on screen is always exactly the order the laser follows.
 r.post('/programs/:id/move',edit,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const to=str(req.body.to,10);if(!['up','down','top'].includes(to))fail(400,'Move up, down or to the top');
  await transaction(req,res,next,async c=>{await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['queue-order']);
   const rows=(await queueRows(c)).rows.filter(x=>!x.on_hold);
   // With a company or material filter on screen, up/down/top move past the rows shown only.
   const co=str(String(req.body.company||''),20),mt=str(String(req.body.material||''),40),list=rows.filter(x=>(!co||x.job_company===co)&&(!mt||x.material===mt)),i=list.findIndex(x=>x.id===req.params.id);
   if(i<0){const p=(await c.query('SELECT 1 FROM laser_problems WHERE program_id=$1 AND solved_at IS NULL',[req.params.id])).rowCount;fail(p?409:404,p?'This program is set aside with a problem from the laser. Mark the problem solved first.':'Program not in the queue')}
   const me=list[i],j=to==='up'?i-1:to==='down'?i+1:0;
   if(j<0||j>=list.length||j===i)fail(409,to==='down'?'Already last in the queue':'Already first in the queue');
   const other=list[j];
   let pri=me.priority;
   if(other.priority!==me.priority){pri=other.priority;await c.query('UPDATE programs SET priority=$2 WHERE id=$1',[me.id,pri])}
   // The new order of this priority: everyone else as they are now, with this program put in place.
   const group=rows.filter(x=>x.id!==me.id&&x.priority===pri),at=group.findIndex(x=>x.id===other.id);
   group.splice(to==='down'?at+1:at,0,me);
   for(const [n,x] of group.entries())await c.query('UPDATE programs SET queue_rank=$2 WHERE id=$1',[x.id,n+1]);
   await audit(c,req.user.id,'QUEUE_ORDER_CHANGED',`${me.job_name} / program ${me.program_no}`,{move:to,from:me.position??i+1,priority:pri===me.priority?undefined:pri});
   return{ok:true,priority:pri}})}catch(e){next(e)}});
 // ---- problems reported from the laser (5 Dec 2026)
 // The operator never changes the order of the queue. He reports what stops him; the office
 // (Manager, Admin, Programmer) is told at once, fixes stock or priority, and marks it solved.
 const PROBLEM_KINDS={no_sheet:'Sheet not in the rack',program:'Problem with the program',machine:'Machine problem',website:'Problem with this website',other:'Other problem'};
 r.post('/programs/:id/problem',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');
  const kind=str(req.body.kind,20);if(!PROBLEM_KINDS[kind])fail(400,'Choose what the problem is');const note=str(String(req.body.note||''),300);
  if(kind==='other'&&note.length<3)fail(400,'Say what the problem is');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];
   if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'This program is already cut');
   const open=(await c.query('SELECT 1 FROM laser_problems WHERE program_id=$1 AND solved_at IS NULL',[p.id])).rowCount;if(open)fail(409,'A problem is already reported for this program. The office has been told.');
   const row=(await c.query('INSERT INTO laser_problems(program_id,kind,note,reported_by) VALUES($1,$2,$3,$4) RETURNING id',[p.id,kind,note||null,req.user.id])).rows[0];
   const office=(await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer') AND id<>$1",[req.user.id])).rows.map(x=>x.id);
   const hold=HOLD_KINDS.includes(kind);
   await notify(c,office,`Laser stopped: ${PROBLEM_KINDS[kind]}. Job ${p.job_name}, program ${p.program_no}${note?` (${note})`:''}${hold?'. It is set aside; the laser carries on with the next program.':''}`,p.job_id,row.id);
   await audit(c,req.user.id,'LASER_PROBLEM',`${p.job_name} / program ${p.program_no}`,{kind,note});
   return{ok:true,id:row.id,on_hold:hold}})}catch(e){next(e)}});
 r.get('/problems',edit,async(req,res,next)=>{try{const q=await pool.query(`SELECT lp.id,lp.kind,lp.note,lp.reported_at,ru.display_name AS reported_by,p.id AS program_id,p.program_no,p.material,trim_scale(p.thickness_mm)::text AS thickness_mm,p.sheet_size,j.name AS job_name FROM laser_problems lp JOIN programs p ON p.id=lp.program_id JOIN jobs j ON j.id=p.job_id JOIN users ru ON ru.id=lp.reported_by WHERE lp.solved_at IS NULL ORDER BY lp.reported_at`);res.json({items:q.rows.map(x=>({...x,label:PROBLEM_KINDS[x.kind]}))})}catch(e){next(e)}});
 // One problem in full, for "View" on a notice: what stopped the laser, on which job, and whether it is solved.
 r.get('/problems/:id',cut,async(req,res,next)=>{try{if(!/^\d+$/.test(req.params.id))fail(400,'Invalid problem');
  const q=await pool.query(`SELECT lp.id,lp.kind,lp.note,lp.reported_at,ru.display_name AS reported_by,lp.solved_at,su.display_name AS solved_by,lp.solution,
   p.id AS program_id,p.program_no,p.material,trim_scale(p.thickness_mm)::text AS thickness_mm,p.sheet_size,p.quantity,p.cut_done,p.status,
   j.id AS job_id,j.name AS job_name,j.dispatch_date::text AS dispatch_date,j.cancelled_at,(SELECT code FROM companies WHERE id=j.company_id) AS company,du.display_name AS designer
   FROM laser_problems lp JOIN programs p ON p.id=lp.program_id JOIN jobs j ON j.id=p.job_id JOIN users ru ON ru.id=lp.reported_by
   LEFT JOIN users su ON su.id=lp.solved_by LEFT JOIN users du ON du.id=j.designer_id WHERE lp.id=$1`,[req.params.id]);
  if(!q.rowCount)fail(404,'Problem not found');const x=q.rows[0];res.json({...x,label:PROBLEM_KINDS[x.kind]})}catch(e){next(e)}});
 r.post('/problems/:id/solve',edit,async(req,res,next)=>{try{if(!/^\d+$/.test(req.params.id))fail(400,'Invalid problem');const note=str(String(req.body.note||''),300);
  await transaction(req,res,next,async c=>{const lp=(await c.query('SELECT lp.*,p.program_no,j.name AS job_name,j.id AS job_id FROM laser_problems lp JOIN programs p ON p.id=lp.program_id JOIN jobs j ON j.id=p.job_id WHERE lp.id=$1 FOR UPDATE OF lp',[req.params.id])).rows[0];
   if(!lp)fail(404,'Problem not found');if(lp.solved_at)fail(409,'This problem is already marked solved');
   await c.query('UPDATE laser_problems SET solved_by=$2,solved_at=now(),solution=$3 WHERE id=$1',[lp.id,req.user.id,note||null]);
   await notify(c,[lp.reported_by],`Solved: ${PROBLEM_KINDS[lp.kind]} on job ${lp.job_name}, program ${lp.program_no}${note?`. ${note}`:''}`,lp.job_id,lp.id);
   await audit(c,req.user.id,'LASER_PROBLEM_SOLVED',`${lp.job_name} / program ${lp.program_no}`,{kind:lp.kind,note});
   return{ok:true}})}catch(e){next(e)}});
 // Racks that hold this program's sheet. "cross" means the rack belongs to the other company:
 // taking it becomes a loan between Fastrack and PROMED.
 r.get('/programs/:id/sheets',view,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const q=await pool.query(`SELECT c.code AS company,b.location_code,b.available,(SELECT code FROM companies WHERE id=j.company_id) AS job_company,(j.company_id IS NOT NULL AND j.company_id<>b.company_id) AS cross_company FROM programs p JOIN jobs j ON j.id=p.job_id JOIN stock_balances b ON b.material=p.material AND b.thickness_mm=p.thickness_mm AND b.sheet_size=p.sheet_size JOIN companies c ON c.id=b.company_id JOIN locations l ON l.code=b.location_code AND l.active WHERE p.id=$1 AND b.available>0 ORDER BY cross_company,c.code,b.location_code`,[req.params.id]);
  // Leftovers of the same material and thickness that are free, or kept for this very program.
  const l=await pool.query(`SELECT l.name,l.width_mm,l.length_mm,l.section,(l.id=p.leftover_id) AS planned FROM programs p JOIN leftovers l ON l.material=p.material AND l.thickness_mm=p.thickness_mm WHERE p.id=$1 AND (l.status='available' OR (l.status IN ('reserved','issued') AND l.id=p.leftover_id)) ORDER BY (l.id=p.leftover_id) DESC,l.width_mm*l.length_mm`,[req.params.id]);
  // When the right size is out, a bigger sheet of the same material and thickness can be cut instead,
  // and the rest goes back as a leftover (field review, 8 Dec 2026). Only sizes the part fits on, turned or not.
  const o=await pool.query(`SELECT c.code AS company,b.location_code,b.available,b.sheet_size,s.width_mm,s.length_mm,(j.company_id IS NOT NULL AND j.company_id<>b.company_id) AS cross_company FROM programs p JOIN jobs j ON j.id=p.job_id JOIN catalog_sizes ps ON ps.code=p.sheet_size JOIN stock_balances b ON b.material=p.material AND b.thickness_mm=p.thickness_mm AND b.sheet_size<>p.sheet_size JOIN catalog_sizes s ON s.code=b.sheet_size AND s.active AND ((s.width_mm>=ps.width_mm AND s.length_mm>=ps.length_mm) OR (s.width_mm>=ps.length_mm AND s.length_mm>=ps.width_mm)) JOIN companies c ON c.id=b.company_id JOIN locations l ON l.code=b.location_code AND l.active WHERE p.id=$1 AND b.available>0 ORDER BY cross_company,s.width_mm*s.length_mm,c.code,b.location_code`,[req.params.id]);
  res.json({items:q.rows,leftovers:l.rows,other_sizes:o.rows})}catch(e){next(e)}});
 // ---- laser time: Start / Pause for the program at the laser. Starting one pauses any other.
 r.post('/programs/:id/timer',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const action=str(req.body.action,10);if(!['start','pause'].includes(action))fail(400,'Start or pause');
  await transaction(req,res,next,async c=>{await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['laser-timer']);
   const p=(await c.query('SELECT p.id,p.status,p.cut_started_at,p.program_no,j.name AS job_name,j.cancelled_at FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];
   if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'This program is already cut');
   if(action==='start'){for(const o of (await c.query('SELECT id FROM programs WHERE cut_started_at IS NOT NULL AND id<>$1',[p.id])).rows)await addLaserTime(c,o.id,false);
    if(!p.cut_started_at)await c.query('UPDATE programs SET cut_started_at=now() WHERE id=$1',[p.id])}
   else await addLaserTime(c,p.id,false);
   const t=(await c.query('SELECT cut_started_at,cut_seconds FROM programs WHERE id=$1',[p.id])).rows[0];return{ok:true,...t}})}catch(e){next(e)}});
 // ---- photo of a ruined sheet (8 Dec 2026). Sent right after "Sheet ruined", linked to that line of the activity log.
 const PHOTO_TYPES={'image/jpeg':[0xff,0xd8,0xff],'image/png':[0x89,0x50,0x4e,0x47],'image/webp':[0x52,0x49,0x46,0x46]};
 r.post('/ruined/:auditId/photo',cut,express.raw({type:Object.keys(PHOTO_TYPES),limit:'3mb'}),async(req,res,next)=>{try{if(!/^\d+$/.test(req.params.auditId))fail(400,'Invalid record');
  const mime=String(req.get('content-type')||'').split(';')[0].trim().toLowerCase(),sig=PHOTO_TYPES[mime],buf=req.body;
  if(!sig||!Buffer.isBuffer(buf)||buf.length<100||!sig.every((b,i)=>buf[i]===b))fail(400,'Send a JPEG, PNG or WebP photo');
  const a=(await pool.query("SELECT id,actor_id,created_at>now()-interval '1 hour' AS fresh FROM audit_log WHERE id=$1 AND action='SHEET_SCRAPPED'",[req.params.auditId])).rows[0];
  if(!a)fail(404,'Ruined sheet not found');if(a.actor_id!==req.user.id)fail(403,'Only the person who reported the ruined sheet can add its photo');if(!a.fresh)fail(409,'Add the photo within an hour of reporting the ruined sheet');
  const q=await pool.query('INSERT INTO ruined_photos(audit_id,mime,data,taken_by) VALUES($1,$2,$3,$4) ON CONFLICT(audit_id) DO NOTHING',[a.id,mime,buf,req.user.id]);
  if(!q.rowCount)fail(409,'This ruined sheet already has a photo');
  await audit(pool,req.user.id,'RUINED_PHOTO_ADDED',String(a.id),{bytes:buf.length});res.json({ok:true})}catch(e){if(e.type==='entity.too.large')return res.status(413).json({error:'The photo is too big (3 MB at most)'});next(e)}});
 r.get('/ruined/:auditId/photo',view,async(req,res,next)=>{try{if(!/^\d+$/.test(req.params.auditId))fail(400,'Invalid record');
  const p=(await pool.query('SELECT mime,data FROM ruined_photos WHERE audit_id=$1',[req.params.auditId])).rows[0];if(!p)fail(404,'No photo');
  res.set({'Content-Type':p.mime,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'}).send(p.data)}catch(e){next(e)}});
 // ---- jobs list
 r.get('/designers',edit,async(req,res,next)=>{try{res.json({items:(await pool.query("SELECT id,display_name FROM users WHERE active AND role='designer' ORDER BY display_name")).rows})}catch(e){next(e)}});
 r.get('/',view,async(req,res,next)=>{try{const state=req.query.state==='done'?'done':req.query.state==='cancelled'?'cancelled':'open',done=state==='done',term='%'+str(String(req.query.q||''),60).replace(/[%_]/g,'')+'%';
  const q=await pool.query(`SELECT j.id,j.name,(SELECT code FROM companies WHERE id=j.company_id) AS company,j.dispatch_date::text AS dispatch_date,j.remarks,j.created_at,j.closed_at,j.cancelled_at,j.cancel_reason,u.display_name AS designer,(SELECT json_agg(row_to_json(x) ORDER BY x.seq) FROM (SELECT ${PROGRAM_COLS},p.seq FROM programs p WHERE p.job_id=j.id) x) AS programs FROM jobs j LEFT JOIN users u ON u.id=j.designer_id WHERE ($3::uuid IS NULL OR j.designer_id=$3) AND ${state==='cancelled'?'j.cancelled_at IS NOT NULL AND $1::boolean IS NOT NULL':'j.cancelled_at IS NULL AND (j.closed_at IS NOT NULL)=$1'} AND j.name ILIKE $2 ORDER BY ${state==='open'?'j.dispatch_date NULLS LAST,j.created_at':'COALESCE(j.cancelled_at,j.closed_at) DESC'} LIMIT 200`,[done,term,req.query.mine==='1'?req.user.id:null]);res.json({items:q.rows})}catch(e){next(e)}});
 r.post('/check',edit,async(req,res,next)=>{try{const nos=(Array.isArray(req.body.program_nos)?req.body.program_nos:[]).map(x=>str(String(x),40)).filter(Boolean).slice(0,100);
  const q=await pool.query("SELECT p.program_no,j.name AS job_name FROM programs p JOIN jobs j ON j.id=p.job_id WHERE j.cancelled_at IS NULL AND p.status<>'completed' AND p.program_no=ANY($1)",[nos]);res.json({duplicates:q.rows})}catch(e){next(e)}});
 async function addPrograms(c,req,jobId,list,jobName=''){
  const cat=await c.query(`SELECT (SELECT array_agg(code) FROM catalog_materials WHERE active) AS m,(SELECT array_agg(trim_scale(mm)::text) FROM catalog_thicknesses WHERE active) AS t,(SELECT array_agg(code) FROM catalog_sizes WHERE active) AS s`);const{m,t,s}=cat.rows[0];
  for(const p of list){const no=str(String(p.program_no??''),40),mat=str(p.material).toUpperCase(),th=Number(p.thickness_mm),size=str(p.sheet_size).toLowerCase(),qty=Number(p.quantity),pri=p.priority||'Normal',src=p.sheet_source==='LEFTOVER'?'LEFTOVER':'FULL',plan=minutes(p.planned_minutes)??null;
   if(!no)fail(400,'Program number is required');if(!(m||[]).includes(mat))fail(400,`Program ${no}: unknown or retired material`);if(!(t||[]).includes(String(th)))fail(400,`Program ${no}: unknown or retired thickness`);if(!(s||[]).includes(size))fail(400,`Program ${no}: unknown or retired size`);
   if(!Number.isInteger(qty)||qty<1||qty>1000)fail(400,`Program ${no}: quantity must be a whole number of sheets`);if(!PRIORITIES.includes(pri))fail(400,`Program ${no}: unknown priority`);
   let lid=null,lname=null;
   if(src==='LEFTOVER'){lname=normaliseLeftoverName(str(String(p.leftover_ref||''),40));if(qty!==1)fail(400,`Program ${no}: a leftover program uses exactly 1 piece`);const l=(await c.query('SELECT id,name,material,thickness_mm,status FROM leftovers WHERE name=$1 FOR UPDATE',[lname])).rows[0];
    if(!l)fail(400,`Program ${no}: leftover ${lname||'(none)'} does not exist`);
    // A reserved piece belongs to another job. Only a Manager, Programmer or Admin may take it, and it is logged.
    if(l.status==='reserved'){
     if(!OVERRIDE_ROLES.includes(req.user.role))fail(409,`Leftover ${l.name} is reserved for another job. Ask a Manager or Programmer to release it.`);
     if(req.body.override_reserved!==true)fail(409,`Leftover ${l.name} is reserved for another job. Confirm the override to take it.`);
     const prev=(await c.query('SELECT p.id,p.program_no,j.name AS job_name,j.id AS job_id FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.leftover_id=$1 AND p.status<>\'completed\'',[l.id])).rows[0];
     await c.query("UPDATE programs SET leftover_id=NULL,leftover_ref=NULL,sheet_source='FULL',status='pending' WHERE leftover_id=$1 AND status<>'completed'",[l.id]);
     await audit(c,req.user.id,'LEFTOVER_RESERVATION_OVERRIDDEN',l.name,{taken_for:`${jobName||''} / program ${no}`,taken_from:prev?`${prev.job_name} / program ${prev.program_no}`:'unknown'});
     if(prev){const mgr=(await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer') AND id<>$1",[req.user.id])).rows.map(x=>x.id);
      await notify(c,mgr,`Leftover ${l.name} was taken from job ${prev.job_name} (program ${prev.program_no}). That program is now set to use a full sheet.`,prev.job_id)}
    }else if(l.status!=='available')fail(409,`Leftover ${l.name} is not available (it is ${l.status})`);
    if(l.material!==mat||Number(l.thickness_mm)!==th)fail(400,`Program ${no}: leftover ${l.name} is ${l.material} ${Number(l.thickness_mm)} mm, not ${mat} ${th} mm`);
    lid=l.id;await c.query("UPDATE leftovers SET status='reserved' WHERE id=$1",[lid])}
   await c.query('INSERT INTO programs(job_id,program_no,material,thickness_mm,sheet_size,sheet_source,leftover_ref,leftover_id,quantity,priority,created_by,planned_minutes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[jobId,no,mat,th,size,src,lname,lid,qty,pri,req.user.id,plan])}
 }
 // An impossible date (2026-13-45, 31 Feb) must be a 400, not a crash: an invalid Date throws on toISOString.
 const dateOk=d=>{if(d==null||d==='')return true;if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;const t=new Date(d+'T00:00:00Z');return !isNaN(t.getTime())&&t.toISOString().slice(0,10)===d};
 r.post('/',edit,async(req,res,next)=>{try{const name=str(req.body.name),list=Array.isArray(req.body.programs)?req.body.programs:[];if(!name)fail(400,'Job name is required (type it as printed by Lantek)');if(!list.length||list.length>100)fail(400,'Add 1 to 100 programs');if(!dateOk(req.body.dispatch_date))fail(400,'Dispatch date must be a valid date');
  const des=req.body.designer_id||null;if(des&&!UUID.test(des))fail(400,'Invalid designer');
  const company=str(String(req.body.company||'')).toUpperCase();if(!company)fail(400,'Choose the company this job belongs to (Fastrack or PROMED)');
  await transaction(req,res,next,async c=>{if(des&&!(await c.query("SELECT 1 FROM users WHERE id=$1 AND active AND role='designer'",[des])).rowCount)fail(400,'Designer not found');
   const co=(await c.query('SELECT id FROM companies WHERE code=$1',[company])).rows[0];if(!co)fail(400,'Unknown company');
   const j=(await c.query('INSERT INTO jobs(name,designer_id,dispatch_date,remarks,created_by,company_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[name,des,req.body.dispatch_date||null,str(String(req.body.remarks||''),300)||null,req.user.id,co.id])).rows[0];
   await addPrograms(c,req,j.id,list,name);await audit(c,req.user.id,'JOB_CREATED',name,{programs:list.length});return{ok:true,job_id:j.id}})}catch(e){next(e)}});
 r.post('/:id/programs',edit,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid job');const list=Array.isArray(req.body.programs)?req.body.programs:[];if(!list.length||list.length>100)fail(400,'Add 1 to 100 programs');
  await transaction(req,res,next,async c=>{const j=(await c.query('SELECT id,name,cancelled_at FROM jobs WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!j)fail(404,'Job not found');if(j.cancelled_at)fail(409,'This job was cancelled and cannot take new programs');await addPrograms(c,req,j.id,list,j.name);await c.query('UPDATE jobs SET closed_at=NULL WHERE id=$1',[j.id]);await audit(c,req.user.id,'JOB_PROGRAMS_ADDED',j.name,{programs:list.length});return{ok:true}})}catch(e){next(e)}});
 r.patch('/:id',edit,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid job');const b=req.body,sets=[],vals=[],d={};const add=(c,v)=>{vals.push(v);sets.push(c+'=$'+vals.length)};
  if(b.dispatch_date!==undefined){if(!dateOk(b.dispatch_date))fail(400,'Dispatch date must be a valid date');add('dispatch_date',b.dispatch_date||null);d.dispatch_date=b.dispatch_date||null}
  if(b.name!==undefined){const n=str(b.name);if(!n)fail(400,'Job name is required');add('name',n);d.name=n}
  if(b.remarks!==undefined){add('remarks',str(String(b.remarks||''),300)||null)}
  if(b.company!==undefined){const code=str(String(b.company||'')).toUpperCase();const co=(await pool.query('SELECT id FROM companies WHERE code=$1',[code])).rows[0];if(!co)fail(400,'Unknown company');add('company_id',co.id);d.company=code}
  if(b.designer_id!==undefined){if(b.designer_id&&!UUID.test(b.designer_id))fail(400,'Invalid designer');if(b.designer_id&&!(await pool.query("SELECT 1 FROM users WHERE id=$1 AND active AND role='designer'",[b.designer_id])).rowCount)fail(400,'Designer not found');add('designer_id',b.designer_id||null);d.designer_id=b.designer_id||null}
  if(!sets.length)fail(400,'Nothing to change');vals.push(req.params.id);const q=await pool.query(`UPDATE jobs SET ${sets.join(',')} WHERE id=$${vals.length} RETURNING name`,vals);if(!q.rowCount)fail(404,'Job not found');await audit(pool,req.user.id,'JOB_CHANGED',q.rows[0].name,d);res.json({ok:true})}catch(e){next(e)}});
 // ---- programs
 // Change a program (field review, 8 Dec 2026): when Lantek's program was wrong and is uploaded
 // again, the office corrects the number, sheet or quantity here. The sheet itself (material, thickness,
 // size) can change only while nothing of it is cut or taken, because stock already moved for those.
 // solve_problem:true also marks the laser's open problem solved, so the program comes back to the queue.
 r.patch('/programs/:id',edit,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const b=req.body,pri=b.priority,qty=b.quantity;
  const keys=['priority','quantity','program_no','material','thickness_mm','sheet_size','planned_minutes'].filter(k=>b[k]!==undefined);const plan=minutes(b.planned_minutes);if(!keys.length&&b.solve_problem!==true)fail(400,'Nothing to change');
  if(pri!==undefined&&!PRIORITIES.includes(pri))fail(400,'Priority must be Urgent, High, Normal or Low');if(qty!==undefined&&(!Number.isInteger(qty)||qty<1||qty>1000))fail(400,'Sheets must be a whole number from 1 to 1000');
  const no=b.program_no!==undefined?str(String(b.program_no),40):undefined;if(no!==undefined&&!no)fail(400,'Program number is required');
  const c=await pool.connect();try{await c.query('BEGIN');const p=(await c.query('SELECT p.*,j.name,j.cancelled_at,(SELECT COALESCE(SUM(i.quantity-i.returned-i.consumed),0)::int FROM stock_issues i WHERE i.program_id=p.id) AS issued_open,(SELECT COALESCE(SUM(i.consumed),0)::int FROM stock_issues i WHERE i.program_id=p.id) AS consumed FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');
   const what=`${p.name} / program ${p.program_no}`,changed={};
   if(pri!==undefined&&p.priority!==pri){await c.query('UPDATE programs SET priority=$2,queue_rank=NULL WHERE id=$1',[p.id,pri]);await audit(c,req.user.id,'PRIORITY_CHANGED',what,{from:p.priority,to:pri})}
   // The sheet: material, thickness, size
   const mat=b.material!==undefined?str(String(b.material)).toUpperCase():p.material,th=b.thickness_mm!==undefined?Number(b.thickness_mm):Number(p.thickness_mm),size=b.sheet_size!==undefined?str(String(b.sheet_size)).toLowerCase():p.sheet_size;
   if(mat!==p.material||th!==Number(p.thickness_mm)||size!==p.sheet_size){
    if(p.status==='completed')fail(409,'This program is already cut');
    if(p.cut_done>0||p.issued_open>0||p.consumed>0)fail(409,'Sheets of this program are already cut or taken, so its sheet cannot change. Add a new program for the corrected sheet.');
    if(p.sheet_source==='LEFTOVER')fail(409,'This program uses a kept leftover. Add a new program for the corrected sheet.');
    const ok=(await c.query('SELECT EXISTS(SELECT 1 FROM catalog_materials WHERE code=$1 AND active) AS m,EXISTS(SELECT 1 FROM catalog_thicknesses WHERE mm=$2 AND active) AS t,EXISTS(SELECT 1 FROM catalog_sizes WHERE code=$3 AND active) AS s',[mat,Number.isFinite(th)?th:-1,size])).rows[0];
    if(!ok.m)fail(400,'Unknown or retired material');if(!ok.t)fail(400,'Unknown or retired thickness');if(!ok.s)fail(400,'Unknown or retired size');
    await c.query('UPDATE programs SET material=$2,thickness_mm=$3,sheet_size=$4 WHERE id=$1',[p.id,mat,th,size]);changed.sheet={from:`${p.material} ${Number(p.thickness_mm)} mm ${p.sheet_size}`,to:`${mat} ${th} mm ${size}`}}
   if(plan!==undefined&&(plan===null?p.planned_minutes!==null:Number(p.planned_minutes)!==plan)){await c.query('UPDATE programs SET planned_minutes=$2 WHERE id=$1',[p.id,plan]);changed.planned_minutes={from:p.planned_minutes===null?null:Number(p.planned_minutes),to:plan}}
   if(no!==undefined&&no!==p.program_no){await c.query('UPDATE programs SET program_no=$2 WHERE id=$1',[p.id,no]);changed.program_no={from:p.program_no,to:no}}
   if(Object.keys(changed).length)await audit(c,req.user.id,'PROGRAM_CHANGED',what,changed);
   if(qty!==undefined&&qty!==p.quantity){if(p.sheet_source==='LEFTOVER')fail(409,'A leftover program uses exactly 1 piece');if(p.status==='completed')fail(409,'This program is already cut. Use Reopen to add a sheet.');if(qty<p.cut_done+p.issued_open)fail(409,`Cannot go below ${p.cut_done+p.issued_open} sheet(s): that many are already cut or issued`);
    await c.query('UPDATE programs SET quantity=$2 WHERE id=$1',[p.id,qty]);await audit(c,req.user.id,'QUANTITY_CHANGED',what,{from:p.quantity,to:qty});if(qty===p.cut_done)await afterCut(c,p.id,req.user.id,0)}
   let solved=false;
   if(b.solve_problem===true){const lp=(await c.query('UPDATE laser_problems SET solved_by=$2,solved_at=now(),solution=$3 WHERE program_id=$1 AND solved_at IS NULL RETURNING id,kind,reported_by',[p.id,req.user.id,'Program corrected'])).rows[0];
    if(lp){solved=true;await notify(c,[lp.reported_by],`Solved: ${PROBLEM_KINDS[lp.kind]} on job ${p.name}, program ${no||p.program_no}. The program was corrected and is back in the queue.`,p.job_id);await audit(c,req.user.id,'LASER_PROBLEM_SOLVED',what,{kind:lp.kind,note:'Program corrected'})}}
   await c.query('COMMIT');res.json({ok:true,problem_solved:solved})}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}}catch(e){next(e)}});
 r.post('/:id/cancel',edit,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid job');const reason=str(String(req.body.reason||''),300);if(reason.length<3)fail(400,'Give a reason for cancelling');
  await transaction(req,res,next,async c=>{const j=(await c.query('SELECT id,name,designer_id,closed_at,cancelled_at FROM jobs WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!j)fail(404,'Job not found');if(j.cancelled_at)fail(409,'Already cancelled');if(j.closed_at)fail(409,'Cutting is already completed on this job');
   const used=(await c.query('SELECT COALESCE(SUM(p.cut_done),0)::int AS cut,COALESCE(SUM((SELECT COALESCE(SUM(i.quantity-i.returned-i.consumed),0) FROM stock_issues i WHERE i.program_id=p.id)),0)::int AS issued FROM programs p WHERE p.job_id=$1',[j.id])).rows[0];
   const lo=(await c.query("SELECT count(*)::int AS n FROM leftovers l JOIN programs p ON p.leftover_id=l.id WHERE p.job_id=$1 AND l.status='issued'",[j.id])).rows[0].n;if(lo>0)fail(409,'A leftover is issued to this job. Return it first.');
   if(used.cut>0)fail(409,'Sheets are already cut for this job. Reduce the sheet count of its programs instead.');if(used.issued>0)fail(409,'Sheets are issued to this job. Return them to stock first.');
   await c.query('UPDATE jobs SET cancelled_at=now(),cancel_reason=$2 WHERE id=$1',[j.id,reason]);for(const t of (await c.query('SELECT id FROM programs WHERE job_id=$1 AND cut_started_at IS NOT NULL',[j.id])).rows)await addLaserTime(c,t.id,false);await c.query("UPDATE leftovers SET status='available' WHERE status='reserved' AND id IN (SELECT leftover_id FROM programs WHERE job_id=$1 AND leftover_id IS NOT NULL)",[j.id]);if(j.designer_id)await notify(c,[j.designer_id],`Job cancelled: ${j.name}`,j.id);await audit(c,req.user.id,'JOB_CANCELLED',j.name,{reason});return{ok:true}})}catch(e){next(e)}});
  // Take full sheets off a rack for a program. Shared by "Issue" and the one-step "Cut done".
 // The UPDATE only succeeds when the rack holds enough, so stock can never go below zero.
 async function takeFullSheets(c,p,{company,loc,qty,confirmCross,userId,size=p.sheet_size}){
   // Taking a sheet from the other company's rack is a loan. The operator must confirm it first.
   const rackCo=(await c.query('SELECT id,code FROM companies WHERE code=$1',[company])).rows[0];if(!rackCo)fail(400,'Unknown company');
   const crossCompany=!!p.job_company_id&&p.job_company_id!==rackCo.id;
   if(crossCompany&&confirmCross!==true)fail(409,`That rack belongs to ${rackCo.code}, but this job is for ${p.job_company}. Confirm to record it as borrowing between the companies.`);
   const b=(await c.query(`UPDATE stock_balances SET available=available-$6,issued=issued+$6,updated_at=now() WHERE company_id=(SELECT id FROM companies WHERE code=$1) AND material=$2 AND thickness_mm=$3 AND sheet_size=$4 AND location_code=$5 AND available>=$6 AND EXISTS(SELECT 1 FROM locations WHERE code=$5 AND kind='FULL' AND active) RETURNING id`,[company,p.material,p.thickness_mm,size,loc,qty])).rows[0];if(!b)fail(409,'Not enough of that sheet on that rack');
   const i=(await c.query('INSERT INTO stock_issues(balance_id,job_number,nest_reference,quantity,created_by,program_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[b.id,p.job_name.slice(0,120),p.program_no,qty,userId,p.id])).rows[0];
   await c.query('INSERT INTO stock_transactions(action,balance_id,issue_id,qty,job_number,actor_id) VALUES($1,$2,$3,$4,$5,$6)',['ISSUE',b.id,i.id,qty,p.job_name.slice(0,120),userId]);if(p.status==='pending')await c.query("UPDATE programs SET status='in_progress' WHERE id=$1",[p.id]);
   let loan=null;
   if(crossCompany){
    const reason=`Taken at the laser for job ${p.job_name} (program ${p.program_no})`;
    loan=(await c.query("INSERT INTO loans(lender_id,borrower_id,material,thickness_mm,sheet_size,qty,status,reason,requested_by,decided_by,decided_at,location_out,from_laser,issue_id,program_id,self_approved) VALUES($1,$2,$3,$4,$5,$6,'open',$7,$8,$8,now(),$9,true,$10,$11,true) RETURNING id",[rackCo.id,p.job_company_id,p.material,p.thickness_mm,size,qty,reason,userId,loc,i.id,p.id])).rows[0];
    await audit(c,userId,'LOAN_FROM_LASER',`${p.job_company} from ${rackCo.code}`,{qty,material:p.material,thickness_mm:Number(p.thickness_mm),size,job:p.job_name,rack:loc,self_approved:true});
    const mgr=(await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer') AND id<>$1",[userId])).rows.map(x=>x.id);
    await notify(c,mgr,`Borrowed at the laser: ${p.job_company} took ${qty} x ${p.material} ${Number(p.thickness_mm)} mm ${size} from ${rackCo.code} (rack ${loc}) for job ${p.job_name}`,p.job_id);
   }
   return{issueId:i.id,crossCompany,loanId:loan?loan.id:null}}
 // Use up one sheet already taken for a program: a finished cut, or (with a reason) a ruined sheet.
 async function useTakenSheet(c,p,userId,scrapReason){
  const i=(await c.query('SELECT * FROM stock_issues WHERE program_id=$1 AND quantity-returned-consumed>0 ORDER BY created_at LIMIT 1 FOR UPDATE',[p.id])).rows[0];if(!i)return null;
  await c.query(scrapReason?'UPDATE stock_issues SET consumed=consumed+1,scrapped=scrapped+1 WHERE id=$1':'UPDATE stock_issues SET consumed=consumed+1 WHERE id=$1',[i.id]);
  await c.query('UPDATE stock_balances SET issued=issued-1,updated_at=now() WHERE id=$1',[i.balance_id]);
  if(scrapReason)await c.query('INSERT INTO stock_transactions(action,balance_id,issue_id,qty,job_number,note,actor_id) VALUES($1,$2,$3,1,$4,$5,$6)',['SCRAP',i.balance_id,i.id,p.job_name.slice(0,120),'Failed cut: '+scrapReason,userId]);
  else await c.query('INSERT INTO stock_transactions(action,balance_id,issue_id,qty,job_number,actor_id) VALUES($1,$2,$3,1,$4,$5)',['CUT_COMPLETE',i.balance_id,i.id,p.job_name.slice(0,120),userId]);
  return i}
 r.post('/programs/:id/issue',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const qty=Number(req.body.quantity),company=str(req.body.company),loc=str(req.body.location_code).toUpperCase();if(!Number.isInteger(qty)||qty<1)fail(400,'Quantity must be a whole number of sheets');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at,j.company_id AS job_company_id,(SELECT code FROM companies WHERE id=j.company_id) AS job_company FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'This program is already cut');
   if(p.sheet_source==='LEFTOVER'){const l=(await c.query('SELECT id,status FROM leftovers WHERE id=$1 FOR UPDATE',[p.leftover_id])).rows[0];if(!l||l.status!=='reserved')fail(409,'The leftover for this program is not available to issue');await c.query("UPDATE leftovers SET status='issued' WHERE id=$1",[l.id]);await c.query("UPDATE programs SET status='in_progress' WHERE id=$1",[p.id]);return{ok:true,leftover:true}}
   const open=(await c.query('SELECT COALESCE(SUM(quantity-returned-consumed),0)::int AS n FROM stock_issues WHERE program_id=$1',[p.id])).rows[0].n,need=p.quantity-p.cut_done-open;if(qty>need)fail(409,need>0?`Only ${need} more sheet(s) are needed for this program`:'Enough sheets are already issued for this program');
   const t=await takeFullSheets(c,p,{company,loc,qty,confirmCross:req.body.confirm_cross_company,userId:req.user.id});
   return{ok:true,issue_id:t.issueId,cross_company:t.crossCompany,loan_id:t.loanId}})}catch(e){next(e)}});
 r.post('/programs/:id/cut',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'This program is already cut');
   if(p.sheet_source==='LEFTOVER'){const l=(await c.query('SELECT id,status FROM leftovers WHERE id=$1 FOR UPDATE',[p.leftover_id])).rows[0];if(!l||l.status!=='issued')fail(409,'Take the leftover for this program first');await c.query("UPDATE leftovers SET status='used',closed_at=now(),closed_reason='cut',section=NULL WHERE id=$1",[l.id]);const o=await afterCut(c,p.id,req.user.id,1);return{ok:true,cut_done:o.program.cut_done,quantity:o.program.quantity,status:o.program.status,job_completed:o.jobCompleted}}
   if(!await useTakenSheet(c,p,req.user.id,null))fail(409,'Issue a sheet for this program first');
   const o=await afterCut(c,p.id,req.user.id,1);return{ok:true,cut_done:o.program.cut_done,quantity:o.program.quantity,status:o.program.status,job_completed:o.jobCompleted}})}catch(e){next(e)}});
 // One step at the laser (5 Dec 2026): the operator takes a sheet, cuts it, then confirms here.
 // Only now does stock go down. source FULL takes 1 sheet off the chosen rack; source LEFTOVER
 // uses up the named piece. With ruined:true the sheet leaves stock but does not count as cut.
 // A sheet already handed out the old way (Issue) is used first, so nothing in flight is lost.
 r.post('/programs/:id/cut-done',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');
  const source=str(req.body.source).toUpperCase(),ruined=req.body.ruined===true,reason=ruined?str(String(req.body.reason||''),300):'';
  if(ruined&&reason.length<3)fail(400,'Give a reason for the ruined sheet');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at,j.company_id AS job_company_id,(SELECT code FROM companies WHERE id=j.company_id) AS job_company FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];
   if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'All sheets for this program are already cut');
   let used='',cross=null,otherSize=null,ruinedId=null;
   const openIssued=(await c.query('SELECT COALESCE(SUM(quantity-returned-consumed),0)::int AS n FROM stock_issues WHERE program_id=$1',[p.id])).rows[0].n;
   if(openIssued>0&&source!=='LEFTOVER'){await useTakenSheet(c,p,req.user.id,ruined?reason:null);used='the sheet already taken'}
   else if(source==='FULL'){
    const company=str(req.body.company),loc=str(req.body.location_code).toUpperCase();if(!company||!loc)fail(400,'Choose the rack the sheet came from');
    // A bigger sheet of the same material and thickness, when the planned size is not there.
    const size=req.body.sheet_size===undefined||req.body.sheet_size===null||req.body.sheet_size===''?p.sheet_size:str(String(req.body.sheet_size),20).toLowerCase();
    if(size!==p.sheet_size){const fits=(await c.query('SELECT 1 FROM catalog_sizes s JOIN catalog_sizes ps ON ps.code=$2 WHERE s.code=$1 AND s.active AND ((s.width_mm>=ps.width_mm AND s.length_mm>=ps.length_mm) OR (s.width_mm>=ps.length_mm AND s.length_mm>=ps.width_mm))',[size,p.sheet_size])).rowCount;
     if(!fits)fail(400,`A ${size} sheet is not big enough for a ${p.sheet_size} program`)}
    cross=await takeFullSheets(c,p,{company,loc,qty:1,confirmCross:req.body.confirm_cross_company,userId:req.user.id,size});
    await useTakenSheet(c,p,req.user.id,ruined?reason:null);used=`rack ${loc}`;
    if(size!==p.sheet_size){otherSize=size;used=`a ${size} sheet from rack ${loc}`;await audit(c,req.user.id,'CUT_ON_OTHER_SIZE',`${p.job_name} / program ${p.program_no}`,{planned:p.sheet_size,used:size,rack:loc,ruined})}}
   else if(source==='LEFTOVER'){
    const name=normaliseLeftoverName(str(req.body.leftover,40));if(!name)fail(400,'Type the leftover name written on the piece, e.g. FT-SS1-4');
    const l=(await c.query('SELECT l.*,(SELECT j.name||\' / program \'||x.program_no FROM programs x JOIN jobs j ON j.id=x.job_id WHERE x.leftover_id=l.id AND x.id<>$2 AND x.status<>\'completed\' LIMIT 1) AS kept_for FROM leftovers l WHERE upper(l.name)=$1 FOR UPDATE OF l',[name,p.id])).rows[0];
    if(!l)fail(404,`No leftover called ${name}`);
    if(l.material!==p.material||Number(l.thickness_mm)!==Number(p.thickness_mm))fail(409,`${l.name} is ${l.material} ${Number(l.thickness_mm)} mm, but this program needs ${p.material} ${Number(p.thickness_mm)} mm`);
    if(l.kept_for)fail(409,`${l.name} is kept for ${l.kept_for}. Ask the Programmer, or use another piece.`);
    if(!['available','reserved','issued'].includes(l.status))fail(409,`${l.name} is already ${l.status}`);
    await c.query(`UPDATE leftovers SET status=$2,closed_at=now(),closed_reason=$3,section=NULL WHERE id=$1`,[l.id,ruined?'scrapped':'used',ruined?'Failed cut: '+reason:'cut']);
    // Ruined: the piece is gone, the recut needs a full sheet. A good cut keeps leftover_id, so an offcut registered from this program gets the piece as its parent.
    if(ruined&&p.leftover_id===l.id)await c.query("UPDATE programs SET leftover_id=NULL,leftover_ref=NULL,sheet_source='FULL' WHERE id=$1",[p.id]);
    const a=(await c.query('INSERT INTO audit_log(actor_id,action,target,detail) VALUES($1,$2,$3,$4) RETURNING id',[req.user.id,ruined?'SHEET_SCRAPPED':'LEFTOVER_CUT',`${p.job_name} / program ${p.program_no}`,JSON.stringify({leftover:l.name,...(ruined?{reason}:{})})])).rows[0];if(ruined)ruinedId=a.id;
    used=l.name}
   else fail(400,'Say whether a full sheet or a leftover was cut');
   if(ruined){
    if(p.status==='pending')await c.query("UPDATE programs SET status='in_progress' WHERE id=$1",[p.id]);
    if(source!=='LEFTOVER')ruinedId=(await c.query('INSERT INTO audit_log(actor_id,action,target,detail) VALUES($1,$2,$3,$4) RETURNING id',[req.user.id,'SHEET_SCRAPPED',`${p.job_name} / program ${p.program_no}`,JSON.stringify({reason,from:used,sheets_still_needed:p.quantity-p.cut_done})])).rows[0].id;
    await addLaserTime(c,p.id,true);
    const mgr=(await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer')")).rows.map(x=>x.id);
    await notify(c,mgr,`Sheet ruined at the laser: ${p.job_name} program ${p.program_no}, from ${used} (${reason})`,p.job_id);
    return{ok:true,ruined:true,ruined_id:ruinedId,cut_done:p.cut_done,quantity:p.quantity,status:p.status==='pending'?'in_progress':p.status,used,other_size:otherSize,cross_company:!!cross?.crossCompany,loan_id:cross?.loanId||null}}
   if(req.body.out_of_order===true)await audit(c,req.user.id,'CUT_OUT_OF_ORDER',`${p.job_name} / program ${p.program_no}`,{used});
   const o=await afterCut(c,p.id,req.user.id,1);
   await addLaserTime(c,p.id,o.program.status!=='completed');
   // A piece the Programmer had kept for this program is freed once the program is finished without it.
   if(o.program.status==='completed')await c.query("UPDATE leftovers SET status='available' WHERE id=(SELECT leftover_id FROM programs WHERE id=$1) AND status='reserved'",[p.id]);
   return{ok:true,cut_done:o.program.cut_done,quantity:o.program.quantity,status:o.program.status,job_completed:o.jobCompleted,used,other_size:otherSize,cross_company:!!cross?.crossCompany,loan_id:cross?.loanId||null}})}catch(e){next(e)}});
 // A sheet ruined mid-cut. It leaves stock like a cut sheet, but it does NOT count as a cut,
 // so the program still needs a replacement sheet. Recorded separately from successful cuts.
 r.post('/programs/:id/scrap',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const reason=str(String(req.body.reason||''),300);if(reason.length<3)fail(400,'Give a reason for scrapping the sheet');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];if(!p)fail(404,'Program not found');if(p.cancelled_at)fail(409,'This job was cancelled');
   if(p.sheet_source==='LEFTOVER'){const l=(await c.query('SELECT id,name,status FROM leftovers WHERE id=$1 FOR UPDATE',[p.leftover_id])).rows[0];if(!l||l.status!=='issued')fail(409,'Take the leftover for this program first');
    await c.query("UPDATE leftovers SET status='scrapped',closed_at=now(),closed_reason=$2,section=NULL WHERE id=$1",[l.id,'Failed cut: '+reason]);
    await c.query("UPDATE programs SET status='pending' WHERE id=$1",[p.id]);
    await audit(c,req.user.id,'SHEET_SCRAPPED',`${p.job_name} / program ${p.program_no}`,{reason,leftover:l.name});
    return{ok:true,leftover:true,message:`${l.name} is scrapped. Ask the Programmer for another piece or a full sheet.`}}
   if(!await useTakenSheet(c,p,req.user.id,reason))fail(409,'No issued sheet to scrap. Issue a sheet first.');
   await audit(c,req.user.id,'SHEET_SCRAPPED',`${p.job_name} / program ${p.program_no}`,{reason,sheets_still_needed:p.quantity-p.cut_done});
   const mgr=(await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer')")).rows.map(x=>x.id);
   await notify(c,mgr,`Sheet scrapped at the laser: ${p.job_name} program ${p.program_no} (${reason})`,p.job_id);
   return{ok:true,cut_done:p.cut_done,quantity:p.quantity,message:'Sheet scrapped and taken out of stock. Issue a replacement sheet to carry on.'}})}catch(e){next(e)}});
 r.post('/programs/:id/return',cut,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const qty=Number(req.body.quantity);if(!Number.isInteger(qty)||qty<1)fail(400,'Quantity must be a whole number of sheets');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];if(!p)fail(404,'Program not found');
   if(p.sheet_source==='LEFTOVER'){const l=(await c.query('SELECT id,status FROM leftovers WHERE id=$1 FOR UPDATE',[p.leftover_id])).rows[0];if(!l||l.status!=='issued')fail(409,'The leftover is not issued');await c.query("UPDATE leftovers SET status='reserved' WHERE id=$1",[l.id]);await c.query("UPDATE programs SET status='pending' WHERE id=$1",[p.id]);return{ok:true}}
   const issues=(await c.query('SELECT * FROM stock_issues WHERE program_id=$1 AND quantity-returned-consumed>0 ORDER BY created_at DESC FOR UPDATE',[p.id])).rows;let left=qty;if(issues.reduce((n,i)=>n+i.quantity-i.returned-i.consumed,0)<qty)fail(409,'Quantity exceeds sheets issued for this program');
   for(const i of issues){if(!left)break;const take=Math.min(left,i.quantity-i.returned-i.consumed);await c.query('UPDATE stock_issues SET returned=returned+$2 WHERE id=$1',[i.id,take]);await c.query('UPDATE stock_balances SET issued=issued-$2,available=available+$2,updated_at=now() WHERE id=$1',[i.balance_id,take]);
    await c.query('INSERT INTO stock_transactions(action,balance_id,issue_id,qty,job_number,actor_id) VALUES($1,$2,$3,$4,$5,$6)',['RETURN',i.balance_id,i.id,take,p.job_name.slice(0,120),req.user.id]);
    await releaseLoanForReturn(c,i.id,take,req.user.id);left-=take}
   const still=(await c.query('SELECT COALESCE(SUM(quantity-returned-consumed),0)::int AS n FROM stock_issues WHERE program_id=$1',[p.id])).rows[0].n;if(still===0&&p.cut_done===0)await c.query("UPDATE programs SET status='pending' WHERE id=$1",[p.id]);return{ok:true}})}catch(e){next(e)}});
 r.post('/programs/:id/reopen',requirePerm('jobs.reopen'),async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid program');const reason=str(String(req.body.reason||''),300);if(reason.length<3)fail(400,'Give a reason for reopening');
  await transaction(req,res,next,async c=>{const p=(await c.query('SELECT p.*,j.name AS job_name,j.cancelled_at FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.id=$1 FOR UPDATE OF p',[req.params.id])).rows[0];if(!p)fail(404,'Program not found');if(p.status!=='completed')fail(409,'Only a completed program can be reopened');if(p.sheet_source==='LEFTOVER')fail(409,'A leftover piece is used up. Add a new program for the extra sheet.');
   await c.query("UPDATE programs SET status='in_progress',quantity=cut_done+1,completed_at=NULL WHERE id=$1",[p.id]);await c.query('UPDATE jobs SET closed_at=NULL WHERE id=$1',[p.job_id]);await audit(c,req.user.id,'PROGRAM_REOPENED',`${p.job_name} / program ${p.program_no}`,{reason});return{ok:true}})}catch(e){next(e)}});
 // One job in full, for "View" on a notice. Registered last so /queue, /problems and /designers win.
 r.get('/:id',view,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid job');
  const q=await pool.query(`SELECT j.id,j.name,(SELECT code FROM companies WHERE id=j.company_id) AS company,j.dispatch_date::text AS dispatch_date,j.remarks,j.created_at,j.closed_at,j.cancelled_at,j.cancel_reason,u.display_name AS designer,(SELECT json_agg(row_to_json(x) ORDER BY x.seq) FROM (SELECT ${PROGRAM_COLS},p.seq FROM programs p WHERE p.job_id=j.id) x) AS programs FROM jobs j LEFT JOIN users u ON u.id=j.designer_id WHERE j.id=$1`,[req.params.id]);
  if(!q.rowCount)fail(404,'Job not found');res.json({job:q.rows[0]})}catch(e){next(e)}});
 return r;
}

// Notices: each user sees only their own (the designer of a job, and Manager/Admin/Programmer, are told when cutting completes).
export function notificationsRouter({pool,auth}){
 const r=express.Router();r.use(auth);
 r.get('/',async(req,res,next)=>{try{const q=await pool.query('SELECT id,message,job_id,problem_id,created_at,read_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50',[req.user.id]);res.json({items:q.rows,unread:q.rows.filter(x=>!x.read_at).length})}catch(e){next(e)}});
 r.post('/read',async(req,res,next)=>{try{await pool.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL',[req.user.id]);res.json({ok:true})}catch(e){next(e)}});
 // Opening one notice with "View" marks just that one read.
 r.post('/:id/read',async(req,res,next)=>{try{if(!/^\d+$/.test(req.params.id))return res.status(400).json({error:'Invalid notice'});await pool.query('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2 AND read_at IS NULL',[req.params.id,req.user.id]);res.json({ok:true})}catch(e){next(e)}});
 return r;
}
