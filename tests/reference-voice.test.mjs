import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import{mkdtempSync,writeFileSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path';import{Voice}from'../src/voice.mjs';
async function fixture(t,{rejectReference=false}={}){
 const directory=mkdtempSync(join(tmpdir(),'whale-reference-')),audioPath=join(directory,'ref.wav');writeFileSync(audioPath,Buffer.from('private reference bytes'));let registrations=0;const speech=[];
 const server=createServer(async(req,res)=>{const chunks=[];for await(const b of req)chunks.push(b);const bytes=Buffer.concat(chunks);
 if(req.url==='/v1/voices'){registrations++;if(rejectReference){res.writeHead(422).end('{}');return;}const body=await new Request('http://localhost',{method:'POST',headers:req.headers,body:bytes}).formData();assert.equal(body.get('ref_text'),'这是参考句。');assert.equal(await body.get('ref_audio').text(),'private reference bytes');res.setHeader('content-type','application/json');res.end(JSON.stringify({id:'local-reference-id'}));}
 else{speech.push(Object.fromEntries(new URLSearchParams(bytes.toString())));res.setHeader('content-type','audio/pcm');res.end(Buffer.from([1,0,2,0]));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const voice=Object.assign(Object.create(Voice.prototype),{profile:'reference',reference:{audioPath,text:'这是参考句。'},url:`http://127.0.0.1:${server.address().port}`,startTTS:async()=>{}});t.after(async()=>{await new Promise(r=>server.close(r));rmSync(directory,{recursive:true});});return{voice,speech,get registrations(){return registrations;}};
}
test('reference speech registers local audio once and binds each generation to its voice ID',async t=>{
 const f=await fixture(t);for(let i=0;i<2;i++){const chunks=[];for await(const b of f.voice.stream('在呢。'))chunks.push(b);assert.equal(Buffer.concat(chunks).length,4);}
 assert.equal(f.registrations,1);assert.equal(f.speech.length,2);for(const request of f.speech){assert.equal(request.voice_id,'local-reference-id');assert.equal(request.cfg_scale,'1');assert.equal(request.instruction,'语气直接、干脆。');}
});
test('failed reference enrollment cannot silently substitute a generic voice',async t=>{
 const f=await fixture(t,{rejectReference:true});await assert.rejects(async()=>{for await(const b of f.voice.stream('在呢。')){}},/参考音色加载失败/);assert.equal(f.speech.length,0);
});

test('Voxa receives context tone as instruction and only the reply as spoken text',async t=>{
 const f=await fixture(t);for await(const b of f.voice.stream('别磨叽了，先干一件。',{instruction:'有点小脾气、直接干脆的说'})){}
 assert.equal(f.speech[0].instruction,'有点小脾气、直接干脆的说');assert.equal(f.speech[0].text,'别磨叽了，先干一件。');assert.equal(f.speech[0].voice_id,'local-reference-id');
});
