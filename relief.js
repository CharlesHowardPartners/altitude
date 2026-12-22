// Ondes de voix : une ligne = une bande de fréquences. Graves au fond, aigus devant.
// Le présent naît au centre et se propage vers les bords.
const N=34,M=112,T=52,PAS=32,BAS=90,HAUT=7000,GLACE=[176,218,255],FEU=[255,88,48];
export function relief(cv){
  const g=cv.getContext('2d',{alpha:false}),calme=matchMedia('(prefers-reduced-motion:reduce)');
  let V,W,H,D,libre=true,der=0,reste=0,tete=0,an=null,spec=null,cible=0,visible=true,temps=0;
  // Rang 0 = tout devant = le plus aigu.
  const hist=Array.from({length:N},()=>new Float32Array(T)),env=new Float32Array(N),maxi=new Float32Array(N).fill(.5),chaud=new Float32Array(N),bornes=[];
  const taille=()=>{D=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;cv.width=W*D;cv.height=H*D;V=H-64};
  addEventListener('resize',taille);taille();
  function mesure(){
    if(an)an.getByteFrequencyData(spec);
    for(let n=0;n<N;n++){
      let v=0;
      if(an){
        const [a,b]=bornes[n];let s=0;for(let k=a;k<=b;k++)s=Math.max(s,spec[k]);s/=255;
        maxi[n]=Math.max(.5,s,maxi[n]*.996); // chaque bande garde sa propre échelle, sinon les aigus seraient invisibles
        v=Math.max(0,(s-.2)/(maxi[n]-.2));v=v*v*(3-2*Math.min(1,v));v=Math.min(1,v);
      }
      env[n]+=(v-env[n])*(v>env[n]?.7:.2);
    }
    for(let n=0;n<N;n++)hist[n][tete]=Math.max(env[n],.45*Math.max(env[n-1]||0,env[n+1]||0)); // les voisines suivent un peu : une houle, pas un pic isolé
    tete=(tete+1)%T;
  }
  const lire=(h,retard)=>{const p=tete-1-retard+2*T,i=Math.floor(p),f=p-i;return h[i%T]*(1-f)+h[(i+1)%T]*f};
  const Y=new Float32Array(M);
  function image(t){
    requestAnimationFrame(image);
    if(!visible||!libre)return;
    const vif=an||chaud[N-1]>.02||cible,dt=Math.min(120,t-der);
    if(dt<(vif?15:calme.matches?110:40))return;
    der=t;if(!calme.matches)temps+=dt/1000;
    reste+=dt;while(reste>=PAS){reste-=PAS;mesure()}
    const frac=reste/PAS;
    g.setTransform(D,0,0,D,0,0);g.fillStyle='#000';g.fillRect(0,0,W,H);g.lineJoin='round';
    const hz=V*.5,bas=V*.81,L=Math.min(W,620);
    for(let n=N-1;n>=0;n--){
      // La couleur gagne du premier plan vers l'horizon quand l'enregistrement démarre.
      const voisin=n?chaud[n-1]:cible;chaud[n]+=((cible?Math.min(cible,voisin+.25):Math.max(0,voisin-.25))-chaud[n])*Math.min(1,dt/70);
      const p=n/(N-1),z=Math.pow(1-p,1.55),y=hz+(bas-hz)*z,la=L*(.34+.6*z),am=V*(.04+.105*z),h=hist[n];
      const onde=25-20*p,vit=7.5-4.5*p,large=2.6+1.6*(1-p);let haut=0;
      for(let i=0;i<M;i++){
        const x=(i/(M-1))*2-1,ax=Math.abs(x),e=lire(h,Math.min(T-3,ax*(T-4)+1-frac));
        const houle=.5+.5*Math.sin(x*3.1+temps*.7+p*5)*Math.cos(x*1.7-temps*.45+p*3);
        const v=Math.exp(-x*x*large)*(e*(.5+.5*Math.cos(ax*onde-temps*vit))*(1+.18*Math.sin(x*4+p*9))+.085*houle);
        Y[i]=y-v*am*1.25;if(v>haut)haut=v;
      }
      const trace=()=>{g.beginPath();for(let i=0;i<M;i++){const X=W/2+((i/(M-1))*2-1)*la;i?g.lineTo(X,Y[i]):g.moveTo(X,Y[i])}};
      const f=chaud[n],c=GLACE.map((v,k)=>Math.round(v+(FEU[k]-v)*f)).join(),o=Math.min(1,.34+.66*(1-p)+haut*.6)*Math.min(1,.35+n*.2);
      const d=g.createLinearGradient(W/2-la,0,W/2+la,0);
      [[.02,0],[.27,o*.5],[.5,o],[.73,o*.5],[.98,0]].forEach(([s,a])=>d.addColorStop(s,`rgba(${c},${Math.min(1,a)})`));
      trace();g.lineTo(W/2+la,y+30);g.lineTo(W/2-la,y+30);g.fillStyle='#000';g.fill();
      trace();g.strokeStyle=d;g.lineWidth=.8+.9*z;g.stroke();
      if(haut>.16){ // les crêtes chauffent à blanc
        const b=f>.5?'255,232,205':'255,255,255',k=g.createLinearGradient(0,y-am*1.05,0,y-am*.16);
        k.addColorStop(0,`rgba(${b},${o})`);k.addColorStop(1,`rgba(${b},0)`);g.strokeStyle=k;g.lineWidth=1+1.1*z;g.stroke();
      }
    }
  }
  requestAnimationFrame(image);
  document.addEventListener('visibilitychange',()=>visible=!document.hidden);
  return {
    brancher(a){
      an=a;spec=a?new Uint8Array(a.frequencyBinCount):null;if(!a)return;
      const hzParCase=a.context.sampleRate/a.fftSize,f=i=>BAS*Math.pow(HAUT/BAS,i/N);
      for(let n=0;n<N;n++){const i=N-1-n,k=Math.max(1,Math.round(f(i)/hzParCase));bornes[n]=[k,Math.min(spec.length-1,Math.max(k,Math.round(f(i+1)/hzParCase)-1))]}
    },
    feu(v){cible=v?1:0},
    montrer(v){libre=v}, // rien à dessiner quand la liste couvre l'écran
    bandes:()=>[...env]
  };
}
