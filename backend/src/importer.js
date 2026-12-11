import express from 'express';
import ExcelJS from 'exceljs';
import {can} from './permissions.js';
const MAX_ROWS=2000;
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const text=v=>{if(v==null)return'';if(typeof v==='object'){if(v.richText)return v.richText.map(x=>x.text).join('').trim();if('result'in v)return text(v.result);if('text'in v)return String(v.text).trim();return''}return String(v).trim()};
const HEAD={company:['company'],material:['material'],thickness_mm:['thickness','thickness (mm)','thickness mm','thickness_mm'],sheet_size:['size','sheet size','sheet_size'],location_code:['rack','location','shelf','rack/shelf'],quantity:['quantity','qty','sheets'],note:['note','remarks','remark','reference']};
// Checks every row against the live catalog. Returns rows with an errors[] list each.
export async function validateRows(pool,rows){
 const[c,m,t,s,l]=await Promise.all([pool.query('SELECT code FROM companies'),pool.query('SELECT code FROM catalog_materials WHERE active'),pool.query('SELECT trim_scale(mm)::text AS mm FROM catalog_thicknesses WHERE active'),pool.query('SELECT code FROM catalog_sizes WHERE active'),pool.query("SELECT code FROM locations WHERE kind='FULL' AND active")]);
 const companies=new Set(c.rows.map(x=>x.code)),mats=new Set(m.rows.map(x=>x.code)),thick=new Set(t.rows.map(x=>Number(x.mm))),sizes=new Set(s.rows.map(x=>x.code)),locs=new Set(l.rows.map(x=>x.code));
 return rows.map((r,i)=>{const e=[];const company=text(r.company).toUpperCase(),material=text(r.material).toUpperCase().replace(/\s+/g,' '),size=text(r.sheet_size).toLowerCase().replace(/\s+/g,'').replace('×','x'),loc=text(r.location_code).toUpperCase(),th=Number(text(r.thickness_mm)),q=Number(text(r.quantity)),note=text(r.note).slice(0,200);
  if(!companies.has(company))e.push('Company must be FASTRACK or PROMED');if(!mats.has(material))e.push('Unknown material "'+text(r.material)+'"');if(!thick.has(th))e.push('Unknown thickness "'+text(r.thickness_mm)+'"');if(!sizes.has(size))e.push('Unknown size "'+text(r.sheet_size)+'"');if(!locs.has(loc))e.push('Unknown rack/shelf "'+text(r.location_code)+'"');if(!Number.isInteger(q)||q<1||q>100000)e.push('Quantity must be a whole number of 1 or more');
  return{row:r.row??i+1,company,material,thickness_mm:Number.isFinite(th)?th:null,sheet_size:size,location_code:loc,quantity:Number.isFinite(q)?q:null,note,errors:e}});
}
async function template(pool){
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Stock'),ls=wb.addWorksheet('Lists');
 const[m,t,s,l]=await Promise.all([pool.query('SELECT code FROM catalog_materials WHERE active ORDER BY sort_order,code'),pool.query('SELECT trim_scale(mm)::text AS mm FROM catalog_thicknesses WHERE active ORDER BY mm'),pool.query('SELECT code FROM catalog_sizes WHERE active ORDER BY width_mm,length_mm'),pool.query("SELECT code FROM locations WHERE kind='FULL' AND active ORDER BY rack,shelf")]);
 ws.columns=[{header:'Company',width:14},{header:'Material',width:18},{header:'Thickness (mm)',width:16},{header:'Size',width:10},{header:'Rack',width:10},{header:'Quantity',width:10},{header:'Note',width:30}];
 ws.getRow(1).font={bold:true};ws.views=[{state:'frozen',ySplit:1}];
 ws.addRow(['FASTRACK',m.rows[0]?.code||'SS304',Number(t.rows[0]?.mm||1.2),s.rows[0]?.code||'4x8',l.rows[0]?.code||'A0',10,'Example row: delete it and fill your own']).font={italic:true,color:{argb:'FF888888'}};
 const lists=[['Company',['FASTRACK','PROMED']],['Material',m.rows.map(x=>x.code)],['Thickness',t.rows.map(x=>Number(x.mm))],['Size',s.rows.map(x=>x.code)],['Rack',l.rows.map(x=>x.code)]];
 lists.forEach(([h,v],i)=>{ls.getCell(1,i+1).value=h;ls.getCell(1,i+1).font={bold:true};v.forEach((x,j)=>ls.getCell(j+2,i+1).value=x);ls.getColumn(i+1).width=16});
 const col=n=>String.fromCharCode(65+n);
 for(let r=2;r<=500;r++)[0,1,2,3,4].forEach(c=>{ws.getCell(r,c+1).dataValidation={type:'list',allowBlank:true,formulae:[`Lists!$${col(c)}$2:$${col(c)}$${Math.max(2,lists[c][1].length+1)}`]}});
 return wb.xlsx.writeBuffer();
}
export function importRouter({pool,auth,requirePerm,transaction,audit}){
 const r=express.Router();r.use(auth,requirePerm('stock.receive'));
 r.get('/template',async(req,res,next)=>{try{const buf=await template(pool);res.set({'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="fastrack-stock-template.xlsx"'}).send(Buffer.from(buf))}catch(e){next(e)}});
 r.post('/preview',express.raw({type:()=>true,limit:'5mb'}),async(req,res,next)=>{try{
  if(!Buffer.isBuffer(req.body)||!req.body.length)fail(400,'Choose an Excel (.xlsx) file');
  const wb=new ExcelJS.Workbook();try{await wb.xlsx.load(req.body)}catch{fail(400,'That file is not a valid .xlsx workbook')}
  const ws=wb.getWorksheet('Stock')||wb.worksheets[0];if(!ws)fail(400,'The workbook has no sheet');
  const map={};ws.getRow(1).eachCell((cell,n)=>{const h=text(cell.value).toLowerCase();for(const[k,names]of Object.entries(HEAD))if(names.includes(h))map[k]=n});
  const missing=['company','material','thickness_mm','sheet_size','location_code','quantity'].filter(k=>!map[k]);if(missing.length)fail(400,'Missing column(s): '+missing.join(', ')+'. Download the template to see the layout.');
  const rows=[];for(let i=2;i<=ws.rowCount;i++){const row=ws.getRow(i);const o={row:i};let any=false;for(const k of Object.keys(HEAD)){const v=map[k]?row.getCell(map[k]).value:null;o[k]=v;if(text(v))any=true}
   if(!any)continue;if(text(o.note).startsWith('Example row'))continue;rows.push(o);if(rows.length>MAX_ROWS)fail(400,'Too many rows (limit '+MAX_ROWS+')')}
  if(!rows.length)fail(400,'No stock rows found');
  const out=await validateRows(pool,rows);res.json({rows:out,valid:out.filter(x=>!x.errors.length).length,invalid:out.filter(x=>x.errors.length).length})}catch(e){next(e)}});
 r.post('/commit',express.json({limit:'2mb'}),async(req,res,next)=>{try{
  const mode=req.body.mode==='opening'?'opening':'receipt';if(mode==='opening'&&!can(req.user.role,'stock.opening'))fail(403,'Not permitted to enter opening stock');
  const rows=Array.isArray(req.body.rows)?req.body.rows:null;if(!rows||!rows.length||rows.length>MAX_ROWS)fail(400,'Send between 1 and '+MAX_ROWS+' rows');
  const v=await validateRows(pool,rows);const bad=v.filter(x=>x.errors.length);if(bad.length)return res.status(400).json({error:`${bad.length} row(s) have errors. Nothing was imported.`,rows:v});
  await transaction(req,res,next,async c=>{let sheets=0;for(const x of v){const b=(await c.query(`INSERT INTO stock_balances(company_id,material,thickness_mm,sheet_size,location_code,available) SELECT id,$2,$3,$4,$5,$6 FROM companies WHERE code=$1 ON CONFLICT(company_id,material,thickness_mm,sheet_size,location_code) DO UPDATE SET available=stock_balances.available+$6,updated_at=now() RETURNING id`,[x.company,x.material,x.thickness_mm,x.sheet_size,x.location_code,x.quantity])).rows[0];
   await c.query('INSERT INTO stock_transactions(action,balance_id,qty,note,actor_id) VALUES($1,$2,$3,$4,$5)',[mode==='opening'?'OPENING':'RECEIPT',b.id,x.quantity,x.note||'Excel import',req.user.id]);sheets+=x.quantity}
   await audit(c,req.user.id,'STOCK_IMPORTED','excel '+mode,{rows:v.length,sheets});return{ok:true,rows:v.length,sheets}})}catch(e){next(e)}});
 return r;
}
