import{readFileSync}from'node:fs';
const originalPersona=readFileSync(new URL('../config/persona-system.txt',import.meta.url),'utf8').trim();
import test from 'node:test';import assert from 'node:assert/strict';import{EventEmitter}from'node:events';import{Router}from'../src/router.mjs';import{parseReply}from'../src/reply.mjs';
function store(){const entries=[];return{entries,list:kind=>entries.filter(x=>x.kind===kind).map(x=>x.value).reverse(),put(kind,id,value){entries.push({kind,id,value});},event(){}};}
const response=message=>Response.json({output:[...(message.tool_calls||[]).map(c=>({type:'function_call',call_id:c.id,name:c.function.name,arguments:c.function.arguments})),...(message.content!=null?[{type:'message',role:'assistant',content:[{type:'output_text',text:message.content}]}]:[])]});
test('final reply requires separate valid text and context tone',()=>{
 assert.deepEqual(parseReply('{"text":"  别磨叽了。  ","tone":" 有点不耐烦的说 "}'),{text:'别磨叽了。',tone:'有点不耐烦的说'});
 for(const value of ['', '   ', '{}','{"text":"好了"}','{"text":"好了","tone":"开心"}','{"text":"好了","tone":3}','{"text":"好了","tone":"开心的说","command":"run"}'])assert.throws(()=>parseReply(value));
});
test('blank JSON output repairs formatting without repeating completed tool actions',async()=>{
 const state=store(),supervisor=new EventEmitter();let reads=0,requests=0;supervisor.list=()=>{reads++;return[{id:'one',status:'idle'}];};const replies=[];
 const router=new Router({state,supervisor,config:{key:'test',url:'https://example.invalid',model:'test'},fetchImpl:async(_,{body})=>{const p=JSON.parse(body);assert.equal(p.text.format.type,'json_schema');assert.deepEqual(p.input.filter(m=>m.role==='system'),[{role:'system',content:originalPersona}]);assert.equal(p.instructions,undefined);requests++;if(requests===1)return response({tool_calls:[{id:'call-one',type:'function',function:{name:'list_threads',arguments:'{}'}}]});if(requests===2){assert.equal(p.input.at(-1).type,'function_call_output');return response({content:'   '});}assert.equal(p.tool_choice,'none');return response({content:JSON.stringify({text:'有一个对话。',tone:'直接干脆的说'})});}});router.on('reply',r=>replies.push(r));
 try{assert.deepEqual(await router.run('看看对话'),{text:'有一个对话。',tone:'直接干脆的说'});assert.equal(reads,1);assert.equal(requests,3);assert.equal(replies.length,1);assert.equal(state.list('chat')[0].tone,'直接干脆的说');}finally{router.close();}
});
test('persistent invalid output fails without emitting a fake reply or default tone',async()=>{
 const state=store(),supervisor=new EventEmitter();let requests=0,replies=0;const router=new Router({state,supervisor,config:{key:'test',url:'https://example.invalid',model:'test'},fetchImpl:async()=>{requests++;return response({content:'{"text":"我记下了"}'});}});router.on('reply',()=>replies++);
 try{await assert.rejects(()=>router.run('你好'),/回复格式异常/);assert.equal(requests,2);assert.equal(replies,0);assert.equal(state.list('chat').filter(m=>m.role==='assistant').length,0);}finally{router.close();}
});
test('ordinary conversation returns both fields with only the user persona as system prompt',async()=>{
 const state=store(),supervisor=new EventEmitter();const reply={text:'行了，先挑一件干。',tone:'有点小脾气、催促的说'};const router=new Router({state,supervisor,config:{key:'test',url:'https://example.invalid',model:'test'},fetchImpl:async(_,{body})=>{const p=JSON.parse(body);assert.deepEqual(p.input.filter(m=>m.role==='system'),[{role:'system',content:originalPersona}]);if(state.list('chat').some(m=>m.role==='assistant'))assert.ok(p.input.some(m=>m.role==='assistant'&&m.content===JSON.stringify(reply)));return response({content:JSON.stringify(reply)});}});router.tool=()=>{throw Error('ordinary reply unexpectedly called a tool');};
 try{assert.deepEqual(await router.run('我又磨蹭了'),reply);assert.deepEqual(await router.run('知道了'),reply);}finally{router.close();}
});

test('background events never add a second system prompt or revive legacy system history',async()=>{
 const state=store();state.put('chat','old',{role:'system',text:'旧的总管规则'});const supervisor=new EventEmitter();let checked=false;const router=new Router({state,supervisor,config:{key:'test',url:'https://example.invalid/chat/completions',model:'test'},fetchImpl:async(url,{body})=>{assert.equal(url,'https://example.invalid/responses');const p=JSON.parse(body);assert.deepEqual(p.input.filter(m=>m.role==='system'),[{role:'system',content:originalPersona}]);assert.equal(p.input.at(-1).role,'user');assert.equal(p.instructions,undefined);checked=true;return response({content:JSON.stringify({text:'知道了。',tone:'直接干脆的说'})});}});
 try{await router.run('只读任务事件',{background:true});assert.equal(checked,true);}finally{router.close();}
});

test('automatic task events contain raw data without appended behavioral instructions',async()=>{
 const state=store(),supervisor=new EventEmitter(),event={threadId:'one',status:'completed'},requests=[];const router=new Router({state,supervisor,config:{key:'test',url:'https://example.invalid/responses',model:'test'},fetchImpl:async(_,{body})=>{const p=JSON.parse(body);requests.push(p);assert.deepEqual(p.input.filter(m=>m.role==='system'),[{role:'system',content:originalPersona}]);assert.deepEqual(JSON.parse(p.input.at(-1).content),{type:'task_event',event});assert.equal(JSON.stringify(p.text).includes('description'),false);assert.equal(p.instructions,undefined);return response({content:JSON.stringify({text:'收到了。',tone:'直接干脆的说'})});}});
 try{supervisor.emit('review',event);await router.chain;assert.equal(requests.length,1);}finally{router.close();}
});
