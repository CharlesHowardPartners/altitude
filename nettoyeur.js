// Débruite un commentaire déjà enregistré, hors du circuit du micro. L'original n'est jamais touché.
// Le souffle d'une cabine est stable : on le mesure sur tout l'enregistrement, fréquence par fréquence, puis on le retire.
const N=512,PAS=128,M=N/2+1,PLANCHER=.16; // jamais plus de 16 dB retirés : la voix reste naturelle
const fen=Float32Array.from({length:N},(_,i)=>Math.sin(Math.PI*(i+.5)/N)),cs=Float32Array.from({length:N/2},(_,i)=>Math.cos(2*Math.PI*i/N)),sn=Float32Array.from({length:N/2},(_,i)=>Math.sin(2*Math.PI*i/N));
const inv=Uint16Array.from({length:N},(_,i)=>{let r=0;for(let b=1,k=N>>1;b<N;b<<=1,k>>=1)if(i&b)r|=k;return r});
function fft(re,im,sens){
  for(let i=0;i<N;i++){const j=inv[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let l=2;l<=N;l<<=1){const h=l>>1,p=N/l;for(let i=0;i<N;i+=l)for(let k=0;k<h;k++){
    const c=cs[k*p],s=-sens*sn[k*p],a=i+k,b=a+h,x=re[b]*c-im[b]*s,y=re[b]*s+im[b]*c;re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y}}
}
export function nettoyer(i16){
  const n=i16.length,T=Math.ceil((n+N)/PAS);if(n<4800)return i16.slice();
  const re=new Float32Array(N),im=new Float32Array(N),charge=t=>{const d=t*PAS-N+PAS;for(let i=0;i<N;i++){const j=d+i;re[i]=j>=0&&j<n?i16[j]/32768*fen[i]:0;im[i]=0}fft(re,im,1);return d};
  // 1. Le bruit : le niveau bas de chaque fréquence sur l'ensemble de la prise, lissé dans le temps.
  const liss=new Float32Array(M),pas=Math.max(1,Math.floor(T/1500)),lignes=[];
  for(let t=4;t<T-4;t++){charge(t);for(let k=0;k<M;k++){const p=re[k]*re[k]+im[k]*im[k];liss[k]=t===4?p:liss[k]*.8+p*.2}if(t>9&&t%pas===0)lignes.push(liss.slice())}
  const bruit=new Float32Array(M),col=new Float32Array(lignes.length);
  for(let k=0;k<M;k++){for(let i=0;i<col.length;i++)col[i]=lignes[i][k];col.sort();bruit[k]=col[Math.floor(col.length*.12)]*1.7+1e-12}
  // 2. Le tri : chaque fréquence est baissée selon la part de bruit qu'elle contient.
  const out=new Float32Array(n),g=new Float32Array(M).fill(1),av=new Float32Array(M);
  for(let t=0;t<T;t++){
    const d=charge(t);
    for(let k=0;k<M;k++){const post=(re[k]*re[k]+im[k]*im[k])/bruit[k],prio=.96*av[k]+.04*Math.max(0,post-1),w=prio/(1+prio);g[k]=Math.max(PLANCHER,w);av[k]=w*w*post}
    for(let k=0;k<M;k++){const v=(g[Math.max(0,k-1)]+2*g[k]+g[Math.min(M-1,k+1)])/4;re[k]*=v;im[k]*=v;if(k&&k<N/2){re[N-k]*=v;im[N-k]*=v}}
    fft(re,im,-1);for(let i=0;i<N;i++){const j=d+i;if(j>=0&&j<n)out[j]+=re[i]/N*fen[i]*(2*PAS/N)}
  }
  return niveler(out);
}
// Remise à niveau : une voix trop basse est remontée, sans saturer.
function niveler(o){
  let pic=0;for(const v of o)pic=Math.max(pic,Math.abs(v));const gain=pic>.002?Math.min(6,Math.max(1,.8/pic)):1,r=new Int16Array(o.length);
  for(let i=0;i<o.length;i++)r[i]=Math.max(-1,Math.min(1,o[i]*gain))*32767;return r;
}
// Version poussée : un petit réseau de neurones entraîné à séparer la voix du bruit. Bien plus long à calculer.
let Filtre;const RETARD=384,PART=.12; // 12 % du son d'origine restent mélangés pour ne perdre aucun mot
export async function pousser(i16,wasmBinary){
  if(!Filtre){
    globalThis.sampleRate=16000;globalThis.registerProcessor=(n,c)=>Filtre=c;
    globalThis.AudioWorkletProcessor=class{constructor(){this.port={addEventListener(){},start(){},postMessage:m=>this.port.dit?.(m)}}};
    await import('./vendor/gtcrn.js');
  }
  const f=new Filtre({processorOptions:{maxChannels:1,wasmBinary}});
  await new Promise((ok,ko)=>{f.port.dit=ok;setTimeout(ko,20000,Error('filtre indisponible'))});
  const n=i16.length,out=new Float32Array(n),e=new Float32Array(128),s=new Float32Array(128);let avant=0,apres=0;
  for(let i=0;i<n+RETARD;i+=128){
    for(let k=0;k<128;k++)e[k]=(i16[i+k]||0)/32768;
    f.process([[e]],[[s]]);
    for(let k=0;k<128;k++){const j=i+k-RETARD;if(j<0||j>=n)continue;const b=i16[j]/32768,v=s[k]*(1-PART);avant=Math.max(avant,Math.abs(b));apres=Math.max(apres,Math.abs(v));out[j]=v+b*PART}
  }
  f.destroy();
  return avant>.03&&apres<avant*.12?nettoyer(i16):niveler(out); // voix effacée par erreur : retour au filtre léger
}
if(globalThis.WorkerGlobalScope)onmessage=async({data})=>{
  try{
    const a=new Int16Array(data.pcm),r=data.mode==='pousse'?await pousser(a,await (await fetch(new URL('./vendor/gtcrn.wasm',import.meta.url))).arrayBuffer()):nettoyer(a);
    postMessage({id:data.id,pcm:r.buffer},[r.buffer]);
  }catch(e){postMessage({id:data.id,erreur:String(e?.message||e)})}
};
