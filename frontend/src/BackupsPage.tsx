import{useEffect,useState}from'react';
type Status={dir:string;count:number;latest:{name:string;size:number;modified:string}|null;recent:{name:string;size:number;modified:string}[]};
export default function BackupsPage({api,tick=0}:{api:(p:string)=>Promise<any>;tick?:number}){
 const[s,setS]=useState<Status|null>(null),[err,setErr]=useState('');
 useEffect(()=>{api('/backup/status').then(setS).catch(e=>setErr(e.message))},[tick]);
 const age=s?.latest?(Date.now()-new Date(s.latest.modified).getTime())/36e5:null,stale=age===null||age>36;
 return <section className="panel formPanel"><h2>Backups</h2>
  {err&&<p className="error">{err}</p>}
  {s&&<><p className={stale?'error':'positive'}>{s.latest?`Last backup: ${new Date(s.latest.modified).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})} (${Math.round(age!)} hours ago)`:'No backup found yet.'}{stale&&' Run a backup now.'}</p>
   <p>Backups are saved in <code>{s.dir}</code>. {s.count} file(s) kept.</p>
   <div className="scroll"><table><thead><tr><th>File</th><th>When</th><th>Size</th></tr></thead><tbody>{s.recent.map(f=><tr key={f.name}><td>{f.name}</td><td>{new Date(f.modified).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})}</td><td>{Math.round(f.size/1024)} KB</td></tr>)}</tbody></table></div></>}
  <h3>How to back up and restore (on the office PC)</h3>
  <ol><li>Back up now: run <code>scripts\Backup-FastrackInventory.ps1</code> in PowerShell.</li>
  <li>Every night automatically: run PowerShell as Administrator once and run <code>scripts\Register-BackupTask.ps1</code>. Add <code>-CopyTo E:\FastrackBackups</code> to also copy each backup to another drive or USB disk.</li>
  <li>Restore: close the server window, then run <code>scripts\Restore-FastrackInventory.ps1 -File backups\fastrack-DATE.dump</code>. It saves a safety backup first and asks you to type RESTORE.</li></ol>
  <p>A backup that stays on the same PC does not protect you if that PC fails. Keep a copy on another drive.</p></section>
}
