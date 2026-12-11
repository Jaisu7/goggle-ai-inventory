// Integration test. Needs an EMPTY scratch database: TEST_DATABASE_URL=postgresql://... npm test
// Skipped automatically when TEST_DATABASE_URL is not set. Never point it at real data.
import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {readFileSync,readdirSync,mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import pg from 'pg';import ExcelJS from 'exceljs';import {hashPassword} from '../src/security.js';
const url=process.env.TEST_DATABASE_URL,PORT=3999,base=`http://127.0.0.1:${PORT}/api`;
let child,cookies={};
const OUTBOX=mkdtempSync(path.join(tmpdir(),'ft-outbox-'));
async function api(path,{method='GET',body,key,as}={}){const h={'Content-Type':'application/json'};if(key)h['Idempotency-Key']=key;if(as&&cookies[as])h.Cookie=cookies[as];const r=await fetch(base+path,{method,headers:h,body:body?JSON.stringify(body):undefined});const sc=r.headers.get('set-cookie');if(sc&&as)cookies[as]=sc.split(';')[0];return{status:r.status,data:await r.json().catch(()=>({}))}}
const sheet={company:'FASTRACK',material:'SS304',thickness_mm:'1.2',sheet_size:'4x8',location_code:'A0'};
test('API behaviour',{skip:!url&&'TEST_DATABASE_URL not set'},async t=>{
 const pool=new pg.Pool({connectionString:url});
 await pool.query('DROP SCHEMA public CASCADE;CREATE SCHEMA public');
 for(const f of readdirSync(new URL('../../database/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())await pool.query(readFileSync(new URL('../../database/'+f,import.meta.url),'utf8'));
 for(const [u,r] of [['boss','admin'],['op','operator'],['des','designer'],['store','store_manager'],['acc','accountant']])await pool.query('INSERT INTO users(username,display_name,role,password_hash) VALUES($1,$1,$2,$3)',[u,r,hashPassword('TestPassword123!')]);
 child=spawn(process.execPath,['src/server.js'],{env:{...process.env,DATABASE_URL:url,PORT:String(PORT),HOST:'127.0.0.1',MAIL_OUTBOX_DIR:OUTBOX,SMTP_HOST:''},stdio:process.env.TEST_VERBOSE?'inherit':'ignore'});
 t.after(async()=>{child.kill();await pool.end()});
 for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 const login=async(u,p='TestPassword123!')=>api('/auth/login',{method:'POST',body:{username:u,password:p},as:u});
 for(const u of ['boss','op','des','store','acc'])assert.equal((await login(u)).status,200);
 await t.test('validation errors are 4xx, not 500',async()=>{
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:'valid-key-001',body:{...sheet,material:'GOLD',quantity:1}})).status,400);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:'valid-key-002',body:{...sheet,quantity:-3}})).status,400);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'op',key:'valid-key-003',body:{...sheet,quantity:5,opening:true}})).status,403)});
 await t.test('receipt then issue; stock never goes negative',async()=>{
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:'receipt-key-01',body:{...sheet,quantity:3}})).status,200);
  assert.equal((await api('/stock/issue',{method:'POST',as:'boss',key:'issue-key-0001',body:{...sheet,quantity:2,job_number:'J1'}})).status,200);
  assert.equal((await api('/stock/issue',{method:'POST',as:'boss',key:'issue-key-0002',body:{...sheet,quantity:2,job_number:'J2'}})).status,409);
  const s=(await api('/stock',{as:'boss'})).data.items[0];assert.equal(s.available,1);assert.equal(s.issued,2)});
 await t.test('same key + same request replays; same key + different request is rejected',async()=>{
  const a=await api('/stock/receipt',{method:'POST',as:'boss',key:'replay-key-001',body:{...sheet,quantity:1}});
  const b=await api('/stock/receipt',{method:'POST',as:'boss',key:'replay-key-001',body:{...sheet,quantity:1}});
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:'replay-key-001',body:{...sheet,quantity:7}})).status,409);
  assert.equal((await api('/stock',{as:'boss'})).data.items[0].available,2)});
 await t.test('roles: who can do what',async()=>{
  const rec=(as,key)=>api('/stock/receipt',{method:'POST',as,key,body:{...sheet,quantity:1}});
  assert.equal((await rec('store','role-store-01')).status,200);
  assert.equal((await rec('op','role-op-0001')).status,403);
  assert.equal((await rec('des','role-des-0001')).status,403);
  assert.equal((await rec('acc','role-acc-0001')).status,403);
  assert.equal((await api('/stock/issue',{method:'POST',as:'store',key:'role-store-02',body:{...sheet,quantity:1,job_number:'X'}})).status,403);
  assert.equal((await api('/stock',{as:'des'})).status,200);
  assert.equal((await api('/transactions',{as:'des'})).status,403);
  assert.equal((await api('/transactions',{as:'acc'})).status,200);
  assert.equal((await api('/users',{as:'op'})).status,403);
  assert.equal((await api('/auth/me',{as:'store'})).data.user.permissions.includes('stock.receive'),true)});
 await t.test('admin manages users',async()=>{
  const mk=(b)=>api('/users',{method:'POST',as:'boss',body:b});
  assert.equal((await mk({username:'x',display_name:'X',role:'operator',password:'TempPassword123'})).status,400);
  assert.equal((await mk({username:'newguy',display_name:'New Guy',role:'wizard',password:'TempPassword123'})).status,400);
  assert.equal((await mk({username:'newguy',display_name:'New Guy',role:'programmer',password:'short'})).status,400);
  const c=await mk({username:'newguy',display_name:'New Guy',role:'programmer',password:'TempPassword123'});assert.equal(c.status,201);
  assert.equal((await mk({username:'NewGuy',display_name:'Dup',role:'operator',password:'TempPassword123'})).status,409);
  // temp password forces a change before anything else works
  assert.equal((await login('newguy','TempPassword123')).status,200);
  assert.equal((await api('/stock',{as:'newguy'})).status,403);
  assert.equal((await api('/auth/change-password',{method:'POST',as:'newguy',body:{current_password:'nope',new_password:'BrandNewPass1234'}})).status,401);
  assert.equal((await api('/auth/change-password',{method:'POST',as:'newguy',body:{current_password:'TempPassword123',new_password:'BrandNewPass1234'}})).status,200);
  assert.equal((await api('/stock',{as:'newguy'})).status,200);
  // programmer inherits manager rights: may enter opening stock, but not manage users
  assert.equal((await api('/stock/receipt',{method:'POST',as:'newguy',key:'prog-open-001',body:{...sheet,quantity:1,opening:true}})).status,200);
  assert.equal((await api('/users',{as:'newguy'})).status,403);
  // deactivating kills the session
  const id=c.data.user.id;assert.equal((await api('/users/'+id,{method:'PATCH',as:'boss',body:{active:false}})).status,200);
  assert.equal((await api('/stock',{as:'newguy'})).status,401);assert.equal((await login('newguy','BrandNewPass1234')).status,401);
  // cannot lock yourself or the last admin out
  const me=(await api('/auth/me',{as:'boss'})).data.user.id;
  assert.equal((await api('/users/'+me,{method:'PATCH',as:'boss',body:{role:'manager'}})).status,409);
  assert.equal((await api('/users/'+me,{method:'PATCH',as:'boss',body:{active:false}})).status,409);
  assert.equal((await api('/users',{as:'boss'})).data.items.length>=6,true)});
 await t.test('catalog: add, use, retire only when empty, role limits',async()=>{
  const A='/catalog/admin',post=(path,body,as='boss')=>api(A+path,{method:'POST',as,body}),patch=(path,body,as='boss')=>api(A+path,{method:'PATCH',as,body});
  assert.equal((await api(A,{as:'op'})).status,403);assert.equal((await post('/materials',{code:'BRASS'},'store')).status,403);
  assert.equal((await post('/materials',{code:'brass'})).status,200);assert.equal((await post('/materials',{code:'BRASS'})).status,409);assert.equal((await post('/materials',{code:'!'})).status,400);
  assert.equal((await post('/thicknesses',{mm:6})).status,200);assert.equal((await post('/thicknesses',{mm:-1})).status,400);
  assert.equal((await post('/sizes',{code:'4x12',width_mm:1220,length_mm:3660})).status,200);assert.equal((await post('/sizes',{code:'bad',width_mm:5,length_mm:5})).status,400);
  const rk=await post('/racks',{rack:'d',shelves:3});assert.equal(rk.status,200);assert.equal((await post('/racks',{rack:'D',shelves:3})).status,409);
  assert.equal((await post('/racks/D/shelves',{})).data.code,'D3');assert.equal((await post('/sections',{})).data.code,'L6');
  const cat=(await api('/catalog',{as:'op'})).data;assert.ok(cat.materials.includes('BRASS')&&cat.thicknesses.includes('6')&&cat.sizes.includes('4x12')&&cat.locations.some(l=>l.code==='D3')&&cat.locations.some(l=>l.code==='L5'));
  // new items are usable straight away
  const nb={company:'PROMED',material:'BRASS',thickness_mm:'6',sheet_size:'4x12',location_code:'D3',quantity:2};
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'cat-receipt-01',body:nb})).status,200);
  // cannot retire things that hold sheets
  assert.equal((await patch('/materials/BRASS',{active:false})).status,409);assert.equal((await patch('/thicknesses/6',{active:false})).status,409);
  assert.equal((await patch('/sizes/4x12',{active:false})).status,409);assert.equal((await patch('/locations/D3',{active:false})).status,409);
  // empty ones can be retired, then are refused for new stock, and can be restored
  assert.equal((await patch('/locations/D0',{active:false})).status,200);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'cat-receipt-02',body:{...nb,location_code:'D0'}})).status,400);
  assert.equal((await patch('/locations/D0',{active:true})).status,200);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'cat-receipt-03',body:{...nb,location_code:'D0'}})).status,200);
  assert.equal((await patch('/materials/GALVANIZED',{active:false})).status,200);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'cat-receipt-04',body:{...nb,material:'GALVANIZED'}})).status,400);
  const log=(await pool.query("SELECT count(*)::int n FROM audit_log WHERE action LIKE 'CATALOG_%'")).rows[0].n;assert.equal(log,9)});
 await t.test('excel import: template, preview, all-or-nothing commit',async()=>{
  const get=(path,as)=>fetch(base+path,{headers:{Cookie:cookies[as]}});
  const tpl=await get('/import/template','store');assert.equal(tpl.status,200);assert.match(tpl.headers.get('content-type'),/spreadsheetml/);
  const wbT=new ExcelJS.Workbook();await wbT.xlsx.load(Buffer.from(await tpl.arrayBuffer()));assert.equal(wbT.getWorksheet('Stock').getRow(1).getCell(1).value,'Company');
  assert.equal((await get('/import/template','op')).status,403);
  const mk=async rows=>{const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Stock');ws.addRow(['Company','Material','Thickness (mm)','Size','Rack','Quantity','Note']);rows.forEach(r=>ws.addRow(r));return Buffer.from(await wb.xlsx.writeBuffer())};
  const prev=async(buf,as='store')=>{const r=await fetch(base+'/import/preview',{method:'POST',headers:{Cookie:cookies[as],'Content-Type':'application/octet-stream'},body:buf});return{status:r.status,data:await r.json()}};
  const good=['Fastrack','ss316',2,'4 x 8','b3',5,'Delivery 117'],badMat=['PROMED','UNOBTAINIUM',2,'4x8','A0',1],badSize=['PROMED','MS',3,'9x9','A0',1];
  const p=await prev(await mk([good,badMat,badSize]));assert.equal(p.status,200);assert.equal(p.data.valid,1);assert.equal(p.data.invalid,2);
  assert.equal(p.data.rows[0].company,'FASTRACK');assert.equal(p.data.rows[0].sheet_size,'4x8');assert.equal(p.data.rows[0].location_code,'B3');
  assert.equal((await prev(Buffer.from('not an excel file'))).status,400);
  assert.equal((await prev(await mk([]))).status,400);
  const before=(await api('/stock',{as:'boss'})).data.items.reduce((n,b)=>n+b.available,0);
  const bad=await api('/import/commit',{method:'POST',as:'store',key:'imp-commit-001',body:{mode:'receipt',rows:p.data.rows}});assert.equal(bad.status,400);
  assert.equal((await api('/stock',{as:'boss'})).data.items.reduce((n,b)=>n+b.available,0),before);
  const rows=[p.data.rows[0],{...p.data.rows[0],quantity:2,row:3}];
  assert.equal((await api('/import/commit',{method:'POST',as:'store',key:'imp-commit-002',body:{mode:'opening',rows}})).status,403);
  const done=await api('/import/commit',{method:'POST',as:'store',key:'imp-commit-003',body:{mode:'receipt',rows}});assert.equal(done.status,200);assert.equal(done.data.sheets,7);
  assert.equal((await api('/stock',{as:'boss'})).data.items.reduce((n,b)=>n+b.available,0),before+7);
  assert.equal((await api('/import/commit',{method:'POST',as:'boss',key:'imp-commit-004',body:{mode:'opening',rows}})).status,200);
  const n=(await pool.query("SELECT count(*)::int n FROM stock_transactions WHERE note='Delivery 117'")).rows[0].n;assert.equal(n,4)});
 await t.test('sign-in names are name@role; the plain name works when it is unique; a role change renames',async()=>{
  const mk=(b)=>api('/users',{method:'POST',as:'boss',body:b});
  assert.equal((await mk({username:'a@b@c',display_name:'Bad',role:'operator',password:'TempPassword123'})).status,400);
  const s=await mk({username:'siva@operator',display_name:'Siva',role:'operator',password:'TempPassword123'});assert.equal(s.status,201);
  assert.equal((await login('siva@operator','TempPassword123')).status,200);
  assert.equal((await login('SIVA','TempPassword123')).status,200,'plain name, any case');
  // a second Siva with the same password makes the plain name ambiguous: the answer says to type name@role
  assert.equal((await mk({username:'siva@designer',display_name:'Siva K',role:'designer',password:'TempPassword123'})).status,201);
  const amb=await login('siva','TempPassword123');assert.equal(amb.status,409);assert.match(amb.data.error,/name with your role/);
  assert.equal((await login('siva@designer','TempPassword123')).status,200);
  // the role changes, the sign-in name follows
  const id=(await pool.query("SELECT id FROM users WHERE username='siva@operator'")).rows[0].id;
  const ch=await api('/users/'+id,{method:'PATCH',as:'boss',body:{role:'store_manager'}});assert.equal(ch.status,200);assert.equal(ch.data.user.username,'siva@store');
  assert.equal((await login('siva@store','TempPassword123')).status,200);
  // taken name: the change is refused, nothing half-done
  const k=(await pool.query("SELECT id FROM users WHERE username='siva@designer'")).rows[0].id;
  assert.equal((await api('/users/'+k,{method:'PATCH',as:'boss',body:{role:'store_manager'}})).status,409);
  assert.equal((await pool.query("SELECT role FROM users WHERE id=$1",[k])).rows[0].role,'designer');
  await pool.query("UPDATE users SET active=false WHERE username IN ('siva@store','siva@designer')")});
 await t.test('receipt note is saved; backup status is admin only',async()=>{
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'note-receipt-01',body:{...sheet,quantity:1,note:'DN 55'}})).status,200);
  assert.equal((await pool.query("SELECT count(*)::int n FROM stock_transactions WHERE note='DN 55'")).rows[0].n,1);
  assert.equal((await api('/backup/status',{as:'op'})).status,403);const b=await api('/backup/status',{as:'boss'});assert.equal(b.status,200);assert.equal(b.data.count,0)});
 await t.test('jobs: queue order, issue, cut, notices, reopen, permissions',async()=>{
  const J='/jobs',post=(path,body,as='boss',key)=>api(J+path,{method:'POST',as,body,key:key||'jobs-'+Math.random().toString(36).slice(2)}),patch=(path,body,as='boss')=>api(J+path,{method:'PATCH',as,body});
  const dubai=d=>new Date(Date.now()+d*864e5).toLocaleDateString('en-CA',{timeZone:'Asia/Dubai'});
  const desId=(await api('/users',{as:'boss'})).data.items.find(u=>u.username==='des').id;
  assert.equal((await api('/jobs/queue',{as:'acc'})).status,403);assert.equal((await api('/jobs/queue',{as:'des'})).status,200);
  const prog=(no,q=1,extra={})=>({program_no:no,material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:q,priority:'Normal',...extra});
  assert.equal((await post('',{company:'FASTRACK',name:'J',programs:[prog('1')]},'op')).status,403);assert.equal((await post('',{company:'FASTRACK',name:'',programs:[prog('1')]})).status,400);
  assert.equal((await post('',{company:'FASTRACK',name:'X',programs:[prog('1',1,{material:'GOLD'})]})).status,400);assert.equal((await post('',{company:'FASTRACK',name:'X',programs:[prog('1',0)]})).status,400);
  const a=await post('',{company:'FASTRACK',name:'4175-01-00',designer_id:desId,dispatch_date:dubai(5),programs:[prog('09041',2)]});assert.equal(a.status,200);
  const b=await post('',{company:'FASTRACK',name:'CABINETS',dispatch_date:dubai(0),programs:[prog('00002',1,{priority:'Low'})]});assert.equal(b.status,200);
  const c=await post('',{company:'FASTRACK',name:'LATER',dispatch_date:dubai(5),programs:[prog('00003',1,{priority:'High'})]});assert.equal(c.status,200);
  assert.equal((await post('/check',{program_nos:['09041','77777']})).data.duplicates.length,1);
  let q=(await api('/jobs/queue',{as:'op'})).data.items;assert.deepEqual(q.map(x=>x.program_no),['00003','09041','00002'],'the priority the office chose decides, even when it dispatches today');assert.equal(q[2].priority,'Low');
  const pid=no=>q.find(x=>x.program_no===no).id;
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'jobs-stock-001',body:{...sheet,quantity:10}})).status,200);
  assert.equal((await post('/programs/'+pid('09041')+'/issue',{company:'FASTRACK',location_code:'A0',quantity:3},'op')).status,409);
  assert.equal((await post('/programs/'+pid('09041')+'/issue',{company:'FASTRACK',location_code:'A0',quantity:2},'des')).status,403);
  assert.equal((await post('/programs/'+pid('09041')+'/issue',{company:'FASTRACK',location_code:'A0',quantity:2},'op')).status,200);
  assert.equal((await post('/programs/'+pid('09041')+'/issue',{company:'FASTRACK',location_code:'A0',quantity:1},'op')).status,409);
  let r1=await post('/programs/'+pid('09041')+'/cut',{},'op');assert.equal(r1.data.cut_done,1);assert.equal(r1.data.status,'in_progress');assert.equal(r1.data.job_completed,false);
  assert.equal((await api('/notifications',{as:'des'})).data.unread,0);
  r1=await post('/programs/'+pid('09041')+'/cut',{},'op');assert.equal(r1.data.status,'completed');assert.equal(r1.data.job_completed,true);
  const nd=(await api('/notifications',{as:'des'})).data;assert.equal(nd.unread,1);assert.match(nd.items[0].message,/4175-01-00/);assert.equal((await api('/notifications',{as:'boss'})).data.unread>=1,true);assert.equal((await api('/notifications',{as:'op'})).data.unread,0);
  assert.equal((await api('/notifications/read',{method:'POST',as:'des',key:'notif-read-001',body:{}})).status,200);assert.equal((await api('/notifications',{as:'des'})).data.unread,0);
  assert.equal((await post('/programs/'+pid('09041')+'/cut',{},'op')).status,409);
  assert.equal((await post('/programs/'+pid('09041')+'/reopen',{reason:'one more sheet'},'op')).status,403);assert.equal((await post('/programs/'+pid('09041')+'/reopen',{reason:''})).status,400);
  assert.equal((await post('/programs/'+pid('09041')+'/reopen',{reason:'sheet damaged, recut'})).status,200);
  assert.equal((await post('/programs/'+pid('09041')+'/cut',{},'op')).status,409);
  assert.equal((await api('/jobs?state=done',{as:'boss'})).data.items.length,0);
  assert.equal((await patch('/programs/'+pid('00003'),{priority:'Urgent'},'op')).status,403);assert.equal((await patch('/programs/'+pid('00003'),{priority:'Soon'})).status,400);assert.equal((await patch('/programs/'+pid('00003'),{priority:'Urgent'})).status,200);
  assert.equal((await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.program_no==='00003').priority,'Urgent');
  // return puts the sheet back and the program goes back to pending
  const before=(await api('/stock',{as:'boss'})).data.items.find(x=>x.location_code==='A0'&&x.company==='FASTRACK'&&x.material==='SS304'&&x.thickness_mm==='1.2');
  assert.equal((await post('/programs/'+pid('00003')+'/issue',{company:'FASTRACK',location_code:'A0',quantity:1},'op')).status,200);
  assert.equal((await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.program_no==='00003').status,'in_progress');
  assert.equal((await post('/programs/'+pid('00003')+'/return',{quantity:1},'op')).status,200);
  assert.equal((await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.program_no==='00003').status,'pending');
  const after=(await api('/stock',{as:'boss'})).data.items.find(x=>x.id===before.id);assert.equal(after.available,before.available);assert.equal(after.issued,before.issued);
  // cutting confirmed on the older Settle Issues page also advances the program
  const iss=await post('/programs/'+pid('00002')+'/issue',{company:'FASTRACK',location_code:'A0',quantity:1},'op');
  assert.equal((await api('/stock/complete',{method:'POST',as:'op',key:'jobs-settle-001',body:{issue_id:iss.data.issue_id,quantity:1}})).status,200);
  assert.equal((await api('/jobs?state=done',{as:'boss'})).data.items.some(j=>j.name==='CABINETS'),true);
  assert.equal((await pool.query("SELECT count(*)::int n FROM audit_log WHERE action IN ('PRIORITY_CHANGED','PROGRAM_REOPENED','JOB_COMPLETED')")).rows[0].n,4)});
 await t.test('loopholes: operator cannot bypass the queue, caps, dates, cancel, quantity, catalog, audit',async()=>{
  const J='/jobs',post=(path,body,as='boss')=>api(J+path,{method:'POST',as,body,key:'lh-'+Math.random().toString(36).slice(2)}),patch=(path,body,as='boss')=>api(J+path,{method:'PATCH',as,body});
  assert.equal((await api('/stock/issue',{method:'POST',as:'op',key:'lh-op-issue-1',body:{...sheet,quantity:1,job_number:'NOQUEUE'}})).status,403);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:'lh-huge-0001',body:{...sheet,quantity:1e9}})).status,400);
  const prog=(no,q=1)=>({program_no:no,material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:q,priority:'Normal'});
  assert.equal((await post('',{company:'FASTRACK',name:'BADDATE',dispatch_date:'2026-02-31',programs:[prog('1')]})).status,400);
  // Month 13 or day 45 make an Invalid Date, which used to throw and answer 500.
  for(const d of ['2026-13-45','2026-00-10','9999-99-99'])assert.equal((await post('',{company:'FASTRACK',name:'BADDATE',dispatch_date:d,programs:[prog('1')]})).status,400,d);
  const mk=async(name,q=2)=>{assert.equal((await post('',{company:'FASTRACK',name,programs:[prog('P-'+name,q)]})).status,200);return (await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name===name)};
  // cancel: needs a reason and the right role, hides the job from the queue, tells the designer
  const c1=await mk('CANCELME');
  assert.equal((await post('/'+c1.job_id+'/cancel',{reason:'wrong job'},'op')).status,403);assert.equal((await post('/'+c1.job_id+'/cancel',{reason:''})).status,400);
  assert.equal((await post('/'+c1.job_id+'/cancel',{reason:'entered twice'})).status,200);
  assert.equal((await api('/jobs/queue',{as:'op'})).data.items.some(x=>x.job_name==='CANCELME'),false);
  assert.equal((await api('/jobs?state=cancelled',{as:'boss'})).data.items.some(j=>j.name==='CANCELME'),true);
  assert.equal((await post('/programs/'+c1.id+'/issue',{company:'FASTRACK',location_code:'A0',quantity:1},'op')).status,409);
  assert.equal((await post('/'+c1.job_id+'/cancel',{reason:'again please'})).status,409);
  // cannot cancel once sheets are issued; return first, then it works
  const c2=await mk('HASISSUE');assert.equal((await post('/programs/'+c2.id+'/issue',{company:'FASTRACK',location_code:'A0',quantity:1},'op')).status,200);
  assert.equal((await post('/'+c2.job_id+'/cancel',{reason:'changed mind'})).status,409);
  // quantity: cannot go below issued; reducing to what is already cut completes the program and job
  assert.equal((await patch('/programs/'+c2.id,{quantity:0})).status,400);assert.equal((await patch('/programs/'+c2.id,{quantity:1},'op')).status,403);
  assert.equal((await post('/programs/'+c2.id+'/cut',{},'op')).data.cut_done,1);
  assert.equal((await patch('/programs/'+c2.id,{quantity:1})).status,200);
  assert.equal((await api('/jobs?state=done',{as:'boss'})).data.items.some(j=>j.name==='HASISSUE'),true);
  assert.equal((await patch('/programs/'+c2.id,{quantity:5})).status,409);
  // catalog: cannot retire a material that an open program still needs
  const c3=await mk('NEEDSMAT',1);
  assert.equal((await api('/catalog/admin/thicknesses/1.2',{method:'PATCH',as:'boss',body:{active:false}})).status,409);
  // returning through the old Settle page puts the program back to pending
  const iss=await post('/programs/'+c3.id+'/issue',{company:'FASTRACK',location_code:'A0',quantity:1},'op');
  assert.equal((await api('/stock/return',{method:'POST',as:'op',key:'lh-return-0001',body:{issue_id:iss.data.issue_id,quantity:1}})).status,200);
  assert.equal((await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='NEEDSMAT').status,'pending');
  // activity log: visible to Admin, Manager and Owner only
  assert.equal((await api('/audit',{as:'op'})).status,403);assert.equal((await api('/audit',{as:'des'})).status,403);
  const a=await api('/audit?q=cancel',{as:'boss'});assert.equal(a.status,200);assert.equal(a.data.items.some(x=>x.action==='JOB_CANCELLED'&&x.actor),true)});
 await t.test('leftovers: naming, fit, use in a job, cut again, move, scrap',async()=>{
  const L='/leftovers',post=(path,body,as='boss')=>api(L+path,{method:'POST',as,body,key:'lo-'+Math.random().toString(36).slice(2)});
  const reg=(b,as='op')=>post('',{material:'SS304',thickness_mm:1.2,width_mm:600,length_mm:1200,section:'L1',...b},as);
  assert.equal((await reg({},'des')).status,403);assert.equal((await reg({section:'A0'})).status,400);assert.equal((await reg({width_mm:5})).status,400);assert.equal((await reg({material:'GOLD'})).status,400);
  const a=await reg({});assert.equal(a.status,200);assert.match(a.data.name,/^FT-SS1P2-\d+$/);const b=await reg({width_mm:520,length_mm:1150,section:'L2'});assert.notEqual(a.data.name,b.data.name);
  const list=(await api('/leftovers?material=SS304',{as:'acc'})).data.items;assert.equal(list.length>=2,true);assert.equal(list.every(x=>x.status==='available'),true);
  let fit=(await api('/leftovers/fit?width=500&length=1100&material=SS304&thickness=1.2',{as:'des'})).data.items;assert.equal(fit[0].name,b.data.name);assert.equal(fit[0].turned,false);
  fit=(await api('/leftovers/fit?width=1100&length=500&material=SS304&thickness=1.2',{as:'des'})).data.items;assert.equal(fit[0].name,b.data.name);assert.equal(fit[0].turned,true);
  assert.equal((await api('/leftovers/fit?width=700&length=1300&material=SS304',{as:'des'})).data.items.length,0);assert.equal((await api('/leftovers/fit?width=0&length=5',{as:'des'})).status,400);
  // move and correct
  assert.equal((await post('/'+a.data.id+'/move',{section:'L3'},'op')).status,200);assert.equal((await post('/'+a.data.id+'/move',{section:'B2'},'op')).status,400);assert.equal((await post('/'+a.data.id+'/move',{section:'L3'},'des')).status,403);
  assert.equal((await api('/leftovers/'+a.data.id,{method:'PATCH',as:'op',body:{width_mm:610,length_mm:1210}})).status,200);
  assert.equal((await api('/leftovers?q='+a.data.name,{as:'op'})).data.items[0].section,'L3');
  // catalog: a section holding pieces cannot be retired
  assert.equal((await api('/catalog/admin/locations/L3',{method:'PATCH',as:'boss',body:{active:false}})).status,409);
  // use a leftover in a job
  const prog=(no,extra={})=>({program_no:no,material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,priority:'Normal',sheet_source:'LEFTOVER',leftover_ref:a.data.name,...extra});
  const job=(name,p)=>api('/jobs',{method:'POST',as:'boss',key:'lo-job-'+Math.random().toString(36).slice(2),body:{company:'FASTRACK',name,programs:[p]}});
  assert.equal((await job('LO1',prog('L-1',{leftover_ref:'FT-99999'}))).status,400);assert.equal((await job('LO1',prog('L-1',{quantity:2}))).status,400);assert.equal((await job('LO1',prog('L-1',{material:'MS'}))).status,400);
  assert.equal((await job('LO1',prog('L-1'))).status,200);assert.equal((await job('LO2',prog('L-2'))).status,409);
  assert.equal((await api('/leftovers/fit?width=500&length=1000&material=SS304',{as:'des'})).data.items.some(x=>x.name===a.data.name),false);
  let q=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='LO1');assert.equal(q.leftover_name,a.data.name);assert.equal(q.leftover_section,'L3');
  const act=(path,as='op')=>api('/jobs/programs/'+q.id+path,{method:'POST',as,body:{quantity:1},key:'lo-act-'+Math.random().toString(36).slice(2)});
  assert.equal((await act('/cut')).status,409);assert.equal((await act('/issue')).status,200);
  assert.equal((await api('/leftovers?q='+a.data.name,{as:'op'})).data.items[0].status,'issued');
  assert.equal((await act('/return')).status,200);assert.equal((await api('/leftovers?q='+a.data.name,{as:'op'})).data.items[0].status,'reserved');
  assert.equal((await act('/issue')).status,200);
  const cut=await act('/cut');assert.equal(cut.status,200);assert.equal(cut.data.job_completed,true);
  assert.equal((await api('/jobs/programs/'+q.id+'/reopen',{method:'POST',as:'boss',key:'lo-reopen-1',body:{reason:'recut it'}})).status,409);
  const used=(await api('/leftovers?state=closed',{as:'op'})).data.items.find(x=>x.name===a.data.name);assert.equal(used.status,'used');
  // cut again: the new piece gets its own name, linked to the one it came from
  const c=await reg({from_program_id:q.id,width_mm:300,length_mm:500,section:'L1'});assert.equal(c.status,200);assert.notEqual(c.data.name,a.data.name);
  assert.equal((await api('/leftovers?q='+c.data.name,{as:'op'})).data.items[0].parent_name,a.data.name);
  assert.equal((await post('/'+a.data.id+'/move',{section:'L1'},'op')).status,409);
  // a planned leftover ruined at the laser: the program falls back to a full sheet
  assert.equal((await job('LO4',prog('L-4',{leftover_ref:c.data.name}))).status,200);const q4=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='LO4');
  assert.equal((await api('/jobs/programs/'+q4.id+'/cut-done',{method:'POST',as:'op',key:'lo-ruin-1',body:{source:'LEFTOVER',leftover:c.data.name,ruined:true,reason:'warped'}})).status,200);
  assert.deepEqual((await pool.query('SELECT sheet_source,leftover_ref,leftover_id FROM programs WHERE id=$1',[q4.id])).rows[0],{sheet_source:'FULL',leftover_ref:null,leftover_id:null});
  // cancelling a job frees its reserved leftover; scrap needs Manager rights and a reason
  assert.equal((await job('LO3',prog('L-3',{leftover_ref:b.data.name}))).status,200);const q3=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='LO3');
  assert.equal((await post('/'+b.data.id+'/scrap',{reason:'cracked'})).status,409);
  assert.equal((await api('/jobs/'+q3.job_id+'/cancel',{method:'POST',as:'boss',key:'lo-cancel-1',body:{reason:'not needed'}})).status,200);
  assert.equal((await post('/'+b.data.id+'/scrap',{reason:'x'},'op')).status,403);assert.equal((await post('/'+b.data.id+'/scrap',{reason:''})).status,400);assert.equal((await post('/'+b.data.id+'/scrap',{reason:'cracked'})).status,200);
  assert.equal((await api('/leftovers?state=closed',{as:'boss'})).data.items.find(x=>x.name===b.data.name).status,'scrapped');
  assert.equal((await pool.query("SELECT count(*)::int n FROM audit_log WHERE action LIKE 'LEFTOVER_%'")).rows[0].n>=6,true)});
 await t.test('two people with the same first name sign in with just the name',async()=>{
  for(const [u,r,pw] of [['ravi@operator','operator','RaviOperator2026!'],['ravi@store','store_manager','RaviStore2026!!']])await pool.query('INSERT INTO users(username,display_name,role,password_hash) VALUES($1,$1,$2,$3)',[u,r,hashPassword(pw)]);
  const a=await api('/auth/login',{method:'POST',body:{username:'Ravi',password:'RaviStore2026!!'}});assert.equal(a.status,200);assert.equal(a.data.user.username,'ravi@store');
  const b=await api('/auth/login',{method:'POST',body:{username:'ravi',password:'RaviOperator2026!'}});assert.equal(b.status,200);assert.equal(b.data.user.username,'ravi@operator');
  assert.equal((await api('/auth/login',{method:'POST',body:{username:'ravi',password:'wrong-password-1'}})).status,401);
  await pool.query("UPDATE users SET password_hash=$1 WHERE username='ravi@store'",[hashPassword('RaviOperator2026!')]);   // same password: ask for name@role
  const c=await api('/auth/login',{method:'POST',body:{username:'ravi',password:'RaviOperator2026!'}});assert.equal(c.status,409);assert.match(c.data.error,/@/)});
 await t.test('loans, repayments and stock counts',async()=>{
  await pool.query("INSERT INTO users(username,display_name,role,password_hash) VALUES('mgr','mgr','manager',$1)",[hashPassword('TestPassword123!')]);assert.equal((await login('mgr')).status,200);
  const P=(path,as,body,key)=>api('/approvals'+path,{method:'POST',as,body,key});let n=0;const k=()=>'approval-key-'+(++n).toString().padStart(4,'0');
  const loan={lender:'PROMED',borrower:'FASTRACK',material:'MS',thickness_mm:'3',sheet_size:'4x8',quantity:2,reason:'Urgent job'};
  assert.equal((await P('/loans','boss',{...loan,quantity:9999999},k())).status,400);
  assert.equal((await P('/loans','boss',{...loan,lender:'FASTRACK'},k())).status,400);
  assert.equal((await P('/loans','op',loan,k())).status,403);
  assert.equal((await P('/loans','boss',{...loan,reason:''},k())).status,400);
  // PROMED has no MS yet: approving must fail, not go negative
  const L=(await P('/loans','store',loan,k())).data;assert.ok(L.id);
  assert.equal((await P(`/loans/${L.id}/approve`,'boss',{location_code:'A0'},k())).status,409);
  await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'PROMED',material:'MS',thickness_mm:'3',sheet_size:'4x8',location_code:'A0',quantity:3}});
  assert.equal((await P(`/loans/${L.id}/approve`,'store',{location_code:'A0'},k())).status,403);
  assert.equal((await P(`/loans/${L.id}/approve`,'boss',{location_code:'ZZ'},k())).status,400);
  assert.equal((await P(`/loans/${L.id}/approve`,'boss',{location_code:'A0'},k())).status,200);
  assert.equal((await P(`/loans/${L.id}/approve`,'boss',{location_code:'A0'},k())).status,409);
  const bal=async(co)=>(await pool.query("SELECT COALESCE(sum(available),0)::int a FROM stock_balances b JOIN companies c ON c.id=b.company_id WHERE c.code=$1 AND material='MS' AND thickness_mm=3",[co])).rows[0].a;
  assert.equal(await bal('PROMED'),1);assert.equal(await bal('FASTRACK'),2);
  // an admin may approve their own request, flagged
  assert.equal((await pool.query('SELECT self_approved FROM loans WHERE id=$1',[L.id])).rows[0].self_approved,false);
  // repayment: too many is refused, then partial, then the rest
  assert.equal((await P(`/loans/${L.id}/repay`,'store',{quantity:5,location_code:'A0'},k())).status,409);
  assert.equal((await P(`/loans/${L.id}/repay`,'store',{quantity:1,location_code:'A0'},k())).status,200);
  assert.equal((await P(`/loans/${L.id}/repay`,'store',{quantity:1,location_code:'A0'},k())).status,409);
  assert.equal((await P(`/loans/${L.id}/reject-repay`,'boss',{},k())).status,200);
  assert.equal((await P(`/loans/${L.id}/repay`,'store',{quantity:1,location_code:'A0'},k())).status,200);
  assert.equal((await P(`/loans/${L.id}/confirm-repay`,'boss',{},k())).status,200);
  assert.equal(await bal('PROMED'),2);assert.equal(await bal('FASTRACK'),1);
  assert.equal((await P(`/loans/${L.id}/repay`,'store',{quantity:1,location_code:'A0'},k())).status,200);
  assert.equal((await P(`/loans/${L.id}/confirm-repay`,'boss',{},k())).status,200);
  assert.equal((await pool.query('SELECT status FROM loans WHERE id=$1',[L.id])).rows[0].status,'repaid');
  assert.equal(await bal('PROMED'),3);assert.equal(await bal('FASTRACK'),0);
  // reject and cancel
  const L2=(await P('/loans','store',loan,k())).data;assert.equal((await P(`/loans/${L2.id}/reject`,'mgr',{note:'no'},k())).status,200);assert.equal((await P(`/loans/${L2.id}/approve`,'boss',{location_code:'A0'},k())).status,409);
  const L3=(await P('/loans','mgr',loan,k())).data;assert.equal((await P(`/loans/${L3.id}/approve`,'mgr',{location_code:'A0'},k())).status,403,'manager cannot approve own request');
  assert.equal((await P(`/loans/${L3.id}/approve`,'boss',{location_code:'A0'},k())).status,200);
  const L4=(await P('/loans','boss',{...loan,quantity:1},k())).data;assert.equal((await P(`/loans/${L4.id}/approve`,'boss',{location_code:'A0'},k())).status,200);
  assert.equal((await pool.query('SELECT self_approved FROM loans WHERE id=$1',[L4.id])).rows[0].self_approved,true);
  // stock counts
  const b=(await pool.query("SELECT id,available FROM stock_balances WHERE material='MS' AND thickness_mm=3 AND available>0 ORDER BY id LIMIT 1")).rows[0];
  assert.equal((await P('/counts','des',{balance_id:b.id,counted:1},k())).status,403);
  assert.equal((await P('/counts','op',{balance_id:b.id,counted:-1},k())).status,400);
  assert.equal((await P('/counts','op',{balance_id:b.id,counted:b.available+1},k())).status,400,'difference needs a note');
  const m=(await P('/counts','op',{balance_id:b.id,counted:b.available},k())).data;assert.equal(m.matched,true);
  const C=(await P('/counts','op',{balance_id:b.id,counted:b.available-1,note:'one sheet damaged'},k())).data;assert.equal(C.matched,false);
  assert.equal((await P('/counts','store',{balance_id:b.id,counted:0,note:'again'},k())).status,409,'one waiting count per rack');
  assert.equal((await P(`/counts/${C.id}/approve`,'op',{},k())).status,403);
  const q=(await api('/approvals',{as:'mgr'})).data;assert.equal(q.counts.length,1);assert.equal(q.counts[0].diff,-1);
  assert.equal((await api('/approvals',{as:'des'})).status,403);
  // stock moving after the count makes it stale
  await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:q.counts[0].company,material:'MS',thickness_mm:'3',sheet_size:'4x8',location_code:q.counts[0].location_code,quantity:1}});
  assert.equal((await P(`/counts/${C.id}/approve`,'mgr',{},k())).status,409);
  assert.equal((await P(`/counts/${C.id}/reject`,'mgr',{note:'recount'},k())).status,200);
  const b2=(await pool.query('SELECT available FROM stock_balances WHERE id=$1',[b.id])).rows[0].available;
  const C2=(await P('/counts','op',{balance_id:b.id,counted:b2-1,note:'recount'},k())).data;assert.equal((await P(`/counts/${C2.id}/approve`,'mgr',{},k())).status,200);
  assert.equal((await pool.query('SELECT available FROM stock_balances WHERE id=$1',[b.id])).rows[0].available,b2-1);
  assert.equal((await pool.query("SELECT count(*)::int n FROM stock_transactions WHERE action='COUNT_DOWN'")).rows[0].n,1);
  assert.equal((await api('/approvals/summary',{as:'op'})).status,200)});
 await t.test('reports: totals, roles, excel and pdf exports',async()=>{
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Dubai'});
  const d=await api('/reports?period=month&date='+today,{as:'boss'});assert.equal(d.status,200);
  assert.ok(d.data.series.length>=28&&d.data.series.length<=31);
  const direct=(await pool.query("SELECT COALESCE(sum(qty),0)::int n FROM stock_transactions WHERE action='CUT_COMPLETE'")).rows[0].n;
  assert.equal(d.data.totals.cut,direct);assert.ok(d.data.totals.received>0);
  assert.equal((await api('/reports?period=day&date='+today,{as:'boss'})).data.series.length,24);
  assert.equal((await api('/reports?period=year&date='+today,{as:'boss'})).data.series.length>=12,true);
  for(const p of ['3m','6m'])assert.equal((await api(`/reports?period=${p}&date=${today}`,{as:'mgr'})).status,200);
  assert.equal((await api('/reports?period=week',{as:'boss'})).status,400);
  assert.equal((await api('/reports?period=day&date=2026-13-45',{as:'boss'})).status,400);
  assert.equal((await api('/reports?period=day&date='+today,{as:'acc'})).status,200);
  for(const per of ['month','3m','6m','year'])assert.equal((await api(`/reports?period=${per}&date=${today}`,{as:'acc'})).status,200,'accountant sees every report period');
  assert.equal((await api('/approvals/ledger',{as:'acc'})).status,200,'accountant sees the loan ledger');
  assert.equal((await api('/approvals/loans',{as:'acc'})).status,200);
  assert.equal((await api('/approvals/loans',{method:'POST',as:'acc',key:'acc-ro-0001',body:{lender:'FASTRACK',borrower:'PROMED',material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,reason:'x'}})).status,403,'accountant stays read-only');
  for(const u of ['op','des','store'])assert.equal((await api('/reports?period=day',{as:u})).status,403);
  const bin=async(path,as)=>{const r=await fetch(base+path,{headers:{Cookie:cookies[as]}});return{status:r.status,type:r.headers.get('content-type'),buf:Buffer.from(await r.arrayBuffer())}};
  const x=await bin('/reports/export.xlsx?period=month&date='+today,'boss');assert.equal(x.status,200);assert.equal(x.buf.slice(0,2).toString(),'PK');
  const f=await bin('/reports/export.pdf?period=3m&date='+today,'boss');assert.equal(f.status,200);assert.equal(f.buf.slice(0,4).toString(),'%PDF');
  const i=await bin('/reports/inventory.xlsx','acc');assert.equal(i.status,200);assert.equal(i.buf.slice(0,2).toString(),'PK');
  assert.equal((await bin('/reports/export.xlsx?period=year','acc')).status,200,'accountant may export any period');
  assert.equal((await bin('/reports/inventory.xlsx','op')).status,403);
  const {cell}=await import('../src/reports.js');assert.equal(cell('=SUM(A1)'),"'=SUM(A1)");assert.equal(cell('@x'),"'@x");assert.equal(cell('1000-110-11'),'1000-110-11')});
 await t.test('dashboard numbers match the stock, and respect roles',async()=>{
  const d=(await api('/dashboard',{as:'boss'})).data;const a=(await pool.query('SELECT sum(available)::int a,sum(issued)::int i FROM stock_balances')).rows[0];
  assert.equal(d.available,a.a);assert.equal(d.issued,a.i);assert.equal(d.week.length,7);assert.ok(d.approvals&&d.jobs);assert.ok(Array.isArray(d.low_stock));
  // Sheets in and out over the last 7 days match the stock records (corrected receipts left out).
  const f=(await pool.query("SELECT COALESCE(sum(qty) FILTER(WHERE action IN ('RECEIPT','OPENING') AND voided_at IS NULL),0)::int r,COALESCE(sum(qty) FILTER(WHERE action IN ('CUT_COMPLETE','SCRAP')),0)::int u FROM stock_transactions WHERE created_at>now()-interval '6 days'")).rows[0];
  assert.equal(d.received_week,f.r);assert.equal(d.used_week,f.u);assert.ok(d.low_stock.every(x=>Number.isInteger(x.min_qty)||typeof x.min_qty==='number'));
  const o=(await api('/dashboard',{as:'op'})).data;assert.equal(o.approvals,undefined);assert.ok(o.jobs);
  const c=(await api('/dashboard',{as:'acc'})).data;assert.equal(c.jobs,undefined);assert.equal(c.approvals,undefined);
  assert.equal((await api('/dashboard')).status,401)});
 await t.test('programs added together stay in the order they were entered',async()=>{
  const mk=(n)=>({program_no:n,material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,priority:'Normal'});
  const r=await api('/jobs',{method:'POST',as:'boss',key:'order-job-0001',body:{company:'FASTRACK',name:'ORDER-TEST',dispatch_date:'2099-01-01',programs:['O1','O2','O3','O4','O5'].map(mk)}});assert.equal(r.status,200);
  const q=(await api('/jobs/queue',{as:'boss'})).data.items.filter(x=>x.job_name==='ORDER-TEST').map(x=>x.program_no);assert.deepEqual(q,['O1','O2','O3','O4','O5'])});

 // ---- v1.0 hardening
 await t.test('job needs a company; taking the other company\'s rack becomes a loan',async()=>{
  let n=0;const k=()=>'xco-'+(++n).toString().padStart(4,'0');
  const prog=no=>({program_no:no,material:'SS316',thickness_mm:2,sheet_size:'4x8',quantity:1,priority:'Normal'});
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{name:'NOCO',programs:[prog('X0')]}})).status,400,'company is required');
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'ACME',name:'BADCO',programs:[prog('X0')]}})).status,400);
  // stock for both companies on their own racks
  for(const [co,loc] of [['FASTRACK','A1'],['PROMED','B2']])
   assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:co,material:'SS316',thickness_mm:2,sheet_size:'4x8',location_code:loc,quantity:4}})).status,200);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'PROMED',name:'XCO-JOB',programs:[prog('X1')]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='XCO-JOB');
  assert.equal(p.job_company,'PROMED');
  const racks=(await api(`/jobs/programs/${p.id}/sheets`,{as:'op'})).data.items;
  assert.equal(racks.find(r=>r.location_code==='A1').cross_company,true,'Fastrack rack is cross-company for a PROMED job');
  assert.equal(racks.find(r=>r.location_code==='B2').cross_company,false);
  // taking the Fastrack rack without confirming is refused
  const take=(extra,key)=>api(`/jobs/programs/${p.id}/issue`,{method:'POST',as:'op',key,body:{company:'FASTRACK',location_code:'A1',quantity:1,...extra}});
  assert.equal((await take({},k())).status,409,'cross-company take must be confirmed');
  const r=await take({confirm_cross_company:true},k());assert.equal(r.status,200);assert.equal(r.data.cross_company,true);assert.ok(r.data.loan_id);
  const owed=(await api('/approvals/ledger',{as:'boss'})).data;
  const line=owed.lines.find(x=>x.lender==='FASTRACK'&&x.borrower==='PROMED'&&x.material==='SS316');
  assert.equal(line.owed,1);assert.equal(line.any_from_laser,true);
  // partial then full repayment maths
  const loanId=r.data.loan_id;
  assert.equal((await api(`/approvals/loans/${loanId}/repay`,{method:'POST',as:'store',key:k(),body:{quantity:1,location_code:'A1'}})).status,200);
  assert.equal((await api(`/approvals/loans/${loanId}/confirm-repay`,{method:'POST',as:'boss',key:k(),body:{from_location:'B2'}})).status,200);
  assert.equal((await pool.query('SELECT status,repaid_qty FROM loans WHERE id=$1',[loanId])).rows[0].status,'repaid');
  assert.equal((await api('/approvals/ledger',{as:'acc'})).data.lines.filter(x=>x.material==='SS316').length,0,'nothing owed once repaid');
  // same-company take needs no confirmation
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'PROMED',name:'SAMECO',programs:[prog('X2')]}})).status,200);
  const p2=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='SAMECO');
  assert.equal((await api(`/jobs/programs/${p2.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'PROMED',location_code:'B2',quantity:1}})).status,200)});

 await t.test('scrapped mid-cut sheet: stock down, not counted as cut, replacement allowed',async()=>{
  let n=0;const k=()=>'scrap-'+(++n).toString().padStart(4,'0');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C1',quantity:5}})).status,200);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'SCRAP-JOB',programs:[{program_no:'S1',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:2,priority:'Normal'}]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='SCRAP-JOB');
  const bal=async()=>(await pool.query("SELECT available,issued FROM stock_balances WHERE location_code='C1' AND material='MS'")).rows[0];
  const before=await bal();
  assert.equal((await api(`/jobs/programs/${p.id}/scrap`,{method:'POST',as:'op',key:k(),body:{reason:'crash'}})).status,409,'nothing issued yet');
  assert.equal((await api(`/jobs/programs/${p.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'C1',quantity:1}})).status,200);
  assert.equal((await api(`/jobs/programs/${p.id}/scrap`,{method:'POST',as:'op',key:k(),body:{reason:'ab'}})).status,400,'reason required');
  assert.equal((await api(`/jobs/programs/${p.id}/scrap`,{method:'POST',as:'op',key:k(),body:{reason:'head crashed into the sheet'}})).status,200);
  const after=await bal();
  assert.equal(after.available,before.available-1,'scrapped sheet leaves stock');
  assert.equal(after.issued,before.issued,'nothing left hanging as issued');
  const prog=(await pool.query('SELECT cut_done,quantity,status FROM programs WHERE id=$1',[p.id])).rows[0];
  assert.equal(prog.cut_done,0,'a scrapped sheet is not a cut');
  const tx=(await pool.query("SELECT action,qty,note FROM stock_transactions WHERE action='SCRAP' ORDER BY id DESC LIMIT 1")).rows[0];
  assert.equal(tx.qty,1);assert.match(tx.note,/head crashed/);
  const rep=await api('/reports?period=day',{as:'boss'});assert.ok(rep.data.totals.scrapped>=1,'reports count scrap separately');
  assert.equal(rep.data.scrapJobs.some(x=>x.job_number==='SCRAP-JOB'),true);
  // a replacement sheet can be issued and cut normally
  assert.equal((await api(`/jobs/programs/${p.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'C1',quantity:1}})).status,200);
  const c1=await api(`/jobs/programs/${p.id}/cut`,{method:'POST',as:'op',key:k(),body:{}});assert.equal(c1.data.cut_done,1)});

 await t.test('a 3-sheet program is issued and cut one sheet at a time',async()=>{
  let n=0;const k=()=>'inc-'+(++n).toString().padStart(4,'0');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C2',quantity:5}})).status,200);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'INC-JOB',programs:[{program_no:'I1',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:3,priority:'Normal'}]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='INC-JOB');
  for(let i=1;i<=3;i++){
   assert.equal((await api(`/jobs/programs/${p.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'C2',quantity:1}})).status,200);
   const c=await api(`/jobs/programs/${p.id}/cut`,{method:'POST',as:'op',key:k(),body:{}});
   assert.equal(c.data.cut_done,i,`sheet ${i} of 3`);assert.equal(c.data.quantity,3);
   assert.equal(c.data.status,i===3?'completed':'in_progress')}
  assert.equal((await api(`/jobs/programs/${p.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'C2',quantity:1}})).status,409,'no fourth sheet')});

 await t.test('leftovers: FT numbers never repeat, reserved pieces are locked, fit keeps a safety margin',async()=>{
  let n=0;const k=()=>'lov-'+(++n).toString().padStart(4,'0');
  const reg=(b,as='op')=>api('/leftovers',{method:'POST',as,key:k(),body:{material:'SS304',thickness_mm:1.2,width_mm:900,length_mm:1800,section:'L1',...b}});
  const a=(await reg({})).data,b=(await reg({width_mm:905,length_mm:1805})).data;
  const num=x=>Number(x.name.split('-').pop());assert.ok(num(b)>num(a),'numbers only go up');
  // scrapping a piece must not free its number for reuse
  assert.equal((await api(`/leftovers/${a.id}/scrap`,{method:'POST',as:'boss',key:k(),body:{reason:'rusted through'}})).status,200);
  const c=(await reg({})).data;assert.ok(num(c)>num(b),'a scrapped name is never given again');
  assert.notEqual(c.name,a.name);
  // safety margin: a part 895 x 1795 does not fit a 900 x 1800 piece once 10 mm is allowed
  const fitUrl=(w,l,extra='')=>`/leftovers/fit?width=${w}&length=${l}&material=SS304&thickness=1.2${extra}`;
  const tight=await api(fitUrl(895,1795),{as:'des'});
  assert.equal(tight.data.margin_mm,10);
  assert.equal(tight.data.items.some(x=>x.name===c.name),false,'margin keeps the too-tight piece out');
  assert.equal((await api(fitUrl(895,1795,'&margin=0'),{as:'des'})).data.items.some(x=>x.name===c.name),true,'no margin, it fits');
  assert.equal((await api('/settings',{method:'PATCH',as:'boss',body:{fit_margin_mm:0}})).status,200);
  assert.equal((await api(fitUrl(895,1795),{as:'des'})).data.margin_mm,0,'margin is configurable');
  assert.equal((await api('/settings',{method:'PATCH',as:'boss',body:{fit_margin_mm:10}})).status,200);
  assert.equal((await api('/settings',{method:'PATCH',as:'op',body:{fit_margin_mm:5}})).status,403);
  // reserved pieces are locked to their job
  const useIt=(name,as,extra={})=>api('/jobs',{method:'POST',as,key:k(),body:{company:'FASTRACK',name:'LOCK-'+k(),programs:[{program_no:'R1',material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,priority:'Normal',sheet_source:'LEFTOVER',leftover_ref:name}],...extra}});
  assert.equal((await useIt(c.name,'boss')).status,200);
  assert.equal((await useIt(c.name,'boss')).status,409,'reserved piece cannot be taken twice');
  assert.equal((await useIt(c.name,'boss',{override_reserved:true})).status,200,'a manager may override, and it is logged');
  const log=(await api('/audit?q='+c.name,{as:'boss'})).data.items;
  assert.equal(log.some(x=>x.action==='LEFTOVER_RESERVATION_OVERRIDDEN'&&x.target===c.name),true,'the override is written to the activity log')});

 await t.test('low-stock levels can be set per material',async()=>{
  let n=0;const k=()=>'low-'+(++n).toString().padStart(4,'0');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'PROMED',material:'SS316',thickness_mm:2,sheet_size:'4x10',location_code:'C3',quantity:6}})).status,200);
  const lowNow=()=>api('/dashboard',{as:'boss'}).then(d=>d.data.low_stock.some(x=>x.material==='SS316'&&x.sheet_size==='4x10'));
  assert.equal(await lowNow(),false,'6 sheets is not low by default');
  assert.equal((await api('/settings/low-stock',{method:'PUT',as:'boss',body:{material:'SS316',thickness_mm:2,sheet_size:'4x10',min_qty:8}})).status,200);
  assert.equal(await lowNow(),true,'now low against its own level of 8');
  assert.equal((await api('/settings/low-stock',{method:'PUT',as:'boss',body:{material:'SS316',thickness_mm:2,sheet_size:'4x10',min_qty:-1}})).status,400);
  assert.equal((await api('/settings/low-stock',{method:'PUT',as:'op',body:{material:'SS316',thickness_mm:2,sheet_size:'4x10',min_qty:3}})).status,403);
  assert.equal((await api('/settings/low-stock',{method:'PUT',as:'boss',body:{material:'SS316',thickness_mm:2,sheet_size:'4x10',min_qty:null}})).status,200);
  assert.equal(await lowNow(),false,'back to the default level')});

 await t.test('a receipt into the wrong rack can be voided, never below zero',async()=>{
  let n=0;const k=()=>'void-'+(++n).toString().padStart(4,'0');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C4',quantity:3,note:'wrong rack'}})).status,200);
  const tx=(await pool.query("SELECT t.id,t.balance_id FROM stock_transactions t JOIN stock_balances b ON b.id=t.balance_id WHERE b.location_code='C4' AND t.action='RECEIPT' ORDER BY t.id DESC LIMIT 1")).rows[0];
  const avail=async()=>(await pool.query('SELECT available FROM stock_balances WHERE id=$1',[tx.balance_id])).rows[0].available;
  assert.equal(await avail(),3);
  assert.equal((await api(`/stock/receipt/${tx.id}/void`,{method:'POST',as:'op',key:k(),body:{reason:'wrong rack'}})).status,403);
  assert.equal((await api(`/stock/receipt/${tx.id}/void`,{method:'POST',as:'store',key:k(),body:{reason:'x'}})).status,400,'reason required');
  assert.equal((await api(`/stock/receipt/${tx.id}/void`,{method:'POST',as:'store',key:k(),body:{reason:'booked into C4, sheets are on C5'}})).status,200);
  assert.equal(await avail(),0);
  assert.equal((await api(`/stock/receipt/${tx.id}/void`,{method:'POST',as:'store',key:k(),body:{reason:'again'}})).status,409,'cannot void twice');
  // a receipt whose sheets have already gone cannot be voided into negative stock
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C5',quantity:2}})).status,200);
  const tx2=(await pool.query("SELECT t.id FROM stock_transactions t JOIN stock_balances b ON b.id=t.balance_id WHERE b.location_code='C5' AND t.action='RECEIPT' ORDER BY t.id DESC LIMIT 1")).rows[0];
  assert.equal((await api('/stock/issue',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C5',quantity:2,job_number:'TAKEN'}})).status,200);
  assert.equal((await api(`/stock/receipt/${tx2.id}/void`,{method:'POST',as:'store',key:k(),body:{reason:'too late'}})).status,409);
  assert.equal((await pool.query("SELECT available FROM stock_balances WHERE location_code='C5'")).rows[0].available,0,'never negative')});

 await t.test('a stock count taken before the stock moved is rejected',async()=>{
  let n=0;const k=()=>'stale-'+(++n).toString().padStart(4,'0');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C6',quantity:5}})).status,200);
  const b=(await pool.query("SELECT id,available FROM stock_balances WHERE location_code='C6'")).rows[0];
  const C=(await api('/approvals/counts',{method:'POST',as:'op',key:k(),body:{balance_id:b.id,counted:b.available-1,note:'one missing'}})).data;
  assert.equal(C.matched,false);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C6',quantity:2}})).status,200);
  const r=await api(`/approvals/counts/${C.id}/approve`,{method:'POST',as:'boss',key:k(),body:{}});
  assert.equal(r.status,409);assert.match(r.data.error,/moved since/);
  assert.equal((await pool.query('SELECT available FROM stock_balances WHERE id=$1',[b.id])).rows[0].available,7,'stock untouched by the stale count')});


 await t.test('returning a borrowed sheet untouched also clears the debt',async()=>{
  let n=0;const k=()=>'ret-'+(++n).toString().padStart(4,'0');
  const prog=no=>({program_no:no,material:'SS316',thickness_mm:2,sheet_size:'4x10',quantity:2,priority:'Normal'});
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'SS316',thickness_mm:2,sheet_size:'4x10',location_code:'A5',quantity:6}})).status,200);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'PROMED',name:'RET-JOB',programs:[prog('R9')]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='RET-JOB');
  const owed=async()=>{const d=(await api('/approvals/ledger',{as:'boss'})).data;
   const l=d.lines.find(x=>x.lender==='FASTRACK'&&x.borrower==='PROMED'&&x.material==='SS316'&&x.sheet_size==='4x10');return l?l.owed:0};
  const before=await owed();
  const take=()=>api(`/jobs/programs/${p.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'A5',quantity:1,confirm_cross_company:true}});
  assert.equal((await take()).status,200);
  assert.equal(await owed(),before+1,'taking the other company\'s sheet creates the debt');
  // giving the untouched sheet straight back must cancel it, not leave a debt behind
  assert.equal((await api(`/jobs/programs/${p.id}/return`,{method:'POST',as:'op',key:k(),body:{quantity:1}})).status,200);
  assert.equal(await owed(),before,'returning it untouched clears the debt');
  // and doing it repeatedly must not pile up debt that was never owed
  for(let i=0;i<3;i++){
   assert.equal((await take()).status,200);
   assert.equal((await api(`/jobs/programs/${p.id}/return`,{method:'POST',as:'op',key:k(),body:{quantity:1}})).status,200);
  }
  assert.equal(await owed(),before,'issue and return in a loop owes nothing');
  // the store's own Return button (/stock/return) must clear the debt the same way
  assert.equal((await take()).status,200);
  const iss=(await pool.query('SELECT id FROM stock_issues WHERE program_id=$1 AND quantity-returned-consumed>0 ORDER BY created_at DESC LIMIT 1',[p.id])).rows[0].id;
  assert.equal((await api('/stock/return',{method:'POST',as:'boss',key:k(),body:{issue_id:iss,quantity:1}})).status,200);
  assert.equal(await owed(),before,'a store return clears the debt too');
  // a sheet actually cut stays owed, and a scrapped one too
  assert.equal((await take()).status,200);
  assert.equal((await api(`/jobs/programs/${p.id}/cut`,{method:'POST',as:'op',key:k(),body:{}})).status,200);
  assert.equal(await owed(),before+1,'a sheet that was cut is still owed');
  assert.equal((await take()).status,200);
  assert.equal((await api(`/jobs/programs/${p.id}/scrap`,{method:'POST',as:'op',key:k(),body:{reason:'ruined the borrowed sheet'}})).status,200);
  assert.equal(await owed(),before+2,'a borrowed sheet ruined at the laser is still owed');
  const log=(await api('/audit?q=LOAN',{as:'boss'})).data.items;
  assert.equal(log.some(x=>x.action==='LOAN_FROM_LASER'&&x.detail&&x.detail.self_approved===true),true,'the laser loan shows in the self-approved filter')});

 await t.test('taking a reserved leftover leaves the other program able to carry on',async()=>{
  let n=0;const k=()=>'ovr-'+(++n).toString().padStart(4,'0');
  const piece=(await api('/leftovers',{method:'POST',as:'op',key:k(),body:{material:'SS304',thickness_mm:1.2,width_mm:1100,length_mm:1900,section:'L2'}})).data;
  const useIt=(name,extra={})=>api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'OVR-'+k(),programs:[{program_no:'V1',material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,priority:'Normal',sheet_source:'LEFTOVER',leftover_ref:name}],...extra}});
  assert.equal((await useIt(piece.name)).status,200);
  const victim=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.leftover_name===piece.name);
  assert.equal((await useIt(piece.name,{override_reserved:true})).status,200);
  const after=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.id===victim.id);
  assert.ok(after,'the program it was taken from is still in the queue');
  assert.equal(after.sheet_source,'FULL','it falls back to a full sheet instead of being stuck');
  assert.equal(after.leftover_name,null);
  // it must still be workable: a full sheet can be issued and cut
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'SS304',thickness_mm:1.2,sheet_size:'4x8',location_code:'A6',quantity:2}})).status,200);
  assert.equal((await api(`/jobs/programs/${after.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'A6',quantity:1}})).status,200,'the program can be worked again');
  assert.equal((await api(`/jobs/programs/${after.id}/cut`,{method:'POST',as:'op',key:k(),body:{}})).data.status,'completed')});

 await t.test('a corrected receipt is not counted as sheets received',async()=>{
  let n=0;const k=()=>'rep-'+(++n).toString().padStart(4,'0');
  const received=async()=>(await api('/reports?period=day',{as:'boss'})).data.totals.received;
  const before=await received();
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'C7',quantity:3,note:'wrong rack'}})).status,200);
  assert.equal(await received(),before+3);
  const tx=(await pool.query("SELECT t.id FROM stock_transactions t JOIN stock_balances b ON b.id=t.balance_id WHERE b.location_code='C7' AND t.action='RECEIPT' ORDER BY t.id DESC LIMIT 1")).rows[0];
  assert.equal((await api(`/stock/receipt/${tx.id}/void`,{method:'POST',as:'store',key:k(),body:{reason:'booked into the wrong rack'}})).status,200);
  assert.equal(await received(),before,'a voided receipt stops counting as received')});

 await t.test('one step at the laser: stock goes down only when the cut is confirmed',async()=>{
  let n=0;const k=()=>'one-'+(++n).toString().padStart(4,'0');
  const bal=async rack=>(await pool.query("SELECT available,issued FROM stock_balances b JOIN companies c ON c.id=b.company_id WHERE c.code='FASTRACK' AND material='MS' AND thickness_mm=3 AND sheet_size='4x8' AND location_code=$1",[rack])).rows[0]||{available:0,issued:0};
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'B6',quantity:3}})).status,200);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'ONE-STEP',programs:[{program_no:'S1',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:2,priority:'Normal'}]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='ONE-STEP');
  assert.deepEqual(await bal('B6'),{available:3,issued:0},'adding a job takes nothing from stock');
  const opts=(await api(`/jobs/programs/${p.id}/sheets`,{as:'op'})).data;
  assert.ok(opts.items.some(x=>x.location_code==='B6'));assert.ok(Array.isArray(opts.leftovers));
  const done=(body,key=k(),as='op')=>api(`/jobs/programs/${p.id}/cut-done`,{method:'POST',as,key,body});
  assert.equal((await done({source:'FULL',company:'FASTRACK',location_code:'B6'},k(),'des')).status,403,'a designer cannot confirm cuts');
  const key1=k();let r=await done({source:'FULL',company:'FASTRACK',location_code:'B6'},key1);
  assert.equal(r.status,200);assert.equal(r.data.cut_done,1);assert.deepEqual(await bal('B6'),{available:2,issued:0});
  r=await done({source:'FULL',company:'FASTRACK',location_code:'B6'},key1);
  assert.equal(r.data.cut_done,1,'a repeated tap is answered once');assert.deepEqual(await bal('B6'),{available:2,issued:0});
  assert.equal((await done({source:'FULL',company:'FASTRACK',location_code:'B6',ruined:true})).status,400,'a ruined sheet needs a reason');
  r=await done({source:'FULL',company:'FASTRACK',location_code:'B6',ruined:true,reason:'head crashed'});
  assert.equal(r.status,200);assert.equal(r.data.cut_done,1,'a ruined sheet is not counted as cut');assert.deepEqual(await bal('B6'),{available:1,issued:0});
  const sc=(await pool.query("SELECT count(*)::int AS n FROM stock_transactions t JOIN stock_issues i ON i.id=t.issue_id WHERE i.program_id=$1 AND t.action='SCRAP'",[p.id])).rows[0].n;assert.equal(sc,1,'recorded separately as scrap');
  r=await done({source:'FULL',company:'FASTRACK',location_code:'B6'});
  assert.equal(r.data.status,'completed');assert.equal(r.data.job_completed,true);assert.deepEqual(await bal('B6'),{available:0,issued:0});
  assert.equal((await done({source:'FULL',company:'FASTRACK',location_code:'B6'})).status,409,'no cut after the program is finished');
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'ONE-EMPTY',programs:[{program_no:'S2',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:1,priority:'Normal'}]}})).status,200);
  const e=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='ONE-EMPTY');
  assert.equal((await api(`/jobs/programs/${e.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'FULL',company:'FASTRACK',location_code:'B6'}})).status,409,'an empty rack is refused');
  assert.deepEqual(await bal('B6'),{available:0,issued:0},'and stock never goes below zero')});

 await t.test('one step with a leftover; kept pieces stay locked; other company is a loan; old issued sheets still finish',async()=>{
  let n=0;const k=()=>'onl-'+(++n).toString().padStart(4,'0');
  const piece=async(material='MS',thickness_mm=3)=>(await api('/leftovers',{method:'POST',as:'op',key:k(),body:{material,thickness_mm,width_mm:600,length_mm:900,section:'L1'}})).data.name;
  const job=async(name,prog,company='FASTRACK')=>{assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company,name,programs:[{program_no:'L1',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:1,priority:'Normal',...prog}]}})).status,200);return(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name===name)};
  const done=(p,body)=>api(`/jobs/programs/${p.id}/cut-done`,{method:'POST',as:'op',key:k(),body});
  const a=await piece(),odd=await piece('SS304',1.2);
  const j1=await job('ONL-A',{});
  const opts=(await api(`/jobs/programs/${j1.id}/sheets`,{as:'op'})).data.leftovers.map(x=>x.name);assert.ok(opts.includes(a),'matching leftovers are offered');assert.ok(!opts.includes(odd));
  assert.equal((await done(j1,{source:'LEFTOVER',leftover:odd})).status,409,'wrong material is refused');
  let r=await done(j1,{source:'LEFTOVER',leftover:a.toLowerCase()});assert.equal(r.status,200);assert.equal(r.data.status,'completed');
  assert.equal((await pool.query('SELECT status FROM leftovers WHERE name=$1',[a])).rows[0].status,'used');
  const kept=await piece();const owner=await job('ONL-KEEP',{sheet_source:'LEFTOVER',leftover_ref:kept});const other=await job('ONL-OTHER',{});
  assert.equal((await done(other,{source:'LEFTOVER',leftover:kept})).status,409,'a piece kept for another job is locked');
  assert.equal((await done(owner,{source:'LEFTOVER',leftover:kept})).status,200,'its own job can use it');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'B7',quantity:2}})).status,200);
  const pj=await job('ONL-PROMED',{},'PROMED');
  assert.equal((await done(pj,{source:'FULL',company:'FASTRACK',location_code:'B7'})).status,409,'the other company\'s rack needs confirming');
  r=await done(pj,{source:'FULL',company:'FASTRACK',location_code:'B7',confirm_cross_company:true});
  assert.equal(r.status,200);assert.equal(r.data.cross_company,true);assert.ok(r.data.loan_id);
  const loan=(await pool.query('SELECT status,qty,from_laser FROM loans WHERE id=$1',[r.data.loan_id])).rows[0];assert.deepEqual(loan,{status:'open',qty:1,from_laser:true});
  const legacy=await job('ONL-LEGACY',{});
  assert.equal((await api(`/jobs/programs/${legacy.id}/issue`,{method:'POST',as:'op',key:k(),body:{company:'FASTRACK',location_code:'B7',quantity:1}})).status,200);
  r=await done(legacy,{});assert.equal(r.status,200,'a sheet handed out the old way is finished by Cut done');assert.equal(r.data.status,'completed');
  const b7=(await pool.query("SELECT available,issued FROM stock_balances WHERE location_code='B7' AND material='MS'")).rows[0];assert.deepEqual(b7,{available:0,issued:0})});

 await t.test('the laser reports a problem; only the office solves it or changes the order',async()=>{
  let n=0;const k=()=>'prb-'+(++n).toString().padStart(4,'0');
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'PRB-JOB',programs:[{program_no:'P1',material:'SS316',thickness_mm:2,sheet_size:'5x10',quantity:1,priority:'Normal'}]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='PRB-JOB');
  assert.equal(typeof p.in_stock,'number','each queue line says how many sheets are in stock');assert.equal(p.problem,null);
  const report=(body,as='op')=>api(`/jobs/programs/${p.id}/problem`,{method:'POST',as,key:k(),body});
  assert.equal((await report({kind:'nonsense'})).status,400);
  assert.equal((await report({kind:'other'})).status,400,'"other" needs a few words');
  assert.equal((await report({kind:'no_sheet'},'des')).status,403,'a designer cannot report from the laser');
  const before=(await pool.query("SELECT count(*)::int AS n FROM notifications WHERE message LIKE 'Laser stopped:%'")).rows[0].n;
  assert.equal((await report({kind:'no_sheet',note:'rack C3 is empty'})).status,200);
  assert.equal((await report({kind:'machine'})).status,409,'one open problem per program');
  const after=(await pool.query("SELECT count(*)::int AS n FROM notifications WHERE message LIKE 'Laser stopped:%'")).rows[0].n;
  assert.ok(after>before,'the office is told');
  // The notice links to the problem, so "View" in the bell can open it in full.
  const bossNote=(await api('/notifications',{as:'boss'})).data.items.find(x=>/^Laser stopped: Sheet not in the rack/.test(x.message));
  assert.ok(bossNote&&bossNote.problem_id,'the notice carries the problem it is about');assert.match(bossNote.message,/rack C3 is empty/,'the notice says what the problem is');
  let v=await api(`/jobs/problems/${bossNote.problem_id}`,{as:'boss'});assert.equal(v.status,200);
  assert.equal(v.data.label,'Sheet not in the rack');assert.equal(v.data.note,'rack C3 is empty');assert.equal(v.data.reported_by,'op');assert.equal(v.data.job_name,'PRB-JOB');assert.equal(v.data.program_no,'P1');assert.equal(v.data.solved_at,null);
  assert.equal((await api(`/jobs/problems/${bossNote.problem_id}`,{as:'op'})).status,200,'the operator can open his own report');
  assert.equal((await api(`/jobs/problems/${bossNote.problem_id}`,{as:'des'})).status,403,'a designer cannot open laser problems');
  assert.equal((await api('/jobs/problems/99999999',{as:'boss'})).status,404);assert.equal((await api('/jobs/problems/abc',{as:'boss'})).status,400);
  assert.equal((await api(`/notifications/${bossNote.id}/read`,{method:'POST',as:'boss',body:{}})).status,200);
  assert.ok((await api('/notifications',{as:'boss'})).data.items.find(x=>x.id===bossNote.id).read_at,'View marks that one notice read');
  assert.equal((await api(`/notifications/${bossNote.id}/read`,{method:'POST',as:'op',body:{}})).status,200);
  assert.ok((await api('/notifications',{as:'boss'})).data.items.find(x=>x.id===bossNote.id).read_at,'someone else cannot touch my notices (no error, no change)');
  const q=(await api('/jobs/queue',{as:'boss'})).data.items.find(x=>x.id===p.id);
  assert.equal(q.problem.kind,'no_sheet');assert.equal(q.problem.note,'rack C3 is empty');
  const list=(await api('/jobs/problems',{as:'boss'})).data.items;const mine=list.find(x=>x.program_id===p.id);assert.ok(mine);assert.equal(mine.label,'Sheet not in the rack');
  assert.equal((await api(`/jobs/programs/${p.id}`,{method:'PATCH',as:'op',key:k(),body:{priority:'Urgent'}})).status,403,'the operator cannot change the order');
  assert.equal((await api(`/jobs/problems/${mine.id}/solve`,{method:'POST',as:'op',key:k(),body:{}})).status,403,'the operator cannot mark it solved');
  assert.equal((await api(`/jobs/problems/${mine.id}/solve`,{method:'POST',as:'boss',key:k(),body:{note:'moved sheets to C3'}})).status,200);
  assert.equal((await api(`/jobs/problems/${mine.id}/solve`,{method:'POST',as:'boss',key:k(),body:{}})).status,409);
  assert.equal((await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.id===p.id).problem,null,'solved problems leave the queue');
  v=await api(`/jobs/problems/${mine.id}`,{as:'op'});assert.equal(v.data.solved_by,'boss');assert.equal(v.data.solution,'moved sheets to C3');assert.ok(v.data.solved_at,'View shows it is solved, by whom and how');
  assert.equal((await api('/notifications',{as:'op'})).data.items.find(x=>/^Solved:/.test(x.message)).problem_id,mine.id,'the "Solved" notice links to the problem too');
  assert.equal((await report({kind:'machine'})).status,200,'a new problem can be reported after the first is solved');
  // The owner does not see problems from the laser, neither the list nor on the queue line.
  await pool.query("INSERT INTO users(username,display_name,role,password_hash) VALUES('own','own','owner',$1) ON CONFLICT DO NOTHING",[hashPassword('TestPassword123!')]);assert.equal((await login('own')).status,200);
  assert.equal((await api('/jobs/problems',{as:'own'})).status,403,'owner cannot list problems');
  assert.equal((await api('/jobs/queue',{as:'own'})).data.items.find(x=>x.id===p.id).problem,null,'owner sees no problem on the queue');
  assert.ok((await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.id===p.id).problem,'the operator still sees his own report')});

 await t.test('Job Done: a designer finds his own jobs, cut or not',async()=>{
  let n=0;const k=()=>'jdn-'+(++n).toString().padStart(4,'0');
  const des=(await pool.query("SELECT id FROM users WHERE username='des'")).rows[0].id;
  const mk=(name,designer_id)=>api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name,designer_id,programs:[{program_no:'D1',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:1}]}});
  const a=await mk('JDN-MINE',des),b=await mk('JDN-OTHER',null);assert.equal(a.status,200);assert.equal(b.status,200);
  let open=(await api('/jobs?state=open&mine=1',{as:'des'})).data.items.map(j=>j.name);
  assert.ok(open.includes('JDN-MINE'),'his job is listed');assert.ok(!open.includes('JDN-OTHER'),'someone else\'s job is not');
  assert.ok((await api('/jobs?state=open',{as:'des'})).data.items.some(j=>j.name==='JDN-OTHER'),'without mine=1 the list is the whole factory, as before');
  let j=await api('/jobs/'+a.data.job_id,{as:'des'});assert.equal(j.status,200);assert.equal(j.data.job.name,'JDN-MINE');assert.equal(j.data.job.closed_at,null);assert.equal(j.data.job.programs[0].cut_done,0);
  assert.equal((await api('/jobs/00000000-0000-0000-0000-000000000000',{as:'des'})).status,404);assert.equal((await api('/jobs/nope',{as:'des'})).status,400);
  assert.equal((await api('/jobs/'+a.data.job_id,{as:'acc'})).status,403,'the accountant does not see jobs');
  await pool.query("INSERT INTO stock_balances(company_id,material,thickness_mm,sheet_size,location_code,available) SELECT id,'MS',3,'4x8','C5',5 FROM companies WHERE code='FASTRACK' ON CONFLICT(company_id,material,thickness_mm,sheet_size,location_code) DO UPDATE SET available=stock_balances.available+5");
  const prog=j.data.job.programs[0];
  assert.equal((await api(`/jobs/programs/${prog.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'FULL',company:'FASTRACK',location_code:'C5'}})).status,200);
  const done=(await api('/jobs?state=done&mine=1',{as:'des'})).data.items;assert.ok(done.some(x=>x.name==='JDN-MINE'&&x.closed_at),'once cut it moves to Job done');
  assert.ok(!(await api('/jobs?state=open&mine=1',{as:'des'})).data.items.some(x=>x.name==='JDN-MINE'));
  const note=(await api('/notifications',{as:'des'})).data.items.find(x=>x.message==='Cutting completed: JDN-MINE');assert.ok(note,'the designer is told');assert.equal(note.job_id,a.data.job_id,'and the notice opens the job');
  j=await api('/jobs/'+a.data.job_id,{as:'des'});assert.ok(j.data.job.closed_at);assert.equal(j.data.job.programs[0].status,'completed')});

 await t.test('only the admin adds and deletes racks; full or used shelves are protected',async()=>{
  let n=0;const k=()=>'rck-'+(++n).toString().padStart(4,'0');
  const A='/catalog/admin';
  await pool.query("INSERT INTO users(username,display_name,role,password_hash) VALUES('rmgr','rmgr','manager',$1) ON CONFLICT DO NOTHING",[hashPassword('TestPassword123!')]);assert.equal((await login('rmgr')).status,200);
  assert.equal((await api(A+'/racks',{method:'POST',as:'rmgr',key:k(),body:{rack:'Z',shelves:3}})).status,403,'a manager cannot add racks');
  assert.equal((await api(A+'/racks',{method:'POST',as:'boss',key:k(),body:{rack:'Z',shelves:3}})).status,200,'the admin can');
  assert.equal((await api(A+'/racks/Z/shelves',{method:'POST',as:'boss',key:k(),body:{}})).data.code,'Z3');
  assert.equal((await api(A+'/locations/Z3',{method:'DELETE',as:'rmgr',key:k()})).status,403,'a manager cannot delete');
  let r=await api(A+'/locations/Z3',{method:'DELETE',as:'boss',key:k()});assert.equal(r.status,200);assert.equal(r.data.deleted,true);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM locations WHERE code='Z3'")).rows[0].n,0,'an unused shelf is gone');
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'Z0',quantity:2}})).status,200);
  r=await api(A+'/locations/Z0',{method:'DELETE',as:'boss',key:k()});assert.equal(r.status,409,'a shelf with sheets on it is refused');
  const bal=(await pool.query("SELECT id FROM stock_balances WHERE location_code='Z0'")).rows[0].id;
  await pool.query('UPDATE stock_balances SET available=0 WHERE id=$1',[bal]);
  r=await api(A+'/locations/Z0',{method:'DELETE',as:'boss',key:k()});assert.equal(r.status,200);assert.equal(r.data.deleted,false,'a shelf with history is hidden, not deleted');
  assert.equal((await pool.query("SELECT active FROM locations WHERE code='Z0'")).rows[0].active,false);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM stock_transactions WHERE balance_id=$1",[bal])).rows[0].n>0,true,'its history stays');
  assert.ok(!(await api('/catalog',{as:'op'})).data.locations.some(x=>x.code==='Z0'),'hidden shelves are not offered any more');
  {const shop=['SS304','SS316','MS','GALVANIZED','ALUMINIUM','WOODEN SHEET'],got=(await api('/catalog',{as:'op'})).data.materials;assert.deepEqual(got.filter(m=>shop.includes(m)),shop.filter(m=>got.includes(m)),'grades in the order the shop uses');assert.equal(got[0],'SS304')}});

 await t.test('field review: the office sets the cutting order; a job that dispatches today keeps its chosen priority',async()=>{
  let n=0;const k=()=>'ord-'+(++n).toString().padStart(4,'0');
  const prog=(no,extra={})=>({program_no:no,material:'SS304',thickness_mm:1.5,sheet_size:'4x8',quantity:1,priority:'Low',...extra});
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'ORD-SINK',programs:[prog('O1'),prog('O2'),prog('O3')]}})).status,200);
  const queue=async()=>(await api('/jobs/queue',{as:'op'})).data.items;
  const mine=async()=>(await queue()).filter(x=>x.job_name==='ORD-SINK').map(x=>x.program_no);
  const id=async no=>(await queue()).find(x=>x.program_no===no&&x.job_name==='ORD-SINK').id;
  const move=async(no,to,as='boss')=>api(`/jobs/programs/${await id(no)}/move`,{method:'POST',as,key:k(),body:{to}});
  assert.deepEqual(await mine(),['O1','O2','O3']);
  assert.equal((await move('O3','up','op')).status,403,'the operator does not reorder the queue');
  assert.equal((await move('O3','up','des')).status,403);
  assert.equal((await move('O3','sideways')).status,400);
  assert.equal((await move('O3','up')).status,200);assert.deepEqual(await mine(),['O1','O3','O2'],'table before sink');
  assert.equal((await move('O1','down')).status,200);assert.deepEqual(await mine(),['O3','O1','O2']);
  const audit=(await pool.query("SELECT count(*)::int AS n FROM audit_log WHERE action='QUEUE_ORDER_CHANGED'")).rows[0].n;assert.ok(audit>=2,'every move is in the activity log');
  let r=await move('O2','top');assert.equal(r.status,200);
  let q=(await queue()).filter(x=>!x.on_hold);assert.equal(q[0].program_no,'O2','Cut this first');assert.equal(q[0].priority,r.data.priority,'it takes the priority of the place it moved to');
  assert.equal((await move('O2','up')).status,409,'already first');
  // a job that dispatches today keeps the priority the office chose and can be moved to the end
  const today=new Date(Date.now()+4*3600e3).toISOString().slice(0,10);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'ORD-TODAY',dispatch_date:today,programs:[prog('T1',{priority:'High'})]}})).status,200);
  const t1=(await queue()).find(x=>x.job_name==='ORD-TODAY');assert.equal(t1.priority,'High');
  let last;for(let i=0;i<60;i++){last=await api(`/jobs/programs/${t1.id}/move`,{method:'POST',as:'boss',key:k(),body:{to:'down'}});if(last.status!==200)break}
  assert.equal(last.status,409);assert.match(last.data.error,/last/i);
  const free=(await queue()).filter(x=>!x.on_hold);assert.equal(free[free.length-1].id,t1.id,'moved to the end');
  // the office can still change a priority directly; that drops the manual place
  const o3=await id('O3');assert.equal((await api(`/jobs/programs/${o3}`,{method:'PATCH',as:'boss',key:k(),body:{priority:'High'}})).status,200);
  assert.equal((await pool.query('SELECT queue_rank FROM programs WHERE id=$1',[o3])).rows[0].queue_rank,null)});

 await t.test('field review: a reported missing sheet or bad program does not block the laser; the office edits and solves it',async()=>{
  let n=0;const k=()=>'hld-'+(++n).toString().padStart(4,'0');
  const prog=(no,extra={})=>({program_no:no,material:'SS304',thickness_mm:1.5,sheet_size:'4x8',quantity:2,priority:'Urgent',...extra});
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'HLD',programs:[prog('H1'),prog('H2')]}})).status,200);
  const queue=async()=>(await api('/jobs/queue',{as:'op'})).data;
  const get=async no=>(await queue()).items.find(x=>x.job_name==='HLD'&&x.program_no===no);
  const h1=(await get('H1')).id,h2=(await get('H2')).id;
  const report=(pid,body)=>api(`/jobs/programs/${pid}/problem`,{method:'POST',as:'op',key:k(),body});
  let r=await report(h1,{kind:'no_sheet',note:'sheet comes in 30 min'});assert.equal(r.status,200);assert.equal(r.data.on_hold,true);
  let d=await queue();const held=d.items.findIndex(x=>x.id===h1);assert.equal(d.items[held].on_hold,true);
  assert.ok(d.items.slice(held).every(x=>x.on_hold),'set-aside programs go to the end, so the next one is cut');
  assert.ok(d.items.findIndex(x=>x.id===h2)<held,'H2 is cut first now');assert.ok(d.counts.on_hold>=1);
  const msg=(await pool.query("SELECT message FROM notifications WHERE message LIKE 'Laser stopped%' ORDER BY created_at DESC LIMIT 1")).rows[0].message;assert.match(msg,/carries on/);
  assert.equal((await api(`/jobs/programs/${h1}/move`,{method:'POST',as:'boss',key:k(),body:{to:'top'}})).status,409,'solve first, then move');
  r=await report(h2,{kind:'machine'});assert.equal(r.data.on_hold,false,'a machine problem stops everything, so nothing is set aside');
  assert.equal((await get('H2')).on_hold,false);
  // editing the program: number, sheet, sheets; and solving the problem in the same save
  const patch=(pid,body,as='boss')=>api(`/jobs/programs/${pid}`,{method:'PATCH',as,key:k(),body});
  assert.equal((await patch(h1,{program_no:'H1-B'},'op')).status,403);
  assert.equal((await patch(h1,{})).status,400);
  assert.equal((await patch(h1,{material:'GOLD'})).status,400);assert.equal((await patch(h1,{thickness_mm:7})).status,400);assert.equal((await patch(h1,{sheet_size:'9x9'})).status,400);
  assert.equal((await patch(h1,{program_no:''})).status,400);
  r=await patch(h1,{program_no:'H1-B',sheet_size:'4x10',quantity:3,solve_problem:true});assert.equal(r.status,200);assert.equal(r.data.problem_solved,true);
  const e=await get('H1-B');assert.equal(e.on_hold,false);assert.equal(e.problem,null);assert.equal(e.sheet_size,'4x10');assert.equal(e.quantity,3);assert.equal(e.sheet_dims,'1220 × 3050');
  const acts=(await pool.query("SELECT action FROM audit_log WHERE target LIKE 'HLD /%'")).rows.map(x=>x.action);
  for(const a of ['PROGRAM_CHANGED','QUANTITY_CHANGED','LASER_PROBLEM_SOLVED'])assert.ok(acts.includes(a),a+' is in the activity log');
  const told=(await pool.query("SELECT count(*)::int AS n FROM notifications n JOIN users u ON u.id=n.user_id WHERE u.username='op' AND n.message LIKE 'Solved:%program was corrected%'")).rows[0].n;assert.equal(told,1,'the operator is told');
  // once a sheet is cut, the sheet of the program can no longer change
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'SS304',thickness_mm:1.5,sheet_size:'4x10',location_code:'B6',quantity:1}})).status,200);
  assert.equal((await api(`/jobs/programs/${h1}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'FULL',company:'FASTRACK',location_code:'B6'}})).status,200);
  assert.equal((await patch(h1,{sheet_size:'4x8'})).status,409);assert.equal((await patch(h1,{program_no:'H1-C'})).status,200,'the number can still be corrected')});

 await t.test('field review: the 4x8 is out, so the laser cuts a bigger sheet and keeps the rest',async()=>{
  let n=0;const k=()=>'big-'+(++n).toString().padStart(4,'0');
  const job=async(name,size)=>{assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name,programs:[{program_no:'B1',material:'SS316',thickness_mm:1,sheet_size:size,quantity:1,priority:'Normal'}]}})).status,200);return(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name===name)};
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'SS316',thickness_mm:1,sheet_size:'5x10',location_code:'B7',quantity:2}})).status,200);
  const p=await job('BIG-48','4x8');assert.equal(p.in_stock,0);assert.equal(p.sheet_dims,'1220 × 2440');
  const opts=(await api(`/jobs/programs/${p.id}/sheets`,{as:'op'})).data;assert.equal(opts.items.length,0);
  const big=opts.other_sizes.find(x=>x.sheet_size==='5x10'&&x.location_code==='B7');assert.ok(big,'the bigger sheet is offered');assert.equal(big.available,2);assert.equal(big.width_mm,1500);
  const done=(pid,body)=>api(`/jobs/programs/${pid}/cut-done`,{method:'POST',as:'op',key:k(),body});
  assert.equal((await done(p.id,{source:'FULL',company:'FASTRACK',location_code:'B7'})).status,409,'without saying so, the planned size is taken');
  assert.equal((await api(`/jobs/programs/${p.id}/problem`,{method:'POST',as:'op',key:k(),body:{kind:'no_sheet'}})).status,200,'reported: no 4x8');
  let r=await done(p.id,{source:'FULL',company:'FASTRACK',location_code:'B7',sheet_size:'5x10',out_of_order:true});assert.equal(r.status,200);assert.equal(r.data.other_size,'5x10');assert.equal(r.data.status,'completed');assert.match(r.data.used,/5x10/);
  const b=(await pool.query("SELECT available FROM stock_balances WHERE material='SS316' AND thickness_mm=1 AND sheet_size='5x10' AND location_code='B7'")).rows[0].available;assert.equal(b,1,'one 5x10 left the rack');
  const acts=(await pool.query("SELECT action FROM audit_log WHERE target='BIG-48 / program B1'")).rows.map(x=>x.action);assert.ok(acts.includes('CUT_ON_OTHER_SIZE'));assert.ok(acts.includes('CUT_OUT_OF_ORDER'));
  const lp=(await pool.query('SELECT solved_at,solution FROM laser_problems WHERE program_id=$1',[p.id])).rows[0];assert.ok(lp.solved_at,'finishing the program closes its problem');assert.match(lp.solution,/finished/);
  // the rest of the bigger sheet goes back as a named leftover
  const lo=await api('/leftovers',{method:'POST',as:'op',key:k(),body:{material:'SS316',thickness_mm:1,width_mm:1500,length_mm:550,section:'L1'}});assert.equal(lo.status,200);assert.match(lo.data.name,/^FT-SS316-1-\d+$/);
  // a smaller or narrower sheet is refused
  const p2=await job('BIG-410','4x10');
  assert.equal((await done(p2.id,{source:'FULL',company:'FASTRACK',location_code:'B7',sheet_size:'4x8'})).status,400);
  assert.equal((await done(p2.id,{source:'FULL',company:'FASTRACK',location_code:'B7',sheet_size:'5x10'})).status,400,'5x10 is 3000 long, shorter than a 4x10');
  assert.equal((await api(`/jobs/programs/${p2.id}/sheets`,{as:'op'})).data.other_sizes.length,0)});

 await t.test('field review: leftovers are named FT, material, thickness, number; no QR needed to find them',async()=>{
  let n=0;const k=()=>'nam-'+(++n).toString().padStart(4,'0');
  const reg=(material,thickness_mm)=>api('/leftovers',{method:'POST',as:'op',key:k(),body:{material,thickness_mm,width_mm:700,length_mm:900,section:'L1'}});
  const a=(await reg('SS304',0.5)).data,b=(await reg('SS304',0.5)).data,m=(await reg('MS',1)).data,al=(await reg('ALUMINIUM',1)).data,g=(await reg('SS304',2.5)).data;
  assert.equal(a.name,'FT-SS05-1');assert.equal(b.name,'FT-SS05-2');assert.equal(m.name,'FT-MS1-1','each material and thickness counts on its own');assert.equal(al.name,'FT-AL1-1');assert.equal(g.name,'FT-SS2P5-1');
  assert.deepEqual([a.material,Number(a.thickness_mm),a.width_mm,a.length_mm,a.section],['SS304',0.5,700,900,'L1'],'everything to write on the piece');
  for(const q of ['ft ss05-2','FTSS05-2','ft_ss05_2'])assert.equal((await api('/leftovers?q='+encodeURIComponent(q),{as:'op'})).data.items[0]?.name,'FT-SS05-2',q+' finds it');
  // the operator types what is written on the piece, however he writes it
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'NAM',programs:[{program_no:'N1',material:'MS',thickness_mm:1,sheet_size:'4x8',quantity:1,priority:'Normal'}]}})).status,200);
  const p=(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name==='NAM');
  const r=await api(`/jobs/programs/${p.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'LEFTOVER',leftover:'ft ms1 1'}});assert.equal(r.status,200);assert.equal(r.data.used,'FT-MS1-1');
  // a planned leftover may be typed the same loose way
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'NAM2',programs:[{program_no:'N2',material:'SS304',thickness_mm:0.5,sheet_size:'4x8',quantity:1,priority:'Normal',sheet_source:'LEFTOVER',leftover_ref:'ftss05-1'}]}})).status,200)});

 await t.test('a whole delivery: every line in one transaction, or nothing',async()=>{
  const bal=async r=>(await pool.query("SELECT COALESCE(sum(available),0)::int AS n FROM stock_balances WHERE location_code=$1",[r])).rows[0].n;
  const b6=await bal('B6'),b7=await bal('B7');
  const lines=[{material:'SS304',thickness_mm:'1.2',sheet_size:'4x8',location_code:'B6',quantity:4},{material:'MS',thickness_mm:'3',sheet_size:'4x8',location_code:'B7',quantity:2}];
  const bad=await api('/stock/receipt',{method:'POST',as:'store',key:'delivery-key-bad',body:{company:'PROMED',note:'DN-77',lines:[...lines,{material:'GOLD',thickness_mm:'1.2',sheet_size:'4x8',location_code:'B6',quantity:1}]}});
  assert.equal(bad.status,400);assert.match(bad.data.error,/^Line 3:/);assert.equal(await bal('B6'),b6,'a bad line saves nothing');
  const ok=await api('/stock/receipt',{method:'POST',as:'store',key:'delivery-key-001',body:{company:'PROMED',note:'DN-77',lines}});
  assert.equal(ok.status,200);assert.equal(ok.data.sheets,6);assert.equal(ok.data.balances.length,2);
  assert.equal(await bal('B6'),b6+4);assert.equal(await bal('B7'),b7+2);
  const again=await api('/stock/receipt',{method:'POST',as:'store',key:'delivery-key-001',body:{company:'PROMED',note:'DN-77',lines}});
  assert.equal(again.status,200);assert.equal(await bal('B6'),b6+4,'a repeated delivery is not counted twice');
  const notes=(await pool.query("SELECT count(*)::int AS n FROM stock_transactions WHERE note='DN-77' AND action='RECEIPT'")).rows[0].n;assert.equal(notes,2);
  assert.equal((await api('/stock/receipt',{method:'POST',as:'store',key:'delivery-key-002',body:{company:'PROMED',lines:[]}})).status,400)});
 await t.test('new features (8 Dec 2026): laser time, ruined photo, labels, reorder list, count plan, weekly email',async()=>{
  let n=0;const k=()=>'feat-'+(++n).toString().padStart(4,'0');
  const raw=async(path,as,opt={})=>{const r=await fetch(base+path,{...opt,headers:{...(opt.headers||{}),Cookie:cookies[as]}});return{status:r.status,type:r.headers.get('content-type'),buf:Buffer.from(await r.arrayBuffer())}};
  const job=async(name,programs,company='FASTRACK')=>{const r=await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company,name,programs}});assert.equal(r.status,200,JSON.stringify(r.data));return(await api('/jobs/queue',{as:'op'})).data.items.filter(x=>x.job_name===name)};
  const prog=(no,extra={})=>({program_no:no,material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,priority:'Normal',...extra});
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{...sheet,location_code:'A2',quantity:8}})).status,200);
  const ago=(id,s)=>pool.query(`UPDATE programs SET cut_started_at=now()-interval '${s} seconds' WHERE id=$1`,[id]);
  const timing=async id=>(await pool.query('SELECT cut_seconds,cut_started_at FROM programs WHERE id=$1',[id])).rows[0];
  // planned minutes are checked
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'LT-BAD',programs:[prog('LT0',{planned_minutes:0})]}})).status,400);
  assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name:'LT-BAD',programs:[prog('LT0',{planned_minutes:2000})]}})).status,400);
  // ---- laser time: Start, two Cut done, the clock adds up and stops when the program is finished
  const [lt]=await job('LT-1',[prog('LT1',{quantity:2,planned_minutes:2.5})]);assert.equal(lt.planned_minutes,'2.5');
  assert.equal((await api(`/jobs/programs/${lt.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'go'}})).status,400);
  const st=await api(`/jobs/programs/${lt.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'start'}});assert.equal(st.status,200);assert.ok(st.data.cut_started_at);
  await ago(lt.id,90);
  const cut=b=>api(`/jobs/programs/${lt.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'FULL',company:'FASTRACK',location_code:'A2',...b}});
  assert.equal((await cut()).status,200);let tm=await timing(lt.id);assert.ok(tm.cut_seconds>=89&&tm.cut_seconds<=95,'first sheet ~90 s, got '+tm.cut_seconds);assert.ok(tm.cut_started_at,'the clock keeps running for the next sheet');
  await ago(lt.id,30);assert.equal((await cut()).status,200);tm=await timing(lt.id);assert.ok(tm.cut_seconds>=119&&tm.cut_seconds<=130);assert.equal(tm.cut_started_at,null,'finished: the clock stops');
  // a timer left on overnight counts 8 hours at most
  const [a,b]=await job('LT-2',[prog('LT2A'),prog('LT2B')]);
  await api(`/jobs/programs/${a.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'start'}});await pool.query("UPDATE programs SET cut_started_at=now()-interval '20 hours' WHERE id=$1",[a.id]);
  // starting another program pauses the first one
  assert.equal((await api(`/jobs/programs/${b.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'start'}})).status,200);
  tm=await timing(a.id);assert.equal(tm.cut_seconds,8*3600);assert.equal(tm.cut_started_at,null);assert.ok((await timing(b.id)).cut_started_at);
  assert.equal((await api(`/jobs/programs/${b.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'pause'}})).status,200);assert.equal((await timing(b.id)).cut_started_at,null);
  assert.equal((await api(`/jobs/programs/${b.id}/timer`,{method:'POST',as:'des',key:k(),body:{action:'start'}})).status,403,'only the laser and the office');
  // the office can add the planned time later
  assert.equal((await api(`/jobs/programs/${b.id}`,{method:'PATCH',as:'boss',body:{planned_minutes:'4'}})).status,200);assert.equal((await api(`/jobs/programs/${b.id}`,{method:'PATCH',as:'boss',body:{planned_minutes:-1}})).status,400);
  // an old job with the same name, not cut today, stays out of today's laser time
  const old=(await pool.query("INSERT INTO jobs(company_id,name,created_by) SELECT company_id,name,created_by FROM jobs WHERE name='LT-1' RETURNING id")).rows[0].id;
  await pool.query("INSERT INTO programs(job_id,program_no,material,thickness_mm,sheet_size,quantity,priority,status,cut_seconds,created_by) SELECT id,'OLD','SS304',1.2,'4x8',1,'Normal','completed',999,created_by FROM jobs WHERE id=$1",[old]);
  assert.equal((await api('/reports?period=day',{as:'boss'})).data.laserTime.filter(x=>x.job_number==='LT-1').length,1,'matched by job, not by name');
  const rep=(await api('/reports?period=day',{as:'boss'})).data.laserTime.find(x=>x.job_number==='LT-1');
  assert.ok(rep&&rep.seconds>=119&&rep.planned_minutes===5&&rep.sheets===2&&rep.finished,JSON.stringify(rep));
  const xl=await raw('/reports/export.xlsx?period=day','boss');const wb=new ExcelJS.Workbook();await wb.xlsx.load(xl.buf);assert.equal(wb.getWorksheet('Laser time').getCell('A2').value,'LT-1');
  // ---- photo of a ruined sheet
  const [rp]=await job('RP-1',[prog('RP1')]);
  const ru=await api(`/jobs/programs/${rp.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'FULL',company:'FASTRACK',location_code:'A2',ruined:true,reason:'Torch hit a clamp'}});
  assert.equal(ru.status,200);assert.ok(ru.data.ruined_id);
  const jpg=Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]),Buffer.alloc(400,7)]);
  const up=(as,body,type='image/jpeg')=>raw(`/jobs/ruined/${ru.data.ruined_id}/photo`,as,{method:'POST',headers:{'Content-Type':type},body});
  assert.equal((await up('op',Buffer.from('<svg onload=alert(1)>'.padEnd(200)),'image/jpeg')).status,400,'not really a photo');
  assert.equal((await up('op',jpg,'text/html')).status,400);
  assert.equal((await up('boss',jpg)).status,403,'only the person who reported it');
  assert.equal((await up('op',jpg)).status,200);assert.equal((await up('op',jpg)).status,409,'one photo per ruined sheet');
  assert.equal((await up('op',Buffer.concat([jpg,Buffer.alloc(3.2*1024*1024)]))).status,413);
  const ph=await raw(`/jobs/ruined/${ru.data.ruined_id}/photo`,'boss');assert.equal(ph.status,200);assert.equal(ph.type,'image/jpeg');assert.ok(ph.buf.equals(jpg));
  assert.equal((await raw(`/jobs/ruined/${ru.data.ruined_id}/photo`,'acc')).status,403);
  assert.equal((await api('/audit?q=SCRAPPED',{as:'boss'})).data.items.find(x=>String(x.id)===String(ru.data.ruined_id))?.has_photo,true);
  // ---- printed leftover labels
  const l1=(await api('/leftovers',{method:'POST',as:'op',key:k(),body:{material:'MS',thickness_mm:3,width_mm:500,length_mm:800,section:'L2'}})).data;
  const l2=(await api('/leftovers',{method:'POST',as:'op',key:k(),body:{material:'MS',thickness_mm:3,width_mm:300,length_mm:400,section:'L2'}})).data;
  const lab=await raw(`/leftovers/labels.pdf?ids=${l1.id},${l2.id}`,'op');assert.equal(lab.status,200);assert.equal(lab.type,'application/pdf');
  assert.equal(lab.buf.subarray(0,4).toString(),'%PDF');assert.equal((lab.buf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,2,'one label per piece');
  assert.equal((await raw('/leftovers/labels.pdf?ids=x','op')).status,400);
  // ---- reorder list: low after the queue, order = queue needs + 2 x low level - in stock
  assert.equal((await api('/settings/low-stock',{method:'PUT',as:'boss',body:{material:'MS',thickness_mm:3,sheet_size:'4x8',min_qty:5}})).status,200);
  await job('RO-1',[{...prog('RO1'),material:'MS',thickness_mm:3,quantity:4}],'PROMED');
  const ro=await api('/reports/reorder',{as:'store'});assert.equal(ro.status,200);
  const line=ro.data.items.find(x=>x.company==='PROMED'&&x.material==='MS'&&Number(x.thickness_mm)===3&&x.sheet_size==='4x8');
  assert.ok(line,JSON.stringify(ro.data.items));assert.equal(line.min_qty,5);assert.ok(line.need>=4);assert.equal(line.order,line.need+10-line.available);
  assert.ok(ro.data.items.every(x=>x.order>0&&x.available-x.need<=x.min_qty),'only lines that are low after the queue');
  assert.equal((await api('/reports/reorder',{as:'op'})).status,403);
  const rx=await raw('/reports/reorder.xlsx','store');assert.equal(rx.status,200);const rwb=new ExcelJS.Workbook();await rwb.xlsx.load(rx.buf);assert.ok(rwb.getWorksheet('PROMED'));
  // ---- count one rack a day
  const plan=(await api('/approvals/counts/plan',{as:'store'})).data;assert.ok(plan.total>0);assert.ok(plan.today.rack);
  if(!plan.today.done){const bal=(await pool.query("SELECT b.id,b.available FROM stock_balances b JOIN locations l ON l.code=b.location_code WHERE l.rack=$1 AND b.available>0 LIMIT 1",[plan.today.rack])).rows[0];
   assert.equal((await api('/approvals/counts',{method:'POST',as:'store',key:k(),body:{balance_id:bal.id,counted:bal.available}})).status,200)}
  const after=(await api('/approvals/counts/plan',{as:'store'})).data;assert.equal(after.today.done,true);assert.equal(after.today.rack,plan.today.rack,'today stays on the rack that was counted');assert.ok(after.done_this_month>=1);
  assert.ok(after.racks.every(r=>r.sheets>0&&r.lines>0));
  // ---- weekly report by email (written to a folder in the test)
  assert.equal((await api('/mail',{as:'op'})).status,403);
  assert.equal((await api('/mail',{as:'boss'})).data.configured,true);
  assert.equal((await api('/mail/send-now',{method:'POST',as:'boss'})).status,409,'no address yet');
  assert.equal((await api('/mail/recipients',{method:'PUT',as:'boss',body:{emails:'owner@example.com, not-an-email'}})).status,400);
  assert.deepEqual((await api('/mail/recipients',{method:'PUT',as:'boss',body:{emails:'Owner@Example.com; manager@example.com owner@example.com'}})).data.recipients,['owner@example.com','manager@example.com']);
  const sent=await api('/mail/send-now',{method:'POST',as:'boss'});assert.equal(sent.status,200,JSON.stringify(sent.data));
  const eml=readdirSync(OUTBOX).filter(f=>f.endsWith('.eml'));assert.equal(eml.length,1);const body=readFileSync(path.join(OUTBOX,eml[0]),'utf8');
  assert.match(body,/Subject: Fastrack weekly report/);assert.match(body,/To: owner@example.com, manager@example.com/);assert.match(body,/usage-month-.*\.pdf/);assert.match(body,/usage-month-.*\.xlsx/);
  assert.ok((await api('/mail',{as:'boss'})).data.last_sent)});
  await t.test('history can be narrowed to one sheet',async()=>{
   const r=await api('/transactions?company=PROMED&material=MS&thickness_mm=3.0&sheet_size=4x8',{as:'boss'});
   assert.equal(r.status,200);assert.ok(r.data.items.length>0,'the delivery above is found');
   assert.ok(r.data.items.every(t=>t.company==='PROMED'&&t.material==='MS'&&Number(t.thickness_mm)===3&&t.sheet_size==='4x8'),'only that sheet');
   assert.equal((await api('/transactions?material=NO-SUCH',{as:'boss'})).data.items.length,0)});
 await t.test('with a company filter on, moving up skips the other company\'s jobs',async()=>{
  const post=(path,body)=>api('/jobs'+path,{method:'POST',as:'boss',body,key:'cofilter-'+Math.random().toString(36).slice(2)});
  const prog=no=>({program_no:no,material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:1,priority:'Low'});
  for(const [company,name] of [['FASTRACK','CF-F1'],['PROMED','CF-P1'],['FASTRACK','CF-F2']])assert.equal((await post('',{company,name,programs:[prog(name)]})).status,200);
  const order=async()=>(await api('/jobs/queue',{as:'boss'})).data.items.map(x=>x.job_name).filter(n=>n.startsWith('CF-'));
  assert.deepEqual(await order(),['CF-F1','CF-P1','CF-F2']);
  const f2=(await api('/jobs/queue',{as:'boss'})).data.items.find(x=>x.job_name==='CF-F2').id;
  assert.equal((await post('/programs/'+f2+'/move',{to:'up',company:'FASTRACK'})).status,200);
  assert.deepEqual(await order(),['CF-F2','CF-F1','CF-P1']);
  });
 await t.test('report dates must be real; a leftover name typed with a dot is found',async()=>{
  assert.equal((await api('/reports?period=day&date=2026-02-31',{as:'boss'})).status,400);
  assert.equal((await api('/reports?period=day&date=2026-02-28',{as:'boss'})).status,200);
  const lo=await api('/leftovers',{method:'POST',as:'op',key:'dot-name-0001',body:{material:'SS304',thickness_mm:1.2,width_mm:700,length_mm:900,section:'L1'}});
  assert.equal(lo.status,200);assert.match(lo.data.name,/^FT-SS1P2-\d+$/);
  const typed='ft ss1.2 '+lo.data.name.split('-').pop();
  assert.equal((await api('/leftovers?q='+encodeURIComponent(typed),{as:'op'})).data.items[0]?.name,lo.data.name)});
 await t.test('audit fixes: offcut keeps its parent, cancelled jobs stay closed, the laser clock stops',async()=>{
  let n=0;const k=()=>'aud-'+(++n).toString().padStart(4,'0');
  const job=async(name,prog)=>{assert.equal((await api('/jobs',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',name,programs:[{program_no:'AUD-'+name,material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:1,priority:'Normal',...prog}]}})).status,200);return(await api('/jobs/queue',{as:'op'})).data.items.find(x=>x.job_name===name)};
  // a good cut from the planned leftover: the offcut registered from that program names the piece as its parent
  const piece=(await api('/leftovers',{method:'POST',as:'op',key:k(),body:{material:'MS',thickness_mm:3,width_mm:800,length_mm:1000,section:'L1'}})).data.name;
  const p=await job('AUD-LO',{sheet_source:'LEFTOVER',leftover_ref:piece});
  assert.equal((await api(`/jobs/programs/${p.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'LEFTOVER',leftover:piece}})).status,200);
  const off=await api('/leftovers',{method:'POST',as:'op',key:k(),body:{from_program_id:p.id,width_mm:300,length_mm:400,section:'L1'}});assert.equal(off.status,200);
  assert.equal((await api('/leftovers?q='+off.data.name,{as:'op'})).data.items[0].parent_name,piece);
  // a cancelled job: no duplicate warning, no new programs, and its running laser clock is stopped
  const c=await job('AUD-CANCEL',{});
  assert.equal((await api(`/jobs/programs/${c.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'start'}})).status,200);
  assert.equal((await api('/jobs/'+c.job_id+'/cancel',{method:'POST',as:'boss',key:k(),body:{reason:'not needed'}})).status,200);
  assert.equal((await pool.query('SELECT cut_started_at FROM programs WHERE id=$1',[c.id])).rows[0].cut_started_at,null);
  assert.equal((await api('/jobs/check',{method:'POST',as:'boss',key:k(),body:{program_nos:['AUD-AUD-CANCEL']}})).data.duplicates.length,0);
  assert.equal((await api('/jobs/'+c.job_id+'/programs',{method:'POST',as:'boss',key:k(),body:{programs:[{program_no:'AUD-X',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:1,priority:'Normal'}]}})).status,409);
  // a program finished by cutting its sheet count down to what is cut also stops its clock
  const q=await job('AUD-QTY',{quantity:2});
  assert.equal((await api('/stock/receipt',{method:'POST',as:'boss',key:k(),body:{company:'FASTRACK',material:'MS',thickness_mm:3,sheet_size:'4x8',location_code:'A1',quantity:1}})).status,200);
  assert.equal((await api(`/jobs/programs/${q.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'start'}})).status,200);
  assert.equal((await api(`/jobs/programs/${q.id}/cut-done`,{method:'POST',as:'op',key:k(),body:{source:'FULL',company:'FASTRACK',location_code:'A1'}})).status,200);
  assert.equal((await api(`/jobs/programs/${q.id}/timer`,{method:'POST',as:'op',key:k(),body:{action:'start'}})).status,200);
  assert.equal((await api(`/jobs/programs/${q.id}`,{method:'PATCH',as:'boss',key:k(),body:{quantity:1}})).status,200);
  const row=(await pool.query('SELECT status,cut_started_at FROM programs WHERE id=$1',[q.id])).rows[0];assert.equal(row.status,'completed');assert.equal(row.cut_started_at,null)});
 await t.test('repeated bad logins are throttled',async()=>{
  let last;for(let i=0;i<9;i++)last=await login('op','wrong-password');assert.equal(last.status,429);
  assert.equal((await login('op')).status,429)});
});
