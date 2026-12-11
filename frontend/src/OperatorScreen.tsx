import{m}from'motion/react';
import{Camera,Play}from'lucide-react';
import{useCallback,useEffect,useRef,useState,type ReactNode}from'react';
import{Chip,STATUS_LABEL,fmtDate,PROBLEM_LABEL}from'./JobQueue';
import{CutMoment}from'./Motion';
import type{Prog}from'./JobQueue';
import{RegisterLeftover,normaliseName}from'./LeftoversPage';
import{uploadPhoto}from'./files';
const clock=(s:number)=>{s=Math.max(0,Math.floor(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return(h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(x).padStart(2,'0')};
// Laser time: Start when the cut begins. Cut done adds the time to the program and starts the clock again
// for the next sheet; the last sheet stops it. Pause when the laser stops for something else.
function LaserClock({p,api,busy,onChange}:{p:Prog;api:Api;busy:boolean;onChange:()=>void}){
 const[now,setNow]=useState(Date.now()),[err,setErr]=useState(''),[wait,setWait]=useState(false);
 const running=!!p.cut_started_at;useEffect(()=>{if(!running)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[running]);
 const total=(p.cut_seconds||0)+(running?Math.min(8*3600,(now-Date.parse(p.cut_started_at!))/1000):0);
 const go=(action:'start'|'pause')=>{setWait(true);setErr('');api(`/jobs/programs/${p.id}/timer`,'POST',{action}).then(onChange).catch(e=>setErr((e as Error).message)).finally(()=>setWait(false))};
 const plan=p.planned_minutes?Number(p.planned_minutes):null;
 return<div className={'laserClock'+(running?' on':'')}>
  <span className="lcTime" aria-live="off"><small>{running?'Cutting for':'Laser time'}</small><b>{clock(total)}</b></span>
  {plan!=null&&<span className="lcPlan"><small>Lantek</small><b>{plan} min</b> a sheet</span>}
  {running?<button type="button" disabled={busy||wait} onClick={()=>go('pause')}>Pause</button>:<button type="button" className="lcStart" disabled={busy||wait} onClick={()=>go('start')}><Play size={16} aria-hidden="true"/> Start</button>}
  {err&&<small className="error">{err}</small>}</div>}
type Fit={name:string;width_mm:number;length_mm:number;section:string|null;turned:boolean};
// Does a leftover fit the part? Searches this program's material and thickness, smallest piece first.
function FitFinder({p,api,onUse}:{p:Prog;api:Api;onUse:(name:string)=>void}){
 const[open,setOpen]=useState(false),[w,setW]=useState(''),[l,setL]=useState(''),[res,setRes]=useState<Fit[]|null>(null),[margin,setMargin]=useState(0),[err,setErr]=useState('');
 useEffect(()=>{setRes(null);setW('');setL('');setErr('')},[p.id]);
 const find=(e:React.FormEvent)=>{e.preventDefault();setErr('');api(`/leftovers/fit?width=${Number(w)}&length=${Number(l)}&material=${encodeURIComponent(p.material)}&thickness=${Number(p.thickness_mm)}`).then(d=>{setRes(d.items);setMargin(d.margin_mm)}).catch(x=>{setRes(null);setErr((x as Error).message)})};
 if(!open)return<button type="button" className="linkBtn fitOpen" onClick={()=>setOpen(true)}>Does a leftover fit this part? Search by size</button>;
 return<form className="fitBox" onSubmit={find}><b>Find a leftover for the part</b><span className="fitFor">{p.material} · {Number(p.thickness_mm)} mm</span>
  <div className="fitInputs"><label>Width mm<input inputMode="numeric" value={w} onChange={e=>setW(e.target.value.replace(/\D/g,''))}/></label><label>Length mm<input inputMode="numeric" value={l} onChange={e=>setL(e.target.value.replace(/\D/g,''))}/></label>
   <button className="primary" disabled={!w||!l}>Search</button><button type="button" onClick={()=>{setOpen(false);setRes(null)}}>Close</button></div>
  {err&&<p className="error">{err}</p>}
  {res&&(res.length===0?<p className="lfNone">No leftover fits (with {margin} mm spare). Use a full sheet.</p>:
   <ul className="fitList">{res.slice(0,6).map(x=><li key={x.name}><span><b>{x.name}</b> {x.width_mm} × {x.length_mm} mm{x.section?` · section ${x.section}`:''}{x.turned&&<small> · turn the part 90°</small>}</span><button type="button" onClick={()=>onUse(x.name)}>Use this</button></li>)}</ul>)}
 </form>}
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Sheet={company:string;location_code:string;available:number;job_company?:string|null;cross_company:boolean;sheet_size?:string;width_mm?:number;length_mm?:number};
type Piece={name:string;width_mm:number;length_mm:number;section:string|null;planned:boolean};
// Problems that set the program aside so the laser carries on with the next one (field review, 8 Dec 2026).
const SETS_ASIDE=['no_sheet','program','other'];
const tileKey={piece:(l:Piece)=>'L|'+l.name,rack:(x:Sheet)=>'R|'+x.company+'|'+x.location_code,big:(x:Sheet)=>'O|'+x.company+'|'+x.location_code+'|'+x.sheet_size};
export default function OperatorScreen({api,onChanged,tick=0}:{api:Api;tick?:number;name?:string;onSignOut?:()=>void;onChanged:()=>void}){
 const[items,setItems]=useState<Prog[]>([]),[counts,setCounts]=useState({pending:0,in_progress:0,urgent:0,on_hold:0}),[sheets,setSheets]=useState<Sheet[]>([]),[bigger,setBigger]=useState<Sheet[]>([]),[pieces,setPieces]=useState<Piece[]>([]),[typed,setTyped]=useState(''),[pick,setPick]=useState(''),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[sections,setSections]=useState<string[]>([]),[lastCut,setLastCut]=useState<{id:string;label:string;bigger?:string}|null>(null),[scrapOpen,setScrapOpen]=useState(false),[scrapPhoto,setScrapPhoto]=useState<File|null>(null),[scrapReason,setScrapReason]=useState(''),[probOpen,setProbOpen]=useState(false),[moment,setMoment]=useState<{cut:number;total:number;jobDone?:boolean;ruined?:boolean}|null>(null),[probKind,setProbKind]=useState(''),[probNote,setProbNote]=useState(''),[chosenId,setChosenId]=useState('');
 // The queue's first program that is not set aside. The operator may choose another one when its sheet
 // is missing or damaged (field review): the choice is his, and it is recorded as cut out of order.
 const queueFirst=items.find(x=>!x.on_hold);
 const first=items.find(x=>x.id===chosenId)||queueFirst;
 const outOfOrder=!!first&&first.id!==queueFirst?.id;
 const load=useCallback(()=>api('/jobs/queue').then(d=>{setItems(d.items);setCounts(d.counts);setReady(true)}).catch(e=>setErr(e.message)),[api]);
 useEffect(()=>{api('/leftovers/sections').then(d=>setSections(d.items.map((x:{code:string})=>x.code))).catch(()=>{})},[api]);
 useEffect(()=>{load()},[load,tick]);
 // A chosen program that is finished or cancelled drops back to the queue's own first.
 useEffect(()=>{if(chosenId&&ready&&!items.some(x=>x.id===chosenId))setChosenId('')},[items,chosenId,ready]);
 // Where the sheet can come from: racks with that sheet, matching leftovers (the one the Programmer planned first),
 // and bigger sheets of the same material and thickness when the planned size is out.
 useEffect(()=>{setSheets([]);setBigger([]);setPieces([]);setPick('');setTyped('');setScrapOpen(false);setProbOpen(false)},[first?.id,first?.cut_done]);
 // New rack stock or leftovers show up live; the operator's own pick stays while it is still there.
 useEffect(()=>{if(!first)return;let live=true;api(`/jobs/programs/${first.id}/sheets`).then(d=>{if(!live)return;setSheets(d.items);setPieces(d.leftovers||[]);setBigger(d.other_sizes||[]);
  const planned=(d.leftovers||[]).find((l:Piece)=>l.planned),own=d.items.find((x:Sheet)=>!x.cross_company);
  const keys=new Set([...(d.leftovers||[]).map((l:Piece)=>tileKey.piece(l)),...d.items.map((x:Sheet)=>tileKey.rack(x)),...(d.other_sizes||[]).map((x:Sheet)=>tileKey.big(x))]);
  setPick(p=>p&&keys.has(p)?p:planned?tileKey.piece(planned):own?tileKey.rack(own):'')}).catch(()=>{});return()=>{live=false}},[first?.id,first?.cut_done,tick,api]);
 async function act(fn:()=>Promise<any>,ok:string){setBusy(true);setErr('');setMsg('');try{const r=await fn();setMsg(r?.job_completed?ok+' This job is finished. The designer has been told.':ok);await load();onChanged();return true}catch(e){setErr((e as Error).message);return false}finally{setBusy(false)}}
 // On the laser PC the leftover form opens below the card: bring it into view after a cut.
 useEffect(()=>{if(!lastCut)return;const t=setTimeout(()=>document.querySelector('.leftoverAfterCut')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}),250);return()=>clearTimeout(t)},[lastCut?.id]);// eslint-disable-line
 const taken=(first?.issued_open||0)>0; // a sheet handed out the old way, before the one-step change
 const leftName=pick.startsWith('L|')?pick.slice(2):normaliseName(typed);
 const chosen=pick.startsWith('R|')?sheets.find(s=>tileKey.rack(s)===pick):pick.startsWith('O|')?bigger.find(s=>tileKey.big(s)===pick):undefined;
 const isBig=pick.startsWith('O|')&&!!chosen;
 const crossPick=!!chosen&&chosen.cross_company;
 const from=()=>{const base=taken?{}:chosen?{source:'FULL',company:chosen.company,location_code:chosen.location_code,confirm_cross_company:crossPick,...(isBig?{sheet_size:chosen.sheet_size}:{})}:leftName?{source:'LEFTOVER',leftover:leftName}:null;
  return base&&outOfOrder?{...base,out_of_order:true}:base};
 const fromLabel=taken?'the sheet already taken':chosen?(isBig?`a ${chosen.sheet_size} sheet from rack ${chosen.location_code}`:`rack ${chosen.location_code}`):leftName?`leftover ${leftName}`:'';
 const cutDone=()=>{const f=first,body=from();if(!f||!body)return;const big=isBig?chosen!.sheet_size:undefined;let res:{cut_done:number;quantity:number;job_completed?:boolean}|null=null;
  act(async()=>{res=await api(`/jobs/programs/${f.id}/cut-done`,'POST',body);return res},`Sheet ${f.cut_done+1} of ${f.quantity} cut, from ${fromLabel}. Stock updated.${crossPick?` Recorded as ${f.job_company} borrowing from ${chosen!.company}; the managers have been told.`:''}`).then(ok=>{if(ok){setLastCut({id:f.id,label:`${f.job_name} · program ${f.program_no}`,bigger:big});const r=res as {cut_done:number;quantity:number;job_completed?:boolean}|null;if(r)setMoment({cut:r.cut_done,total:r.quantity,jobDone:!!r.job_completed})}})};
 const ruined=()=>{const body=from();if(!first||!body)return;const photo=scrapPhoto;let note='';
  act(async()=>{const r=await api(`/jobs/programs/${first.id}/cut-done`,'POST',{...body,ruined:true,reason:scrapReason.trim()});setScrapOpen(false);setScrapReason('');setScrapPhoto(null);
   if(photo&&r.ruined_id)note=await uploadPhoto(r.ruined_id,photo).then(()=>' Photo saved.',e=>` The photo was not saved: ${(e as Error).message}`);
   setMoment({cut:r.cut_done,total:r.quantity,ruined:true});return r},'').then(ok=>{if(ok)setMsg(`Ruined sheet taken off stock (from ${fromLabel}). It does not count as cut, so cut a replacement.${note}`)})};
 const report=()=>{if(!first)return;const kind=probKind,aside=SETS_ASIDE.includes(kind);
  act(async()=>{const r=await api(`/jobs/programs/${first.id}/problem`,'POST',{kind,note:probNote.trim()});setProbOpen(false);if(aside)setChosenId('');return r},
   aside?'Sent. The office has been told, and this program is set aside. Carry on with the next job; it comes back when the office solves it.':'Sent. The office has been told.')};

 // The laser PC keyboard: 1-9 pick where the sheet came from, Enter is Cut done. Enter twice in a row cannot cut twice.
 const tiles=[...pieces.filter(l=>l.planned).map(tileKey.piece),...sheets.map(tileKey.rack),...bigger.map(tileKey.big),...pieces.filter(l=>!l.planned).map(tileKey.piece)];
 const keys=useRef({tiles,canCut:false,cut:()=>{},lastCut:0});
 keys.current.tiles=tiles;keys.current.canCut=!!first&&!busy&&!!from()&&!scrapOpen&&!probOpen&&!moment;keys.current.cut=cutDone;
 useEffect(()=>{
  const editable=(t:EventTarget|null)=>t instanceof HTMLElement&&(t.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(t.tagName));
  const onKey=(e:KeyboardEvent)=>{const k=keys.current;
   if(e.ctrlKey||e.metaKey||e.altKey||editable(e.target))return;
   if(e.key==='Escape'){setScrapOpen(false);setProbOpen(false);return}
   if(e.key==='Enter'){
    if(e.repeat)return;
    // Enter on any other button presses that button. On a source tile that is not picked yet it picks it (the
    // browser's own click); only the picked tile, or no button at all, means Cut done.
    const b=e.target instanceof HTMLButtonElement?e.target:null;
    if(b&&!(b.classList.contains('srcTile')&&b.getAttribute('aria-pressed')==='true'))return;
    if(k.canCut&&performance.now()-k.lastCut>1500){e.preventDefault();k.lastCut=performance.now();k.cut()}return}
   if(/^[1-9]$/.test(e.key)){const t=k.tiles[Number(e.key)-1];if(t){setPick(t);setTyped('')}}};
  window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[]);
 const tile=(k:string,cls:string,body:ReactNode)=><button type="button" key={k} aria-pressed={pick===k} className={'srcTile'+(pick===k?' on':'')+cls} onClick={()=>{setPick(k);setTyped('')}}>{tiles.indexOf(k)<9&&<kbd className="srcKey" aria-hidden="true">{tiles.indexOf(k)+1}</kbd>}{body}</button>;
 const rest=items.filter(x=>x.id!==first?.id);
 return <div>
  {moment&&<CutMoment {...moment} onDone={()=>setMoment(null)}/>}
  {/* The menu already shows who is signed in and has Switch employee; here only the queue counts. */}
  <section className="panel queueStrip" aria-label="Queue at a glance"><span><Chip p="Urgent"/> <b>{counts.urgent}</b></span><span><span className="statusChip">Cutting</span> <b>{counts.in_progress}</b></span><span><span className="statusChip waiting">Waiting</span> <b>{counts.pending}</b></span>{counts.on_hold>0&&<span><span className="statusChip heldChip">Set aside</span> <b>{counts.on_hold}</b></span>}</section>
  {err&&<p className="error">{err}</p>}{msg&&<p className="positive" style={{fontSize:18}}>{msg}</p>}
  {ready&&!first&&<section className="panel"><h2>Nothing to cut right now</h2><p>{items.length?'Every waiting program is set aside with a problem. The office has been told; they come back here when it is solved.':'The queue is empty. New jobs appear here as soon as the Programmer adds them.'}</p></section>}
  {first&&<section className="panel cutCard" aria-label={outOfOrder?'Chosen by you':'Cut this first'}>
   <div className="cutHead">{outOfOrder?<span className="statusChip cutChosen">CHOSEN BY YOU</span>:<span className="statusChip cutFirst">CUT THIS FIRST</span>}<Chip p={first.priority}/><span className={'statusChip'+(first.status==='pending'?' waiting':'')}>{STATUS_LABEL[first.status]}</span>{first.dispatch_date&&<span className="cutDispatch">Dispatch <b>{fmtDate(first.dispatch_date)}</b></span>}</div>
   {outOfOrder&&<div className="chosenNote">Not first in the queue{queueFirst?<> (first is <b>{queueFirst.job_name}</b> · program {queueFirst.program_no})</>:null}. The office sees that you cut this one out of order. <button type="button" onClick={()=>setChosenId('')}>Back to the first job</button></div>}
   <div className="cutGrid">
    <div className="cutJob">
     <h2 className="cutJobNo">{first.job_name} {first.job_company&&<span className="statusChip coTag">{first.job_company}</span>}</h2>
     <div className="cutLine">Program <b>{first.program_no}</b></div>
     <div className="cutLine"><b>{first.material}</b> · {Number(first.thickness_mm)} mm · {first.sheet_size}{first.sheet_dims&&<span className="cutDims"> ({first.sheet_dims} mm)</span>}</div>
     <div className="cutLine">Sheets: <b>{first.cut_done}</b> cut of <b>{first.quantity}</b></div>
     <LaserClock p={first} api={api} busy={busy} onChange={load}/>
     {first.quantity<=20&&<div className="segBar" aria-hidden="true">{Array.from({length:first.quantity},(_,i)=><span key={i} className={i<first.cut_done?'done':i===first.cut_done?'now':''}/>)}</div>}
     {first.remarks&&<p className="cutNote">Note: {first.remarks}</p>}
     {/* A problem already reported stays in sight next to the job, not under the buttons. */}
     {first.problem&&<div className="problemBox sent"><b>Problem reported: {PROBLEM_LABEL[first.problem.kind]||first.problem.kind}</b>{first.problem.note&&<div>“{first.problem.note}”</div>}<div>{first.on_hold?'Set aside. If the sheet is here now you can cut it; finishing the program closes the problem.':'The office has been told. Wait for them, or carry on if it is sorted.'}</div></div>}
    </div>
    <div className="cutAct">
     {taken?<div className="takenNote">A sheet was already taken for this program earlier. Cut it, then confirm below.</div>:
     <fieldset className="srcPick"><legend>Where is the sheet from?</legend>
      {sheets.length+pieces.length+bigger.length===0&&<p className="error">No {first.material} {Number(first.thickness_mm)} mm {first.sheet_size} sheet, bigger sheet or leftover is in stock. Report it to the office below, and cut the next job meanwhile.</p>}
      <div className="srcTiles">
       {pieces.filter(l=>l.planned).map(l=>tile(tileKey.piece(l),'',<><span>Leftover <b className="nowrap">{l.name}</b></span><small>{l.width_mm} × {l.length_mm} mm{l.section?` · section ${l.section}`:''}</small><small className="srcPlanned">Planned for this job</small></>))}
       {sheets.map(x=>tile(tileKey.rack(x),x.cross_company?' other':'',<>Full sheet · rack {x.location_code}<small>{first.sheet_size} · {x.company} · {x.available} there</small>{x.cross_company&&<small className="srcOther">Other company: becomes a loan</small>}</>))}
       {bigger.map(x=>tile(tileKey.big(x),' bigger'+(x.cross_company?' other':''),<>Bigger sheet {x.sheet_size} · rack {x.location_code}<small>{x.width_mm} × {x.length_mm} mm · {x.company} · {x.available} there</small><small className="srcBig">{sheets.length?'If the right size will not do':'The right size is out'}: keep the rest as a leftover</small>{x.cross_company&&<small className="srcOther">Other company: becomes a loan</small>}</>))}
       {pieces.filter(l=>!l.planned).map(l=>tile(tileKey.piece(l),'',<><span>Leftover <b className="nowrap">{l.name}</b></span><small>{l.width_mm} × {l.length_mm} mm{l.section?` · section ${l.section}`:''}</small></>))}
      </div>
      <FitFinder p={first} api={api} onUse={n=>{setTyped(n);setPick('T')}}/>
      <label className="srcTyped">Or type the name written on a leftover<input placeholder="FT-SS1-4" value={typed} autoCapitalize="characters" onChange={e=>{setTyped(e.target.value);setPick(e.target.value.trim()?'T':'')}}/></label>
      {!from()&&sheets.length+pieces.length+bigger.length>0&&<p className="srcHint">Tap where the sheet came from, then Cut done.</p>}
      {crossPick&&<div className="crossWarn"><b>This rack belongs to {chosen!.company}, but this job is for {first.job_company}.</b>
       <div>When you confirm, {first.job_company} borrows 1 sheet from {chosen!.company} and the managers are told. Pick a {first.job_company} rack instead if there is one.</div></div>}
     </fieldset>}
     <div className="cutActions">
      <button className="primary cutDoneBtn" disabled={busy||!from()} onClick={cutDone}>Cut done · sheet {first.cut_done+1} of {first.quantity}{isBig&&<span className="cdSub">on a {chosen!.sheet_size} sheet</span>}{crossPick&&<span className="cdSub">borrows 1 sheet from {chosen!.company}</span>}</button>
      <div className="cutSecondary">
       {!scrapOpen&&<button type="button" className="ruinBtn" disabled={busy||!from()} onClick={()=>{setScrapOpen(true);setScrapReason('');setProbOpen(false)}}>Sheet ruined</button>}
       {!first.problem&&!probOpen&&<button type="button" className="reportBtn" disabled={busy} onClick={()=>{setProbOpen(true);setProbKind('');setProbNote('');setScrapOpen(false)}}>Report a problem</button>}
      </div>
      <p className="cutHint">Stock goes down only when you press Cut done.</p>
      <p className="keyHint" aria-hidden="true"><kbd>1</kbd>–<kbd>9</kbd> pick the sheet · <kbd>Enter</kbd> Cut done · <kbd>Esc</kbd> close</p>
     </div>
     {/* Sheet missing, program wrong: tell the office from here and carry on with the next job. */}
     {probOpen&&!first.problem&&<div className="problemBox sheetPanel"><b style={{fontSize:19}}>What is the problem?</b>
      <div className="probKinds">{Object.entries(PROBLEM_LABEL).map(([k,l])=><button key={k} className={probKind===k?'picked':''} onClick={()=>setProbKind(k)}>{l}</button>)}</div>
      {probKind&&<p className="probAfter">{SETS_ASIDE.includes(probKind)?'This program is set aside and the next job comes up, so the laser does not wait.':'A machine or website problem stops everything until the office answers.'}</p>}
      <input className="bigInput" placeholder={probKind==='other'?'Say what the problem is':'Anything to add? (optional)'} value={probNote} onChange={e=>setProbNote(e.target.value)}/>
      <div className="sheetBtns">
       <button className="primary" disabled={busy||!probKind||(probKind==='other'&&probNote.trim().length<3)} onClick={report}>Send to the office</button>
       <button disabled={busy} onClick={()=>setProbOpen(false)}>Cancel</button></div></div>}
     {scrapOpen&&<div className="sheetPanel ruinPanel">
      <b style={{fontSize:19}}>The sheet is ruined and cannot be used</b>
      <p>It comes off stock ({fromLabel}), but it does <b>not</b> count as a cut sheet, so this program still needs a replacement. Say what happened.</p>
      <input className="bigInput" placeholder="e.g. head crashed, material warped, wrong program" value={scrapReason} onChange={e=>setScrapReason(e.target.value)}/>
      <label className={'photoPick'+(scrapPhoto?' has':'')}><input type="file" accept="image/*" capture="environment" onChange={e=>setScrapPhoto(e.target.files?.[0]||null)}/>{scrapPhoto?<><Camera size={16} aria-hidden="true"/> Photo added · <u>change</u></>:<><Camera size={16} aria-hidden="true"/> Add a photo (optional)</>}</label>
      <div className="sheetBtns">
       <button className="primary ruinConfirm" disabled={busy||scrapReason.trim().length<3} onClick={ruined}>Confirm: sheet ruined</button>
       <button disabled={busy} onClick={()=>setScrapOpen(false)}>Cancel</button></div></div>}
    </div>
   </div>
  </section>}
  {lastCut&&<section className="panel formPanel leftoverAfterCut"><h2>{lastCut.bigger?`Keep the rest of the ${lastCut.bigger} sheet`:'Is there a usable leftover from this cut?'}</h2><p>{lastCut.label}. Enter its size, then write the name it gets on the piece with a marker.{lastCut.bigger?'':' Too small to keep? Skip this.'}</p>
   <RegisterLeftover key={lastCut.id} api={api} cat={null} sections={sections} defaults={{from_program_id:lastCut.id}} onDone={n=>setMsg(`Named ${n}. Write it on the piece. You can name another one if there is more than one.`)}/>
   <button style={{marginTop:10}} onClick={()=>setLastCut(null)}>{lastCut.bigger?'Done':'No leftover, close'}</button></section>}
  {rest.length>0&&<section className="panel"><h2>Next in the queue</h2><p className="invNote">Sheet missing or damaged for the job above? Choose another one with <b>Cut this now</b>.</p><div className="scroll"><table><thead><tr><th>#</th><th>Dispatch</th><th>Job</th><th>Program</th><th>Material</th><th>Sheets</th><th>Priority</th><th aria-label="Actions"></th></tr></thead><tbody>
   {rest.map(p=><m.tr layout="position" initial={false} transition={{layout:{type:'spring',stiffness:420,damping:38}}} key={p.id} className={p.on_hold?'heldRow':undefined}><td><b>{p.position}</b></td><td>{fmtDate(p.dispatch_date)}</td><td><b>{p.job_name}</b>{p.on_hold&&p.problem&&<div><span className="statusChip heldChip">Set aside</span> <small>{PROBLEM_LABEL[p.problem.kind]||p.problem.kind}</small></div>}</td><td>{p.program_no}</td><td>{p.material} · {p.thickness_mm} mm · {p.sheet_size}{p.sheet_source!=='LEFTOVER'&&p.in_stock===0&&<div><small className="srcOther">None in stock</small></div>}</td><td>{p.cut_done} of {p.quantity}</td><td><Chip p={p.priority}/></td>
    <td><button type="button" className="subtleAction" disabled={busy} onClick={()=>{setChosenId(p.id===queueFirst?.id?'':p.id);setMsg('');setErr('');window.scrollTo({top:0,behavior:'smooth'})}}>{p.id===queueFirst?.id?'Back to this':'Cut this now'}</button></td></m.tr>)}
  </tbody></table></div></section>}
 </div>
}
