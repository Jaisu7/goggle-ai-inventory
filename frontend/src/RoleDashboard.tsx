import{AnimatePresence,m}from'motion/react';
import{lazy,Suspense,useCallback,useEffect,useState}from'react';
import{AlertTriangle,ArrowLeftRight,BarChart3,CheckCircle2,ClipboardCheck,ClipboardList,Clock,Layers,ListOrdered,PackageCheck,PackagePlus,Plus,Scissors,XCircle}from'lucide-react';
import type{Prog}from'./JobQueue';
import{PROBLEM_LABEL}from'./JobQueue';
import{ApprovalsQueue,CountToday}from'./ApprovalsPage';
import{Skeleton}from'./Motion';
import DashboardHeader from'./dashboard/DashboardHeader';
import StatCard from'./dashboard/StatCard';
import RackOccupancy from'./dashboard/RackOccupancy';
import RecentActivityTable,{type Tx}from'./dashboard/RecentActivityTable';
import LowStockAlert,{type LowLine}from'./dashboard/LowStockAlert';
import StockDrawer from'./dashboard/StockDrawer';
import type{ThicknessRow}from'./dashboard/ThicknessBarChart';
// The charts library loads with the dashboard, not with every page.
const MaterialDonutChart=lazy(()=>import('./dashboard/MaterialDonutChart'));
const ThicknessBarChart=lazy(()=>import('./dashboard/ThicknessBarChart'));
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
export type Sheet={id:number;company:string;material:string;thickness_mm:string;sheet_size:string;location_code:string;available:number;issued:number};
export type LaserIssue={id:string;job_number:string;nest_reference?:string|null;company:string;material:string;thickness_mm:string;sheet_size:string;location_code:string;quantity:number;outstanding:number};
type D={cut_prev_week?:number;ruined_prev_week?:number;available:number;issued:number;leftovers:number;low_stock_at:number;low_stock:LowLine[];received_week?:number;used_week?:number;week:{label:string;cut:number}[];ruined_week?:number;approvals?:{loans:number;counts:number;owed:number};jobs?:{open_jobs:number;programs_waiting:number;due_today:number}};
type Cat={thicknesses:string[];locations:{code:string;kind:string}[]};
type Props={role:string;me?:string;tick?:number;onChanged?:()=>void;api:Api;can:(p:string)=>boolean;sheets:Sheet[];catalog?:Cat|null;transactions?:Tx[];navigate:(page:string)=>void};
type Piece={material:string;thickness_mm:string;status:string};
type JobRow={id:string;name:string;company:string|null;dispatch_date:string|null;closed_at:string|null;designer:string|null;programs:{quantity:number;cut_done:number;status:string}[]|null};
const keyOf=(m:string,t:string|number,s:string)=>`${m}|${Number(t)}|${s}`;
const today=()=>{const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const niceDate=(iso:string)=>new Date(iso+'T00:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short'});
const jobProgress=(j:JobRow)=>{const ps=j.programs||[];return{cut:ps.reduce((n,p)=>n+p.cut_done,0),all:ps.reduce((n,p)=>n+p.quantity,0)}};
function Panel({title,action,children}:{title:string;action?:React.ReactNode;children:React.ReactNode}){return<section className="card"><div className="cardHead"><h3>{title}</h3>{action}</div><div className="panelBody">{children}</div></section>}

function Week({week}:{week:D['week']}){const max=Math.max(1,...week.map(w=>w.cut)),W=420,H=110,bw=W/week.length;if(!week.some(w=>w.cut>0))return<div className="chartEmpty">No sheets cut in the last 7 days yet.</div>;return<svg viewBox={`0 0 ${W} ${H+20}`} style={{width:'100%',maxWidth:520}} role="img" aria-label="Sheets cut in the last 7 days"><line x1="0" x2={W} y1={H} y2={H} stroke="#E4EAE6"/>{week.map((w,i)=>{const h=w.cut/max*(H-16);return<g key={i}><rect className="wkBar" style={{animationDelay:`${.15+i*.06}s`}} x={i*bw+6} y={H-h} width={bw-12} height={h} rx="4" fill="#008B50"><title>{w.label}: {w.cut}</title></rect>{w.cut>0&&<text x={i*bw+bw/2} y={H-h-3} fontSize="11" fontWeight="700" textAnchor="middle" fill="#17211D">{w.cut}</text>}<text x={i*bw+bw/2} y={H+13} fontSize="10" textAnchor="middle" fill="#66716A">{w.label}</text></g>})}</svg>}
function NextUp({items,navigate,limit=5}:{items:Prog[];navigate:(p:string)=>void;limit?:number}){const open=items.filter(x=>x.status!=='completed').slice(0,limit);return<div>{open.map(x=><m.button layout="position" initial={false} transition={{layout:{type:'spring',stiffness:420,damping:38}}} key={x.id} className="reviewLine clickable" onClick={()=>navigate('Job Queue')}><span><b>{x.position}. {x.program_no}</b><small>{x.job_name} · {x.material} {x.thickness_mm} mm {x.sheet_size}{x.sheet_source==='LEFTOVER'?` · leftover ${x.leftover_name||''}`:''}</small></span><span className={x.priority==='Urgent'?'statusChip waiting':'statusChip'}>{x.status==='in_progress'?'Cutting':x.priority}</span></m.button>)}{!open.length&&<div className="emptyState">The queue is empty.</div>}</div>}

