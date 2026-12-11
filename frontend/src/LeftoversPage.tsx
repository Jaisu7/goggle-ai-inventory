import{useCallback,useEffect,useState}from'react';
import{ChevronRight,Search}from'lucide-react';
import StockDrawer from './dashboard/StockDrawer';
import Tabs from './dashboard/Tabs';
import{openFile}from'./files';
/** A printed label, for when the marker rubs off: 100 x 50 mm, one page per piece (label printer or plain paper). */
export function PrintLabel({pieces,label}:{pieces:{id?:string;name:string}[];label?:string}){
 const[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),ids=pieces.map(p=>p.id).filter(Boolean).slice(0,50) as string[];
 if(!ids.length)return null;
 return<span className="printLabel"><button type="button" disabled={busy} onClick={()=>{setBusy(true);setMsg('');openFile(`/api/leftovers/labels.pdf?ids=${ids.join(',')}`,ids.length===1?`${pieces[0].name}.pdf`:`leftover-labels-${ids.length}.pdf`).then(setMsg).catch(e=>setMsg((e as Error).message)).finally(()=>setBusy(false))}}>🖨 {label||(ids.length===1?'Print label':`Print ${ids.length} labels`)}</button>{msg&&<small>{msg}</small>}</span>}
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Cat={materials:string[];thicknesses:string[]};
export type Piece={id:string;name:string;material:string;thickness_mm:string;width_mm:number;length_mm:number;section:string|null;status:string;remarks:string|null;parent_name:string|null;reserved_job:string|null;source_job?:string|null;reserved_program:string|null;created_by_name:string|null;closed_reason:string|null;turned?:boolean};
// Leftover names (field review, 8 Dec 2026): FT, material, thickness, number, e.g. FT-SS1-4 for SS304 1 mm.
// The name is written on the piece with a marker; no sticker, no phone. People type it however they like.
export const normaliseName=(raw:string)=>{let s=raw.trim().toUpperCase().replace(/[\s_]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'');if(/^FT[A-Z0-9]/.test(s))s='FT-'+s.slice(2);
 // Same as the server: a dotted thickness means the P on the piece (FT-SS1.2-4 is FT-SS1P2-4, FT-SS0.5-1 is FT-SS05-1)
 return s.replace(/(\d+)\.(\d+)/g,(_,a,b)=>a==='0'?'0'+b:a+'P'+b)};
/** What to write on the steel, big enough to copy from across the bench. */
export function WriteOnPiece({p,onClose}:{p:{id?:string;name:string;material:string;thickness_mm:string|number;width_mm:number;length_mm:number;section:string|null};onClose?:()=>void}){
 return <div className="writeCard" role="status" aria-live="polite"><div className="writeHead">Write this on the piece with a marker</div>
  <div className="writeName">{p.name}</div>
  <div className="writeLine">{p.material} · {Number(p.thickness_mm)} mm · {p.width_mm} × {p.length_mm} mm</div>
  {p.section&&<div className="writeSec">Put it in section <b>{p.section}</b></div>}
  <div className="writeBtns"><PrintLabel pieces={[p]} label="Print a label too"/>{onClose&&<button type="button" onClick={onClose}>Done</button>}</div></div>}
