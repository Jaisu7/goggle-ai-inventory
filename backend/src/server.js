import 'dotenv/config';
import express from 'express';
import {approvalsRouter} from './approvals.js';
import {reportsRouter} from './reports.js';
import {dashboardRouter} from './dashboard.js';
import pg from 'pg';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import {WebSocketServer} from 'ws';
import {createServer} from 'node:http';
import {createServer as createHttpsServer} from 'node:https';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {verifyPassword,hashPassword,newToken,tokenHash} from './security.js';
import {can,permsFor,requirePerm} from './permissions.js';
import {usersRouter,audit} from './users.js';
import {catalogRouter,activeCatalog} from './catalog.js';
import {importRouter} from './importer.js';
import {leftoversRouter} from './leftovers.js';
import {settingsRouter} from './settings.js';
import {jobsRouter,notificationsRouter,afterCut} from './jobs.js';
import {releaseLoanForReturn} from './loan-return.js';
import {readdirSync,statSync,readFileSync} from 'node:fs';
import {mailRouter,startWeeklyMail} from './weekly-mail.js';

const app=express(),pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:12});
// HTTPS straight from the certificate IT issues (PEM files). Desktop pop-up alerts need it.
const TLS=process.env.TLS_CERT_FILE&&process.env.TLS_KEY_FILE?{cert:readFileSync(process.env.TLS_CERT_FILE),key:readFileSync(process.env.TLS_KEY_FILE)}:null;
const server=TLS?createHttpsServer(TLS,app):createServer(app),wss=new WebSocketServer({noServer:true});
app.disable('x-powered-by');
// Over plain http on a LAN address (http://192.168.x.x:3001) a phone browser applies
// helmet's default upgrade-insecure-requests and tries https, so nothing loads. Keep the
// rest of the policy and drop that one directive until HTTPS is actually in place.
const HTTPS_ON=process.env.COOKIE_SECURE==='true';
const csp={...helmet.contentSecurityPolicy.getDefaultDirectives()};
delete csp['upgrade-insecure-requests'];
csp['script-src']=["'self'"];
csp['style-src']=["'self'","'unsafe-inline'"];          // the screens use inline style props
csp['img-src']=["'self'","data:","blob:"];               // blob: lets the page shrink a photo before sending it
csp['connect-src']=["'self'"];                          // same-origin only, websocket included
csp['form-action']=["'self'"];
if(HTTPS_ON)csp['upgrade-insecure-requests']=[];
app.use(helmet({contentSecurityPolicy:{useDefaults:false,directives:csp},crossOriginOpenerPolicy:HTTPS_ON?undefined:false,originAgentCluster:false}));const smallJson=express.json({limit:'96kb'});app.use((req,res,next)=>req.path==='/api/import/commit'?next():smallJson(req,res,next));app.use(cookieParser());
const COOKIE='ft_session',cookieOptions={httpOnly:true,sameSite:'strict',secure:process.env.COOKIE_SECURE==='true',path:'/api',maxAge:8*60*60*1000};
const safe=s=>typeof s==='string'&&s.length<=120?s.trim():'';
const positive=v=>Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=100000?Number(v):null;
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const notify=()=>{for(const ws of wss.clients)if(ws.readyState===1)ws.send(JSON.stringify({type:'stock.changed'}))};
// Every successful write tells all open screens to refresh, including writes outside transaction()
// (job and program edits, catalog, users). Sign-in and reading notices change nothing others see.
app.use('/api',(req,res,next)=>{if(req.method!=='GET'&&!/^\/(auth|notifications)\b/.test(req.path))res.on('finish',()=>{if(res.statusCode<400)notify()});next()});
async function auth(req,res,next){try{const token=req.cookies[COOKIE];if(!token)return res.status(401).json({error:'Login required'});const r=await pool.query(`SELECT u.id,u.username,u.display_name,u.role,u.must_change FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active=true`,[tokenHash(token)]);if(!r.rowCount)return res.status(401).json({error:'Session expired'});req.user=r.rows[0];if(req.user.must_change&&!['/api/auth/me','/api/auth/logout','/api/auth/change-password'].includes(req.path))return res.status(403).json({error:'Change your temporary password first',must_change:true});next()}catch(e){next(e)}}
const publicUser=u=>({id:u.id,username:u.username,display_name:u.display_name,role:u.role,must_change:u.must_change,permissions:permsFor(u.role)});
async function key(b){const company=safe(b.company),material=safe(b.material),sheet_size=safe(b.sheet_size),location_code=safe(b.location_code),thickness_mm=Number(b.thickness_mm);
const ok=await pool.query(`SELECT (SELECT count(*) FROM companies WHERE code=$1)=1 AS c,EXISTS(SELECT 1 FROM catalog_materials WHERE code=$2 AND active) AS m,EXISTS(SELECT 1 FROM catalog_sizes WHERE code=$3 AND active) AS s,EXISTS(SELECT 1 FROM locations WHERE code=$4 AND kind='FULL' AND active) AS l,EXISTS(SELECT 1 FROM catalog_thicknesses WHERE mm=$5 AND active) AS t`,[company,material,sheet_size,location_code,Number.isFinite(thickness_mm)?thickness_mm:-1]);
const o=ok.rows[0];if(!(o.c&&o.m&&o.s&&o.l&&o.t))fail(400,'Invalid or retired material, thickness, size or stock location');return{company,material,sheet_size,location_code,thickness_mm}}
async function transaction(req,res,next,callback){const k=safe(req.get('Idempotency-Key'));if(k.length<8)return res.status(400).json({error:'Idempotency-Key required'});const client=await pool.connect();
try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[req.user.id+':'+k]);const h=createHash('sha256').update(req.originalUrl+'|'+JSON.stringify(req.body)).digest('hex');const prev=await client.query('SELECT response FROM request_keys WHERE actor_id=$1 AND key=$2',[req.user.id,k]);if(prev.rowCount){await client.query('COMMIT');const p=prev.rows[0].response;if(p&&p.h&&p.h!==h)return res.status(409).json({error:'Idempotency-Key was already used for a different request'});return res.json(p&&p.h?p.r:p)}const result=await callback(client);await client.query('INSERT INTO request_keys(actor_id,key,response) VALUES($1,$2,$3)',[req.user.id,k,JSON.stringify({h,r:result})]);await client.query('COMMIT');res.json(result)}catch(e){await client.query('ROLLBACK');if(e.status)return res.status(e.status).json({error:e.message});next(e)}finally{client.release()}}
app.use('/api/import',importRouter({pool,auth,requirePerm,transaction,audit}));
app.use('/api/dashboard',dashboardRouter({pool,auth,requirePerm,can}));
app.use('/api/reports',reportsRouter({pool,auth,requirePerm,can}));
app.use('/api/approvals',approvalsRouter({pool,auth,requirePerm,transaction}));
app.use('/api/leftovers',leftoversRouter({pool,auth,requirePerm,transaction}));
app.use('/api/settings',settingsRouter({pool,auth,requirePerm}));
app.use('/api/notifications',notificationsRouter({pool,auth}));
app.use('/api/jobs',jobsRouter({pool,auth,requirePerm,transaction,can}));
app.use('/api/mail',mailRouter({pool,auth,requirePerm}));
app.get('/api/health',async(req,res,next)=>{try{await pool.query('SELECT 1');res.json({status:'ok'})}catch(e){next(e)}});
const attempts=new Map(),MAX_FAILS=8,WINDOW=15*60*1000;
const throttled=k=>{const a=attempts.get(k);return a&&a.until>Date.now()};
const DUMMY_HASH=hashPassword('not-a-real-password-for-timing');
// A few typos are forgotten 15 minutes after the first one, so they neither pile up nor add up over days.
const failed=(k,max=MAX_FAILS)=>{const now=Date.now();let a=attempts.get(k);if(!a||a.resetAt<now)a={n:0,until:0,resetAt:now+WINDOW};a.n++;if(a.n>=max){a.until=now+WINDOW;a.n=0}attempts.set(k,a)};
setInterval(()=>{const t=Date.now();for(const[k,a]of attempts)if(a.until<t&&a.resetAt<t)attempts.delete(k)},WINDOW).unref();
setInterval(()=>{pool.query('DELETE FROM sessions WHERE expires_at<now()').catch(()=>{});pool.query("DELETE FROM request_keys WHERE created_at<now()-interval '30 days'").catch(()=>{})},60*60*1000).unref();
app.post('/api/auth/login',async(req,res,next)=>{try{const username=safe(req.body.username).toLowerCase(),password=req.body.password;if(!username||typeof password!=='string')return res.status(400).json({error:'Type your username and password.'});const tk=req.ip+'|'+username,ipk='ip|'+req.ip;if(throttled(tk)||throttled(ipk))return res.status(429).json({error:'Too many tries. Wait 15 minutes, or ask the Admin to reset your password.'});// Sign-in names are name@role (siva@operator). Typing just the name works too when only one
 // active person has it, so nobody is locked out by forgetting the @role part.
 let r=await pool.query('SELECT * FROM users WHERE lower(username)=$1 AND active=true',[username]);
 if(!r.rowCount&&!username.includes('@')&&/^[a-z0-9._-]+$/.test(username)){const m=await pool.query("SELECT * FROM users WHERE split_part(lower(username),'@',1)=$1 AND active=true",[username]);if(m.rowCount===1)r=m;
  // Two people with the same first name (rahul@operator, rahul@store): the password says which one.
  else if(m.rowCount>1){const ok=await Promise.all(m.rows.map(u=>verifyPassword(password,u.password_hash))),hit=m.rows.filter((u,i)=>ok[i]);if(hit.length===1)r={rowCount:1,rows:hit};else if(hit.length>1)return res.status(409).json({error:`More than one person is called ${username}. Type your name with your role, for example ${m.rows[0].username}.`})}}
 const okPw=await verifyPassword(password,r.rowCount?r.rows[0].password_hash:DUMMY_HASH);if(!r.rowCount||!okPw){failed(tk);failed(ipk,40);return res.status(401).json({error:'That username or password is not right. Check for a typo and try again.'})}attempts.delete(tk);const token=newToken(),u=r.rows[0];await pool.query(`INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')`,[tokenHash(token),u.id]);res.cookie(COOKIE,token,cookieOptions).json({user:publicUser(u)})}catch(e){next(e)}});
