import{AnimatePresence,m}from'motion/react';
import Tabs from './dashboard/Tabs';
import{useCallback,useEffect,useState}from'react';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Cat={companies:{code:string;name:string}[];materials:string[];sizes:string[];thicknesses:string[];locations:{code:string;kind:string}[]};
type Row={id:number;company:string;material:string;thickness_mm:string;sheet_size:string;location_code:string;available:number};
type Loan={id:string;lender:string;borrower:string;material:string;thickness_mm:string;sheet_size:string;qty:number;repaid_qty:number;repay_pending_qty:number;status:string;reason:string|null;requested_by:string;decided_by:string|null;requested_at:string;self_approved:boolean;location_out:string|null;repay_location:string|null};
type Count={id:string;company:string;material:string;thickness_mm:string;sheet_size:string;location_code:string;system_qty:number;counted_qty:number;diff:number;status:string;note:string|null;submitted_by:string;decided_by:string|null;submitted_at:string;self_approved:boolean};
const LOAN_STATUS:Record<string,string>={requested:'Waiting for approval',open:'On loan',repay_pending:'Repayment waiting',repaid:'Repaid',rejected:'Rejected',cancelled:'Cancelled'};
const racks=(c:Cat|null)=>(c?.locations||[]).filter(l=>l.kind==='FULL').map(l=>l.code);
const desc=(l:Loan)=>`${l.qty} × ${l.material} ${l.thickness_mm} mm ${l.sheet_size}`;
function useRun(reload:()=>void,onChanged:()=>void){const[err,setErr]=useState(''),[msg,setMsg]=useState('');
 const run=async(fn:()=>Promise<any>,ok:string)=>{setErr('');setMsg('');try{await fn();setMsg(ok);reload();onChanged()}catch(e){setErr((e as Error).message)}};return{err,msg,run}}
function Flash({err,msg}:{err:string;msg:string}){return<>{err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}</>}

// What needs a decision right now
export function ApprovalsQueue({api,can,rows,onChanged,tick=0}:{api:Api;can:(p:string)=>boolean;rows:Row[];onChanged:()=>void;tick?:number}){
 const[q,setQ]=useState<{loans:Loan[];counts:Count[]}>({loans:[],counts:[]}),[rack,setRack]=useState<Record<string,string>>({}),[note,setNote]=useState<Record<string,string>>({});
 const load=useCallback(()=>{api('/approvals').then(setQ).catch(()=>{})},[api]);useEffect(load,[load,tick]);
 const{err,msg,run}=useRun(load,onChanged);const decide=can('approvals.decide');
 // only racks where the sheets really are
 const has=(co:string,l:Loan,n:number)=>rows.filter(r=>r.company===co&&r.material===l.material&&r.thickness_mm===l.thickness_mm&&r.sheet_size===l.sheet_size&&r.available>=n).map(r=>r.location_code);
 const opts=(l:Loan)=>l.status==='requested'?has(l.lender,l,l.qty):has(l.borrower,l,l.repay_pending_qty);
 const pick=(l:Loan)=>{const o=opts(l);return rack[l.id]&&o.includes(rack[l.id])?rack[l.id]:(l.status==='repay_pending'&&l.location_out&&o.includes(l.location_out)?l.location_out:o[0]||'')};
 return<section className="panel"><h2>Needs your approval</h2><Flash err={err} msg={msg}/>
  {!decide&&<p>You can see what is waiting. A Manager, Admin or Programmer decides.</p>}
  {q.loans.length+q.counts.length===0&&<p>Nothing is waiting. 🎉</p>}
  <AnimatePresence initial={false}>{q.loans.map(l=><m.div layout initial={false} exit={{opacity:0,height:0,paddingTop:0,paddingBottom:0,marginTop:0,marginBottom:0,backgroundColor:'#dff3e7',transition:{duration:.35}}} key={l.id} className="reviewLine">
   <b>{l.status==='requested'?'Loan request':'Repayment'}: {l.status==='requested'?`${l.borrower} wants ${desc(l)} from ${l.lender}`:`${l.borrower} pays ${l.lender} back ${l.repay_pending_qty} sheet(s) of ${l.material} ${l.thickness_mm} mm ${l.sheet_size}`}</b>
   <small> · asked by {l.requested_by}{l.reason?` · "${l.reason}"`:''}</small>
   {decide&&<div className="actions">
    {l.status==='requested'&&<>{opts(l).length===0?<small>{l.lender} does not have {l.qty} sheet(s) together on one rack. Reject, or ask for fewer.</small>:<><label>Take from rack<select value={pick(l)} onChange={e=>setRack({...rack,[l.id]:e.target.value})}>{opts(l).map(x=><option key={x}>{x}</option>)}</select></label>
     <button className="primary" onClick={()=>run(()=>api(`/approvals/loans/${l.id}/approve`,'POST',{location_code:pick(l)}),'Loan approved. Sheets moved.')}>Approve</button></>}
     <button className="danger" onClick={()=>run(()=>api(`/approvals/loans/${l.id}/reject`,'POST',{}),'Request rejected.')}>Reject</button></>}
    {l.status==='repay_pending'&&<>{opts(l).length>0&&<><label>Take back from rack<select value={pick(l)} onChange={e=>setRack({...rack,[l.id]:e.target.value})}>{opts(l).map(x=><option key={x}>{x}</option>)}</select></label>
     <button className="primary" onClick={()=>run(()=>api(`/approvals/loans/${l.id}/confirm-repay`,'POST',{from_location:pick(l)}),'Repayment confirmed. Sheets moved back.')}>Confirm repayment</button></>}{opts(l).length===0&&<small>{l.borrower} does not have those sheets on one rack.</small>}
     <button className="danger" onClick={()=>run(()=>api(`/approvals/loans/${l.id}/reject-repay`,'POST',{}),'Repayment not accepted.')}>Not received</button></>}</div>}</m.div>)}</AnimatePresence>
  <AnimatePresence initial={false}>{q.counts.map(c=><m.div layout initial={false} exit={{opacity:0,height:0,paddingTop:0,paddingBottom:0,marginTop:0,marginBottom:0,backgroundColor:'#dff3e7',transition:{duration:.35}}} key={c.id} className="reviewLine">
   <b>Stock count difference: {c.company} {c.material} {c.thickness_mm} mm {c.sheet_size}, rack {c.location_code}. System {c.system_qty}, counted {c.counted_qty} ({c.diff>0?'+':''}{c.diff})</b>
   <small> · {c.submitted_by}{c.note?` · "${c.note}"`:''}</small>
   {decide&&<div className="actions"><input placeholder="note (optional)" value={note[c.id]||''} onChange={e=>setNote({...note,[c.id]:e.target.value})}/>
    <button className="primary" onClick={()=>run(()=>api(`/approvals/counts/${c.id}/approve`,'POST',{note:note[c.id]}),'Stock corrected to the counted number.')}>Accept count</button>
    <button className="danger" onClick={()=>run(()=>api(`/approvals/counts/${c.id}/reject`,'POST',{note:note[c.id]}),'Count rejected. Count again.')}>Reject, recount</button></div>}</m.div>)}</AnimatePresence></section>}

