import express from 'express';
import {settings} from './settings.js';
const TZ=process.env.APP_TZ||'Asia/Dubai';
// A rack line group is "low" when all its racks together hold this many sheets or fewer
export const LOW_STOCK_AT=Math.max(0,Number(process.env.LOW_STOCK_AT)||2);
export function dashboardRouter({pool,auth,requirePerm,can}){const r=express.Router();r.use(auth);
 r.get('/',requirePerm('stock.view'),async(req,res,next)=>{try{const role=req.user.role;
  // Low-stock level comes from the catalog per material/thickness/size, otherwise the default.
  const cfg=await settings(pool);
  // The numbers do not depend on each other, so ask for them all at once.
  // ruined: sheets ruined at the laser in the last 7 days, kept apart from cuts; prev: the 7 days before,
  // to compare with last week; flow: sheets in and out over the same 7 days, for the trend line.
  const [totQ,lowQ,loQ,weekQ,ruinedQ,prevQ,flowQ]=await Promise.all([
   pool.query('SELECT COALESCE(sum(available),0)::int AS available,COALESCE(sum(issued),0)::int AS issued FROM stock_balances'),
   pool.query(`SELECT co.code AS company,b.material,trim_scale(b.thickness_mm)::text AS thickness_mm,b.sheet_size,sum(b.available)::int AS available,COALESCE(max(lsl.min_qty),$1) AS min_qty FROM stock_balances b JOIN companies co ON co.id=b.company_id LEFT JOIN low_stock_levels lsl ON lsl.material=b.material AND lsl.thickness_mm=b.thickness_mm AND lsl.sheet_size=b.sheet_size GROUP BY 1,2,b.thickness_mm,4 HAVING sum(b.available)<=COALESCE(max(lsl.min_qty),$1) ORDER BY 5,1,2`,[cfg.low_stock_default]),
   pool.query("SELECT count(*)::int AS n FROM leftovers WHERE status IN ('available','reserved')"),
   pool.query(`WITH d AS(SELECT generate_series(((now() AT TIME ZONE $1)::date-6),(now() AT TIME ZONE $1)::date,interval '1 day')::date AS day) SELECT to_char(d.day,'Dy DD') AS label,COALESCE(sum(st.qty),0)::int AS cut FROM d LEFT JOIN stock_transactions st ON st.action='CUT_COMPLETE' AND (st.created_at AT TIME ZONE $1)::date=d.day GROUP BY d.day ORDER BY d.day`,[TZ]),
   pool.query(`SELECT COALESCE(sum(qty),0)::int AS n FROM stock_transactions WHERE action='SCRAP' AND (created_at AT TIME ZONE $1)::date>((now() AT TIME ZONE $1)::date-7)`,[TZ]),
   pool.query(`SELECT COALESCE(sum(qty) FILTER(WHERE action='CUT_COMPLETE'),0)::int AS cut,COALESCE(sum(qty) FILTER(WHERE action='SCRAP'),0)::int AS ruined FROM stock_transactions WHERE (created_at AT TIME ZONE $1)::date BETWEEN ((now() AT TIME ZONE $1)::date-13) AND ((now() AT TIME ZONE $1)::date-7)`,[TZ]),
   pool.query(`SELECT COALESCE(sum(qty) FILTER(WHERE action IN ('RECEIPT','OPENING') AND voided_at IS NULL),0)::int AS received,COALESCE(sum(qty) FILTER(WHERE action IN ('CUT_COMPLETE','SCRAP')),0)::int AS used FROM stock_transactions WHERE (created_at AT TIME ZONE $1)::date>((now() AT TIME ZONE $1)::date-7)`,[TZ])]);
  const tot=totQ.rows[0],low=lowQ.rows,lo=loQ.rows[0].n,week=weekQ.rows,ruined=ruinedQ.rows[0].n,prev=prevQ.rows[0],flow=flowQ.rows[0];
  const out={received_week:flow.received,used_week:flow.used,cut_prev_week:prev.cut,ruined_prev_week:prev.ruined,ruined_week:ruined,role,low_stock_at:cfg.low_stock_default,fit_margin_mm:cfg.fit_margin_mm,available:tot.available,issued:tot.issued,leftovers:lo,low_stock:low,week};
  if(can(role,'approvals.view')){out.approvals=(await pool.query(`SELECT (SELECT count(*)::int FROM loans WHERE status IN ('requested','repay_pending')) AS loans,(SELECT count(*)::int FROM stock_counts WHERE status='pending') AS counts,(SELECT COALESCE(sum(qty-repaid_qty),0)::int FROM loans WHERE status IN ('open','repay_pending')) AS owed`)).rows[0]}
  if(can(role,'jobs.view')){out.jobs=(await pool.query(`SELECT (SELECT count(*)::int FROM jobs WHERE closed_at IS NULL AND cancelled_at IS NULL) AS open_jobs,(SELECT count(*)::int FROM programs p JOIN jobs j ON j.id=p.job_id WHERE p.status IN ('pending','in_progress') AND j.cancelled_at IS NULL) AS programs_waiting,(SELECT count(*)::int FROM jobs WHERE closed_at IS NULL AND cancelled_at IS NULL AND dispatch_date<=(now() AT TIME ZONE $1)::date) AS due_today`,[TZ])).rows[0]}
  res.json(out)}catch(e){next(e)}});
 return r}
