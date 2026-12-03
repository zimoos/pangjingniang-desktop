import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { endpoint, listModels, probeConnection, existingConnection, modelConnection } from '../src/model-connection.mjs';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discoverLocal } from '../src/local-providers.mjs';
import { downloadVerified } from '../src/download.mjs';
import { createHash } from 'node:crypto';
import { localServiceFixture } from './fixtures/local-service.mjs';
import { createDesktopHost } from '../src/desktop-host.mjs';

test('preset defaults, endpoint normalization and credentials separation', () => {
  const {config,apiKey} = endpoint({source:'preset',provider:'deepseek',apiKey:' user-key '});
  assert.equal(config.model,'deepseek-flash');
  assert.equal(config.baseUrl,'https://api.deepseek.com');
  assert.equal(apiKey,'user-key');
  assert.ok(!JSON.stringify(config).includes('user-key'));
  assert.equal(endpoint({source:'custom',baseUrl:'http://[::1]:9190/v1/chat/completions/',model:'q'}).config.baseUrl,'http://[::1]:9190/v1');
  for (const url of ['https://s.example/v1?key=x','https://a:b@s.example','http://external.example','file:///tmp/model']) {
    assert.throws(() => endpoint({source:'custom',baseUrl:url,model:'q',apiKey:'key'}), /接口地址/);
  }
  assert.throws(() => endpoint({source:'custom',baseUrl:'https://s.example',model:'q'}),/API Key/);
});
test('model list uses exactly the requested endpoint, preserves key secrecy on errors', async t => {
  let observed;
  const server=createServer((req,res) => {
    observed={url:req.url,auth:req.headers.authorization};
    if (req.headers.authorization !== 'Bearer valid') {res.writeHead(401);res.end('secret-leak');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{id:'b'},{id:'a'},{id:'b'}]}));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const input={source:'custom',baseUrl:'http://127.0.0.1:'+server.address().port+'/v1',apiKey:'valid'};
  assert.deepEqual(await listModels(input),['a','b']);
  assert.deepEqual(observed,{url:'/v1/models',auth:'Bearer valid'});
  await assert.rejects(listModels({...input,apiKey:'expired'}),error => /API Key/.test(error.message) && !error.message.includes('secret-leak'));
});
test('validation requires a genuine structured call and gives field-specific failures', async () => {
  const check = data => probeConnection({runtime:{completeSimple:async () => data},model:{}});
  await check({content:[{type:'toolCall',name:'check_connection',arguments:{}}]});
  await assert.rejects(check({content:[{type:'text',text:'check_connection()'}]}),/工具调用/);
  await assert.rejects(check({stopReason:'error',errorMessage:'404 unknown model'}),/模型/);
});
test('an empty Pi credential store never selects ambient host credentials', async t => {
  const dir=await mkdtemp(join(tmpdir(),'whale-pi-'));
  const previous=process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR=dir;
  t.after(async()=>{if(previous===undefined)delete process.env.PI_CODING_AGENT_DIR;else process.env.PI_CODING_AGENT_DIR=previous;await rm(dir,{recursive:true});});
  await writeFile(join(dir,'auth.json'),'{}');
  assert.equal(await existingConnection(),null);
  await writeFile(join(dir,'models.json'),JSON.stringify({providers:{'my-local':{api:'openai-completions',apiKey:'local',baseUrl:'http://127.0.0.1:9123/v1',models:[{id:'local-test'}]}}}));
  await writeFile(join(dir,'settings.json'),JSON.stringify({defaultProvider:'my-local',defaultModel:'local-test'}));
  const connection=await existingConnection();
  assert.equal(connection?.config.model,'local-test');
  assert.equal(connection.config.baseUrl,'http://127.0.0.1:9123');
  assert.ok(!('apiKey' in connection.config));
  assert.equal(await existingConnection({provider:'unconfigured',model:'example'}),null);
});

