import{Fragment,useEffect,useState}from'react';
import{Chip,STATUS_LABEL,fmtDate,ProgramEditor}from'./JobQueue';
import Tabs from './dashboard/Tabs';
import{Search}from'lucide-react';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Cat={materials:string[];thicknesses:string[];sizes:string[];companies?:{code:string;name:string}[]};
type PRow={program_no:string;material:string;thickness_mm:string;sheet_size:string;quantity:number;priority:string;sheet_source:string;leftover_ref:string;planned_minutes:string};
const blankRow=(c:Cat|null):PRow=>({program_no:'',material:c?.materials[0]||'SS304',thickness_mm:c?.thicknesses[0]||'1.2',sheet_size:c?.sizes[0]||'4x8',quantity:1,priority:'Normal',sheet_source:'FULL',leftover_ref:'',planned_minutes:''});
export default function JobsPage({api,can,catalog,onChanged,tick=0,stock=[]}:{api:Api;can:(p:string)=>boolean;catalog:Cat|null;onChanged:()=>void;tick?:number;stock?:{company:string;material:string;thickness_mm:string;sheet_size:string;available:number}[]}){
 const[leftovers,setLeftovers]=useState<{name:string;material:string;thickness_mm:string;width_mm:number;length_mm:number;section:string}[]>([]),[name,setName]=useState(''),[company,setCompany]=useState(''),[designer,setDesigner]=useState(''),[date,setDate]=useState(''),[remarks,setRemarks]=useState(''),[rows,setRows]=useState<PRow[]>([blankRow(catalog)]),[designers,setDesigners]=useState<{id:string;display_name:string}[]>([]),[dups,setDups]=useState<{program_no:string;job_name:string}[]>([]),[stockWarn,setStockWarn]=useState<{out:boolean;text:string}[]>([]),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[tab,setTab]=useState<'open'|'done'|'cancelled'>('open'),[jobs,setJobs]=useState<any[]>([]),[jobCo,setJobCo]=useState(''),[reopen,setReopen]=useState({id:'',reason:''}),[cancel,setCancel]=useState({id:'',reason:''}),[edit,setEdit]=useState(''),[listMsg,setListMsg]=useState(''),[search,setSearch]=useState('');
 const canEdit=can('jobs.edit');
 const load=()=>api(`/jobs?state=${tab}&q=${encodeURIComponent(search)}`).then(d=>setJobs(d.items)).catch(e=>setErr(e.message));
 useEffect(()=>{load()},[tab,search,tick]);
 useEffect(()=>{if(canEdit)api('/leftovers').then(d=>setLeftovers(d.items.filter((x:any)=>x.status==='available'))).catch(()=>{})},[tick]); // tick also follows a saved job: every save sends a live update
 useEffect(()=>{if(!company&&catalog?.companies?.length)setCompany(catalog.companies[0].code)},[catalog]);
 useEffect(()=>{if(canEdit)api('/jobs/designers').then(d=>setDesigners(d.items)).catch(()=>{})},[]);
 const setRow=(i:number,k:keyof PRow,v:string|number)=>setRows(r=>r.map((x,j)=>j===i?{...x,[k]:v}:x));
 // Before a job goes in: is the sheet in stock? (agreed 5 Dec 2026). Out of stock is allowed, but only knowingly.
 const stockProblems=()=>rows.filter(r=>r.sheet_source!=='LEFTOVER').map(r=>{const lines=stock.filter(b=>b.material===r.material&&Number(b.thickness_mm)===Number(r.thickness_mm)&&b.sheet_size===r.sheet_size);
  const all=lines.reduce((t,b)=>t+b.available,0),own=lines.filter(b=>b.company===company).reduce((t,b)=>t+b.available,0),what=`Program ${r.program_no||'?'}: ${r.material} ${Number(r.thickness_mm)} mm ${r.sheet_size}`;
  return all===0?{out:true,text:`${what}: no sheet in stock (needs ${r.quantity})`}:all<r.quantity?{out:true,text:`${what}: only ${all} in stock, needs ${r.quantity}`}:own<r.quantity?{out:false,text:`${what}: ${company} has ${own}; the rest would be borrowed from the other company`}:null}).filter(Boolean) as {out:boolean;text:string}[];
 async function create(confirmed:boolean,stockOk=false){setErr('');setMsg('');
  if(!stockOk){const sp=stockProblems();if(sp.length){setStockWarn(sp);return}}setStockWarn([]);
  if(!confirmed){const d=await api('/jobs/check','POST',{program_nos:rows.map(r=>r.program_no)}).catch(()=>({duplicates:[]}));if(d.duplicates.length){setDups(d.duplicates);return}}
  setDups([]);if(!company){setErr('Choose the company this job belongs to.');return}
  try{await api('/jobs','POST',{company,name,designer_id:designer||null,dispatch_date:date||null,remarks,programs:rows.map(r=>({...r,thickness_mm:Number(r.thickness_mm)}))});setMsg('Job added to the queue.');setName('');setDesigner('');setDate('');setRemarks('');setRows([blankRow(catalog)]);await load();onChanged()}catch(e){setErr((e as Error).message)}}
 return <>
 {canEdit&&<section className="panel formPanel jobForm"><h2>Add a job</h2><p>Type the job name exactly as printed by Lantek. Add one line per Lantek program. Quantity 2 means 2 sheets of the same program.</p>
  <div className="fields"><label>Company (whose job is this?)<select value={company} onChange={e=>setCompany(e.target.value)}>{(catalog?.companies||[]).map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
   <label>Job name<input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. 4175-01-00 or CABINETS"/></label>
   <label>Dispatch date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
   <label>Designer (gets the notice)<select value={designer} onChange={e=>setDesigner(e.target.value)}><option value="">None</option>{designers.map(d=><option key={d.id} value={d.id}>{d.display_name}</option>)}</select></label>
   <label>Remarks<input value={remarks} onChange={e=>setRemarks(e.target.value)} placeholder="optional"/></label></div>
  <div className="scroll"><table className="jobLines"><thead><tr><th>Program no.</th><th>Grade</th><th>Thickness</th><th>Size</th><th>Sheets</th><th title="Cutting time for one sheet, from Lantek">Min / sheet</th><th>Priority</th><th aria-label="Actions"></th></tr></thead><tbody>
  {rows.map((r,i)=><Fragment key={i}><tr><td><input value={r.program_no} onChange={e=>setRow(i,'program_no',e.target.value)} placeholder="09041" style={{width:90}}/></td>
   <td><select value={r.material} onChange={e=>setRow(i,'material',e.target.value)}>{catalog?.materials.map(x=><option key={x}>{x}</option>)}</select></td>
   <td><select value={r.thickness_mm} onChange={e=>setRow(i,'thickness_mm',e.target.value)}>{catalog?.thicknesses.map(x=><option key={x} value={x}>{x} mm</option>)}</select></td>
   <td><select value={r.sheet_size} onChange={e=>setRow(i,'sheet_size',e.target.value)}>{catalog?.sizes.map(x=><option key={x}>{x}</option>)}</select></td>
   <td><input type="number" min={1} value={r.quantity} onChange={e=>setRow(i,'quantity',Number(e.target.value))} style={{width:64}}/></td>
   <td><input inputMode="decimal" aria-label="Minutes per sheet (optional)" placeholder="opt." value={r.planned_minutes} onChange={e=>setRow(i,'planned_minutes',e.target.value.replace(/[^0-9.]/g,''))} style={{width:64}}/></td>
   <td><select value={r.priority} onChange={e=>setRow(i,'priority',e.target.value)}>{['Urgent','High','Normal','Low'].map(x=><option key={x}>{x}</option>)}</select></td>

   <td>{rows.length>1&&<button className="danger" onClick={()=>setRows(x=>x.filter((_,j)=>j!==i))}>Remove</button>}</td></tr>
   {(()=>{const full=stock.filter(b=>b.material===r.material&&Number(b.thickness_mm)===Number(r.thickness_mm)&&b.sheet_size===r.sheet_size),n=full.reduce((t,b)=>t+b.available,0),
     by=[...new Set(full.filter(b=>b.available>0).map(b=>b.company))].map(co=>`${co} ${full.filter(b=>b.company===co).reduce((t,b)=>t+b.available,0)}`).join(', '),
     lf=leftovers.filter(l=>l.material===r.material&&Number(l.thickness_mm)===Number(r.thickness_mm));
     return <tr className="lineInfo"><td colSpan={8}><span>In stock now: <b style={{color:n<r.quantity?'#b3261e':undefined}}>{n} full</b>{by&&<small> ({by})</small>}{lf.length>0&&<small> · {lf.length} leftover piece(s)</small>}{n<r.quantity&&<small style={{color:'#b3261e'}}> · not enough full sheets for {r.quantity}</small>}</span>
     <label className="keepLeft">Keep a leftover for it (optional) <select value={r.sheet_source==='LEFTOVER'?r.leftover_ref:''} onChange={e=>{const v=e.target.value;setRow(i,'sheet_source',v?'LEFTOVER':'FULL');setRow(i,'leftover_ref',v);if(v)setRow(i,'quantity',1)}}><option value="">No, the operator picks</option>{lf.map(l=><option key={l.name} value={l.name}>{l.name} · {l.width_mm}×{l.length_mm} · {l.section}</option>)}</select></label></td></tr>})()}</Fragment>)}
  </tbody></table></div>
  <div className="actions"><button onClick={()=>setRows(r=>[...r,blankRow(catalog)])}>+ Add program</button> <button className="primary" disabled={!name.trim()||rows.some(r=>!r.program_no.trim()||(r.sheet_source==='LEFTOVER'&&!r.leftover_ref))} onClick={()=>create(false)}>Add job to queue</button></div>
  {dups.length>0&&<div className="reviewLine" style={{borderColor:'#e0a100'}}><p className="error">Program number {dups.map(d=>d.program_no).join(', ')} is still open in the queue ({dups.map(d=>d.job_name).join(', ')}). Program numbers repeat on the machine, so this may be fine.</p><button className="primary" onClick={()=>create(true,true)}>Add anyway</button> <button onClick={()=>setDups([])}>Cancel</button></div>}
  {stockWarn.length>0&&<div className={'stockAlert'+(stockWarn.some(x=>x.out)?' out':'')} role="alert"><b>{stockWarn.some(x=>x.out)?'No sheet available: out of stock':'Sheets must be borrowed'}</b>
   <ul>{stockWarn.map((x,i)=><li key={i}>{x.text}</li>)}</ul>
   <p>{stockWarn.some(x=>x.out)?'You can still add the job. It shows "Out of stock" in the laser queue until sheets are received.':'Cutting it will record a loan between the companies.'}</p>
   <div className="actions"><button className="primary" onClick={()=>create(false,true)}>Add the job anyway</button> <button onClick={()=>setStockWarn([])}>Go back</button></div></div>}
  {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}</section>}
 <section className="panel"><h2>Jobs</h2>
  <div className="tableTools jobTools"><Tabs label="Jobs" value={tab} onChange={setTab} options={[['open','Not cut yet'],['done','Job done'],['cancelled','Cancelled']] as const}/>
   <label className="toolSearch"><Search size={16} aria-hidden="true"/><span className="sr">Search jobs</span><input placeholder="Search job name" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <label><span className="sr">Company</span><select value={jobCo} onChange={e=>setJobCo(e.target.value)}><option value="">Both companies</option>{[...new Set(jobs.map(j=>j.company).filter(Boolean))].sort().map(c=><option key={c as string}>{c as string}</option>)}</select></label></div>
  {err&&<p className="error">{err}</p>}{listMsg&&<p className="positive">{listMsg}</p>}
  <div className="scroll"><table><thead><tr><th>Job</th><th>Dispatch</th><th>Designer</th><th>Programs</th>{tab!=='open'&&<th>{tab==='done'?'Completed':'Cancelled'}</th>}{tab==='open'&&canEdit&&<th aria-label="Actions"></th>}</tr></thead><tbody>
  {jobs.length===0&&<tr><td colSpan={5}>No jobs here yet.</td></tr>}
  {jobs.filter(j=>!jobCo||j.company===jobCo).map(j=><tr key={j.id}><td><b>{j.name}</b> <span className="statusChip">{j.company||'company not set'}</span>{j.remarks&&<div><small>{j.remarks}</small></div>}</td><td>{fmtDate(j.dispatch_date)}</td><td>{j.designer||'-'}</td>
   <td>{(j.programs||[]).map((p:any)=><div key={p.id} style={{margin:'4px 0'}}>Program <b>{p.program_no}</b> · {p.material} {p.thickness_mm} mm {p.sheet_size} · <b>{p.cut_done}</b> of {p.quantity} cut <Chip p={p.priority}/> <span className={'statusChip'+(p.status==='pending'?' waiting':'')}>{STATUS_LABEL[p.status]}</span>
    {p.on_hold&&<> <span className="statusChip waiting">Set aside</span></>}{canEdit&&p.status!=='completed'&&tab==='open'&&edit!==p.id&&<> <button onClick={()=>setEdit(p.id)}>Edit</button></>}{can('jobs.reopen')&&p.status==='completed'&&(reopen.id===p.id?<span> <input placeholder="Reason (required)" value={reopen.reason} onChange={e=>setReopen({id:p.id,reason:e.target.value})}/> <button className="primary" onClick={async()=>{setErr('');try{await api(`/jobs/programs/${p.id}/reopen`,'POST',{reason:reopen.reason});setReopen({id:'',reason:''});await load();onChanged()}catch(e){setErr((e as Error).message)}}}>Reopen</button> <button onClick={()=>setReopen({id:'',reason:''})}>Cancel</button></span>:<> <button onClick={()=>setReopen({id:p.id,reason:''})}>Reopen</button></>)}{edit===p.id&&<ProgramEditor api={api} catalog={catalog} p={p} onCancel={()=>setEdit('')} onDone={async t=>{setEdit('');setListMsg(t);await load();onChanged()}}/>}</div>)}</td>
   {tab!=='open'&&<td>{tab==='done'?(j.closed_at&&new Date(j.closed_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})):<>{j.cancelled_at&&new Date(j.cancelled_at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}<div><small>{j.cancel_reason}</small></div></>}</td>}{tab==='open'&&canEdit&&<td>{cancel.id===j.id?<span><input placeholder="Reason (required)" value={cancel.reason} onChange={e=>setCancel({id:j.id,reason:e.target.value})}/> <button className="primary" onClick={async()=>{setErr('');try{await api('/jobs/'+j.id+'/cancel','POST',{reason:cancel.reason});setCancel({id:'',reason:''});await load();onChanged()}catch(e){setErr((e as Error).message)}}}>Cancel job</button> <button onClick={()=>setCancel({id:'',reason:''})}>Keep</button></span>:<button className="danger" onClick={()=>setCancel({id:j.id,reason:''})}>Cancel job</button>}</td>}</tr>)}
  </tbody></table></div></section></>
}
