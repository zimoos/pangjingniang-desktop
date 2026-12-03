import {PCMPlayer} from './audio-player.mjs';
import {WakeWindow,WakeConversation,EnergyGate,hasSpeechText} from './voice-input.mjs';
const $=id=>document.getElementById(id),api=window.whale;const pet=new URLSearchParams(location.search).get('view')!=='panel';if(!pet){document.body.classList.add('panel');document.getElementById('chat-input').focus();}let state,selected,thinking=false,utteranceId=0;
const labels={working:'正在执行',idle:'空闲',failed:'执行失败',needs_attention:'需要你处理',not_connected:'尚未连接',connecting:'连接中',reconnecting:'重新连接中'};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function request(method,params){try{return await api.request(method,params);}catch(e){notice(e.message);throw e;}}
let voiceConsent;
async function voiceRequest(method, params = {}) {
 try { return await api.request(method, params); }
 catch (error) {
  const prefix = '语音下载确认｜';
  if (!error.message.startsWith(prefix)) throw error;
  const dialog = $('voice-download');
  if (!voiceConsent) {
   $('voice-download-size').textContent = error.message.slice(prefix.length);
   dialog.returnValue = '';
   voiceConsent = new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'download'), {once:true})).finally(() => { voiceConsent = undefined; });
   dialog.showModal();
  }
  if (!await voiceConsent) return null;
  return api.request(method, {...params, allowDownload:true});
 }
}
let bubbleTimer;function notice(text){if(pet){$('bubble').textContent=text;$('bubble').classList.remove('hidden');clearTimeout(bubbleTimer);bubbleTimer=setTimeout(()=>$('bubble').classList.add('hidden'),14000);}else $('notice').textContent=text;}
const performanceState = { mode: 'idle', emotion: 'neutral', speaking: false };
let selectedMotion, motionTimer, lastPerformance;
function updatePerformance(restart = false) {
 const visible = { ...performanceState, mode: selectedMotion ?? performanceState.mode };
 if (!restart && lastPerformance?.mode === visible.mode && lastPerformance?.speaking === visible.speaking) return;
 lastPerformance = visible;
 $('character').contentWindow?.postMessage({ type: 'whale.performance', state: visible }, location.origin);
}
function perform(mode, speaking = false) {
 performanceState.mode = mode;
 performanceState.speaking = speaking;
 updatePerformance();
}
function playMotion(motion) {
 selectedMotion = motion;
 clearTimeout(motionTimer);
 updatePerformance(true);
 motionTimer = setTimeout(() => {
  selectedMotion = undefined;
  updatePerformance();
 }, 5000);
}
function mouth(value){$('character').contentWindow?.postMessage({type:'whale.mouth',value},location.origin);}
function render(s){state=s;if(pet){const count=s.threads.filter(t=>t.managed).length;const detail=s.connected?`跟进 ${count} 个对话`:s.router.model;$('pet-status').textContent=['胖鲸娘',detail,mic?'语音已开启':''].filter(Boolean).join(' · ');return;}
 $('speech-enabled').checked=s.voice.enabled??true;
 const codexLabel = s.connected ? 'Codex 已连接' : s.codexStarted ? 'Codex 尚未连接' : '';
 $('connection').textContent=[s.router.ready?s.router.model:'请连接模型',codexLabel,'本地语音'+(s.voice.ready?'就绪':'未开启')].filter(Boolean).join(' · ');
 const query=$('search').value.toLowerCase();const threads=s.threads.filter(t=>(t.title+' '+t.cwd).toLowerCase().includes(query));$('counts').textContent=s.threads.filter(t=>t.managed).length+' 个跟进中';$('threads').innerHTML=threads.map(t=>`<div class="thread ${selected===t.id?'selected':''}" data-id="${escape(t.id)}"><strong>${escape(t.title)}</strong><small>${escape(t.cwd?.split('/').at(-1)||'本机')}</small><br><span class="badge ${t.status}">${labels[t.status]||escape(t.status)}</span>${t.managed?'<span class="badge managed">跟进中</span>':''}</div>`).join('');
 for(const el of $('threads').children)el.onclick=()=>{selected=el.dataset.id;render(state);};
 const t=s.threads.find(t=>t.id===selected);if(t){$('detail').innerHTML=`<h2>${escape(t.title)}</h2><p>${escape(t.cwd)}</p><span class="badge ${t.status}">${labels[t.status]||escape(t.status)}</span><div class="actions"><button id="follow-selected">${t.managed?'停止跟进':'交给胖鲸娘跟进'}</button>${t.managed?'<button id="ask-selected">让她汇报这个任务</button><button id="interrupt-selected">暂停执行</button>':''}</div>${t.activity?`<p class="activity">${escape(t.activity.command||t.activity.type)} · ${escape(t.activity.status||'')}</p>`:''}${t.requests?.length?'<p>需要你确认或回答，请在 Codex 对话中处理。</p>':''}`;
 $('follow-selected').onclick=()=>request(t.managed?'unfollow':'follow',{id:t.id});if(t.managed){$('ask-selected').onclick=()=>chat(`汇报这个任务：${t.id}（${t.title}）。`);$('interrupt-selected').onclick=()=>request('interrupt',{id:t.id});}}
 $('messages').innerHTML=s.chat.map(m=>`<div class="message ${m.role}">${escape(m.text)}</div>`).join('');$('messages').scrollTop=$('messages').scrollHeight;
 if(!$('voice-profile').options.length){for(const[id,v]of Object.entries(s.voice.profiles))$('voice-profile').add(new Option(v.label,id));}$('voice-profile').value=s.voice.profile;
}
async function chat(text, { voice = false } = {}) {
 if (!text.trim()) return;
 const turn = Symbol('voice-turn');
 if (voice) conversation.hold(turn, true);
 try {
  notice(text);
  perform('work');
  await request('chat', { text });
 } finally {
  if (voice) conversation.hold(turn, false);
 }
}
for(const[form,input]of[['pet-form','pet-input'],['chat-form','chat-input']])$(form).onsubmit=e=>{e.preventDefault();const text=$(input).value;$(input).value='';chat(text).catch(()=>{});};
$('chat-input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('chat-form').requestSubmit();}};
if(api.modelSettings){$('model-settings').hidden=false;$('model-settings').onclick=()=>api.modelSettings().catch(e=>notice(String(e)));}
$('panel-button').onclick=()=>api.panel();$('refresh').onclick=()=>request('status');$('search').oninput=()=>state&&render(state);
$('new-worker').onsubmit=async e=>{e.preventDefault();const t=await request('create',{cwd:$('cwd').value});selected=t.id;};
$('voice-profile').onchange=()=>request('voice',{profile:$('voice-profile').value});
$('audition').onclick=()=>voiceRequest('speak',{text:'在呢，我是胖鲸娘。你把事情交给我，我帮你看着他们干活。',profile:$('voice-profile').value}).catch(e=>notice(e.message));
$('speech-enabled').onchange=async()=>{
 const control = $('speech-enabled'), enabled = control.checked;
 control.disabled = true;
 try { if (!await voiceRequest('speech-enabled',{enabled})) control.checked = !enabled; }
 catch(error) { control.checked = !enabled; notice(error.message); }
 finally { control.disabled = false; }
};
api.onFocus(()=>$(pet ? 'pet-input' : 'chat-input').focus());
const conversation = new WakeConversation();
let playback = false;
let playbackBusy = false;
const player = new PCMPlayer({
 activity(active) {
  playback = active;
  perform(active ? 'talk' : thinking ? 'work' : 'idle', active);
 },
 busy(active) {
  playbackBusy = active;
  conversation.hold('playback', active);
 },
 level: mouth,
});
$('stop-button').onclick=()=>{player.stop();request('stop-speech').catch(()=>{});};
api.onEvent(m=>{if(m.event==='state')render(m.data);if(m.event==='notice')notice(m.data.text);if(m.event==='thinking'){thinking=m.data;perform(playback?'talk':thinking?'work':'idle',playback);$('thinking').textContent=thinking?'胖鲸娘正在处理…':'';$('chat-submit').disabled=thinking;}if(m.event==='reply')notice(m.data.text);if(pet&&m.event==='speech-queue')conversation.hold('speech-queue',m.data);if(pet&&m.event==='avatar-motion')playMotion(m.data.motion);if(pet&&m.event.startsWith('audio-'))player.handle(m).catch(e=>notice(e.message));});
let captureFrames=0,captureRms=0,micGeneration=0,wakeWindow,energyGate;let pendingUtterances=[];let mic=false,micStream,micContext,processor,recording=false,recordingWakeAcknowledged=false,voiceBuffers=[],preRoll=[],lastVoice=0,voiceSamples=0,voicedSamples=0,recognizing=false;
function concat(list){const n=list.reduce((s,b)=>s+b.length,0),v=new Float32Array(n);let i=0;for(const b of list){v.set(b,i);i+=b.length;}return v;}
function resample(input,rate){if(rate===16000)return input;const n=Math.round(input.length*16000/rate),out=new Float32Array(n);for(let i=0;i<n;i++){const x=i*rate/16000,j=Math.floor(x),a=x-j;out[i]=input[j]*(1-a)+(input[Math.min(j+1,input.length-1)]||0)*a;}return out;}
function acknowledgeWake(){notice('在呢，我听着。');perform('wave');request('speak',{text:'在呢，你说。'}).catch(()=>{});}
async function recognize(buffers,options={}){const {wakeOnly=false}=options;if(recognizing){if(!wakeOnly){pendingUtterances=pendingUtterances.slice(-1);pendingUtterances.push({buffers,options});}return;}recognizing=true;const generation=micGeneration,rate=micContext.sampleRate;try{const samples=resample(concat(buffers),rate);const bytes=new Uint8Array(samples.buffer);let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));const{text}=await request('asr',{pcm:btoa(binary)});if(!mic||generation!==micGeneration)return;window.whaleLastTranscript=text;window.whaleTranscripts=[...(window.whaleTranscripts||[]).slice(-9),{text,wakeOnly,at:Date.now()}];const intent=conversation.accept(text,options);if(intent.type==='ignore')return;if(intent.type==='wake'){recording=true;recordingWakeAcknowledged=true;voiceBuffers=wakeWindow.frames.slice();voiceSamples=wakeWindow.samples;voicedSamples=wakeWindow.voicedSamples;lastVoice=Date.now();}if(intent.acknowledge)acknowledgeWake();if(intent.type==='utterance'&&hasSpeechText(intent.command))chat(intent.command,{voice:true}).catch(()=>{});}catch(e){if(mic&&generation===micGeneration)notice(e.message);}finally{recognizing=false;const next=pendingUtterances.shift();if(next&&mic)recognize(next.buffers,next.options);}}
async function startMic(){if(api.modelSettings && !await voiceRequest('prepare_voice'))return;if(!await api.microphone())throw Error('请在系统设置中允许胖鲸娘使用麦克风');micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});micContext=new AudioContext();await micContext.resume();wakeWindow=new WakeWindow(micContext.sampleRate);energyGate=new EnergyGate();const source=micContext.createMediaStreamSource(micStream);await micContext.audioWorklet.addModule('capture-worklet.js');processor=new AudioWorkletNode(micContext,'whale-capture');const mute=micContext.createGain();mute.gain.value=0;source.connect(processor);processor.connect(mute);mute.connect(micContext.destination);micGeneration++;mic=true;$('mic-button').textContent='语音已开';
 processor.port.onmessage=({data:input})=>{if(!mic)return;const now=Date.now(),rate=micContext.sampleRate;let energy=0;for(const v of input)energy+=v*v;captureFrames++;captureRms=Math.sqrt(energy/input.length);const voiced=energyGate.accept(captureRms);if(playbackBusy&&!recording){wakeWindow.clear();preRoll=[];return;}wakeWindow.push(input,now,voiced);preRoll.push(input);while(preRoll.reduce((n,b)=>n+b.length,0)>rate*.3)preRoll.shift();
 if (!recording && !conversation.isAwake(now)) {
  if (!recognizing) {
   const scan = wakeWindow.next(now);
   if (scan) recognize(scan, { wakeOnly: true });
  }
  return;
 }
 if(voiced){lastVoice=now;if(!recording){recording=true;recordingWakeAcknowledged=false;voiceBuffers=[...preRoll];voiceSamples=voiceBuffers.reduce((n,b)=>n+b.length,0);voicedSamples=0;}}
 if(recording){voiceBuffers.push(input);voiceSamples+=input.length;if(voiced)voicedSamples+=input.length;if(now-lastVoice>800||voiceSamples>rate*12){const buffers=voiceBuffers,wakeAcknowledged=recordingWakeAcknowledged,speech=voicedSamples;recording=false;recordingWakeAcknowledged=false;voiceBuffers=[];voiceSamples=0;voicedSamples=0;if(speech>=rate*.12)recognize(buffers,{wakeAcknowledged,startedAwake:true});}}};if(state)render(state);}
