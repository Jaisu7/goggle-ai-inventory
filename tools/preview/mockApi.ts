// PREVIEW ONLY. Stands in for the Node + PostgreSQL server so the real screens can be
// clicked through in a browser with no factory server. The screens, wording and rules below
// mirror the real app, but the data lives in this tab and is forgotten when the page reloads.
// The real server keeps the data, locks rows while stock changes, and is covered by 26 tests.

const ROLES = ['owner','manager','accountant','admin','programmer','designer','store_manager','operator'] as const;
const MANAGERS = ['manager','admin','programmer'];
const PERMS: Record<string,string[]> = {
 'stock.view': [...ROLES],
 'history.view': ['owner','manager','accountant','admin','programmer','store_manager','operator'],
 'stock.receive': [...MANAGERS,'store_manager'],
 'stock.opening': MANAGERS,
 'stock.issue': MANAGERS,
 'stock.settle': [...MANAGERS,'operator'],
 'catalog.edit': MANAGERS,
 'jobs.view': ROLES.filter(r=>r!=='accountant'),
 'jobs.edit': MANAGERS,
 'jobs.reopen': ['admin','programmer'],
 'jobs.cut': [...MANAGERS,'operator'],
 'leftover.register': [...MANAGERS,'operator'],
 'leftover.scrap': MANAGERS,
 'audit.view': ['owner','manager','admin'],
 'reports.view': ['owner',...MANAGERS,'accountant'],
 'loans.view': ['owner',...MANAGERS,'store_manager','accountant'],
 'reports.basic': ['owner',...MANAGERS,'accountant'],
 'approvals.view': ['owner',...MANAGERS,'store_manager'],
 'approvals.decide': MANAGERS,
 'loan.request': [...MANAGERS,'store_manager'],
 'count.submit': [...MANAGERS,'store_manager','operator'],
 'settings.view': [...ROLES],
 'stock.void': [...MANAGERS,'store_manager'],
 'users.manage': ['admin'],
 'racks.manage': ['admin'],
};
const can = (role:string,p:string)=>!!PERMS[p]&&PERMS[p].includes(role);
const permsFor = (role:string)=>Object.keys(PERMS).filter(p=>can(role,p));

type Any = any;
const fail = (code:number,msg:string)=>{const e:any=new Error(msg);e.status=code;throw e};
const now = ()=>new Date().toISOString();
const uid = ()=>'id-'+Math.random().toString(36).slice(2,10)+Math.random().toString(36).slice(2,6);
const num = (v:any)=>Number(String(v));
const trimScale = (n:number)=>String(Number(n));

// ---------------------------------------------------------------- the data
const db = {
 seq: {leftover: 0, tx: 0, audit: 0, note: 0, names: {} as Record<string,number>},
 companies: [{id:1,code:'FASTRACK',name:'Fastrack Metallic'},{id:2,code:'PROMED',name:'PROMED'}],
 users: [] as Any[],
 locations: [] as Any[],
 materials: ['SS304','SS316','MS','ALUMINIUM','GALVANIZED'],
 thicknesses: ['0.5','0.8','1','1.2','1.5','2','2.5','3','5'],
 sizes: [{code:'4x8',width_mm:1220,length_mm:2440},{code:'4x10',width_mm:1220,length_mm:3050},{code:'5x10',width_mm:1500,length_mm:3000}],
 balances: [] as Any[],
 issues: [] as Any[],
 transactions: [] as Any[],
 jobs: [] as Any[],
 programs: [] as Any[],
 leftovers: [] as Any[],
 loans: [] as Any[],
 counts: [] as Any[],
 audit: [] as Any[],
 notifications: [] as Any[],
 problems: [] as Any[],
 settings: {fit_margin_mm:10, low_stock_default:2} as Any,
 lowLevels: [] as Any[],
 photos: {} as Record<string,string>,
 mail: {recipients:[] as string[],last_sent:null as string|null},
 session: null as Any,
};

const coByCode = (c:string):Any=>db.companies.find(x=>x.code===c);
// Laser time, as backend addLaserTime: one stretch counts at most 8 hours.
const addLaserTime=(p:Any,restart:boolean)=>{if(!p.cut_started_at)return;p.cut_seconds=(p.cut_seconds||0)+Math.round(Math.min(8*3600,Math.max(0,(Date.now()-Date.parse(p.cut_started_at))/1000)));p.cut_started_at=restart?now():null};
const minutes=(v:any)=>{if(v===undefined)return undefined;if(v===null||v==='')return null;const n=Number(v);if(!Number.isFinite(n)||n<=0||n>1440)fail(400,'Planned time must be from 0.1 to 1440 minutes per sheet');return Math.round(n*10)/10};
// Photos of ruined sheets live with the shared data (small JPEGs), newest 20 kept.
export function mockPhoto(id:string|number){return db.photos[String(id)]||''}
// Leftover names, as the real server gives them (backend/src/leftover-names.js): FT-SS05-1, FT-MS1-3, FT-SS316-12-1.
const MATERIAL_CODES:Any={SS304:'SS',SS316:'SS316',MS:'MS',ALUMINIUM:'AL',ALUMINUM:'AL',GALVANIZED:'GI',GI:'GI'};
const leftoverPrefix=(m:string,t:any)=>{const c=MATERIAL_CODES[String(m).toUpperCase()]||String(m).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4)||'X';return `FT-${c}${/\d$/.test(c)?'-':''}${String(Number(t)).replace('.','')}`};
const normaliseLeftoverName=(raw:any)=>{let s=String(raw||'').trim().toUpperCase().replace(/[\s_]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'');if(/^FT[A-Z0-9]/.test(s))s='FT-'+s.slice(2);return s};
function nextLeftoverName(m:string,t:any){const names=(db.seq.names||(db.seq.names={}));const pre=leftoverPrefix(m,t);
 for(;;){names[pre]=(names[pre]||0)+1;const n=`${pre}-${names[pre]}`;if(!db.leftovers.some(x=>x.name===n))return n}}
const userByName = (u:string):Any=>{const k=u.trim().toLowerCase(),hit=db.users.find(x=>x.username===k);if(hit||k.includes('@'))return hit;const m=db.users.filter(x=>x.username.split('@')[0]===k&&x.active);return m.length===1?m[0]:undefined};
const audit = (action:string,target:string|null,detail:Any={})=>{db.audit.unshift({id:++db.seq.audit,action,target,detail,created_at:now(),actor:db.session?.display_name||null})};
const notify = (roles:string[],message:string,link:{job_id?:string|null;problem_id?:number|null;also?:string[]}={})=>{for(const u of db.users.filter(x=>x.active&&(roles.includes(x.role)||(link.also||[]).includes(x.display_name))))db.notifications.unshift({id:++db.seq.note,user_id:u.id,message,job_id:link.job_id??null,problem_id:link.problem_id??null,created_at:now(),read_at:null})};
const tx = (action:string,balance_id:string,qty:number,extra:Any={})=>{const t={id:++db.seq.tx,action,balance_id,qty,job_number:null,note:null,created_at:now(),actor:db.session?.display_name||'',voided_at:null,void_reason:null,...extra};db.transactions.unshift(t);return t};

function balanceOf(company:string,material:string,thickness_mm:any,sheet_size:string,location_code:string,create=false):Any{
 const th=trimScale(num(thickness_mm));
 let b=db.balances.find(x=>x.company===company&&x.material===material&&x.thickness_mm===th&&x.sheet_size===sheet_size&&x.location_code===location_code);
 if(!b&&create){b={id:uid(),company,material,thickness_mm:th,sheet_size,location_code,available:0,issued:0,updated_at:now()};db.balances.push(b)}
 return b;
}
const minQty = (b:Any)=>{const l=db.lowLevels.find(x=>x.material===b.material&&x.thickness_mm===b.thickness_mm&&x.sheet_size===b.sheet_size);return l?l.min_qty:db.settings.low_stock_default};

// ---------------------------------------------------------------- demo content
function seed(){
 for(const r of ['A','B','C']) for(let i=0;i<8;i++) db.locations.push({code:r+i,kind:'FULL',rack:r,shelf:i,active:true});
 for(let i=1;i<=5;i++) db.locations.push({code:'L'+i,kind:'LEFTOVER',active:true});
 const mk=(username:string,display_name:string,role:string)=>db.users.push({id:uid(),username,display_name,role,active:true,must_change:false,created_at:now(),password:'demo'});
// Sign-in names are name@role (7 Dec 2026).
 for(const [u,n,r] of [['jaise@admin','Jaise','admin'],['jithin@manager','Jithin','manager'],['aneesh@programmer','Aneesh','programmer'],['franklin@store','Franklin','store_manager'],
  ['amal@designer','Amal','designer'],['biju@designer','Biju','designer'],['arun@designer','Arun','designer'],['kiran@designer','Kiran','designer'],
  ['stemil@accountant','Stemil','accountant'],['prasad@owner','Prasad','owner'],['naveen@owner','Naveen','owner'],
  ['rahul@operator','Rahul','operator'],['siva@operator','Siva','operator'],['jishan@operator','Jishan','operator'],['satya@operator','Satya','operator']]) mk(u,n,r);
 db.session=userByName('jaise@admin');
 const stock:[string,string,string,string,string,number][]=[
  ['FASTRACK','SS304','1.2','4x8','A0',12],['FASTRACK','SS304','1.5','4x8','A1',6],
  ['FASTRACK','MS','3','4x8','B2',2],['FASTRACK','SS316','2','5x10','C3',4],
  ['FASTRACK','ALUMINIUM','2','4x8','A3',5],
  ['PROMED','SS304','1.2','4x8','B5',3],['PROMED','MS','3','4x8','B4',9],
  ['PROMED','SS304','2','4x10','C1',1],
 ];
 for(const [company,material,thickness_mm,sheet_size,location_code,qty] of stock){
  const b=balanceOf(company,material,thickness_mm,sheet_size,location_code,true)!;
  b.available+=qty; tx('OPENING',b.id,qty,{note:'Opening stock'});
 }
 for(const [m,th,w,l,s] of [['SS304','1.2',600,1200,'L1'],['SS304','1.2',450,900,'L1'],['SS304','1.2',1000,1500,'L2'],['SS316','2',300,700,'L3'],['MS','3',800,1100,'L2']] as any[]){
  db.leftovers.push({id:uid(),name:nextLeftoverName(m,th),material:m,thickness_mm:th,width_mm:w,length_mm:l,section:s,status:'available',parent_name:null,reserved_job:null,reserved_program:null,created_by_name:'Franklin',remarks:null,closed_reason:null,created_at:now()});
 }
 const today=new Date().toISOString().slice(0,10);
 addJob({company:'FASTRACK',name:'1000-110-11',dispatch_date:today,remarks:'Kitchen panels',programs:[
  {program_no:'01',material:'SS304',thickness_mm:1.2,sheet_size:'4x8',quantity:3,priority:'Urgent'},
  {program_no:'02',material:'MS',thickness_mm:3,sheet_size:'4x8',quantity:1,priority:'Normal'}]});
 addJob({company:'PROMED',name:'2000-310-07',dispatch_date:null,remarks:'PROMED trolley frames',programs:[
  {program_no:'01',material:'SS316',thickness_mm:2,sheet_size:'5x10',quantity:2,priority:'High'}]});
 db.session=null;
}

