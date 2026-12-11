import{useEffect,useState}from'react';
import Tabs from './dashboard/Tabs';
import{openFile}from'./files';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Point={label:string;cut:number;received:number;opening:number;scrapped:number};
type Rep={label:string;from:string;to:string;series:Point[];totals:{cut:number;received:number;opening:number;scrapped:number};
 byMaterial:{company:string;material:string;thickness_mm:string;sheet_size:string;cut:number;received:number;opening:number;scrapped:number}[];
 topJobs:{job_number:string;sheets:number}[];scrapJobs:{job_number:string|null;sheets:number;last_reason:string|null}[];
 leftovers:{registered:number;used:number;scrapped:number;in_stock:number};loans:{lent:number;owed_now:number};laserTime?:{job_number:string;seconds:number;planned_minutes:number|null;sheets:number;finished:boolean}[]};
const PERIODS=[['day','Day'],['month','Month'],['3m','3 months'],['6m','6 months'],['year','Year']] as const;
type Period=typeof PERIODS[number][0];
const CUT='#008B50',IN='#3B6EA8',OPEN='#9DB7D6';
// "1 Dec 2026" style, so nobody has to read 2026-12-01
const nice=(iso:string)=>new Date(iso+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});

// Bars on a light grid. Up to two stacked parts per bar (deliveries and opening stock).
function Bars({title,note,data,parts}:{title:string;note?:string;data:{l:string;v:number[]}[];parts:{name:string;color:string}[]}){
 const total=(d:{v:number[]})=>d.v.reduce((a,b)=>a+b,0),max=Math.max(1,...data.map(total)),sum=data.reduce((a,d)=>a+total(d),0);
 const W=460,H=150,bw=W/Math.max(1,data.length),every=Math.ceil(data.length/8),step=Math.max(1,Math.ceil(max/4)),top=step*Math.ceil(max/step);
 return<div className="repChart"><div className="repChartHead"><h3>{title}</h3>{parts.length>1&&<div className="repLegend">{parts.map(p=><span key={p.name}><i style={{background:p.color}}/>{p.name}</span>)}</div>}</div>
  {note&&<small className="repNote">{note}</small>}
  {sum===0?<p className="repEmpty">Nothing in this period.</p>:
  <svg viewBox={`-28 -6 ${W+34} ${H+26}`} role="img" aria-label={title}>
   {Array.from({length:Math.floor(top/step)+1},(_,i)=>i*step).map(v=>{const y=H-v/top*H;return<g key={v}><line x1="0" x2={W} y1={y} y2={y} stroke={v?'#EEF2EF':'#C9D3CD'}/><text x="-8" y={y+3} fontSize="11" textAnchor="end" fill="#7A857F">{v}</text></g>})}
   {data.map((d,i)=>{let y=H;const t=total(d);return<g key={i}>{d.v.map((v,k)=>{const h=v/top*H;y-=h;return v>0&&<rect key={k} className="wkBar" style={{animationDelay:`${Math.min(.6,.1+i*.02)}s`}} x={i*bw+bw*.18} y={y} width={Math.max(2,bw*.64)} height={h} rx={k===d.v.length-1||d.v.slice(k+1).every(x=>!x)?3:0} fill={parts[k].color}><title>{d.l}: {parts.length>1?`${parts[k].name} ${v}`:v}</title></rect>})}
    {t>0&&data.length<=16&&<text x={i*bw+bw/2} y={H-t/top*H-5} fontSize="11" fontWeight="600" textAnchor="middle" fill="#1F2A24">{t}</text>}
    {i%every===0&&<text x={i*bw+bw/2} y={H+16} fontSize="11" textAnchor="middle" fill="#7A857F">{d.l}</text>}</g>})}
  </svg>}</div>}

