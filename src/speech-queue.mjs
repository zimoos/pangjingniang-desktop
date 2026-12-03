export function splitSpeech(text,limit=220){
 let remaining=String(text).replace(/[*#`]/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').trim();const parts=[];
 while(remaining.length>limit){const prefix=remaining.slice(0,limit);let at=-1;for(const match of prefix.matchAll(/[。！？；\n]/g))at=match.index+1;if(at<limit/3){for(const match of prefix.matchAll(/[，、,\s]/g))at=match.index+1;}if(at<1)at=limit;if(/[\uD800-\uDBFF]/.test(remaining[at-1]))at--;parts.push(remaining.slice(0,at));remaining=remaining.slice(at);}
 if(remaining)parts.push(remaining);return parts;
}
export class SpeechQueue{
 constructor({voice,send}){Object.assign(this,{voice,send,tail:Promise.resolve(),epoch:0,controller:null,cache:new Map(),closed:false});}
 enqueue(text,profile=this.voice.profile,{instruction}={}){const epoch=this.epoch;const parts=splitSpeech(text);const job=this.tail.catch(()=>{}).then(async()=>{
  if(this.closed||epoch!==this.epoch)return;const controller=new AbortController();this.controller=controller;
  try{for(const part of parts){if(controller.signal.aborted||epoch!==this.epoch)break;const id=crypto.randomUUID();this.send({event:'audio-start',data:{id,sampleRate:24000}});try{const cache=instruction==null&&part==='在呢，你说。'?this.cache.get(profile):null;if(cache){for(const b of cache)this.send({event:'audio-chunk',data:{id,pcm:b.toString('base64')}});}else for await(const b of this.voice.stream(part,{profile,instruction,signal:controller.signal})){if(controller.signal.aborted||epoch!==this.epoch)break;this.send({event:'audio-chunk',data:{id,pcm:Buffer.from(b).toString('base64')}});}}finally{this.send({event:'audio-end',data:{id}});}}}catch(e){if(!controller.signal.aborted)throw e;}finally{if(this.controller===controller)this.controller=null;}
 });this.tail=job;return job;}
 warm(profile=this.voice.profile){const epoch=this.epoch;const job=this.tail.catch(()=>{}).then(async()=>{if(this.closed||epoch!==this.epoch||this.cache.has(profile))return;const controller=new AbortController();this.controller=controller;try{const chunks=[];for await(const b of this.voice.stream('在呢，你说。',{profile,signal:controller.signal})){if(controller.signal.aborted)return;chunks.push(Buffer.from(b));}if(epoch===this.epoch)this.cache.set(profile,chunks);}catch(e){if(!controller.signal.aborted)throw e;}finally{if(this.controller===controller)this.controller=null;}});this.tail=job;return job;}
 stop(){this.epoch++;this.controller?.abort();this.voice.stopTTS();this.send({event:'audio-stop',data:{reason:'user'}});}
 close(){this.closed=true;this.stop();}
}