app.post('/api/auth/logout',auth,async(req,res,next)=>{try{await pool.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(req.cookies[COOKIE])]);res.clearCookie(COOKIE,{path:'/api'}).json({ok:true})}catch(e){next(e)}});
app.get('/api/auth/me',auth,(req,res)=>res.json({user:publicUser(req.user)}));
app.post('/api/auth/change-password',auth,async(req,res,next)=>{try{const cur=req.body.current_password,next_=req.body.new_password;if(typeof cur!=='string'||typeof next_!=='string'||next_.length<12||next_.length>200)return res.status(400).json({error:'New password must be at least 12 characters'});const u=(await pool.query('SELECT password_hash FROM users WHERE id=$1',[req.user.id])).rows[0];if(!(await verifyPassword(cur,u.password_hash)))return res.status(401).json({error:'That is not the password you signed in with. Type the same password you used on the sign-in screen.'});if(cur===next_)return res.status(400).json({error:'Choose a different password'});await pool.query('UPDATE users SET password_hash=$1,must_change=false WHERE id=$2',[hashPassword(next_),req.user.id]);await pool.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2',[req.user.id,tokenHash(req.cookies[COOKIE])]);await audit(pool,req.user.id,'PASSWORD_CHANGED',req.user.username);res.json({ok:true})}catch(e){next(e)}});
const BACKUP_DIR=process.env.BACKUP_DIR||path.resolve(process.cwd(),'../backups');
app.get('/api/backup/status',auth,requirePerm('users.manage'),(req,res,next)=>{try{let files=[];try{files=readdirSync(BACKUP_DIR).filter(f=>f.endsWith('.dump')).map(f=>{const s=statSync(path.join(BACKUP_DIR,f));return{name:f,size:s.size,modified:s.mtime.toISOString()}}).sort((a,b)=>b.modified.localeCompare(a.modified))}catch{}res.json({dir:BACKUP_DIR,count:files.length,latest:files[0]||null,recent:files.slice(0,10)})}catch(e){next(e)}});
app.get('/api/audit',auth,requirePerm('audit.view'),async(req,res,next)=>{try{const t='%'+safe(String(req.query.q||'')).slice(0,60).replace(/[%_]/g,'')+'%';const q=await pool.query('SELECT a.id,a.action,a.target,a.detail,a.created_at,u.display_name AS actor,EXISTS(SELECT 1 FROM ruined_photos rp WHERE rp.audit_id=a.id) AS has_photo FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.action ILIKE $1 OR a.target ILIKE $1 OR u.display_name ILIKE $1 ORDER BY a.id DESC LIMIT 300',[t]);res.json({items:q.rows})}catch(e){next(e)}});
app.use('/api/users',usersRouter({pool,auth,requirePerm}));
app.get('/api/catalog',auth,async(req,res,next)=>{try{res.json(await activeCatalog((q,p)=>pool.query(q,p)))}catch(e){next(e)}});
app.use('/api/catalog/admin',catalogRouter({pool,auth,requirePerm}));
app.get('/api/stock',auth,async(req,res,next)=>{try{const r=await pool.query(`SELECT b.id,c.code AS company,b.material,trim_scale(b.thickness_mm)::text AS thickness_mm,b.sheet_size,b.location_code,b.available,b.issued,b.updated_at FROM stock_balances b JOIN companies c ON c.id=b.company_id ORDER BY c.code,b.material,b.thickness_mm,b.sheet_size,b.location_code`);res.json({items:r.rows})}catch(e){next(e)}});
app.get('/api/issues',auth,async(req,res,next)=>{try{const r=await pool.query(`SELECT i.id,i.job_number,i.nest_reference,i.quantity,i.returned,i.consumed,(i.quantity-i.returned-i.consumed) AS outstanding,i.created_at,b.material,trim_scale(b.thickness_mm)::text AS thickness_mm,b.sheet_size,b.location_code,c.code AS company FROM stock_issues i JOIN stock_balances b ON b.id=i.balance_id JOIN companies c ON c.id=b.company_id ORDER BY i.created_at DESC LIMIT 150`);res.json({items:r.rows})}catch(e){next(e)}});
// Latest 150 movements; ?company=&material=&thickness_mm=&sheet_size= narrows them to one sheet (the stock drawer).
app.get('/api/transactions',auth,requirePerm('history.view'),async(req,res,next)=>{try{const f=k=>safe(req.query[k])||null,th=Number(req.query.thickness_mm);const r=await pool.query(`SELECT t.id,t.action,t.qty,t.job_number,t.note,t.created_at,t.voided_at,t.void_reason,u.display_name,c.code AS company,b.material,trim_scale(b.thickness_mm)::text AS thickness_mm,b.sheet_size,b.location_code FROM stock_transactions t JOIN users u ON u.id=t.actor_id JOIN stock_balances b ON b.id=t.balance_id JOIN companies c ON c.id=b.company_id WHERE ($1::text IS NULL OR c.code=$1) AND ($2::text IS NULL OR b.material=$2) AND ($3::numeric IS NULL OR b.thickness_mm=$3) AND ($4::text IS NULL OR b.sheet_size=$4) ORDER BY t.id DESC LIMIT 150`,[f('company'),f('material'),req.query.thickness_mm!==undefined&&Number.isFinite(th)?th:null,f('sheet_size')]);res.json({items:r.rows})}catch(e){next(e)}});
// One line, or a whole delivery as {company, note, opening, lines:[{material,thickness_mm,sheet_size,location_code,quantity}]}.
// A delivery is saved in one transaction: every line goes in, or none does.
app.post('/api/stock/receipt',auth,requirePerm('stock.receive'),async(req,res,next)=>{try{const opening=!!req.body.opening,note=safe(req.body.note).slice(0,200)||null;if(opening&&!can(req.user.role,'stock.opening'))fail(403,'Manager required for opening stock');
 const raw=Array.isArray(req.body.lines)?req.body.lines.map(l=>({...l,company:req.body.company})):[req.body];if(!raw.length||raw.length>50)fail(400,'A delivery has 1 to 50 lines');
 const lines=[];for(const [i,b] of raw.entries()){const k=await key(b).catch(e=>{if(raw.length>1)e.message=`Line ${i+1}: ${e.message}`;throw e}),qty=positive(b.quantity);if(!qty)fail(400,raw.length>1?`Line ${i+1}: positive quantity required`:'Positive quantity required');lines.push({...k,qty})}
 await transaction(req,res,next,async c=>{const balances=[];for(const k of lines){const r=await c.query(`INSERT INTO stock_balances(company_id,material,thickness_mm,sheet_size,location_code,available) SELECT id,$2,$3,$4,$5,$6 FROM companies WHERE code=$1 ON CONFLICT(company_id,material,thickness_mm,sheet_size,location_code) DO UPDATE SET available=stock_balances.available+$6,updated_at=now() RETURNING id,available,issued`,[k.company,k.material,k.thickness_mm,k.sheet_size,k.location_code,k.qty]);const balance=r.rows[0];await c.query('INSERT INTO stock_transactions(action,balance_id,qty,note,actor_id) VALUES($1,$2,$3,$4,$5)',[opening?'OPENING':'RECEIPT',balance.id,k.qty,note,req.user.id]);balances.push(balance)}
  return{ok:true,balance:balances[0],balances,sheets:lines.reduce((a,k)=>a+k.qty,0)}})}catch(e){next(e)}});
// A receipt entered into the wrong rack (or twice) can be voided with a reason. Never goes below zero.
app.post('/api/stock/receipt/:id/void',auth,requirePerm('stock.void'),async(req,res,next)=>{try{
 const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)fail(400,'Invalid receipt');
 const reason=safe(req.body.reason).slice(0,200);if(reason.length<3)fail(400,'Give a reason for the correction');
 await transaction(req,res,next,async c=>{
  const t=(await c.query("SELECT * FROM stock_transactions WHERE id=$1 AND action IN ('RECEIPT','OPENING') FOR UPDATE",[id])).rows[0];
  if(!t)fail(404,'Receipt not found');
  if(t.voided_at)fail(409,'This receipt was already corrected');
  const b=(await c.query('UPDATE stock_balances SET available=available-$2,updated_at=now() WHERE id=$1 AND available>=$2 RETURNING id,available,issued',[t.balance_id,t.qty])).rows[0];
  if(!b)fail(409,'Those sheets are no longer on that rack (they were issued or moved). Use a stock count instead.');
  await c.query('UPDATE stock_transactions SET voided_at=now(),void_reason=$2 WHERE id=$1',[t.id,reason]);
  await c.query('INSERT INTO stock_transactions(action,balance_id,qty,note,actor_id,voids_id) VALUES($1,$2,$3,$4,$5,$6)',['RECEIPT_VOID',t.balance_id,t.qty,reason,req.user.id,t.id]);
  await audit(c,req.user.id,'RECEIPT_VOIDED',String(t.id),{qty:t.qty,reason});
  return{ok:true,balance:b}})}catch(e){next(e)}});
app.post('/api/stock/issue',auth,requirePerm('stock.issue'),async(req,res,next)=>{try{const k=await key(req.body),qty=positive(req.body.quantity),job=safe(req.body.job_number),nest=safe(req.body.nest_reference);if(!qty||!job)fail(400,'Quantity and job number required');await transaction(req,res,next,async c=>{const r=await c.query(`UPDATE stock_balances SET available=available-$6,issued=issued+$6,updated_at=now() WHERE company_id=(SELECT id FROM companies WHERE code=$1) AND material=$2 AND thickness_mm=$3 AND sheet_size=$4 AND location_code=$5 AND available>=$6 RETURNING id,available,issued`,[k.company,k.material,k.thickness_mm,k.sheet_size,k.location_code,qty]);if(!r.rowCount)fail(409,'Insufficient available stock');const b=r.rows[0],i=await c.query('INSERT INTO stock_issues(balance_id,job_number,nest_reference,quantity,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id',[b.id,job,nest||null,qty,req.user.id]);await c.query('INSERT INTO stock_transactions(action,balance_id,issue_id,qty,job_number,actor_id) VALUES($1,$2,$3,$4,$5,$6)',['ISSUE',b.id,i.rows[0].id,qty,job,req.user.id]);return{ok:true,issue_id:i.rows[0].id,balance:b}})}catch(e){next(e)}});
async function settle(req,res,next,action){const id=safe(req.body.issue_id),qty=positive(req.body.quantity);if(action==='CUT_COMPLETE'&&qty!==1)return res.status(400).json({error:'Confirm one cut sheet at a time'});if(!/^[0-9a-f-]{36}$/i.test(id)||!qty)return res.status(400).json({error:'Valid issue ID and quantity required'});return transaction(req,res,next,async c=>{const r=await c.query('SELECT * FROM stock_issues WHERE id=$1 FOR UPDATE',[id]);if(!r.rowCount)fail(404,'Issue not found');const i=r.rows[0];if(i.quantity-i.returned-i.consumed<qty)fail(409,'Quantity exceeds issued sheets');const field=action==='RETURN'?'returned':'consumed';await c.query(`UPDATE stock_issues SET ${field}=${field}+$1 WHERE id=$2`,[qty,id]);if(action==='RETURN')await releaseLoanForReturn(c,id,qty,req.user.id);const b=await c.query('UPDATE stock_balances SET issued=issued-$1,available=available+$2,updated_at=now() WHERE id=$3 RETURNING id,available,issued',[qty,action==='RETURN'?qty:0,i.balance_id]);await c.query('INSERT INTO stock_transactions(action,balance_id,issue_id,qty,job_number,actor_id) VALUES($1,$2,$3,$4,$5,$6)',[action,i.balance_id,id,qty,i.job_number,req.user.id]);if(i.program_id&&action==='CUT_COMPLETE')await afterCut(c,i.program_id,req.user.id,qty);if(i.program_id&&action==='RETURN')await c.query("UPDATE programs SET status='pending' WHERE id=$1 AND status='in_progress' AND cut_done=0 AND NOT EXISTS(SELECT 1 FROM stock_issues WHERE program_id=$1 AND quantity-returned-consumed>0)",[i.program_id]);return{ok:true,issue_id:id,balance:b.rows[0]}})}
app.post('/api/stock/return',auth,requirePerm('stock.settle'),(req,res,next)=>settle(req,res,next,'RETURN').catch(next));
app.post('/api/stock/complete',auth,requirePerm('stock.settle'),(req,res,next)=>settle(req,res,next,'CUT_COMPLETE').catch(next));
// Every 30 s: drop live screens that stopped answering (Wi-Fi gone) or whose sign-in ended
// (logout, password change, user deactivated, 8 hours up).
setInterval(async()=>{const list=[...wss.clients];for(const ws of list){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}
 try{const ok=new Set((await pool.query('SELECT s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=ANY($1) AND s.expires_at>now() AND u.active',[list.map(w=>w.tokenHash)])).rows.map(x=>x.token_hash));
  for(const ws of list)if(ws.readyState===1&&!ok.has(ws.tokenHash))ws.close(4001,'Signed out')}catch{}},30000).unref();
server.on('upgrade',async(req,socket,head)=>{try{if(req.url!=='/api/live')return socket.destroy();const origin=req.headers.origin;if(!origin||new URL(origin).host!==req.headers.host)return socket.destroy();const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));if(!cookie)return socket.destroy();const token=decodeURIComponent(cookie.slice(COOKIE.length+1));const r=await pool.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND expires_at>now()',[tokenHash(token)]);if(!r.rowCount)return socket.destroy();wss.handleUpgrade(req,socket,head,ws=>{ws.tokenHash=tokenHash(token);ws.alive=true;ws.on('pong',()=>{ws.alive=true});wss.emit('connection',ws,req)})}catch{socket.destroy()}});
app.use('/api',(_req,res)=>res.status(404).json({error:'Not found'}));
if(process.env.SERVE_FRONTEND==='true'){
 const dist=path.resolve(process.cwd(),'../frontend/dist');
 app.use(express.static(dist,{index:'index.html'}));
 // The app lives at / only (screens switch inside the page), so any other address is a wrong link.
 app.use((_req,res)=>res.status(404).sendFile(path.join(dist,'404.html')));
}
app.use((e,req,res,next)=>{if(res.headersSent)return;if(e.status&&e.status<500)return res.status(e.status).json({error:e.message});if(e.type==='entity.parse.failed')return res.status(400).json({error:'Invalid request body'});if(e.type==='entity.too.large')return res.status(413).json({error:'That is too big to send. A photo can be 3 MB at most.'});
 // Database down or restarting: say so plainly; screens keep retrying on their own.
 if(['ECONNREFUSED','ECONNRESET','57P01','57P03'].includes(e.code))return res.status(503).json({error:'The database is not answering. The server PC may be restarting; try again in a minute.'});console.error(e);res.status(500).json({error:'Server error'})});
async function waitForDatabase(){
 const maxWait=Number(process.env.DB_WAIT_SECONDS||180)*1000,started=Date.now();let delay=1000,tries=0;
 for(;;){
  try{await pool.query('SELECT 1');if(tries)console.log('Database is up after '+Math.round((Date.now()-started)/1000)+'s.');return}
  catch(e){
   tries++;
   if(Date.now()-started>maxWait){console.error('Could not reach PostgreSQL after '+Math.round(maxWait/1000)+'s: '+e.message);process.exit(1)}
   if(tries===1)console.log('Waiting for PostgreSQL to start...');
   await new Promise(r=>setTimeout(r,delay));delay=Math.min(delay*2,10000);
  }
 }
}
pool.on('error',e=>console.error('Database pool error:',e.message));
await waitForDatabase();
startWeeklyMail(pool);
// Windows restart or Ctrl+C: close live screens, finish open requests, then release the database.
let stopping=false;
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{if(stopping)return;stopping=true;console.log('Stopping...');
 for(const ws of wss.clients)ws.close(1001,'Server restarting');
 server.close(()=>pool.end().finally(()=>process.exit(0)));
 setTimeout(()=>process.exit(1),10000).unref()});
server.listen(Number(process.env.PORT||3001),process.env.HOST||'127.0.0.1',()=>console.log('Fastrack ready at '+(TLS?'https':'http')+'://'+(process.env.HOST||'127.0.0.1')+':'+(process.env.PORT||3001)));

