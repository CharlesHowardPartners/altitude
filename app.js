import {relief} from './relief.js';
import {MODELES,present,charger,poids} from './modeles.js';
import {zip,word,wav} from './exporter.js';
import {inserer,suivre,extrait} from './texte.js';
const $=i=>document.getElementById(i),ls=localStorage;
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const mmss=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const p2=n=>String(n).padStart(2,'0');
const nomPage=p=>p?`Page ${p}`:'Général';
const pluriel=(n,m)=>`${n} ${m}${n>1?'s':''}`;
const autonome=()=>matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
const iPhone=/iPhone|iPad/.test(navigator.userAgent);
const r=relief($('relief'));if(location.hostname==='localhost')window.bandes=r.bandes; // essais seulement

/* ---------- Mémoire du téléphone ---------- */
const base=await new Promise((ok,ko)=>{
  const q=indexedDB.open('altitude',1);
  q.onupgradeneeded=()=>{const b=q.result;b.createObjectStore('dossiers',{keyPath:'id'});b.createObjectStore('notes',{keyPath:'id'});b.createObjectStore('son',{keyPath:['id','n']});b.createObjectStore('pcm',{keyPath:['id','n']});b.createObjectStore('net',{keyPath:'id'})};
  q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error)});
const fin=t=>new Promise((ok,ko)=>{t.oncomplete=()=>ok();t.onerror=t.onabort=()=>ko(t.error)});
const poser=(s,v)=>{const t=base.transaction(s,'readwrite');t.objectStore(s).put(v);return fin(t)};
const tous=(s,k)=>new Promise((ok,ko)=>{const q=base.transaction(s).objectStore(s).getAll(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error)});
const plage=id=>IDBKeyRange.bound([id,0],[id,Infinity]);
const effacer=(s,k)=>{const t=base.transaction(s,'readwrite');t.objectStore(s).delete(k);return fin(t)};
const purger=async id=>{await effacer('notes',id);await effacer('son',plage(id));await effacer('pcm',plage(id));await effacer('net',id)};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

let dossiers=await tous('dossiers'),notes=await tous('notes');
// Une prise coupée net (batterie, fermeture) est retrouvée ici.
for(const n of [...notes]){
  const mere=n.parent&&notes.find(m=>m.id===n.parent);
  if(n.supprime||(n.parent&&(!mere||mere.supprime))){await purger(n.id);notes=notes.filter(m=>m!==n);continue}
  if(n.etat==='prise'){
    const q=await tous('pcm',plage(n.id)),duree=q.reduce((a,b)=>a+b.data.byteLength,0)/32000;
    if(duree<.6){await purger(n.id);notes=notes.filter(m=>m!==n)}
    else{n.duree=duree;n.etat='attente';await poser('notes',n);setTimeout(()=>toast(`Commentaire interrompu retrouvé : ${nomPage(n.page).toLowerCase()}`),900)}
  }
  if(n.etat==='encours'&&n.essais>=2){ // le téléphone a fermé l'application deux fois sur ce commentaire : version plus légère
    if((ls['altitude.modele']||'precis')==='precis'&&await present('rapide')){ls['altitude.modele']='rapide';n.essais=0;n.etat='attente';setTimeout(()=>toast('Version légère activée, le téléphone manquait de mémoire'),900)}
    else n.etat='erreur';
    await poser('notes',n);
  }else if(n.etat==='encours'||(n.etat==='erreur'&&!(n.essais>=2))){n.etat='attente';await poser('notes',n)}
}
if(!dossiers.length){const d={id:uid(),nom:'Ma proposition',cree:Date.now(),page:1};await poser('dossiers',d);dossiers=[d]}
let dossier=dossiers.find(d=>d.id===ls['altitude.dossier'])||dossiers[0];
const ajouts=n=>notes.filter(m=>m.parent===n.id&&!m.supprime).sort((a,b)=>a.cree-b.cree);
const miennes=(d=dossier)=>notes.filter(n=>n.dossier===d.id&&!n.supprime&&!n.parent).sort((a,b)=>a.page-b.page||a.cree-b.cree);

/* ---------- Messages ---------- */
let minuteur;
function toast(t,action,fn){
  const b=$('toast');clearTimeout(minuteur);if(b.matches(':popover-open'))b.hidePopover();
  (document.querySelector('dialog[open]')||document.body).append(b); // sinon inactif sous un tiroir ouvert
  b.replaceChildren(el('span','',t));
  if(action){const k=el('button','',action);k.onclick=()=>{b.hidePopover();fn()};b.append(k)}
  b.showPopover();minuteur=setTimeout(()=>b.matches(':popover-open')&&b.hidePopover(),action?6000:2600);
}
let enListe=false,lu=null,cible=null,sieste,ouvrier=null,encours=null,pret=false,progres=0;
const alerte=t=>{if($('alerte').textContent===(t||''))return;$('alerte').hidden=!t;$('alerte').textContent=t||''};

/* ---------- Page ---------- */
function afficher(sens){
  const p=dossier.page,ici=miennes().filter(n=>n.page===p),num=$('num');
  num.textContent=p||'Général';num.className=p?'':'mot-long';$('mot-page').style.visibility=p?'':'hidden';
  if(sens){void num.offsetWidth;num.classList.add(sens>0?'av':'re')}
  $('b-moins').disabled=!p;
  $('sous-page').textContent=ici.length?pluriel(ici.length,'commentaire'):'Aucun commentaire';
  $('nom-dossier').textContent=dossier.nom;$('compte').textContent=miennes().length;
  if(!sens){rendreNotes();majFile();barre()}
}
function page(p){p=Math.max(0,Math.min(999,p));if(prise||p===dossier.page)return;const s=p-dossier.page;dossier.page=p;poser('dossiers',dossier);afficher(s)}
$('b-plus').onclick=()=>page(dossier.page+1);$('b-moins').onclick=()=>page(dossier.page-1);
{
  let x0=null,glisse=false;const z=$('zone-page');
  z.addEventListener('pointerdown',e=>{x0=e.clientX;glisse=false});
  z.addEventListener('pointerup',e=>{if(x0==null)return;const d=e.clientX-x0;x0=null;if(Math.abs(d)>44&&!e.target.closest('.fleche')){glisse=true;page(dossier.page+(d<0?1:-1))}});
  $('numero').onclick=()=>{if(glisse||prise)return;$('i-page').value=dossier.page||'';ouvrir('d-page');$('i-page').select()};
}
$('f-page').onsubmit=e=>{e.preventDefault();const v=parseInt($('i-page').value,10);if(v>0){page(v);$('d-page').close()}};
$('b-general').onclick=()=>{page(0);$('d-page').close()};