async function localService(t, handle) {
  const server = createServer(handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port + '/v1';
}
test('local discovery rejects external origins, redirects and legacy internal connections', async t => {
  for (const baseUrl of ['https://example.org/v1','http://user:pass@localhost','http://127.0.0.1/a','http://localhost/?key=x']) {
    await assert.rejects(discoverLocal({provider:'ollama',baseUrl}), /本机服务地址/);
  }
  await assert.rejects(modelConnection({source:'local',provider:'local',baseUrl:'',model:'old'}), /重新连接/);
  let followed = false;
  const sink = await localService(t, (req,res) => {followed = true; res.end('{}');});
  const url = await localService(t, (req,res) => {res.writeHead(307,{location:sink}); res.end();});
  const result = await discoverLocal({provider:'lmstudio',baseUrl:url,apiKey:'local-only'});
  assert.notEqual(result.status, 'ready');
  assert.equal(followed, false);
});
test('LM Studio uses local model instance IDs, skips embeddings and supports authentication', async t => {
  const seen = [];
  let models = [];
  const baseUrl = await localService(t, (req,res) => {
    seen.push([req.method, req.url]);
    if (req.headers.authorization !== 'Bearer secret') {res.writeHead(401); res.end(); return;}
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({models}));
  });
  const input = {source:'local',provider:'lmstudio',baseUrl,apiKey:'secret'};
  assert.equal((await discoverLocal({...input,apiKey:''})).status,'auth');
  assert.equal((await discoverLocal(input)).status,'empty');
  models = [{type:'embedding',key:'skip'}, {type:'llm',key:'model-on-disk',loaded_instances:[
    {id:'my-loaded-instance',config:{context_length:24576}},
  ]}];
  assert.deepEqual((await discoverLocal(input)).models,[{id:'my-loaded-instance',contextWindow:24576}]);
  const connection = await modelConnection({...input,model:'my-loaded-instance'});
  assert.deepEqual(connection.config,{source:'local',provider:'lmstudio',model:'my-loaded-instance',baseUrl});
  assert.equal(connection.model.contextWindow,24576);
  await assert.rejects(modelConnection({...input,model:'removed'}),/找不到/);
  assert.ok(seen.every(([method,path]) => method === 'GET' && path === '/api/v1/models'));
});
test('older LM Studio servers expose local LLMs through their v0 catalog', async t => {
  const baseUrl = await localService(t, (req,res) => {
    if (req.url === '/api/v1/models') {res.writeHead(404); res.end(); return;}
    assert.equal(req.url,'/api/v0/models');
    res.end(JSON.stringify({data:[{id:'chat',type:'llm'},{id:'image-chat',type:'vlm'},{id:'skip',type:'embeddings'}]}));
  });
  assert.deepEqual((await discoverLocal({provider:'lmstudio',baseUrl})).models.map(m => m.id), ['chat','image-chat']);
});
test('a missing speech asset asks before transfer, and a verified asset can be used offline', async t => {
  const directory = await mkdtemp(join(tmpdir(),'whale-speech-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const file = join(directory, 'voice.bin'), payload = Buffer.from('offline');
  const artifact = {size:payload.length, sha256:createHash('sha256').update(payload).digest('hex'), urls:['https://unused.invalid']};
  const options = {beforeDownload() { throw Error('语音下载确认'); }};
  await assert.rejects(downloadVerified(file,artifact,options),/语音下载确认/);
  await writeFile(file+'.part',payload);
  assert.equal(await downloadVerified(file,artifact,options),file);
  assert.equal(await downloadVerified(file,artifact,options),file);
});
test('Ollama discovery reads only tags and validation uses a selected installed tool model', async t => {
  const seen = [];
  let show = {capabilities:['completion','tools']};
  let outputBudget;
  const baseUrl = await localService(t, async (req,res) => {
    seen.push([req.method, req.url]);
    res.setHeader('content-type','application/json');
    if (req.url === '/api/tags') return res.end(JSON.stringify({models:[
      {name:'chat:latest'}, {name:'remote:cloud'}, {name:'alias',remote_model:'remote'}, {name:'embedding',details:{family:'bert'}},
    ]}));
    if (req.url === '/api/show') return res.end(JSON.stringify(show));
    if (req.url === '/api/ps') return res.end(JSON.stringify({models:[{name:'chat:latest',context_length:16384}]}));
    assert.equal(req.url,'/v1/chat/completions');
    let body = '';
    for await (const part of req) body += part;
    outputBudget = JSON.parse(body).max_tokens;
    res.writeHead(400);
    res.end(JSON.stringify({error:{message:'request budget captured'}}));
  });
  const input = {source:'local',provider:'ollama',baseUrl,model:'chat:latest'};
  assert.deepEqual((await discoverLocal(input)).models.map(m => m.id),['chat:latest']);
  assert.deepEqual(seen,[['GET','/api/tags']]);
  const connection = await modelConnection(input);
  assert.equal(connection.config.baseUrl,baseUrl);
  await connection.runtime.completeSimple(connection.model, {
    messages:[{role:'user',content:'context '.repeat(3800),timestamp:Date.now()}],
  }, {reasoning:'off',maxRetries:0});
  assert.ok(outputBudget >= 1024);
  show = {remote_host:'https://example.org'};
  await assert.rejects(modelConnection(input),/下载到本机/);
  show = {capabilities:['embedding']};
  await assert.rejects(modelConnection(input),/工具调用/);
  assert.equal(seen.filter(([,path]) => path === '/v1/chat/completions').length,1);
});

for (const provider of ['ollama', 'lmstudio']) {
  test(provider + ' connects via the desktop host, restores the saved selection and executes Pi read', async t => {
    const dir = await mkdtemp(join(tmpdir(),'whale-host-'));
    t.after(() => rm(dir,{recursive:true,force:true}));
    const file = join(dir,'receipt.txt');
    const {server, requests} = localServiceFixture({provider,file});
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const input = {source:'local',provider,model:'local-tools',baseUrl:'http://127.0.0.1:' + server.address().port + '/v1'};
    let host = createDesktopHost({dataDir:dir,send() {}});
    const {config} = await host.request('validate_connection', input);
    assert.deepEqual(config,input);
    await host.close();
    host = createDesktopHost({dataDir:dir,send() {}});
    t.after(() => host.close());
    await host.request('activate_connection', {config});
    const receipt = 'WHALE-' + crypto.randomUUID();
    await writeFile(file,receipt);
    const reply = await host.request('chat',{text:'请读取 ' + file + ' 并回复文件内容。'});
    assert.match(reply.text, new RegExp(receipt));
    assert.equal(requests.filter(path => path === 'POST /v1/chat/completions').length,3);
    assert.ok(!requests.some(path => /pull|download|load$/.test(path)));
  });
}
