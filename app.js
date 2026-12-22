import {relief} from './relief.js';
import {MODELES,present,charger,poids} from './modeles.js';
import {zip,word,wav} from './exporter.js';
import {inserer,suivre,extrait,essentiel} from './texte.js';
const $=i=>document.getElementById(i),ls=localStorage;
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const mmss=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const heure=d=>d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const p2=n=>String(n).padStart(2,'0');
const nomPage=p=>p?`Chapter ${p}`:'General';
const pluriel=(n,m)=>`${n} ${m}${n>1?'s':''}`;
const autonome=()=>matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
const iPhone=/iPhone|iPad/.test(navigator.userAgent);
const r=relief($('relief'));if(location.hostname==='localhost')window.bandes=r.bandes; // essais seulement

/* ---------- Mémoire du téléphone ---------- */
const base=await new Promise((ok,ko)=>{
  const q=indexedDB.open('altitude',2);
  q.onupgradeneeded=e=>{const b=q.result;b.createObjectStore('envois',{keyPath:'id'});if(e.oldVersion)return;b.createObjectStore('dossiers',{keyPath:'id'});b.createObjectStore('notes',{keyPath:'id'});b.createObjectStore('son',{keyPath:['id','n']});b.createObjectStore('pcm',{keyPath:['id','n']});b.createObjectStore('net',{keyPath:'id'})};
  q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error)});
const fin=t=>new Promise((ok,ko)=>{t.oncomplete=()=>ok();t.onerror=t.onabort=()=>ko(t.error)});
const poser=(s,v)=>{const t=base.transaction(s,'readwrite');t.objectStore(s).put(v);return fin(t)};
const tous=(s,k)=>new Promise((ok,ko)=>{const q=base.transaction(s).objectStore(s).getAll(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error)});
const plage=id=>IDBKeyRange.bound([id,0],[id,Infinity]);
const effacer=(s,k)=>{const t=base.transaction(s,'readwrite');t.objectStore(s).delete(k);return fin(t)};
const purger=async id=>{await effacer('notes',id);await effacer('son',plage(id));await effacer('pcm',plage(id));await effacer('net',id)};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

let dossiers=await tous('dossiers'),notes=await tous('notes'),coupee=null;
// Une prise coupée net (batterie, fermeture) est retrouvée ici.
for(const n of [...notes]){
  const mere=n.parent&&notes.find(m=>m.id===n.parent);
  if(n.supprime||(n.parent&&(!mere||mere.supprime))){await purger(n.id);notes=notes.filter(m=>m!==n);continue}
  if(n.etat==='prise'){
    const q=await tous('pcm',plage(n.id)),duree=q.reduce((a,b)=>a+b.data.byteLength,0)/32000;
    if(duree<.6){await purger(n.id);notes=notes.filter(m=>m!==n)}
    else{n.duree=duree;n.etat='attente';await poser('notes',n);if(!n.parent)coupee=n;setTimeout(()=>toast(`Interrupted comment recovered: ${nomPage(n.page)}`),900)}
  }
  if(n.etat==='encours'&&n.essais>=2){ // le téléphone a fermé l'application deux fois sur ce commentaire : version plus légère
    if((ls['altitude.modele']||'precis')==='precis'&&await present('rapide')){ls['altitude.modele']='rapide';n.essais=0;n.etat='attente';setTimeout(()=>toast('Switched to the light version, the phone was low on memory'),900)}
    else n.etat='erreur';
    await poser('notes',n);
  }else if(n.etat==='encours'||(n.etat==='erreur'&&!(n.essais>=2))){n.etat='attente';await poser('notes',n)}
}
if(!dossiers.length){const d={id:uid(),nom:'My proposal',cree:Date.now(),page:0};await poser('dossiers',d);dossiers=[d]}
for(const d of dossiers)if(d.nom==='Ma proposition'){d.nom='My proposal';await poser('dossiers',d)}
let dossier=dossiers.find(d=>d.id===ls['altitude.dossier'])||dossiers[0];
dossier.page=coupee?.dossier===dossier.id?coupee.page:0; // on arrive sur General, sauf après une coupure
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
  num.textContent=p||'General';num.className=p?'':'mot-long';$('mot-page').style.visibility=p?'':'hidden';
  if(sens){void num.offsetWidth;num.classList.add(sens>0?'av':'re')}
  $('b-moins').disabled=!p;
  $('sous-page').textContent=ici.length?pluriel(ici.length,'comment'):'No comments';
  $('nom-dossier').textContent=dossier.nom;compter();
  if(!sens){rendreNotes();majFile();barre()}
}
// Deux comptes : le chapter affiché, et toute la proposition.
function compter(){
  const l=miennes(),ici=l.filter(n=>n.page===dossier.page),duree=q=>q.flatMap(n=>[n,...ajouts(n)]).reduce((a,n)=>a+n.duree,0),dit=q=>q.length?`${pluriel(q.length,'comment')}, ${mmss(duree(q))}`:'no comments';
  $('compte-ici').textContent=ici.length;$('compte').textContent=l.length;$('b-liste').setAttribute('aria-label',`Review. ${nomPage(dossier.page)}: ${pluriel(ici.length,'comment')}. Full proposal: ${pluriel(l.length,'comment')}.`);
  $('somme-ici').textContent=`${nomPage(dossier.page)}: ${dit(ici)}`;$('somme-tout').textContent=`Full proposal: ${dit(l)}`;
}
async function page(p){
  p=Math.max(0,Math.min(999,p));if(p===dossier.page)return;
  if(prise){if(!prise.pause||prise.n.parent||prise.fin)return;await arreter()} // en pause, changer de chapter termine le commentaire
  const s=p-dossier.page;dossier.page=p;poser('dossiers',dossier);afficher(s);
}
$('b-plus').onclick=()=>page(dossier.page+1);$('b-moins').onclick=()=>page(dossier.page-1);
{
  let x0=null,glisse=false;const z=$('zone-page');
  z.addEventListener('pointerdown',e=>{x0=e.clientX;glisse=false});
  z.addEventListener('pointerup',e=>{if(x0==null)return;const d=e.clientX-x0;x0=null;if(Math.abs(d)>44&&!e.target.closest('.fleche')){glisse=true;page(dossier.page+(d<0?1:-1))}});
  $('numero').onclick=()=>{if(glisse||prise)return;$('i-page').value=dossier.page||'';ouvrir('d-page');$('i-page').select()};
}
$('f-page').onsubmit=e=>{e.preventDefault();const v=parseInt($('i-page').value,10);if(v>0){page(v);$('d-page').close();$('i-page').blur();garder(true)}};
$('b-general').onclick=()=>{page(0);$('d-page').close()};

