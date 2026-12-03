import test from 'node:test';import assert from 'node:assert/strict';import{PCMPlayer}from'../public/audio-player.mjs';
function fixture(){const sources=[],active=[],busy=[];const context={currentTime:0,state:'running',destination:{},createAnalyser(){return{fftSize:256,connect(){},getFloatTimeDomainData(v){v.fill(0);}};},createBuffer(channels,n,rate){return{duration:n/rate,getChannelData:()=>new Float32Array(n)};},createBufferSource(){const s={connect(){},disconnect(){},start(at){this.at=at;},stop(){this.stopped=true;}};sources.push(s);return s;}};return{sources,context,active,busy,player:new PCMPlayer({context:()=>context,activity:v=>active.push(v),busy:v=>busy.push(v)})};}
const message=(event,id,bytes)=>({event,data:{id,pcm:bytes?.toString('base64')}});
test('a new utterance waits after scheduled samples instead of stopping them',async()=>{
 const f=fixture(),pcm=Buffer.alloc(48000);
 for(const id of ['first','second'])for(const event of ['audio-start','audio-chunk','audio-end'])await f.player.handle(message(event,id,pcm));
 assert.equal(f.sources.length,2);assert.equal(f.sources[0].stopped,undefined);assert.ok(f.sources[1].at>=f.sources[0].at+1);f.sources[0].onended();assert.equal(f.player.diagnostics().active,true);f.sources[1].onended();assert.equal(f.player.diagnostics().completed,2);assert.deepEqual(f.active,[true,false]);
});
test('PCM boundaries and suspended context preserve event order',async()=>{
 const f=fixture();let resume;f.context.state='suspended';f.context.resume=()=>new Promise(r=>resume=()=>{f.context.state='running';r();});
 await f.player.handle(message('audio-start','one'));const first=f.player.handle(message('audio-chunk','one',Buffer.from([1])));await new Promise(r=>setImmediate(r));const next=f.player.handle(message('audio-chunk','one',Buffer.from([0,2,0])));const end=f.player.handle(message('audio-end','one'));resume();await Promise.all([first,next,end]);assert.equal(f.sources.length,1);assert.equal(f.sources[0].buffer.duration,2/24000);f.sources[0].onended();assert.equal(f.player.diagnostics().completed,1);
});
test('explicit Stop clears audio waiting for context resume and all scheduled sources',async()=>{
 const f=fixture();await f.player.handle(message('audio-start','one'));await f.player.handle(message('audio-chunk','one',Buffer.alloc(48000)));f.player.stop();assert.equal(f.sources[0].stopped,true);assert.equal(f.player.diagnostics().remainingSeconds,0);assert.equal(f.player.diagnostics().scheduledSources,0);await f.player.handle(message('audio-chunk','one',Buffer.alloc(48000)));assert.equal(f.sources.length,1);
});

test('playback stays busy between chunks and until the final audible sample', async () => {
  const f = fixture();
  await f.player.handle(message('audio-start', 'one'));
  await f.player.handle(message('audio-chunk', 'one', Buffer.alloc(48000)));
  f.sources[0].onended();
  assert.deepEqual(f.busy, [true]);
  await f.player.handle(message('audio-chunk', 'one', Buffer.alloc(48000)));
  await f.player.handle(message('audio-end', 'one'));
  assert.deepEqual(f.busy, [true]);
  f.sources[1].onended();
  assert.deepEqual(f.busy, [true, false]);
});
