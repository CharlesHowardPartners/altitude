// Fabrique le Word, le zip et l'audio de secours sur le téléphone, sans bibliothèque ni réseau.
const enc=new TextEncoder();
const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0});
const crc=b=>{let c=~0;for(let i=0;i<b.length;i++)c=T[(c^b[i])&255]^(c>>>8);return ~c>>>0};
export function zip(fichiers,type='application/zip'){
  const d=new Date(),h=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),j=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  const corps=[],index=[];let pos=0,ti=0;
  for(const {nom,data} of fichiers){
    const n=enc.encode(nom),b=typeof data==='string'?enc.encode(data):new Uint8Array(data),c=crc(b);
    const tete=(sig,extra)=>{
      const v=new DataView(new ArrayBuffer(extra?46:30));let o=0;const u4=x=>{v.setUint32(o,x,true);o+=4},u2=x=>{v.setUint16(o,x,true);o+=2};
      u4(sig);if(extra)u2(20);u2(20);u2(0x800);u2(0);u2(h);u2(j);u4(c);u4(b.length);u4(b.length);u2(n.length);u2(0);
      if(extra){u2(0);u2(0);u2(0);u4(0);u4(pos)}
      return new Uint8Array(v.buffer)};
    const l=tete(0x04034b50),x=tete(0x02014b50,true);
    corps.push(l,n,b);index.push(x,n);pos+=30+n.length+b.length;ti+=46+n.length;
  }
  const f=new DataView(new ArrayBuffer(22));f.setUint32(0,0x06054b50,true);f.setUint16(8,fichiers.length,true);f.setUint16(10,fichiers.length,true);f.setUint32(12,ti,true);f.setUint32(16,pos,true);
  return new Blob([...corps,...index,new Uint8Array(f.buffer)],{type});
}
const x=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const par=(t,o={})=>`<w:p><w:pPr>${o.titre?`<w:pStyle w:val="${o.titre}"/>`:''}${o.lie?'<w:keepNext/>':''}<w:spacing w:before="${o.av||0}" w:after="${o.ap??120}"/></w:pPr>${String(t).split('\n').map((l,i)=>`<w:r><w:rPr>${o.gris?'<w:color w:val="5F6B78"/>':''}${o.pt?`<w:sz w:val="${o.pt*2}"/>`:''}</w:rPr>${i?'<w:br/>':''}<w:t xml:space="preserve">${x(l)}</w:t></w:r>`).join('')}</w:p>`;
export function word(titre,sousTitre,groupes){
  let c=par(titre,{titre:'Title',ap:60})+par(sousTitre,{gris:1,ap:240});
  for(const g of groupes){c+=par(g.titre,{titre:'Heading1',av:280,ap:80});g.notes.forEach(n=>{c+=par(n.entete,{gris:1,pt:9,ap:20,lie:1})+par(n.texte,{ap:160})})}
  const ns='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const st=(id,nom,pt,av)=>`<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nom}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>${av?'<w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr>':''}<w:rPr><w:b/><w:sz w:val="${pt*2}"/></w:rPr></w:style>`;
  const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006',A='application/vnd.openxmlformats-officedocument.wordprocessingml';
  return zip([
    {nom:'[Content_Types].xml',data:`${H}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${A}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${A}.styles+xml"/></Types>`},
    {nom:'_rels/.rels',data:`${H}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`},
    {nom:'word/_rels/document.xml.rels',data:`${H}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>`},
    {nom:'word/styles.xml',data:`${H}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Avenir Next LT Pro" w:hAnsi="Avenir Next LT Pro" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${st('Title','Title',22)}${st('Heading1','heading 1',15,1)}</w:styles>`},
    {nom:'word/document.xml',data:`${H}<w:document ${ns}><w:body>${c}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>`}
  ],A+'.document');
}
export function wav(paquets){
  const n=paquets.reduce((a,b)=>a+b.byteLength,0),v=new DataView(new ArrayBuffer(44)),s=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  s(0,'RIFF');v.setUint32(4,36+n,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,n,true);
  return new Blob([v,...paquets],{type:'audio/wav'});
}
