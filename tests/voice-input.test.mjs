import test from 'node:test';
import assert from 'node:assert/strict';
import {WakeWindow,WakeConversation,EnergyGate,wakeCommand} from '../public/voice-input.mjs';

test('continuous speech is scanned without waiting for silence; audio stays bounded',()=>{
 const window=new WakeWindow(16000),scans=[];
 for(let now=0;now<10000;now+=20){window.push(new Float32Array(320),now,true);const scan=window.next(now);if(scan)scans.push({now,length:scan.reduce((n,b)=>n+b.length,0)});}
 assert.ok(scans[0].now<1500);assert.ok(scans.length>=8);assert.ok(scans.every(s=>s.length<=64000));
});
test('silence alone never triggers ASR and stale voice expires',()=>{
 const window=new WakeWindow(16000);
 for(let now=0;now<3000;now+=20){window.push(new Float32Array(320),now,false);assert.equal(window.next(now),null);}
 window.push(new Float32Array(320),3000,true);assert.equal(window.next(3000),null);for(let now=3020;now<=3100;now+=20)window.push(new Float32Array(320),now,true);assert.ok(window.next(3100));assert.equal(window.next(5000),null);window.clear();assert.equal(window.samples,0);assert.equal(window.next(6000),null);
});
test('wake phrase aliases keep the command, and ordinary conversation cannot wake her',()=>{
 for(const text of ['胖鲸娘，你是谁？','胖金良，你是谁？','庞精酿，你是谁？','胖 鲸 娘，你是谁？','胖景娘，你是谁？','胖井娘，你是谁？','胖经娘，你是谁？','胖静娘，你是谁？','胖金年，你是谁？'])assert.equal(wakeCommand(text)?.command,'你是谁？');
 assert.equal(wakeCommand('今天工作进度如何？'),null);assert.equal(wakeCommand('胖鲸娘。').command,'');
});

test('quiet speech passes the adaptive gate while room silence remains rejected',()=>{
 const gate=new EnergyGate();for(let i=0;i<300;i++)assert.equal(gate.accept(.00005),false);assert.equal(gate.accept(.006),true);assert.ok(gate.threshold<.006);assert.ok(.006<.018);
});
test('a short single call gets a complete scan soon after the final syllable',()=>{
 const window=new WakeWindow(16000),scans=[];for(let now=0;now<5000;now+=20){window.push(new Float32Array(320),now,now>=3000&&now<3280);if(window.next(now))scans.push(now);}assert.ok(scans.some(now=>now>=3280&&now<3800));assert.ok(scans.every((now,i)=>!i||now-scans[i-1]>=450));
});
test('punctuation cannot keep the conversation awake forever',()=>{
 const c=new WakeConversation();assert.equal(c.accept('胖景娘',{wakeOnly:true,now:0}).type,'wake');const until=c.awakeUntil;for(let now=1000;now<30000;now+=1000){assert.equal(c.accept('。！？...',{now}).type,'ignore');assert.equal(c.awakeUntil,until);}assert.equal(c.isAwake(26000),false);
});
test('calling again while already awake gets an audible acknowledgment, once per utterance',()=>{
 const c=new WakeConversation();assert.equal(c.accept('胖鲸娘',{wakeOnly:true,now:0}).acknowledge,true);assert.equal(c.accept('胖鲸娘',{wakeAcknowledged:true,now:800}).acknowledge,false);assert.equal(c.accept('胖景娘',{now:3000}).acknowledge,true);assert.equal(c.accept('胖金良，你是谁',{now:6000}).command,'你是谁');
});
test('ordinary speech stays local before wake; single-word speech works after wake',()=>{
 const c=new WakeConversation();assert.equal(c.accept('你好',{now:0}).type,'ignore');c.accept('胖鲸娘',{wakeOnly:true,now:100});assert.equal(c.accept('啊？',{now:200}).command,'啊？');
});

test('the five-second reply window starts after the last hold ends', () => {
  const conversation = new WakeConversation();
  conversation.accept('胖鲸娘', { wakeOnly: true, now: 0 });
  conversation.hold('reply', true, 100);
  conversation.hold('queue', true, 40000);
  conversation.hold('reply', false, 40001);
  conversation.hold('playback', true, 50000);
  conversation.hold('queue', false, 60000);
  assert.equal(conversation.isAwake(80000), true);
  conversation.hold('playback', false, 80000);
  assert.equal(conversation.isAwake(84999), true);
  assert.equal(conversation.isAwake(85000), false);
  assert.equal(conversation.accept('这句太晚', { now: 85000 }).type, 'ignore');
  assert.equal(conversation.accept('刚才已经开口', { startedAwake: true, now: 87000 }).command, '刚才已经开口');
});

test('background playback and mic reset do not open a conversation by themselves', () => {
  const conversation = new WakeConversation();
  conversation.hold('playback', true, 100);
  conversation.hold('playback', false, 200);
  assert.equal(conversation.isAwake(201), false);
  conversation.accept('胖鲸娘', { wakeOnly: true, now: 300 });
  conversation.hold('playback', true, 400);
  conversation.reset();
  conversation.hold('playback', false, 500);
  assert.equal(conversation.isAwake(501), false);
});
