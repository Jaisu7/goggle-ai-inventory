#!/bin/bash
# Builds preview/index.html: the current frontend as one offline file, with a pretend server
# (mockApi.ts) and sample data. Run from anywhere: bash tools/preview/build.sh
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; WORK="${TMPDIR:-/tmp}/fastrack-preview-build"
rm -rf "$WORK" && cp -r "$ROOT/frontend" "$WORK" && cd "$WORK" && rm -rf dist node_modules/.vite
cp "$HERE/mockApi.ts" src/mockApi.ts; cp "$HERE/previewExport.ts" src/previewExport.ts; cp "$HERE/previewFiles.ts" src/files.ts; cp "$HERE/vite.config.ts" vite.config.ts
npm i vite-plugin-singlefile --no-audit --no-fund >/dev/null 2>&1
python3 - <<'PY'
import re
p='src/App.tsx';s=open(p).read()
old=s[s.index("const send=async"):s.index("\n",s.index("const send=async"))]
s=s.replace(old,"import{mockCall,previewUsers}from'./mockApi';\nconst send=(path:string,method:string,body?:object,_idem?:string)=>mockCall(path,method,body);void onSessionExpired; // the preview never signs out by itself",1)
i=s.index('useEffect(()=>{if(!user)return;refresh();'); j=s.index('},[user]);',i)+len('},[user]);')
s=s[:i]+"useEffect(()=>{if(!user)return;refresh();setLive(true);const t=setInterval(()=>{refresh();setTick(x=>x+1)},30000);return()=>clearInterval(t)},[user]);"+s[j:]
old2=''' <p className="quiet">Locked out, or no account yet? Ask your administrator.</p>'''
new2=''' <div className="previewHint"><b>Preview: tap a name to sign in</b>
  <div className="previewRoles">{previewUsers().map(p=><button type="button" key={p.username} onClick={()=>{setCredentials({username:p.username,password:'demo1234'});setTimeout(()=>{(document.querySelector('.signIn') as HTMLButtonElement)?.click()},30)}}>{p.username}</button>)}</div>
  <small>Any password works here. Nothing is saved: reload to start over.</small></div>'''
assert old2 in s; s=s.replace(old2,new2,1)
s=s.replace('''<span className={live?'connected':'connected offline'}>''','''<span className="previewTag">PREVIEW</span><span className={live?'connected':'connected offline'}>''',1)
open(p,'w').write(s)
PY
cat "$HERE/preview.css" >> src/styles.css
# Comment on a part of the page (preview only)
cp "$HERE/PreviewComments.tsx" src/PreviewComments.tsx; cat "$HERE/comments.css" >> src/styles.css
python3 - <<'PY2'
p='src/App.tsx';s=open(p).read()
hook="""useEffect(()=>{const pu=previewUsers().find(p=>p.display_name===user?.display_name);(window as any).__previewView={username:user?(pu?.username||'-'):'-',name:user?user.display_name:'Not signed in',role:user?(ROLE_LABELS[user.role]||user.role):'',page:user?(page==='Dashboard'&&user.role==='operator'?'Laser Workspace':page):'Sign-in'};window.dispatchEvent(new Event('preview-view'))},[user,page]);
useEffect(()=>{const go=async(e:Event)=>{const d=(e as CustomEvent<{username:string;page:string}>).detail;try{if(d.username==='-'){await call('/auth/logout','POST',{}).catch(()=>{});setUser(null);setPage('Dashboard');return}const cur=previewUsers().find(p=>p.display_name===user?.display_name);if(!user||cur?.username!==d.username){const r=await call('/auth/login','POST',{username:d.username,password:'demo1234'});setUser(r.user)}setPage(d.page==='Laser Workspace'?'Dashboard':d.page);setMenuOpen(false);window.scrollTo(0,0)}catch{/* stay put */}};window.addEventListener('preview-goto',go);return()=>window.removeEventListener('preview-goto',go)},[user]);
"""
mark='// The shop floor loses Wi-Fi'
assert s.count(mark)==1; s=s.replace(mark,hook+mark,1); open(p,'w').write(s)
p='src/main.tsx';s=open(p).read()
s=s.replace("import './styles.css';","import './styles.css';import PreviewComments from './PreviewComments';",1)
s+="\nconst cmt=document.createElement('div');cmt.setAttribute('data-uncommentable','');document.body.appendChild(cmt);createRoot(cmt).render(<PreviewComments/>);\n"
open(p,'w').write(s)
PY2
npx tsc --noEmit -p tsconfig.json
npm run build >/dev/null 2>&1
python3 - <<'PY'
import base64,re
p='dist/index.html';s=open(p).read()
b64=lambda f:base64.b64encode(open(f,'rb').read()).decode()
s=re.sub(r'\.?/fasttrack_logo\.svg','data:image/svg+xml;base64,'+b64('public/fasttrack_logo.svg'),s)
s,n=re.subn(r'\.?/fonts/manrope-(\d+)\.woff2',lambda m:'data:font/woff2;base64,'+b64(f'public/fonts/manrope-{m.group(1)}.woff2'),s)
s,k=re.subn(r'/login-poster\.webp','data:image/webp;base64,'+b64('public/login-poster.webp'),s)
s=re.sub(r'/login-laser\.mp4','data:video/mp4;base64,'+b64('public/login-laser.mp4'),s)  # the login video (about 2.3 MB), so the preview plays it
desc='Clickable offline preview of a sheet-metal stock app: sign in as a sample user and try receiving sheet deliveries, checking full-sheet stock by sheet or rack, leftovers, jobs and reports. Uses sample data in the browser; nothing is saved. A warehouse inventory dashboard with tables, filters and side drawers.'
s=s.replace('</title>','</title><meta name="claude:search" content="'+desc+'">',1)
open(p,'w').write(s); print('preview built: fonts',n,'picture',k,'|',len(s)//1024,'KB')
PY
mkdir -p "$ROOT/preview" && cp dist/index.html "$ROOT/preview/index.html" && echo "written: preview/index.html"