const STATUS:Record<string,string>={available:'Available',reserved:'Reserved',issued:'Issued to laser',used:'Used (cut)',scrapped:'Scrapped'};
export function RegisterLeftover({api,cat,sections,defaults,onDone}:{api:Api;cat:Cat|null;sections:string[];defaults?:{material?:string;thickness_mm?:string;from_program_id?:string};onDone:(name:string,piece?:Piece)=>void}){
 const[f,setF]=useState({material:defaults?.material||cat?.materials[0]||'SS304',thickness_mm:defaults?.thickness_mm||cat?.thicknesses[0]||'1.2',width_mm:'',length_mm:'',section:sections[0]||'L1',remarks:''}),[err,setErr]=useState(''),[written,setWritten]=useState<Piece|null>(null),[busy,setBusy]=useState(false);
 useEffect(()=>{if(!sections.includes(f.section)&&sections[0])setF(x=>({...x,section:sections[0]}))},[sections]);
 async function save(){setErr('');setWritten(null);setBusy(true);try{const r=await api('/leftovers','POST',{...f,thickness_mm:Number(f.thickness_mm),width_mm:Number(f.width_mm),length_mm:Number(f.length_mm),from_program_id:defaults?.from_program_id});setF({...f,width_mm:'',length_mm:'',remarks:''});
  const piece:Piece={id:r.id,name:r.name,material:r.material||f.material,thickness_mm:String(r.thickness_mm??f.thickness_mm),width_mm:Number(r.width_mm??f.width_mm),length_mm:Number(r.length_mm??f.length_mm),section:r.section??f.section,status:'available',remarks:null,parent_name:null,reserved_job:null,reserved_program:null,created_by_name:null,closed_reason:null};
  setWritten(piece);onDone(r.name,piece)}catch(e){setErr((e as Error).message)}finally{setBusy(false)}}
 const fixed=!!defaults?.from_program_id;
 return <div>{err&&<p className="error">{err}</p>}<div className="fields">
  {!fixed&&<><label>Material<select value={f.material} onChange={e=>setF({...f,material:e.target.value})}>{cat?.materials.map(x=><option key={x}>{x}</option>)}</select></label>
  <label>Thickness<select value={f.thickness_mm} onChange={e=>setF({...f,thickness_mm:e.target.value})}>{cat?.thicknesses.map(x=><option key={x} value={x}>{x} mm</option>)}</select></label></>}
  <label>Width (mm)<input inputMode="numeric" value={f.width_mm} onChange={e=>setF({...f,width_mm:e.target.value})}/></label>
  <label>Length (mm)<input inputMode="numeric" value={f.length_mm} onChange={e=>setF({...f,length_mm:e.target.value})}/></label>
  <label>Put it in section<select value={f.section} onChange={e=>setF({...f,section:e.target.value})}>{sections.map(x=><option key={x}>{x}</option>)}</select></label>
  <label>Remarks<input value={f.remarks} onChange={e=>setF({...f,remarks:e.target.value})} placeholder="optional"/></label></div>
  <button className="primary" disabled={busy||!f.width_mm||!f.length_mm} onClick={save}>Name this leftover</button>
  {written&&<WriteOnPiece p={written} onClose={()=>setWritten(null)}/>}</div>
}
export default function LeftoversPage({api,can,catalog,onChanged,tick=0}:{api:Api;can:(p:string)=>boolean;catalog:Cat|null;onChanged:()=>void;tick?:number}){
 const reg=can('leftover.register');
 const[items,setItems]=useState<Piece[]>([]),[sections,setSections]=useState<{code:string;pieces:number}[]>([]),[state,setState]=useState<'open'|'closed'>('open'),[mat,setMat]=useState(''),[secF,setSecF]=useState(''),[th,setTh]=useState(''),[q,setQ]=useState(''),[err,setErr]=useState(''),[msg,setMsg]=useState('');
 const[tool,setTool]=useState<'new'|'fit'|'find'>(reg?'new':'fit'),[fit,setFit]=useState({material:'',thickness:'',width:'',length:''}),[fitRes,setFitRes]=useState<Piece[]|null>(null),[scan,setScan]=useState('');
 const[open,setOpen]=useState<Piece|null>(null);
 const load=useCallback(()=>{const p=new URLSearchParams({state});if(mat)p.set('material',mat);if(th)p.set('thickness',th);if(q)p.set('q',q);api('/leftovers?'+p).then(d=>setItems(d.items)).catch(e=>setErr(e.message));api('/leftovers/sections').then(d=>setSections(d.items)).catch(()=>{})},[api,state,mat,th,q]);
 useEffect(()=>{const t=setTimeout(load,200);return()=>clearTimeout(t)},[load,tick]);
 // Keep the open piece in step with the list after a change.
 useEffect(()=>{if(open){const p=items.find(x=>x.id===open.id);if(p&&p!==open)setOpen(p)}},[items]);
 const run=async(fn:()=>Promise<any>,ok:string,close=false)=>{setErr('');setMsg('');try{await fn();setMsg(ok);if(close)setOpen(null);load();onChanged()}catch(e){setErr((e as Error).message)}};
 async function findFit(){setErr('');try{const p=new URLSearchParams({width:fit.width,length:fit.length});if(fit.material)p.set('material',fit.material);if(fit.thickness)p.set('thickness',fit.thickness);setFitRes((await api('/leftovers/fit?'+p)).items)}catch(e){setErr((e as Error).message)}}
 // Find a piece by the name written on it: "ft ss1 4", "FTSS1-4" and "FT-SS1-4" are the same piece.
 async function lookUp(raw:string){const name=normaliseName(raw);if(!name)return;setErr('');setMsg('');
  try{const d=await api('/leftovers?q='+encodeURIComponent(name));
   const hit=(d.items as Piece[]).find(x=>x.name===name)||(await api('/leftovers?state=closed&q='+encodeURIComponent(name))).items.find((x:Piece)=>x.name===name);
   if(!hit){setErr(`No leftover called ${name}. Check what is written on the piece, or search the list.`);return}
   setOpen(hit)}catch(e){setErr((e as Error).message)}}
 const sec=sections.map(s=>s.code),shown=secF?items.filter(p=>p.section===secF):items,total=sections.reduce((a,s)=>a+s.pieces,0);
 const from=(p:Piece)=>p.parent_name?`Cut again from ${p.parent_name}`:p.source_job?`Job ${p.source_job}`:'Entered by hand';
 return <><div className="lfWrap"><div className="lfLayout">
 <section className="panel lfList"><div className="lfHead"><div><h2>Leftover pieces</h2><p className="invSum"><b>{total}</b> on the shelves</p></div>
   <Tabs label="Leftovers" value={state} onChange={v=>{setState(v);setOpen(null)}} options={[['open','On the shelf'],['closed','Used or scrapped']] as const}/></div>
  <div className="secChips" role="group" aria-label="Section"><button type="button" className={secF?'':'on'} aria-pressed={!secF} onClick={()=>setSecF('')}>All sections</button>{sections.map(s=><button type="button" key={s.code} className={secF===s.code?'on':''} aria-pressed={secF===s.code} onClick={()=>setSecF(secF===s.code?'':s.code)}>{s.code}<b>{s.pieces}</b></button>)}</div>
  <div className="tableTools"><label className="toolSearch"><Search size={16} aria-hidden="true"/><span className="sr">Search leftovers</span><input placeholder="Search name, e.g. FT-SS1-4" value={q} onChange={e=>setQ(e.target.value)}/></label>
   <label><span className="sr">Material</span><select value={mat} onChange={e=>setMat(e.target.value)}><option value="">All materials</option>{catalog?.materials.map(m=><option key={m}>{m}</option>)}</select></label>
   <label><span className="sr">Thickness</span><select value={th} onChange={e=>setTh(e.target.value)}><option value="">All thicknesses</option>{catalog?.thicknesses.map(t=><option key={t} value={t}>{t} mm</option>)}</select></label>
   {state==='open'&&shown.length>1&&<PrintLabel pieces={shown.filter(p=>['available','reserved'].includes(p.status))} label={`Print labels for these ${Math.min(50,shown.filter(p=>['available','reserved'].includes(p.status)).length)}`}/>}</div>
  {err&&!open&&<p className="error">{err}</p>}{msg&&!open&&<p className="positive">{msg}</p>}
  <div className="scroll"><table className="invTable lfTable"><thead><tr><th>Name</th><th>Material</th><th className="num">Size (mm)</th><th>Section</th><th>Status</th><th><span className="sr">Open</span></th></tr></thead><tbody>
  {shown.map(p=><tr key={p.id} className="invRow" tabIndex={0} onClick={()=>{setErr('');setMsg('');setOpen(p)}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setOpen(p)}}} aria-label={`${p.name}, ${p.material} ${p.thickness_mm} mm, ${p.width_mm} by ${p.length_mm}. Open detail`}>
   <td><b className="lfName">{p.name}</b><small className="invJob">{from(p)}</small></td><td><b>{p.material}</b> {p.thickness_mm} mm</td><td className="num lfSize">{p.width_mm} × {p.length_mm}</td><td>{p.section||'–'}</td>
   <td><span className={'invStatus '+(p.status==='available'?'ok':p.status==='scrapped'?'out':'low')}>{STATUS[p.status]}</span>{p.reserved_job&&<small className="invMin">for {p.reserved_job} / {p.reserved_program}</small>}</td>
   <td className="invGo"><ChevronRight size={18} aria-hidden="true"/></td></tr>)}
  </tbody></table>{shown.length===0&&<div className="invEmpty"><p>{q||mat||th||secF?'No piece matches.':state==='open'?'No leftovers on the shelves.':'Nothing used or scrapped yet.'}</p></div>}</div></section>

 <div className="panel lfTools" role="region" aria-label="Leftover tools">
  <Tabs label="Tool" value={tool} onChange={v=>{setTool(v);setErr('')}} options={[...(reg?[['new','Name new'] as const]:[]),['fit','Find fit'],['find','Find by name']] as const}/>
  {tool==='new'&&reg&&<section><h3>Name a new leftover</h3><p className="invNote">Measure the piece and save it. Write the name it gets (like FT-SS1-1) on the piece with a marker.</p>
   <RegisterLeftover api={api} cat={catalog} sections={sec} onDone={()=>{load();onChanged()}}/></section>}
  {tool==='fit'&&<section><h3>Does a leftover fit my part?</h3><p className="invNote">Finds the smallest piece on the shelf that fits, with the safety margin. The part may be turned 90°.</p>
   <div className="fields"><label>Material<select value={fit.material} onChange={e=>setFit({...fit,material:e.target.value})}><option value="">Any</option>{catalog?.materials.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Thickness<select value={fit.thickness} onChange={e=>setFit({...fit,thickness:e.target.value})}><option value="">Any</option>{catalog?.thicknesses.map(x=><option key={x} value={x}>{x} mm</option>)}</select></label>
   <label>Part width (mm)<input inputMode="numeric" value={fit.width} onChange={e=>setFit({...fit,width:e.target.value})}/></label><label>Part length (mm)<input inputMode="numeric" value={fit.length} onChange={e=>setFit({...fit,length:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&fit.width&&fit.length)findFit()}}/></label></div>
   <button className="primary" disabled={!fit.width||!fit.length} onClick={findFit}>Find smallest fit</button>
   {err&&<p className="error">{err}</p>}
   {fitRes&&(fitRes.length===0?<p className="lfNone">No leftover fits. Use a full sheet.</p>:<table className="drawerTable lfFit"><thead><tr><th>Leftover</th><th>Material</th><th>Size</th><th>Section</th></tr></thead><tbody>{fitRes.map((p,i)=><tr key={p.id} className="invRow" onClick={()=>setOpen(p)}><td><b>{p.name}</b>{i===0&&<span className="invStatus ok lfBest">Smallest fit</span>}{p.turned&&<small className="invJob">turn the part 90°</small>}</td><td>{p.material} {p.thickness_mm}</td><td>{p.width_mm} × {p.length_mm}</td><td>{p.section}</td></tr>)}</tbody></table>)}</section>}
  {tool==='find'&&<section><h3>Find a piece by its name</h3><p className="invNote">Type the name written on the piece and press Enter.</p>
   <form onSubmit={e=>{e.preventDefault();lookUp(scan);setScan('')}}><div className="fields"><label>Leftover name<input placeholder="FT-SS1-4" autoCapitalize="characters" value={scan} onChange={e=>setScan(e.target.value)}/></label></div>
    <button className="primary" disabled={!scan.trim()}>Find this piece</button></form>{err&&<p className="error">{err}</p>}</section>}
 </div>

 {open&&<PieceDrawer p={open} api={api} can={can} sections={sec} err={err} msg={msg} run={run} onClose={()=>{setOpen(null);setErr('');setMsg('')}}/>}
 </div></div>
</>
}

