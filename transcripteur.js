import {MODELES,CACHE_MODELE,cle} from './modeles.js';
import {pipeline,env} from './vendor/transformers.min.js';
env.allowLocalModels=false;env.useBrowserCache=false;env.useWasmCache=false;env.useCustomCache=true;
env.customCache={
  async match(k){k=typeof k==='string'?k:k.url;const m=k.match(/(onnx-community\/[^/]+)\/resolve\/[^/]+\/(.+)$/);if(!m)return;return (await caches.open(CACHE_MODELE)).match(cle(m[1],m[2]))},
  async put(){}
};
env.fetch=async()=>new Response('',{status:404}); // jamais de réseau ici
const w=env.backends.onnx.wasm;w.proxy=false;
w.wasmPaths={mjs:new URL('./vendor/ort-wasm-simd-threaded.asyncify.mjs',import.meta.url).href,wasm:new URL('./vendor/ort-wasm-simd-threaded.asyncify.wasm',import.meta.url).href};
w.numThreads=self.crossOriginIsolated?Math.min(4,Math.max(1,(navigator.hardwareConcurrency||2)-1)):1;
let asr,actif;
const SR=16000;
const niveau=(a,d,f)=>{let s=0;for(let i=d;i<f;i++)s+=a[i]*a[i];return Math.sqrt(s/Math.max(1,f-d))};
// Coupe dans les silences, jamais au milieu d'un mot : morceaux de 28 s au plus.
function morceaux(a){
  const r=[];let d=0;const pas=SR/5;
  while(a.length-d>28*SR){let mieux=d+28*SR,min=1e9;for(let p=d+16*SR;p<d+28*SR-pas;p+=pas/2){const n=niveau(a,p,p+pas);if(n<min){min=n;mieux=p+pas/2}}r.push([d,mieux]);d=mieux}
  r.push([d,a.length]);return r;
}
const FANTOMES=/^\W*(sous-titr|merci d'avoir regardé|abonnez-vous|amara\.org|❤|\[?musique\]?\W*$)/i;
const nettoie=t=>{t=t.replace(/\s+/g,' ').trim();if(FANTOMES.test(t))return '';return t.replace(/(\b.{4,60}?)(?:[\s,.]+\1){3,}/gi,'$1')};
onmessage=async({data})=>{
  try{
    if(actif!==data.modele){await asr?.dispose?.();asr=null;asr=await pipeline('automatic-speech-recognition',MODELES[data.modele].id,{dtype:'q8',device:'wasm'});actif=data.modele}
    const i16=new Int16Array(data.pcm),a=new Float32Array(i16.length);let pic=0;
    for(let i=0;i<a.length;i++){a[i]=i16[i]/32768;const v=Math.abs(a[i]);if(v>pic)pic=v}
    if(pic>.002&&pic<.5){const g=Math.min(12,.6/pic);for(let i=0;i<a.length;i++)a[i]*=g}
    const ms=morceaux(a);let texte='';const t0=performance.now();
    for(let k=0;k<ms.length;k++){
      const [d,f]=ms[k];
      if(f-d>SR*.3&&niveau(a,d,f)>.002){const r=await asr(a.slice(d,f),{language:'french',task:'transcribe'});const t=nettoie(r.text||'');if(t)texte+=(texte?' ':'')+t}
      postMessage({id:data.id,avance:(k+1)/ms.length,texte});
    }
    postMessage({id:data.id,fini:true,texte,secondes:(performance.now()-t0)/1000,fils:w.numThreads});
  }catch(e){postMessage({id:data.id,erreur:String(e?.message||e)})}
};
