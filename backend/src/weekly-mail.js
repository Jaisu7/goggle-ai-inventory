// Weekly report by email (8 Dec 2026). Every Monday morning the server emails the month's usage report
// (PDF and Excel) to the addresses set in Settings. The mail account is set in .env, never in the
// database: SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM.
// MAIL_OUTBOX_DIR writes the emails as .eml files instead of sending them (for testing).
import express from 'express';
import nodemailer from 'nodemailer';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {audit} from './users.js';
import {buildReport,reportPdf,reportXlsx} from './reports.js';
const TZ=process.env.APP_TZ||'Asia/Dubai';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const EMAIL=/^[^\s@,;<>"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
const HOUR=(h=>Number.isInteger(h)&&h>=0&&h<=23?h:8)(process.env.WEEKLY_REPORT_HOUR?.trim()?Number(process.env.WEEKLY_REPORT_HOUR):NaN); // blank or wrong means 8
let lastError=null;
const localDate=(d=new Date())=>d.toLocaleDateString('en-CA',{timeZone:TZ});
const localParts=(d=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));return{weekday:p.weekday,hour:Number(p.hour)}};
export const mailConfigured=()=>!!(process.env.MAIL_OUTBOX_DIR||process.env.SMTP_HOST);
function transport(){
 if(process.env.MAIL_OUTBOX_DIR)return nodemailer.createTransport({streamTransport:true,buffer:true,newline:'unix'});
 return nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',
  auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS||''}:undefined,disableFileAccess:true,disableUrlAccess:true})}
async function getSetting(pool,key){return(await pool.query('SELECT value FROM app_settings WHERE key=$1',[key])).rows[0]?.value??''}
async function setSetting(pool,key,value){await pool.query('INSERT INTO app_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=$2,updated_at=now()',[key,value])}
export const parseEmails=s=>String(s||'').split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean);
export async function recipients(pool){return parseEmails(await getSetting(pool,'report_emails')).filter(x=>EMAIL.test(x))}
// The month so far, up to yesterday (on Monday: up to Sunday).
export async function sendWeeklyReport(pool,{actorId=null,date}={}){
 if(!mailConfigured())fail(409,'Email is not set up on the server yet. Add the SMTP settings to the .env file.');
 const to=await recipients(pool);if(!to.length)fail(409,'Add at least one email address first');
 const day=date||localDate(new Date(Date.now()-864e5));
 const rep=await buildReport(pool,'month',day),pdf=await reportPdf(rep),xlsx=Buffer.from(await reportXlsx(rep));
 const t=rep.totals,lt=(rep.laserTime||[]).reduce((a,x)=>a+x.seconds,0);
 const text=[`Fastrack sheet usage, ${rep.from} to ${day}.`,'',`Sheets cut: ${t.cut}`,`Sheets ruined: ${t.scrapped}`,`Sheets received: ${t.received}`,`Leftovers named / used: ${rep.leftovers.registered} / ${rep.leftovers.used}`,`Sheets owed between the companies now: ${rep.loans.owed_now}`,...(lt?[`Laser time measured: ${Math.round(lt/360)/10} hours`]:[]),'','The full report is attached as PDF and Excel.','','Sent automatically by Fastrack Inventory every Monday. To stop it, remove your address in Settings.'].join('\n');
 const msg={from:process.env.MAIL_FROM||process.env.SMTP_USER||'fastrack-inventory@localhost',to,subject:`Fastrack weekly report: ${rep.from} to ${day}`,text,
  attachments:[{filename:`usage-month-${day}.pdf`,content:pdf,contentType:'application/pdf'},{filename:`usage-month-${day}.xlsx`,content:xlsx,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]};
 const info=await transport().sendMail(msg);
 if(process.env.MAIL_OUTBOX_DIR){mkdirSync(process.env.MAIL_OUTBOX_DIR,{recursive:true});writeFileSync(path.join(process.env.MAIL_OUTBOX_DIR,`weekly-${Date.now()}.eml`),info.message)}
 await setSetting(pool,'weekly_report_last',new Date().toISOString());lastError=null;
 await audit(pool,actorId,'WEEKLY_REPORT_SENT',to.join(', '),{period:`${rep.from} to ${day}`,manual:!!actorId});
 return{ok:true,to,from:rep.from,through:day}}
// Checked every 10 minutes: on Monday from WEEKLY_REPORT_HOUR (default 8:00), once.
export function startWeeklyMail(pool){
 if(!mailConfigured())return;
 const tick=async()=>{try{const{weekday,hour}=localParts();if(weekday!=='Mon'||hour<HOUR)return;
  const last=await getSetting(pool,'weekly_report_last');if(last&&localDate(new Date(last))===localDate())return;
  if(!(await recipients(pool)).length)return;
  await sendWeeklyReport(pool)}catch(e){lastError=e.message;console.error('Weekly report email failed:',e.message)}};
 setTimeout(tick,30*1000).unref();setInterval(tick,10*60*1000).unref()}
export function mailRouter({pool,auth,requirePerm}){
 const r=express.Router();r.use(auth,requirePerm('catalog.edit'));
 r.get('/',async(req,res,next)=>{try{res.json({configured:mailConfigured(),test_mode:!!process.env.MAIL_OUTBOX_DIR,recipients:await recipients(pool),last_sent:(await getSetting(pool,'weekly_report_last'))||null,last_error:lastError,hour:HOUR,timezone:TZ})}catch(e){next(e)}});
 r.put('/recipients',async(req,res,next)=>{try{const list=parseEmails(Array.isArray(req.body.emails)?req.body.emails.join(','):req.body.emails);
  const bad=list.filter(x=>!EMAIL.test(x));if(bad.length)fail(400,`Not an email address: ${bad[0]}`);if(list.length>20)fail(400,'20 addresses at most');
  const uniq=[...new Set(list.map(x=>x.toLowerCase()))];await setSetting(pool,'report_emails',uniq.join(','));await audit(pool,req.user.id,'REPORT_EMAILS_SET','weekly report',{count:uniq.length});res.json({ok:true,recipients:uniq})}catch(e){next(e)}});
 r.post('/send-now',async(req,res,next)=>{try{res.json(await sendWeeklyReport(pool,{actorId:req.user.id}))}catch(e){lastError=e.status?lastError:e.message;if(!e.status){e.status=409;e.message='The email could not be sent: '+e.message}next(e)}});
 return r}
