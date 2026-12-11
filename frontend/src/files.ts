// Files the server makes (Excel, PDF) and ruined-sheet photos. The offline preview replaces this file
// with one that makes the files in the browser (tools/preview/previewFiles.ts), so keep the exports the same.

// Download or open a server file. PDFs open in a new tab so they can be printed straight away.
export async function openFile(url:string,filename:string):Promise<string>{
 const a=document.createElement('a');a.href=url;a.rel='noopener';
 if(filename.endsWith('.pdf'))a.target='_blank';else a.download=filename;
 document.body.appendChild(a);a.click();a.remove();return''}

export const photoUrl=(ruinedId:string|number)=>`/api/jobs/ruined/${encodeURIComponent(String(ruinedId))}/photo`;

// Phone photos are big: shrink to at most 1600 px on the long side as JPEG before sending (well under 3 MB).
export async function shrinkPhoto(file:File):Promise<Blob>{
 const url=URL.createObjectURL(file);
 try{const img=await new Promise<HTMLImageElement>((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>bad(new Error('That file is not a photo'));i.src=url});
  const k=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
  c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);
  return await new Promise<Blob>((ok,bad)=>c.toBlob(b=>b?ok(b):bad(new Error('Could not read the photo')),'image/jpeg',0.82))}
 finally{URL.revokeObjectURL(url)}}

export async function uploadPhoto(ruinedId:string|number,file:File):Promise<void>{
 const blob=await shrinkPhoto(file);
 const r=await fetch(photoUrl(ruinedId),{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob});
 if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'The photo could not be saved')}}
