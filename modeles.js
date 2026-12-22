export const CACHE_MODELE='altitude-modele-1';
export const cle=(id,f)=>`https://modele.invalid/${id}/${f}`;
const json=t=>({'config.json':t[0],'generation_config.json':t[1],'preprocessor_config.json':339,'tokenizer.json':2480466,'tokenizer_config.json':t[2]});
export const MODELES={
  rapide:{nom:'Légère',id:'onnx-community/whisper-base',rev:'27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
    fichiers:{...json([2243,3832,282682]),'onnx/encoder_model_quantized.onnx':23201314,'onnx/decoder_model_merged_quantized.onnx':53693315}},
  precis:{nom:'Précise',id:'onnx-community/whisper-small',rev:'36050c46d777d46dc4b5f43f6d90574fc38f8732',
    fichiers:{...json([2227,3893,282683]),'onnx/encoder_model_quantized.onnx':92326160,'onnx/decoder_model_merged_quantized.onnx':156750845}}
};
export const MOTEUR={'vendor/transformers.min.js':587917,'vendor/ort-wasm-simd-threaded.asyncify.mjs':53057,'vendor/ort-wasm-simd-threaded.asyncify.wasm':26861777};
export const poids=(m,moteurSeul)=>[...(moteurSeul?[]:Object.values(MODELES[m].fichiers)),...Object.values(MOTEUR)].reduce((a,b)=>a+b,0);
export async function present(m){
  const c=await caches.open(CACHE_MODELE);
  for(const f in MODELES[m].fichiers) if(!await c.match(cle(MODELES[m].id,f))) return false;
  for(const f in MOTEUR) if(!await c.match(new URL(f,location.href).href)) return false;
  return true;
}
// Empreintes SHA-256 des fichiers publiés : un modèle modifié en route est refusé.
const EMPREINTES={"rapide":{"config.json":"f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b","generation_config.json":"61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0","preprocessor_config.json":"a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d","tokenizer.json":"27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566","tokenizer_config.json":"2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573","onnx/encoder_model_quantized.onnx":"5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46","onnx/decoder_model_merged_quantized.onnx":"fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b"},"precis":{"config.json":"457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18","generation_config.json":"f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0","preprocessor_config.json":"a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d","tokenizer.json":"27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566","tokenizer_config.json":"2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce","onnx/encoder_model_quantized.onnx":"a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92","onnx/decoder_model_merged_quantized.onnx":"ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9"}};
const local=/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const empreinte=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
// Un fichier déjà complet n'est pas repris ; un fichier de mauvaise taille est jeté.
export async function charger(m,avance){
  const M=MODELES[m],c=await caches.open(CACHE_MODELE),total=poids(m);let fait=0;
  const base=(local&&localStorage.getItem('altitude.miroir'))||'https://huggingface.co/';
  const liste=[...Object.entries(MOTEUR).map(([f,t])=>[new URL(f,location.href).href,new URL(f,location.href).href,t]),
    ...Object.entries(M.fichiers).map(([f,t])=>[cle(M.id,f),`${base}${M.id}/resolve/${M.rev}/${f}`,t,EMPREINTES[m][f]])];
  for(const [k,url,taille,sha] of liste){
    if(await c.match(k)){fait+=taille;avance(fait/total);continue}
    for(let essai=1;;essai++){
      let lu=0;
      try{
        const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('réponse '+r.status);
        const compte=new TransformStream({transform(b,ctl){lu+=b.byteLength;avance((fait+lu)/total);ctl.enqueue(b)}});
        await c.put(k,new Response(r.body.pipeThrough(compte),{headers:{'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'}}));
        if(lu!==taille)throw Error('fichier incomplet');
        if(sha&&await empreinte(await (await c.match(k)).arrayBuffer())!==sha)throw Error('fichier modifié');
        fait+=taille;break;
      }catch(e){await c.delete(k);if(essai>=4)throw e;await new Promise(s=>setTimeout(s,essai*2500))}
    }
  }
}
