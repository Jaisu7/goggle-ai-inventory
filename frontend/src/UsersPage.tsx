import{useEffect,useState}from'react';
type Api=(path:string,method?:string,body?:object)=>Promise<any>;
type Row={id:string;username:string;display_name:string;role:string;active:boolean;must_change:boolean};
export const ROLE_LABELS:Record<string,string>={owner:'Owner',manager:'Manager',accountant:'Accountant',admin:'Admin',programmer:'Programmer',designer:'Designer',store_manager:'Store manager',operator:'Operator'};
const blank={username:'',display_name:'',role:'operator',password:''};
// Sign-in names are name@role (siva@operator); the store manager signs in as name@store.
const roleSlug=(r:string)=>r==='store_manager'?'store':r;
const suggest=(name:string,role:string)=>{const first=name.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9._-]/g,'')||'';return first?`${first}@${roleSlug(role)}`:''};
export default function UsersPage({api,meId,tick=0}:{api:Api;meId:string;tick?:number}){
 const[own,setOwn]=useState(false),[rows,setRows]=useState<Row[]>([]),[roles,setRoles]=useState<string[]>([]),[form,setForm]=useState(blank),[msg,setMsg]=useState(''),[err,setErr]=useState('');
 const load=()=>api('/users').then(d=>{setRows(d.items);setRoles(d.roles)}).catch(e=>setErr(e.message));
 useEffect(()=>{load()},[tick]);
 async function run(fn:()=>Promise<any>,ok:string){setErr('');setMsg('');try{await fn();setMsg(ok);await load()}catch(e){setErr((e as Error).message)}}
 const create=()=>run(async()=>{await api('/users','POST',form);setForm(blank);setOwn(false)},'Account created. The person must change the temporary password at first sign-in.');
 const patch=(id:string,body:object,ok:string)=>run(()=>api('/users/'+id,'PATCH',body),ok);
 function reset(u:Row){const p=window.prompt('Temporary password for '+u.display_name+' (12+ characters):');if(p)patch(u.id,{password:p},'Password reset. They must change it at next sign-in.')}
 return <section className="panel formPanel"><h2>Accounts</h2><p>Only Admin can create accounts and set roles. Every change is logged.</p>
 {err&&<p className="error">{err}</p>}{msg&&<p className="positive">{msg}</p>}
 <div className="fields">
  <label>Full name<input value={form.display_name} onChange={e=>{const n=e.target.value;setForm(f=>({...f,display_name:n,username:own?f.username:suggest(n,f.role)}))}}/></label>
  <label>Role<select value={form.role} onChange={e=>{const r=e.target.value;setForm(f=>({...f,role:r,username:own?f.username:suggest(f.display_name,r)}))}}>{roles.map(r=><option key={r} value={r}>{ROLE_LABELS[r]||r}</option>)}</select></label>
  <label>Sign-in name<input value={form.username} onChange={e=>{setOwn(true);setForm({...form,username:e.target.value})}} placeholder="fills in as name@role"/></label>
  <label>Temporary password<input type="text" autoComplete="off" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="12+ characters"/></label>
 </div>
 <button className="primary" onClick={create}>Create account</button>
 <div className="scroll"><table><thead><tr><th>Name</th><th>Sign-in name</th><th>Role</th><th>Status</th><th aria-label="Actions"></th></tr></thead><tbody>
 {rows.map(u=><tr key={u.id}><td>{u.display_name}</td><td>{u.username}</td>
  <td><select aria-label={`Role of ${u.display_name}`} value={u.role} disabled={u.id===meId} onChange={e=>patch(u.id,{role:e.target.value},'Role changed. If the sign-in name was name@role it follows the new role. They were signed out.')}>{roles.map(r=><option key={r} value={r}>{ROLE_LABELS[r]||r}</option>)}</select></td>
  <td>{u.active?(u.must_change?'Active · must change password':'Active'):'Deactivated'}</td>
  <td><button onClick={()=>reset(u)}>Reset password</button> {u.id!==meId&&<button className={u.active?'danger':''} onClick={()=>patch(u.id,{active:!u.active},u.active?'Account deactivated.':'Account reactivated.')}>{u.active?'Deactivate':'Reactivate'}</button>}</td></tr>)}
 </tbody></table></div></section>
}