async function stopMic(){mic=false;micGeneration++;recording=false;recordingWakeAcknowledged=false;voiceBuffers=[];preRoll=[];pendingUtterances=[];wakeWindow?.clear();voiceSamples=0;voicedSamples=0;conversation.reset();micStream?.getTracks().forEach(t=>t.stop());processor?.disconnect();await micContext?.close();$('mic-button').textContent='开启语音';if(state)render(state);}
$('mic-button').onclick=()=>{localStorage.setItem('mic-enabled',mic?'false':'true');(mic?stopMic():startMic()).catch(e=>notice(e.message));};
// Keep the window interactive only over painted character pixels or controls.
if(pet){let drag;const frame=$('character');
 function hit(event, inside) {
   let interactive = !!event.target.closest?.('button,input,form,.bubble');
   if (inside) {
     const doc = frame.contentDocument, canvas = doc?.querySelector('canvas');
     if (canvas) {
       const rect = canvas.getBoundingClientRect();
       const x = Math.floor((event.clientX - rect.left) / rect.width * canvas.width);
       const y = Math.floor((rect.bottom - event.clientY) / rect.height * canvas.height);
       try {
         const pixel = new Uint8Array(4), gl = canvas.getContext('webgl');
         gl.readPixels(Math.max(0,x), Math.max(0,y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
         interactive = pixel[3] > 15;
       } catch { interactive = true; }
     } else {
       interactive = doc?.elementFromPoint(event.clientX,event.clientY)?.id === 'pet-icon';
     }
   }
   api.mouse(interactive || !!drag);
 }
 document.addEventListener('mousemove',e=>hit(e,false));frame.onload=()=>{const d=frame.contentDocument;d.addEventListener('mousemove',e=>{hit(e,true);if(drag&&e.buttons===1){api.drag({dx:e.screenX-drag.x,dy:e.screenY-drag.y});drag={x:e.screenX,y:e.screenY};}});d.addEventListener('mousedown',e=>{if(e.button===0)drag={x:e.screenX,y:e.screenY};});d.addEventListener('mouseup',()=>drag=null);updatePerformance(true);};
 // A native window ignoring clicks no longer receives browser mousemove events.
 if (api.pointerWhenIgnored) setInterval(async () => {
   if (document.hidden) return;
   const position = await api.pointerWhenIgnored();
   if (!position) return;
   const [x,y] = position;
   const target = document.elementFromPoint(x,y);
   if (!target) return;
   if (target === frame) {
     const box = frame.getBoundingClientRect();
     hit({target,clientX:x-box.left,clientY:y-box.top},true);
   } else hit({target,clientX:x,clientY:y},false);
 },100);
}
request('status').then(snapshot=>snapshot&&render(snapshot)).catch(()=>{});
if(pet)api.preferences().then(p=>{if(p.autoMic&&localStorage.getItem('mic-enabled')==='true')startMic().catch(e=>notice(e.message));});

window.whaleAudioDiagnostics=()=>({mic,captureState:micContext?.state,sampleRate:micContext?.sampleRate,captureFrames,captureRms,tracks:micStream?.getAudioTracks().map(t=>({enabled:t.enabled,muted:t.muted,ready:t.readyState,settings:t.getSettings()})),recording,voiceSamples,recognizing,wakeWindowSamples:wakeWindow?.samples,speechThreshold:energyGate?.threshold,awake:conversation.isAwake(),awakeUntil:conversation.awakeUntil});
// Test mode accepts a recorded waveform through the same capture/VAD pipeline.
// The production desktop never exposes this entry point.
api.preferences().then(p=>{if(!p.autoMic&&!window.__TAURI__)window.whaleInjectTestAudio=async bytes=>{if(!mic)await startMic();const buffer=await micContext.decodeAudioData(new Uint8Array(bytes).buffer);const source=micContext.createBufferSource();source.buffer=buffer;source.connect(processor);source.start();};});

window.whalePlaybackDiagnostics=()=>({...player.diagnostics(),outputOwner:pet});
