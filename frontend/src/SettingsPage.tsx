import{useCallback,useEffect,useState}from'react';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Cat={materials:string[];thicknesses:string[];sizes:string[]};
type Level={material:string;thickness_mm:string;sheet_size:string;min_qty:number};

type Mail={configured:boolean;test_mode:boolean;recipients:string[];last_sent:string|null;last_error:string|null;hour:number;timezone:string};
// Weekly report by email (8 Dec 2026). The mail account itself is set on the server (.env), not here.
function WeeklyEmail({api}:{api:Api}){
 const[m,setM]=useState<Mail|null>(null),[emails,setEmails]=useState(''),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(()=>api('/mail').then((d:Mail)=>{setM(d);setEmails(d.recipients.join(', '))}).catch(e=>setErr(e.message)),[api]);
 useEffect(()=>{load()},[load]);
 const run=async(fn:()=>Promise<any>,ok:(r:any)=>string)=>{setBusy(true);setErr('');setMsg('');try{const r=await fn();setMsg(ok(r));load()}catch(e){setErr((e as Error).message)}finally{setBusy(false)}};
 if(!m)return null;
 return<section className="panel formPanel"><h2>Weekly report by email</h2>
  <p>Every Monday from {String(m.hour).padStart(2,'0')}:00 the month's report (PDF and Excel) is emailed to these people.{m.last_sent&&<> Last sent {new Date(m.last_sent).toLocaleString('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}.</>}</p>
  {!m.configured&&<p className="crossWarn">Email is not set up on the server yet. Ask whoever installed the system to add the mail account (SMTP) to the .env file; until then nothing is sent.</p>}
  {m.test_mode&&<p className="invNote">Test mode: emails are written to a folder on the server instead of being sent.</p>}
  {m.last_error&&<p className="error">Last try failed: {m.last_error}</p>}
  {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
  <div className="fields"><label style={{flex:'1 1 360px'}}>Email addresses<input value={emails} onChange={e=>setEmails(e.target.value)} placeholder="owner@fastrack.ae, manager@fastrack.ae"/><small>Separate with commas. 20 at most.</small></label></div>
  <div className="sheetBtns"><button className="primary" disabled={busy} onClick={()=>run(()=>api('/mail/recipients','PUT',{emails}),r=>r.recipients.length?`Saved: ${r.recipients.length} address(es).`:'Saved. Nobody gets the weekly report now.')}>Save addresses</button>
   <button disabled={busy||!m.configured||!m.recipients.length} onClick={()=>run(()=>api('/mail/send-now','POST',{}),r=>`Sent to ${r.to.join(', ')}.`)}>Send it now</button></div>
 </section>}

export default function SettingsPage({api,catalog,onChanged}:{api:Api;catalog:Cat|null;onChanged:()=>void}){
 const[margin,setMargin]=useState(''),[dflt,setDflt]=useState(''),[levels,setLevels]=useState<Level[]>([]),[err,setErr]=useState(''),[msg,setMsg]=useState('');
 const[row,setRow]=useState({material:'',thickness_mm:'',sheet_size:'',min_qty:'2'});
 const load=useCallback(()=>api('/settings').then(d=>{setMargin(String(d.fit_margin_mm));setDflt(String(d.low_stock_default));setLevels(d.levels)}).catch(e=>setErr(e.message)),[api]);
 useEffect(()=>{load()},[load]);
 useEffect(()=>{if(catalog&&!row.material)setRow(r=>({...r,material:catalog.materials[0]||'',thickness_mm:catalog.thicknesses[0]||'',sheet_size:catalog.sizes[0]||''}))},[catalog]);
 const run=async(fn:()=>Promise<any>,ok:string)=>{setErr('');setMsg('');try{await fn();setMsg(ok);load();onChanged()}catch(e){setErr((e as Error).message)}};
 return <>
 <section className="panel formPanel"><h2>Settings</h2>
  {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
  <div className="fields">
   <label>Leftover safety margin (mm)<input inputMode="numeric" value={margin} onChange={e=>setMargin(e.target.value)}/>
    <small>The fit finder only offers a piece this much bigger than the part, for the cut width and the clamps. 10 mm is normal.</small></label>
   <label>Low-stock level, all materials<input inputMode="numeric" value={dflt} onChange={e=>setDflt(e.target.value)}/>
    <small>A warning appears at or below this many sheets, unless the material has its own level below.</small></label>
  </div>
  <button className="primary" onClick={()=>run(()=>api('/settings','PATCH',{fit_margin_mm:Number(margin),low_stock_default:Number(dflt)}),'Settings saved.')}>Save settings</button>
 </section>
 <WeeklyEmail api={api}/>
 <section className="panel formPanel"><h2>Low-stock level per material</h2>
  <p>Set your own minimum for a material, thickness and size. Anything not listed uses the level above.</p>
  <div className="fields">
   <label>Material<select value={row.material} onChange={e=>setRow({...row,material:e.target.value})}>{catalog?.materials.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Thickness<select value={row.thickness_mm} onChange={e=>setRow({...row,thickness_mm:e.target.value})}>{catalog?.thicknesses.map(x=><option key={x} value={x}>{x} mm</option>)}</select></label>
   <label>Size<select value={row.sheet_size} onChange={e=>setRow({...row,sheet_size:e.target.value})}>{catalog?.sizes.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Warn at or below<input inputMode="numeric" value={row.min_qty} onChange={e=>setRow({...row,min_qty:e.target.value})}/></label>
  </div>
  <button className="primary" onClick={()=>run(()=>api('/settings/low-stock','PUT',{...row,thickness_mm:Number(row.thickness_mm),min_qty:Number(row.min_qty)}),'Level saved.')}>Save this level</button>
  <div className="scroll"><table><thead><tr><th>Material</th><th>Thickness</th><th>Size</th><th>Warn at or below</th><th aria-label="Actions"></th></tr></thead><tbody>
   {levels.length===0&&<tr><td colSpan={5}>None set. Every material uses the level above.</td></tr>}
   {levels.map(l=><tr key={l.material+l.thickness_mm+l.sheet_size}><td>{l.material}</td><td>{l.thickness_mm} mm</td><td>{l.sheet_size}</td><td><b>{l.min_qty}</b></td>
    <td><button className="danger" onClick={()=>run(()=>api('/settings/low-stock','PUT',{material:l.material,thickness_mm:Number(l.thickness_mm),sheet_size:l.sheet_size,min_qty:null}),'Back to the normal level.')}>Remove</button></td></tr>)}
  </tbody></table></div>
 </section></>;
}
