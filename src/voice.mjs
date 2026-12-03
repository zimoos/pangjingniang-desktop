import {spawn} from 'node:child_process';
import {Worker} from 'node:worker_threads';
import {EventEmitter} from 'node:events';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import net from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';

export const voiceProfiles={
 reference:{label:'参考音色',instruction:'语气直接、干脆。'},
 milk:{label:'软糯小奶音',instruction:'普通话，女婴幼态小奶音，高音区，声音圆润软糯，气息轻轻的，像刚学会说话，咬字略带含混，短句之间有天真自然的小停顿，亲近、好奇，声音自然有生命力，不尖叫，不机械，不夸张卡通。'},
 tiny:{label:'学说话的小奶音',instruction:'中文女婴声音，刚学会说话的稚嫩小奶音，软软糯糯，细小而温暖，舌尖音稍轻，吐字不太利落但可以听懂，有轻微呼吸和小小的犹豫，语气好奇、开心，避免尖锐电子音。'},
 soft:{label:'轻声奶音',instruction:'普通话幼态女孩奶音，很轻很软，圆润的高音，温柔的小气声，稚嫩但不刺耳，略带初学说话的含糊和停顿，音量稳定，语速自然，亲近地对一个熟悉的人说话。'}
};
export function referenceConfigPath(dataDir) {
 return [join(dataDir,'reference-voice.json'), fileURLToPath(new URL('../config/voices/reference.json',import.meta.url))].find(existsSync);
}
export class Voice extends EventEmitter{
 constructor({profile,model='voxa-balanced',dataDir=process.env.PANGJINGNIANG_DATA_DIR||join(homedir(),'Library/Application Support/胖鲸娘'),
   modelDir=join(homedir(),'dev/agent-voice-kit/models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17'),ttsRuntime,ttsModel,ttsExecutable}={}) {
  super();
  const file=referenceConfigPath(dataDir);
  if(file){
   this.reference=JSON.parse(readFileSync(file,'utf8'));
   this.reference.audioPath=resolve(dirname(file),this.reference.audioPath);
  }
  Object.assign(this,{profile:profile||(file?'reference':'milk'),model,dataDir,ttsRuntime,ttsModel,ttsExecutable,pending:new Map(),seq:0,url:null,asrReady:false});
  if(existsSync(join(modelDir,'model.int8.onnx'))) {
   this.asr=new Worker(new URL('./asr-worker.mjs',import.meta.url),{workerData:{modelDir},execArgv:[]});
   this.asr.on('message',m=>{
    if(m.type==='ready'){this.asrReady=true;this.emit('ready');return;}
    const pending=this.pending.get(m.id);
    if(pending){clearTimeout(pending.timer);this.pending.delete(m.id);m.error?pending.reject(Error(m.error)):pending.resolve(m.text);}
   });
   this.asr.on('error',error=>{this.asrReady=false;this.asrError=error;this.emit('problem',error.message);});
  }
 }
 async waitForRecognition() {
  if(this.asrReady)return;
  if(!this.asr||this.asrError)throw Error('语音识别模型未能加载');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),60000);
  try {
   await Promise.race([once(this,'ready',{signal:controller.signal}),once(this,'problem',{signal:controller.signal}).then(()=>{throw Error('语音识别启动失败');})]);
  } finally {clearTimeout(timer);controller.abort();}
 }
 transcribe(pcm){if(!this.asrReady)throw Error('本地语音识别正在加载');if(pcm.byteLength<3200||pcm.byteLength>16000*4*25||pcm.byteLength%4)throw Error('语音长度无效，请说短一点');const copy=Uint8Array.from(pcm).buffer,id=++this.seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('本地语音识别超时'));},30000);this.pending.set(id,{resolve,reject,timer});this.asr.postMessage({id,samples:copy},[copy]);});}
 async startTTS() {
  if(this.url)return;
  if(!this.starting)this.starting=this.launchTTS().finally(()=>{this.starting=null;});
  return this.starting;
 }
 async launchTTS() {
  const port=await new Promise((resolve,reject)=>{
   const server=net.createServer();
   server.once('error',reject);
   server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port));});
  });
  const oldRoot=join(homedir(),'dev/voxa/data/breeze-tts');
  const runtime=this.ttsRuntime||join(oldRoot,'runtime');
  const executable=this.ttsExecutable||join(runtime,'.venv/bin/python');
  if(!existsSync(executable))throw Error('请先开启语音并下载运行时');
  const model=this.ttsModel||join(oldRoot,this.model==='voxa-studio'?'model':'model-8bit');
  const args=this.ttsExecutable?[model]:['-u','-m','breeze_infer.api',model,'--backend','mlx'];
  const voicesDir=join(this.dataDir,'voices/cache');
  mkdirSync(voicesDir,{recursive:true,mode:0o700});
  args.push('--host','127.0.0.1','--port',String(port),'--ws-port',this.ttsExecutable?'-1':'disabled','--chunk-first','1','--chunk-max','1','--voices-dir',voicesDir);
  this.referenceId=null;
  const child=this.tts=spawn(executable,args,{cwd:this.ttsExecutable?dirname(executable):runtime,windowsHide:true,detached:process.platform!=='win32',stdio:'ignore',
   env:{...process.env,BREEZE_MLX_QUANT:this.model==='voxa-studio'?'depth:8':'',BREEZE_MLX_COMPILE:'1',BREEZE_MLX_FAST_FIRST:'6',BREEZE_MLX_CACHE_GB:'1',TOKENIZERS_PARALLELISM:'false',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}});
  let dead=false;
  const stopped=()=>{dead=true;if(this.tts===child){this.url=null;this.referenceId=null;}};
  child.once('error',stopped);child.once('exit',stopped);
  const url='http://127.0.0.1:'+port;
  for(let i=0;i<360;i++){
   if(dead||this.tts!==child)throw Error('Voxa 推理进程已停止');
   const response=await fetch(url+'/health',{signal:AbortSignal.timeout(1000)}).catch(()=>null);
   if(response){await response.body?.cancel();if(response.ok){this.url=url;return;}}
   await delay(300);
  }
  this.stopTTS();throw Error('Voxa 加载超时');
 }
 async referenceVoice(){if(!this.reference?.audioPath||!this.reference?.text)throw Error('尚未配置参考音频');if(this.referenceId)return this.referenceId;if(this.registering)return this.registering;this.registering=(async()=>{const body=new FormData();body.set('ref_audio',new Blob([readFileSync(this.reference.audioPath)],{type:'audio/wav'}),'reference.wav');body.set('ref_text',this.reference.text);const r=await fetch(this.url+'/v1/voices',{method:'POST',body,signal:AbortSignal.timeout(90000)});if(!r.ok){await r.body?.cancel();throw Error('参考音色加载失败，请查看本地 Voxa 模型状态');}const data=await r.json();if(typeof data.id!=='string')throw Error('参考音色未返回有效编号');return this.referenceId=data.id;})();try{return await this.registering;}finally{this.registering=null;}}
 async *stream(text,{signal,profile=this.profile,instruction}={}){if(!text?.trim()||text.length>300)throw Error('语音台词需在 300 字以内');if(instruction!=null&&(typeof instruction!=='string'||!instruction.trim()||instruction.length>160))throw Error('语气描述无效');await this.startTTS();signal?.throwIfAborted();const selected=voiceProfiles[profile]||voiceProfiles.milk;const fields={text,instruction:instruction==null?selected.instruction:profile==='reference'?instruction:selected.instruction+'\n本句语气：'+instruction,cfg_scale:profile==='reference'?'1':'3.1',seed:'1107',repetition_penalty:'1.1',max_new_tokens:'1500',split_chars:'0'};if(profile==='reference')fields.voice_id=await this.referenceVoice();signal?.throwIfAborted();const r=await fetch(this.url+'/v1/audio/speech',{method:'POST',signal,body:new URLSearchParams(fields)});if(!r.ok||!r.headers.get('content-type')?.includes('audio/pcm')){await r.body?.cancel();throw Error('Voxa 语音生成失败');}let bytes=0;for await(const chunk of r.body){bytes+=chunk.length;if(bytes>12000000)throw Error('语音超过长度限制');yield chunk;}}
 stopTTS(){if(this.tts?.pid){try{if(process.platform==='win32')this.tts.kill();else process.kill(-this.tts.pid,'SIGTERM');}catch{}}this.tts=null;this.url=null;this.referenceId=null;}
 close(){this.asr?.terminate();this.stopTTS();for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('语音服务已关闭'));}this.pending.clear();}
}
