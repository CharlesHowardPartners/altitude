// Ramène la voix à 16 kHz mono et l'envoie par paquets d'une demi-seconde.
class Capture extends AudioWorkletProcessor{
  constructor(){super();this.pas=sampleRate/16000;this.pos=0;this.som=0;this.n=0;this.buf=new Int16Array(8000);this.i=0;this.rec=false;this.pic=0;this.t=0;
    this.port.onmessage=e=>{if(e.data==='rec'){this.i=0;this.rec=true}else if(e.data==='pause'){this.vide();this.rec=false}else if(e.data==='stop'){this.vide();this.rec=false;this.port.postMessage({fin:true})}}}
  vide(){if(this.i){const p=this.buf.slice(0,this.i);this.port.postMessage({pcm:p.buffer},[p.buffer]);this.i=0}}
  process(inp){const c=inp[0][0];if(!c)return true;
    for(let k=0;k<c.length;k++){const a=Math.abs(c[k]);if(a>this.pic)this.pic=a;
      if(this.rec){this.som+=c[k];this.n++;this.pos++;
        if(this.pos>=this.pas){this.pos-=this.pas;const v=Math.max(-1,Math.min(1,this.som/this.n));this.buf[this.i++]=v*32767;this.som=0;this.n=0;if(this.i===8000)this.vide()}}}
    if(++this.t%12===0){this.port.postMessage({pic:this.pic});this.pic=0}
    return true}
}
registerProcessor('capture',Capture);
