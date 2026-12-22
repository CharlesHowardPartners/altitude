const V='altitude-app-3',MODELE='altitude-modele-1';
const FICHIERS=['./','index.html','app.css','app.js','relief.js','exporter.js','texte.js','modeles.js','capture.js','nettoyeur.js','vendor/gtcrn.js','vendor/gtcrn.wasm','transcripteur.js','manifest.webmanifest','picto.svg','icone-180.png','icone-192.png','icone-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FICHIERS.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('altitude-app-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
// Les en-têtes d'isolation autorisent le calcul sur plusieurs cœurs, quel que soit l'hébergeur.
const REGLES="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co; style-src 'self'; img-src 'self' data:; media-src blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const isole=r=>{if(!r||r.type==='opaque'||r.type==='error')return r;const h=new Headers(r.headers);h.set('Cross-Origin-Opener-Policy','same-origin');h.set('Cross-Origin-Embedder-Policy','require-corp');h.set('Cross-Origin-Resource-Policy','same-origin');h.set('Content-Security-Policy',REGLES);h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','no-referrer');return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h})};
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith((async()=>{
    const o={ignoreSearch:true};
    const r=await (await caches.open(V)).match(e.request.mode==='navigate'?'./':e.request,o)||await (await caches.open(MODELE)).match(e.request,o);
    return isole(r||await fetch(e.request));
  })());
});
