import Tabs from './dashboard/Tabs';
import{m}from'motion/react';
import{ArrowDown,ArrowUp,ArrowUpToLine}from'lucide-react';
import{useCallback,useEffect,useState,type CSSProperties}from'react';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
export type Prog={planned_minutes?:string|null;cut_started_at?:string|null;cut_seconds?:number;id:string;job_id:string;job_company?:string|null;program_no:string;job_name:string;material:string;thickness_mm:string;sheet_size:string;sheet_source:string;leftover_ref:string|null;leftover_name?:string|null;leftover_size?:string|null;leftover_section?:string|null;quantity:number;cut_done:number;priority:string;status:string;issued_open:number;dispatch_date:string|null;designer:string|null;position:number;remarks?:string|null;in_stock?:number;problem?:Problem|null;on_hold?:boolean;sheet_dims?:string|null};
export type Cat={materials:string[];thicknesses:string[];sizes:string[];companies?:{code:string;name:string}[]};
export type Problem={id:number;kind:string;note:string|null;reported_at:string;reported_by:string};
export const PROBLEM_LABEL:Record<string,string>={no_sheet:'Sheet not in the rack',program:'Problem with the program',machine:'Machine problem',website:'Problem with this website',other:'Other problem'};
type Sheet={company:string;location_code:string;available:number;cross_company?:boolean;sheet_size?:string;width_mm?:number;length_mm?:number};
type Piece={name:string;width_mm:number;length_mm:number;section:string|null;planned:boolean};
const PRIORITIES=['Urgent','High','Normal','Low'];
export const PRIORITY_STYLE:Record<string,{background:string;color:string}>={Urgent:{background:'#fde8e6',color:'#b3261e'},High:{background:'#fff1dc',color:'#a15c00'},Normal:{background:'#e8f4ed',color:'#057044'},Low:{background:'#eef1ef',color:'#5b6b62'}};
export const STATUS_LABEL:Record<string,string>={pending:'Pending',in_progress:'In progress',completed:'Cutting completed'};
export const fmtDate=(d:string|null)=>d?new Date(d+'T00:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short'}):'No date';
export const Chip=({p}:{p:string})=><span className="statusChip" style={PRIORITY_STYLE[p]}>{p}</span>;
// Edit a program after a problem at the laser (field review, 8 Dec 2026): correct the program
// number, sheet or sheets, upload the corrected program to the machine, and put it back in the queue.
export function ProgramEditor({api,catalog,p,onDone,onCancel}:{api:Api;catalog:Cat|null;p:{id:string;program_no:string;material:string;thickness_mm:string;sheet_size:string;quantity:number;cut_done:number;sheet_source:string;issued_open?:number;problem?:Problem|null;planned_minutes?:string|null};onDone:(msg:string)=>void;onCancel:()=>void}){
 const[f,setF]=useState({program_no:p.program_no,material:p.material,thickness_mm:String(Number(p.thickness_mm)),sheet_size:p.sheet_size,quantity:p.quantity,planned_minutes:p.planned_minutes?String(Number(p.planned_minutes)):''}),[solve,setSolve]=useState(!!p.problem),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 const sheetLocked=p.cut_done>0||(p.issued_open||0)>0||p.sheet_source==='LEFTOVER';
 const opts=(list:string[]|undefined,cur:string)=>[...new Set([...(list||[]),cur])];
 async function save(){setErr('');const b:any={};
  if(f.program_no.trim()!==p.program_no)b.program_no=f.program_no.trim();
  if(f.material!==p.material)b.material=f.material;if(Number(f.thickness_mm)!==Number(p.thickness_mm))b.thickness_mm=Number(f.thickness_mm);if(f.sheet_size!==p.sheet_size)b.sheet_size=f.sheet_size;
  if(f.quantity!==p.quantity)b.quantity=f.quantity;if(f.planned_minutes!==(p.planned_minutes?String(Number(p.planned_minutes)):''))b.planned_minutes=f.planned_minutes||null;if(solve&&p.problem)b.solve_problem=true;
  if(!Object.keys(b).length){onCancel();return}
  setBusy(true);try{const r=await api('/jobs/programs/'+p.id,'PATCH',b);onDone(r?.problem_solved?'Program saved. The problem is marked solved, the operator has been told, and it is back in the queue.':'Program saved.')}catch(e){setErr((e as Error).message)}finally{setBusy(false)}}
 return <div className="programEditor">
  <div className="fields" style={{alignItems:'end'}}>
   <label>Program no.<input value={f.program_no} onChange={e=>setF({...f,program_no:e.target.value})} style={{width:110}}/></label>
   <label>Grade<select disabled={sheetLocked} value={f.material} onChange={e=>setF({...f,material:e.target.value})}>{opts(catalog?.materials,p.material).map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Thickness<select disabled={sheetLocked} value={f.thickness_mm} onChange={e=>setF({...f,thickness_mm:e.target.value})}>{opts(catalog?.thicknesses.map(x=>String(Number(x))),String(Number(p.thickness_mm))).map(x=><option key={x} value={x}>{x} mm</option>)}</select></label>
   <label>Size<select disabled={sheetLocked} value={f.sheet_size} onChange={e=>setF({...f,sheet_size:e.target.value})}>{opts(catalog?.sizes,p.sheet_size).map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Sheets<input type="number" min={Math.max(1,p.cut_done)} disabled={p.sheet_source==='LEFTOVER'} value={f.quantity} onChange={e=>setF({...f,quantity:Number(e.target.value)})} style={{width:70}}/></label>
   <label>Min / sheet<input inputMode="decimal" placeholder="Lantek" value={f.planned_minutes} onChange={e=>setF({...f,planned_minutes:e.target.value.replace(/[^0-9.]/g,'')})} style={{width:80}}/></label></div>
  {sheetLocked&&<p><small>{p.sheet_source==='LEFTOVER'?'This program uses a kept leftover, so its sheet cannot change. Add a new program instead.':'Sheets of this program are already cut or taken, so its sheet cannot change. Add a new program for the corrected sheet.'}</small></p>}
  {p.problem&&<label className="check"><input type="checkbox" checked={solve} onChange={e=>setSolve(e.target.checked)}/> Mark the laser problem solved ({PROBLEM_LABEL[p.problem.kind]||p.problem.kind}). Upload the corrected program to the machine first.</label>}
  {err&&<p className="error">{err}</p>}
  <div className="actions"><button className="primary" disabled={busy||!f.program_no.trim()||!(f.quantity>=1)} onClick={save}>Save program</button> <button onClick={onCancel}>Cancel</button></div></div>}
export default function JobQueue({api,can,onChanged,catalog=null,tick=0}:{api:Api;tick?:number;can:(p:string)=>boolean;onChanged:()=>void;catalog?:Cat|null}){
 const[items,setItems]=useState<Prog[]>([]),[co,setCo]=useState(''),[mat,setMat]=useState(''),[counts,setCounts]=useState({pending:0,in_progress:0,urgent:0,on_hold:0}),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[open,setOpen]=useState(''),[sheets,setSheets]=useState<Sheet[]>([]),[pieces,setPieces]=useState<Piece[]>([]),[pick,setPick]=useState(''),[busy,setBusy]=useState(false),[bigger,setBigger]=useState<Sheet[]>([]),[editing,setEditing]=useState('');
 const load=useCallback(()=>api('/jobs/queue').then(d=>{setItems(d.items);setCounts(d.counts)}).catch(e=>setErr(e.message)),[api]);
 useEffect(()=>{load()},[load,tick]);
 async function act(fn:()=>Promise<any>,ok:string){setBusy(true);setErr('');setMsg('');try{const r=await fn();setMsg(r?.job_completed?ok+' Job complete: designer and managers notified.':ok);await load();onChanged()}catch(e){setErr((e as Error).message)}finally{setBusy(false)}}
 // One step (5 Dec 2026): confirm a cut and say where the sheet came from; stock goes down only then.
 async function openCut(p:Prog){if(open===p.id){setOpen('');return}setOpen(p.id);setEditing('');setSheets([]);setPieces([]);setBigger([]);setPick('');
  try{const d=await api(`/jobs/programs/${p.id}/sheets`);setSheets(d.items);setPieces(d.leftovers||[]);setBigger(d.other_sizes||[]);
   const planned=(d.leftovers||[]).find((l:Piece)=>l.planned),own=d.items.find((x:Sheet)=>!x.cross_company)||d.items[0];
   const big=(d.other_sizes||[])[0];
   setPick(planned?'L|'+planned.name:own?'R|'+own.company+'|'+own.location_code:big?'O|'+big.company+'|'+big.location_code+'|'+big.sheet_size:'')}catch(e){setErr((e as Error).message)}}
 // A rack of the other company is a loan: say so, and confirm it to the server only when that rack was chosen.
 const chosen=()=>pick.startsWith('R|')?sheets.find(s=>'R|'+s.company+'|'+s.location_code===pick):pick.startsWith('O|')?bigger.find(s=>'O|'+s.company+'|'+s.location_code+'|'+s.sheet_size===pick):undefined;
 const doCut=(p:Prog)=>{const c=chosen(),cross=!!c?.cross_company;
  const body=pick.startsWith('L|')?{source:'LEFTOVER',leftover:pick.slice(2)}:{source:'FULL',company:c!.company,location_code:c!.location_code,confirm_cross_company:cross,...(pick.startsWith('O|')?{sheet_size:c!.sheet_size}:{})};
  return act(async()=>{const r=await api(`/jobs/programs/${p.id}/cut-done`,'POST',body);setOpen('');return r},`Sheet ${p.cut_done+1} of ${p.quantity} cut. Stock updated.${pick.startsWith('O|')?` A ${c!.sheet_size} sheet was used: register the rest as a leftover.`:''}${cross?` Recorded as ${p.job_company||'this company'} borrowing from ${c!.company}.`:''}`)};
 const canCut=can('jobs.cut'),canEdit=can('jobs.edit');
 const move=(p:Prog,to:'up'|'down'|'top')=>act(()=>api(`/jobs/programs/${p.id}/move`,'POST',{to,...(co?{company:co}:{}),...(mat?{material:mat}:{})}),to==='top'?`${p.job_name} / ${p.program_no} is now cut first.`:'Order changed.');
 const shown=items.filter(p=>(!co||p.job_company===co)&&(!mat||p.material===mat)),now=shown.find(p=>!p.on_hold);
 const free=shown.filter(x=>!x.on_hold),firstFree=free[0]?.id,lastFree=free[free.length-1]?.id;
 const today=new Date().toLocaleDateString('en-CA');
 const card=(p:Prog,top=false)=><m.div layout="position" initial={false} transition={{layout:{type:'spring',stiffness:420,damping:38}}} key={p.id} className={'qCard'+(top?' qNow':'')+(p.on_hold?' heldRow':'')} style={{'--pri':PRIORITY_STYLE[p.priority]?.color} as CSSProperties}>
  <div className="qTop">
   {top?<span className="statusChip cutFirst">{p.status==='in_progress'?'ON THE LASER NOW':'NEXT ON THE LASER'}</span>:<b className="qPos">#{p.position}</b>}
   <span className="qJob"><b>{p.job_name}</b>{p.job_company&&<span className="coChip">{p.job_company}</span>}</span>
   <span>Program <b>{p.program_no}</b></span>
   {/* Information only: the order follows the priority the office picked. */}
   <span className={'qDue'+(p.dispatch_date&&p.dispatch_date<=today?' late':'')}>Dispatch {fmtDate(p.dispatch_date)}{p.dispatch_date&&p.dispatch_date<today?' · overdue':p.dispatch_date===today?' · today':''}</span>
   {top&&<Chip p={p.priority}/>}<span className={'statusChip'+(p.status==='pending'?' waiting':'')}>{STATUS_LABEL[p.status]}</span>{p.on_hold&&<span className="statusChip waiting">Set aside</span>}
  </div>
  <div className="qMid">
   <span><b>{p.material}</b> · {p.thickness_mm} mm · {p.sheet_size}{p.sheet_dims&&<small> ({p.sheet_dims} mm)</small>}</span>
   {p.sheet_source!=='LEFTOVER'&&p.in_stock!==undefined&&p.in_stock<p.quantity-p.cut_done&&<span className="statusChip bad">{p.in_stock===0?'Out of stock':`Only ${p.in_stock} in stock`}</span>}
   {p.sheet_source==='LEFTOVER'&&<small>Leftover {p.leftover_name||p.leftover_ref} · {p.leftover_size} · section {p.leftover_section}</small>}
   <span><b>{p.cut_done}</b> of {p.quantity} cut{p.issued_open>0&&<small> · {p.issued_open} taken earlier, not cut yet</small>}</span>
   {p.designer&&<small>Designer: {p.designer}</small>}
   {p.quantity<=20&&<div className="segBar" aria-hidden="true">{Array.from({length:p.quantity},(_,i)=><span key={i} className={i<p.cut_done?'done':i===p.cut_done?'now':''}/>)}</div>}
  </div>
  <div className="qActs">
   {canEdit&&!p.on_hold&&<div className="moveBtns"><button title="Move up" aria-label={`Move ${p.program_no} up`} disabled={busy||p.id===firstFree} onClick={()=>move(p,'up')}><ArrowUp size={16} aria-hidden="true"/></button><button title="Move down" aria-label={`Move ${p.program_no} down`} disabled={busy||p.id===lastFree} onClick={()=>move(p,'down')}><ArrowDown size={16} aria-hidden="true"/></button><button title="Cut this first" aria-label={`Cut ${p.program_no} first`} disabled={busy||p.id===firstFree} onClick={()=>move(p,'top')}><ArrowUpToLine size={16} aria-hidden="true"/> Top</button></div>}
   {canEdit?<select aria-label={`Priority of ${p.program_no}`} style={{minWidth:104}} value={p.priority} onChange={e=>act(()=>api('/jobs/programs/'+p.id,'PATCH',{priority:e.target.value}),'Priority changed.')}>{PRIORITIES.map(x=><option key={x}>{x}</option>)}</select>:<Chip p={p.priority}/>}
   {canCut&&(p.issued_open>0?<><button className="primary" disabled={busy} onClick={()=>act(()=>api(`/jobs/programs/${p.id}/cut-done`,'POST',{}),`Sheet ${p.cut_done+1} of ${p.quantity} cut.`)}>Cut done</button><button className="subtleAction" disabled={busy} onClick={()=>act(()=>api(`/jobs/programs/${p.id}/return`,'POST',{quantity:1}),'Sheet returned to stock.')}>Return 1</button></>
    :<button className="primary" disabled={busy} onClick={()=>openCut(p)}>Cut done…</button>)}
   {canEdit&&<button className="subtleAction" disabled={busy} onClick={()=>{setOpen('');setEditing(editing===p.id?'':p.id)}}>Edit</button>}
  </div>
  {p.problem&&<div className="qProblem"><b>Problem from the laser: {PROBLEM_LABEL[p.problem.kind]||p.problem.kind}</b>{p.problem.note&&<> · “{p.problem.note}”</>}<small> · {p.problem.reported_by}, {new Date(p.problem.reported_at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:true})}</small>
   {p.on_hold&&<small> · Set aside; the laser carries on with the next program.</small>}{canEdit&&<> <button disabled={busy} onClick={()=>act(()=>api(`/jobs/problems/${p.problem!.id}/solve`,'POST',{}),'Marked solved. The operator has been told.')}>Mark solved</button> {p.problem.kind==='program'&&<button disabled={busy} onClick={()=>{setOpen('');setEditing(p.id)}}>Edit program</button>}</>}</div>}
  {editing===p.id&&<div className="qPanel"><ProgramEditor api={api} catalog={catalog} p={p} onCancel={()=>setEditing('')} onDone={async t=>{setEditing('');setMsg(t);await load();onChanged()}}/></div>}
  {open===p.id&&<div className="qPanel">{sheets.length+pieces.length+bigger.length===0?<span className="error">No {p.material} {p.thickness_mm} mm {p.sheet_size} sheet, bigger sheet or leftover is in stock.</span>:<div className="fields" style={{alignItems:'end'}}>
   <label>Sheet came from<select value={pick} onChange={e=>setPick(e.target.value)}>
    {pieces.map(l=><option key={'L'+l.name} value={'L|'+l.name}>Leftover {l.name} · {l.width_mm} × {l.length_mm} mm{l.section?` · ${l.section}`:''}{l.planned?' · planned':''}</option>)}
    {sheets.map(s=><option key={s.company+s.location_code} value={'R|'+s.company+'|'+s.location_code}>Full sheet · {s.company} · rack {s.location_code} · {s.available} there{s.cross_company?' · other company, becomes a loan':''}</option>)}
    {bigger.map(s=><option key={'O'+s.company+s.location_code+s.sheet_size} value={'O|'+s.company+'|'+s.location_code+'|'+s.sheet_size}>Bigger sheet {s.sheet_size} ({s.width_mm} × {s.length_mm} mm) · {s.company} · rack {s.location_code} · {s.available} there{s.cross_company?' · other company, becomes a loan':''}</option>)}</select></label>
   <button className="primary" disabled={busy||!pick} onClick={()=>doCut(p)}>{chosen()?.cross_company?`Cut done: loan from ${chosen()!.company}`:`Cut done: sheet ${p.cut_done+1} of ${p.quantity}`}</button>
   {chosen()?.cross_company&&<p className="crossWarn">Rack {chosen()!.location_code} belongs to {chosen()!.company}, but this job is for {p.job_company}. Confirming records {p.job_company} as borrowing 1 sheet from {chosen()!.company}, and the managers are told.</p>}</div>}</div>}
 </m.div>;
 const lane=(name:string,list:Prog[],color:string)=><div className="qLane" key={name} style={{'--pri':color} as CSSProperties}><h3>{name} <span>{list.length}</span></h3>{list.length?list.map(p=>card(p)):<p className="qEmpty">Nothing here</p>}</div>;
 return <section className="panel"><h2>Laser job queue</h2>
  <p>{counts.urgent} urgent · {counts.in_progress} in progress · {counts.pending} pending{counts.on_hold>0&&<> · <b>{counts.on_hold} set aside</b></>}. Cut from the top: Urgent, then High, Normal, Low, exactly as the office set them. Inside one priority, the office's order{canEdit?' (the arrows and Top)':''}, then dispatch date. Set-aside programs wait at the end.</p>
  {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
  {/* Show one company's jobs; the numbers stay the laser's real order. */}
  <Tabs label="Company" value={co} onChange={setCo} options={['',...([...new Set(items.map(x=>x.job_company).filter(Boolean))] as string[]).sort()].map(c=>[c,c||'Both companies'] as const)}/>
  {/* All stays the default so an urgent GI or MS job is never hidden from the laser. */}
  <Tabs label="Material" value={mat} onChange={setMat} options={[['','All materials'],['SS304','SS304']] as const}/>
  {shown.length===0?<p className="qEmpty">Nothing waiting. New jobs appear here when the Programmer adds them.</p>:<>
  {now&&card(now,true)}
  {PRIORITIES.map(x=>lane(x,shown.filter(p=>!p.on_hold&&p.id!==now?.id&&p.priority===x),PRIORITY_STYLE[x].color))}
  {shown.some(p=>p.on_hold)&&lane('Set aside',shown.filter(p=>p.on_hold),'#8F5200')}</>}
 </section>
}
