import{useEffect,useState}from'react';
import Tabs from './dashboard/Tabs';
import{photoUrl}from'./files';
type Row={id:number;action:string;target:string|null;detail:Record<string,unknown>;created_at:string;actor:string|null;has_photo?:boolean};
const LABEL:Record<string,string>={RUINED_PHOTO_ADDED:'Photo of a ruined sheet',WEEKLY_REPORT_SENT:'Weekly report emailed',REPORT_EMAILS_SET:'Report emails changed',USER_CREATED:'Account created',USER_CHANGED:'Account changed',PASSWORD_CHANGED:'Password changed',CATALOG_ADDED:'Catalog: added',CATALOG_RETIRED:'Catalog: retired',CATALOG_RESTORED:'Catalog: restored',STOCK_IMPORTED:'Stock imported from Excel',JOB_CREATED:'Job added',JOB_CHANGED:'Job changed',JOB_PROGRAMS_ADDED:'Programs added',JOB_COMPLETED:'Cutting completed',JOB_CANCELLED:'Job cancelled',QUEUE_ORDER_CHANGED:'Cutting order changed',PROGRAM_CHANGED:'Program edited',CUT_ON_OTHER_SIZE:'Cut on a bigger sheet',CUT_OUT_OF_ORDER:'Cut out of order (operator chose)',LASER_PROBLEM:'Problem reported at the laser',LASER_PROBLEM_SOLVED:'Laser problem solved',LEFTOVER_REGISTERED:'Leftover named',LEFTOVER_CUT:'Leftover cut',PRIORITY_CHANGED:'Priority changed',QUANTITY_CHANGED:'Sheets changed',PROGRAM_REOPENED:'Program reopened',SHEET_SCRAPPED:'Sheet scrapped (failed cut)',LOAN_FROM_LASER:'Borrowed at the laser',LOAN_REQUESTED:'Loan requested',LOAN_APPROVED:'Loan approved',LOAN_REJECTED:'Loan rejected',LOAN_REPAY_PROPOSED:'Repayment proposed',LOAN_REPAY_CONFIRMED:'Repayment confirmed',COUNT_APPROVED:'Stock count approved',COUNT_REJECTED:'Stock count rejected',RECEIPT_VOIDED:'Receipt corrected',LEFTOVER_RESERVATION_OVERRIDDEN:'Reserved leftover taken',LEFTOVER_SCRAPPED:'Leftover scrapped',SETTINGS_CHANGED:'Settings changed',LOW_STOCK_SET:'Low-stock level set',LOW_STOCK_CLEARED:'Low-stock level cleared'};
// One-click filters the Owner asked for.
const QUICK:{label:string;q:string;match:(r:Row)=>boolean}[]=[
 {label:'Self-approved',q:'',match:r=>r.detail?.self_approved===true},
 {label:'Reopened programs',q:'',match:r=>r.action==='PROGRAM_REOPENED'},
 {label:'Scrapped sheets',q:'',match:r=>r.action==='SHEET_SCRAPPED'},
 {label:'Reserved leftover taken',q:'',match:r=>r.action==='LEFTOVER_RESERVATION_OVERRIDDEN'},
 {label:'Receipt corrections',q:'',match:r=>r.action==='RECEIPT_VOIDED'}];
const detail=(d:Record<string,unknown>)=>Object.entries(d||{}).map(([k,v])=>`${k.replace(/_/g,' ')}: ${String(v)}`).join(' · ');
export default function ActivityLog({api,tick=0}:{api:(p:string)=>Promise<any>;tick?:number}){
 const[rows,setRows]=useState<Row[]>([]),[q,setQ]=useState(''),[err,setErr]=useState(''),[filter,setFilter]=useState(''),[photo,setPhoto]=useState<Row|null>(null);
 useEffect(()=>{const t=setTimeout(()=>api('/audit?q='+encodeURIComponent(q)).then(d=>setRows(d.items)).catch(e=>setErr(e.message)),250);return()=>clearTimeout(t)},[q,tick]);
 const active=QUICK.find(f=>f.label===filter);
 const shown=active?rows.filter(active.match):rows;
 return <section className="panel"><h2>Activity log</h2><p>Who changed what. Newest first (last 300).</p>
  <div className="fields"><label>Search<input value={q} onChange={e=>setQ(e.target.value)} placeholder="person, job, action…"/></label></div>
  <Tabs label="Show" value={filter} onChange={setFilter} options={[['','Everything'],...QUICK.map(f=>[f.label,f.label] as const)]}/>
  {err&&<p className="error">{err}</p>}
  <div className="scroll"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>About</th><th>Details</th></tr></thead><tbody>
  {shown.length===0&&<tr><td colSpan={5}>Nothing found.</td></tr>}
  {shown.map(r=><tr key={r.id}><td>{new Date(r.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}</td><td>{r.actor||'-'}</td><td>{LABEL[r.action]||r.action}</td><td>{r.target}</td><td><small>{detail(r.detail)}</small>{r.has_photo&&<button type="button" className="photoThumb" onClick={()=>setPhoto(r)} aria-label="See the photo"><img src={photoUrl(r.id)} alt="" loading="lazy"/>See photo</button>}</td></tr>)}
  </tbody></table></div>
  {photo&&<div className="photoView" role="dialog" aria-label="Photo of the ruined sheet" onClick={()=>setPhoto(null)}><figure onClick={e=>e.stopPropagation()}><img src={photoUrl(photo.id)} alt={`Ruined sheet: ${photo.target}`}/><figcaption><b>{photo.target}</b> · {String(photo.detail?.reason||'')} · {photo.actor} · {new Date(photo.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</figcaption><button type="button" onClick={()=>setPhoto(null)}>Close</button></figure></div>}</section>
}