/* ---------- Micro ---------- */
let mic=null,prise=null,occupe=false,repos,verrou=null;
const ticks=$('ticks');
for(let i=0;i<60;i++){const l=document.createElementNS('http://www.w3.org/2000/svg','line');for(const [k,v] of Object.entries({x1:80,x2:80,y1:4,y2:i%5?11:15,transform:`rotate(${i*6} 80 80)`}))l.setAttribute(k,v);ticks.append(l)}
const nomMicro=l=>/AU05|vibe/i.test(l)?'Vibe Key':(l||'téléphone').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i,'');
async function armer(){
  clearTimeout(repos);
  if(mic&&mic.piste.readyState==='live'&&mic.ctx.state==='running')return mic;
  await desarmer();
  const ctx=new (window.AudioContext||window.webkitAudioContext)(),reprise=ctx.resume();
  const reglages={echoCancellation:false,noiseSuppression:true,autoGainControl:true},voulu=ls['altitude.micro'];
  const modules=ctx.audioWorklet.addModule('capture.js');modules.catch(()=>{});
  let flux;
  try{
    try{flux=await navigator.mediaDevices.getUserMedia({audio:voulu?{...reglages,deviceId:{exact:voulu}}:reglages})}
    catch(e){if(voulu&&/Overconstrained|NotFound/.test(e.name)){delete ls['altitude.micro'];flux=await navigator.mediaDevices.getUserMedia({audio:reglages})}else throw e}
    await reprise;await modules;
  }catch(e){flux?.getTracks().forEach(t=>t.stop());ctx.close();throw e}
  const src=ctx.createMediaStreamSource(flux),an=ctx.createAnalyser();
  an.fftSize=2048;an.smoothingTimeConstant=.5;an.minDecibels=-88;an.maxDecibels=-22;
  const f1=ctx.createBiquadFilter(),f2=ctx.createBiquadFilter();f1.type=f2.type='lowpass';f1.frequency.value=f2.frequency.value=Math.min(7200,ctx.sampleRate*.45);
  const grave=ctx.createBiquadFilter();grave.type='highpass';grave.frequency.value=115; // grondement de la cabine
  const cap=new AudioWorkletNode(ctx,'capture',{channelCount:1,channelCountMode:'explicit'}),nul=ctx.createGain();nul.gain.value=0;
  src.connect(an);src.connect(grave).connect(f1).connect(f2).connect(cap).connect(nul).connect(ctx.destination);
  const m=mic={ctx,flux,cap,piste:flux.getAudioTracks()[0],entendu:0};
  cap.port.onmessage=e=>{
    const d=e.data;
    if(d.pic!=null){if(d.pic>.006)m.entendu=performance.now();$('b-rec').style.setProperty('--v',Math.min(1,d.pic*1.6).toFixed(2));m.surNiveau?.(d.pic)}
    if(d.pcm&&prise)prise.ecrire('pcm',d.pcm);
    if(d.fin)m.vide?.();
  };
  m.piste.onended=()=>interruption('Le micro a été débranché.');
  m.piste.onmute=()=>setTimeout(()=>m.piste.muted&&interruption('Le micro a été coupé par le téléphone.'),1200);
  ctx.onstatechange=()=>{if(ctx.state==='interrupted'||ctx.state==='suspended')interruption('Le téléphone a repris le micro.')};
  r.brancher(an);$('micro-nom').textContent='Micro : '+nomMicro(m.piste.label);ls['altitude.micro.nom']=m.piste.label;
  return m;
}
async function desarmer(){
  clearTimeout(repos);const m=mic;mic=null;r.brancher(null);$('b-rec').style.setProperty('--v',0);if(!m)return;
  m.piste.onended=m.piste.onmute=m.ctx.onstatechange=null;m.flux.getTracks().forEach(t=>t.stop());await m.ctx.close().catch(()=>{});
}
async function interruption(t){if(prise){await arreter();alerte(t+' Ce que tu as dit est enregistré.');setTimeout(()=>!prise&&alerte(),7000)}await desarmer()}
function erreurMicro(e){
  alerte(e.name==='NotAllowedError'?"L'accès au micro est refusé. Autorise-le dans les réglages de Safari, puis rouvre l'application.":e.name==='NotFoundError'?'Aucun micro trouvé.':'Le micro ne répond pas. Débranche-le, rebranche-le, puis réessaie.');
  setTimeout(()=>!prise&&alerte(),8000);
}