export default function ReportsPage({api,can,tick=0}:{api:Api;tick?:number;can:(p:string)=>boolean}){
 const full=can('reports.view'),[period,setPeriod]=useState<Period>(full?'month':'day'),[date,setDate]=useState(new Date().toLocaleDateString('en-CA')),[rep,setRep]=useState<Rep|null>(null),[err,setErr]=useState('');
 useEffect(()=>{setErr('');api(`/reports?period=${period}&date=${date}`).then(setRep).catch(e=>{setRep(null);setErr((e as Error).message)})},[api,period,date,tick]);
 const qs=`period=${period}&date=${date}`,[dlMsg,setDlMsg]=useState(''),[dlBusy,setDlBusy]=useState(false);
 const dl=(url:string,name:string)=>()=>{if(dlBusy)return;setDlBusy(true);setDlMsg('');setErr('');openFile(url,name).then(setDlMsg).catch(e=>setErr((e as Error).message)).finally(()=>setDlBusy(false))};
 const mins=(s:number)=>Math.round(s/6)/10;
 const cards:[string,number,string?][]=rep?[['Sheets cut',rep.totals.cut],['Sheets ruined',rep.totals.scrapped,rep.totals.scrapped?'warn':undefined],['Scrap rate %',rep.totals.cut+rep.totals.scrapped?Math.round(rep.totals.scrapped/(rep.totals.cut+rep.totals.scrapped)*1000)/10:0],['Received',rep.totals.received],
  ...(rep.totals.opening?[['Opening stock',rep.totals.opening] as [string,number]]:[]),['Leftovers named',rep.leftovers.registered],['Leftovers used',rep.leftovers.used],['Owed between companies',rep.loans.owed_now,rep.loans.owed_now?'warn':undefined]]:[];
 return<section className="panel reportsPanel">
  <div className="repTop"><h2>Reports</h2>
   <div className="repDownloads"><button type="button" disabled={dlBusy} onClick={dl(`/api/reports/export.xlsx?${qs}`,`usage-${period}-${date}.xlsx`)}>Excel</button><button type="button" disabled={dlBusy} onClick={dl(`/api/reports/export.pdf?${qs}`,`usage-${period}-${date}.pdf`)}>PDF</button><button type="button" disabled={dlBusy} onClick={dl('/api/reports/inventory.xlsx',`inventory-${date}.xlsx`)}>Inventory list (Excel)</button></div></div>
  <div className="repControls"><Tabs label="Period" value={period} onChange={setPeriod} options={PERIODS.filter(([k])=>full||k==='day')}/>
   <label className="repDate">{period==='day'||period==='month'?'Date':'Up to'}<input type="date" value={date} onChange={e=>e.target.value&&setDate(e.target.value)}/></label></div>
  {dlMsg&&<p className="positive">{dlMsg}</p>}{err&&<p className="error">{err}</p>}
  {rep&&<><p className="repRange"><b>{rep.label}</b>{rep.from===rep.to?nice(rep.from):`${nice(rep.from)} to ${nice(rep.to)}`}</p>
   <div className="kpis">{cards.map(([k,v,tone])=><div className={'kpi'+(tone?' '+tone:'')} key={k}><small>{k}</small><b>{v}</b></div>)}</div>
   <div className="repCharts">
    <Bars title="Sheets cut" data={rep.series.map(s=>({l:s.label,v:[s.cut]}))} parts={[{name:'Cut',color:CUT}]}/>
    <Bars title="Sheets in" data={rep.series.map(s=>({l:s.label,v:[s.received,s.opening]}))} parts={[{name:'Deliveries',color:IN},{name:'Opening stock',color:OPEN}]}/>
   </div>
   <h3>By material</h3><div className="scroll"><table><thead><tr><th>Company</th><th>Material</th><th>Size</th><th className="num">Cut</th><th className="num">Ruined</th><th className="num">Received</th><th className="num">Opening stock</th></tr></thead>
    <tbody>{rep.byMaterial.map((m,i)=><tr key={i}><td>{m.company}</td><td><b>{m.material}</b> {m.thickness_mm} mm</td><td>{m.sheet_size}</td><td className="num">{m.cut}</td><td className="num">{m.scrapped||'–'}</td><td className="num">{m.received||'–'}</td><td className="num">{m.opening||'–'}</td></tr>)}</tbody></table>
    {!rep.byMaterial.length&&<p className="repEmpty">No stock movements in this period.</p>}</div>
   <div className="repLists">
    {rep.topJobs.length>0&&<div><h3>Top jobs by sheets cut</h3><div className="scroll"><table><thead><tr><th>Job</th><th className="num">Sheets</th></tr></thead><tbody>{rep.topJobs.map(j=><tr key={j.job_number}><td>{j.job_number}</td><td className="num">{j.sheets}</td></tr>)}</tbody></table></div></div>}
    {rep.scrapJobs?.length>0&&<div><h3>Ruined sheets</h3><div className="scroll"><table><thead><tr><th>Job</th><th className="num">Sheets</th><th>Last reason</th></tr></thead><tbody>{rep.scrapJobs.map((j,i)=><tr key={i}><td>{j.job_number||'(no job)'}</td><td className="num">{j.sheets}</td><td>{j.last_reason||'–'}</td></tr>)}</tbody></table></div></div>}
   </div>
   {(rep.laserTime||[]).length>0&&<><h3>Laser time</h3><p className="repNote">Measured from Start to Cut done at the laser, against the Lantek time typed in with the job.</p>
    <div className="scroll"><table><thead><tr><th>Job</th><th className="num">Sheets</th><th className="num">Measured</th><th className="num">Planned</th><th className="num">Difference</th></tr></thead>
    <tbody>{rep.laserTime!.map(j=>{const m=mins(j.seconds),d=j.planned_minutes!=null&&j.seconds>0?Math.round((m-j.planned_minutes)*10)/10:null;
     return<tr key={j.job_number}><td>{j.job_number}{!j.finished&&<small> · still cutting</small>}</td><td className="num">{j.sheets}</td><td className="num">{j.seconds?`${m} min`:'–'}</td><td className="num">{j.planned_minutes!=null?`${j.planned_minutes} min`:'–'}</td>
      <td className={'num'+(d!=null&&d>0?' lateText':'')}>{d==null?'–':`${d>0?'+':''}${d} min`}</td></tr>})}</tbody></table></div></>}
   </>}</section>}
