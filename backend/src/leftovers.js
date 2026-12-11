import express from 'express';
import PDFDocument from 'pdfkit';
import {audit} from './users.js';
import {settings} from './settings.js';
import {nextLeftoverName,normaliseLeftoverName} from './leftover-names.js';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const str=(s,max=200)=>typeof s==='string'?s.trim().slice(0,max):'';
const UUID=/^[0-9a-f-]{36}$/i;
const dim=v=>{const n=Number(v);return Number.isInteger(n)&&n>=20&&n<=6000?n:null};
const COLS=`l.id,l.name,l.material,trim_scale(l.thickness_mm)::text AS thickness_mm,l.width_mm,l.length_mm,l.section,l.status,l.remarks,l.created_at,l.closed_at,l.closed_reason,pl.name AS parent_name,rp.program_no AS reserved_program,rj.name AS reserved_job,cb.display_name AS created_by_name,(SELECT sj.name||' / program '||sp.program_no FROM programs sp JOIN jobs sj ON sj.id=sp.job_id WHERE sp.id=l.source_program_id) AS source_job`;
const FROM=`FROM leftovers l LEFT JOIN leftovers pl ON pl.id=l.parent_id LEFT JOIN programs rp ON rp.leftover_id=l.id AND l.status IN ('reserved','issued') LEFT JOIN jobs rj ON rj.id=rp.job_id LEFT JOIN users cb ON cb.id=l.created_by`;
export function leftoversRouter({pool,auth,requirePerm,transaction}){
 const r=express.Router();r.use(auth);const view=requirePerm('stock.view'),reg=requirePerm('leftover.register');
 r.get('/sections',view,async(req,res,next)=>{try{const q=await pool.query("SELECT lo.code,(SELECT count(*)::int FROM leftovers l WHERE l.section=lo.code AND l.status IN ('available','reserved')) AS pieces FROM locations lo WHERE lo.kind='LEFTOVER' AND lo.active ORDER BY length(lo.code),lo.code");res.json({items:q.rows})}catch(e){next(e)}});
 r.get('/',view,async(req,res,next)=>{try{const closed=req.query.state==='closed',vals=[],w=[closed?"l.status IN ('used','scrapped')":"l.status IN ('available','reserved','issued')"];
  if(req.query.material){vals.push(str(String(req.query.material),40).toUpperCase());w.push('l.material=$'+vals.length)}
  if(req.query.thickness){const t=Number(req.query.thickness);if(Number.isFinite(t)){vals.push(t);w.push('l.thickness_mm=$'+vals.length)}}
  if(req.query.q){const t=str(String(req.query.q),40);vals.push('%'+t.replace(/[%_]/g,'')+'%');vals.push('%'+normaliseLeftoverName(t).replace(/[%_]/g,'')+'%');w.push(`(l.name ILIKE $${vals.length-1} OR l.name ILIKE $${vals.length})`)}
  const q=await pool.query(`SELECT ${COLS} ${FROM} WHERE ${w.join(' AND ')} ORDER BY l.material,l.thickness_mm,l.width_mm*l.length_mm,l.id LIMIT 500`,vals);res.json({items:q.rows})}catch(e){next(e)}});
 // Smallest leftover that fits a part (the part may be turned 90 degrees)
 r.get('/fit',view,async(req,res,next)=>{try{const w=dim(req.query.width),l=dim(req.query.length);if(!w||!l)fail(400,'Part width and length in mm (20 to 6000)');
  // Safety margin for the cut width and clamping: the piece must be this much bigger than the part.
  const s=await settings(pool);const m=req.query.margin!==undefined&&Number.isInteger(Number(req.query.margin))&&Number(req.query.margin)>=0&&Number(req.query.margin)<=200?Number(req.query.margin):s.fit_margin_mm;
  const vals=[w+m,l+m],c=["l.status='available'","((l.width_mm>=$1 AND l.length_mm>=$2) OR (l.width_mm>=$2 AND l.length_mm>=$1))"];
  if(req.query.material){vals.push(str(String(req.query.material),40).toUpperCase());c.push('l.material=$'+vals.length)}if(req.query.thickness){const t=Number(req.query.thickness);if(Number.isFinite(t)){vals.push(t);c.push('l.thickness_mm=$'+vals.length)}}
  const q=await pool.query(`SELECT ${COLS},NOT (l.width_mm>=$1 AND l.length_mm>=$2) AS turned ${FROM} WHERE ${c.join(' AND ')} ORDER BY l.width_mm*l.length_mm,l.id LIMIT 50`,vals);res.json({items:q.rows,margin_mm:m,part:{width_mm:w,length_mm:l}})}catch(e){next(e)}});
 // Printed labels (8 Dec 2026), for when the marker rubs off: one 100 x 50 mm label per piece, for a
 // label printer or plain paper. ?ids=a,b,c prints several (50 at most).
 r.get('/labels.pdf',view,async(req,res,next)=>{try{const ids=String(req.query.ids||'').split(',').map(x=>x.trim()).filter(x=>UUID.test(x)).slice(0,50);if(!ids.length)fail(400,'Choose the leftovers to print');
  const q=(await pool.query(`SELECT name,material,trim_scale(thickness_mm)::text AS thickness_mm,width_mm,length_mm,section,created_at FROM leftovers WHERE id=ANY($1::uuid[]) ORDER BY array_position($1::uuid[],id)`,[ids])).rows;if(!q.length)fail(404,'Leftover not found');
  res.set({'Content-Type':'application/pdf','Content-Disposition':`inline; filename="${q.length===1?q[0].name:'leftover-labels'}.pdf"`}).send(await labelsPdf(q))}catch(e){next(e)}});
 async function sectionOk(c,code){const s=(await c.query("SELECT 1 FROM locations WHERE code=$1 AND kind='LEFTOVER' AND active",[code])).rowCount;if(!s)fail(400,'Choose a leftover section (L1, L2, ...)')}
 r.post('/',reg,async(req,res,next)=>{try{const w=dim(req.body.width_mm),l=dim(req.body.length_mm),section=str(String(req.body.section||'')).toUpperCase();if(!w||!l)fail(400,'Width and length in mm (20 to 6000)');
  await transaction(req,res,next,async c=>{let material=str(String(req.body.material||'')).toUpperCase(),th=Number(req.body.thickness_mm),parent=null,src=null;
   if(req.body.from_program_id){if(!UUID.test(req.body.from_program_id))fail(400,'Invalid program');const p=(await c.query('SELECT p.id,p.material,p.thickness_mm,p.leftover_id FROM programs p WHERE p.id=$1',[req.body.from_program_id])).rows[0];if(!p)fail(404,'Program not found');material=p.material;th=Number(p.thickness_mm);parent=p.leftover_id;src=p.id}
   await sectionOk(c,section);const ok=await c.query('SELECT EXISTS(SELECT 1 FROM catalog_materials WHERE code=$1 AND active) AS m,EXISTS(SELECT 1 FROM catalog_thicknesses WHERE mm=$2 AND active) AS t',[material,Number.isFinite(th)?th:-1]);if(!ok.rows[0].m||!ok.rows[0].t)fail(400,'Unknown or retired material or thickness');
   const name=await nextLeftoverName(c,material,th);
   const row=(await c.query("INSERT INTO leftovers(name,material,thickness_mm,width_mm,length_mm,section,parent_id,source_program_id,remarks,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,name",[name,material,th,w,l,section,parent,src,str(String(req.body.remarks||''),200)||null,req.user.id])).rows[0];
   await audit(c,req.user.id,'LEFTOVER_REGISTERED',row.name,{material,thickness_mm:th,size:`${w}x${l}`,section,from:parent?'cut again':src?'cut':'manual'});return{ok:true,id:row.id,name:row.name,material,thickness_mm:String(th),width_mm:w,length_mm:l,section}})}catch(e){next(e)}});
 r.post('/:id/move',reg,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid leftover');const section=str(String(req.body.section||'')).toUpperCase();
  await transaction(req,res,next,async c=>{const l=(await c.query('SELECT id,name,status,section FROM leftovers WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!l)fail(404,'Leftover not found');if(!['available','reserved'].includes(l.status))fail(409,'Only a piece that is on the shelf can be moved');await sectionOk(c,section);
   await c.query('UPDATE leftovers SET section=$2 WHERE id=$1',[l.id,section]);await audit(c,req.user.id,'LEFTOVER_MOVED',l.name,{from:l.section,to:section});return{ok:true}})}catch(e){next(e)}});
 r.patch('/:id',reg,async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid leftover');const w=dim(req.body.width_mm),l=dim(req.body.length_mm);if(!w||!l)fail(400,'Width and length in mm (20 to 6000)');
  const c=await pool.connect();try{await c.query('BEGIN');const o=(await c.query('SELECT id,name,status,width_mm,length_mm FROM leftovers WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!o)fail(404,'Leftover not found');if(!['available','reserved'].includes(o.status))fail(409,'Only a piece that is on the shelf can be corrected');
   await c.query('UPDATE leftovers SET width_mm=$2,length_mm=$3,remarks=COALESCE($4,remarks) WHERE id=$1',[o.id,w,l,req.body.remarks===undefined?null:str(String(req.body.remarks),200)]);await audit(c,req.user.id,'LEFTOVER_CORRECTED',o.name,{from:`${o.width_mm}x${o.length_mm}`,to:`${w}x${l}`});await c.query('COMMIT');res.json({ok:true})}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}}catch(e){next(e)}});
 r.post('/:id/scrap',requirePerm('leftover.scrap'),async(req,res,next)=>{try{if(!UUID.test(req.params.id))fail(400,'Invalid leftover');const reason=str(String(req.body.reason||''),200);if(reason.length<3)fail(400,'Give a reason');
  await transaction(req,res,next,async c=>{const l=(await c.query('SELECT id,name,status FROM leftovers WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!l)fail(404,'Leftover not found');if(l.status!=='available')fail(409,'Only an unassigned piece on the shelf can be scrapped');
   await c.query("UPDATE leftovers SET status='scrapped',closed_at=now(),closed_reason=$2,section=NULL WHERE id=$1",[l.id,reason]);await audit(c,req.user.id,'LEFTOVER_SCRAPPED',l.name,{reason});return{ok:true}})}catch(e){next(e)}});
 return r;
}

const MM=72/25.4;
export function labelsPdf(items){return new Promise((resolve,reject)=>{const W=100*MM,H=50*MM,d=new PDFDocument({size:[W,H],margin:0,autoFirstPage:false}),chunks=[];d.on('data',c=>chunks.push(c));d.on('end',()=>resolve(Buffer.concat(chunks)));d.on('error',reject);
 for(const x of items){d.addPage({size:[W,H],margin:0});d.rect(2*MM,2*MM,W-4*MM,H-4*MM).lineWidth(1).stroke('#000');
  d.font('Helvetica-Bold').fontSize(x.name.length>11?26:32).fillColor('#000').text(x.name,5*MM,5*MM,{width:W-10*MM,lineBreak:false});
  d.font('Helvetica-Bold').fontSize(14).text(`${x.material}  ${x.thickness_mm} mm`,5*MM,20*MM,{lineBreak:false});
  d.font('Helvetica').fontSize(13).text(`${x.width_mm} x ${x.length_mm} mm`,5*MM,27*MM,{lineBreak:false});
  d.fontSize(9).fillColor('#333').text(`${x.section?'Section '+x.section+'  ·  ':''}${new Date(x.created_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}  ·  Fastrack`,5*MM,40*MM,{width:W-10*MM,lineBreak:false})}
 d.end()})}