/* ---------- Micro ---------- */
let mic=null,prise=null,occupe=false,repos,verrou=null;
const ticks=$('ticks');
for(let i=0;i<60;i++){const l=document.createElementNS('http://www.w3.org/2000/svg','line');for(const [k,v] of Object.entries({x1:80,x2:80,y1:4,y2:i%5?11:15,transform:`rotate(${i*6} 80 80)`}))l.setAttribute(k,v);ticks.append(l)}
const nomMicro=l=>/AU05|vibe/i.test(l)?'Vibe Key':(l||'phone').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i,'');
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
    await Promise.race([reprise,new Promise((_,ko)=>setTimeout(()=>ko(Object.assign(Error('son'),{name:'Geste'})),3000))]);await modules;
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
  m.piste.onended=()=>interruption('The mic was unplugged.');
  m.piste.onmute=()=>setTimeout(()=>m.piste.muted&&interruption('The phone muted the mic.'),1200);
  ctx.onstatechange=()=>{if(ctx.state==='interrupted'||ctx.state==='suspended')interruption('The phone took the mic back.')};
  r.brancher(an);$('micro-nom').textContent='Mic: '+nomMicro(m.piste.label);ls['altitude.micro.nom']=m.piste.label;
  return m;
}
async function desarmer(){
  clearTimeout(repos);const m=mic;mic=null;r.brancher(null);$('b-rec').style.setProperty('--v',0);if(!m)return;
  m.piste.onended=m.piste.onmute=m.ctx.onstatechange=null;m.flux.getTracks().forEach(t=>t.stop());await m.ctx.close().catch(()=>{});
}
async function interruption(t){if(prise){await arreter();alerte(t+' What you said is saved.');setTimeout(()=>!prise&&alerte(),7000)}await desarmer()}
function erreurMicro(e){
  alerte(e.name==='NotAllowedError'?"Mic access is denied. Allow it in Safari settings, then reopen the app.":e.name==='Geste'?'Tap the round button once. After that, the Vibe Key takes over.':e.name==='NotFoundError'?'No mic found.':'The mic isn’t responding. Unplug it, plug it back in, then try again.');
  setTimeout(()=>!prise&&alerte(),8000);
}

/* ---------- Prise de parole ---------- */
let remplace=null;
async function demarrer(ici=null){
  if(prise||occupe)return;occupe=true;alerte();fermerSon();if(ici)remplace=null;
  let m;try{m=await armer()}catch(e){occupe=false;if(ici)toast("The mic isn’t responding or isn’t allowed");return erreurMicro(e)}
  const n={id:uid(),dossier:dossier.id,page:dossier.page,cree:Date.now(),duree:0,texte:'',etat:'prise',mime:''};
  if(ici){const m=notes.find(m=>m.id===ici.id);Object.assign(n,{parent:m.id,page:m.page,dossier:m.dossier,de:ici.de,a:ici.a});lacher()}
  const compte={son:0,pcm:0};let suite=poser('notes',n),panne=false;
  const ecrire=(s,data)=>{const k=compte[s]++;suite=suite.then(()=>poser(s,{id:n.id,n:k,data})).catch(()=>{panne=true})};
  let mr=null;
  try{const t=['audio/mp4','audio/webm;codecs=opus'].find(t=>window.MediaRecorder?.isTypeSupported(t));if(t){mr=new MediaRecorder(m.flux,{mimeType:t,audioBitsPerSecond:64000});n.mime=t.split(';')[0]}}catch{}
  const p=prise={n,ecrire,debut:performance.now(),cumul:0,pause:false,mr,reperes:ici?extrait(notes.find(m=>m.id===ici.id).texte,ici.de,ici.a):''};m.entendu=performance.now()-1500;
  if(mr){
    let conv=Promise.resolve();
    mr.ondataavailable=e=>{if(e.data.size)conv=conv.then(()=>e.data.arrayBuffer()).then(b=>ecrire('son',b))};
    p.finSon=new Promise(ok=>{mr.onstop=()=>conv.then(ok);mr.onerror=()=>conv.then(ok)});mr.start(1000);
  }
  p.attendre=async()=>{let s;do{s=suite;await s}while(s!==suite)};
  m.cap.port.postMessage('rec');
  document.body.classList.add('prise');voyant();
  $('chrono').textContent='0:00';barre();
  p.horloge=setInterval(()=>{
    const s=temps(p),k=Math.floor(s)%60+1;$('chrono').textContent=(p.pause?'Paused, ':'')+mmss(s);if(n.parent)$('b-ici').textContent=`Finish, ${mmss(s)}`;
    [...ticks.children].forEach((l,i)=>l.classList.toggle('on',i<k));
    const mot=panne?"The phone can’t save anymore. Free up some space.":!p.pause&&performance.now()-m.entendu>4500?"I can’t hear anything. Check the mic.":'';
    alerte(mot);if(n.parent)$('t-ici').textContent=mot||(p.pause?'Paused. ':'')+p.reperes;
  },200);
  navigator.wakeLock?.request('screen').then(v=>prise===p?verrou=v:v.release()).catch(()=>{});
  occupe=false;
}
const temps=p=>p.cumul+(p.pause?0:(performance.now()-p.debut)/1000);
function voyant(){
  const p=prise,feu=!!p&&!p.fin&&!p.pause,b=$('b-rec');document.body.classList.toggle('feu',feu);document.body.classList.toggle('pause',!!p?.pause);r.feu(feu);
  b.setAttribute('aria-pressed',feu);b.setAttribute('aria-label',!p||p.fin?'Record a comment':p.pause?"Resume recording":"Finish recording");
  $('b-pause').lastElementChild.textContent=p?.pause?'Resume':'Pause';$('b-pause').querySelector('path').setAttribute('d',p?.pause?'M8 5v14l11-7z':'M9 5v14M15 5v14');
}
function pauser(){const p=prise;if(!p||p.pause||p.fin)return;p.cumul=temps(p);p.pause=true;mic?.cap.port.postMessage('pause');try{p.mr?.pause()}catch{}voyant()}
function reprendre(){const p=prise;if(!p||!p.pause||p.fin)return;p.debut=performance.now();p.pause=false;if(mic){mic.entendu=performance.now();mic.cap.port.postMessage('rec')}try{p.mr?.resume()}catch{}voyant()}
async function arreter(){
  const p=prise,m=mic;if(!p||p.fin)return;p.fin=true;occupe=true;clearInterval(p.horloge);
  const duree=temps(p);
  const vide=new Promise(ok=>{m.vide=ok;setTimeout(ok,800)});m.cap.port.postMessage('stop');
  if(p.mr&&p.mr.state!=='inactive')p.mr.stop();
  p.pause=false;voyant();document.body.classList.remove('prise');
  [...ticks.children].forEach(l=>l.classList.remove('on'));$('chrono').textContent='Press and speak';alerte();
  await vide;if(p.finSon)await Promise.race([p.finSon,new Promise(ok=>setTimeout(ok,2500))]);await p.attendre();
  verrou?.release().catch(()=>{});verrou=null;
  const n=p.n;n.duree=duree;prise=null;occupe=false;repos=setTimeout(desarmer,90000);
  barre();if(duree<.7){await purger(n.id);toast('Too short, nothing saved');return}
  n.etat='attente';await poser('notes',n);notes.push(n);
  if(remplace){const v=notes.find(m=>m.id===remplace);remplace=null;if(v){v.supprime=true;await poser('notes',v)}}
  afficher();if(n.parent)rendreNotes();else toast(`${nomPage(n.page)}, ${mmss(duree)} recorded`);traiter();
}
$('b-rec').onclick=()=>prise?.pause?reprendre():prise?arreter():demarrer();
$('b-pause').onclick=()=>prise?.pause?reprendre():pauser();$('b-fin').onclick=()=>arreter();
document.addEventListener('visibilitychange',()=>{if(document.hidden)interruption("The app went to the background.")});

