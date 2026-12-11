import express from 'express';
import {hashPassword} from './security.js';
import {ROLES} from './permissions.js';
const fail=(code,msg)=>{const e=new Error(msg);e.status=code;throw e};
const clean=s=>typeof s==='string'?s.trim():'';
// name@role, like siva@operator (plain names from before still work).
// The role part of a sign-in name: store_manager signs in as name@store.
export const roleSlug=r=>r==='store_manager'?'store':r;
const validUser=u=>u.length>=3&&u.length<=60&&/^[a-z0-9._-]+(@[a-z0-9_-]+)?$/.test(u);
const validName=n=>n.length>=2&&n.length<=80;
const validPass=p=>typeof p==='string'&&p.length>=12&&p.length<=200;
export const audit=(c,actor,action,target,detail={})=>c.query('INSERT INTO audit_log(actor_id,action,target,detail) VALUES($1,$2,$3,$4)',[actor,action,target,JSON.stringify(detail)]);
export function usersRouter({pool,auth,requirePerm}){
 const r=express.Router();r.use(auth,requirePerm('users.manage'));
 r.get('/',async(req,res,next)=>{try{const q=await pool.query('SELECT id,username,display_name,role,active,must_change,created_at FROM users ORDER BY active DESC,lower(display_name)');res.json({items:q.rows,roles:ROLES})}catch(e){next(e)}});
 r.post('/',async(req,res,next)=>{const c=await pool.connect();try{const username=clean(req.body.username).toLowerCase(),name=clean(req.body.display_name),role=req.body.role,password=req.body.password;
  if(!validUser(username))fail(400,'Username: the name, @, then the role, like siva@operator (letters, numbers, dot, dash or underscore)');if(!validName(name))fail(400,'Name required (2-80 characters)');if(!ROLES.includes(role))fail(400,'Unknown role');if(!validPass(password))fail(400,'Temporary password must be at least 12 characters');
  await c.query('BEGIN');const dup=await c.query('SELECT 1 FROM users WHERE lower(username)=$1',[username]);if(dup.rowCount)fail(409,'That username already exists');
  const q=await c.query('INSERT INTO users(username,display_name,role,password_hash,must_change) VALUES($1,$2,$3,$4,true) RETURNING id,username,display_name,role,active,must_change',[username,name,role,hashPassword(password)]);
  await audit(c,req.user.id,'USER_CREATED',username,{role});await c.query('COMMIT');res.status(201).json({user:q.rows[0]})}catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}});
 r.patch('/:id',async(req,res,next)=>{const c=await pool.connect();try{const id=req.params.id;if(!/^[0-9a-f-]{36}$/i.test(id))fail(400,'Invalid user');
  await c.query('BEGIN');await c.query("SELECT 1 FROM users WHERE role='admin' FOR UPDATE");
  const cur=(await c.query('SELECT * FROM users WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!cur)fail(404,'User not found');
  const b=req.body,sets=[],vals=[],detail={};const add=(col,v)=>{vals.push(v);sets.push(col+'=$'+vals.length)};
  let role=cur.role,active=cur.active;
  if(b.display_name!==undefined){const n=clean(b.display_name);if(!validName(n))fail(400,'Name required (2-80 characters)');add('display_name',n);detail.display_name=n}
  if(b.role!==undefined){if(!ROLES.includes(b.role))fail(400,'Unknown role');role=b.role;add('role',role);detail.role=role}
  // A sign-in name that follows name@role follows the new role too (aneesh@designer -> aneesh@programmer).
  if(role!==cur.role){const m=/^(.+)@([a-z0-9_-]+)$/.exec(cur.username);if(m&&m[2]===roleSlug(cur.role)){const nu=m[1]+'@'+roleSlug(role);
   if((await c.query('SELECT 1 FROM users WHERE lower(username)=$1 AND id<>$2',[nu,id])).rowCount)fail(409,`Cannot rename to ${nu}: that sign-in name is taken`);add('username',nu);detail.username=nu}}
  if(b.active!==undefined){if(typeof b.active!=='boolean')fail(400,'active must be true or false');active=b.active;add('active',active);detail.active=active}
  if(b.password!==undefined){if(!validPass(b.password))fail(400,'Temporary password must be at least 12 characters');add('password_hash',hashPassword(b.password));sets.push('must_change=true');detail.password_reset=true}
  if(!sets.length)fail(400,'Nothing to change');
  if(id===req.user.id&&(!active||role!==cur.role))fail(409,'You cannot deactivate or change the role of your own account');
  if(cur.role==='admin'&&cur.active&&(role!=='admin'||!active)){const o=await c.query("SELECT 1 FROM users WHERE role='admin' AND active AND id<>$1",[id]);if(!o.rowCount)fail(409,'There must always be at least one active Admin')}
  vals.push(id);const q=await c.query(`UPDATE users SET ${sets.join(',')} WHERE id=$${vals.length} RETURNING id,username,display_name,role,active,must_change`,vals);
  if(!active||b.password!==undefined||role!==cur.role)await c.query('DELETE FROM sessions WHERE user_id=$1',[id]);
  await audit(c,req.user.id,'USER_CHANGED',cur.username,detail);await c.query('COMMIT');res.json({user:q.rows[0]})}catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}});
 return r;
}
