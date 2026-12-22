// Insère une dictée dans un texte existant, en soignant espaces, majuscule et point.
const PETITS=/^(le|la|les|l'|un|une|des|du|de|d'|et|ou|où|mais|donc|car|il|elle|on|nous|vous|ils|elles|je|j'|tu|ce|cet|cette|ces|c'est|c'|ça|que|qu'|qui|quand|pour|par|dans|avec|sans|sur|sous|en|au|aux|à|si|ne|n'|pas|plus|très|aussi|comme|son|sa|ses|leur|leurs|notre|nos|votre|vos|mon|ma|mes|est|sont|alors|puis|ainsi|parce)(?=[\s'’]|$|(?<=['’]))/i;
export function inserer(texte,de,a,dit){
  de=Math.max(0,Math.min(texte.length,de));a=Math.max(de,Math.min(texte.length,a));
  const av=texte.slice(0,de),ap=texte.slice(a);let t=dit.replace(/’/g,"'").trim();
  const milieu=av.trim()&&!/[.!?…\n]\s*$/.test(av);
  if(milieu&&PETITS.test(t))t=t[0].toLowerCase()+t.slice(1);
  if(/^\s*[a-zà-ÿœ,;:.!?)]/.test(ap))t=t.replace(/[.…]+$/,'');
  const g=av&&!/[\s(«'’-]$/.test(av)&&!/^[,.;)]/.test(t)?' ':'',d=ap&&!/^[\s,.;:!?)»]/.test(ap)?' ':'';
  return {texte:av+g+t+d+ap,debut:(av+g).length,fin:(av+g+t).length};
}
// Où se retrouve une position quand le texte change autour d'elle.
export function suivre(vieux,neuf,p){
  let i=0;const m=Math.min(vieux.length,neuf.length);while(i<m&&vieux[i]===neuf[i])i++;
  let j=0;while(j<m-i&&vieux[vieux.length-1-j]===neuf[neuf.length-1-j])j++;
  if(p<=i)return p;const f=vieux.length-j;
  return p>=f?p+neuf.length-vieux.length:neuf.length-j;
}
export function extrait(t,de,a){
  const g=t.slice(Math.max(0,de-22),de).replace(/\s+/g,' '),d=t.slice(a,a+22).replace(/\s+/g,' '),s=t.slice(de,a).replace(/\s+/g,' ');
  if(s)return `« ${s.length>38?s.slice(0,20)+'…'+s.slice(-14):s} »`;
  return `${de>22?'…':''}${g} ▏ ${d}${a+22<t.length?'…':''}`;
}
// Aperçu : le texte s'il est court, sinon ses phrases les plus parlantes, dans l'ordre et sans les réécrire.
const FORT=/\b(il faut|faudra|faudrait|je veux|je voudrais|on doit|doit|dois|à revoir|ajouter|ajoute|supprimer|supprime|enlever|enlève|retirer|remplacer|remplace|corriger|changer|préciser|vérifier|manque|attention|important|erreur|faux|trop|pas assez|plutôt|prix|délai|risque)\b/gi;
const VIDES=new Set('alors aussi autre avant avec avoir beaucoup cette comme dans donc elle elles encore entre était être faire fait juste leur leurs mais même moins nous parce peut plus pour quand quelque quelques sans sont sous sur toute toutes tout tous très vous voilà vraiment'.split(' '));
export function essentiel(t,max=140){
  t=t.replace(/\s+/g,' ').trim();if(t.length<=max)return {texte:t,bref:false};
  const ph=t.split(/(?<=[.!?…])\s+/).filter((x,i,l)=>x&&l.indexOf(x)===i);if(ph.length<3)return {texte:t,bref:false};
  const mots=s=>(s.toLowerCase().match(/[a-zà-ÿœ]{4,}/g)||[]).filter(m=>!VIDES.has(m)),nb={};mots(ph.join(' ')).forEach(m=>nb[m]=(nb[m]||0)+1);
  const note=(s,i)=>{const m=mots(s);return m.reduce((a,x)=>a+nb[x]-.5,0)/Math.sqrt(m.length+2)+5*Math.min(2,(s.match(FORT)||[]).length)+(i?0:.6)-(s.length<16?3:0)};
  const pris=[];let place=max;
  for(const {s,i} of ph.map((s,i)=>({s,i,v:note(s,i)})).sort((a,b)=>b.v-a.v)){if(s.length+3<=place){pris.push({s,i});place-=s.length+3}else if(!pris.length){pris.push({s:s.slice(0,max-1).replace(/\s+\S*$/,'')+'…',i});break}}
  return {texte:pris.sort((a,b)=>a.i-b.i).map((x,k,l)=>(k&&l[k-1].i!==x.i-1?'… ':'')+x.s).join(' '),bref:true};
}
