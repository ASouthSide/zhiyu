// Cache the fixed, empty application shell only. Other URLs, all POSTs and
// third-party requests do not enter the cache. No notebook access here.
const base=new URL(self.registration.scope),index=new URL('index.html',base);
const prefix='zhiyu-shell:'+base.pathname+':',name=prefix+'476e022630aa1b22f1e1';
// Reply only to the requesting window. No subscription or push endpoint.
self.addEventListener('message',e=>{
  if(e.data==='zhiyu:version'&&e.source?.type==='window'){
    e.source.postMessage({type:'zhiyu:version',version:'2.1.0'});
  }
});
async function cacheShell(){
  const res=await fetch(index.href,{credentials:'omit',cache:'reload',redirect:'error',referrerPolicy:'no-referrer'});
  if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))throw Error('No public shell');
  const page=await res.clone().text();
  const expected=name.slice(prefix.length);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(page));
  const id=Array.from(new Uint8Array(bytes).slice(0,10),x=>x.toString(16).padStart(2,'0')).join('');
  if(id!==expected)throw Error('Shell revision mismatch');
  const store=await caches.open(name);
  await store.put(index.href,res);
}
self.addEventListener('install',e=>e.waitUntil(cacheShell().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==name)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=='GET'||req.mode!=='navigate'||url.origin!==base.origin||
    ![base.pathname,index.pathname].includes(url.pathname))return;
  e.respondWith((async()=>{
    try{
      const res=await fetch(index.href,{credentials:'omit',redirect:'error',cache:'no-cache',referrerPolicy:'no-referrer'});
      if(res.ok&&res.headers.get('content-type')?.includes('text/html'))return res;
    }catch{}
    const store=await caches.open(name);
    return await store.match(index.href)||Response.error();
  })());
});