/* ---------- Prise de parole ---------- */
let remplace=null;
async function demarrer(ici=null){
  if(prise||occupe)return;occupe=true;alerte();$('lecteur').pause();lu=null;if(ici)remplace=null;
  let m;try{m=await armer()}catch(e){occupe=false;if(ici)toast("Le micro ne répond pas ou n'est pas autorisé");return erreurMicro(e)}
  const n={id:uid(),dossier:dossier.id,page:dossier.page,cree:Date.now(),duree:0,texte:'',etat:'prise',mime:''};
  if(ici){const m=notes.find(m=>m.id===ici.id);Object.assign(n,{parent:m.id,page:m.page,dossier:m.dossier,de:ici.de,a:ici.a});document.activeElement?.blur()}
  const compte={son:0,pcm:0};let suite=poser('notes',n),panne=false;
  const ecrire=(s,data)=>{const k=compte[s]++;suite=suite.then(()=>poser(s,{id:n.id,n:k,data})).catch(()=>{panne=true})};
  let mr=null;
  try{const t=['audio/mp4','audio/webm;codecs=opus'].find(t=>window.MediaRecorder?.isTypeSupported(t));if(t){mr=new MediaRecorder(m.flux,{mimeType:t,audioBitsPerSecond:64000});n.mime=t.split(';')[0]}}catch{}
  const p=prise={n,ecrire,debut:performance.now(),mr,reperes:ici?extrait(notes.find(m=>m.id===ici.id).texte,ici.de,ici.a):''};m.entendu=performance.now()-1500;
  if(mr){
    let conv=Promise.resolve();
    mr.ondataavailable=e=>{if(e.data.size)conv=conv.then(()=>e.data.arrayBuffer()).then(b=>ecrire('son',b))};
    p.finSon=new Promise(ok=>{mr.onstop=()=>conv.then(ok);mr.onerror=()=>conv.then(ok)});mr.start(1000);
  }
  p.attendre=async()=>{let s;do{s=suite;await s}while(s!==suite)};
  m.cap.port.postMessage('rec');
  document.body.classList.add('feu');r.feu(true);$('b-rec').setAttribute('aria-pressed','true');$('b-rec').setAttribute('aria-label',"Arrêter l'enregistrement");
  $('chrono').textContent='0:00';barre();
  p.horloge=setInterval(()=>{
    const s=(performance.now()-p.debut)/1000,k=Math.floor(s)%60+1;$('chrono').textContent=mmss(s);if(n.parent)$('b-ici').textContent=`Terminer, ${mmss(s)}`;
    [...ticks.children].forEach((l,i)=>l.classList.toggle('on',i<k));
    const mot=panne?"Le téléphone n'arrive plus à enregistrer. Libère de la place.":performance.now()-m.entendu>4500?"Je n'entends rien. Vérifie le micro.":'';
    alerte(mot);if(n.parent)$('t-ici').textContent=mot||p.reperes;
  },200);
  navigator.wakeLock?.request('screen').then(v=>prise===p?verrou=v:v.release()).catch(()=>{});
  occupe=false;
}
async function arreter(){
  const p=prise,m=mic;if(!p||p.fin)return;p.fin=true;occupe=true;clearInterval(p.horloge);
  const duree=(performance.now()-p.debut)/1000;
  const vide=new Promise(ok=>{m.vide=ok;setTimeout(ok,800)});m.cap.port.postMessage('stop');
  if(p.mr&&p.mr.state!=='inactive')p.mr.stop();
  document.body.classList.remove('feu');r.feu(false);$('b-rec').setAttribute('aria-pressed','false');$('b-rec').setAttribute('aria-label','Enregistrer un commentaire');
  [...ticks.children].forEach(l=>l.classList.remove('on'));$('chrono').textContent='Appuie et parle';alerte();
  await vide;if(p.finSon)await Promise.race([p.finSon,new Promise(ok=>setTimeout(ok,2500))]);await p.attendre();
  verrou?.release().catch(()=>{});verrou=null;
  const n=p.n;n.duree=duree;prise=null;occupe=false;repos=setTimeout(desarmer,90000);
  barre();if(duree<.7){await purger(n.id);toast('Trop court, rien gardé');return}
  n.etat='attente';await poser('notes',n);notes.push(n);
  if(remplace){const v=notes.find(m=>m.id===remplace);remplace=null;if(v){v.supprime=true;await poser('notes',v)}}
  afficher();if(n.parent)rendreNotes();else toast(`${nomPage(n.page)}, ${mmss(duree)} enregistré`);traiter();
}
$('b-rec').onclick=()=>prise?arreter():demarrer();
document.addEventListener('visibilitychange',()=>{if(document.hidden)interruption("L'application est passée en arrière-plan.")});