// One leftover: what is written on it, where it is, and what can be done with it.
function PieceDrawer({p,api,can,sections,err,msg,run,onClose}:{p:Piece;api:Api;can:(x:string)=>boolean;sections:string[];err:string;msg:string;run:(fn:()=>Promise<any>,ok:string,close?:boolean)=>Promise<void>;onClose:()=>void}){
 const[to,setTo]=useState(''),[size,setSize]=useState({w:String(p.width_mm),l:String(p.length_mm)}),[editing,setEditing]=useState(false),[why,setWhy]=useState(''),[scrapping,setScrapping]=useState(false);
 useEffect(()=>{setTo('');setSize({w:String(p.width_mm),l:String(p.length_mm)});setEditing(false);setWhy('');setScrapping(false)},[p.id,p.width_mm,p.length_mm,p.section]);
 const live=['available','reserved'].includes(p.status),reg=can('leftover.register');
 return <StockDrawer title={p.name} sub={`${p.material} ${p.thickness_mm} mm · ${p.width_mm} × ${p.length_mm} mm`} onClose={onClose}>
  <div className="lfCard"><div className="lfMark" aria-label="Written on the piece"><b>{p.name}</b><small>{p.material} {Number(p.thickness_mm)} mm</small><small>{p.width_mm} × {p.length_mm}</small></div><dl>
   <dt>Section</dt><dd><b>{p.section||'–'}</b></dd>
   <dt>Status</dt><dd><span className={'invStatus '+(p.status==='available'?'ok':p.status==='scrapped'?'out':'low')}>{STATUS[p.status]}</span></dd>
   <dt>From</dt><dd>{p.parent_name?`Cut again from ${p.parent_name}`:p.source_job?`Job ${p.source_job}`:'Entered by hand'}{p.created_by_name&&`, named by ${p.created_by_name}`}</dd>
   {p.reserved_job&&<><dt>Kept for</dt><dd>{p.reserved_job} / {p.reserved_program}</dd></>}
   {p.remarks&&<><dt>Remarks</dt><dd>{p.remarks}</dd></>}
   {p.closed_reason&&<><dt>Note</dt><dd>{p.closed_reason}</dd></>}</dl></div>
  {live&&<div className="drawerPrint"><PrintLabel pieces={[p]}/></div>}
  {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
  {reg&&live&&<>
   <h3 className="drawerSub">Move to another section</h3>
   <div className="lfRow"><label><span className="sr">New section</span><select value={to} onChange={e=>setTo(e.target.value)}><option value="">Choose a section</option>{sections.filter(s=>s!==p.section).map(s=><option key={s}>{s}</option>)}</select></label>
    <button type="button" disabled={!to} onClick={()=>run(()=>api(`/leftovers/${p.id}/move`,'POST',{section:to}),`Moved to ${to}.`)}>Move</button></div>
   <h3 className="drawerSub">Size</h3>
   {editing?<div className="lfRow"><label><span className="sr">Width (mm)</span><input aria-label="Width (mm)" inputMode="numeric" value={size.w} onChange={e=>setSize({...size,w:e.target.value})}/></label><span>×</span>
     <label><span className="sr">Length (mm)</span><input aria-label="Length (mm)" inputMode="numeric" value={size.l} onChange={e=>setSize({...size,l:e.target.value})}/></label>
     <button type="button" className="primary" onClick={()=>run(()=>api('/leftovers/'+p.id,'PATCH',{width_mm:Number(size.w),length_mm:Number(size.l)}),'Size corrected.')}>Save</button></div>
    :<div className="lfRow"><span>{p.width_mm} × {p.length_mm} mm</span><button type="button" onClick={()=>setEditing(true)}>Correct size</button></div>}
   {can('leftover.scrap')&&p.status==='available'&&<><h3 className="drawerSub">Scrap</h3>
    {scrapping?<div className="lfRow"><label className="grow"><span className="sr">Reason</span><input placeholder="Reason" value={why} onChange={e=>setWhy(e.target.value)}/></label>
      <button type="button" className="danger" disabled={why.trim().length<3} onClick={()=>run(()=>api(`/leftovers/${p.id}/scrap`,'POST',{reason:why.trim()}),`${p.name} scrapped.`,true)}>Scrap</button></div>
     :<div className="lfRow"><span className="invNote" style={{margin:0}}>Rusted, bent or too small to use?</span><button type="button" className="danger" onClick={()=>setScrapping(true)}>Scrap</button></div>}</>}
  </>}
 </StockDrawer>
}
