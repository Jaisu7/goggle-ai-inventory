// Small settings everyone reads: fit-finder safety margin and low-stock levels.
import express from 'express';
import {audit} from './users.js';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const DEFAULTS={fit_margin_mm:10,low_stock_default:2};
const LIMITS={fit_margin_mm:[0,200],low_stock_default:[0,10000]};
let cache=null,cacheAt=0;
export async function settings(pool){
 if(cache&&Date.now()-cacheAt<5000)return cache;
 const q=await pool.query('SELECT key,value FROM app_settings');
 const out={...DEFAULTS};
 for(const r of q.rows)if(r.key in out){const n=Number(r.value);if(Number.isFinite(n))out[r.key]=n}
 cache=out;cacheAt=Date.now();return out;
}
export const clearSettingsCache=()=>{cache=null};
// Low-stock level for one material/thickness/size, falling back to the default.
export const lowStockJoin=`LEFT JOIN low_stock_levels lsl ON lsl.material=b.material AND lsl.thickness_mm=b.thickness_mm AND lsl.sheet_size=b.sheet_size`;
export const lowStockExpr=d=>`COALESCE(min(lsl.min_qty),${Number(d)||0})`;
export function settingsRouter({pool,auth,requirePerm}){
 const r=express.Router();r.use(auth);
 r.get('/',requirePerm('stock.view'),async(req,res,next)=>{try{
  const s=await settings(pool);
  const levels=(await pool.query('SELECT material,trim_scale(thickness_mm)::text AS thickness_mm,sheet_size,min_qty FROM low_stock_levels ORDER BY material,thickness_mm,sheet_size')).rows;
  res.json({...s,levels})}catch(e){next(e)}});
 r.patch('/',requirePerm('catalog.edit'),async(req,res,next)=>{try{
  const out={};
  for(const k of Object.keys(DEFAULTS)){
   if(req.body[k]===undefined)continue;
   const n=Number(req.body[k]),[lo,hi]=LIMITS[k];
   if(!Number.isInteger(n)||n<lo||n>hi)fail(400,`${k} must be a whole number from ${lo} to ${hi}`);
   await pool.query('INSERT INTO app_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=$2,updated_at=now()',[k,String(n)]);
   out[k]=n;
  }
  if(!Object.keys(out).length)fail(400,'Nothing to change');
  clearSettingsCache();await audit(pool,req.user.id,'SETTINGS_CHANGED','app',out);res.json({ok:true,...out})}catch(e){next(e)}});
 // Per material/thickness/size low-stock level. min_qty null removes it (back to the default).
 r.put('/low-stock',requirePerm('catalog.edit'),async(req,res,next)=>{try{
  const material=String(req.body.material||'').trim().toUpperCase(),size=String(req.body.sheet_size||'').trim().toLowerCase(),th=Number(req.body.thickness_mm);
  const ok=(await pool.query('SELECT EXISTS(SELECT 1 FROM catalog_materials WHERE code=$1) AS m,EXISTS(SELECT 1 FROM catalog_sizes WHERE code=$2) AS s,EXISTS(SELECT 1 FROM catalog_thicknesses WHERE mm=$3) AS t',[material,size,Number.isFinite(th)?th:-1])).rows[0];
  if(!(ok.m&&ok.s&&ok.t))fail(400,'Check the material, thickness and size');
  if(req.body.min_qty===null||req.body.min_qty===''){
   await pool.query('DELETE FROM low_stock_levels WHERE material=$1 AND thickness_mm=$2 AND sheet_size=$3',[material,th,size]);
   await audit(pool,req.user.id,'LOW_STOCK_CLEARED',`${material} ${th} mm ${size}`,{});return res.json({ok:true,cleared:true})}
  const n=Number(req.body.min_qty);
  if(!Number.isInteger(n)||n<0||n>10000)fail(400,'Minimum must be a whole number from 0 to 10000');
  await pool.query('INSERT INTO low_stock_levels(material,thickness_mm,sheet_size,min_qty,updated_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT(material,thickness_mm,sheet_size) DO UPDATE SET min_qty=$4,updated_at=now()',[material,th,size,n]);
  await audit(pool,req.user.id,'LOW_STOCK_SET',`${material} ${th} mm ${size}`,{min_qty:n});res.json({ok:true,min_qty:n})}catch(e){next(e)}});
 return r;
}