/* ---------- Vibe Key buttons ---------- */
// L'appareil garde ses raccourcis en mémoire : réglage livré par Ulanzi pour Claude, valable sans rien apprendre.
const ORIGINE={rec:'Ctrl+KeyD',fin:'NumpadEnter',suivante:'Ctrl+Shift+BracketRight',precedente:'Ctrl+Shift+BracketLeft'};
const ACTIONS={rec:'Record',fin:'Finish',suivante:'Next chapter',precedente:'Previous chapter'};
let perso=JSON.parse(ls['altitude.commandes']||'{}'),apprend=null,appui=null,recue=null,sourd=null;
const touche=a=>perso[a]||(Object.values(perso).includes(ORIGINE[a])?null:ORIGINE[a]),maintien=()=>ls['altitude.bouton']!=='appui';
const MODS={Control:1,Shift:1,Alt:1,AltGraph:1,Meta:1};
// Une combinaison entière, « Ctrl+KeyD », et non sa première touche.
const MOLETTE={']':'BracketRight','}':'BracketRight','[':'BracketLeft','{':'BracketLeft'},SENS={BracketRight:'suivante',BracketLeft:'precedente'};
const codeDe=e=>e.code&&e.code!=='Unidentified'?e.code:e.ctrlKey&&(MOLETTE[e.key]||{221:'BracketRight',219:'BracketLeft'}[e.keyCode])||'';
// Vrai si la touche demande ce changement de chapter ; sans réglage personnel, Ctrl + crochet suffit, avec ou sans Shift.
const va=(e,k,a)=>k===touche(a)||!perso[a]&&touche(a)===ORIGINE[a]&&e.ctrlKey&&SENS[codeDe(e)]===a;
const combi=(e,seul)=>[(e.ctrlKey||seul&&e.key==='Control')&&'Ctrl',(e.shiftKey||seul&&e.key==='Shift')&&'Shift',(e.altKey||seul&&/^Alt/.test(e.key))&&'Alt',(e.metaKey||seul&&e.key==='Meta')&&'Cmd',!MODS[e.key]&&(codeDe(e)||`${e.key}/${e.keyCode}`)].filter(Boolean).join('+');
const joli=k=>k.replace(/Key|Digit/g,'').replace('NumpadEnter','Keypad Enter').replace('Escape','Esc').replace('BracketLeft','[').replace('BracketRight',']').replace(/\+/g,' + ');
function noter(k){
  clearTimeout(sourd);recue=k;ls['altitude.vibe']=1;
  if(apprend){for(const a in perso)if(perso[a]===k)delete perso[a];perso[apprend]=k;ls['altitude.commandes']=JSON.stringify(perso);toast(`${ACTIONS[apprend]} : ${joli(k)}`);apprend=null}
  checks();
}
// Bouton micro. Maintenu : il enregistre, relâché il met en pause. Ou bien : un appui démarre, un autre termine.
async function presser(e,k){
  const t=performance.now();if(appui&&t-appui.vu<600){appui.vu=t;return} // répétition automatique
  if(!maintien()){appui={k,code:e.code,vu:t,simple:true};return prise?.pause?reprendre():prise?arreter():demarrer(ouLire())}
  if(prise&&!prise.pause&&!prise.fin){appui={k,code:e.code,vu:t,simple:true};return pauser()} // lancé par un appui bref, ou relâchement jamais arrivé
  const a=appui={k,code:e.code,vu:t,quand:e.timeStamp};
  if(prise)return reprendre();
  if(enListe&&!$('d-lire').open)monter();
  await demarrer(ouLire());if(appui!==a&&!a.bref)pauser();
}
// Relâché avant 0,4 s : appui bref, ça continue d'enregistrer. Au-delà : le bouton était maintenu, donc pause.
const BREF=400,relacher=e=>{const a=appui;if(!a)return;appui=null;if(a.simple)return;if(e?.type==='keyup'&&e.timeStamp-a.quand<BREF)a.bref=true;else pauser()};
const ouLire=()=>$('d-lire').open?cible:null;
addEventListener('keydown',e=>{
  const k=combi(e),seul=!!MODS[e.key],champ=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&e.target.id!=='ecoute',tiroir=document.querySelector('dialog[open]');
  if(tiroir?.id==='d-prep'&&!champ){if(apprend||!/^(Escape|Tab|Enter|Space)$/.test(k))e.preventDefault();if(!seul&&!e.repeat)noter(k);return}
  if(!tiroir&&!champ&&!seul&&!e.repeat)temoin(k);
  if(k===touche('rec')&&(!tiroir||tiroir.id==='d-lire')&&(prise||!champ||/\+|^F\d/.test(k))){e.preventDefault();if(!e.repeat)presser(e,k);else if(appui)appui.vu=performance.now();return}
  if(prise&&(k===touche('fin')||k==='Enter'&&e.target.tagName!=='BUTTON')){e.preventDefault();if(!e.repeat)arreter();return}
  if(tiroir||champ)return;
  if(va(e,k,'suivante')||k==='ArrowRight'){e.preventDefault();return page(dossier.page+1)}
  if(va(e,k,'precedente')||k==='ArrowLeft'){e.preventDefault();return page(dossier.page-1)}
  if(k===touche('fin'))return e.preventDefault();
  if(!perso.rec&&/^(Space|MediaPlayPause|F\d+)$/.test(k)&&!(e.target.tagName==='BUTTON'&&e.target.id!=='b-rec')){e.preventDefault();if(!e.repeat)presser(e,k);else if(appui)appui.vu=performance.now()}
});
const nomTouche=e=>e.code||e.key,enfoncees=new Set();
addEventListener('keydown',e=>{enfoncees.add(nomTouche(e))},true);
addEventListener('blur',()=>enfoncees.clear());
// Certaines combinaisons n'arrivent sur iPhone qu'au relâchement : on les prend quand même.
addEventListener('keyup',e=>{
  if(enfoncees.delete(nomTouche(e))||MODS[e.key]||document.querySelector('dialog[open]')||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&e.target.id!=='ecoute')return;
  const k=combi(e);temoin(k);if(va(e,k,'suivante'))page(dossier.page+1);else if(va(e,k,'precedente'))page(dossier.page-1);
},true);
addEventListener('wheel',e=>{if(iPhone&&!document.querySelector('dialog[open]'))temoin(`Wheel ${e.deltaY>0?'down':'up'}`)},{passive:true});
addEventListener('keyup',e=>{
  if($('d-prep').open&&MODS[e.key]&&!appui){ // un bouton réglé sur une touche seule, comme Alt
    if(apprend&&!recue)noter(combi(e,true));return}
  if(appui&&(e.code===appui.code||MODS[e.key])){e.preventDefault();relacher(e)}
});
addEventListener('blur',relacher);
// Sur iPhone, une page ne reçoit les touches que si un champ est actif, et activé PENDANT un toucher : une activation différée est ignorée.
// Ce champ est invisible et n'ouvre pas le clavier.
let franc=false;delete ls['altitude.sansEcoute'];
function garder(geste){
  const x=$('ecoute'),o=document.querySelector('dialog[open]'),actif=document.activeElement;
  if(!iPhone||(actif!==x&&/INPUT|TEXTAREA|SELECT/.test(actif?.tagName))||(o&&!/^d-(prep|lire)$/.test(o.id)))return;
  const maison=o||document.body;if(actif===x&&x.parentNode===maison&&(franc||!geste))return;
  if(x.parentNode!==maison)maison.append(x);else x.blur();
  x.focus({preventScroll:true});franc=!!geste;
}
const lacher=()=>{if(document.activeElement!==$('ecoute'))document.activeElement?.blur()};
$('ecoute').onblur=()=>{franc=false};
$('ecoute').oninput=()=>{$('ecoute').value=''};
const saisie=e=>e.target.closest?.('input:not(#ecoute),textarea,select,label');
document.addEventListener('mousedown',e=>{if(iPhone&&!saisie(e))e.preventDefault()}); // toucher un bouton ne coupe pas l'écoute
document.addEventListener('click',e=>{if(!saisie(e))garder(true)});
document.addEventListener('touchend',e=>{if(!saisie(e)&&!e.target.closest?.('button'))garder(true)}); // une zone vide ne produit pas de clic sur iPhone
document.addEventListener('visibilitychange',()=>{franc=false;if(!document.hidden)garder()});
// Chaque touche reçue s'affiche un instant sous le bouton : on sait tout de suite si le Vibe Key est entendu.
let effacer3;const recues=[];
function temoin(k){
  recues.push(joli(k));if(recues.length>8)recues.shift();
  const m=$('micro-nom'),a=Object.keys(ACTIONS).find(a=>touche(a)===k)||!perso.suivante&&/^Ctrl.*BracketRight$/.test(k)&&'suivante'||!perso.precedente&&/^Ctrl.*BracketLeft$/.test(k)&&'precedente';if(effacer3==null)m.dataset.avant=m.textContent;
  clearTimeout(effacer3);m.textContent=`Vibe Key: ${joli(k)}${a?`, ${ACTIONS[a]}`:', no action'}`;
  effacer3=setTimeout(()=>{effacer3=null;m.textContent=mic?'Mic: '+nomMicro(mic.piste.label):m.dataset.avant},2500);
}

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
    console.error('transcription',data.erreur);rendreNotes();majFile();majLire();return;
  }
  progres=data.avance||progres;
  if(data.fini){
    n.texte=data.texte;n.etat='fait';n.essais=0;n.vitesse=data.secondes/n.duree;n.fils=data.fils;encours=null;await poser('notes',n);
    if(n.parent)await placer(n);
    rendreNotes();majFile();majLire();barre();if($('d-envoi').open)preparer();return traiter();
  }
  majFile();
}
function majFile(){
  const reste=miennes().flatMap(n=>[n,...ajouts(n)]).filter(n=>n.etat!=='fait').length,b=$('file'),sales=aNettoyer().length;b.hidden=!reste&&!sales;if(b.hidden)return;
  if(!reste){b.replaceChildren(el('span','',`${bruit()==='pousse'?'Strong':'Light'} noise reduction in progress, ${pluriel(sales,'comment')} left.`));return}
  b.replaceChildren(el('span','',!pret?"Transcription isn’t loaded on this phone yet. Your audio is saved.":encours?`Transcribing, ${pluriel(reste,'comment')} left. Keep the screen on.`:`${pluriel(reste,'comment')} without text. The audio is saved.`));
  if(pret&&!encours&&!prise&&decale()){const k=el('button','mini vif','Transcribe now');k.onclick=()=>{feuVert=true;traiter()};b.append(k)}
  if(encours){const j=el('div','jauge'),i=el('i');i.style.width=Math.max(4,progres*100)+'%';j.append(i);b.append(j)}
}

