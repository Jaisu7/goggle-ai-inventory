// Shows offline.html when the server cannot be reached. Pages are never cached: everything else goes to the server.
const PAGE='/offline.html',CACHE='ft-offline-1';
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll([PAGE,'/fasttrack_logo.svg'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin)return;
 // Video is never touched here: the browser asks for byte ranges (206) and must get them from the server.
 if(u.pathname.endsWith('.mp4'))return;
 if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match(PAGE)));
 else if(u.pathname==='/fasttrack_logo.svg')e.respondWith(fetch(e.request).catch(()=>caches.match(u.pathname)))});
