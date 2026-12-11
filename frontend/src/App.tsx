import ReportsPage from'./ReportsPage';
import{ApprovalsQueue,LoansPage,StockCountPage}from'./ApprovalsPage';
import{useEffect,useState,type FormEvent}from'react';
import RoleDashboard from './RoleDashboard';
import CatalogPage from'./CatalogPage';
import ImportPage from'./ImportPage';
import JobQueue from'./JobQueue';
import JobsPage from'./JobsPage';
import JobDonePage from'./JobDonePage';
import ActivityLog from'./ActivityLog';
import SettingsPage from './SettingsPage';
// Loaded only when the sign-in screen is on screen, so the shop-floor screens never
// download the 3D library they do not use.
import LoginHero from './LoginHero';
import ErrorBoundary from './ErrorBoundary';

import SheetInventory from './SheetInventory';
import ReceiveSheets from './ReceiveSheets';
import{LazyMotion}from'motion/react';
import Sidebar,{pageLabel}from'./dashboard/Sidebar';
import TopNavbar from'./dashboard/TopNavbar';
import GlobalSearch from'./dashboard/GlobalSearch';
import NotificationDropdown from'./dashboard/NotificationDropdown';
import{useDesktopAlerts}from'./dashboard/useDesktopAlerts';
import UserProfileDropdown from'./dashboard/UserProfileDropdown';
const motionFeatures=()=>import('./motionFeatures').then(r=>r.default);
import OperatorScreen from'./OperatorScreen';
import NoticeView,{type NoticeRef}from'./NoticeView';
import LeftoversPage from'./LeftoversPage';
import BackupsPage from'./BackupsPage';
import UsersPage,{ROLE_LABELS}from'./UsersPage';
type U={id:string;display_name:string;role:string;must_change:boolean;permissions:string[]};type B={id:number;company:string;material:string;thickness_mm:string;sheet_size:string;location_code:string;available:number;issued:number};
type Tx={id:number;action:string;qty:number;created_at:string;display_name:string;company:string;material:string;location_code:string;voided_at:string|null;void_reason:string|null;thickness_mm:string;sheet_size:string;note:string|null;job_number:string|null};
const ACTION_LABEL:Record<string,string>={OPENING:'Opening stock',RECEIPT:'Received',ISSUE:'Issued to laser',RETURN:'Returned untouched',CUT_COMPLETE:'Cut',SCRAP:'Scrapped (failed cut)',LOAN_OUT:'Lent out',LOAN_IN:'Borrowed in',REPAY_OUT:'Paid back',REPAY_IN:'Repayment received',COUNT_UP:'Stock count up',COUNT_DOWN:'Stock count down',RECEIPT_VOID:'Receipt corrected'};
type Catalog={companies:{code:string;name:string}[];materials:string[];sizes:string[];size_details?:{code:string;width_mm:number;length_mm:number}[];thicknesses:string[];locations:{code:string;kind:string}[]};
const uid=()=>typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():'k'+Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
// Pass idem to reuse one key across retries of the same save, so a repeat after a lost reply is not booked twice.
// A session that ran out (server restart, signed out elsewhere) goes back to the sign-in screen instead of
// showing "Login required" on every button. /auth/* answers 401 for a wrong password, so it is left alone.
let onSessionExpired=()=>{};
const send=async(path:string,method:string,body:object|undefined,idem:string|undefined)=>{const r=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json',...(method!=='GET'?{'Idempotency-Key':idem||uid()}: {})},body:body?JSON.stringify(body):undefined});const data=await r.json().catch(()=>({}));if(r.status===401&&!path.startsWith('/auth/'))onSessionExpired();if(!r.ok)throw new Error(data.error||'Request failed');return data};
// Every save, on every page: a double-click joins the request already on its way, and pressing again after a
// failure (shop-floor Wi-Fi dropped the reply) resends the same Idempotency-Key, so the server answers the
// first result instead of booking it twice. The key is forgotten on success, or after 15 minutes.
const inFlight=new Map<string,Promise<any>>(),retryKeys=new Map<string,{k:string;until:number}>();
const call=(path:string,method='GET',body?:object,idem?:string):Promise<any>=>{if(method==='GET'||idem)return send(path,method,body,idem);
 const sig=method+' '+path+' '+JSON.stringify(body??null),busy=inFlight.get(sig);if(busy)return busy;
 const now=Date.now(),old=retryKeys.get(sig),k=old&&old.until>now?old.k:uid();retryKeys.set(sig,{k,until:now+15*60e3});
 const p=send(path,method,body,k).then(d=>{retryKeys.delete(sig);return d}).finally(()=>inFlight.delete(sig));inFlight.set(sig,p);return p};
// The menu width a person picked is remembered on this device. Tablets start with the slim menu.
const readCompact=():boolean|null=>{try{const v=localStorage.getItem('ft.menu');return v==='slim'?true:v==='wide'?false:null}catch{return null}};
function useMedia(q:string){const[on,setOn]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia(q).matches);useEffect(()=>{const mq=matchMedia(q),f=()=>setOn(mq.matches);mq.addEventListener('change',f);return()=>mq.removeEventListener('change',f)},[q]);return on}
export default function App(){
const [compactPref,setCompactPref]=useState<boolean|null>(readCompact),[moving,setMoving]=useState(false),tablet=useMedia('(min-width: 900px) and (max-width: 1199px)'),compact=compactPref??tablet;
const [down,setDown]=useState(false),[knownPw,setKnownPw]=useState(false),[pending,setPending]=useState(0),[intro,setIntro]=useState(false),[menuOpen,setMenuOpen]=useState(false),[tick,setTick]=useState(0),[notices,setNotices]=useState<{items:{id:number;message:string;created_at:string;read_at:string|null;job_id:string|null;problem_id:number|null}[];unread:number}>({items:[],unread:0}),[viewing,setViewing]=useState<NoticeRef|null>(null),[user,setUser]=useState<U|null>(null),[ready,setReady]=useState(false),[live,setLive]=useState(true),[showPw,setShowPw]=useState(false),[busy,setBusy]=useState(false),[voidId,setVoidId]=useState(0),[voidReason,setVoidReason]=useState(''),[credentials,setCredentials]=useState({username:'',password:''}),[page,setPage]=useState(()=>decodeURIComponent(location.hash.slice(1))||'Dashboard'),[error,setError]=useState(''),[saving,setSaving]=useState(false),[rows,setRows]=useState<B[]>([]),[transactions,setTransactions]=useState<Tx[]>([]),[catalog,setCatalog]=useState<Catalog|null>(null),[pw,setPw]=useState({current_password:'',new_password:''});
async function refresh(){if(!user||user.must_change)return;try{setLive(true);if(can('approvals.view'))call('/approvals/summary').then(x=>setPending(x.pending_loans+x.pending_counts)).catch(()=>{});const [a,c,d,n]=await Promise.all([call('/stock'),can('history.view')?call('/transactions'):Promise.resolve({items:[]}),call('/catalog'),call('/notifications')]);setRows(a.items);setTransactions(c.items);setCatalog(d);setNotices(n)}catch(e){const m=(e as Error).message;if(/fetch|network|load failed/i.test(m))setLive(false);else setError(m)}}
// Server off or network down: say so instead of showing a sign-in form that cannot work.
const connect=()=>{setDown(false);setReady(false);call('/auth/me').then(r=>setUser(r.user)).catch(e=>{if(/fetch|network|load failed/i.test((e as Error).message))setDown(true)}).finally(()=>setReady(true))};
useEffect(connect,[]);
// The shop floor loses Wi-Fi now and then. Show it plainly, keep retrying, and refetch on the way back.
useEffect(()=>{if(!user)return;refresh();
 let socket:WebSocket|null=null,retry:ReturnType<typeof setTimeout>|null=null,closed=false,wait=1000;
 const open=()=>{if(closed)return;
  const scheme=location.protocol==='https:'?'wss:':'ws:';
  socket=new WebSocket(scheme+'//'+location.host+'/api/live');
  socket.onopen=()=>{wait=1000;refresh();setTick(t=>t+1)};
  socket.onmessage=()=>{refresh();setTick(t=>t+1)};
  socket.onclose=()=>{if(closed)return;refresh();retry=setTimeout(open,wait);wait=Math.min(wait*2,15000)};
  socket.onerror=()=>socket?.close()};
 open();
 const timer=setInterval(()=>{refresh();setTick(t=>t+1)},30000);
 return()=>{closed=true;if(retry)clearTimeout(retry);socket?.close();clearInterval(timer)}},[user]);
// On a phone every table turns into a stack of small cards (see .cardable in styles.css).
// Each cell is labelled with its column name for that. Tables of input fields are left alone.
useEffect(()=>{if(!user)return;const root=document.querySelector('main.content');if(!root)return;
 const label=()=>root.querySelectorAll('table').forEach(t=>{const heads=[...t.querySelectorAll('thead th')].map(th=>th.textContent?.trim()||'');if(!heads.length)return;
  if(!t.classList.contains('jobLines')&&!t.classList.contains('nocards'))t.classList.add('cardable');t.querySelectorAll('tbody tr').forEach(tr=>[...tr.children].forEach((c,i)=>{const td=c as HTMLTableCellElement,h=td.colSpan>1?'':heads[i]||'';if(td.dataset.label!==h)td.dataset.label=h}))});
 label();const mo=new MutationObserver(label);mo.observe(root,{childList:true,subtree:true});return()=>mo.disconnect()},[user,page]);
useEffect(()=>{if(!intro)return;const t=setTimeout(()=>setIntro(false),1800);return()=>clearTimeout(t)},[intro]);
// On a small phone the sign-in form is scrolled down to reach the button; start the dashboard at the top.
async function login(e:FormEvent){e.preventDefault();if(busy)return;setError('');setBusy(true);
 try{const r=await call('/auth/login','POST',{...credentials,username:credentials.username.trim()});setUser(r.user);if(r.user.must_change){setPw({current_password:credentials.password,new_password:''});setKnownPw(true)}else setKnownPw(false);setCredentials({username:'',password:''});setShowPw(false);setIntro(true);window.scrollTo(0,0)}
 catch(e){setError((e as Error).message)}finally{setBusy(false)}}
async function changePassword(e:FormEvent){e.preventDefault();if(busy)return;setError('');setBusy(true);
 try{await call('/auth/change-password','POST',pw);const r=await call('/auth/me');setUser(r.user);setPw({current_password:'',new_password:''});setShowPw(false);setIntro(true);window.scrollTo(0,0)}
 catch(e){setError((e as Error).message)}finally{setBusy(false)}}
async function logout(){await call('/auth/logout','POST',{}).catch(()=>{});setUser(null);setPw({current_password:'',new_password:''});setKnownPw(false);setPage('Dashboard')}
const role=user?.role||'designer';
useEffect(()=>{onSessionExpired=()=>{setUser(null);setPage('Dashboard')};return()=>{onSessionExpired=()=>{}}},[]);
// The laser PC signs out after 20 idle minutes, but never while a cut timer is running: a long cut has no taps.
useEffect(()=>{if(!user||user.role!=='operator')return;const idle=async()=>{try{if((await call('/jobs/queue')).items.some((x:{cut_started_at:string|null})=>x.cut_started_at)){reset();return}}catch{/* offline: sign out as before */}logout()};let t=setTimeout(idle,20*60*1000);const reset=()=>{clearTimeout(t);t=setTimeout(idle,20*60*1000)};const ev=['pointerdown','keydown'];ev.forEach(e=>window.addEventListener(e,reset));return()=>{clearTimeout(t);ev.forEach(e=>window.removeEventListener(e,reset))}},[user]);
const can=(p:string)=>!!user?.permissions.includes(p);
// New notices: tab title always; chime and Windows pop-up when the person switched alerts on.
const alerts=useDesktopAlerts(notices.items,notices.unread,()=>{setPage('Notices');setError('');setMenuOpen(false)});
// Notices open from the bell in the top bar; Import Stock is a tab inside Stock In.
const navPages=role==='operator'?['Dashboard','Full Sheets','Leftovers']:['Dashboard','Full Sheets','Leftovers',...(can('jobs.view')?['Job Queue','Jobs','Job Done']:[]),...(can('stock.receive')?['Receive Sheets']:[]),...(can('history.view')?['History']:[]),...(can('approvals.view')?['Approvals']:[]),...(can('loans.view')?['Borrowing & Returns']:[]),...(can('count.submit')&&role!=='operator'?['Stock Count']:[]),...(can('reports.basic')?['Reports']:[]),...(can('catalog.edit')?['Catalog','Settings']:[]),...(can('audit.view')?['Activity Log']:[]),...(can('users.manage')?['Users','Backups']:[])];
const futurePages:string[]=[];
// "View" on a notice opens it in a side panel and marks just that one read.
const viewNotice=(n:NoticeRef)=>{setViewing(n);call(`/notifications/${n.id}/read`,'POST',{}).then(refresh).catch(()=>{})};
// The page lives in the address bar (#Job%20Queue), so F5 and Back/Forward stay on the same screen.
useEffect(()=>{const on=()=>setPage(decodeURIComponent(location.hash.slice(1))||'Dashboard');window.addEventListener('hashchange',on);return()=>window.removeEventListener('hashchange',on)},[]);
const go=(p:string)=>{setPage(p);setError('');setMenuOpen(false);window.scrollTo(0,0)};

const searchPages=[...navPages,'Notices',...(can('stock.receive')?['Import Stock']:[])].map(id=>({id,label:id==='Import Stock'?'Import stock from Excel':pageLabel(id,role)}));
// A page this person may not open (old link, other role) falls back to Dashboard.
useEffect(()=>{if(!user||user.must_change)return;if(!searchPages.some(x=>x.id===page)){setPage('Dashboard');return}if(decodeURIComponent(location.hash.slice(1))!==page)location.hash=encodeURIComponent(page)},[page,user]);
const toggleMenuWidth=()=>{const next=!compact;setMoving(true);setTimeout(()=>setMoving(false),320);setCompactPref(next);try{localStorage.setItem('ft.menu',next?'slim':'wide')}catch{/* private mode: not remembered */}};

if(!ready)return <main className="loading">Connecting to factory server…</main>;
if(down)return <main className="loading"><div className="serverDown"><img src="/fasttrack_logo.svg" alt=""/><h1>Can't reach the factory server</h1><p>Fastrack Inventory System is not answering. The server PC may be off, or this device is not on the factory network.</p><button className="primary" onClick={connect}>Try again</button></div></main>;
if(!user)return <main className="login login--glass"><LoginHero/><section className="loginPanel"><div className="loginCol">
 <div className="loginBrand"><img src="/fasttrack_logo.svg" alt=""/><span><b>FASTRACK</b><small>Inventory System</small></span></div>
 <h1 className="loginTitle">Sign in</h1>
 <p className="loginLede">Sheet stock, leftovers and laser jobs for Fastrack Metallic and PROMED.</p>
 <form onSubmit={login}>
  <label htmlFor="login-username">Employee username</label>
  {/* Phone keyboards capitalise and autocorrect by default, which turns rahul into Rahul. */}
  <div className="field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.9-3.6 3.7-5.6 7.2-5.6s6.3 2 7.2 5.6"/></svg>
  <input id="login-username" name="username" type="text" required placeholder="name@role, like rahul@operator" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={credentials.username} onChange={e=>setCredentials({...credentials,username:e.target.value})}/></div>
  <label htmlFor="login-password">Password</label>
  <div className="pwWrap field"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="1.6"/><path d="M8.3 10.5V8a3.7 3.7 0 0 1 7.4 0v2.5"/></svg>
   <input id="login-password" name="password" required type={showPw?'text':'password'} autoComplete="current-password" enterKeyHint="go" value={credentials.password} onChange={e=>setCredentials({...credentials,password:e.target.value})}/>
   <button type="button" className="pwToggle" onClick={()=>setShowPw(!showPw)} aria-pressed={showPw}>{showPw?'Hide':'Show'}</button>
  </div>
  <div className="signInFrame"><button className="signIn" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></div>
  {error&&<p className="error">{error}</p>}
 </form>
 <p className="quiet">Locked out, or no account yet? Ask your administrator.</p>
</div><p className="loginFoot">Fastrack Metallic and PROMED. Runs on the factory network only.</p></section></main>;
if(user.must_change)return <main className="login login--glass"><LoginHero/><section className="loginPanel"><div className="loginCol">
 <div className="loginBrand"><img src="/fasttrack_logo.svg" alt=""/><span><b>FASTRACK</b><small>Inventory System</small></span></div>
 <h1 className="loginTitle">Your password</h1>
 <p className="loginLede">You signed in with the temporary password the administrator gave you. Pick your own to carry on, and keep it to yourself.</p>
 <form onSubmit={changePassword}>
  {knownPw&&pw.current_password?<p className="quiet fieldNote">Signed in as <b>{user.display_name}</b>. Just type your new password below.</p>:<>
  <label htmlFor="cp-current">Password you signed in with</label>
  {/* readOnly until clicked: stops Chrome from filling in a saved password (often the admin's) */}
  <input id="cp-current" name="fastrack-signin-check" required readOnly onFocus={e=>e.currentTarget.readOnly=false} type={showPw?'text':'password'} autoComplete="off" value={pw.current_password} onChange={e=>setPw({...pw,current_password:e.target.value})}/></>}
  <label htmlFor="cp-new">Your new password</label>
  <div className="pwWrap">
   <input id="cp-new" name="new-password" required minLength={12} type={showPw?'text':'password'} autoComplete="new-password" value={pw.new_password} onChange={e=>setPw({...pw,new_password:e.target.value})}/>
   <button type="button" className="pwToggle" onClick={()=>setShowPw(!showPw)} aria-pressed={showPw}>{showPw?'Hide':'Show'}</button>
  </div>
  <p className="quiet fieldNote">At least 12 characters. A short sentence you will remember works well.</p>
  <div className="signInFrame"><button className="signIn" disabled={busy}>{busy?'Saving…':'Save and carry on'}</button></div>
  {error&&<p className="error">{error}</p>}
  <button type="button" className="ghost" onClick={logout}>Sign out</button>
 </form>
</div><p className="loginFoot">Fastrack Metallic and PROMED. Runs on the factory network only.</p></section></main>;
return <LazyMotion features={motionFeatures} strict><div className={'layout'+(compact?' sbCompact':'')+(moving?' sbMoving':'')}>{intro&&<div className="introSplash" aria-hidden="true" onAnimationEnd={e=>{if(e.animationName==='introOut')setIntro(false)}}><div className="introMark"><img src="/fasttrack_logo.svg" alt=""/><b>FASTRACK</b><small>Inventory System</small></div></div>}
<Sidebar pages={navPages} page={page} role={role} compact={compact} open={menuOpen} badges={{Approvals:pending}} onNavigate={go} onToggle={toggleMenuWidth} onClose={()=>setMenuOpen(false)}/>
{menuOpen&&<div className="sbBackdrop" aria-hidden="true" onClick={()=>setMenuOpen(false)}/>}
<div className="shell">
<TopNavbar title={pageLabel(page,role)} live={live} menuOpen={menuOpen} attention={pending+notices.unread>0} onMenu={()=>setMenuOpen(true)}
 search={role==='operator'?null:<GlobalSearch pages={searchPages} rows={rows} api={call} canJobs={can('jobs.view')} onGo={go} tick={tick}/>}
 notifications={<NotificationDropdown items={notices.items} unread={notices.unread} onReadAll={async()=>{await call('/notifications/read','POST',{});await refresh()}} onSeeAll={()=>go('Notices')} onView={viewNotice} alerts={alerts}/>}
 profile={<UserProfileDropdown name={user.display_name} roleLabel={ROLE_LABELS[user.role]||user.role} api={call} onLogout={logout}/>}/>
<main className="content" key={page}><ErrorBoundary>
{!live&&<div className="offlineBanner" role="status">Connection lost — reconnecting… The screen will refresh by itself once the network is back. Do not re-enter anything you already saved.</div>}{error&&<p className="error">{error} <button onClick={()=>setError('')}>Dismiss</button></p>}
{page==='Dashboard'&&role==='operator'&&<OperatorScreen tick={tick} api={call} name={user.display_name} onSignOut={logout} onChanged={refresh}/>}
{page==='Dashboard'&&role!=='operator'&&<RoleDashboard tick={tick} onChanged={refresh} role={role} me={user.display_name} api={call} can={can} sheets={rows} catalog={catalog} transactions={transactions} navigate={go}/>}
{(page==='Receive Sheets'||page==='Import Stock')&&can('stock.receive')&&<div className="tabs" role="tablist" aria-label="Stock in"><button type="button" role="tab" aria-selected={page==='Receive Sheets'} className={page==='Receive Sheets'?'on':''} onClick={()=>go('Receive Sheets')}>Receive sheets</button><button type="button" role="tab" aria-selected={page==='Import Stock'} className={page==='Import Stock'?'on':''} onClick={()=>go('Import Stock')}>Import from Excel</button></div>}
{page==='Reports'&&can('reports.basic')&&<ReportsPage tick={tick} api={call} can={can}/>}
{page==='Approvals'&&can('approvals.view')&&<ApprovalsQueue tick={tick} api={call} can={can} rows={rows} onChanged={refresh}/>}
{page==='Borrowing & Returns'&&can('loans.view')&&<LoansPage tick={tick} api={call} can={can} catalog={catalog} onChanged={refresh}/>}
{page==='Stock Count'&&can('count.submit')&&<StockCountPage tick={tick} api={call} can={can} rows={rows} onChanged={refresh}/>}
{page==='Leftovers'&&<LeftoversPage tick={tick} api={call} can={can} catalog={catalog} onChanged={refresh}/>}
{page==='Catalog'&&can('catalog.edit')&&<CatalogPage tick={tick} api={call} onChanged={refresh} can={can}/>}
{page==='Settings'&&can('catalog.edit')&&<SettingsPage api={call} catalog={catalog} onChanged={refresh}/>}
{page==='Import Stock'&&can('stock.receive')&&<ImportPage api={call} canOpening={can('stock.opening')} onDone={refresh}/>}
{page==='Activity Log'&&can('audit.view')&&<ActivityLog tick={tick} api={call}/>}
{page==='Backups'&&can('users.manage')&&<BackupsPage tick={tick} api={call}/>}
{page==='Users'&&can('users.manage')&&<UsersPage tick={tick} api={call} meId={user.id}/>}
{page==='Job Queue'&&can('jobs.view')&&<JobQueue tick={tick} api={call} can={can} catalog={catalog} onChanged={refresh}/>}
{page==='Job Done'&&can('jobs.view')&&<JobDonePage api={call} can={can} role={role} tick={tick} onChanged={refresh} navigate={go}/>}
{page==='Jobs'&&can('jobs.view')&&<JobsPage tick={tick} stock={rows} api={call} can={can} catalog={catalog} onChanged={refresh}/>}
{page==='Notices'&&<section className="panel"><h2>Notices</h2>{notices.items.length===0?<p>Nothing yet. You are told here when cutting is completed on your jobs.</p>:<div>{notices.items.map(n=><div key={n.id} className={'reviewLine noticeLine'+(n.problem_id?' problem':'')} style={n.read_at?{opacity:.6}:{fontWeight:700}}><span>{n.message}<small> · {new Date(n.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}</small></span>{(n.problem_id||n.job_id)&&<button onClick={()=>viewNotice(n)}>View</button>}</div>)}</div>}{notices.unread>0&&<button className="primary" onClick={async()=>{await call('/notifications/read','POST',{});refresh()}}>Mark all as read</button>}</section>}
{futurePages.includes(page)&&<section className="panel plannedPage"><div className="plannedIcon">◇</div><h2>{page}</h2><p>This page is not built yet. Nothing is saved from here.</p><div className="plannedTag">Coming later</div><div className="actions"><button onClick={()=>setPage('Dashboard')}>Return to dashboard</button></div></section>}
{page==='Full Sheets'&&<SheetInventory rows={rows} transactions={transactions} catalog={catalog} api={call} can={can} navigate={go}/>}
{page==='Receive Sheets'&&can('stock.receive')&&(catalog?<ReceiveSheets api={call} can={can} catalog={catalog} onDone={refresh}/>:<section className="panel"><h2>Receive full sheets</h2><p>{live?'Loading the sheet lists…':'Could not load the sheet lists. They load again as soon as the connection is back.'}</p></section>)}

{page==='History'&&<section className="panel"><h2>Stock movement history</h2>
{can('stock.void')&&<p>Sheets booked into the wrong rack? Find the receipt below and choose <b>Correct</b>. The sheets are taken off that rack with a reason, and the correction is kept in the activity log.</p>}
<div className="scroll"><table><thead><tr><th>When</th><th>Action</th><th>Material</th><th>Company</th><th>Quantity</th><th>Employee</th>{can('stock.void')&&<th aria-label="Actions"></th>}</tr></thead><tbody>{transactions.map(t=><tr key={t.id} style={t.voided_at?{opacity:.55,textDecoration:'line-through'}:undefined}><td>{new Date(t.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}</td><td>{ACTION_LABEL[t.action]||t.action}</td><td>{t.material} {t.thickness_mm} mm {t.sheet_size} · rack {t.location_code}{(t.job_number||t.note)&&<><br/><small>{[t.job_number&&`Job ${t.job_number}`,t.note].filter(Boolean).join(' · ')}</small></>}</td><td>{t.company}</td><td>{t.qty}</td><td>{t.display_name}</td>
{can('stock.void')&&<td style={{whiteSpace:'nowrap'}}>{['RECEIPT','OPENING'].includes(t.action)&&!t.voided_at&&(voidId===t.id?<span><input placeholder="Why?" value={voidReason} onChange={e=>setVoidReason(e.target.value)}/> <button className="primary" disabled={voidReason.trim().length<3||saving} onClick={async()=>{setSaving(true);setError('');try{await call(`/stock/receipt/${t.id}/void`,'POST',{reason:voidReason.trim()});setVoidId(0);setVoidReason('');await refresh()}catch(e){setError((e as Error).message)}finally{setSaving(false)}}}>Confirm</button> <button onClick={()=>setVoidId(0)}>Cancel</button></span>:<button onClick={()=>{setVoidId(t.id);setVoidReason('')}}>Correct</button>)}{t.voided_at&&<small>corrected: {t.void_reason}</small>}</td>}</tr>)}</tbody></table></div></section>}
</ErrorBoundary></main></div>{viewing&&<NoticeView notice={viewing} api={call} can={can} onClose={()=>setViewing(null)} onChanged={refresh} navigate={go}/>}</div></LazyMotion>}