function addJob(body:Any){
 const co=coByCode(String(body.company||'').toUpperCase());
 if(!co)fail(400,'Choose the company this job belongs to (Fastrack or PROMED)');
 const name=String(body.name||'').trim();
 if(!name)fail(400,'Job name is required (type it as printed by Lantek)');
 const list=Array.isArray(body.programs)?body.programs:[];
 if(!list.length)fail(400,'Add 1 to 100 programs');
 const job={id:uid(),name,company:co.code,company_id:co.id,dispatch_date:body.dispatch_date||null,remarks:body.remarks||null,designer:null,created_at:now(),closed_at:null,cancelled_at:null,cancel_reason:null};
 for(const p of list){
  const no=String(p.program_no||'').trim();
  if(!no)fail(400,'Program number is required');
  const mat=String(p.material||'').toUpperCase(), th=trimScale(num(p.thickness_mm)), size=String(p.sheet_size||'').toLowerCase();
  if(!db.materials.includes(mat))fail(400,`Program ${no}: unknown or retired material`);
  if(!db.thicknesses.includes(th))fail(400,`Program ${no}: unknown or retired thickness`);
  if(!db.sizes.some(s=>s.code===size))fail(400,`Program ${no}: unknown or retired size`);
  const qty=Number(p.quantity);
  if(!Number.isInteger(qty)||qty<1)fail(400,`Program ${no}: quantity must be a whole number of sheets`);
  const src=p.sheet_source==='LEFTOVER'?'LEFTOVER':'FULL';
  let leftover:Any=null;
  if(src==='LEFTOVER'){
   const ref=normaliseLeftoverName(p.leftover_ref);
   leftover=db.leftovers.find(x=>x.name===ref);
   if(!leftover)fail(400,`Program ${no}: leftover ${ref||'(none)'} does not exist`);
   if(qty!==1)fail(400,`Program ${no}: a leftover program uses exactly 1 piece`);
   if(leftover.status==='reserved'){
    if(!MANAGERS.includes(db.session.role))fail(409,`Leftover ${leftover.name} is reserved for another job. Ask a Manager or Programmer to release it.`);
    if(body.override_reserved!==true)fail(409,`Leftover ${leftover.name} is reserved for another job. Confirm the override to take it.`);
    const prev=db.programs.find(x=>x.leftover_id===leftover.id&&x.status!=='completed');
    if(prev){prev.leftover_id=null;prev.status='pending'}
    audit('LEFTOVER_RESERVATION_OVERRIDDEN',leftover.name,{taken_for:`${name} / program ${no}`});
   } else if(leftover.status!=='available') fail(409,`Leftover ${leftover.name} is not available (it is ${leftover.status})`);
   if(leftover.material!==mat||leftover.thickness_mm!==th)fail(400,`Program ${no}: leftover ${leftover.name} is ${leftover.material} ${leftover.thickness_mm} mm, not ${mat} ${th} mm`);
   leftover.status='reserved';leftover.reserved_job=name;leftover.reserved_program=no;
  }
  db.programs.push({id:uid(),job_id:job.id,program_no:no,material:mat,thickness_mm:th,sheet_size:size,sheet_source:src,
   leftover_ref:leftover?leftover.name:null,leftover_id:leftover?leftover.id:null,quantity:qty,cut_done:0,planned_minutes:minutes(p.planned_minutes)==null?null:String(minutes(p.planned_minutes)),cut_started_at:null,cut_seconds:0,
   priority:p.priority||'Normal',status:'pending',created_at:now(),completed_at:null,seq:db.programs.length,queue_rank:null});
 }
 db.jobs.push(job);
 audit('JOB_CREATED',name,{programs:list.length,company:co.code});
 return {ok:true,job_id:job.id};
}

// ---------------------------------------------------------------- views
const today = ()=>new Date().toISOString().slice(0,10);
function issuedOpen(p:Any){
 const n=db.issues.filter(i=>i.program_id===p.id).reduce((s,i)=>s+i.quantity-i.returned-i.consumed,0);
 const l=p.leftover_id&&db.leftovers.find(x=>x.id===p.leftover_id&&x.status==='issued')?1:0;
 return n+l;
}
const HOLD_KINDS=['no_sheet','program','other'];
const onHold=(p:Any)=>db.problems.some(q=>q.program_id===p.id&&!q.solved_at&&HOLD_KINDS.includes(q.kind));
function progView(p:Any){
 const j=db.jobs.find(x=>x.id===p.job_id)!;const sz=db.sizes.find(x=>x.code===p.sheet_size);
 const lo=p.leftover_id?db.leftovers.find(x=>x.id===p.leftover_id):null;
 return {...p,job_name:j.name,job_company:j.company,dispatch_date:j.dispatch_date,remarks:j.remarks,designer:j.designer,
  issued_open:issuedOpen(p),sheet_dims:sz?`${sz.width_mm} × ${sz.length_mm}`:null,on_hold:onHold(p),queue_rank:p.queue_rank??null,
  leftover_name:lo?lo.name:null,leftover_size:lo?`${lo.width_mm} x ${lo.length_mm} mm`:null,leftover_section:lo?lo.section:null};
}
// Order (field review, 8 Dec 2026): set-aside programs last, then priority, then the order the office set, then dispatch date.
function queue(){
 const open=db.programs.filter(p=>{const j=db.jobs.find(x=>x.id===p.job_id)!;return p.status!=='completed'&&!j.cancelled_at});
 const rank:Any={Urgent:1,High:2,Normal:3,Low:4};
 const rows=open.map(progView).map((x:Any)=>({...x,in_stock:db.balances.filter(b=>b.material===x.material&&Number(b.thickness_mm)===Number(x.thickness_mm)&&b.sheet_size===x.sheet_size).reduce((n,b)=>n+b.available,0),problem:(()=>{if(!db.session||!can(db.session.role,'jobs.cut'))return null;const pr=db.problems.find(q=>q.program_id===x.id&&!q.solved_at);return pr?{id:pr.id,kind:pr.kind,note:pr.note,reported_at:pr.reported_at,reported_by:pr.reported_by}:null})()})).sort((a,b)=>{
  if(a.on_hold!==b.on_hold)return a.on_hold?1:-1;
  if(rank[a.priority]!==rank[b.priority])return rank[a.priority]-rank[b.priority];
  const ar=a.queue_rank??1e9,br=b.queue_rank??1e9;if(ar!==br)return ar-br;
  const ad=a.dispatch_date||'9999-99-99',bd=b.dispatch_date||'9999-99-99';
  if(ad!==bd)return ad<bd?-1:1;
  return (a.created_at||'').localeCompare(b.created_at||'')||a.seq-b.seq;
 }).map((x,i)=>({...x,position:i+1}));
 return {items:rows,counts:{pending:rows.filter(x=>x.status==='pending').length,in_progress:rows.filter(x=>x.status==='in_progress').length,urgent:rows.filter(x=>x.priority==='Urgent').length,on_hold:rows.filter(x=>x.on_hold).length}};
}
function afterCut(p:Any,qty=1){
 p.cut_done+=qty;
 if(p.cut_done>=p.quantity){p.status='completed';p.completed_at=now()} else p.status='in_progress';
 let jobCompleted=false;
 if(p.status==='completed'){const q=db.problems.find(x=>x.program_id===p.id&&!x.solved_at);if(q){q.solved_at=now();q.solution='Cut at the laser: the program is finished';audit('LASER_PROBLEM_SOLVED',`program ${p.program_no}`,{kind:q.kind,note:'Closed when the program was finished'})}}
 if(p.status==='completed'){
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  if(!db.programs.some(x=>x.job_id===j.id&&x.status!=='completed')&&!j.closed_at){
   j.closed_at=now();jobCompleted=true;
   notify(['manager','admin','programmer'],`Cutting completed: ${j.name}`,{job_id:j.id,also:j.designer?[j.designer]:[]});
   audit('JOB_COMPLETED',j.name,{});
  }
 }
 return jobCompleted;
}