/* ---------- Dicter à un endroit du texte ---------- */
// Tout changement de texte décale les ajouts qui attendent encore leur transcription.
async function ecrireTexte(m,nouveau,sauf){
  for(const a of [...ajouts(m),prise?.n].filter(a=>a&&a.parent===m.id&&a!==sauf&&a.etat!=='fait')){a.de=suivre(m.texte,nouveau,a.de);a.a=suivre(m.texte,nouveau,a.a);if(a.etat!=='prise')await poser('notes',a)}
  if(cible?.id===m.id&&(sauf||document.activeElement?.tagName!=='TEXTAREA')){cible.de=suivre(m.texte,nouveau,cible.de);cible.a=suivre(m.texte,nouveau,cible.a)}
  m.texte=nouveau;await poser('notes',m);
}
async function placer(n){
  const m=notes.find(m=>m.id===n.parent);if(!m||m.supprime)return;
  if(!n.texte){toast("No speech recognized, the text hasn’t changed");return}
  const avant=m.texte,x=inserer(avant,n.de,n.a,n.texte);
  await ecrireTexte(m,x.texte,n);
  if(ouvert?.id===m.id){majLire(true);if(!prise){cible={id:m.id,de:x.fin,a:x.fin};T.setSelectionRange(x.fin,x.fin);T.scrollTop=T.scrollHeight*x.debut/Math.max(1,x.texte.length)-T.clientHeight/3;T.classList.add('neuf');setTimeout(()=>T.classList.remove('neuf'),2500)}}
  rendreNotes();barre();
  toast(`${n.a>n.de?'Passage replaced':'Addition inserted'}, ${nomPage(m.page)}`,'Undo',async()=>{n.supprime=true;await poser('notes',n);await ecrireTexte(m,avant,n);if(ouvert?.id===m.id){cible={id:m.id,de:avant.length,a:avant.length};majLire(true)}rendreNotes();barre()});
}
function barre(){
  const n=prise?.n,b=$('b-ici'),m=ouvert,dedans=!!n?.parent;$('ici').classList.toggle('actif',dedans);if(!m)return;
  if(dedans){$('t-ici').textContent=prise.reperes;b.textContent='Finish';return}
  const bout=!cible||cible.de>=m.texte.length;b.textContent=!bout&&cible.a>cible.de?'Re-dictate this passage':bout?'Dictate at the end':'Dictate here';
  $('t-ici').textContent=bout?'Tap the text to dictate somewhere else.':extrait(m.texte,cible.de,cible.a);
}

/* ---------- Lire en plein écran ---------- */
let ouvert=null;const T=$('lire-texte');
function lire(n){
  if(prise)return toast("Finish the current recording first");
  if(lu&&lu!==n.id)fermerSon();
  ouvert=n;cible={id:n.id,de:n.texte.length,a:n.texte.length};ouvrir('d-lire');majLire(true);T.scrollTop=0;poserSon();barre();
}
function majLire(texte){
  const n=ouvert;if(!n)return;if(texte)T.value=n.texte;
  const l=ajouts(n),q=l.filter(a=>a.etat!=='fait'),ko=q.some(a=>a.etat==='erreur');
  $('lire-titre').textContent=nomPage(n.page);$('lire-info').textContent=ko?"One addition couldn’t be transcribed, its audio is saved.":q.length?'Transcribing the addition…':quand(n);
}
const placerCible=()=>{if(ouvert&&!prise){cible={id:ouvert.id,de:T.selectionStart,a:T.selectionEnd};barre()}};
document.addEventListener('selectionchange',()=>{if(document.activeElement===T)placerCible()});
for(const v of ['click','keyup','select'])T.addEventListener(v,placerCible);
T.oninput=()=>{if(ouvert){ecrireTexte(ouvert,T.value);placerCible()}};
$('b-ici').addEventListener('pointerdown',e=>e.preventDefault()); // garde le curseur en place
$('b-ici').onclick=()=>prise?arreter():cible&&demarrer(cible);
$('lire-ecoute').onclick=()=>ecouter(ouvert);
$('d-lire').addEventListener('close',()=>{if(prise?.n.parent)arreter();ouvert=cible=null;poserSon();rendreNotes()});

/* ---------- Relire ---------- */
// L'audio débruité d'abord ; à défaut l'original du micro ; à défaut le secours.
const netDe=async n=>bruit()!=='aucun'&&(await tous('net',IDBKeyRange.only(n.id)))[0]?.data;
async function audio(n){
  const net=await netDe(n);if(net)return wav([net]);
  const s=await tous('son',plage(n.id));return s.length?new Blob(s.map(b=>b.data),{type:n.mime}):wav((await tous('pcm',plage(n.id))).map(b=>b.data))}
