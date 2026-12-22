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
