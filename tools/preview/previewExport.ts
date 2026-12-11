// Preview builds only: there is no server, so the report files are made here in the browser,
// with the same sheets and pages as backend/src/reports.js, and handed to the viewer.
// In a Claude artifact the file goes through the `downloads` capability (the page's own
// downloads are blocked there); opened as a plain file it is an ordinary browser download.
import{mockCall}from'./mockApi';
type Cell=string|number;
type Sheet={name:string;cols:[string,number][];rows:Cell[][];title?:boolean};

// ---- a minimal .xlsx: Office Open XML parts in a zip with no compression
const enc=new TextEncoder();
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=(b:Uint8Array)=>{let c=0xFFFFFFFF;for(const x of b)c=CRC[(c^x)&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0};
function zip(files:[string,string][]):Uint8Array{
 const parts:Uint8Array[]=[],dir:Uint8Array[]=[];let off=0;
 for(const[name,text]of files){const n=enc.encode(name),d=enc.encode(text),c=crc32(d);
  const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint32(14,c,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,n.length,true);
  parts.push(new Uint8Array(h.buffer),n,d);
  const e=new DataView(new ArrayBuffer(46));e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint32(16,c,true);e.setUint32(20,d.length,true);e.setUint32(24,d.length,true);e.setUint16(28,n.length,true);e.setUint32(42,off,true);
  dir.push(new Uint8Array(e.buffer),n);off+=30+n.length+d.length}
 const size=dir.reduce((a,b)=>a+b.length,0),end=new DataView(new ArrayBuffer(22));
 end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,size,true);end.setUint32(16,off,true);
 const all=[...parts,...dir,new Uint8Array(end.buffer)],out=new Uint8Array(all.reduce((a,b)=>a+b.length,0));let p=0;for(const b of all){out.set(b,p);p+=b.length}return out}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// A text cell that starts with = + - @ would run as a formula in Excel (same rule as the server)