const quand=(n,bref)=>[mmss(n.duree+ajouts(n).reduce((a,x)=>a+x.duree,0)),ajouts(n).length&&pluriel(ajouts(n).length,'addition'),bref&&'in short'].filter(Boolean).join(', ');
function rendreNotes(){
  compter();if(tire)return;
  const z=$('notes'),l=miennes();
  if(!l.length)return z.replaceChildren(el('p','vide',"Nothing yet. Press the round button and speak."));
  const g=new Map;l.forEach(n=>g.set(n.page,[...(g.get(n.page)||[]),n]));
  z.replaceChildren(...[...g].map(([p,ns])=>{const s=el('section','groupe'),c=el('div'),t=el('div','p'+(p?'':' gen'));s.dataset.page=p;if(p)t.append(el('small','','Chapter'),String(p));else t.textContent='General';s.append(t,c);ns.forEach(n=>c.append(carte(n)));return s}));
  poserSon();
}
function carte(n){
  const c=el('article','note');c.dataset.id=n.id;
  if(n.etat==='fait'){
    const x=essentiel(n.texte),t=el('p','apercu',x.texte||"No speech recognized. Listen to the audio.");t.onclick=()=>lire(n);c.append(el('p','quand',quand(n,x.bref)),t);
    for(const a of ajouts(n).filter(a=>a.etat!=='fait')){const l=el('p','attente petit',a.etat==='erreur'?"One addition couldn’t be transcribed. The audio is saved.":`Transcribing a ${mmss(a.duree)} addition…`);if(a.etat==='erreur'){const k=el('button','mini vif','Retry');k.onclick=()=>{a.etat='attente';rendreNotes();traiter()};l.append(k)}c.append(l)}
  }else c.append(el('p','quand',quand(n)),el('p','attente',n.etat==='encours'?'Transcribing…':n.etat==='erreur'?"Transcription failed. The audio is intact.":'Waiting for transcription'));
  const o=el('div','outils'),b=(t,f,v)=>{const k=el('button','mini'+(v?' vif':''),t);k.onclick=f;o.append(k)};
  b(lu===n.id?'Stop':'Listen',()=>ecouter(n),1);
  if(n.etat==='fait')b('Read',()=>lire(n),1);
  if(n.etat==='erreur')b('Retry',()=>{n.etat='attente';rendreNotes();traiter()});
  b('Redo',()=>{if(prise)return;remplace=n.id;dossier.page=n.page;poser('dossiers',dossier);afficher();monter();toast("Press and speak, the old one will be replaced",'Undo',()=>remplace=null)});
  b('Delete',async()=>{if(!await confirmer(n))return;if(lu===n.id)fermerSon();n.supprime=true;await poser('notes',n);rendreNotes();majFile();afficher();const net=setTimeout(async()=>{for(const m of notes.filter(m=>m===n||m.parent===n.id)){if(m===encours||m===nettoie)return;await purger(m.id);notes=notes.filter(x=>x!==m)}},8000);toast('Comment deleted','Undo',async()=>{clearTimeout(net);delete n.supprime;await poser('notes',n);rendreNotes();afficher();traiter()})});
  c.append(o);return c;
}
// Rien ne s'efface sur un seul geste : il faut confirmer, puis « Annuler » reste offert quelques secondes.
function confirmer(n){
  const d=$('d-supprimer'),x=n.etat==='fait'&&n.texte?`“${n.texte.length>90?n.texte.slice(0,90).replace(/\s+\S*$/,'')+'…':n.texte}”`:'It hasn’t been transcribed yet.';
  $('supprimer-quoi').textContent=`${nomPage(n.page)}, ${quand(n)}. The text and audio will be erased. ${x}`;ouvrir('d-supprimer');
  return new Promise(ok=>{let oui=false;$('b-supprimer').onclick=()=>{oui=true;d.close()};$('b-garder').onclick=()=>d.close();d.addEventListener('close',()=>ok(oui),{once:true})});
}
/* La ligne d'écoute : le commentaire et ses ajouts bout à bout, avec le temps exact. */
const L=$('lecteur'),son=el('div','son'),ligne=el('input','ligne'),ou=el('span'),total=el('span','fin'),jouer=el('button');
let tire=false,longueur=0;
{
  const ico=(b,d,t)=>{b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg>';b.querySelector('path').setAttribute('d',d);b.setAttribute('aria-label',t);return b},saut=s=>()=>aller(L.currentTime+s);
  const av=ico(el('button'),'M11 6 5 12l6 6M19 6l-6 6 6 6','Back 10 seconds'),ap=ico(el('button'),'m13 6 6 6-6 6M5 6l6 6-6 6','Forward 10 seconds'),c=el('div');av.onclick=saut(-10);ap.onclick=saut(10);
  ico(jouer,'M8 5v14l11-7z','Play');jouer.onclick=()=>{if(L.paused){if(L.currentTime>=longueur-.15)L.currentTime=0;L.play().catch(()=>{})}else L.pause()};
  c.append(av,jouer,ap);ligne.type='range';ligne.min=0;ligne.step=.1;ligne.setAttribute('aria-label','Position in the comment');son.append(ligne,ou,c,total);
  // Toucher la ligne n'importe où suffit : l'iPhone n'accepte sinon que le curseur.
  const vers=e=>{const q=ligne.getBoundingClientRect();aller(Math.max(0,Math.min(1,(e.clientX-q.left-11)/(q.width-22)))*longueur)};
  ligne.addEventListener('pointerdown',e=>{e.preventDefault();tire=true;try{ligne.setPointerCapture(e.pointerId)}catch{}vers(e)});
  ligne.addEventListener('pointermove',e=>{if(tire)vers(e)});
  for(const v of ['pointerup','pointercancel'])ligne.addEventListener(v,()=>{if(tire){tire=false;rendreNotes()}});
  ligne.oninput=()=>aller(+ligne.value);
}
function aller(t){t=Math.max(0,Math.min(longueur-.05,t));L.currentTime=t;tracer(t)}
function tracer(t=L.currentTime){ligne.value=t;ligne.style.setProperty('--p',longueur?Math.min(100,t/longueur*100)+'%':'0%');ligne.setAttribute('aria-valuetext',mmss(t));ou.textContent=mmss(t);total.textContent=mmss(longueur)}
const suivreSon=()=>{if(!lu)return;tracer();if(!L.paused)requestAnimationFrame(suivreSon)};
L.onplay=L.onpause=()=>{jouer.querySelector('path').setAttribute('d',L.paused?'M8 5v14l11-7z':'M9 5v14M15 5v14');jouer.setAttribute('aria-label',L.paused?'Play':'Pause');suivreSon()};
function poserSon(){
  const ici=lu&&(ouvert?.id===lu?$('lire-son'):!ouvert&&document.querySelector(`.note[data-id="${lu}"]`));
  if(!ici)son.remove();else if(ouvert)ici.append(son);else ici.insertBefore(son,ici.lastElementChild);
  $('lire-ecoute').hidden=!!(ouvert&&ouvert.id===lu);
}
function fermerSon(){L.pause();if(L.src){URL.revokeObjectURL(L.src);L.removeAttribute('src')}lu=null;son.remove();if($('d-lire').open)poserSon()}
async function ecouter(n){
  if(prise)return toast("Finish the current recording first");
  if(lu===n.id){fermerSon();return rendreNotes()}
  fermerSon();lu=n.id;await desarmer();
  const p=[];for(const x of [n,...ajouts(n)]){const net=await netDe(x);p.push(...(net?[net]:(await tous('pcm',plage(x.id))).map(b=>b.data)))}
  if(lu!==n.id)return;
  longueur=p.reduce((a,b)=>a+b.byteLength,0)/32000;ligne.max=longueur;L.src=URL.createObjectURL(wav(p));tracer(0);rendreNotes();poserSon();
  L.play().catch(e=>{if(e.name!=='AbortError')toast('Press play')});
}
// La liste vit sous le cockpit : on y descend en faisant défiler.
const defile=$('defile'),monter=()=>defile.scrollTo({top:0,behavior:'smooth'});
defile.addEventListener('scroll',()=>{
  const v=defile.scrollTop>defile.clientHeight*.45;r.montrer(defile.scrollTop<defile.clientHeight*.86);if(v===enListe)return;
  enListe=v;document.body.classList.toggle('en-liste',v);barre();
  if(!v){lacher();garder()} // les touches du Vibe Key reviennent à l'enregistrement
},{passive:true});
$('b-liste').onclick=()=>{const g=document.querySelector(`.groupe[data-page="${dossier.page}"]`);(g?.previousElementSibling?g:$('liste')).scrollIntoView({behavior:'smooth',block:'start'})};
$('b-haut').onclick=monter;

/* ---------- Envoyer ---------- */
let colis=null,lot=0;
const propre=s=>s.replace(/[\\/:*?"<>|]+/g,' ').trim()||'Proposal';
const quoi=()=>document.querySelector('[name=quoi]:checked').value;
const ext=a=>a.type.includes('mp4')?'m4a':a.type.includes('webm')?'webm':'wav';
async function preparer(){
  const moi=++lot,l=miennes(),b=$('bilan');
  colis=null;$('b-tout').disabled=true;$('b-tout').textContent='Preparing…';
  if(!l.length){b.replaceChildren(el('p','','No comments to send.'));$('b-tout').textContent='Nothing to send';$('choix-quoi').hidden=true;return}
  $('choix-quoi').hidden=false;
  const manque=l.flatMap(n=>[n,...ajouts(n)]).filter(n=>n.etat!=='fait').length,rang={},sons=[],groupes=[];
  for(const n of l){
    const k=rang[n.page]=(rang[n.page]||0)+1,racine=`${n.page?'Chapter '+p2(n.page):'General'} - comment ${k}`,noms=[],d=new Date(n.cree);
    for(const [i,m] of [n,...ajouts(n)].entries()){const a=await audio(m);if(moi!==lot)return;const f=`${racine}${i?` - addition ${i}`:''}.${ext(a)}`;noms.push(f);sons.push({nom:f,blob:a})}
    let g=groupes.at(-1);if(!g||g.page!==n.page)groupes.push(g={page:n.page,titre:nomPage(n.page),notes:[]});
    g.notes.push({entete:`Comment ${k}, dictated at ${heure(d)}. Audio: ${noms.join(', ')}`,
      texte:(n.etat==='fait'?(n.texte||"[No speech recognized, listen to the audio]"):"[Not transcribed, listen to the audio]")+(ajouts(n).some(a=>a.etat!=='fait')?"\n[One addition isn’t transcribed, listen to the audio]":'')});
  }
  const j=new Date(),base=`${propre(dossier.nom)} - ${j.getFullYear()}-${p2(j.getMonth()+1)}-${p2(j.getDate())}`,num=groupes.map(g=>g.page).filter(Boolean),et=l=>l.length>1?l.slice(0,-1).join(', ')+' and '+l.at(-1):l.join('');
  const contenu=[groupes.some(g=>!g.page)&&'General',num.length&&`Chapter${num.length>1?'s':''} ${et(num)}`].filter(Boolean).join(', ');
  const w=word(`Comments on ${dossier.nom}`,`${j.toLocaleDateString('en-US',{day:'numeric',month:'long',year:'numeric'})}. ${pluriel(l.length,'comment')}: ${contenu}. Transcribed automatically: when in doubt, trust the audio.`,groupes);
  const octets=await Promise.all(sons.map(s=>s.blob.arrayBuffer()));if(moi!==lot)return;
  const audios=sons.map((s,i)=>({nom:'Audio/'+s.nom,data:octets[i]})),fic=(d,n,t)=>new File([d],n,{type:t});
  colis={
    tout:fic(zip([{nom:`Comments - ${base}.docx`,data:await w.arrayBuffer()},...audios]),`Comments - ${base}.zip`,'application/zip'),
    texte:fic(w,`Comments - ${base}.docx`,w.type),
    audio:sons.length===1?fic(octets[0],sons[0].nom,sons[0].blob.type):fic(zip(audios.map(a=>({...a,nom:a.nom.slice(6)}))),`Audio - ${base}.zip`,'application/zip')
  };
  colis.manque=manque;colis.n=l.length;colis.contenu=contenu;colis.nom=dossier.nom;colis.dossier=dossier.id;bilan();
}
function bilan(){
  if(!colis)return;const q=quoi(),f=colis[q],mo=f.size/1e6,b=$('bilan'),taille=mo<.1?'under 0.1 MB':mo.toLocaleString('en-US',{maximumFractionDigits:1})+' MB',nb=pluriel(colis.n,'comment');
  b.replaceChildren(el('p','fort',`Full proposal: ${colis.contenu}.`),el('p','',q==='tout'?`${nb}: one Word document and the audio, in a single ${taille} file.`:q==='texte'?`${nb} in one Word document, sorted by chapter, ${taille}.`:`${nb} as audio, ${taille}.`));
  if(colis.manque&&q!=='audio')b.append(el('p','',`${pluriel(colis.manque,'recording')} without text so far. ${q==='tout'?"You can wait, or send now: the audio is included.":"Wait until it’s done, or include the audio."}`));
  if(f.size>2e7)b.append(el('p','lourd','Over 20 MB: many inboxes will reject it. Use OneDrive or AirDrop, or send the text only.'));
  $('b-tout').textContent='Send';$('b-tout').disabled=false;
}
document.querySelectorAll('[name=quoi]').forEach(i=>i.onchange=bilan);
async function partager(f,suivi){
  if(!f)return;
  if(!navigator.canShare?.({files:[f]})){telecharger(f);return suivi?.('Saved on the phone')}
  try{await navigator.share({files:[f]});toast('File handed over');await suivi?.('Handed over')}catch(e){if(e.name!=='AbortError'){telecharger(f);await suivi?.('Saved on the phone')}}
}
function telecharger(f){const a=el('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('File saved to downloads')}
$('b-envoi').onclick=()=>{ouvrir('d-envoi');preparer()};
$('b-tout').onclick=()=>{const c=colis,q=quoi();if(c)partager(c[q],voie=>archiver(c,q,voie))};

/* ---------- Sending history ---------- */
const GARDES=5,poidsClair=o=>o<1e5?'under 0.1 MB':(o/1e6).toLocaleString('en-US',{maximumFractionDigits:1})+' MB';
async function archiver(c,q,voie){
  const f=c[q],v={id:uid(),date:Date.now(),dossier:c.dossier,nom:c.nom,contenu:c.contenu,n:c.n,quoi:q,taille:f.size,fichier:f.name,type:f.type,voie,a:''};
  try{await poser('envois',{...v,data:await f.arrayBuffer()})}catch{await poser('envois',v)} // place insuffisante : la ligne reste, sans le fichier
  for(const x of (await tous('envois')).filter(x=>x.data).sort((a,b)=>b.date-a.date).slice(GARDES)){delete x.data;await poser('envois',x)}
}
async function rendreHisto(){
  const l=(await tous('envois')).sort((a,b)=>b.date-a.date),z=$('histo');
  if(!l.length)return z.replaceChildren(el('p','vide',"Nothing sent yet."));
  z.replaceChildren(...l.map(v=>{
    const c=el('article','envoi'),d=new Date(v.date),bas=el('div'),i=el('input');
    c.append(el('b','',v.nom),el('p','',`${d.toLocaleDateString('en-US',{weekday:'long',day:'numeric',month:'long'})} at ${heure(d)}. ${v.voie}.`),
      el('p','',`${{tout:'Text and audio',texte:'Text',audio:'Audio'}[v.quoi]}, ${pluriel(v.n,'comment')}, ${poidsClair(v.taille)}. ${v.contenu}.`));
    i.placeholder='Sent to?';i.value=v.a;i.autocomplete='off';i.setAttribute('aria-label','Recipient, for your records');i.onchange=()=>{v.a=i.value.trim();poser('envois',v)};i.onkeydown=e=>{if(e.key==='Enter')i.blur()};bas.append(i);
    if(v.data){const f=new File([v.data],v.fichier,{type:v.type}),k=el('button','mini vif','Resend');k.onclick=()=>partager(f,async voie=>{await poser('envois',{...v,id:uid(),date:Date.now(),voie,a:''});delete v.data;await poser('envois',v);rendreHisto()});bas.append(k)}
    c.append(bas);return c}));
}
$('b-histo').onclick=async()=>{$('d-envoi').close();ouvrir('d-histo');await rendreHisto()};

/* ---------- Propositions ---------- */
// Poids d'un envoi complet, estimé sans fabriquer le fichier : le son débruité pèse 32 000 octets par seconde.
async function poidsDossier(d){
  let t=1e4;
  for(const n of miennes(d).flatMap(n=>[n,...ajouts(n)])){
    if(bruit()!=='aucun'&&(n.net||n.rate!==bruit())){t+=n.duree*32000;continue}
    if(n.octets==null)n.octets=(await tous('son',plage(n.id))).reduce((a,b)=>a+b.data.byteLength,0);
    t+=n.octets||n.duree*32000;
  }
  return t;
}
function rendreDossiers(){
  $('liste-dossiers').replaceChildren(...dossiers.map(d=>{
    const l=el('div','ligne-dossier'+(d===dossier?' actif':'')),c=el('button','choix'),nb=miennes(d).length;
    const info=el('span','',nb?pluriel(nb,'comment'):'No comments');c.append(el('b','',d.nom),info);if(nb)poidsDossier(d).then(o=>{info.textContent=`${pluriel(nb,'comment')}, ${o<1e5?'':'about '}${poidsClair(o)} to send`});c.onclick=()=>{choisir(d);$('d-dossiers').close()};
    const rn=el('button','mini','Rename');
    rn.onclick=()=>{
      const i=el('input');i.value=d.nom;i.setAttribute('aria-label','New name');
      i.onblur=()=>{const v=i.value.trim();if(v){d.nom=v;poser('dossiers',d)}rendreDossiers();afficher()};i.onkeydown=e=>{if(e.key==='Enter')i.blur()};
      l.replaceChildren(i);i.focus();i.select()};
    l.append(c,rn);
    if(dossiers.length>1&&!nb){const x=el('button','mini','Remove');x.onclick=async()=>{await effacer('dossiers',d.id);dossiers=dossiers.filter(k=>k!==d);if(d===dossier)choisir(dossiers[0]);rendreDossiers()};l.append(x)}
    return l}));
}
function choisir(d){dossier=d;ls['altitude.dossier']=d.id;d.page=0;remplace=cible=null;fermerSon();afficher(1);rendreNotes();majFile();barre()}
$('b-dossier').onclick=()=>{if(prise)return;ouvrir('d-dossiers');rendreDossiers()};
$('f-dossier').onsubmit=async e=>{
  e.preventDefault();const v=$('i-dossier').value.trim();if(!v)return;
  const d={id:uid(),nom:v,cree:Date.now(),page:0};dossiers.push(d);$('i-dossier').value='';$('d-dossiers').close();$('i-dossier').blur();garder(true);await poser('dossiers',d);choisir(d)};

/* ---------- Before takeoff ---------- */
let charge=null,essai=false,choixModele=modele();
async function etat(){
  pret=await present(modele());
  const place=await navigator.storage?.estimate?.().catch(()=>null),e={ecran:autonome(),hors:!!navigator.serviceWorker?.controller,micro:!!ls['altitude.micro.teste'],texte:pret,place};
  const faits=[e.ecran||!iPhone,e.hors,e.micro,e.texte].filter(Boolean).length;
  $('b-prep').classList.toggle('ok',faits===4);$('etat-txt').textContent=faits===4?'Ready offline':`Setup, ${faits} of 4`;
  return e;
}
async function checks(){
  const e=await etat();if(!$('d-prep').open)return;
  const li=(ok,t,d,...a)=>{const l=el('li',ok===true?'ok':ok===false?'ko':ok||''),c=el('div'),act=el('div','actions');c.append(el('b','',t),el('p','',d));a.filter(Boolean).forEach(x=>(x.tagName==='BUTTON'?act:c).append(x));if(act.children.length)c.append(act);l.append(el('i'),c);return l};
  const bt=(t,f,fort)=>{const b=el('button',fort?'fort':'',t);b.onclick=f;return b},L=[];
  L.push(li(e.ecran,"On the Home Screen",e.ecran?"This is the installed app.":"In Safari: Share button, then “Add to Home Screen”. Then open Altitude from its icon before going on."));
  L.push(li(e.hors,"Opens without Internet",e.hors?'Everything is stored on the phone.':"Close the app and reopen it once with Internet."));
  let sel=null;
  const dev=(await navigator.mediaDevices?.enumerateDevices?.().catch(()=>[])||[]).filter(d=>d.kind==='audioinput'&&d.label&&!/^(default|communications)$/.test(d.deviceId));
  if(dev.length>1){
    sel=el('select');sel.setAttribute('aria-label','Choose the mic');sel.append(new Option('Mic chosen by the phone',''));dev.forEach(d=>sel.append(new Option(nomMicro(d.label),d.deviceId)));sel.value=ls['altitude.micro']||'';
    sel.onchange=async()=>{if(sel.value)ls['altitude.micro']=sel.value;else delete ls['altitude.micro'];delete ls['altitude.micro.teste'];await desarmer();checks()};
  }
  L.push(li(e.micro,'Microphone',essai?'Speak normally…':e.micro?`Heard: ${nomMicro(ls['altitude.micro.teste'])}. Background noise will be filtered.`:'Plug in the Vibe Key receiver, then speak for three seconds.',sel,bt(essai?'Listening':e.micro?"Test again":'Test the mic',testerMicro,!e.micro)));
  const titre='Offline transcription';
  if(charge){const j=el('div','jauge'),i=el('i');i.id='j-modele';i.style.width=charge.v*100+'%';j.append(i);L.push(li(null,titre,"Downloading. Keep the screen on.",j))}
  else{
    const actuel=choixModele===modele(),ici=await present(choixModele),nom=MODELES[choixModele].nom.toLowerCase(),autre=choixModele==='precis'?'rapide':'precis';
    L.push(li(e.texte,titre,charge===false?'The download was interrupted. It will pick up where it left off.':ici?`${MODELES[choixModele].nom} version loaded.`:`${MODELES[choixModele].nom} version, ${Math.round((poids(choixModele)+(choixModele==='precis'?poids('rapide')-poids('rapide',1):0))/1e6)} MB. Load it over Wi-Fi.`,
      !(ici&&actuel)&&bt(ici?'Use this one':'Load',()=>chargerModele(choixModele),true),bt(`See the ${MODELES[autre].nom.toLowerCase()} version`,()=>{choixModele=autre;checks()})));
  }
  const choix=(nom,val,opts,f)=>{const g=el('div','seg');g.setAttribute('role','radiogroup');g.setAttribute('aria-label',nom);for(const [v,t] of opts){const k=el('button',v===val?'pris':'',t);k.setAttribute('role','radio');k.setAttribute('aria-checked',v===val);k.onclick=()=>{f(v);checks()};g.append(k)}return g};
  L.push(li('libre','Noise reduction',{aucun:"Audio is delivered exactly as the mic picked it up.",leger:'Removes cabin noise in a few seconds.',pousse:'Cleans more deeply but takes much longer. Best when you’re not in a hurry.'}[bruit()]+" The original is always kept, so you can change this later.",
    choix('Noise reduction',bruit(),[['aucun','None'],['leger','Light'],['pousse','Strong']],v=>{ls['altitude.bruit']=v;nettoyer()})));
  L.push(li('libre','When to transcribe',decale()?'The phone only records. Start transcription whenever you like, from the list.':'Text appears shortly after each comment.',
    choix('When to transcribe',decale()?'tard':'suite',[['suite',"As you go"],['tard','Later']],v=>{ls['altitude.quand']=v;traiter()})));
  const nomA=k=>Object.keys(ACTIONS).find(a=>touche(a)===k);
  L.push(li(ls['altitude.vibe']?true:'libre','Vibe Key buttons',
    apprend?(sourd===0?"The phone didn’t receive anything. Check that the receiver is plugged in, then press again.":`Press the button for “${ACTIONS[apprend]}”.`)
    :recue?`Received: ${joli(recue)}. ${nomA(recue)?`That’s “${ACTIONS[nomA(recue)]}”.`:"No action assigned. Choose one below, then press again."}`
    :"They’re already set up. Press the mic button to check: its name will show here.",
    choix('Mic button',maintien()?'maintien':'appui',[['maintien','Hold or tap'],['appui','Tap only']],v=>{ls['altitude.bouton']=v}),
    el('p','',maintien()?'Hold to record, release to pause. Or tap quickly: it keeps recording until you tap again to pause. “Finish” or moving to another chapter ends the comment.':'Tap to start, tap again to finish.'),
    el('p','',recues.length?`Received on the main screen: ${recues.join(', ')}.`:'Nothing received on the main screen yet.'),
    ...Object.keys(ACTIONS).map(k=>bt(ACTIONS[k]+(perso[k]?' ✓':''),ev=>{ev.currentTarget.blur();apprend=k;recue=null;clearTimeout(sourd);sourd=setTimeout(()=>{if(apprend===k){sourd=0;checks()}},7000);garder(true);checks()})),
    Object.keys(perso).length&&bt("Reset to default",()=>{perso={};delete ls['altitude.commandes'];recue=null;checks()})));
  if(e.place?.quota){const libre=e.place.quota-e.place.usage;L.push(li(libre>3e8,'Available space',`About ${Math.floor(libre/4.4e6/60).toLocaleString('en-US')} hours of dictation.`))}
  $('checks').replaceChildren(...L);
}
async function testerMicro(){
  if(essai||prise)return;essai=true;let m;const p=armer();checks();
  try{m=await p}catch(e){essai=false;checks();toast(e.name==='NotAllowedError'?'Mic access denied':'The mic isn’t responding');return}
  let max=0,forts=0;m.surNiveau=v=>{max=Math.max(max,v);if(v>.02)forts++};
  await new Promise(s=>setTimeout(s,3500));m.surNiveau=null;essai=false;
  if(forts>6){ls['altitude.micro.teste']=m.piste.label||'phone';toast(`${nomMicro(m.piste.label)}: I can hear you`)}
  else{delete ls['altitude.micro.teste'];toast(max<.001?"This mic isn’t sending any sound":'Too quiet, move closer to the mic')}
  clearTimeout(repos);repos=setTimeout(desarmer,5000);checks();
}
async function chargerModele(m){
  if(charge)return;
  if(iPhone&&!autonome()){toast("Add Altitude to the Home Screen first");return}
  charge={v:0};navigator.storage?.persist?.();checks();let v;try{v=await navigator.wakeLock?.request('screen')}catch{}
  const avance=x=>{charge.v=x;const j=$('j-modele');if(j)j.style.width=x*100+'%'};
  try{await charger(m,x=>{avance(m==='precis'?x*.77:x)});if(m==='precis')await charger('rapide',x=>avance(.77+x*.23));ls['altitude.modele']=m;charge=null;toast('Transcription ready')}
  catch(e){console.error('chargement',e);charge=false}
  v?.release();await checks();if(charge===false)charge=null;await etat();traiter();
}
$('b-prep').onclick=()=>{if(prise)return;recue=null;ouvrir('d-prep');checks();};
$('d-prep').addEventListener('cancel',e=>{if(apprend)e.preventDefault()});
$('d-prep').addEventListener('close',()=>{apprend=null});

/* ---------- Tiroirs ---------- */
function ouvrir(id){const h=$(id).querySelector('h2');h.tabIndex=-1;h.autofocus=true;$(id).showModal()}
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.fermer').onclick=()=>d.close();
  d.addEventListener('close',()=>{lacher();garder()}); // les touches du Vibe Key reviennent à l'enregistrement
  d.addEventListener('click',e=>{if(e.target===d&&e.clientY<d.getBoundingClientRect().top)d.close()});
  let y=null;
  d.addEventListener('touchstart',e=>{const t=e.touches[0].clientY;y=d.scrollTop<=0&&t-d.getBoundingClientRect().top<70?t:null},{passive:true});
  d.addEventListener('touchend',e=>{if(y!=null&&e.changedTouches[0].clientY-y>70)d.close();y=null});
});

const vv=visualViewport,clavier=()=>{const b=document.documentElement.style;b.setProperty('--clavier',Math.max(0,innerHeight-vv.height-vv.offsetTop)+'px');b.setProperty('--vue',vv.height+'px')};
if(vv){vv.addEventListener('resize',clavier);vv.addEventListener('scroll',clavier);clavier()}

/* ---------- Démarrage ---------- */
afficher();$('micro-nom').textContent=ls['altitude.micro.nom']?'Last mic: '+nomMicro(ls['altitude.micro.nom']):'';
if('serviceWorker' in navigator){
  const sw=navigator.serviceWorker;if(sw.controller)sw.addEventListener('controllerchange',()=>toast('New version ready','Open',()=>{if(!prise)location.reload()}),{once:true});
  sw.register('sw.js').catch(e=>console.error('sw',e));
  const pris=()=>sw.controller||new Promise(ok=>sw.addEventListener('controllerchange',ok,{once:true}));
  await Promise.race([pris(),new Promise(s=>setTimeout(s,8000))]);
  // Un seul rechargement, pour activer le calcul sur plusieurs cœurs.
  if(sw.controller&&!crossOriginIsolated&&!sessionStorage.iso&&!prise){sessionStorage.iso=1;location.reload()}
}
await etat();majFile();traiter();garder();
document.documentElement.dataset.pret='1';
