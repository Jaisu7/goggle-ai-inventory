import{useEffect,useState}from'react';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Base={active:boolean;in_use:number};
type Mat=Base&{code:string};type Thick=Base&{mm:string};type Size=Base&{code:string;width_mm:number;length_mm:number};type Loc=Base&{code:string;kind:string;rack:string|null;shelf:number|null};
type Data={materials:Mat[];thicknesses:Thick[];sizes:Size[];locations:Loc[]};
export default function CatalogPage({api,onChanged,can=()=>false,tick=0}:{api:Api;onChanged:()=>void;tick?:number;can?:(p:string)=>boolean}){
 const admin=can('racks.manage'); // only the admin adds, hides or deletes racks, shelves and sections
 const[d,setD]=useState<Data|null>(null),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[mat,setMat]=useState(''),[thk,setThk]=useState(''),[sz,setSz]=useState({code:'',width_mm:'',length_mm:''}),[rack,setRack]=useState({rack:'',shelves:'8'});
 const load=()=>api('/catalog/admin').then(setD).catch(e=>setErr(e.message));
 useEffect(()=>{load()},[tick]);
 async function run(fn:()=>Promise<any>,ok:string){setErr('');setMsg('');try{const out=await fn();setMsg(typeof out==='string'?out:ok);await load();onChanged()}catch(e){setErr((e as Error).message)}}
 const A='/catalog/admin',toggle=(path:string,x:Base)=>run(()=>api(A+path,'PATCH',{active:!x.active}),x.active?'Retired.':'Restored.');
 const del=(code:string)=>{if(!window.confirm(`Delete ${code}? It must be empty.`))return;run(async()=>(await api(A+'/locations/'+code,'DELETE')).message as string,'')};
 const LocChip=({l}:{l:Base&{code:string}})=><span className={'shelfChip'+(l.active?'':' off')}><b>{l.code}</b>{l.in_use>0&&<small>{l.in_use} on it</small>}{!l.active&&<small>hidden</small>}
  {admin&&<>{!l.active&&<button onClick={()=>toggle('/locations/'+l.code,l)}>Restore</button>}<button className="danger" title={l.in_use>0?'Move what is on it first':'Delete'} disabled={l.in_use>0} onClick={()=>del(l.code)}>Delete</button></>}</span>;
 const Chip=({x,path,label}:{x:Base;path:string;label:string})=><span className={'statusChip'+(x.active?'':' waiting')} style={{marginRight:8,display:'inline-flex',gap:8,alignItems:'center'}}>{label}{x.in_use>0&&<small>({x.in_use} sheets)</small>}{!x.active&&<small>retired</small>}<button className={x.active?'danger':''} title={x.active?(x.in_use>0?'Cannot retire while sheets are recorded':'Retire'):'Restore'} disabled={x.active&&x.in_use>0} onClick={()=>toggle(path,x)}>{x.active?'Retire':'Restore'}</button></span>;
 if(!d)return <section className="panel">{err?<p className="error">{err}</p>:'Loading…'}</section>;
 const racks=[...new Set(d.locations.filter(l=>l.kind==='FULL').map(l=>l.rack||''))].sort();
 return <>
 {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
 <section className="panel formPanel"><h2>Materials</h2><p>Retire only works when no sheets of that material are recorded. Every change is logged.</p><div>{d.materials.map(m=><Chip key={m.code} x={m} path={'/materials/'+encodeURIComponent(m.code)} label={m.code}/>)}</div>
  <div className="fields"><label>New material<input value={mat} onChange={e=>setMat(e.target.value)} placeholder="e.g. BRASS"/></label></div><button onClick={()=>run(async()=>{await api(A+'/materials','POST',{code:mat});setMat('')},'Material added.')}>Add material</button></section>
 <section className="panel formPanel"><h2>Thicknesses (mm)</h2><div>{d.thicknesses.map(t=><Chip key={t.mm} x={t} path={'/thicknesses/'+t.mm} label={t.mm+' mm'}/>)}</div>
  <div className="fields"><label>New thickness (mm)<input value={thk} onChange={e=>setThk(e.target.value)} placeholder="e.g. 6"/></label></div><button onClick={()=>run(async()=>{await api(A+'/thicknesses','POST',{mm:Number(thk)});setThk('')},'Thickness added.')}>Add thickness</button></section>
 <section className="panel formPanel"><h2>Sheet sizes (mm)</h2><div>{d.sizes.map(s=><Chip key={s.code} x={s} path={'/sizes/'+s.code} label={`${s.code} · ${s.width_mm}×${s.length_mm} mm`}/>)}</div>
  <div className="fields"><label>Code<input value={sz.code} onChange={e=>setSz({...sz,code:e.target.value})} placeholder="e.g. 4x12"/></label><label>Width (mm)<input value={sz.width_mm} onChange={e=>setSz({...sz,width_mm:e.target.value})}/></label><label>Length (mm)<input value={sz.length_mm} onChange={e=>setSz({...sz,length_mm:e.target.value})}/></label></div>
  <button onClick={()=>run(async()=>{await api(A+'/sizes','POST',{code:sz.code,width_mm:Number(sz.width_mm),length_mm:Number(sz.length_mm)});setSz({code:'',width_mm:'',length_mm:''})},'Size added.')}>Add size</button></section>
 <section className="panel formPanel"><h2>Racks and shelves</h2>
  <p>{admin?'Delete only works on an empty shelf. A shelf that once held sheets is hidden instead, so its history stays in the reports.':'Only the admin adds or removes racks and shelves.'}</p>
  {racks.map(r=>{const shelves=d.locations.filter(l=>l.kind==='FULL'&&l.rack===r);return <div key={r} className="rackRow"><div className="rackHead"><b>Rack {r}</b>{admin&&<button onClick={()=>run(()=>api(`${A}/racks/${r}/shelves`,'POST',{}),'Shelf added to rack '+r+'.')}>+ Add shelf</button>}</div><div className="shelfList">{shelves.map(l=><LocChip key={l.code} l={l}/>)}</div></div>})}
  {admin&&<><div className="fields"><label>New rack (letter)<input maxLength={1} value={rack.rack} onChange={e=>setRack({...rack,rack:e.target.value})} placeholder="D"/></label><label>Number of shelves<input type="number" min="1" max="30" value={rack.shelves} onChange={e=>setRack({...rack,shelves:e.target.value})}/></label></div>
  <p className="hint">Shelves are numbered from 0: rack D with 8 shelves gives D0 to D7.</p>
  <button onClick={()=>run(async()=>{await api(A+'/racks','POST',{rack:rack.rack,shelves:Number(rack.shelves)});setRack({rack:'',shelves:'8'})},'Rack added.')}>Add rack</button></>}</section>
 <section className="panel formPanel"><h2>Leftover sections</h2><div className="shelfList">{d.locations.filter(l=>l.kind==='LEFTOVER').map(l=><LocChip key={l.code} l={l}/>)}</div>
  {admin&&<button onClick={()=>run(()=>api(A+'/sections','POST',{}),'Section added.')}>+ Add next section</button>}</section>
 </>
}