// ---- One structure, each person's own content (agreed with Jaise, 7 Dec 2026) --------------
// Every dashboard is built the same way, top to bottom:
//   1 greeting and main buttons   2 four number cards   3 alerts, only when something waits
//   4 work row                    5 picture row         6 lists row
// Each person gets only what their job needs; a part they do not need is left out and the
// rest moves up. Operators keep the Laser Workspace instead.
type View='office'|'store'|'designer'|'owner'|'accounts';
const viewOf=(role:string):View=>role==='store_manager'?'store':role==='designer'?'designer':role==='owner'?'owner':role==='accountant'?'accounts':'office';
const SUB:Record<View,string>={office:"Here's your sheet inventory summary for today.",store:'Deliveries, racks, counts and loans between the companies.',designer:'Your jobs at the laser, and when they are cut.',owner:'How the factory is doing this week. Read only.',accounts:'Stock, usage and the loan ledger. Read only.'};
type Tr={id:number;action:string;qty:number;created_at:string;material:string;thickness_mm:string;sheet_size:string;location_code:string;company:string;note:string|null;voided_at:string|null};
type Ledg={totals:{lender:string;borrower:string;owed:number}[];lines?:{lender:string;borrower:string;material:string;thickness_mm:string;sheet_size:string;owed:number}[]};
export default function RoleDashboard({role,me,api,can,sheets,catalog,transactions=[],navigate,tick=0,onChanged}:Props){
 const v=viewOf(role);
 const wantQueue=v!=='accounts',wantPieces=v==='office'||v==='store',wantLedger=v!=='designer';
 const[d,setD]=useState<D|null>(null),[queue,setQueue]=useState<Prog[]>([]),[pieces,setPieces]=useState<Piece[]>([]),[ledger,setLedger]=useState<Ledg|null>(null),[err,setErr]=useState('');
 const[sections,setSections]=useState<{code:string;pieces:number}[]>([]),[myOpen,setMyOpen]=useState<JobRow[]|null>(null),[myDone,setMyDone]=useState<JobRow[]>([]);
 const[month,setMonth]=useState<{totals:{cut:number;received:number;scrapped:number}}|null>(null);
 const[drawer,setDrawer]=useState<{kind:'shelf';code:string}|{kind:'line';x:LowLine}|null>(null);
 const closeDrawer=useCallback(()=>setDrawer(null),[]);
 const sig=sheets.map(s=>s.available).join(',')+'|'+tick;
 // A burst of live updates (several cuts in a row) becomes one reload 250 ms after the last one.
 useEffect(()=>{const t=setTimeout(()=>{setErr('');api('/dashboard').then(setD).catch(e=>setErr((e as Error).message));
  if(wantQueue&&can('jobs.view'))api('/jobs/queue').then(q=>setQueue(q.items)).catch(()=>{});
  if(wantPieces){api('/leftovers?state=open').then(r=>setPieces(r.items)).catch(()=>{});api('/leftovers/sections').then(r=>setSections(r.items)).catch(()=>{})}
  if(wantLedger&&can('loans.view'))api('/approvals/ledger').then(setLedger).catch(()=>{});
  if(v==='accounts')api(`/reports?period=month&date=${today()}`).then(setMonth).catch(()=>{});
  // Designers: their own jobs, by account (not by name: two people can share a first name).
  if(v==='designer'){api('/jobs?state=open&mine=1').then(r=>setMyOpen(r.items)).catch(()=>setMyOpen([]));api('/jobs?state=done&mine=1').then(r=>setMyDone(r.items)).catch(()=>{})}
  // The office: the jobs that just finished, every designer.
  if(v==='office'&&can('jobs.view'))api('/jobs?state=done').then(r=>setMyDone(r.items)).catch(()=>{});
 },250);return()=>clearTimeout(t)},[api,sig]);// eslint-disable-line
 const cos=[...new Set(sheets.map(s=>s.company))].sort();
 const byCo=(co:string)=>sheets.filter(s=>s.company===co).reduce((n,s)=>n+s.available,0);
 const coLine=cos.map(c=>`${c} ${byCo(c)}`).join(' · ')||'No sheets yet';
 const have=(k:string,co?:string)=>sheets.filter(s=>keyOf(s.material,s.thickness_mm,s.sheet_size)===k&&(!co||s.company===co)).reduce((n,s)=>n+s.available,0);
 const lefts=(m:string,t:string|number)=>pieces.filter(p=>p.material===m&&Number(p.thickness_mm)===Number(t)&&p.status==='available').length;
 // What the queue still needs in full sheets, per sheet and per company.
 const need=new Map<string,{m:string;t:string;s:string;co:string;n:number;jobs:Set<string>}>();
 queue.filter(p=>p.status!=='completed'&&p.sheet_source!=='LEFTOVER').forEach(p=>{const co=p.job_company||'';const k=keyOf(p.material,p.thickness_mm,p.sheet_size)+'|'+co;const e=need.get(k)||{m:p.material,t:p.thickness_mm,s:p.sheet_size,co,n:0,jobs:new Set<string>()};e.n+=p.quantity-p.cut_done;e.jobs.add(p.job_name);need.set(k,e)});
 const short=[...need.values()].map(e=>{const k=keyOf(e.m,e.t,e.s),own=e.co?have(k,e.co):have(k),all=have(k);return{...e,own,all,kind:own>=e.n?'ok':all>=e.n?'loan':'short'}}).filter(e=>e.kind!=='ok').sort((a,b)=>(a.kind==='short'?0:1)-(b.kind==='short'?0:1));
 const neededBy=(k:string)=>[...need.values()].filter(e=>keyOf(e.m,e.t,e.s)===k).reduce((n,e)=>n+e.n,0);
 const lowSet=new Set((d?.low_stock||[]).map(x=>keyOf(x.material,x.thickness_mm,x.sheet_size)+'|'+x.company));
 const pend=d?.approvals?d.approvals.loans+d.approvals.counts:0;
 const t0=today(),late=new Map<string,{name:string;date:string;cut:number;all:number;co:string|null}>();
 queue.filter(p=>p.dispatch_date&&p.dispatch_date<=t0).forEach(p=>{const e=late.get(p.job_name)||{name:p.job_name,date:p.dispatch_date!,cut:0,all:0,co:p.job_company||null};e.cut+=p.cut_done;e.all+=p.quantity;late.set(p.job_name,e)});
 if(err)return<p className="error">{err}</p>;if(!d||(v==='designer'&&!myOpen))return<Skeleton/>;
 const lateLines=[...late.values()].sort((a,b)=>a.date.localeCompare(b.date));
 const owed=(ledger?.totals||[]).reduce((n,t)=>n+t.owed,0);
 const weekCut=d.week.reduce((n,w)=>n+w.cut,0),prevCut=d.cut_prev_week??0,diff=weekCut-prevCut;
 const inW=d.received_week??0,outW=d.used_week??0;
 const lowOpen=d.low_stock[0]?()=>setDrawer({kind:'line',x:d.low_stock[0]!}):undefined;

 // ---- the parts, each written once ----
 const btn=(label:string,go:string,Icon:typeof Plus,primary=false)=><button type="button" className={primary?'primary':''} onClick={()=>navigate(go)}><Icon size={18} aria-hidden="true"/>{label}</button>;
 const card=(id:string,title:string,body:React.ReactNode,action?:React.ReactNode,count?:number,warn=false)=><section className="card" aria-labelledby={id}><div className="cardHead"><h3 id={id}>{title}</h3>{action}{count!==undefined&&count>0&&<span className={'countChip'+(warn?' warn':'')}>{count}</span>}</div>{body}</section>;
 const link=(label:string,go:string)=><button type="button" className="linkBtn" onClick={()=>navigate(go)}>{label}</button>;
 const shortItems=(withLate:boolean)=><ul className="needList">
  {short.map((e,i)=><li key={'s'+i}><span className={'needDot '+(e.kind==='short'?'bad':'warn')} aria-hidden="true"/><span className="needText"><b>{e.m} {Number(e.t)} mm {e.s}{e.co&&<> for {e.co}</>}</b><small>{[...e.jobs].join(', ')}: needs {e.n}, {e.co||'stock'} has {e.own}{e.kind==='loan'?`; the other company has ${e.all-e.own}`:''}{lefts(e.m,e.t)?`; ${lefts(e.m,e.t)} leftover piece(s) of this material`:''}</small></span>
   {e.kind==='loan'&&can('loan.request')?link('Borrow','Borrowing & Returns'):e.kind==='short'&&can('stock.receive')?link('Register sheets','Receive Sheets'):null}</li>)}
  {withLate&&lateLines.map(r=><li key={'l'+r.name}><span className={'needDot '+(r.date<t0?'bad':'warn')} aria-hidden="true"/><span className="needText"><b>{r.name} {r.date<t0?`is late (${niceDate(r.date)})`:'is due today'}</b><small>{r.co?`${r.co}: `:''}{r.cut} of {r.all} sheet(s) cut</small></span>{link('Open queue','Job Queue')}</li>)}</ul>;
 const needsAttention=card('needTitle','Needs attention',short.length+lateLines.length===0?<p className="okLine">Every queued job has sheets, and nothing is late.</p>:shortItems(true),undefined,short.length+lateLines.length,true);
 const queueShort=card('qsTitle','Short for the queue',short.length===0?<p className="okLine">Every job in the queue has full sheets in stock.</p>:shortItems(false),link('Laser queue','Job Queue'),short.length,true);
 const lateCard=card('lateTitle','Late or due today',lateLines.length===0?<p className="okLine">Nothing is late or due today.</p>:<ul className="needList">{lateLines.map(r=><li key={r.name}><span className={'needDot '+(r.date<t0?'bad':'warn')} aria-hidden="true"/><span className="needText"><b>{r.name}</b><small>{r.co?`${r.co}: `:''}{r.cut} of {r.all} sheet(s) cut</small></span><span className={'statusChip '+(r.date<t0?'bad':'waiting')}>{r.date<t0?`Late, ${niceDate(r.date)}`:'Due today'}</span></li>)}</ul>,link('Queue','Job Queue'));
 const nextCard=card('nextTitle','Next on the laser',<NextUp items={queue} navigate={navigate} limit={4}/>,link('Open queue','Job Queue'));
 const myJobsCard=card('mineTitle','My jobs at the laser',(myOpen||[]).length===0?<p className="okLine">None of your jobs is waiting at the laser.</p>:<>{(myOpen||[]).map(j=>{const p=jobProgress(j),pct=p.all?Math.round(p.cut/p.all*100):0,isLate=!!j.dispatch_date&&j.dispatch_date<t0,busy=p.cut>0||(j.programs||[]).some(x=>x.status==='in_progress');return<div key={j.id} className="jobProgress">
   <div className="jobProgressTop"><b>{j.name}</b><span className={'statusChip '+(isLate?'bad':busy?'progress':'waiting')}>{isLate?'Late':busy?'Cutting':'Waiting'}</span></div>
   <div className="bar" role="img" aria-label={`${p.cut} of ${p.all} sheets cut`}><span style={{width:pct+'%'}}/></div>
   <small>{p.cut} of {p.all} sheet(s) cut{j.company?` · ${j.company}`:''}{j.dispatch_date?` · dispatch ${niceDate(j.dispatch_date)}`:''}</small></div>})}</>,link('All jobs','Jobs'));
 const finishedCard=card('doneTitle','Job done',myDone.length===0?<p className="okLine">{v==='designer'?'None of your jobs is finished yet.':'No finished jobs yet.'}</p>:<ul className="needList">{myDone.slice(0,6).map(j=><li key={j.id}><span className="needDot ok" aria-hidden="true"/><span className="needText"><b>{j.name}</b><small>{jobProgress(j).all} sheet(s) cut{j.company?` · ${j.company}`:''}{v!=='designer'&&j.designer?` · ${j.designer}`:''}</small></span><span className="statusChip done">✓ {j.closed_at?new Date(j.closed_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short'}):'Done'}</span></li>)}</ul>,link('See all','Job Done'));
 const deliveries=(transactions as unknown as Tr[]).filter(t=>['RECEIPT','OPENING'].includes(t.action)&&!t.voided_at).slice(0,5);
 const deliveriesCard=card('delTitle','Last deliveries',deliveries.length===0?<p className="okLine">No deliveries recorded yet.</p>:<ul className="needList">{deliveries.map(t=><li key={t.id}><span className="needDot ok" aria-hidden="true"/><span className="needText"><b>{t.qty} × {t.material} {Number(t.thickness_mm)} mm {t.sheet_size}</b><small>{t.action==='OPENING'?'Opening stock · ':''}{t.company} · rack {t.location_code}{t.note?` · ${t.note}`:''}</small></span><span className="statusChip done">{new Date(t.created_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short'})}</span></li>)}</ul>,link('History','History'));
 const weekCard=card('weekTitle','Laser this week',<><Week week={d.week}/><p className="hint">{weekCut} sheet(s) cut, {d.ruined_week||0} ruined; last week {prevCut} cut.</p></>,link('Reports','Reports'));
 const ledgerCard=(detail:boolean)=>card('coTitle','Between the companies',!ledger||ledger.totals.length===0?<p className="okLine">Nothing is owed between Fastrack and PROMED.</p>:<>
   <ul className="needList">{ledger.totals.map((t,i)=><li key={i}><span className="needDot warn" aria-hidden="true"/><span className="needText"><b>{t.borrower} owes {t.lender}</b><small>not paid back yet</small></span><b className="needNum">{t.owed}</b></li>)}</ul>
   {detail&&ledger.lines&&ledger.lines.length>0&&<table className="drawerTable nocards" style={{marginTop:10}}><thead><tr><th>Who owes whom</th><th>Sheet</th><th className="num">Owed</th></tr></thead><tbody>{ledger.lines.map((x,i)=><tr key={i}><td>{x.borrower} → {x.lender}</td><td>{x.material} {Number(x.thickness_mm)} mm {x.sheet_size}</td><td className="num"><b>{x.owed}</b></td></tr>)}</tbody></table>}</>,link('Loans','Borrowing & Returns'));
 const downloadsCard=card('dlTitle','Downloads',<div className="downloadList"><a className="downloadLink" href={`/api/reports/export.xlsx?period=month&date=${t0}`}>This month's usage (Excel)</a><a className="downloadLink" href={`/api/reports/export.pdf?period=month&date=${t0}`}>This month's usage (PDF)</a><a className="downloadLink" href="/api/reports/inventory.xlsx">Stock on hand today (Excel)</a></div>,link('Other periods','Reports'));
 const sectionsCard=card('secTitle','Leftovers by section',sections.length===0?<p className="okLine">No leftover sections set up.</p>:<div className="sectionTiles">{sections.map(x=><button type="button" key={x.code} className={'sectionTile'+(x.pieces?'':' empty')} onClick={()=>navigate('Leftovers')} aria-label={`Section ${x.code}: ${x.pieces} piece(s)`}><b>{x.pieces}</b><small>{x.code}</small></button>)}</div>,link('Leftovers','Leftovers'));
 const lowCard=<LowStockAlert items={d.low_stock} fallbackMin={d.low_stock_at} onOpen={x=>setDrawer({kind:'line',x})}/>;
 const activityCard=<RecentActivityTable items={transactions} onViewAll={()=>navigate('History')}/>;
 const donut=()=>{const data=[...new Set(sheets.map(s=>s.material))].map(m=>({name:m,value:sheets.filter(s=>s.material===m).reduce((n,s)=>n+s.available,0)})).filter(x=>x.value>0).sort((a,b)=>b.value-a.value);
  return card('matTitle','Stock by material',<Suspense fallback={<div className="chartSkel"/>}><MaterialDonutChart data={data}/></Suspense>,<span className="cardNote">Full sheets, both companies</span>)};
 const thick=()=>{const ths=[...new Set([...(catalog?.thicknesses||[]),...sheets.map(s=>s.thickness_mm)].map(t=>Number(t)))].sort((a,b)=>a-b);
  const bars=ths.map(t=>{const r:ThicknessRow={thickness:String(t)};cos.forEach(c=>{r[c]=sheets.filter(s=>s.company===c&&Number(s.thickness_mm)===t).reduce((n,s)=>n+s.available,0)});return r});
  return card('thTitle','Thickness summary',<Suspense fallback={<div className="chartSkel"/>}><ThicknessBarChart data={bars} companies={cos}/></Suspense>,<span className="cardNote">Full sheets per thickness</span>)};
 const racks=()=>{const shelves=[...new Set([...(catalog?.locations||[]).filter(l=>l.kind==='FULL').map(l=>l.code),...sheets.filter(s=>s.available>0).map(s=>s.location_code)])];
  const lowShelves=new Set(sheets.filter(s=>s.available>0&&lowSet.has(keyOf(s.material,s.thickness_mm,s.sheet_size)+'|'+s.company)).map(s=>s.location_code));
  return card('rackTitle','Rack occupancy',<RackOccupancy shelves={shelves} rows={sheets} lowShelves={lowShelves} selected={drawer?.kind==='shelf'?drawer.code:null} onOpen={code=>setDrawer({kind:'shelf',code})}/>,<span className="cardNote">Click a shelf</span>)};
 const designerMine=myOpen||[],dCut=designerMine.reduce((n,j)=>n+jobProgress(j).cut,0),dAll=designerMine.reduce((n,j)=>n+jobProgress(j).all,0);
 const weekAgo=Date.now()-7*864e5,doneWeek=myDone.filter(j=>j.closed_at&&new Date(j.closed_at).getTime()>=weekAgo).length,myLate=designerMine.filter(j=>j.dispatch_date&&j.dispatch_date<=t0).length;
 const lateJobs=new Set(queue.filter(p=>p.dispatch_date&&p.dispatch_date<t0).map(p=>p.job_name)).size;
 const free=[...new Set(sheets.map(s=>keyOf(s.material,s.thickness_mm,s.sheet_size)))].reduce((n,k)=>n+Math.max(0,have(k)-neededBy(k)),0),needAll=[...need.values()].reduce((n,e)=>n+e.n,0);
 const totalCard=<StatCard icon={Layers} label="Total sheets" value={d.available} caption={coLine} trend={inW||outW?{text:`${inW} in, ${outW} out this week`,dir:inW>outW?'up':inW<outW?'down':'flat'}:undefined} onClick={()=>navigate('Full Sheets')}/>;
 const lowStat=<StatCard icon={AlertTriangle} label="Low stock" value={d.low_stock.length} caption="Lines at or below their minimum" tone={d.low_stock.length?'warn':undefined} onClick={lowOpen}/>;

 // ---- each person's dashboard, in the same six steps ----
 const L:Record<View,{buttons:React.ReactNode;cards:React.ReactNode;alerts?:React.ReactNode;work?:[React.ReactNode,React.ReactNode];pictures?:React.ReactNode[];main?:React.ReactNode;side?:React.ReactNode[]}>={
  office:{buttons:<>{can('stock.receive')&&btn('Register new sheets','Receive Sheets',Plus,true)}{can('jobs.edit')&&btn('Add a job','Jobs',ClipboardList)}</>,
   cards:<>{totalCard}<StatCard icon={PackageCheck} label="Available" value={free} caption="Free for new jobs after the queue" onClick={()=>navigate('Full Sheets')}/>
    <StatCard icon={ListOrdered} label="Queue needs" value={needAll} caption={short.length?`${short.length} line(s) short or need a loan`:'All covered by stock'} tone={short.some(e=>e.kind==='short')?'bad':short.length?'warn':undefined} onClick={()=>navigate('Job Queue')}/>{lowStat}</>,
   alerts:<>{can('jobs.edit')&&<LaserProblems api={api} can={can} tick={tick} onChanged={onChanged} navigate={navigate}/>}{pend>0&&can('approvals.decide')&&<ApprovalsQueue api={api} can={can} rows={sheets} onChanged={onChanged||(()=>{})} tick={tick}/>}</>,
   work:[needsAttention,nextCard],pictures:[donut(),thick(),racks()],main:can('history.view')?activityCard:undefined,
   side:[can('jobs.view')?finishedCard:null,lowCard,ledgerCard(false),sectionsCard,can('users.manage')?<SystemPanel key="sys" api={api} navigate={navigate} tick={tick}/>:null]},
  store:{buttons:<>{btn('Register new sheets','Receive Sheets',Plus,true)}{can('count.submit')&&btn('Count a rack','Stock Count',ClipboardCheck)}</>,
   cards:<>{totalCard}{lowStat}<StatCard icon={Scissors} label="Leftovers on the shelf" value={d.leftovers} caption="Pieces in sections L1 to L5" onClick={()=>navigate('Leftovers')}/>
    <StatCard icon={ClipboardCheck} label="Counts waiting" value={d.approvals?.counts??0} caption="Your counts the manager has not checked" tone={d.approvals?.counts?'warn':undefined} onClick={()=>navigate('Stock Count')}/></>,
   alerts:can('count.submit')?<CountToday api={api} tick={tick} onOpen={()=>navigate('Stock Count')}/>:undefined,
   work:[queueShort,deliveriesCard],pictures:[racks(),sectionsCard],main:activityCard,side:[lowCard,ledgerCard(false)]},
  designer:{buttons:<>{btn('Are my jobs cut?','Job Done',ClipboardList,true)}</>,
   cards:<><StatCard icon={ClipboardList} label="My jobs at the laser" value={designerMine.length} caption="Not finished yet" onClick={()=>navigate('Job Done')}/>
    <StatCard icon={Scissors} label="Sheets cut on my jobs" value={`${dCut} / ${dAll}`} caption="On my open jobs"/>
    <StatCard icon={Clock} label="Due today or late" value={myLate} caption="Dispatch date reached" tone={myLate?'warn':undefined}/>
    <StatCard icon={CheckCircle2} label="Job done this week" value={doneWeek} caption="Cut and gone for bending" onClick={()=>navigate('Job Done')}/></>,
   work:[myJobsCard,nextCard],main:finishedCard,side:[lowCard]},
  owner:{buttons:<>{btn('Reports','Reports',BarChart3,true)}</>,
   cards:<><StatCard icon={Scissors} label="Sheets cut this week" value={weekCut} caption={diff===0?`Same as last week (${prevCut})`:`${diff>0?'+':''}${diff} on last week (${prevCut})`} onClick={()=>navigate('Reports')}/>
    <StatCard icon={Clock} label="Late jobs" value={lateJobs} caption="Dispatch date already passed" tone={lateJobs?'warn':undefined} onClick={()=>navigate('Job Queue')}/>
    <StatCard icon={XCircle} label="Ruined this week" value={d.ruined_week??0} caption={`Last week ${d.ruined_prev_week??0}`} tone={d.ruined_week?'warn':undefined}/>{totalCard}</>,
   work:[weekCard,lateCard],pictures:[donut(),thick()],side:[ledgerCard(false),lowCard]},
  accounts:{buttons:<>{btn('Reports','Reports',BarChart3,true)}</>,
   cards:<><StatCard icon={ArrowLeftRight} label="Owed between companies" value={owed} caption="Sheets not paid back yet" tone={owed?'warn':undefined} onClick={()=>navigate('Borrowing & Returns')}/>
    <StatCard icon={PackagePlus} label="Received this month" value={month?.totals.received??0} caption="Full sheets delivered"/>
    <StatCard icon={Scissors} label="Cut this month" value={month?.totals.cut??0} caption="Full sheets used"/>
    <StatCard icon={XCircle} label="Ruined this month" value={month?.totals.scrapped??0} caption="Failed cuts, counted apart" tone={month?.totals.scrapped?'warn':undefined}/></>,
   work:[ledgerCard(true),downloadsCard],pictures:[donut()],main:activityCard}};
 const x=L[v],side=(x.side||[]).filter(Boolean);
 return<div className="office">
  <DashboardHeader name={me||''} sub={SUB[v]} actions={x.buttons}/>
  <div className="statGrid">{x.cards}</div>
  {x.alerts}
  {x.work&&<div className="dashRow two">{x.work[0]}{x.work[1]}</div>}
  {x.pictures&&<div className={'dashRow pics'+x.pictures.length}>{x.pictures.map((p,i)=><div className="picCell" key={i}>{p}</div>)}</div>}
  {(x.main||side.length>0)&&<div className={'dashRow '+(x.main&&side.length?'wide':'single')}>
   {x.main}{side.length>0&&<div className="sideStack">{side.map((c,i)=><div key={i}>{c}</div>)}</div>}</div>}
  {drawer?.kind==='shelf'&&(()=>{const here=sheets.filter(s=>s.location_code===drawer.code&&s.available>0),n=here.reduce((a,s)=>a+s.available,0);
   return<StockDrawer title={`Shelf ${drawer.code}`} sub={n?`${n} full sheet(s)`:'Empty'} onClose={closeDrawer} footer={<button type="button" onClick={()=>{closeDrawer();navigate('Full Sheets')}}>Open sheet inventory</button>}>
    {here.length===0?<p className="emptyState">Nothing is on this shelf.</p>:<table className="drawerTable nocards"><thead><tr><th>Sheet</th><th>Company</th><th className="num">Sheets</th></tr></thead><tbody>
     {here.map(s=><tr key={s.id}><td><b>{s.material}</b> {Number(s.thickness_mm)} mm {s.sheet_size}{lowSet.has(keyOf(s.material,s.thickness_mm,s.sheet_size)+'|'+s.company)&&<span className="evBadge warn">Low</span>}</td><td>{s.company}</td><td className="num"><b>{s.available}</b></td></tr>)}</tbody></table>}
   </StockDrawer>})()}
  {drawer?.kind==='line'&&(()=>{const ln=drawer.x,k=keyOf(ln.material,ln.thickness_mm,ln.sheet_size),where=sheets.filter(s=>keyOf(s.material,s.thickness_mm,s.sheet_size)===k&&s.available>0),other=have(k)-have(k,ln.company),q=neededBy(k);
   return<StockDrawer title={`${ln.material} ${Number(ln.thickness_mm)} mm ${ln.sheet_size}`} sub={`${ln.company}: ${ln.available} left, minimum ${ln.min_qty??d.low_stock_at}`} onClose={closeDrawer} footer={(can('stock.receive')||(can('loan.request')&&other>0))?<>
     {can('stock.receive')&&<button type="button" className="primary" onClick={()=>{closeDrawer();navigate('Receive Sheets')}}>Register new sheets</button>}
     {can('loan.request')&&other>0&&<button type="button" onClick={()=>{closeDrawer();navigate('Borrowing & Returns')}}>Borrow from the other company</button>}</>:undefined}>
    <dl className="facts"><div><dt>{ln.company}</dt><dd>{ln.available}</dd></div><div><dt>Other company</dt><dd>{other}</dd></div>{wantQueue&&<div><dt>Queue needs</dt><dd>{q}</dd></div>}{wantPieces&&<div><dt>Leftover pieces</dt><dd>{lefts(ln.material,ln.thickness_mm)}</dd></div>}</dl>
    {where.length===0?<p className="emptyState">No full sheets of this kind on any rack.</p>:<table className="drawerTable nocards"><thead><tr><th>Rack</th><th>Company</th><th className="num">Sheets</th></tr></thead><tbody>
     {where.map(s=><tr key={s.id}><td><b>{s.location_code}</b></td><td>{s.company}</td><td className="num"><b>{s.available}</b></td></tr>)}</tbody></table>}
   </StockDrawer>})()}
 </div>}

// Problems Rahul reported from the laser. Shown first to the office until someone marks them solved.
type Prob={id:number;kind:string;label:string;note:string|null;reported_at:string;reported_by:string;job_name:string;program_no:string;material:string;thickness_mm:string;sheet_size:string};
function LaserProblems({api,can,tick=0,onChanged,navigate}:{api:Api;can:(p:string)=>boolean;tick?:number;onChanged?:()=>void;navigate:(p:string)=>void}){
 const[items,setItems]=useState<Prob[]>([]),[err,setErr]=useState('');
 const load=()=>api('/jobs/problems').then(d=>setItems(d.items)).catch(()=>{});
 useEffect(()=>{load()},[api,tick]);// eslint-disable-line
 if(!items.length)return null;
 return<section className="panel problemsPanel"><h2>Problems from the laser ({items.length})</h2>{err&&<p className="error">{err}</p>}
  <AnimatePresence initial={false}>{items.map(x=><m.div layout initial={false} exit={{opacity:0,height:0,paddingTop:0,paddingBottom:0,marginTop:0,marginBottom:0,backgroundColor:'#dff3e7',transition:{duration:.35}}} key={x.id} className="reviewLine"><b>{PROBLEM_LABEL[x.kind]||x.label}: job {x.job_name}, program {x.program_no}</b>
   <div className="actions"><button onClick={()=>navigate('Job Queue')}>Open queue</button>{can('jobs.edit')&&<button className="primary" onClick={async()=>{setErr('');try{await api(`/jobs/problems/${x.id}/solve`,'POST',{});await load();onChanged?.()}catch(e){setErr((e as Error).message)}}}>Mark solved</button>}</div>
   <small>{x.material} {Number(x.thickness_mm)} mm {x.sheet_size}{x.note?` · “${x.note}”`:''} · reported by {x.reported_by} at {new Date(x.reported_at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:true})}</small></m.div>)}</AnimatePresence>
 </section>}


// Jaise only: are backups running, and does anyone need help signing in?
function SystemPanel({api,navigate,tick}:{api:Api;navigate:(p:string)=>void;tick:number}){
 const[b,setB]=useState<{latest:{name:string;modified:string}|null}|null>(null),[u,setU]=useState<{display_name:string;must_change:boolean;active:boolean}[]>([]);
 useEffect(()=>{api('/backup/status').then(setB).catch(()=>setB({latest:null}));api('/users').then(r=>setU(r.items)).catch(()=>{})},[api,tick]);
 const last=b?.latest,hours=last?(Date.now()-new Date(last.modified).getTime())/36e5:Infinity,waiting=u.filter(x=>x.active&&x.must_change);
 return<Panel title="System" action={<button className="subtleAction" onClick={()=>navigate('Backups')}>Backups</button>}>
  <div className="reviewLine"><span><b>Last backup</b><small>{last?new Date(last.modified).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:true}):'No backup found in the backup folder'}</small></span><span className={'statusChip '+(hours<=26?'done':'bad')}>{hours<=26?'OK':'Check backups'}</span></div>
  <div className="reviewLine clickable" onClick={()=>navigate('Users')}><span><b>Accounts not set up yet</b><small>{waiting.length?waiting.map(x=>x.display_name).join(', ')+' must still choose a password':'Everyone has signed in and chosen a password'}</small></span><span className={'statusChip '+(waiting.length?'waiting':'done')}>{waiting.length}</span></div>
 </Panel>}