const safe=(v:string)=>/^[=+\-@\t\r]/.test(v)?"'"+v:v;
const colName=(i:number)=>{let s='';i++;while(i){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
export function xlsx(sheets:Sheet[]):Uint8Array{
 const sheetXml=(s:Sheet)=>{const head=s.title?[]:[s.cols.map(c=>c[0])],rows=[...head,...s.rows];
  const xml=rows.map((r,ri)=>`<row r="${ri+1}">${r.map((v,ci)=>{const ref=colName(ci)+(ri+1),st=(!s.title&&ri===0)||(s.title&&ri===0)?' s="1"':'';
   return typeof v==='number'&&Number.isFinite(v)?`<c r="${ref}"${st}><v>${v}</v></c>`:`<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(safe(String(v??'')))}</t></is></c>`}).join('')}</row>`).join('');
  const pane=s.title?'':'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
  return`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${s.cols.map((c,i)=>`<col min="${i+1}" max="${i+1}" width="${c[1]}" customWidth="1"/>`).join('')}</cols><sheetData>${xml}</sheetData></worksheet>`};
 const files:[string,string][]=[
  ['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
  ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${esc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
  // style 1: bold white text on the company green, like the server's header row
  ['xl/styles.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF007A46"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`],
  ...sheets.map((s,i)=>[`xl/worksheets/sheet${i+1}.xml`,sheetXml(s)] as [string,string])];
 return zip(files)}

// ---- a minimal PDF: A4, Helvetica, drawn bars (same pages as the server's report)
export function pdf(draw:(p:Pdf)=>void,w=595,h=842,footer=true):Uint8Array{const p=new Pdf(w,h,footer);draw(p);return p.bytes()}
class Pdf{
 pages:string[][]=[[]];y=800;
 constructor(public w=595,public h=842,public footer=true){this.y=h-42}
 get cur(){return this.pages[this.pages.length-1]}
 newPage(){this.pages.push([]);this.y=this.h-42}
 box(x:number,y:number,w:number,h:number){this.cur.push(`0 0 0 RG 1 w ${x} ${y} ${w} ${h} re S`)}
 need(h:number){if(this.y-h<50)this.newPage()}
 // WinAnsi text: keep Latin-1 (× and · are in it), replace anything else
 static t(s:string){return s.replace(/[–—]/g,'-').replace(/[^\x20-\x7e\xa0-\xff]/g,'?').replace(/[\\()]/g,m=>'\\'+m)}
 rgb(hex:string){const n=parseInt(hex.slice(1),16);return`${(n>>16&255)/255} ${(n>>8&255)/255} ${(n&255)/255}`}
 text(s:string,x:number,y:number,size=10,color='#000000',bold=false){this.cur.push(`BT ${this.rgb(color)} rg /${bold?'F2':'F1'} ${size} Tf ${x} ${y} Td (${Pdf.t(s)}) Tj ET`)}
 line(s:string,size=10,color='#000000',bold=false,gap=4){this.need(size+gap);this.y-=size+gap;this.text(s,40,this.y,size,color,bold)}
 rect(x:number,y:number,w:number,h:number,color:string){this.cur.push(`${this.rgb(color)} rg ${x} ${y} ${w} ${h} re f`)}
 bars(title:string,data:{l:string;v:number}[],color:string){const W=500,H=120,x0=40;this.need(H+50);this.line(title,12,'#007A46',true,10);
  const base=this.y-H-8,max=Math.max(1,...data.map(d=>d.v)),slot=W/Math.max(1,data.length),bw=Math.min(36,slot-2);
  this.rect(x0,base,W,0.6,'#BBBBBB');const every=Math.ceil(data.length/16);
  data.forEach((d,i)=>{const h=d.v/max*(H-14),bx=x0+i*slot+1;if(h>0)this.rect(bx,base,bw,h,color);
   if(i%every===0)this.text(d.l.slice(0,10),bx,base-10,6.5,'#444444');if(d.v>0&&data.length<=31)this.text(String(d.v),bx+bw/2-3,base+h+3,7)});
  this.y=base-22}
 bytes():Uint8Array{const objs:string[]=[];const add=(s:string)=>{objs.push(s);return objs.length};
  const f1=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),f2=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pagesId=objs.length+1+this.pages.length*2;const kids:number[]=[];
  this.pages.forEach((ops,i)=>{const s=ops.join('\n')+(this.footer?`\nBT 0.48 0.52 0.5 rg /F1 8 Tf 40 24 Td (Fastrack Inventory - page ${i+1} / ${this.pages.length}) Tj ET`:'');
   const c=add(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.w} ${this.h}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`))});
  add(`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`);const cat=add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out='%PDF-1.4\n';const offs:number[]=[];objs.forEach((o,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`});
  const x=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offs.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root ${cat} 0 R >>\nstartxref\n${x}\n%%EOF`;
  const b=new Uint8Array(out.length);for(let i=0;i<out.length;i++)b[i]=out.charCodeAt(i)&255;return b}}

// ---- the three files the Reports page offers
async function reportFile(kind:'xlsx'|'pdf',period:string,date:string):Promise<[string,Uint8Array]>{
 const r=await mockCall(`/reports?period=${period}&date=${date}`),tz='this device';
 if(kind==='xlsx')return[`usage-${period}-${date}.xlsx`,xlsx([
  {name:'Summary',title:true,cols:[['',30],['',16]],rows:[[`Sheet usage report: ${r.label}`],[`From ${r.from} to ${r.to}`],[],['Sheets cut',r.totals.cut],['Sheets ruined',r.totals.scrapped],['Sheets received (deliveries)',r.totals.received],['Opening stock entered',r.totals.opening],[],['Leftovers registered',r.leftovers.registered],['Leftovers used',r.leftovers.used],['Leftovers scrapped',r.leftovers.scrapped],['Leftovers in stock now',r.leftovers.in_stock],[],['Loans approved in period',r.loans.lent],['Sheets owed between companies now',r.loans.owed_now]]},
  {name:'Over time',cols:[['Period',16],['Cut',10],['Ruined',10],['Received',10],['Opening stock',14]],rows:r.series.map((x:any)=>[x.label,x.cut,x.scrapped,x.received,x.opening])},
  {name:'By material',cols:[['Company',14],['Material',12],['Thickness mm',14],['Size',10],['Cut',10],['Ruined',10],['Received',10],['Opening stock',14]],rows:r.byMaterial.map((x:any)=>[x.company,x.material,Number(x.thickness_mm),x.sheet_size,x.cut,x.scrapped,x.received,x.opening])},
  {name:'Ruined sheets',cols:[['Job',22],['Sheets ruined',14],['Last reason',40]],rows:(r.scrapJobs||[]).map((x:any)=>[x.job_number||'(no job)',x.sheets,x.last_reason||''])},
  {name:'Laser time',cols:[['Job',22],['Sheets cut',11],['Measured min',14],['Planned min',13],['Difference min',15],['Finished',10]],rows:(r.laserTime||[]).map((x:any)=>{const m=Math.round(x.seconds/6)/10;return[x.job_number,x.sheets,m,x.planned_minutes??'',x.planned_minutes!=null&&x.seconds>0?Math.round((m-x.planned_minutes)*10)/10:'',x.finished?'Yes':'No']})},
  {name:'Top jobs',cols:[['Job',22],['Sheets cut',12]],rows:r.topJobs.map((x:any)=>[x.job_number,x.sheets])}])];
 return[`usage-${period}-${date}.pdf`,pdf(p=>{
  p.line('Fastrack Inventory: sheet usage report',18,'#007A46',true);p.line(`${r.label} · ${r.from} to ${r.to} · ${tz}`,11,'#444444',false,8);p.y-=6;
  for(const[k,v]of[['Sheets cut',r.totals.cut],['Sheets ruined',r.totals.scrapped],['Sheets received (deliveries)',r.totals.received],['Opening stock entered',r.totals.opening],['Leftovers registered / used',`${r.leftovers.registered} / ${r.leftovers.used}`],['Sheets owed between companies now',r.loans.owed_now]])p.line(`${k}: ${v}`,11);
  p.y-=8;p.bars('Sheets cut over time',r.series.map((x:any)=>({l:x.label,v:x.cut})),'#008B50');
  p.bars('Sheets in over time (deliveries and opening stock)',r.series.map((x:any)=>({l:x.label,v:x.received+x.opening})),'#3B6EA8');
  if(r.topJobs.length)p.bars('Top jobs by sheets cut',r.topJobs.map((x:any)=>({l:String(x.job_number),v:x.sheets})),'#5B6B65');
  p.newPage();p.line('By material',14,'#007A46',true,6);
  for(const x of r.byMaterial)p.line(`${x.company}  ${x.material} ${x.thickness_mm} mm ${x.sheet_size}   cut ${x.cut} · ruined ${x.scrapped} · received ${x.received} · opening ${x.opening}`,9);
  if(!r.byMaterial.length)p.line('No movements in this period.',9);
  if((r.scrapJobs||[]).length){p.y-=10;p.line('Ruined sheets',14,'#007A46',true,6);for(const x of r.scrapJobs)p.line(`${x.job_number||'(no job)'}   ${x.sheets} sheet(s)   ${x.last_reason?'last reason: '+x.last_reason:''}`,9)}
  if((r.laserTime||[]).length){p.y-=10;p.line('Laser time (minutes)',14,'#007A46',true,6);for(const x of r.laserTime){const m=Math.round(x.seconds/6)/10;p.line(`${x.job_number}   ${x.sheets} sheet(s)   measured ${x.seconds?m:'-'}   planned ${x.planned_minutes??'-'}${x.planned_minutes!=null&&x.seconds?`   difference ${m-x.planned_minutes>0?'+':''}${Math.round((m-x.planned_minutes)*10)/10}`:''}`,9)}}})]}
async function inventoryFile():Promise<[string,Uint8Array]>{
 const st=(await mockCall('/stock')).items.filter((x:any)=>x.available>0),lo=(await mockCall('/leftovers')).items;
 const d=new Date().toLocaleDateString('en-CA');
 return[`inventory-${d}.xlsx`,xlsx([
  {name:'Full sheets',cols:[['Company',14],['Material',12],['Thickness mm',14],['Size',10],['Rack',10],['Available',11]],rows:st.map((x:any)=>[x.company,x.material,Number(x.thickness_mm),x.sheet_size,x.location_code,x.available])},
  {name:'Leftovers',cols:[['Name',14],['Material',12],['Thickness mm',14],['Width mm',11],['Length mm',11],['Section',10],['Status',12]],rows:lo.map((x:any)=>[x.name,x.material,Number(x.thickness_mm),x.width_mm,x.length_mm,x.section||'',x.status])}])]}

// What to order: one sheet per company, like backend reorderXlsx.
export async function reorderFile():Promise<[string,Uint8Array]>{
 const items=(await mockCall('/reports/reorder')).items,d=new Date().toLocaleDateString('en-CA'),cos=[...new Set(items.map((x:any)=>x.company))] as string[];
 return[`reorder-${d}.xlsx`,xlsx((cos.length?cos:['Reorder']).map(co=>{const rows=items.filter((x:any)=>x.company===co);
  return{name:co,cols:[['Material',12],['Thickness mm',14],['Size',10],['Sheets to order',16],['In stock',10],['Queue needs',13],['Low at',9]] as [string,number][],
   rows:rows.length?[...rows.map((x:any)=>[x.material,Number(x.thickness_mm),x.sheet_size,x.order,x.available,x.need,x.min_qty]),['Total','','',rows.reduce((a:number,x:any)=>a+x.order,0)]]:[['Nothing to order: no line is low.']]}}))]}
// Leftover labels: 100 x 50 mm, one page per piece, like backend labelsPdf.
export async function labelsFile(ids:string[]):Promise<[string,Uint8Array]>{
 const all=(await mockCall('/leftovers')).items,items=ids.map(id=>all.find((x:any)=>x.id===id)).filter(Boolean);if(!items.length)throw new Error('Leftover not found');
 const MM=72/25.4,W=100*MM,H=50*MM;
 return[items.length===1?`${items[0].name}.pdf`:`leftover-labels-${items.length}.pdf`,pdf(p=>{items.forEach((x:any,i:number)=>{if(i)p.newPage();p.box(2*MM,2*MM,W-4*MM,H-4*MM);
  p.text(x.name,5*MM,H-16*MM,x.name.length>11?26:32,'#000000',true);p.text(`${x.material}  ${Number(x.thickness_mm)} mm`,5*MM,H-26*MM,14,'#000000',true);
  p.text(`${x.width_mm} x ${x.length_mm} mm`,5*MM,H-33*MM,13);p.text(`${x.section?'Section '+x.section+'  ·  ':''}${new Date(x.created_at||Date.now()).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}  ·  Fastrack`,5*MM,H-44*MM,9,'#333333')})},W,H,false)]}

/** Offer a made file. Resolves with a line to show; throws with a line to show. */
export async function saveFile(name:string,data:Uint8Array):Promise<string>{
 const c=(window as any).claude;
 if(c?.use){const dl=await c.use('downloads').catch(()=>null);
  if(dl){try{await dl.save({filename:name,data});return `${name} saved.`}
   catch(e:any){if(e?.code==='declined')return 'Download cancelled.';if(e?.code==='rate_limited')throw new Error('A download is already waiting for your answer. Try again in a moment.');
    if(e?.code==='host_unavailable')throw new Error('This app cannot save files. Open the page in a browser or on a computer to download it.');throw new Error(`Could not download ${name} here (${e?.code||'unavailable'}).`)}}}
 const url=URL.createObjectURL(new Blob([data as BlobPart]));const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);return `${name} downloaded.`}
export async function previewDownload(kind:'xlsx'|'pdf'|'inventory',period:string,date:string):Promise<string>{
 const[name,data]=kind==='inventory'?await inventoryFile():await reportFile(kind,period,date);return saveFile(name,data)}
