// Keep generation order and audible playback order separate: a new reply never
// discards the previous reply's scheduled samples.
export class PCMPlayer{
 constructor({context=()=>new AudioContext({sampleRate:24000}),activity=()=>{},busy=()=>{},level=()=>{}}={}){Object.assign(this,{contextFactory:context,activity,busy,level,tail:Promise.resolve(),epoch:0,streams:new Map(),sources:new Set(),playUntil:0,started:0,completed:0,stopped:0,active:false,isBusy:false});}
 handle(message){if(message.event==='audio-stop'){this.stop();return Promise.resolve();}const epoch=this.epoch;const job=this.tail.catch(()=>{}).then(async()=>{if(epoch!==this.epoch)return;const data=message.data;if(message.event==='audio-start'){this.streams.set(data.id,{carry:null,sources:0,ended:false,samples:0});this.started++;this.setBusy(true);}else if(message.event==='audio-chunk')await this.append(data,epoch);else if(message.event==='audio-end'){const stream=this.streams.get(data.id);if(stream){stream.ended=true;this.finish(data.id,stream);}}});this.tail=job;return job;}
 finish(id,stream){if(stream.ended&&!stream.sources&&this.streams.get(id)===stream){this.streams.delete(id);this.completed++;if(!this.streams.size)this.setBusy(false);}}
 setBusy(value) {
  if (this.isBusy === value) return;
  this.isBusy = value;
  this.busy(value);
 }
 setActive(value){if(this.active===value)return;this.active=value;this.activity(value);if(!value)this.level(0);}
 async append(data,epoch){const stream=this.streams.get(data.id);if(!stream)return;const c=this.context??=this.contextFactory();if(c.state==='suspended')await c.resume();if(epoch!==this.epoch)return;
 let bytes=Uint8Array.from(atob(data.pcm),c=>c.charCodeAt(0));if(stream.carry!==null){const merged=new Uint8Array(bytes.length+1);merged[0]=stream.carry;merged.set(bytes,1);bytes=merged;stream.carry=null;}if(bytes.length%2){stream.carry=bytes.at(-1);bytes=bytes.subarray(0,bytes.length-1);}if(!bytes.length)return;
 const n=bytes.length/2,buffer=c.createBuffer(1,n,24000),samples=buffer.getChannelData(0),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);for(let i=0;i<n;i++)samples[i]=view.getInt16(i*2,true)/32768;
 if(!this.analyser){this.analyser=c.createAnalyser();this.analyser.fftSize=256;this.analyser.connect(c.destination);}
 const source=c.createBufferSource();source.buffer=buffer;source.connect(this.analyser);const start=Math.max(c.currentTime+.035,this.playUntil);this.playUntil=start+n/24000;this.sources.add(source);stream.sources++;stream.samples+=n;source.onended=()=>{if(!this.sources.delete(source))return;stream.sources--;this.finish(data.id,stream);if(!this.sources.size)this.setActive(false);};source.start(start);const wasActive=this.active;this.setActive(true);if(!wasActive)this.animate();
 }
 animate(){if(!this.active)return;const values=new Float32Array(256);this.analyser.getFloatTimeDomainData(values);let sum=0;for(const v of values)sum+=v*v;this.level(Math.min(1,Math.sqrt(sum/values.length)*8));if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>this.animate());}
 stop(){this.epoch++;if(this.sources.size||this.streams.size)this.stopped++;for(const source of this.sources){try{source.stop();source.disconnect();}catch{}}this.sources.clear();this.streams.clear();this.playUntil=0;this.setActive(false);this.setBusy(false);}
 diagnostics(){return{started:this.started,completed:this.completed,explicitStops:this.stopped,active:this.active,streams:this.streams.size,scheduledSources:this.sources.size,remainingSeconds:Math.max(0,this.playUntil-(this.context?.currentTime||0))};}
}
