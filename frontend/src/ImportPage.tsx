import{useState}from'react';
type Row={row:number;company:string;material:string;thickness_mm:number|null;sheet_size:string;location_code:string;quantity:number|null;note:string;errors:string[]};
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
export default function ImportPage({api,canOpening,onDone}:{api:Api;canOpening:boolean;onDone:()=>void}){
 const[rows,setRows]=useState<Row[]|null>(null),[mode,setMode]=useState<'receipt'|'opening'>('receipt'),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[fileName,setFileName]=useState('');
 async function pick(f:File|undefined){setErr('');setMsg('');setRows(null);if(!f)return;setFileName(f.name);setBusy(true);
  try{const r=await fetch('/api/import/preview',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:await f.arrayBuffer()});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Could not read the file');setRows(d.rows)}catch(e){setErr((e as Error).message)}finally{setBusy(false)}}
 const bad=rows?.filter(r=>r.errors.length).length||0,good=(rows?.length||0)-bad,sheets=rows?.reduce((n,r)=>n+(r.errors.length?0:r.quantity||0),0)||0;
 async function commit(){if(!rows||bad)return;setBusy(true);setErr('');try{const r=await api('/import/commit','POST',{mode,rows});setMsg(`Imported ${r.rows} rows, ${r.sheets} sheets.`);setRows(null);setFileName('');onDone()}catch(e){setErr((e as Error).message)}finally{setBusy(false)}}
 return <section className="panel formPanel"><h2>Import stock from Excel</h2>
  <p>1. Download the template and fill one row per company, material, thickness, size and rack. 2. Choose the file. 3. Check the preview, then import. If any row has a problem, nothing is imported.</p>
  <div className="actions"><a href="/api/import/template" download><button type="button">Download Excel template</button></a></div>
  <div className="fields"><label>Excel file (.xlsx)<input type="file" accept=".xlsx" onChange={e=>pick(e.target.files?.[0])}/></label>
   <label>What is this?<select value={mode} onChange={e=>setMode(e.target.value as 'receipt'|'opening')}><option value="receipt">New delivery (adds to stock)</option>{canOpening&&<option value="opening">Opening stock (first count)</option>}</select></label></div>
  {busy&&<p>Working…</p>}{err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
  {rows&&<><p><b>{fileName}</b>: {good} row(s) ready, {bad} with problems, {sheets} sheets will be added.</p>
   <div className="scroll"><table><thead><tr><th>Row</th><th>Company</th><th>Material</th><th>Thickness</th><th>Size</th><th>Rack</th><th>Qty</th><th>Check</th></tr></thead><tbody>
    {rows.map(r=><tr key={r.row}><td>{r.row}</td><td>{r.company}</td><td>{r.material}</td><td>{r.thickness_mm??''} mm</td><td>{r.sheet_size}</td><td>{r.location_code}</td><td>{r.quantity}</td><td className={r.errors.length?'error':'positive'}>{r.errors.length?r.errors.join('; '):'OK'}</td></tr>)}
   </tbody></table></div>
   <button className="primary" disabled={busy||bad>0} onClick={commit}>{bad?'Fix the file and choose it again':`Import ${sheets} sheets`}</button></>}
 </section>
}
