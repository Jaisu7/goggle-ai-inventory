// Preview builds only: replaces frontend/src/files.ts. There is no server, so the files are made in
// the browser (previewExport.ts) and photos are kept with the test data as small JPEGs.
import{mockCall,mockPhoto}from'./mockApi';
import{previewDownload,reorderFile,labelsFile,saveFile}from'./previewExport';

export async function openFile(url:string,_filename:string):Promise<string>{
 const u=new URL(url,'http://preview.local'),q=u.searchParams,p=u.pathname;
 if(p==='/api/reports/export.xlsx')return previewDownload('xlsx',q.get('period')||'month',q.get('date')||'');
 if(p==='/api/reports/export.pdf')return previewDownload('pdf',q.get('period')||'month',q.get('date')||'');
 if(p==='/api/reports/inventory.xlsx')return previewDownload('inventory','','');
 if(p==='/api/reports/reorder.xlsx'){const[n,d]=await reorderFile();return saveFile(n,d)}
 if(p==='/api/leftovers/labels.pdf'){const[n,d]=await labelsFile((q.get('ids')||'').split(',').filter(Boolean));return saveFile(n,d)}
 throw new Error('This file cannot be made in the preview')}

export const photoUrl=(id:string|number)=>mockPhoto(id);

async function smallJpeg(file:File):Promise<string>{
 const url=URL.createObjectURL(file);
 try{const img=await new Promise<HTMLImageElement>((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>bad(new Error('That file is not a photo'));i.src=url});
  const k=Math.min(1,720/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
  c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',0.6)}
 finally{URL.revokeObjectURL(url)}}
export async function shrinkPhoto(file:File):Promise<Blob>{return await (await fetch(await smallJpeg(file))).blob()}
export async function uploadPhoto(id:string|number,file:File):Promise<void>{await mockCall('/preview-photo/'+id,'POST',{data:await smallJpeg(file)})}