/* ---------- Touches du Vibe Key ---------- */
const touches=JSON.parse(ls['altitude.touches']||'{}');let apprend=null,appui=null;
const code=e=>e.code&&e.code!=='Unidentified'?e.code:`${e.key}/${e.keyCode}`;
addEventListener('keydown',e=>{
  const k=code(e);
  if(apprend){
    e.preventDefault();if(k==='Escape'){apprend=null;return checks()}
    for(const a in touches)if(touches[a]===k)delete touches[a];
    touches[apprend]=k;ls['altitude.touches']=JSON.stringify(touches);apprend=null;toast('Touche reconnue');return checks();
  }
  if(e.repeat){if(k===touches.rec)e.preventDefault();return}
  if(enListe&&k===touches.rec&&(prise||cible)){e.preventDefault();if(prise)arreter();else{appui={k,t:performance.now()};demarrer(cible)}return}
  if(document.querySelector('dialog[open]')||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(k===(touches.suivante||'ArrowRight')){e.preventDefault();return page(dossier.page+1)}
  if(k===(touches.precedente||'ArrowLeft')){e.preventDefault();return page(dossier.page-1)}
  const surBouton=e.target.tagName==='BUTTON'&&e.target.id!=='b-rec';
  if(touches.rec?k===touches.rec:!surBouton&&/^(Space|Enter|NumpadEnter|MediaPlayPause|F\d+)$/.test(k)){e.preventDefault();if(prise)arreter();else{appui={k,t:performance.now()};demarrer()}}
});
// Touche maintenue pendant qu'on parle : la relâcher arrête la prise.
addEventListener('keyup',e=>{
  if(!appui||code(e)!==appui.k)return;e.preventDefault();const long=performance.now()-appui.t>900;appui=null;
  if(long){const f=()=>occupe?setTimeout(f,120):prise&&arreter();f()}
});

/* ---------- Transcription ---------- */
const modele=()=>ls['altitude.modele']||'precis';
let nettoie=null;
const bruit=()=>ls['altitude.bruit']||'leger',decale=()=>ls['altitude.quand']==='tard';
const aNettoyer=()=>bruit()==='aucun'?[]:notes.filter(n=>!n.supprime&&n.etat!=='prise'&&n.net!==bruit()&&n.rate!==bruit());
async function nettoyer(){
  if(nettoie||prise)return;const n=aNettoyer()[0],mode=bruit();if(!n)return majFile();
  nettoie=n;majFile();const w=new Worker('nettoyeur.js',{type:'module'});
  try{
    const pcm=await new Blob((await tous('pcm',plage(n.id))).map(b=>b.data)).arrayBuffer();
    const d=await new Promise((ok,ko)=>{w.onmessage=e=>e.data.pcm?ok(e.data.pcm):ko(Error(e.data.erreur));w.onerror=e=>ko(Error(e.message||'filtre'));w.postMessage({id:n.id,mode,pcm},[pcm])});
    await poser('net',{id:n.id,data:d});n.net=mode;
  }catch(e){console.error('filtre',e.message);n.rate=mode} // l'original reste disponible
  w.terminate();if(notes.includes(n))await poser('notes',n);nettoie=null;if($('d-envoi').open&&!aNettoyer().length)preparer();nettoyer();
}
let feuVert=false; // en décalé, la transcription attend qu'on la demande
async function traiter(){
  nettoyer();
  if(encours||prise||!pret||(decale()&&!feuVert))return majFile();
  const n=notes.filter(n=>n.etat==='attente'&&!n.supprime).sort((a,b)=>a.cree-b.cree)[0];clearTimeout(sieste);
  if(!n){feuVert=false;sieste=setTimeout(()=>{if(!encours){ouvrier?.terminate();ouvrier=null}},45000);return majFile()} // rend la mémoire au téléphone
  encours=n;progres=0;n.etat='encours';n.essais=(n.essais||0)+1;await poser('notes',n);
  const q=await tous('pcm',plage(n.id)),pcm=new Uint8Array(q.reduce((a,b)=>a+b.data.byteLength,0));let o=0;
  for(const b of q){pcm.set(new Uint8Array(b.data),o);o+=b.data.byteLength}
  if(!ouvrier){ouvrier=new Worker('transcripteur.js',{type:'module'});ouvrier.onmessage=recu;ouvrier.onerror=e=>recu({data:{id:encours?.id,erreur:e.message||'moteur indisponible'}})}
  ouvrier.postMessage({id:n.id,modele:modele(),pcm:pcm.buffer},[pcm.buffer]);rendreNotes();majFile();
}
async function recu({data}){
  const n=encours;if(!n||data.id!==n.id)return;
  if(data.erreur){
    n.etat='erreur';n.erreur=data.erreur;ouvrier?.terminate();ouvrier=null;encours=null;await poser('notes',n);
    console.error('transcription',data.erreur);rendreNotes();majFile();return;
  }
  progres=data.avance||progres;
  if(data.fini){
    n.texte=data.texte;n.etat='fait';n.essais=0;n.vitesse=data.secondes/n.duree;n.fils=data.fils;encours=null;await poser('notes',n);
    if(n.parent)await placer(n);
    rendreNotes();majFile();barre();if($('d-envoi').open)preparer();return traiter();
  }
  majFile();
}
function majFile(){
  const reste=miennes().flatMap(n=>[n,...ajouts(n)]).filter(n=>n.etat!=='fait').length,b=$('file'),sales=aNettoyer().length;b.hidden=!reste&&!sales;if(b.hidden)return;
  if(!reste){b.replaceChildren(el('span','',`Débruitage ${bruit()==='pousse'?'poussé':'léger'} en cours, ${pluriel(sales,'commentaire')} à finir.`));return}
  b.replaceChildren(el('span','',!pret?"La transcription n'est pas encore chargée sur ce téléphone. Tes audios sont gardés.":encours?`Transcription en cours, ${pluriel(reste,'commentaire')} à finir. Garde l'écran allumé.`:`${pluriel(reste,'commentaire')} sans texte. L'audio est gardé.`));
  if(pret&&!encours&&!prise&&decale()){const k=el('button','mini vif','Transcrire maintenant');k.onclick=()=>{feuVert=true;traiter()};b.append(k)}
  if(encours){const j=el('div','jauge'),i=el('i');i.style.width=Math.max(4,progres*100)+'%';j.append(i);b.append(j)}
}

/* ---------- Dicter à un endroit du texte ---------- */
// Tout changement de texte décale les ajouts qui attendent encore leur transcription.
async function ecrireTexte(m,nouveau,sauf){
  for(const a of [...ajouts(m),prise?.n].filter(a=>a&&a.parent===m.id&&a!==sauf&&a.etat!=='fait')){a.de=suivre(m.texte,nouveau,a.de);a.a=suivre(m.texte,nouveau,a.a);if(a.etat!=='prise')await poser('notes',a)}
  if(cible?.id===m.id&&document.activeElement?.tagName!=='TEXTAREA'){cible.de=suivre(m.texte,nouveau,cible.de);cible.a=suivre(m.texte,nouveau,cible.a)}
  m.texte=nouveau;await poser('notes',m);
}
async function placer(n){
  const m=notes.find(m=>m.id===n.parent);if(!m||m.supprime)return;
  if(!n.texte){toast("Aucune parole reconnue, le texte n'a pas changé");return rendreNotes(true)}
  const avant=m.texte,x=inserer(avant,n.de,n.a,n.texte);
  await ecrireTexte(m,x.texte,n);rendreNotes(true);
  const t=document.querySelector(`#notes textarea[data-id="${m.id}"]`);
  if(t&&!prise){cible={id:m.id,de:x.fin,a:x.fin};t.closest('.note').classList.add('neuf')}
  barre();
  toast(`${n.a>n.de?'Passage remplacé':'Ajout inséré'}, ${nomPage(m.page).toLowerCase()}`,'Annuler',async()=>{n.supprime=true;await poser('notes',n);await ecrireTexte(m,avant);cible=null;rendreNotes(true);barre()});
}
function barre(){
  const n=prise?.n,b=$('b-ici'),m=cible&&notes.find(m=>m.id===cible.id&&!m.supprime);
  $('ici').hidden=!miennes().some(n=>n.etat==='fait')&&!n;
  $('ici').classList.toggle('actif',!!n);
  if(n){$('t-ici').textContent=prise.reperes||`Enregistrement, ${nomPage(n.page).toLowerCase()}`;b.textContent='Terminer';b.disabled=false;return}
  b.disabled=!m;b.textContent=m&&cible.a>cible.de?'Redicter ce passage':'Dicter ici';
  $('t-ici').textContent=m?extrait(m.texte,cible.de,cible.a):"Touche le texte là où tu veux dicter.";
}
document.addEventListener('selectionchange',()=>{const t=document.activeElement;if(t?.matches?.('#notes textarea')){cible={id:t.dataset.id,de:t.selectionStart,a:t.selectionEnd};barre()}});
$('b-ici').addEventListener('pointerdown',e=>e.preventDefault()); // garde le curseur en place
$('b-ici').onclick=()=>prise?arreter():cible&&demarrer(cible);

/* ---------- Relire ---------- */
// L'audio débruité d'abord ; à défaut l'original du micro ; à défaut le secours.
async function audio(n){
  const net=bruit()!=='aucun'&&(await tous('net',IDBKeyRange.only(n.id)))[0];if(net)return wav([net.data]);
  const s=await tous('son',plage(n.id));return s.length?new Blob(s.map(b=>b.data),{type:n.mime}):wav((await tous('pcm',plage(n.id))).map(b=>b.data))}
function rendreNotes(force){
  if(!force&&document.activeElement?.closest('#notes textarea'))return;
  const z=$('notes'),l=miennes();
  if(!l.length)return z.replaceChildren(el('p','vide',"Rien pour l'instant. Choisis une page, appuie sur le bouton rond et parle."));
  const g=new Map;l.forEach(n=>g.set(n.page,[...(g.get(n.page)||[]),n]));
  z.replaceChildren(...[...g].map(([p,ns])=>{const s=el('section','groupe'),c=el('div');s.dataset.page=p;s.append(el('div','p'+(p?'':' gen'),p||'Général'),c);ns.forEach(n=>c.append(carte(n)));return s}));
}
function carte(n){
  const c=el('article','note');
  if(n.etat==='fait'){
    const t=el('textarea');t.value=n.texte;t.rows=1;t.placeholder='Aucune parole reconnue. Écoute l’audio.';t.setAttribute('aria-label',`Texte du commentaire, ${nomPage(n.page)}`);
    const h=()=>{if(!CSS.supports('field-sizing','content')){t.style.height='auto';t.style.height=t.scrollHeight+'px'}};
    t.dataset.id=n.id;t.oninput=()=>{h();ecrireTexte(n,t.value)};t.addEventListener('select',()=>{cible={id:n.id,de:t.selectionStart,a:t.selectionEnd};barre()});for(const v of ['click','keyup','input'])t.addEventListener(v,()=>{cible={id:n.id,de:t.selectionStart,a:t.selectionEnd};barre()});requestAnimationFrame(h);c.append(t);
    for(const a of ajouts(n).filter(a=>a.etat!=='fait')){const l=el('p','attente petit',a.etat==='erreur'?"Un ajout n'a pas pu être transcrit. L'audio est gardé. ":`Ajout de ${mmss(a.duree)} en cours de transcription…`);if(a.etat==='erreur'){const k=el('button','mini vif','Réessayer');k.onclick=()=>{a.etat='attente';rendreNotes();traiter()};l.append(k)}c.append(l)}
  }else c.append(el('p','attente',n.etat==='encours'?'Transcription en cours…':n.etat==='erreur'?"La transcription a échoué. L'audio est intact.":'En attente de transcription'));
  const o=el('div','outils'),b=(t,f,v)=>{const k=el('button','mini'+(v?' vif':''),t);k.onclick=f;o.append(k)};
  b(lu===n.id?'Arrêter':'Écouter',()=>ecouter(n),1);
  if(n.etat==='erreur')b('Réessayer',()=>{n.etat='attente';rendreNotes();traiter()});
  b('Refaire',()=>{remplace=n.id;dossier.page=n.page;poser('dossiers',dossier);afficher();monter();toast("Appuie et parle, l'ancien sera remplacé",'Annuler',()=>remplace=null)});
  b('Supprimer',async()=>{n.supprime=true;await poser('notes',n);rendreNotes();majFile();afficher();const net=setTimeout(async()=>{for(const m of notes.filter(m=>m===n||m.parent===n.id)){if(m===encours||m===nettoie)return;await purger(m.id);notes=notes.filter(x=>x!==m)}},8000);toast('Commentaire supprimé','Annuler',async()=>{clearTimeout(net);delete n.supprime;await poser('notes',n);rendreNotes();afficher();traiter()})});
  o.append(el('span','heure',mmss(n.duree)));c.append(o);return c;
}
async function ecouter(n){
  const a=$('lecteur');if(lu===n.id){a.pause();lu=null;return rendreNotes()}
  await desarmer();
  const file=[n,...ajouts(n)];lu=n.id;rendreNotes();
  const suite=async()=>{const x=file.shift();if(!x){lu=null;return rendreNotes()}if(a.src)URL.revokeObjectURL(a.src);a.src=URL.createObjectURL(await audio(x));a.play().catch(()=>{lu=null;rendreNotes();toast('Lecture impossible')})};
  a.onended=suite;await suite();
}
// La liste vit sous le cockpit : on y descend en faisant défiler.
const defile=$('defile'),monter=()=>defile.scrollTo({top:0,behavior:'smooth'});
defile.addEventListener('scroll',()=>{
  const v=defile.scrollTop>defile.clientHeight*.45;r.montrer(defile.scrollTop<defile.clientHeight*.86);if(v===enListe)return;
  enListe=v;document.body.classList.toggle('en-liste',v);barre();
  if(!v){cible=null;document.activeElement?.blur()} // les touches du Vibe Key reviennent à l'enregistrement
},{passive:true});
$('b-liste').onclick=()=>{const g=document.querySelector(`.groupe[data-page="${dossier.page}"]`);(g?.previousElementSibling?g:$('liste')).scrollIntoView({behavior:'smooth',block:'start'})};
$('b-haut').onclick=monter;

/* ---------- Envoyer ---------- */
let colis=null,lot=0;
const propre=s=>s.replace(/[\\/:*?"<>|]+/g,' ').trim()||'Proposition';
const quoi=()=>document.querySelector('[name=quoi]:checked').value;
const ext=a=>a.type.includes('mp4')?'m4a':a.type.includes('webm')?'webm':'wav';
async function preparer(){
  const moi=++lot,l=miennes(),b=$('bilan');
  colis=null;$('b-tout').disabled=true;$('b-tout').textContent='Préparation…';
  if(!l.length){b.replaceChildren(el('p','','Aucun commentaire à envoyer.'));$('b-tout').textContent='Rien à envoyer';$('choix-quoi').hidden=true;return}
  $('choix-quoi').hidden=false;
  const manque=l.flatMap(n=>[n,...ajouts(n)]).filter(n=>n.etat!=='fait').length,rang={},sons=[],groupes=[];
  for(const n of l){
    const k=rang[n.page]=(rang[n.page]||0)+1,racine=`${n.page?'Page '+p2(n.page):'Général'} - commentaire ${k}`,noms=[],d=new Date(n.cree);
    for(const [i,m] of [n,...ajouts(n)].entries()){const a=await audio(m);if(moi!==lot)return;const f=`${racine}${i?` - ajout ${i}`:''}.${ext(a)}`;noms.push(f);sons.push({nom:f,blob:a})}
    let g=groupes.at(-1);if(!g||g.page!==n.page)groupes.push(g={page:n.page,titre:n.page?`Page ${n.page}`:'Commentaires généraux',notes:[]});
    g.notes.push({entete:`Commentaire ${k}, dicté à ${p2(d.getHours())} h ${p2(d.getMinutes())}. Audio : ${noms.join(', ')}`,
      texte:(n.etat==='fait'?(n.texte||"[Aucune parole reconnue, écouter l'audio]"):"[Non transcrit, écouter l'audio]")+(ajouts(n).some(a=>a.etat!=='fait')?"\n[Un ajout n'est pas transcrit, écouter l'audio]":'')});
  }
  const j=new Date(),base=`${propre(dossier.nom)} - ${j.getFullYear()}-${p2(j.getMonth()+1)}-${p2(j.getDate())}`,pages=groupes.filter(g=>g.page).length;
  const w=word(`Commentaires sur ${dossier.nom}`,`${j.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})}. ${pluriel(l.length,'commentaire')}${pages?` sur ${pluriel(pages,'page')}`:''}. Texte transcrit automatiquement : en cas de doute, l'audio fait foi.`,groupes);
  const octets=await Promise.all(sons.map(s=>s.blob.arrayBuffer()));if(moi!==lot)return;
  const audios=sons.map((s,i)=>({nom:'Audio/'+s.nom,data:octets[i]})),fic=(d,n,t)=>new File([d],n,{type:t});
  colis={
    tout:fic(zip([{nom:`Commentaires - ${base}.docx`,data:await w.arrayBuffer()},...audios]),`Commentaires - ${base}.zip`,'application/zip'),
    texte:fic(w,`Commentaires - ${base}.docx`,w.type),
    audio:sons.length===1?fic(octets[0],sons[0].nom,sons[0].blob.type):fic(zip(audios.map(a=>({...a,nom:a.nom.slice(6)}))),`Audios - ${base}.zip`,'application/zip')
  };
  colis.manque=manque;colis.n=l.length;bilan();
}
function bilan(){
  if(!colis)return;const q=quoi(),f=colis[q],mo=f.size/1e6,b=$('bilan'),taille=mo<.1?'moins de 0,1 Mo':mo.toLocaleString('fr-FR',{maximumFractionDigits:1})+' Mo',nb=pluriel(colis.n,'commentaire');
  b.replaceChildren(el('p','',q==='tout'?`${nb} : un Word et les audios, réunis dans un fichier de ${taille}.`:q==='texte'?`${nb} dans un Word, classés par page, ${taille}.`:`${nb} en audio, ${taille}.`));
  if(colis.manque&&q!=='audio')b.append(el('p','',`${pluriel(colis.manque,'enregistrement')} sans texte pour l'instant. ${q==='tout'?"Tu peux attendre, ou envoyer : l'audio y est.":"Attends la fin, ou joins l'audio."}`));
  $('b-tout').textContent='Envoyer';$('b-tout').disabled=false;
}
document.querySelectorAll('[name=quoi]').forEach(i=>i.onchange=bilan);
async function partager(f){
  if(!f)return;
  if(!navigator.canShare?.({files:[f]}))return telecharger(f);
  try{await navigator.share({files:[f]});toast('Fichier transmis')}catch(e){if(e.name!=='AbortError')telecharger(f)}
}
function telecharger(f){const a=el('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('Fichier enregistré dans les téléchargements')}
$('b-envoi').onclick=()=>{ouvrir('d-envoi');preparer()};
$('b-tout').onclick=()=>partager(colis?.[quoi()]);

/* ---------- Propositions ---------- */
function rendreDossiers(){
  $('liste-dossiers').replaceChildren(...dossiers.map(d=>{
    const l=el('div','ligne-dossier'+(d===dossier?' actif':'')),c=el('button','choix'),nb=miennes(d).length;
    c.append(el('b','',d.nom),el('span','',nb?pluriel(nb,'commentaire'):'Aucun commentaire'));c.onclick=()=>{choisir(d);$('d-dossiers').close()};
    const rn=el('button','mini','Renommer');
    rn.onclick=()=>{
      const i=el('input');i.value=d.nom;i.setAttribute('aria-label','Nouveau nom');
      i.onblur=()=>{const v=i.value.trim();if(v){d.nom=v;poser('dossiers',d)}rendreDossiers();afficher()};i.onkeydown=e=>{if(e.key==='Enter')i.blur()};
      l.replaceChildren(i);i.focus();i.select()};
    l.append(c,rn);
    if(dossiers.length>1&&!nb){const x=el('button','mini','Retirer');x.onclick=async()=>{await effacer('dossiers',d.id);dossiers=dossiers.filter(k=>k!==d);if(d===dossier)choisir(dossiers[0]);rendreDossiers()};l.append(x)}
    return l}));
}
function choisir(d){dossier=d;ls['altitude.dossier']=d.id;remplace=cible=null;afficher(1);rendreNotes(true);majFile();barre()}
$('b-dossier').onclick=()=>{if(prise)return;ouvrir('d-dossiers');rendreDossiers()};
$('f-dossier').onsubmit=async e=>{
  e.preventDefault();const v=$('i-dossier').value.trim();if(!v)return;
  const d={id:uid(),nom:v,cree:Date.now(),page:1};await poser('dossiers',d);dossiers.push(d);$('i-dossier').value='';choisir(d);$('d-dossiers').close()};

/* ---------- Avant le décollage ---------- */
let charge=null,essai=false,choixModele=modele();
async function etat(){
  pret=await present(modele());
  const place=await navigator.storage?.estimate?.().catch(()=>null),e={ecran:autonome(),hors:!!navigator.serviceWorker?.controller,micro:!!ls['altitude.micro.teste'],texte:pret,place};
  const faits=[e.ecran||!iPhone,e.hors,e.micro,e.texte].filter(Boolean).length;
  $('b-prep').classList.toggle('ok',faits===4);$('etat-txt').textContent=faits===4?'Prêt hors ligne':`À préparer, ${faits} sur 4`;
  return e;
}
async function checks(){
  const e=await etat();if(!$('d-prep').open)return;
  const li=(ok,t,d,...a)=>{const l=el('li',ok===true?'ok':ok===false?'ko':ok||''),c=el('div'),act=el('div','actions');c.append(el('b','',t),el('p','',d));a.filter(Boolean).forEach(x=>(x.tagName==='BUTTON'?act:c).append(x));if(act.children.length)c.append(act);l.append(el('i'),c);return l};
  const bt=(t,f,fort)=>{const b=el('button',fort?'fort':'',t);b.onclick=f;return b},L=[];
  L.push(li(e.ecran,"Sur l'écran d'accueil",e.ecran?"C'est bien l'application installée.":"Dans Safari : bouton Partager, puis « Sur l'écran d'accueil ». Ouvre ensuite Altitude depuis son icône avant de faire la suite."));
  L.push(li(e.hors,"S'ouvre sans Internet",e.hors?'Tout est gardé sur le téléphone.':"Ferme l'application et rouvre-la une fois avec Internet."));
  let sel=null;
  const dev=(await navigator.mediaDevices?.enumerateDevices?.().catch(()=>[])||[]).filter(d=>d.kind==='audioinput'&&d.label&&!/^(default|communications)$/.test(d.deviceId));
  if(dev.length>1){
    sel=el('select');sel.setAttribute('aria-label','Choisir le micro');sel.append(new Option('Micro choisi par le téléphone',''));dev.forEach(d=>sel.append(new Option(nomMicro(d.label),d.deviceId)));sel.value=ls['altitude.micro']||'';
    sel.onchange=async()=>{if(sel.value)ls['altitude.micro']=sel.value;else delete ls['altitude.micro'];delete ls['altitude.micro.teste'];await desarmer();checks()};
  }
  L.push(li(e.micro,'Micro',essai?'Parle normalement…':e.micro?`Entendu : ${nomMicro(ls['altitude.micro.teste'])}. Le bruit de fond sera filtré.`:'Branche le récepteur du Vibe Key, puis parle trois secondes.',sel,bt(essai?'Écoute en cours':e.micro?"Refaire l'essai":'Tester le micro',testerMicro,!e.micro)));
  const titre='Transcription sans Internet';
  if(charge){const j=el('div','jauge'),i=el('i');i.id='j-modele';i.style.width=charge.v*100+'%';j.append(i);L.push(li(null,titre,"Téléchargement en cours. Garde l'écran allumé.",j))}
  else{
    const actuel=choixModele===modele(),ici=await present(choixModele),nom=MODELES[choixModele].nom.toLowerCase(),autre=choixModele==='precis'?'rapide':'precis';
    L.push(li(e.texte,titre,charge===false?'Le téléchargement a été coupé. Il reprendra là où il en était.':ici?`Version ${nom} chargée.`:`Version ${nom}, ${Math.round((poids(choixModele)+(choixModele==='precis'?poids('rapide')-poids('rapide',1):0))/1e6)} Mo. À charger en Wi-Fi.`,
      !(ici&&actuel)&&bt(ici?'Utiliser celle-ci':'Charger',()=>chargerModele(choixModele),true),bt(`Voir la version ${MODELES[autre].nom.toLowerCase()}`,()=>{choixModele=autre;checks()})));
  }
  const choix=(nom,val,opts,f)=>{const g=el('div','seg');g.setAttribute('role','radiogroup');g.setAttribute('aria-label',nom);for(const [v,t] of opts){const k=el('button',v===val?'pris':'',t);k.setAttribute('role','radio');k.setAttribute('aria-checked',v===val);k.onclick=()=>{f(v);checks()};g.append(k)}return g};
  L.push(li('libre','Débruiteur',{aucun:"Le son est livré tel que le micro l'a pris.",leger:'Retire le souffle de la cabine en quelques secondes.',pousse:'Nettoie davantage, mais demande bien plus de calcul. À choisir quand rien ne presse.'}[bruit()]+" L'original est toujours gardé : tu peux changer après coup.",
    choix('Débruiteur',bruit(),[['aucun','Aucun'],['leger','Léger'],['pousse','Poussé']],v=>{ls['altitude.bruit']=v;nettoyer()})));
  L.push(li('libre','Quand transcrire',decale()?'Le téléphone enregistre seulement. Tu lances la transcription quand tu veux, depuis la liste.':'Le texte arrive peu après chaque commentaire.',
    choix('Quand transcrire',decale()?'tard':'suite',[['suite',"Au fil de l'eau"],['tard','En décalé']],v=>{ls['altitude.quand']=v;traiter()})));
  const nomT={rec:'Enregistrer',suivante:'Page suivante',precedente:'Page précédente'};
  L.push(li(touches.rec?true:null,'Touches du Vibe Key, facultatif',apprend?`Appuie sur la touche pour « ${nomT[apprend]} ».`:'Choisis une action, puis appuie sur la touche qui la commandera.',...Object.keys(nomT).map(k=>bt(nomT[k]+(touches[k]?' ✓':''),ev=>{ev.currentTarget.blur();apprend=k;checks()}))));
  if(e.place?.quota){const libre=e.place.quota-e.place.usage;L.push(li(libre>3e8,'Place disponible',`Environ ${Math.floor(libre/4.4e6/60).toLocaleString('fr-FR')} heures de dictée.`))}
  $('checks').replaceChildren(...L);
}
async function testerMicro(){
  if(essai||prise)return;essai=true;let m;const p=armer();checks();
  try{m=await p}catch(e){essai=false;checks();toast(e.name==='NotAllowedError'?'Accès au micro refusé':'Le micro ne répond pas');return}
  let max=0,forts=0;m.surNiveau=v=>{max=Math.max(max,v);if(v>.02)forts++};
  await new Promise(s=>setTimeout(s,3500));m.surNiveau=null;essai=false;
  if(forts>6){ls['altitude.micro.teste']=m.piste.label||'téléphone';toast(`${nomMicro(m.piste.label)} : je t'entends`)}
  else{delete ls['altitude.micro.teste'];toast(max<.001?"Ce micro n'envoie aucun son":'Trop faible, rapproche-toi du micro')}
  clearTimeout(repos);repos=setTimeout(desarmer,5000);checks();
}
async function chargerModele(m){
  if(charge)return;
  if(iPhone&&!autonome()){toast("Installe d'abord Altitude sur l'écran d'accueil");return}
  charge={v:0};navigator.storage?.persist?.();checks();let v;try{v=await navigator.wakeLock?.request('screen')}catch{}
  const avance=x=>{charge.v=x;const j=$('j-modele');if(j)j.style.width=x*100+'%'};
  try{await charger(m,x=>{avance(m==='precis'?x*.77:x)});if(m==='precis')await charger('rapide',x=>avance(.77+x*.23));ls['altitude.modele']=m;charge=null;toast('Transcription prête')}
  catch(e){console.error('chargement',e);charge=false}
  v?.release();await checks();if(charge===false)charge=null;await etat();traiter();
}
$('b-prep').onclick=()=>{if(prise)return;ouvrir('d-prep');checks()};
$('d-prep').addEventListener('close',()=>{apprend=null});

/* ---------- Tiroirs ---------- */
function ouvrir(id){const h=$(id).querySelector('h2');h.tabIndex=-1;h.autofocus=true;$(id).showModal()}
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.fermer').onclick=()=>d.close();
  d.addEventListener('close',()=>document.activeElement?.blur()); // les touches du Vibe Key reviennent à l'enregistrement
  d.addEventListener('click',e=>{if(e.target===d&&e.clientY<d.getBoundingClientRect().top)d.close()});
  let y=null;
  d.addEventListener('touchstart',e=>{const t=e.touches[0].clientY;y=d.scrollTop<=0&&t-d.getBoundingClientRect().top<70?t:null},{passive:true});
  d.addEventListener('touchend',e=>{if(y!=null&&e.changedTouches[0].clientY-y>70)d.close();y=null});
});

const vv=visualViewport,clavier=()=>{const b=document.documentElement.style;b.setProperty('--clavier',Math.max(0,innerHeight-vv.height-vv.offsetTop)+'px');b.setProperty('--vue',vv.height+'px')};
if(vv){vv.addEventListener('resize',clavier);vv.addEventListener('scroll',clavier);clavier()}

/* ---------- Démarrage ---------- */
afficher();$('micro-nom').textContent=ls['altitude.micro.nom']?'Dernier micro : '+nomMicro(ls['altitude.micro.nom']):'';
if('serviceWorker' in navigator){
  const sw=navigator.serviceWorker;sw.register('sw.js').catch(e=>console.error('sw',e));
  const pris=()=>sw.controller||new Promise(ok=>sw.addEventListener('controllerchange',ok,{once:true}));
  await Promise.race([pris(),new Promise(s=>setTimeout(s,8000))]);
  // Un seul rechargement, pour activer le calcul sur plusieurs cœurs.
  if(sw.controller&&!crossOriginIsolated&&!sessionStorage.iso&&!prise){sessionStorage.iso=1;location.reload()}
}
await etat();majFile();traiter();
document.documentElement.dataset.pret='1';
