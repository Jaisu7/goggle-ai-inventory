import express from 'express';
import {audit} from './users.js';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const str=(s,max=200)=>typeof s==='string'?s.trim().slice(0,max):'';
const UUID=/^[0-9a-f-]{36}$/i;
const qtyOf=v=>Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=100000?Number(v):null;
const LOAN_COLS=`l.id,l.material,trim_scale(l.thickness_mm)::text AS thickness_mm,l.sheet_size,l.qty,l.repaid_qty,l.repay_pending_qty,l.status,l.reason,l.note,l.requested_at,l.decided_at,l.self_approved,l.location_out,l.repay_location,l.decision_note,l.closed_at,lc.code AS lender,bc.code AS borrower,rb.display_name AS requested_by,db.display_name AS decided_by`;
const LOAN_FROM=`FROM loans l JOIN companies lc ON lc.id=l.lender_id JOIN companies bc ON bc.id=l.borrower_id JOIN users rb ON rb.id=l.requested_by LEFT JOIN users db ON db.id=l.decided_by`;
const COUNT_COLS=`sc.id,sc.system_qty,sc.counted_qty,sc.counted_qty-sc.system_qty AS diff,sc.status,sc.note,sc.submitted_at,sc.decided_at,sc.self_approved,sc.decision_note,co.code AS company,b.material,trim_scale(b.thickness_mm)::text AS thickness_mm,b.sheet_size,b.location_code,su.display_name AS submitted_by,du.display_name AS decided_by`;
const COUNT_FROM=`FROM stock_counts sc JOIN stock_balances b ON b.id=sc.balance_id JOIN companies co ON co.id=b.company_id JOIN users su ON su.id=sc.submitted_by LEFT JOIN users du ON du.id=sc.decided_by`;
export function approvalsRouter({pool,auth,requirePerm,transaction}){
 const r=express.Router();r.use(auth);
 const view=requirePerm('approvals.view'),decide=requirePerm('approvals.decide'),request=requirePerm('loan.request'),count=requirePerm('count.submit');
 const tellApprovers=async(c,msg,exceptId)=>{const u=await c.query("SELECT id FROM users WHERE active AND role IN ('manager','admin','programmer') AND id<>$1",[exceptId]);for(const x of u.rows)await c.query('INSERT INTO notifications(user_id,message) VALUES($1,$2)',[x.id,msg])};
 // Self-approval: Admin and Programmer may approve their own items, flagged (D45). A Manager needs someone else.
 const selfCheck=(user,ownerId)=>{if(user.id!==ownerId)return false;if(!['admin','programmer'].includes(user.role))fail(403,'Someone else must approve your own request');return true};
 async function lockBalance(c,companyId,m,t,s,loc){return(await c.query('SELECT id,available FROM stock_balances WHERE company_id=$1 AND material=$2 AND thickness_mm=$3 AND sheet_size=$4 AND location_code=$5 FOR UPDATE',[companyId,m,t,s,loc])).rows[0]}
 async function move(c,fromCo,toCo,l,fromLoc,toLoc,n,outAct,inAct,actor,note){
  const a=await lockBalance(c,fromCo,l.material,l.thickness_mm,l.sheet_size,fromLoc);if(!a||a.available<n)fail(409,'Not enough available sheets at that rack');
  await c.query('UPDATE stock_balances SET available=available-$2,updated_at=now() WHERE id=$1',[a.id,n]);
  const t=(await c.query(`INSERT INTO stock_balances(company_id,material,thickness_mm,sheet_size,location_code,available) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(company_id,material,thickness_mm,sheet_size,location_code) DO UPDATE SET available=stock_balances.available+$6,updated_at=now() RETURNING id`,[toCo,l.material,l.thickness_mm,l.sheet_size,toLoc,n])).rows[0];
  await c.query('INSERT INTO stock_transactions(action,balance_id,qty,note,actor_id) VALUES($1,$2,$3,$4,$5),($6,$7,$3,$4,$5)',[outAct,a.id,n,note,actor,inAct,t.id])}
 const locOk=async(c,code)=>{if(!(await c.query("SELECT 1 FROM locations WHERE code=$1 AND kind='FULL' AND active",[code])).rowCount)fail(400,'Choose an active full-sheet rack')};

 // ---- the approval queue (what needs a decision)
 r.get('/',view,async(req,res,next)=>{try{
  const loans=(await pool.query(`SELECT ${LOAN_COLS} ${LOAN_FROM} WHERE l.status IN ('requested','repay_pending') ORDER BY l.requested_at`)).rows;
  const counts=(await pool.query(`SELECT ${COUNT_COLS} ${COUNT_FROM} WHERE sc.status='pending' ORDER BY sc.submitted_at`)).rows;
  res.json({loans,counts,total:loans.length+counts.length})}catch(e){next(e)}});
 r.get('/summary',requirePerm('stock.view'),async(req,res,next)=>{try{const q=await pool.query(`SELECT (SELECT count(*)::int FROM loans WHERE status IN ('requested','repay_pending')) AS pending_loans,(SELECT count(*)::int FROM stock_counts WHERE status='pending') AS pending_counts,(SELECT COALESCE(sum(qty-repaid_qty),0)::int FROM loans WHERE status IN ('open','repay_pending')) AS owed_sheets`);res.json(q.rows[0])}catch(e){next(e)}});

 // ---- loans
 r.get('/loans',requirePerm('loans.view'),async(req,res,next)=>{try{const closed=req.query.state==='closed';const q=await pool.query(`SELECT ${LOAN_COLS} ${LOAN_FROM} WHERE l.status IN (${closed?"'repaid','rejected','cancelled'":"'requested','open','repay_pending'"}) ORDER BY l.requested_at DESC LIMIT 300`);res.json({items:q.rows})}catch(e){next(e)}});
 r.post('/loans',request,async(req,res,next)=>{try{const n=qtyOf(req.body.quantity);if(!n)fail(400,'Number of sheets required');
  await transaction(req,res,next,async c=>{const lender=str(String(req.body.lender||'')).toUpperCase(),borrower=str(String(req.body.borrower||'')).toUpperCase(),material=str(String(req.body.material||'')).toUpperCase(),size=str(String(req.body.sheet_size||'')).toLowerCase(),th=Number(req.body.thickness_mm);
   if(lender===borrower)fail(400,'Lender and borrower must be different companies');
   const ok=(await c.query('SELECT (SELECT id FROM companies WHERE code=$1) AS l,(SELECT id FROM companies WHERE code=$2) AS b,EXISTS(SELECT 1 FROM catalog_materials WHERE code=$3 AND active) AS m,EXISTS(SELECT 1 FROM catalog_sizes WHERE code=$4 AND active) AS s,EXISTS(SELECT 1 FROM catalog_thicknesses WHERE mm=$5 AND active) AS t',[lender,borrower,material,size,Number.isFinite(th)?th:-1])).rows[0];
   if(!(ok.l&&ok.b&&ok.m&&ok.s&&ok.t))fail(400,'Check the companies, material, thickness and size');
   const reason=str(String(req.body.reason||''),200);if(reason.length<3)fail(400,'Say why the sheets are needed (at least 3 letters)');
   const row=(await c.query('INSERT INTO loans(lender_id,borrower_id,material,thickness_mm,sheet_size,qty,reason,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[ok.l,ok.b,material,th,size,n,reason,req.user.id])).rows[0];
   await audit(c,req.user.id,'LOAN_REQUESTED',`${borrower} from ${lender}`,{material,thickness_mm:th,size,qty:n,reason});
   await tellApprovers(c,`Loan request: ${borrower} wants ${n} x ${material} ${th} mm ${size} from ${lender}`,req.user.id);return{ok:true,id:row.id}})}catch(e){next(e)}});
 const loanRow=async(c,id)=>{if(!UUID.test(id))fail(400,'Invalid loan');const l=(await c.query('SELECT * FROM loans WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!l)fail(404,'Loan not found');return l};
 r.post('/loans/:id/approve',decide,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{const l=await loanRow(c,req.params.id);if(l.status!=='requested')fail(409,'This request was already handled');
   const loc=str(String(req.body.location_code||'')).toUpperCase();await locOk(c,loc);const self=selfCheck(req.user,l.requested_by);
   await move(c,l.lender_id,l.borrower_id,l,loc,loc,l.qty,'LOAN_OUT','LOAN_IN',req.user.id,`Loan ${l.id.slice(0,8)}`);
   await c.query("UPDATE loans SET status='open',decided_by=$2,decided_at=now(),self_approved=$3,location_out=$4,decision_note=$5 WHERE id=$1",[l.id,req.user.id,self,loc,str(String(req.body.note||''))||null]);
   await audit(c,req.user.id,'LOAN_APPROVED',l.id,{qty:l.qty,location:loc,self_approved:self});return{ok:true}})}catch(e){next(e)}});
 r.post('/loans/:id/reject',decide,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{const l=await loanRow(c,req.params.id);if(l.status!=='requested')fail(409,'This request was already handled');
   await c.query("UPDATE loans SET status='rejected',decided_by=$2,decided_at=now(),closed_at=now(),decision_note=$3 WHERE id=$1",[l.id,req.user.id,str(String(req.body.note||''))||null]);await audit(c,req.user.id,'LOAN_REJECTED',l.id,{});
   await c.query('INSERT INTO notifications(user_id,message) VALUES($1,$2)',[l.requested_by,'Your loan request was rejected']);return{ok:true}})}catch(e){next(e)}});
 r.post('/loans/:id/cancel',request,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{const l=await loanRow(c,req.params.id);if(l.status!=='requested')fail(409,'Only a waiting request can be cancelled');if(l.requested_by!==req.user.id&&!['admin','manager','programmer'].includes(req.user.role))fail(403,'Only the requester or a manager can cancel');
   await c.query("UPDATE loans SET status='cancelled',closed_at=now() WHERE id=$1",[l.id]);await audit(c,req.user.id,'LOAN_CANCELLED',l.id,{});return{ok:true}})}catch(e){next(e)}});
 // Borrower says "we are paying back N sheets"; a manager confirms and the sheets move back.
 r.post('/loans/:id/repay',request,async(req,res,next)=>{try{const n=qtyOf(req.body.quantity);if(!n)fail(400,'Number of sheets required');await transaction(req,res,next,async c=>{const l=await loanRow(c,req.params.id);if(l.status!=='open')fail(409,'Only an open loan can be repaid (one repayment at a time)');
   if(n>l.qty-l.repaid_qty)fail(409,`Only ${l.qty-l.repaid_qty} sheet(s) are still owed`);const loc=str(String(req.body.location_code||'')).toUpperCase();await locOk(c,loc);
   await c.query("UPDATE loans SET status='repay_pending',repay_pending_qty=$2,repay_requested_by=$3,repay_location=$4 WHERE id=$1",[l.id,n,req.user.id,loc]);
   await audit(c,req.user.id,'LOAN_REPAY_PROPOSED',l.id,{qty:n,location:loc});await tellApprovers(c,`Repayment waiting for confirmation: ${n} sheet(s)`,req.user.id);return{ok:true}})}catch(e){next(e)}});
 r.post('/loans/:id/confirm-repay',decide,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{const l=await loanRow(c,req.params.id);if(l.status!=='repay_pending')fail(409,'No repayment is waiting');const self=selfCheck(req.user,l.repay_requested_by);
   // sheets leave the borrower's stock (rack they were taken from) and go back to the lender
   const from=str(String(req.body.from_location||'')).toUpperCase()||l.location_out;await locOk(c,from);
   await move(c,l.borrower_id,l.lender_id,l,from,l.repay_location,l.repay_pending_qty,'REPAY_OUT','REPAY_IN',req.user.id,`Repay ${l.id.slice(0,8)}`);
   const paid=l.repaid_qty+l.repay_pending_qty,done=paid>=l.qty;
   await c.query("UPDATE loans SET repaid_qty=$2,repay_pending_qty=0,status=$3,closed_at=CASE WHEN $3='repaid' THEN now() ELSE NULL END,self_approved=self_approved OR $4 WHERE id=$1",[l.id,paid,done?'repaid':'open',self]);
   await audit(c,req.user.id,'LOAN_REPAY_CONFIRMED',l.id,{qty:l.repay_pending_qty,self_approved:self});return{ok:true,done}})}catch(e){next(e)}});
 r.post('/loans/:id/reject-repay',decide,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{const l=await loanRow(c,req.params.id);if(l.status!=='repay_pending')fail(409,'No repayment is waiting');
   await c.query("UPDATE loans SET status='open',repay_pending_qty=0,repay_requested_by=NULL,repay_location=NULL WHERE id=$1",[l.id]);await audit(c,req.user.id,'LOAN_REPAY_REJECTED',l.id,{});return{ok:true}})}catch(e){next(e)}});

 // Read-only ledger: what each company still owes the other, by material (for Accounts and Owners).
 r.get('/ledger',requirePerm('loans.view'),async(req,res,next)=>{try{
  const lines=(await pool.query(`SELECT lc.code AS lender,bc.code AS borrower,l.material,trim_scale(l.thickness_mm)::text AS thickness_mm,l.sheet_size,sum(l.qty-l.repaid_qty)::int AS owed,count(*)::int AS loans,bool_or(l.from_laser) AS any_from_laser FROM loans l JOIN companies lc ON lc.id=l.lender_id JOIN companies bc ON bc.id=l.borrower_id WHERE l.status IN ('open','repay_pending') AND l.qty>l.repaid_qty GROUP BY 1,2,3,l.thickness_mm,5 ORDER BY 1,2,3,l.thickness_mm,5`)).rows;
  const totals=(await pool.query(`SELECT lc.code AS lender,bc.code AS borrower,sum(l.qty-l.repaid_qty)::int AS owed FROM loans l JOIN companies lc ON lc.id=l.lender_id JOIN companies bc ON bc.id=l.borrower_id WHERE l.status IN ('open','repay_pending') GROUP BY 1,2`)).rows;
  res.json({lines,totals})}catch(e){next(e)}});

 // ---- stock counts
 // Count one rack a day (8 Dec 2026): the rack whose last count is oldest comes up next, so with
 // fewer racks than working days every rack is counted at least once a month.
 r.get('/counts/plan',requirePerm('stock.view'),async(req,res,next)=>{try{const TZ=process.env.APP_TZ||'Asia/Dubai';
  const q=(await pool.query(`WITH racks AS (SELECT lo.rack,count(*)::int AS lines,sum(b.available)::int AS sheets FROM locations lo JOIN stock_balances b ON b.location_code=lo.code AND b.available>0 WHERE lo.kind='FULL' AND lo.active AND lo.rack IS NOT NULL GROUP BY lo.rack),
   counted AS (SELECT lo.rack,max(sc.submitted_at) AS last_counted,bool_or((sc.submitted_at AT TIME ZONE $1)::date=(now() AT TIME ZONE $1)::date) AS today,bool_or(date_trunc('month',sc.submitted_at AT TIME ZONE $1)=date_trunc('month',now() AT TIME ZONE $1)) AS this_month FROM stock_counts sc JOIN stock_balances b ON b.id=sc.balance_id JOIN locations lo ON lo.code=b.location_code GROUP BY lo.rack)
   SELECT r.rack,r.lines,r.sheets,c.last_counted,COALESCE(c.today,false) AS today,COALESCE(c.this_month,false) AS this_month FROM racks r LEFT JOIN counted c ON c.rack=r.rack ORDER BY r.rack`,[TZ])).rows;
  const doneToday=q.find(x=>x.today),next_=[...q].sort((a,b)=>(a.last_counted?+new Date(a.last_counted):0)-(b.last_counted?+new Date(b.last_counted):0)||a.rack.localeCompare(b.rack))[0]||null;
  const pick=doneToday||next_;
  res.json({today:pick?{rack:pick.rack,lines:pick.lines,sheets:pick.sheets,last_counted:pick.last_counted,done:!!doneToday}:null,racks:q,done_this_month:q.filter(x=>x.this_month).length,total:q.length})}catch(e){next(e)}});
 r.get('/counts',requirePerm('stock.view'),async(req,res,next)=>{try{const q=await pool.query(`SELECT ${COUNT_COLS} ${COUNT_FROM} ORDER BY sc.submitted_at DESC LIMIT 200`);res.json({items:q.rows})}catch(e){next(e)}});
 r.post('/counts',count,async(req,res,next)=>{try{const n=Number(req.body.counted);if(!Number.isSafeInteger(n)||n<0||n>100000)fail(400,'Counted number must be 0 or more');
  await transaction(req,res,next,async c=>{const id=Number(req.body.balance_id);if(!Number.isSafeInteger(id))fail(400,'Choose a stock line');
   const b=(await c.query('SELECT id,available FROM stock_balances WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!b)fail(404,'Stock line not found');
   if(n===b.available){const row=(await c.query("INSERT INTO stock_counts(balance_id,system_qty,counted_qty,status,note,submitted_by,decided_at) VALUES($1,$2,$3,'matched',$4,$5,now()) RETURNING id",[b.id,b.available,n,str(String(req.body.note||''))||null,req.user.id])).rows[0];await audit(c,req.user.id,'COUNT_MATCHED',String(b.id),{qty:n});return{ok:true,matched:true,id:row.id}}
   if(!str(String(req.body.note||'')))fail(400,'Add a note explaining the difference');
   if((await c.query("SELECT 1 FROM stock_counts WHERE balance_id=$1 AND status='pending'",[b.id])).rowCount)fail(409,'A count for this rack is already waiting for approval');
   const row=(await c.query("INSERT INTO stock_counts(balance_id,system_qty,counted_qty,note,submitted_by) VALUES($1,$2,$3,$4,$5) RETURNING id",[b.id,b.available,n,str(String(req.body.note||'')),req.user.id])).rows[0];
   await audit(c,req.user.id,'COUNT_DIFFERENCE',String(b.id),{system:b.available,counted:n});await tellApprovers(c,`Stock count difference: system ${b.available}, counted ${n}`,req.user.id);return{ok:true,matched:false,id:row.id}})}catch(e){next(e)}});
 r.post('/counts/:id/approve',decide,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{if(!UUID.test(req.params.id))fail(400,'Invalid count');
   const s=(await c.query('SELECT * FROM stock_counts WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!s)fail(404,'Count not found');if(s.status!=='pending')fail(409,'This count was already handled');const self=selfCheck(req.user,s.submitted_by);
   const b=(await c.query('SELECT id,available FROM stock_balances WHERE id=$1 FOR UPDATE',[s.balance_id])).rows[0];
   if(b.available!==s.system_qty)fail(409,'Stock moved since this count was taken. Reject it and count again.');
   const diff=s.counted_qty-b.available;await c.query('UPDATE stock_balances SET available=$2,updated_at=now() WHERE id=$1',[b.id,s.counted_qty]);
   await c.query('INSERT INTO stock_transactions(action,balance_id,qty,note,actor_id) VALUES($1,$2,$3,$4,$5)',[diff>0?'COUNT_UP':'COUNT_DOWN',b.id,Math.abs(diff),'Stock count: '+(s.note||''),req.user.id]);
   await c.query("UPDATE stock_counts SET status='approved',decided_by=$2,decided_at=now(),self_approved=$3,decision_note=$4 WHERE id=$1",[s.id,req.user.id,self,str(String(req.body.note||''))||null]);
   await audit(c,req.user.id,'COUNT_APPROVED',String(b.id),{from:b.available,to:s.counted_qty,self_approved:self});return{ok:true}})}catch(e){next(e)}});
 r.post('/counts/:id/reject',decide,async(req,res,next)=>{try{await transaction(req,res,next,async c=>{if(!UUID.test(req.params.id))fail(400,'Invalid count');const s=(await c.query('SELECT * FROM stock_counts WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!s)fail(404,'Count not found');if(s.status!=='pending')fail(409,'This count was already handled');
   await c.query("UPDATE stock_counts SET status='rejected',decided_by=$2,decided_at=now(),decision_note=$3 WHERE id=$1",[s.id,req.user.id,str(String(req.body.note||''))||null]);await audit(c,req.user.id,'COUNT_REJECTED',String(s.balance_id),{});return{ok:true}})}catch(e){next(e)}});
 return r}