// Borrowing between Fastrack and PROMED
export function LoansPage({api,can,catalog,onChanged,tick=0}:{api:Api;can:(p:string)=>boolean;catalog:Cat|null;onChanged:()=>void;tick?:number}){
 const[items,setItems]=useState<Loan[]>([]),[closed,setClosed]=useState(false),[pay,setPay]=useState<Record<string,{n:string;rack:string}>>({});
 const[ledger,setLedger]=useState<{lines:any[];totals:any[]}|null>(null);
 const cos=catalog?.companies||[];const[f,setF]=useState({lender:'',borrower:'',material:'',thickness_mm:'',sheet_size:'',quantity:'1',reason:''});
 const load=useCallback(()=>{api('/approvals/loans?state='+(closed?'closed':'open')).then(d=>setItems(d.items)).catch(()=>{});api('/approvals/ledger').then(setLedger).catch(()=>{})},[api,closed]);useEffect(load,[load,tick]);
 const{err,msg,run}=useRun(load,onChanged);const R=racks(catalog);
 const v={lender:f.lender||cos[1]?.code||'',borrower:f.borrower||cos[0]?.code||'',material:f.material||catalog?.materials[0]||'',thickness_mm:f.thickness_mm||catalog?.thicknesses[0]||'',sheet_size:f.sheet_size||catalog?.sizes[0]||''};
 const owed=items.filter(l=>l.status==='open'||l.status==='repay_pending');
 return<section className="panel"><h2>Intercompany loans</h2><Flash err={err} msg={msg}/>
  {!closed&&owed.length>0&&<p><b>{owed.reduce((s,l)=>s+l.qty-l.repaid_qty,0)}</b> sheet(s) are currently owed between the companies.</p>}
  {ledger&&<div className="ledger"><h3>Who owes what, right now</h3>
   {ledger.totals.length===0?<p>Nothing is owed between Fastrack and PROMED.</p>:<>
   <p>{ledger.totals.map(t=><span key={t.lender+t.borrower} className="statusChip" style={{marginRight:8}}><b>{t.borrower}</b> owes <b>{t.lender}</b> {t.owed} sheet(s)</span>)}</p>
   <div className="scroll"><table><thead><tr><th>Borrower</th><th>Lender</th><th>Material</th><th>Size</th><th>Still owed</th><th>Where from</th></tr></thead><tbody>
    {ledger.lines.map((l,i)=><tr key={i}><td><b>{l.borrower}</b></td><td>{l.lender}</td><td>{l.material} · {l.thickness_mm} mm</td><td>{l.sheet_size}</td><td><b>{l.owed}</b></td><td><small>{l.any_from_laser?'taken at the laser':'requested'}</small></td></tr>)}
   </tbody></table></div></>}</div>}
  {can('loan.request')&&<details><summary><b>Ask to borrow sheets</b></summary><div className="fields">
   <label>Who needs the sheets<select value={v.borrower} onChange={e=>setF({...f,borrower:e.target.value})}>{cos.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
   <label>Who lends them<select value={v.lender} onChange={e=>setF({...f,lender:e.target.value})}>{cos.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
   <label>Material<select value={v.material} onChange={e=>setF({...f,material:e.target.value})}>{catalog?.materials.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Thickness<select value={v.thickness_mm} onChange={e=>setF({...f,thickness_mm:e.target.value})}>{catalog?.thicknesses.map(x=><option key={x} value={x}>{x} mm</option>)}</select></label>
   <label>Size<select value={v.sheet_size} onChange={e=>setF({...f,sheet_size:e.target.value})}>{catalog?.sizes.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Sheets<input type="number" min="1" value={f.quantity} onChange={e=>setF({...f,quantity:e.target.value})}/></label>
   <label>Why<input value={f.reason} placeholder="for example: urgent job 1000-110-11" onChange={e=>setF({...f,reason:e.target.value})}/></label></div>
   <button className="primary" disabled={f.reason.trim().length<3||v.lender===v.borrower} onClick={()=>run(()=>api('/approvals/loans','POST',{...v,quantity:Number(f.quantity),reason:f.reason.trim()}),'Request sent to the managers.')}>Send request</button>
   {v.lender===v.borrower&&<small> Lender and borrower must be different.</small>}</details>}
  <Tabs label="Loans" value={closed?'history':'open'} onChange={v=>setClosed(v==='history')} options={[['open','Open loans'],['history','History']] as const}/>
  <div className="scroll"><table><thead><tr><th>Sheets</th><th>Borrower</th><th>Lender</th><th>Status</th><th>Repaid</th><th>Asked by</th><th>Repayment</th></tr></thead><tbody>{items.map(l=>{const left=l.qty-l.repaid_qty,p=pay[l.id]||{n:String(left),rack:l.location_out||R[0]||''};return<tr key={l.id} className={l.status==='open'&&Date.now()-new Date(l.requested_at).getTime()>7*864e5?'overdueLoan':undefined}>
   <td>{desc(l)}</td><td>{l.borrower}</td><td>{l.lender}</td><td>{LOAN_STATUS[l.status]}{l.self_approved&&<small> · self-approved</small>}</td><td>{l.repaid_qty}/{l.qty}</td><td>{l.requested_by}<small> · {new Date(l.requested_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</small></td>
   <td>{l.status==='open'&&can('loan.request')&&<span><input style={{width:52}} type="number" min="1" max={left} value={p.n} onChange={e=>setPay({...pay,[l.id]:{...p,n:e.target.value}})}/> <select value={p.rack} onChange={e=>setPay({...pay,[l.id]:{...p,rack:e.target.value}})}>{R.map(x=><option key={x}>{x}</option>)}</select> <button onClick={()=>run(()=>api(`/approvals/loans/${l.id}/repay`,'POST',{quantity:Number(p.n),location_code:p.rack}),'Repayment sent for confirmation.')}>Pay back</button></span>}
    {l.status==='requested'&&can('loan.request')&&<button onClick={()=>run(()=>api(`/approvals/loans/${l.id}/cancel`,'POST',{}),'Request cancelled.')}>Cancel</button>}</td></tr>})}</tbody></table>{!items.length&&<p>{closed?'No finished loans yet.':'No open loans.'}</p>}</div></section>}

// Counting a rack
type Plan={today:{rack:string;lines:number;sheets:number;last_counted:string|null;done:boolean}|null;done_this_month:number;total:number;racks:{rack:string;last_counted:string|null;this_month:boolean}[]};
const ago=(iso:string|null)=>{if(!iso)return'never counted';const d=Math.floor((Date.now()-Date.parse(iso))/864e5);return d<=0?'counted today':d===1?'last counted yesterday':`last counted ${d} days ago`};
// One rack a day (8 Dec 2026): the rack counted longest ago comes up, so every rack is counted each month.
export function CountToday({api,tick=0,rows,onPick,onOpen}:{api:Api;tick?:number;rows?:Row[];onPick?:(id:string)=>void;onOpen?:()=>void}){
 const[plan,setPlan]=useState<Plan|null>(null);
 useEffect(()=>{api('/approvals/counts/plan').then(setPlan).catch(()=>{})},[api,tick]);
 if(!plan?.today)return null;const t=plan.today,lines=(rows||[]).filter(r=>r.available>0&&rackOf(r.location_code)===t.rack);
 return<div className={'countToday'+(t.done?' done':'')}>
  <div className="ctHead"><span className="ctRack">{t.rack}</span><div><b>{t.done?`Rack ${t.rack} is counted today. Well done.`:`Today: count rack ${t.rack}`}</b>
   <small>{t.lines} line(s), {t.sheets} sheet(s) · {t.done?'next rack tomorrow':ago(t.last_counted)} · {plan.done_this_month} of {plan.total} racks counted this month</small></div>
   {onOpen&&!t.done&&<button type="button" className="primary" onClick={onOpen}>Count it</button>}</div>
  {onPick&&!t.done&&lines.length>0&&<div className="ctLines">{lines.map(r=><button type="button" key={r.id} onClick={()=>onPick(String(r.id))}>{r.location_code} · {r.company} · {r.material} {Number(r.thickness_mm)} mm {r.sheet_size}</button>)}</div>}
 </div>}
const rackOf=(code:string)=>code.replace(/\d+$/,'');
export function StockCountPage({api,can,rows,onChanged,tick=0}:{api:Api;can:(p:string)=>boolean;rows:Row[];onChanged:()=>void;tick?:number}){
 const[items,setItems]=useState<Count[]>([]),[sel,setSel]=useState(''),[n,setN]=useState(''),[note,setNote]=useState('');
 const load=useCallback(()=>{api('/approvals/counts').then(d=>setItems(d.items)).catch(()=>{})},[api]);useEffect(load,[load,tick]);
 const{err,msg,run}=useRun(load,onChanged);const row=rows.find(r=>String(r.id)===sel);
 return<section className="panel"><h2>Stock count</h2><Flash err={err} msg={msg}/>
  {can('count.submit')&&<><CountToday api={api} tick={tick} rows={rows} onPick={id=>{setSel(id);setN('');setTimeout(()=>(document.querySelector('.countN') as HTMLInputElement|null)?.focus(),50)}}/>
   <p>Count the sheets on a rack. If your number is different from the system, a manager must approve before stock changes.</p>
   <div className="fields"><label>Rack line<select value={sel} onChange={e=>setSel(e.target.value)}><option value="">Choose…</option>{rows.map(r=><option key={r.id} value={r.id}>{r.company} · {r.material} {r.thickness_mm} mm {r.sheet_size} · rack {r.location_code}</option>)}</select></label>
    <label>Sheets you counted<input className="countN" type="number" min="0" value={n} onChange={e=>setN(e.target.value)}/></label>
    <label>Note (needed if different)<input value={note} onChange={e=>setNote(e.target.value)}/></label></div>
   {row&&n!==''&&<p>System says <b>{row.available}</b>. You counted <b>{n}</b>.</p>}
   <button className="primary" disabled={!sel||n===''} onClick={()=>run(async()=>{const r=await api('/approvals/counts','POST',{balance_id:Number(sel),counted:Number(n),note});if(r.matched)setN('')},'Count saved.')}>Save count</button></>}
  <div className="scroll"><table><thead><tr><th>When</th><th>Rack line</th><th>System</th><th>Counted</th><th>Result</th><th>By</th></tr></thead><tbody>{items.map(c=><tr key={c.id}><td>{new Date(c.submitted_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}</td><td>{c.company} · {c.material} {c.thickness_mm} mm {c.sheet_size} · {c.location_code}</td><td>{c.system_qty}</td><td>{c.counted_qty}</td><td>{({pending:'Waiting for approval',matched:'Matched',approved:'Corrected',rejected:'Rejected'} as Record<string,string>)[c.status]}{c.self_approved&&<small> · self-approved</small>}</td><td>{c.submitted_by}</td></tr>)}</tbody></table>{!items.length&&<p>No counts yet.</p>}</div></section>}
