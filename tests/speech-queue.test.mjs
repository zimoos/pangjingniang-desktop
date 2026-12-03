import test from 'node:test';import assert from 'node:assert/strict';import{SpeechQueue,splitSpeech}from'../src/speech-queue.mjs';
test('a second reply cannot abort or drop the first reply',async()=>{
 const events=[],spoken=[];let release,entered;const blocked=new Promise(r=>release=r),started=new Promise(r=>entered=r);let stopped=0;
 const voice={profile:'reference',stopTTS(){stopped++;},async *stream(text,{signal}){spoken.push(text);if(spoken.length===1){entered();await blocked;assert.equal(signal.aborted,false);}yield Buffer.from([1,0]);}};
 const queue=new SpeechQueue({voice,send:e=>events.push(e)});const first=queue.enqueue('第一句话。');await started;const second=queue.enqueue('第二句话。');release();await Promise.all([first,second]);assert.equal(stopped,0);assert.deepEqual(spoken,['第一句话。','第二句话。']);assert.deepEqual(events.map(e=>e.event),['audio-start','audio-chunk','audio-end','audio-start','audio-chunk','audio-end']);
});
test('long replies retain the complete last sentence and split within the model limit',()=>{
 const text=('这是第一句话，完整说完。'.repeat(45))+'这是最后一句，一定要说完。';const parts=splitSpeech(text);assert.ok(parts.length>2);assert.ok(parts.every(p=>p.length<=220));assert.equal(parts.join(''),text);assert.ok(parts.at(-1).endsWith('一定要说完。'));
});
test('explicit Stop cancels active generation and discards pending speech',async()=>{
 let entered;const ready=new Promise(r=>entered=r),events=[],spoken=[];const voice={profile:'reference',stopTTS(){},async *stream(text,{signal}){spoken.push(text);entered();await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));if(!signal.aborted)yield Buffer.from([1,0]);}};
 const queue=new SpeechQueue({voice,send:e=>events.push(e)});const first=queue.enqueue('正在说。');await ready;const second=queue.enqueue('不应播放。');queue.stop();await Promise.all([first,second]);assert.deepEqual(spoken,['正在说。']);assert.equal(events.filter(e=>e.event==='audio-stop').length,1);assert.equal(events.filter(e=>e.event==='audio-chunk').length,0);
});

test('context tone follows every segment and bypasses the fixed wake-reply cache',async()=>{
 const spoken=[],voice={profile:'reference',stopTTS(){},async *stream(text,options){spoken.push({text,...options});yield Buffer.from([1,0]);}};const queue=new SpeechQueue({voice,send(){}});queue.cache.set('reference',[Buffer.from([9,0])]);
 await queue.enqueue('在呢，你说。',undefined,{instruction:'有点不耐烦的说'});await queue.enqueue('这句话必须完整说完。'.repeat(30),undefined,{instruction:'认真、干脆的说'});
 assert.equal(spoken[0].text,'在呢，你说。');assert.equal(spoken[0].instruction,'有点不耐烦的说');assert.ok(spoken.length>2);assert.ok(spoken.slice(1).every(s=>s.instruction==='认真、干脆的说'&&!s.text.includes('的说')));
});