// ---------------------------------------------------------------- the router
export async function mockCall(path:string, method='GET', body?:any):Promise<any>{
 await new Promise(r=>setTimeout(r,60));            // a touch of network, so buttons feel real
 const [raw,qs] = path.split('?');
 const q = new URLSearchParams(qs||'');
 const seg = raw.split('/').filter(Boolean);
 const me = db.session;
 const need = (p:string)=>{if(!me)fail(401,'Login required');if(!can(me.role,p))fail(403,'Not permitted')};
 const pub = (u:Any)=>({id:u.id,username:u.username,display_name:u.display_name,role:u.role,must_change:u.must_change,permissions:permsFor(u.role)});
 const B = body||{};

 // ---- auth
 if(raw==='/auth/me'){ if(!me)fail(401,'Login required'); return {user:pub(me)} }
 if(raw==='/auth/login'){
  const u=userByName(String(B.username||''));
  if(!u||!u.active)fail(401,'Invalid credentials');
  db.session=u; return {user:pub(u)};
 }
 if(raw==='/auth/logout'){ db.session=null; return {ok:true} }
 if(raw==='/auth/change-password'){ return {ok:true} }

 // ---- reference data
 if(raw==='/catalog') return {companies:db.companies,locations:db.locations.filter(l=>l.active).map(l=>({code:l.code,kind:l.kind})),
  materials:db.materials,thicknesses:db.thicknesses,sizes:db.sizes.map(s=>s.code),size_details:db.sizes};
 // Racks, shelves and sections: the admin only (mirrors the real server).
 if(raw==='/catalog/admin/racks'&&method==='POST'){need('racks.manage');const rack=String(B.rack||'').trim().toUpperCase(),n=Number(B.shelves);if(!/^[A-Z]$/.test(rack))fail(400,'Rack is a single letter, e.g. D');if(!Number.isInteger(n)||n<1||n>30)fail(400,'Shelves: 1 to 30');if(db.locations.some(l=>l.rack===rack))fail(409,'That rack already exists');for(let i=0;i<n;i++)db.locations.push({code:rack+i,kind:'FULL',rack,shelf:i,active:true});return {ok:true}}
 if(seg[0]==='catalog'&&seg[1]==='admin'&&seg[2]==='racks'&&seg[4]==='shelves'&&method==='POST'){need('racks.manage');const rack=seg[3];const sh=db.locations.filter(l=>l.rack===rack);if(!sh.length)fail(404,'Rack not found');const m=Math.max(...sh.map(l=>l.shelf));const code=rack+(m+1);db.locations.push({code,kind:'FULL',rack,shelf:m+1,active:true});return {ok:true,code}}
 if(raw==='/catalog/admin/sections'&&method==='POST'){need('racks.manage');const m=Math.max(0,...db.locations.filter(l=>l.kind==='LEFTOVER').map(l=>Number(String(l.code).slice(1))||0));const code='L'+(m+1);db.locations.push({code,kind:'LEFTOVER',active:true});return {ok:true,code}}
 if(seg[0]==='catalog'&&seg[1]==='admin'&&seg[2]==='locations'&&seg[3]){need('racks.manage');const code=seg[3].toUpperCase();const l=db.locations.find(x=>x.code===code);if(!l)fail(404,'Not found');
  const n=db.balances.filter(b=>b.location_code===code).reduce((t,b)=>t+b.available+b.issued,0)+db.leftovers.filter(x=>x.section===code&&['available','reserved'].includes(x.status)).length;
  if(method==='PATCH'){if(!B.active&&n>0)fail(409,`Cannot retire ${code}: it is still in use`);l.active=!!B.active;return {ok:true}}
  if(method==='DELETE'){if(n>0)fail(409,`${code} still holds ${n} sheet(s) or leftover piece(s). Move or use them first.`);
   const used=db.balances.some(b=>b.location_code===code&&db.transactions.some(t=>t.balance_id===b.id))||db.leftovers.some(x=>x.section===code);
   if(used){l.active=false;return {ok:true,deleted:false,message:`${code} has past deliveries or cuts recorded, so it is hidden instead of deleted. Its history stays in reports.`}}
   db.locations=db.locations.filter(x=>x.code!==code);db.balances=db.balances.filter(b=>b.location_code!==code);return {ok:true,deleted:true,message:`${code} deleted.`}}}
 if(raw==='/catalog/admin') return {
  materials:db.materials.map(code=>({code,active:true,in_use:db.balances.filter(b=>b.material===code).reduce((s,b)=>s+b.available+b.issued,0)})),
  thicknesses:db.thicknesses.map(mm=>({mm,active:true,in_use:0})),
  sizes:db.sizes.map(s=>({...s,active:true,in_use:0})),
  locations:db.locations.map(l=>({...l,in_use:db.balances.filter(b=>b.location_code===l.code).reduce((s,b)=>s+b.available+b.issued,0)}))};
 if(raw==='/stock'){need('stock.view');return {items:[...db.balances].sort((a,b)=>(a.company+a.material+a.thickness_mm+a.sheet_size+a.location_code).localeCompare(b.company+b.material+b.thickness_mm+b.sheet_size+b.location_code))}}
 if(raw==='/issues'){const items=db.issues.map(i=>{const b=db.balances.find(x=>x.id===i.balance_id)!;return {...i,outstanding:i.quantity-i.returned-i.consumed,company:b.company,material:b.material,thickness_mm:b.thickness_mm,sheet_size:b.sheet_size,location_code:b.location_code}});return {items}}
 if(raw==='/transactions'){need('history.view');const qc=q.get('company'),qm=q.get('material'),qt=q.get('thickness_mm'),qz=q.get('sheet_size');
  const all=db.transactions.map(t=>{const b=db.balances.find(x=>x.id===t.balance_id);return {...t,display_name:t.actor,company:b?.company,material:b?.material,thickness_mm:b?.thickness_mm,sheet_size:b?.sheet_size,location_code:b?.location_code}});
  return {items:all.filter(t=>(!qc||t.company===qc)&&(!qm||t.material===qm)&&(qt===null||Number(t.thickness_mm)===Number(qt))&&(!qz||t.sheet_size===qz)).slice(0,150)}}
 if(raw==='/notifications'){const items=db.notifications.filter(n=>n.user_id===me?.id).slice(0,50);return {items,unread:items.filter(n=>!n.read_at).length}}
 if(seg[0]==='notifications'&&seg[2]==='read'){const n=db.notifications.find(x=>String(x.id)===seg[1]&&x.user_id===me?.id);if(n&&!n.read_at)n.read_at=now();return {ok:true}}
 if(raw==='/notifications/read'){db.notifications.filter(n=>n.user_id===me?.id).forEach(n=>n.read_at=now());return {ok:true}}
 if(raw==='/audit'){need('audit.view');const t=String(q.get('q')||'').toLowerCase();
  return {items:db.audit.filter(a=>!t||(a.action+' '+(a.target||'')+' '+(a.actor||'')).toLowerCase().includes(t)).slice(0,300).map(a=>({...a,has_photo:!!db.photos[String(a.id)]}))}}
 if(raw==='/backup/status'){need('users.manage');return {dir:'C:\\Fastrack\\backups',count:0,latest:null,recent:[]}}
 if(raw==='/users'){
  if(method==='GET'){need('users.manage');return {items:db.users.map(u=>({id:u.id,username:u.username,display_name:u.display_name,role:u.role,active:u.active,must_change:u.must_change,created_at:u.created_at})),roles:[...ROLES]}}
  need('users.manage');
  const username=String(B.username||'').toLowerCase().trim();
  if(!/^[a-z0-9._-]{3,40}$/.test(username))fail(400,'Username: 3-40 letters, numbers, dot, dash or underscore');
  if(userByName(username))fail(409,'That username already exists');
  if(String(B.display_name||'').trim().length<2)fail(400,'Name required (2-80 characters)');
  if(String(B.password||'').length<12)fail(400,'Temporary password must be at least 12 characters');
  db.users.push({id:uid(),username,display_name:String(B.display_name).trim(),role:B.role,active:true,must_change:true,created_at:now(),password:B.password});
  audit('USER_CREATED',username,{role:B.role});return {ok:true};
 }
 if(seg[0]==='users'&&seg.length===2){need('users.manage');const u=db.users.find(x=>x.id===seg[1]);if(!u)fail(404,'Not found');
  if(B.role!==undefined)u.role=B.role; if(B.active!==undefined)u.active=B.active; if(B.password)u.must_change=true;
  audit('USER_CHANGED',u.username,B);return {ok:true}}

 // ---- settings
 if(raw==='/settings'){
  if(method==='GET')return {...db.settings,levels:db.lowLevels};
  need('catalog.edit');
  for(const k of ['fit_margin_mm','low_stock_default']) if(B[k]!==undefined){
   const n=Number(B[k]); if(!Number.isInteger(n)||n<0)fail(400,`${k} must be a whole number`);
   db.settings[k]=n;
  }
  audit('SETTINGS_CHANGED','app',B);return {ok:true};
 }
 if(raw==='/settings/low-stock'){
  need('catalog.edit');
  const material=String(B.material||'').toUpperCase(),sheet_size=String(B.sheet_size||'').toLowerCase(),th=trimScale(num(B.thickness_mm));
  const i=db.lowLevels.findIndex(x=>x.material===material&&x.thickness_mm===th&&x.sheet_size===sheet_size);
  if(B.min_qty===null||B.min_qty===''){ if(i>=0)db.lowLevels.splice(i,1); audit('LOW_STOCK_CLEARED',`${material} ${th} mm ${sheet_size}`,{}); return {ok:true,cleared:true} }
  const n=Number(B.min_qty); if(!Number.isInteger(n)||n<0||n>10000)fail(400,'Minimum must be a whole number from 0 to 10000');
  if(i>=0)db.lowLevels[i].min_qty=n; else db.lowLevels.push({material,thickness_mm:th,sheet_size,min_qty:n});
  audit('LOW_STOCK_SET',`${material} ${th} mm ${sheet_size}`,{min_qty:n});return {ok:true,min_qty:n};
 }

 // ---- dashboard
 if(raw==='/dashboard'){
  need('stock.view');
  const grouped:Any={};
  for(const b of db.balances){const k=[b.company,b.material,b.thickness_mm,b.sheet_size].join('|');
   grouped[k]=grouped[k]||{company:b.company,material:b.material,thickness_mm:b.thickness_mm,sheet_size:b.sheet_size,available:0,issued:0,min_qty:minQty(b)};
   grouped[k].available+=b.available;grouped[k].issued+=b.issued}
  const low=Object.values<Any>(grouped).filter(g=>g.available<=g.min_qty&&(g.available>0||g.issued>0)).sort((a,b)=>a.available-b.available);
  const days=[...Array(7)].map((_,i)=>{const d=new Date(Date.now()-(6-i)*864e5);return d});
  const week=days.map(d=>{const key=d.toISOString().slice(0,10);
   return {label:d.toLocaleDateString('en-GB',{weekday:'short',day:'2-digit'}),
    cut:db.transactions.filter(t=>t.action==='CUT_COMPLETE'&&t.created_at.slice(0,10)===key).reduce((s,t)=>s+t.qty,0)}});
  const since=Date.now()-7*864e5,recent=db.transactions.filter((t:Any)=>new Date(t.created_at).getTime()>=since);
  const received_week=recent.filter((t:Any)=>['RECEIPT','OPENING'].includes(t.action)&&!t.voided_at).reduce((s:number,t:Any)=>s+t.qty,0);
  const used_week=recent.filter((t:Any)=>['CUT_COMPLETE','SCRAP'].includes(t.action)).reduce((s:number,t:Any)=>s+t.qty,0);
  const out:Any={received_week,used_week,role:me.role,low_stock_at:db.settings.low_stock_default,fit_margin_mm:db.settings.fit_margin_mm,
   available:db.balances.reduce((s,b)=>s+b.available,0),issued:db.balances.reduce((s,b)=>s+b.issued,0),
   leftovers:db.leftovers.filter(l=>['available','reserved'].includes(l.status)).length,low_stock:low,week};
  if(can(me.role,'approvals.view'))out.approvals={loans:db.loans.filter(l=>['requested','repay_pending'].includes(l.status)).length,
   counts:db.counts.filter(c=>c.status==='pending').length,
   owed:db.loans.filter(l=>['open','repay_pending'].includes(l.status)).reduce((s,l)=>s+l.qty-l.repaid_qty,0)};
  if(can(me.role,'jobs.view'))out.jobs={open_jobs:db.jobs.filter(j=>!j.closed_at&&!j.cancelled_at).length,
   programs_waiting:db.programs.filter(p=>p.status!=='completed').length,
   due_today:db.jobs.filter(j=>!j.closed_at&&!j.cancelled_at&&j.dispatch_date&&j.dispatch_date<=today()).length};
  return out;
 }

 // ---- stock movements
 if(raw==='/stock/receipt'){
  need(B.opening?'stock.opening':'stock.receive');
  // One line, or a whole delivery {company, note, opening, lines:[...]}: all lines are checked before any is saved.
  const lines:Any[]=Array.isArray(B.lines)?B.lines.map((l:Any)=>({...l,company:B.company})):[B];
  if(!lines.length||lines.length>50)fail(400,'A delivery has 1 to 50 lines');
  lines.forEach((l,i)=>{const pre=lines.length>1?`Line ${i+1}: `:'';const q=Number(l.quantity);if(!Number.isInteger(q)||q<1)fail(400,pre+'Positive quantity required');
   // Same check as the server: company, active material, thickness, size and a full-sheet rack.
   const th=String(Number(l.thickness_mm)),rack=String(l.location_code||'').toUpperCase();
   if(!coByCode(l.company)||!db.materials.includes(String(l.material).toUpperCase())||!db.thicknesses.some(t=>String(Number(t))===th)||!db.sizes.some(x=>x.code===String(l.sheet_size))
    ||!db.locations.some(x=>x.code===rack&&x.kind==='FULL'&&x.active))fail(400,pre+'Invalid or retired material, thickness, size or stock location')});
  const balances=lines.map(l=>{const b=balanceOf(l.company,String(l.material).toUpperCase(),l.thickness_mm,String(l.sheet_size),String(l.location_code).toUpperCase(),true)!;
   b.available+=Number(l.quantity);b.updated_at=now();tx(B.opening?'OPENING':'RECEIPT',b.id,Number(l.quantity),{note:B.note||null});return b});
  return {ok:true,balance:balances[0],balances,sheets:lines.reduce((a,l)=>a+Number(l.quantity),0)};
 }
 if(raw==='/stock/issue'){
  need('stock.issue');
  const qty=Number(B.quantity),job=String(B.job_number||'').trim();
  if(!Number.isInteger(qty)||qty<1||!job)fail(400,'Quantity and job number required');
  const b=balanceOf(B.company,String(B.material).toUpperCase(),B.thickness_mm,String(B.sheet_size),String(B.location_code).toUpperCase());
  if(!b||b.available<qty)fail(409,'Insufficient available stock');
  b.available-=qty;b.issued+=qty;b.updated_at=now();
  const i={id:uid(),balance_id:b.id,job_number:job,nest_reference:B.nest_reference||null,quantity:qty,returned:0,consumed:0,scrapped:0,program_id:null,created_at:now()};
  db.issues.unshift(i);tx('ISSUE',b.id,qty,{issue_id:i.id,job_number:job});
  return {ok:true,issue_id:i.id,balance:b};
 }
 if(raw==='/stock/return'||raw==='/stock/complete'){
  need('stock.settle');
  const i=db.issues.find(x=>x.id===B.issue_id);if(!i)fail(404,'Issue not found');
  const qty=Number(B.quantity);
  if(raw==='/stock/complete'&&qty!==1)fail(400,'Confirm one cut sheet at a time');
  if(i.quantity-i.returned-i.consumed<qty)fail(409,'Quantity exceeds issued sheets');
  const b=db.balances.find(x=>x.id===i.balance_id)!;
  if(raw==='/stock/return'){i.returned+=qty;b.available+=qty} else i.consumed+=qty;
  b.issued-=qty;b.updated_at=now();
  tx(raw==='/stock/return'?'RETURN':'CUT_COMPLETE',b.id,qty,{issue_id:i.id,job_number:i.job_number});
  return {ok:true,issue_id:i.id,balance:b};
 }
 if(seg[0]==='stock'&&seg[1]==='receipt'&&seg[3]==='void'){
  need('stock.void');
  const t=db.transactions.find(x=>String(x.id)===seg[2]&&['RECEIPT','OPENING'].includes(x.action));
  if(!t)fail(404,'Receipt not found');
  if(t.voided_at)fail(409,'This receipt was already corrected');
  const reason=String(B.reason||'').trim(); if(reason.length<3)fail(400,'Give a reason for the correction');
  const b=db.balances.find(x=>x.id===t.balance_id)!;
  if(b.available<t.qty)fail(409,'Those sheets are no longer on that rack (they were issued or moved). Use a stock count instead.');
  b.available-=t.qty;b.updated_at=now();
  t.voided_at=now();t.void_reason=reason;
  tx('RECEIPT_VOID',b.id,t.qty,{note:reason});
  audit('RECEIPT_VOIDED',String(t.id),{qty:t.qty,reason});
  return {ok:true,balance:b};
 }

 // ---- jobs
 if(raw==='/jobs/queue'){need('jobs.view');return queue()}
 // The office sets the cutting order: up, down, or to the top (mirrors the real server).
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='move'){
  need('jobs.edit');const to=String(B.to||'');if(!['up','down','top'].includes(to))fail(400,'Move up, down or to the top');
  const rows=queue().items.filter((x:Any)=>!x.on_hold),i=rows.findIndex((x:Any)=>x.id===seg[2]);
  if(i<0)fail(db.problems.some(q=>q.program_id===seg[2]&&!q.solved_at)?409:404,db.problems.some(q=>q.program_id===seg[2]&&!q.solved_at)?'This program is set aside with a problem from the laser. Mark the problem solved first.':'Program not in the queue');
  const me_=rows[i],k=to==='up'?i-1:to==='down'?i+1:0;
  if(k<0||k>=rows.length||k===i)fail(409,to==='down'?'Already last in the queue':'Already first in the queue');
  const other=rows[k];
  let pri=me_.priority;const prog=db.programs.find(x=>x.id===me_.id)!;
  if(other.priority!==me_.priority){pri=other.priority;prog.priority=pri}
  const group=rows.filter((x:Any)=>x.id!==me_.id&&x.priority===pri),at=group.findIndex((x:Any)=>x.id===other.id);
  group.splice(to==='down'?at+1:at,0,me_);group.forEach((x:Any,n:number)=>{db.programs.find(y=>y.id===x.id)!.queue_rank=n+1});
  audit('QUEUE_ORDER_CHANGED',`${me_.job_name} / program ${me_.program_no}`,{move:to});return {ok:true,priority:pri};
 }
 // Problems reported from the laser (mirrors the real server).
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='problem'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');const j=db.jobs.find(x=>x.id===p.job_id)!;
  const K:Any={no_sheet:'Sheet not in the rack',program:'Problem with the program',machine:'Machine problem',website:'Problem with this website',other:'Other problem'};
  const kind=String(B.kind||''),note=String(B.note||'').trim();if(!K[kind])fail(400,'Choose what the problem is');if(kind==='other'&&note.length<3)fail(400,'Say what the problem is');
  if(db.problems.some(q=>q.program_id===p.id&&!q.solved_at))fail(409,'A problem is already reported for this program. The office has been told.');
  const row={id:db.problems.length+1,program_id:p.id,kind,note:note||null,reported_at:now(),reported_by:me.display_name,reporter:me.username,solved_at:null};db.problems.push(row);
  const hold=HOLD_KINDS.includes(kind);
  notify(['manager','admin','programmer'],`Laser stopped: ${K[kind]}. Job ${j.name}, program ${p.program_no}${note?` (${note})`:''}${hold?'. It is set aside; the laser carries on with the next program.':''}`,{job_id:j.id,problem_id:row.id});audit('LASER_PROBLEM',`${j.name} / program ${p.program_no}`,{kind,note});return {ok:true,id:row.id,on_hold:hold};
 }
 if(raw==='/jobs/problems'){need('jobs.edit');const K:Any={no_sheet:'Sheet not in the rack',program:'Problem with the program',machine:'Machine problem',website:'Problem with this website',other:'Other problem'};
  return {items:db.problems.filter(q=>!q.solved_at).map(q=>{const p=db.programs.find(x=>x.id===q.program_id)!;const j=db.jobs.find(x=>x.id===p.job_id)!;return {...q,label:K[q.kind],program_no:p.program_no,material:p.material,thickness_mm:p.thickness_mm,sheet_size:p.sheet_size,job_name:j.name}})}}
 if(seg[0]==='jobs'&&seg[1]==='problems'&&seg[3]==='solve'){
  need('jobs.edit');const q=db.problems.find(x=>String(x.id)===seg[2]);if(!q)fail(404,'Problem not found');if(q.solved_at)fail(409,'This problem is already marked solved');
  q.solved_at=now();q.solved_by=me.display_name;q.solution=String(B.note||'').trim()||null;const u=db.users.find((x:Any)=>x.username===q.reporter);if(u)db.notifications.unshift({id:++db.seq.note,user_id:u.id,message:`Solved: the problem on program ${db.programs.find(x=>x.id===q.program_id)!.program_no}${q.solution?`. ${q.solution}`:''}`,job_id:null,problem_id:q.id,created_at:now(),read_at:null});return {ok:true};
 }
 if(seg[0]==='jobs'&&seg[1]==='problems'&&seg.length===3&&method==='GET'){need('jobs.cut');const K:Any={no_sheet:'Sheet not in the rack',program:'Problem with the program',machine:'Machine problem',website:'Problem with this website',other:'Other problem'};
  const x=db.problems.find(q=>String(q.id)===seg[2]);if(!x)fail(404,'Problem not found');const p=db.programs.find(y=>y.id===x.program_id)!,j=db.jobs.find(y=>y.id===p.job_id)!;
  return {...x,label:K[x.kind],solved_by:x.solved_by||null,solution:x.solution||null,program_no:p.program_no,material:p.material,thickness_mm:p.thickness_mm,sheet_size:p.sheet_size,quantity:p.quantity,cut_done:p.cut_done,status:p.status,job_id:j.id,job_name:j.name,dispatch_date:j.dispatch_date,cancelled_at:j.cancelled_at,company:j.company,designer:j.designer}}
 if(raw==='/jobs/designers'){return {items:db.users.filter(u=>u.role==='designer'&&u.active).map(u=>({id:u.id,display_name:u.display_name}))}}
 if(raw==='/jobs/check'){const nos=(B.program_nos||[]).map((x:any)=>String(x).trim()).filter(Boolean);
  return {duplicates:db.programs.filter(p=>p.status!=='completed'&&nos.includes(p.program_no)).map(p=>({program_no:p.program_no,job_name:db.jobs.find(j=>j.id===p.job_id)!.name}))}}
 if(raw==='/jobs'&&method==='GET'){
  need('jobs.view');
  const state=q.get('state')||'open',term=String(q.get('q')||'').toLowerCase();
  const list=db.jobs.filter(j=>{
   if(state==='cancelled')return !!j.cancelled_at;
   if(j.cancelled_at)return false;
   return state==='done'?!!j.closed_at:!j.closed_at;
  }).filter(j=>!term||j.name.toLowerCase().includes(term)).filter(j=>q.get('mine')!=='1'||j.designer===me?.display_name);
  return {items:list.map(j=>({...j,programs:db.programs.filter(p=>p.job_id===j.id).map(progView)}))};
 }
 if(seg[0]==='jobs'&&seg.length===2&&method==='GET'){need('jobs.view');const j=db.jobs.find(x=>x.id===seg[1]);if(!j)fail(404,'Job not found');return {job:{...j,programs:db.programs.filter(p=>p.job_id===j.id).map(progView)}}}
 if(raw==='/jobs'&&method==='POST'){need('jobs.edit');return addJob(B)}
 if(seg[0]==='jobs'&&seg[2]==='programs'&&method==='POST'){
  need('jobs.edit');const j=db.jobs.find(x=>x.id===seg[1]);if(!j)fail(404,'Job not found');
  addJob({company:j.company,name:j.name,programs:B.programs,override_reserved:B.override_reserved});
  // addJob created a second job row; merge its programs into this one instead
  const extra=db.jobs.pop()!;
  db.programs.filter(p=>p.job_id===extra.id).forEach(p=>p.job_id=j.id);
  j.closed_at=null;return {ok:true};
 }
 if(seg[0]==='jobs'&&seg.length===2&&method==='PATCH'){
  need('jobs.edit');const j=db.jobs.find(x=>x.id===seg[1]);if(!j)fail(404,'Job not found');
  if(B.name!==undefined)j.name=String(B.name).trim();
  if(B.dispatch_date!==undefined)j.dispatch_date=B.dispatch_date||null;
  if(B.remarks!==undefined)j.remarks=B.remarks||null;
  if(B.company!==undefined){const c=coByCode(String(B.company).toUpperCase());if(!c)fail(400,'Unknown company');j.company=c.code;j.company_id=c.id}
  audit('JOB_CHANGED',j.name,B);return {ok:true};
 }
 if(seg[0]==='jobs'&&seg[2]==='cancel'){
  need('jobs.edit');const j=db.jobs.find(x=>x.id===seg[1]);if(!j)fail(404,'Job not found');
  const reason=String(B.reason||'').trim();if(reason.length<3)fail(400,'Give a reason for cancelling');
  const progs=db.programs.filter(p=>p.job_id===j.id);
  if(progs.some(p=>p.cut_done>0))fail(409,'Sheets are already cut for this job. Reduce the sheet count of its programs instead.');
  if(progs.some(p=>issuedOpen(p)>0))fail(409,'Sheets are issued to this job. Return them to stock first.');
  j.cancelled_at=now();j.cancel_reason=reason;
  progs.forEach(p=>{if(p.leftover_id){const l=db.leftovers.find(x=>x.id===p.leftover_id);if(l&&l.status==='reserved'){l.status='available';l.reserved_job=null;l.reserved_program=null}}});
  audit('JOB_CANCELLED',j.name,{reason});return {ok:true};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg.length===3&&method==='PATCH'){
  need('jobs.edit');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;if(j.cancelled_at)fail(409,'This job was cancelled');const what=`${j.name} / program ${p.program_no}`;
  if(!['priority','quantity','program_no','material','thickness_mm','sheet_size','planned_minutes'].some(k=>B[k]!==undefined)&&B.solve_problem!==true)fail(400,'Nothing to change');
  {const pm=minutes(B.planned_minutes);if(pm!==undefined){p.planned_minutes=pm==null?null:String(pm);audit('PROGRAM_CHANGED',what,{planned_minutes:{to:pm}})}}
  if(B.priority!==undefined&&!['Urgent','High','Normal','Low'].includes(B.priority))fail(400,'Priority must be Urgent, High, Normal or Low');
  const no=B.program_no!==undefined?String(B.program_no).trim():undefined;if(no!==undefined&&!no)fail(400,'Program number is required');
  if(B.quantity!==undefined&&(!Number.isInteger(B.quantity)||B.quantity<1||B.quantity>1000))fail(400,'Sheets must be a whole number from 1 to 1000');
  if(B.priority!==undefined&&B.priority!==p.priority){audit('PRIORITY_CHANGED',what,{from:p.priority,to:B.priority});p.priority=B.priority;p.queue_rank=null}
  const mat=B.material!==undefined?String(B.material).toUpperCase():p.material,th=B.thickness_mm!==undefined?trimScale(num(B.thickness_mm)):p.thickness_mm,size=B.sheet_size!==undefined?String(B.sheet_size).toLowerCase():p.sheet_size;
  const changed:Any={};
  if(mat!==p.material||th!==p.thickness_mm||size!==p.sheet_size){
   if(p.status==='completed')fail(409,'This program is already cut');
   if(p.cut_done>0||issuedOpen(p)>0||db.issues.some(i=>i.program_id===p.id&&i.consumed>0))fail(409,'Sheets of this program are already cut or taken, so its sheet cannot change. Add a new program for the corrected sheet.');
   if(p.sheet_source==='LEFTOVER')fail(409,'This program uses a kept leftover. Add a new program for the corrected sheet.');
   if(!db.materials.includes(mat))fail(400,'Unknown or retired material');if(!db.thicknesses.includes(th))fail(400,'Unknown or retired thickness');if(!db.sizes.some(x=>x.code===size))fail(400,'Unknown or retired size');
   changed.sheet={from:`${p.material} ${p.thickness_mm} mm ${p.sheet_size}`,to:`${mat} ${th} mm ${size}`};p.material=mat;p.thickness_mm=th;p.sheet_size=size}
  if(no!==undefined&&no!==p.program_no){changed.program_no={from:p.program_no,to:no};p.program_no=no}
  if(Object.keys(changed).length)audit('PROGRAM_CHANGED',what,changed);
  if(B.quantity!==undefined&&B.quantity!==p.quantity){const qn=B.quantity;
   if(p.sheet_source==='LEFTOVER')fail(409,'A leftover program uses exactly 1 piece');
   if(p.status==='completed')fail(409,'This program is already cut. Use Reopen to add a sheet.');
   if(qn<p.cut_done+issuedOpen(p))fail(409,`Cannot go below ${p.cut_done+issuedOpen(p)} sheet(s): that many are already cut or issued`);
   audit('QUANTITY_CHANGED',what,{from:p.quantity,to:qn});p.quantity=qn;if(qn===p.cut_done)afterCut(p,0)}
  let solved=false;
  if(B.solve_problem===true){const q=db.problems.find(x=>x.program_id===p.id&&!x.solved_at);
   if(q){q.solved_at=now();q.solution='Program corrected';solved=true;const u=db.users.find((x:Any)=>x.username===q.reporter);
    if(u)db.notifications.unshift({id:++db.seq.note,user_id:u.id,message:`Solved: problem on job ${j.name}, program ${p.program_no}. The program was corrected and is back in the queue.`,created_at:now(),read_at:null});audit('LASER_PROBLEM_SOLVED',what,{kind:q.kind,note:'Program corrected'})}}
  return {ok:true,problem_solved:solved};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='sheets'){
  need('jobs.view');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  return {items:db.balances.filter(b=>b.material===p.material&&b.thickness_mm===p.thickness_mm&&b.sheet_size===p.sheet_size&&b.available>0)
   .map(b=>({company:b.company,location_code:b.location_code,available:b.available,job_company:j.company,cross_company:!!j.company&&j.company!==b.company}))
   .sort((a,b)=>Number(a.cross_company)-Number(b.cross_company)||a.location_code.localeCompare(b.location_code)),
   leftovers:db.leftovers.filter(l=>l.material===p.material&&Number(l.thickness_mm)===Number(p.thickness_mm)&&(l.status==='available'||(['reserved','issued'].includes(l.status)&&l.id===p.leftover_id)))
    .map(l=>({name:l.name,width_mm:l.width_mm,length_mm:l.length_mm,section:l.section,planned:l.id===p.leftover_id}))
    .sort((a,b)=>Number(b.planned)-Number(a.planned)||a.width_mm*a.length_mm-b.width_mm*b.length_mm),
   // Bigger sheets of the same material and thickness, when the planned size is out (turned or not).
   other_sizes:(()=>{const ps=db.sizes.find(x=>x.code===p.sheet_size)!;return db.balances.filter(b=>b.material===p.material&&b.thickness_mm===p.thickness_mm&&b.sheet_size!==p.sheet_size&&b.available>0)
    .map(b=>({b,s:db.sizes.find(x=>x.code===b.sheet_size)!})).filter(({s})=>s&&((s.width_mm>=ps.width_mm&&s.length_mm>=ps.length_mm)||(s.width_mm>=ps.length_mm&&s.length_mm>=ps.width_mm)))
    .map(({b,s})=>({company:b.company,location_code:b.location_code,available:b.available,sheet_size:b.sheet_size,width_mm:s.width_mm,length_mm:s.length_mm,cross_company:!!j.company&&j.company!==b.company}))
    .sort((a,b)=>Number(a.cross_company)-Number(b.cross_company)||a.width_mm*a.length_mm-b.width_mm*b.length_mm||a.location_code.localeCompare(b.location_code))})()};
 }
 // One step at the laser: stock goes down only when the cut is confirmed (mirrors the real server).
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='timer'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');const a=String(B.action||'');if(!['start','pause'].includes(a))fail(400,'Start or pause');
  const j=db.jobs.find(x=>x.id===p.job_id)!;if(j.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'This program is already cut');
  if(a==='start'){for(const o of db.programs)if(o.id!==p.id&&o.cut_started_at)addLaserTime(o,false);if(!p.cut_started_at)p.cut_started_at=now()}else addLaserTime(p,false);
  return {ok:true,cut_started_at:p.cut_started_at,cut_seconds:p.cut_seconds||0}}
 // The photo of a ruined sheet (the preview has no server: a small JPEG kept with the data).
 if(seg[0]==='preview-photo'&&method==='POST'){need('jobs.cut');const id=String(seg[1]),a=db.audit.find(x=>String(x.id)===id&&x.action==='SHEET_SCRAPPED');if(!a)fail(404,'Ruined sheet not found');
  if(a.actor!==me.display_name)fail(403,'Only the person who reported the ruined sheet can add its photo');if(db.photos[id])fail(409,'This ruined sheet already has a photo');
  const d=String(B.data||'');if(!/^data:image\/jpeg;base64,/.test(d)||d.length>400000)fail(400,'Send a JPEG photo');
  db.photos[id]=d;for(const k of Object.keys(db.photos).sort((x,y)=>Number(y)-Number(x)).slice(20))delete db.photos[k];audit('RUINED_PHOTO_ADDED',id,{bytes:d.length});return {ok:true}}
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='cut-done'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  if(j.cancelled_at)fail(409,'This job was cancelled');if(p.status==='completed')fail(409,'All sheets for this program are already cut');
  const source=String(B.source||'').toUpperCase(),ruined=B.ruined===true,reason=ruined?String(B.reason||'').trim():'';
  if(ruined&&reason.length<3)fail(400,'Give a reason for the ruined sheet');
  let used='',cross=false,loan_id:string|null=null,otherSize:string|null=null;
  const useIssue=()=>{const i=db.issues.filter(x=>x.program_id===p.id&&x.quantity-x.returned-x.consumed>0).sort((a,b)=>a.created_at.localeCompare(b.created_at))[0];
   i.consumed+=1;if(ruined)i.scrapped+=1;const b=db.balances.find(x=>x.id===i.balance_id)!;b.issued-=1;b.updated_at=now();
   tx(ruined?'SCRAP':'CUT_COMPLETE',b.id,1,{issue_id:i.id,job_number:j.name,...(ruined?{note:'Failed cut: '+reason}:{})})};
  if(issuedOpen(p)>0&&source!=='LEFTOVER'&&db.issues.some(x=>x.program_id===p.id&&x.quantity-x.returned-x.consumed>0)){useIssue();used='the sheet already taken'}
  else if(source==='FULL'){
   const co=coByCode(String(B.company||'').toUpperCase());if(!co)fail(400,'Choose the rack the sheet came from');
   cross=!!j.company_id&&j.company_id!==co.id;
   if(cross&&B.confirm_cross_company!==true)fail(409,`That rack belongs to ${co.code}, but this job is for ${j.company}. Confirm to record it as borrowing between the companies.`);
   const size=B.sheet_size===undefined||B.sheet_size===null||B.sheet_size===''?p.sheet_size:String(B.sheet_size).toLowerCase();
   if(size!==p.sheet_size){const s1=db.sizes.find(x=>x.code===size),ps=db.sizes.find(x=>x.code===p.sheet_size)!;
    if(!s1||!((s1.width_mm>=ps.width_mm&&s1.length_mm>=ps.length_mm)||(s1.width_mm>=ps.length_mm&&s1.length_mm>=ps.width_mm)))fail(400,`A ${size} sheet is not big enough for a ${p.sheet_size} program`)}
   const loc=String(B.location_code).toUpperCase(),b=balanceOf(co.code,p.material,p.thickness_mm,size,loc);
   if(!b||b.available<1)fail(409,'Not enough of that sheet on that rack');
   b.available-=1;b.issued+=1;const i={id:uid(),balance_id:b.id,job_number:j.name,nest_reference:p.program_no,quantity:1,returned:0,consumed:0,scrapped:0,program_id:p.id,created_at:now()};
   db.issues.unshift(i);tx('ISSUE',b.id,1,{issue_id:i.id,job_number:j.name});useIssue();used=`rack ${loc}`;
   if(size!==p.sheet_size){otherSize=size;used=`a ${size} sheet from rack ${loc}`;audit('CUT_ON_OTHER_SIZE',`${j.name} / program ${p.program_no}`,{planned:p.sheet_size,used:size,rack:loc,ruined})}
   if(cross){const l={id:uid(),lender:co.code,borrower:j.company,lender_id:co.id,borrower_id:j.company_id,material:p.material,thickness_mm:p.thickness_mm,sheet_size:size,qty:1,repaid_qty:0,repay_pending_qty:0,status:'open',from_laser:true,
     reason:`Taken at the laser for job ${j.name} (program ${p.program_no})`,note:null,requested_by:me.display_name,requested_at:now(),decided_by:me.display_name,decided_at:now(),self_approved:true,location_out:loc,repay_location:null,decision_note:null,closed_at:null};
    db.loans.unshift(l);loan_id=l.id;notify(['manager','admin','programmer'],`Borrowed at the laser: ${j.company} took 1 x ${p.material} ${p.thickness_mm} mm ${p.sheet_size} from ${co.code} (rack ${loc}) for job ${j.name}`)}
  }else if(source==='LEFTOVER'){
   const name=normaliseLeftoverName(B.leftover);if(!name)fail(400,'Type the leftover name written on the piece, e.g. FT-SS1-4');
   const l=db.leftovers.find(x=>x.name.toUpperCase()===name);if(!l)fail(404,`No leftover called ${name}`);
   if(l.material!==p.material||Number(l.thickness_mm)!==Number(p.thickness_mm))fail(409,`${l.name} is ${l.material} ${l.thickness_mm} mm, but this program needs ${p.material} ${p.thickness_mm} mm`);
   const other=db.programs.find(x=>x.leftover_id===l.id&&x.id!==p.id&&x.status!=='completed');if(other)fail(409,`${l.name} is kept for another job. Ask the Programmer, or use another piece.`);
   if(!['available','reserved','issued'].includes(l.status))fail(409,`${l.name} is already ${l.status}`);
   l.status=ruined?'scrapped':'used';l.closed_reason=ruined?'Failed cut: '+reason:'cut';l.section=null;if(p.leftover_id===l.id)p.leftover_id=null;used=l.name;
  }else fail(400,'Say whether a full sheet or a leftover was cut');
  if(ruined){if(p.status==='pending')p.status='in_progress';audit('SHEET_SCRAPPED',`${j.name} / program ${p.program_no}`,{reason,from:used});const ruined_id=db.audit[0].id;addLaserTime(p,true);
   notify(['manager','admin','programmer'],`Sheet ruined at the laser: ${j.name} program ${p.program_no}, from ${used} (${reason})`);
   return {ok:true,ruined:true,ruined_id,cut_done:p.cut_done,quantity:p.quantity,status:p.status,used,other_size:otherSize,cross_company:cross,loan_id}}
  if(B.out_of_order===true)audit('CUT_OUT_OF_ORDER',`${j.name} / program ${p.program_no}`,{used});
  const done=afterCut(p);addLaserTime(p,p.status!=='completed');
  return {ok:true,cut_done:p.cut_done,quantity:p.quantity,status:p.status,job_completed:done,used,other_size:otherSize,cross_company:cross,loan_id};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='issue'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  if(j.cancelled_at)fail(409,'This job was cancelled');
  if(p.status==='completed')fail(409,'This program is already cut');
  if(p.sheet_source==='LEFTOVER'){
   const l=db.leftovers.find(x=>x.id===p.leftover_id);
   if(!l||l.status!=='reserved')fail(409,'The leftover for this program is not available to issue');
   l.status='issued';p.status='in_progress';return {ok:true,leftover:true};
  }
  const qty=Number(B.quantity)||1;
  const need_=p.quantity-p.cut_done-issuedOpen(p);
  if(qty>need_)fail(409,need_>0?`Only ${need_} more sheet(s) are needed for this program`:'Enough sheets are already issued for this program');
  const co=coByCode(String(B.company||'').toUpperCase());if(!co)fail(400,'Unknown company');
  const cross=!!j.company_id&&j.company_id!==co.id;
  if(cross&&B.confirm_cross_company!==true)fail(409,`That rack belongs to ${co.code}, but this job is for ${j.company}. Confirm to record it as borrowing between the companies.`);
  const b=balanceOf(co.code,p.material,p.thickness_mm,p.sheet_size,String(B.location_code).toUpperCase());
  if(!b||b.available<qty)fail(409,'Not enough of that sheet on that rack');
  b.available-=qty;b.issued+=qty;b.updated_at=now();
  const i={id:uid(),balance_id:b.id,job_number:j.name,nest_reference:p.program_no,quantity:qty,returned:0,consumed:0,scrapped:0,program_id:p.id,created_at:now()};
  db.issues.unshift(i);tx('ISSUE',b.id,qty,{issue_id:i.id,job_number:j.name});
  if(p.status==='pending')p.status='in_progress';
  let loan_id=null;
  if(cross){
   const l={id:uid(),lender:co.code,borrower:j.company,lender_id:co.id,borrower_id:j.company_id,material:p.material,thickness_mm:p.thickness_mm,
    sheet_size:p.sheet_size,qty,repaid_qty:0,repay_pending_qty:0,status:'open',from_laser:true,
    reason:`Taken at the laser for job ${j.name} (program ${p.program_no})`,note:null,
    requested_by:me.display_name,requested_at:now(),decided_by:me.display_name,decided_at:now(),self_approved:false,
    location_out:String(B.location_code).toUpperCase(),repay_location:null,decision_note:null,closed_at:null};
   db.loans.unshift(l);loan_id=l.id;
   audit('LOAN_FROM_LASER',`${j.company} from ${co.code}`,{qty,material:p.material,job:j.name,rack:l.location_out});
   notify(['manager','admin','programmer'],`Borrowed at the laser: ${j.company} took ${qty} x ${p.material} ${p.thickness_mm} mm ${p.sheet_size} from ${co.code} (rack ${l.location_out}) for job ${j.name}`);
  }
  return {ok:true,issue_id:i.id,cross_company:cross,loan_id};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='cut'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  if(p.status==='completed')fail(409,'This program is already cut');
  if(p.sheet_source==='LEFTOVER'){
   const l=db.leftovers.find(x=>x.id===p.leftover_id);
   if(!l||l.status!=='issued')fail(409,'Take the leftover for this program first');
   l.status='used';l.closed_reason='cut';l.section=null;
   const done=afterCut(p);return {ok:true,cut_done:p.cut_done,quantity:p.quantity,status:p.status,job_completed:done};
  }
  const i=db.issues.filter(x=>x.program_id===p.id&&x.quantity-x.returned-x.consumed>0).sort((a,b)=>a.created_at.localeCompare(b.created_at))[0];
  if(!i)fail(409,'Issue a sheet for this program first');
  i.consumed+=1;
  const b=db.balances.find(x=>x.id===i.balance_id)!;b.issued-=1;b.updated_at=now();
  tx('CUT_COMPLETE',b.id,1,{issue_id:i.id,job_number:j.name});
  const done=afterCut(p);
  return {ok:true,cut_done:p.cut_done,quantity:p.quantity,status:p.status,job_completed:done};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='scrap'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  const reason=String(B.reason||'').trim();if(reason.length<3)fail(400,'Give a reason for scrapping the sheet');
  if(p.sheet_source==='LEFTOVER'){
   const l=db.leftovers.find(x=>x.id===p.leftover_id);
   if(!l||l.status!=='issued')fail(409,'Take the leftover for this program first');
   l.status='scrapped';l.closed_reason='Failed cut: '+reason;l.section=null;p.status='pending';
   audit('SHEET_SCRAPPED',`${j.name} / program ${p.program_no}`,{reason,leftover:l.name});
   return {ok:true,leftover:true,message:`${l.name} is scrapped. Ask the Programmer for another piece or a full sheet.`};
  }
  const i=db.issues.filter(x=>x.program_id===p.id&&x.quantity-x.returned-x.consumed>0).sort((a,b)=>a.created_at.localeCompare(b.created_at))[0];
  if(!i)fail(409,'No issued sheet to scrap. Issue a sheet first.');
  i.consumed+=1;i.scrapped+=1;
  const b=db.balances.find(x=>x.id===i.balance_id)!;b.issued-=1;b.updated_at=now();
  tx('SCRAP',b.id,1,{issue_id:i.id,job_number:j.name,note:'Failed cut: '+reason});
  audit('SHEET_SCRAPPED',`${j.name} / program ${p.program_no}`,{reason,sheets_still_needed:p.quantity-p.cut_done});
  notify(['manager','admin','programmer'],`Sheet scrapped at the laser: ${j.name} program ${p.program_no} (${reason})`);
  return {ok:true,cut_done:p.cut_done,quantity:p.quantity,message:'Sheet scrapped and taken out of stock. Issue a replacement sheet to carry on.'};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='return'){
  need('jobs.cut');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  const j=db.jobs.find(x=>x.id===p.job_id)!;
  if(p.sheet_source==='LEFTOVER'){
   const l=db.leftovers.find(x=>x.id===p.leftover_id);
   if(!l||l.status!=='issued')fail(409,'The leftover is not issued');
   l.status='reserved';p.status='pending';return {ok:true};
  }
  let left=Number(B.quantity)||1;
  const open=db.issues.filter(x=>x.program_id===p.id&&x.quantity-x.returned-x.consumed>0).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  if(open.reduce((s,i)=>s+i.quantity-i.returned-i.consumed,0)<left)fail(409,'Quantity exceeds sheets issued for this program');
  for(const i of open){ if(!left)break;
   const take=Math.min(left,i.quantity-i.returned-i.consumed);i.returned+=take;
   const b=db.balances.find(x=>x.id===i.balance_id)!;b.issued-=take;b.available+=take;b.updated_at=now();
   tx('RETURN',b.id,take,{issue_id:i.id,job_number:j.name});left-=take}
  if(issuedOpen(p)===0&&p.cut_done===0)p.status='pending';
  return {ok:true};
 }
 if(seg[0]==='jobs'&&seg[1]==='programs'&&seg[3]==='reopen'){
  need('jobs.reopen');const p=db.programs.find(x=>x.id===seg[2]);if(!p)fail(404,'Program not found');
  if(p.status!=='completed')fail(409,'Only a completed program can be reopened');
  if(p.sheet_source==='LEFTOVER')fail(409,'A leftover piece is used up. Add a new program for the extra sheet.');
  const reason=String(B.reason||'').trim();if(reason.length<3)fail(400,'Give a reason for reopening');
  p.status='in_progress';p.quantity=p.cut_done+1;p.completed_at=null;
  const j=db.jobs.find(x=>x.id===p.job_id)!;j.closed_at=null;
  audit('PROGRAM_REOPENED',`${j.name} / program ${p.program_no}`,{reason});return {ok:true};
 }

 // ---- leftovers
 if(raw==='/leftovers/sections'){return {items:db.locations.filter(l=>l.kind==='LEFTOVER'&&l.active)
  .map(l=>({code:l.code,pieces:db.leftovers.filter(x=>x.section===l.code&&['available','reserved'].includes(x.status)).length}))}}
 if(raw.startsWith('/leftovers/fit')){
  need('stock.view');
  const w=Number(q.get('width')),l=Number(q.get('length'));
  if(!(w>=20&&l>=20))fail(400,'Part width and length in mm (20 to 6000)');
  const mParam=q.get('margin');
  const m=mParam!==null&&Number.isInteger(Number(mParam))&&Number(mParam)>=0?Number(mParam):db.settings.fit_margin_mm;
  const W=w+m,L=l+m,mat=q.get('material'),th=q.get('thickness');
  const items=db.leftovers.filter(x=>x.status==='available'
   &&((x.width_mm>=W&&x.length_mm>=L)||(x.width_mm>=L&&x.length_mm>=W))
   &&(!mat||x.material===mat)&&(!th||x.thickness_mm===trimScale(num(th))))
   .map(x=>({...x,turned:!(x.width_mm>=W&&x.length_mm>=L)}))
   .sort((a,b)=>a.width_mm*a.length_mm-b.width_mm*b.length_mm);
  return {items,margin_mm:m,part:{width_mm:w,length_mm:l}};
 }
 if(raw.startsWith('/leftovers')&&method==='GET'&&seg.length===1){
  need('stock.view');
  const closed=q.get('state')==='closed',mat=q.get('material'),th=q.get('thickness'),term=String(q.get('q')||'').toUpperCase(),nterm=normaliseLeftoverName(term);
  const items=db.leftovers.filter(x=>closed?['used','scrapped'].includes(x.status):['available','reserved','issued'].includes(x.status))
   .filter(x=>(!mat||x.material===mat)&&(!th||x.thickness_mm===trimScale(num(th)))&&(!term||x.name.includes(term)||(!!nterm&&x.name.includes(nterm))))
   .sort((a,b)=>a.material.localeCompare(b.material)||a.width_mm*a.length_mm-b.width_mm*b.length_mm);
  return {items};
 }
 if(raw==='/leftovers'&&method==='POST'){
  need('leftover.register');
  const w=Number(B.width_mm),l=Number(B.length_mm);
  if(!(Number.isInteger(w)&&w>=20&&w<=6000)||!(Number.isInteger(l)&&l>=20&&l<=6000))fail(400,'Width and length in mm (20 to 6000)');
  const section=String(B.section||'').toUpperCase();
  if(!db.locations.some(x=>x.code===section&&x.kind==='LEFTOVER'&&x.active))fail(400,'Choose a leftover section (L1, L2, ...)');
  let material=String(B.material||'').toUpperCase(),thickness=trimScale(num(B.thickness_mm)),parent=null;
  if(B.from_program_id){const p=db.programs.find(x=>x.id===B.from_program_id);
   if(p){material=p.material;thickness=p.thickness_mm;const pl=p.leftover_id?db.leftovers.find(x=>x.id===p.leftover_id):null;parent=pl?pl.name:null}}
  if(!db.materials.includes(material)||!db.thicknesses.includes(thickness))fail(400,'Unknown or retired material or thickness');
  const row={id:uid(),name:nextLeftoverName(material,thickness),material,thickness_mm:thickness,width_mm:w,length_mm:l,section,
   status:'available',parent_name:parent,reserved_job:null,reserved_program:null,remarks:B.remarks||null,
   created_by_name:me.display_name,closed_reason:null,created_at:now()};
  db.leftovers.unshift(row);
  audit('LEFTOVER_REGISTERED',row.name,{material,thickness_mm:thickness,size:`${w}x${l}`,section});
  return {ok:true,...row};
 }
 if(seg[0]==='leftovers'&&seg[2]==='move'){
  need('leftover.register');const l=db.leftovers.find(x=>x.id===seg[1]);if(!l)fail(404,'Leftover not found');
  if(!['available','reserved'].includes(l.status))fail(409,'Only a piece that is on the shelf can be moved');
  const section=String(B.section||'').toUpperCase();
  if(!db.locations.some(x=>x.code===section&&x.kind==='LEFTOVER'&&x.active))fail(400,'Choose a leftover section (L1, L2, ...)');
  audit('LEFTOVER_MOVED',l.name,{from:l.section,to:section});l.section=section;return {ok:true};
 }
 if(seg[0]==='leftovers'&&seg[2]==='scrap'){
  need('leftover.scrap');const l=db.leftovers.find(x=>x.id===seg[1]);if(!l)fail(404,'Leftover not found');
  if(l.status!=='available')fail(409,'Only an unassigned piece on the shelf can be scrapped');
  const reason=String(B.reason||'').trim();if(reason.length<3)fail(400,'Give a reason');
  l.status='scrapped';l.closed_reason=reason;l.section=null;audit('LEFTOVER_SCRAPPED',l.name,{reason});return {ok:true};
 }
 if(seg[0]==='leftovers'&&seg.length===2&&method==='PATCH'){
  need('leftover.register');const l=db.leftovers.find(x=>x.id===seg[1]);if(!l)fail(404,'Leftover not found');
  if(!['available','reserved'].includes(l.status))fail(409,'Only a piece that is on the shelf can be corrected');
  const w=Number(B.width_mm),ln=Number(B.length_mm);
  if(!(w>=20)||!(ln>=20))fail(400,'Width and length in mm (20 to 6000)');
  audit('LEFTOVER_CORRECTED',l.name,{from:`${l.width_mm}x${l.length_mm}`,to:`${w}x${ln}`});
  l.width_mm=w;l.length_mm=ln;return {ok:true};
 }

 // ---- approvals, loans, counts
 if(raw==='/approvals'){need('approvals.view');
  return {loans:db.loans.filter(l=>['requested','repay_pending'].includes(l.status)),
   counts:db.counts.filter(c=>c.status==='pending'),
   total:db.loans.filter(l=>['requested','repay_pending'].includes(l.status)).length+db.counts.filter(c=>c.status==='pending').length}}
 if(raw==='/approvals/summary'){need('stock.view');
  return {pending_loans:db.loans.filter(l=>['requested','repay_pending'].includes(l.status)).length,
   pending_counts:db.counts.filter(c=>c.status==='pending').length,
   owed_sheets:db.loans.filter(l=>['open','repay_pending'].includes(l.status)).reduce((s,l)=>s+l.qty-l.repaid_qty,0)}}
 if(raw==='/approvals/ledger'){
  need('loans.view');
  const open=db.loans.filter(l=>['open','repay_pending'].includes(l.status)&&l.qty>l.repaid_qty);
  const byLine:Any={},byTotal:Any={};
  for(const l of open){
   const k=[l.lender,l.borrower,l.material,l.thickness_mm,l.sheet_size].join('|');
   byLine[k]=byLine[k]||{lender:l.lender,borrower:l.borrower,material:l.material,thickness_mm:l.thickness_mm,sheet_size:l.sheet_size,owed:0,loans:0,any_from_laser:false};
   byLine[k].owed+=l.qty-l.repaid_qty;byLine[k].loans++;byLine[k].any_from_laser=byLine[k].any_from_laser||l.from_laser;
   const t=l.lender+'|'+l.borrower;
   byTotal[t]=byTotal[t]||{lender:l.lender,borrower:l.borrower,owed:0};byTotal[t].owed+=l.qty-l.repaid_qty;
  }
  return {lines:Object.values(byLine),totals:Object.values(byTotal)};
 }
 if(raw.startsWith('/approvals/loans')&&method==='GET'&&seg.length===2){
  need('loans.view');const closed=q.get('state')==='closed';
  return {items:db.loans.filter(l=>closed?['repaid','rejected','cancelled'].includes(l.status):['requested','open','repay_pending'].includes(l.status))};
 }
 if(raw==='/approvals/loans'&&method==='POST'){
  need('loan.request');
  const lender=String(B.lender||''),borrower=String(B.borrower||'');
  if(lender===borrower)fail(400,'Lender and borrower must be different companies');
  if(!coByCode(lender)||!coByCode(borrower))fail(400,'Check the companies, material, thickness and size');
  const n=Number(B.quantity);if(!Number.isInteger(n)||n<1)fail(400,'Number of sheets required');
  const reason=String(B.reason||'').trim();if(!reason)fail(400,'Say why the sheets are needed');
  const l={id:uid(),lender,borrower,lender_id:coByCode(lender)!.id,borrower_id:coByCode(borrower)!.id,material:String(B.material).toUpperCase(),
   thickness_mm:trimScale(num(B.thickness_mm)),sheet_size:String(B.sheet_size),qty:n,repaid_qty:0,repay_pending_qty:0,status:'requested',
   from_laser:false,reason,note:null,requested_by:me.display_name,requested_at:now(),decided_by:null,decided_at:null,
   self_approved:false,location_out:null,repay_location:null,decision_note:null,closed_at:null,_requester:me.id};
  db.loans.unshift(l);audit('LOAN_REQUESTED',`${borrower} from ${lender}`,{qty:n});
  notify(['manager','admin','programmer'],`Loan request: ${borrower} wants ${n} x ${l.material} ${l.thickness_mm} mm ${l.sheet_size} from ${lender}`);
  return {ok:true,id:l.id};
 }
 if(seg[0]==='approvals'&&seg[1]==='loans'&&seg.length===4){
  const l=db.loans.find(x=>x.id===seg[2]);if(!l)fail(404,'Loan not found');
  const act=seg[3];
  const selfCheck=(ownerId:any)=>{if(ownerId!==me.id)return false;if(!['admin','programmer'].includes(me.role))fail(403,'Someone else must approve your own request');return true};
  if(act==='approve'){need('approvals.decide');if(l.status!=='requested')fail(409,'This request was already handled');
   const loc=String(B.location_code||'').toUpperCase();
   if(!db.locations.some(x=>x.code===loc&&x.kind==='FULL'&&x.active))fail(400,'Choose an active full-sheet rack');
   const self=selfCheck(l._requester);
   const from=balanceOf(l.lender,l.material,l.thickness_mm,l.sheet_size,loc);
   if(!from||from.available<l.qty)fail(409,'Not enough available sheets at that rack');
   from.available-=l.qty;const to=balanceOf(l.borrower,l.material,l.thickness_mm,l.sheet_size,loc,true)!;to.available+=l.qty;
   tx('LOAN_OUT',from.id,l.qty,{note:'Loan'});tx('LOAN_IN',to.id,l.qty,{note:'Loan'});
   l.status='open';l.decided_by=me.display_name;l.decided_at=now();l.self_approved=self;l.location_out=loc;
   audit('LOAN_APPROVED',l.id,{qty:l.qty,location:loc,self_approved:self});return {ok:true};
  }
  if(act==='reject'){need('approvals.decide');if(l.status!=='requested')fail(409,'This request was already handled');
   l.status='rejected';l.decided_by=me.display_name;l.decided_at=now();l.closed_at=now();audit('LOAN_REJECTED',l.id,{});return {ok:true}}
  if(act==='cancel'){need('loan.request');if(l.status!=='requested')fail(409,'Only a waiting request can be cancelled');
   l.status='cancelled';l.closed_at=now();audit('LOAN_CANCELLED',l.id,{});return {ok:true}}
  if(act==='repay'){need('loan.request');if(l.status!=='open')fail(409,'Only an open loan can be repaid (one repayment at a time)');
   const n=Number(B.quantity);if(!Number.isInteger(n)||n<1)fail(400,'Number of sheets required');
   if(n>l.qty-l.repaid_qty)fail(409,`Only ${l.qty-l.repaid_qty} sheet(s) are still owed`);
   l.status='repay_pending';l.repay_pending_qty=n;l.repay_location=String(B.location_code||'').toUpperCase();l._repayer=me.id;
   audit('LOAN_REPAY_PROPOSED',l.id,{qty:n});notify(['manager','admin','programmer'],`Repayment waiting for confirmation: ${n} sheet(s)`);return {ok:true}}
  if(act==='confirm-repay'){need('approvals.decide');if(l.status!=='repay_pending')fail(409,'No repayment is waiting');
   const self=selfCheck(l._repayer);
   const from=String(B.from_location||l.location_out||'').toUpperCase();
   const fb=balanceOf(l.borrower,l.material,l.thickness_mm,l.sheet_size,from);
   if(!fb||fb.available<l.repay_pending_qty)fail(409,'Not enough available sheets at that rack');
   fb.available-=l.repay_pending_qty;
   const tb=balanceOf(l.lender,l.material,l.thickness_mm,l.sheet_size,l.repay_location||from,true)!;tb.available+=l.repay_pending_qty;
   tx('REPAY_OUT',fb.id,l.repay_pending_qty,{note:'Repay'});tx('REPAY_IN',tb.id,l.repay_pending_qty,{note:'Repay'});
   l.repaid_qty+=l.repay_pending_qty;l.repay_pending_qty=0;
   l.status=l.repaid_qty>=l.qty?'repaid':'open';if(l.status==='repaid')l.closed_at=now();
   l.self_approved=l.self_approved||self;audit('LOAN_REPAY_CONFIRMED',l.id,{self_approved:self});return {ok:true,done:l.status==='repaid'}}
  if(act==='reject-repay'){need('approvals.decide');if(l.status!=='repay_pending')fail(409,'No repayment is waiting');
   l.status='open';l.repay_pending_qty=0;l.repay_location=null;audit('LOAN_REPAY_REJECTED',l.id,{});return {ok:true}}
 }
 if(raw==='/approvals/counts'&&method==='GET'){need('stock.view');return {items:db.counts}}
 if(raw==='/approvals/counts'&&method==='POST'){
  need('count.submit');
  const b=db.balances.find(x=>x.id===B.balance_id||String(x.id)===String(B.balance_id));
  if(!b)fail(404,'Stock line not found');
  const n=Number(B.counted);if(!Number.isInteger(n)||n<0)fail(400,'Counted number must be 0 or more');
  const base={id:uid(),balance_id:b.id,system_qty:b.available,counted_qty:n,diff:n-b.available,
   company:b.company,material:b.material,thickness_mm:b.thickness_mm,sheet_size:b.sheet_size,location_code:b.location_code,
   note:B.note||null,submitted_by:me.display_name,submitted_at:now(),decided_by:null,decided_at:null,self_approved:false,decision_note:null,_submitter:me.id};
  if(n===b.available){db.counts.unshift({...base,status:'matched',decided_at:now()});audit('COUNT_MATCHED',b.location_code,{qty:n});return {ok:true,matched:true,id:base.id}}
  if(!String(B.note||'').trim())fail(400,'Add a note explaining the difference');
  if(db.counts.some(c=>c.balance_id===b.id&&c.status==='pending'))fail(409,'A count for this rack is already waiting for approval');
  db.counts.unshift({...base,status:'pending'});
  audit('COUNT_DIFFERENCE',b.location_code,{system:b.available,counted:n});
  notify(['manager','admin','programmer'],`Stock count difference: system ${b.available}, counted ${n}`);
  return {ok:true,matched:false,id:base.id};
 }
 if(seg[0]==='approvals'&&seg[1]==='counts'&&seg.length===4){
  need('approvals.decide');const c=db.counts.find(x=>x.id===seg[2]);if(!c)fail(404,'Count not found');
  if(c.status!=='pending')fail(409,'This count was already handled');
  if(seg[3]==='reject'){c.status='rejected';c.decided_by=me.display_name;c.decided_at=now();audit('COUNT_REJECTED',c.location_code,{});return {ok:true}}
  if(c._submitter===me.id&&!['admin','programmer'].includes(me.role))fail(403,'Someone else must approve your own request');
  const b=db.balances.find(x=>x.id===c.balance_id)!;
  if(b.available!==c.system_qty)fail(409,'Stock moved since this count was taken. Reject it and count again.');
  const diff=c.counted_qty-b.available;b.available=c.counted_qty;b.updated_at=now();
  tx(diff>0?'COUNT_UP':'COUNT_DOWN',b.id,Math.abs(diff),{note:'Stock count: '+(c.note||'')});
  c.status='approved';c.decided_by=me.display_name;c.decided_at=now();c.self_approved=c._submitter===me.id;
  audit('COUNT_APPROVED',b.location_code,{from:c.system_qty,to:c.counted_qty,self_approved:c.self_approved});return {ok:true};
 }

 if(raw==='/reports/reorder'){need('stock.receive');const dflt=db.settings.low_stock_default,lvl=(m:string,t:any,sz:string)=>{const l=db.lowLevels.find((x:Any)=>x.material===m&&Number(x.thickness_mm)===Number(t)&&x.sheet_size===sz);return l?l.min_qty:dflt};
  const key=(c:string,m:string,t:any,sz:string)=>[c,m,Number(t),sz].join('|'),map=new Map<string,Any>();
  for(const b of db.balances){const k=key(b.company,b.material,b.thickness_mm,b.sheet_size),o=map.get(k)||{company:b.company,material:b.material,thickness_mm:String(b.thickness_mm),sheet_size:b.sheet_size,available:0,need:0,min_qty:lvl(b.material,b.thickness_mm,b.sheet_size)};o.available+=b.available;map.set(k,o)}
  for(const p of db.programs){const j=db.jobs.find((x:Any)=>x.id===p.job_id);if(!j||j.cancelled_at||p.status==='completed'||p.sheet_source!=='FULL')continue;const n=Math.max(0,p.quantity-p.cut_done-issuedOpen(p));
   const k=key(j.company,p.material,p.thickness_mm,p.sheet_size),o=map.get(k)||{company:j.company,material:p.material,thickness_mm:String(p.thickness_mm),sheet_size:p.sheet_size,available:0,need:0,min_qty:lvl(p.material,p.thickness_mm,p.sheet_size)};o.need+=n;map.set(k,o)}
  return {items:[...map.values()].filter(x=>x.available-x.need<=x.min_qty).map(x=>({...x,order:Math.max(0,x.need+2*x.min_qty-x.available)})).filter(x=>x.order>0).sort((a,b)=>a.company.localeCompare(b.company)||a.material.localeCompare(b.material)||Number(a.thickness_mm)-Number(b.thickness_mm))}}
 if(raw==='/approvals/counts/plan'){need('stock.view');const day=(d:string)=>new Date(d).toLocaleDateString('en-CA'),td=day(now()),mo=td.slice(0,7),rk=(c:string)=>String(c).replace(/\d+$/,'');
  const racks=[...new Set(db.balances.filter(b=>b.available>0).map(b=>rk(b.location_code)))].sort().map(rack=>{const bs=db.balances.filter(b=>rk(b.location_code)===rack);const cs=db.counts.filter((c:Any)=>bs.some(b=>b.id===c.balance_id));
   const last=cs.map((c:Any)=>c.submitted_at).sort().pop()||null;return{rack,lines:bs.filter(b=>b.available>0).length,sheets:bs.reduce((a,b)=>a+b.available,0),last_counted:last,today:cs.some((c:Any)=>day(c.submitted_at)===td),this_month:cs.some((c:Any)=>day(c.submitted_at).startsWith(mo))}});
  const doneT=racks.find(r=>r.today),next=[...racks].sort((a,b)=>(a.last_counted?Date.parse(a.last_counted):0)-(b.last_counted?Date.parse(b.last_counted):0)||a.rack.localeCompare(b.rack))[0],pick=doneT||next;
  return {today:pick?{rack:pick.rack,lines:pick.lines,sheets:pick.sheets,last_counted:pick.last_counted,done:!!doneT}:null,racks,done_this_month:racks.filter(r=>r.this_month).length,total:racks.length}}
 if(raw==='/mail'){need('catalog.edit');return {configured:true,test_mode:false,recipients:db.mail.recipients,last_sent:db.mail.last_sent,last_error:null,hour:8,timezone:'this device'}}
 if(raw==='/mail/recipients'){need('catalog.edit');const list=String(Array.isArray(B.emails)?B.emails.join(','):B.emails||'').split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean);
  const bad=list.find(x=>!/^[^\s@,;<>"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/.test(x));if(bad)fail(400,`Not an email address: ${bad}`);if(list.length>20)fail(400,'20 addresses at most');
  db.mail.recipients=[...new Set(list.map(x=>x.toLowerCase()))];audit('REPORT_EMAILS_SET','weekly report',{count:db.mail.recipients.length});return {ok:true,recipients:db.mail.recipients}}
 if(raw==='/mail/send-now'){need('catalog.edit');if(!db.mail.recipients.length)fail(409,'Add at least one email address first');
  fail(409,`This is the test site, so no email leaves it. On your server the month's report (PDF and Excel) goes to ${db.mail.recipients.join(', ')} now and every Monday at 8:00.`)}
 // ---- reports: the same windows and buckets as backend/src/reports.js, on this device's local dates
 if(raw.startsWith('/reports')&&seg.length===1){
  need('reports.basic');
  const period=q.get('period')||'month',date=q.get('date')||today();
  if(!['day','month','3m','6m','year'].includes(period))fail(400,'Choose day, month, 3m, 6m or year');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))fail(400,'Date must be YYYY-MM-DD');
  if(period!=='day'&&!can(me.role,'reports.view'))fail(403,'Your role can see the daily report only');
  const label:Any={day:'Day',month:'Month','3m':'3 months','6m':'6 months',year:'Year'}[period];
  const D=(iso:string)=>{const[y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d)},iso=(d:Date)=>d.toLocaleDateString('en-CA'),add=(d:Date,n:number)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
  const d0=D(date);let start:Date,end:Date,unit:'hour'|'day'|'week'|'month';
  if(period==='day'){start=d0;end=add(d0,1);unit='hour'}
  else if(period==='month'){start=new Date(d0.getFullYear(),d0.getMonth(),1);end=new Date(d0.getFullYear(),d0.getMonth()+1,1);unit='day'}
  else{const days:Any={'3m':91,'6m':182,year:365};start=add(d0,1-days[period]);end=add(d0,1);unit=period==='year'?'month':'week'}
  const inWin=(ts:string|null|undefined)=>{if(!ts)return false;const t=new Date(ts);return t>=start&&t<end};
  const keyOf=(t:Date)=>unit==='hour'?t.getHours():unit==='day'?t.getDate()-1:unit==='month'?(t.getFullYear()-start.getFullYear())*12+t.getMonth()-start.getMonth():Math.floor((+new Date(t.getFullYear(),t.getMonth(),t.getDate())-+start)/(7*864e5));
  const n=unit==='hour'?24:unit==='day'?Math.round((+end-+start)/864e5):unit==='month'?(end.getFullYear()-start.getFullYear())*12+end.getMonth()-start.getMonth()+(end.getDate()>1?1:0):Math.ceil((+end-+start)/(7*864e5));
  const blank=()=>({cut:0,received:0,opening:0,issued:0,returned:0,scrapped:0});
  const series:Any[]=[...Array(n)].map((_,i)=>{const t=unit==='hour'?null:unit==='day'?add(start,i):unit==='month'?new Date(start.getFullYear(),start.getMonth()+i,1):add(start,i*7);
   return{label:unit==='hour'?String(i).padStart(2,'0')+':00':unit==='month'?t!.toLocaleDateString('en-GB',{month:'short',year:'numeric'}):t!.toLocaleDateString('en-GB',{day:'2-digit',month:'short'}),...blank()}});
  const act:Any={CUT_COMPLETE:'cut',RECEIPT:'received',OPENING:'opening',ISSUE:'issued',RETURN:'returned',SCRAP:'scrapped'};
  const txs=db.transactions.filter(t=>act[t.action]&&inWin(t.created_at)&&!(['RECEIPT','OPENING'].includes(t.action)&&t.voided_at));
  const totals=blank() as Any,byMatMap:Any={},topJobs:Any={},scrapJobs:Any={},scrapWhy:Any={};
  for(const t of txs){const k=act[t.action];totals[k]+=t.qty;const b=series[Math.min(n-1,Math.max(0,keyOf(new Date(t.created_at))))];if(b)b[k]+=t.qty;
   const bal=db.balances.find(x=>x.id===t.balance_id);
   if(bal&&['cut','received','opening','scrapped'].includes(k)){const mk=[bal.company,bal.material,bal.thickness_mm,bal.sheet_size].join('|');byMatMap[mk]=byMatMap[mk]||{company:bal.company,material:bal.material,thickness_mm:bal.thickness_mm,sheet_size:bal.sheet_size,...blank()};byMatMap[mk][k]+=t.qty}
   if(k==='cut'&&t.job_number)topJobs[t.job_number]=(topJobs[t.job_number]||0)+t.qty;
   if(k==='scrapped'){const jn=t.job_number||'';scrapJobs[jn]=(scrapJobs[jn]||0)+t.qty;if(t.note)scrapWhy[jn]=t.note}}
  const lt=new Map<string,Any>();for(const t of txs.filter(t=>t.action==='CUT_COMPLETE'&&t.job_number)){const j=db.jobs.find((x:Any)=>x.name===t.job_number);if(!j||lt.has(j.id))continue;const ps=db.programs.filter((x:Any)=>x.job_id===j.id);
   const secs=ps.reduce((a:number,x:Any)=>a+(x.cut_seconds||0),0),pl=ps.some((x:Any)=>x.planned_minutes!=null)?Math.round(ps.reduce((a:number,x:Any)=>a+(Number(x.planned_minutes)||0)*x.quantity,0)*10)/10:null;
   if(secs>0||pl!=null)lt.set(j.id,{job_number:j.name,seconds:secs,planned_minutes:pl,sheets:ps.reduce((a:number,x:Any)=>a+x.cut_done,0),finished:ps.every((x:Any)=>x.status==='completed')})}
  const laserTime=[...lt.values()].sort((a,b)=>b.seconds-a.seconds).slice(0,30);
  return {period,label,from:iso(start),to:iso(add(end,-1)),timezone:'this device',series,totals,laserTime,
   byMaterial:Object.values(byMatMap).sort((a:any,b:any)=>(a.company+a.material).localeCompare(b.company+b.material)||Number(a.thickness_mm)-Number(b.thickness_mm)),
   topJobs:Object.entries(topJobs).map(([job_number,sheets])=>({job_number,sheets})).sort((a:any,b:any)=>b.sheets-a.sheets).slice(0,10),
   scrapJobs:Object.entries(scrapJobs).map(([job_number,sheets])=>({job_number:job_number||null,sheets,last_reason:scrapWhy[job_number]||null})).sort((a:any,b:any)=>b.sheets-a.sheets),
   leftovers:{registered:db.leftovers.filter(l=>inWin(l.created_at)).length,used:db.leftovers.filter(l=>l.status==='used'&&inWin(l.closed_at||l.created_at)).length,
    scrapped:db.leftovers.filter(l=>l.status==='scrapped'&&inWin(l.closed_at||l.created_at)).length,
    in_stock:db.leftovers.filter(l=>['available','reserved'].includes(l.status)).length},
   loans:{lent:db.loans.filter(l=>l.decided_at&&l.status!=='rejected'&&inWin(l.decided_at)).length,owed_now:db.loans.filter(l=>['open','repay_pending'].includes(l.status)).reduce((s,l)=>s+l.qty-l.repaid_qty,0)}};
 }

 if(raw==='/import/commit')fail(400,'Excel import is not part of this preview. It works on the real server.');
 fail(404,'Not available in the preview: '+raw);
}

seed();
export const previewUsers = ()=>db.users.map(u=>({username:u.username,display_name:u.display_name,role:u.role}));
export const resetPreview = ()=>{location.reload()};
