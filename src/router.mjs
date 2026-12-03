import {parseReply} from './reply.mjs';
import {responseRequest,responseMessage} from './deepseek-response.mjs';
import {EventEmitter} from 'node:events';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
const definitions=[
 ['list_threads','列出本机 Codex 对话以及是否被跟进、是否实时连接、实际状态。',{}],
 ['follow_thread','将用户指明的既有 Codex 对话交给胖鲸娘跟进。',{id:{type:'string'}}],
 ['read_thread','读取指定对话最新状态、执行结果和等待事项。',{id:{type:'string'}}],
 ['send_task','向已跟进的指定 Codex 对话派发任务或追加指令。内容必须符合用户当前授权，不能凭空新增需求。',{id:{type:'string'},text:{type:'string'}}],
 ['create_worker','在用户指明的项目目录创建本地 Codex 对话。',{cwd:{type:'string'}}],
 ['interrupt_thread','仅当用户要求停止或暂停该任务时中断指定 Codex 执行。',{id:{type:'string'}}],
 ['finish_review','记录对交付的检查结论。只能引用读到的证据；未验证的验收必须明确保留。',{id:{type:'string'},result:{type:'string',enum:['needs_user','rework','verified']},evidence:{type:'string'}}]
];
const tools=definitions.map(([name,description,properties])=>({type:'function',function:{name,description,parameters:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}}}));
export function systemPrompt(){const dir=process.env.PANGJINGNIANG_DATA_DIR;if(dir)try{return readFileSync(join(dir,'persona-system.txt'),'utf8').trim();}catch(e){if(e.code!=='ENOENT')throw e;}return readFileSync(new URL('../config/persona-system.txt',import.meta.url),'utf8').trim();}

export function loadPrivateConfig(){try{process.loadEnvFile(join(homedir(),'.config/whale-voice/runtime.env'));}catch(e){if(e.code!=='ENOENT')throw e;}return{key:process.env.DEEPSEEK_API_KEY||process.env.WHALE_REPLY_API_KEY,url:process.env.DEEPSEEK_API_URL||'https://api.deepseek.com/chat/completions',model:process.env.DEEPSEEK_MODEL||'deepseek-flash'};}
export class Router extends EventEmitter{
 constructor({supervisor,state,config=loadPrivateConfig(),fetchImpl=fetch,motionMcp}){super();Object.assign(this,{supervisor,state,config,fetchImpl,motionMcp});this.chain=Promise.resolve();this.closed=false;supervisor.on('review',event=>this.run(JSON.stringify({type:'task_event',event}),{background:true}).catch(e=>supervisor.notice('error',e.message)));}
 async useConnection(connection, dataDir) {
  const {createConversation} = await import('./pi-conversation.mjs');
  const options = {connection, dataDir, persona: systemPrompt, definitions: [...tools, ...(this.motionMcp?.definitions ?? [])], execute: this.tool.bind(this)};
  const next = await createConversation(options);
  const switchModel = async () => {
    await this.conversation?.close();
    this.conversation = next;
    this.backgroundOptions = options;
    this.config = {model: connection.config.model};
  };
  const pending = this.chain.then(switchModel);
  this.chain = pending.catch(() => {});
  await pending;
 }
 async piTurn(text, background) {
  this.emit('thinking', true);
  let temporary;
  try {
    if (!background) this.state.put('chat', crypto.randomUUID(), {role: 'user', text, at: Date.now()});
    if (background) {
      const {createConversation} = await import('./pi-conversation.mjs');
      temporary = await createConversation({...this.backgroundOptions, background: true});
    }
    const reply = await (temporary ?? this.conversation).reply(text);
    this.state.put('chat', crypto.randomUUID(), {role: 'assistant', ...reply, at: Date.now()});
    this.emit('reply', {...reply, background});
    return reply;
  } finally {
    await temporary?.close();
    this.emit('thinking', false);
  }
 }
 run(text,{background=false}={}){const job=()=>this.turn(text,background);const run=this.chain.then(job,job);this.chain=run.catch(()=>{});return run;}
 async turn(text,background){if(this.closed)throw Error('总管已关闭');if(this.conversation)return this.piTurn(text,background);if(!this.config.key)throw Error('请先连接模型');this.emit('thinking',true);const history=this.state.list('chat').filter(m=>['user','assistant'].includes(m.role)).reverse().slice(-16).map(m=>({role:m.role,content:m.role==='assistant'&&m.tone?JSON.stringify({text:m.text,tone:m.tone}):m.text}));const messages=[{role:'system',content:systemPrompt()},...history,{role:'user',content:text}];if(!background)this.state.put('chat',crypto.randomUUID(),{role:'user',text,at:Date.now()});let calls=0,formatRetries=0;
 let playedMotion, usedTaskTool = false;
 const availableTools = [...tools, ...(this.motionMcp?.definitions || [])];
 try{for(let step=0;step<10;step++){const r=await this.fetchImpl(this.config.url.replace(/\/chat\/completions\/?$/,'/responses'),{method:'POST',headers:{Authorization:`Bearer ${this.config.key}`,'Content-Type':'application/json'},body:JSON.stringify(responseRequest({model:this.config.model,messages,tools:availableTools,repair:formatRetries>0})),signal:AbortSignal.timeout(60000)});if(!r.ok){await r.body?.cancel();throw Error(`DeepSeek 请求失败（${r.status}）`);}const data=await r.json(),message=responseMessage(data);this.state.event({kind:'router_usage',model:this.config.model,usage:data.usage});
 if (message.tool_calls?.length) {
   if (message.tool_calls.every(call => this.motionMcp?.has(call.function.name))) {
     // Prose before a motion call is not a final reply.
     message.content = null;
   } else {
     usedTaskTool = true;
   }
 }
 messages.push(message);if(!message.tool_calls?.length){let reply;try{reply=parseReply(message.content);}catch(e){if(formatRetries++<1){messages.pop();continue;}if (playedMotion && !usedTaskTool) return { motion: playedMotion };throw Error('DeepSeek 回复格式异常，请重试');}this.state.put('chat',crypto.randomUUID(),{role:'assistant',...reply,at:Date.now()});this.emit('reply',{...reply,background});return reply;}
 for(const call of message.tool_calls){let result;try{if(++calls>16)throw Error('这轮操作数量已达上限');const args=JSON.parse(call.function.arguments);const isMotion = this.motionMcp?.has(call.function.name);
 result=await this.tool(call.function.name,args,{background});
 if (isMotion) playedMotion = result.motion;}catch(e){result={error:e.message};}messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(result).slice(0,20000)});}}
 throw Error('总管已达到本轮处理上限，请缩小任务范围');
 }finally{this.emit('thinking',false);}}
 async tool(name,a,{background=false}={}){
 if (this.motionMcp?.has(name)) return this.motionMcp.call(name, a);
 if(['follow_thread','send_task','create_worker','interrupt_thread'].includes(name))await this.ensureCodex?.();
 const s=this.supervisor;
 switch(name){case'list_threads':return s.list().map(({id,title,cwd,status,managed,connected,owned})=>({id,title,cwd,status,managed,connected,owned}));case'follow_thread':return s.manage(a.id);case'read_thread':{const t=s.list().find(t=>t.id===a.id);if(!t)throw Error('对话不存在');return{...t,originalTasks:this.state.list('action').filter(x=>x.threadId===a.id).slice(0,4)};}
 case'send_task':{if(background){const actions=this.state.list('action').filter(x=>x.threadId===a.id);if(actions.filter(x=>x.autoFollowup&&x.createdAt>=(actions.find(a=>!a.autoFollowup)?.createdAt||0)).length>=2)throw Error('该任务已经自动跟进两次，需要用户判断');const original=actions.find(x=>!x.autoFollowup);if(!original)throw Error('没有用户授权的原始任务');}const r=await s.send(a.id,a.text,background?{autoFollowup:true,rootActionId:this.state.list('action').find(x=>x.threadId===a.id&&!x.autoFollowup)?.id}:{});if(background){const trigger=this.state.repos.tickets.get(r.ticketId);if(trigger)this.state.put('auto',r.ticketId,{autoFollowup:true});}return r;}
 case'create_worker':if(background)throw Error('后台审查不能擅自创建新项目任务');return s.create(a.cwd);
 case'interrupt_thread':if(background)throw Error('后台审查不能擅自中断用户任务');return s.interrupt(a.id);
 case'finish_review':{if(!a.evidence?.trim())throw Error('请提供真实证据或说明未验证项');for(const action of this.state.list('action').filter(x=>x.threadId===a.id&&x.status==='awaiting_review'))this.state.put('action',action.id,{...action,status:a.result==='verified'?'reviewed':a.result==='rework'?'rework_requested':'needs_user',review:a.evidence});s.notice('result',a.evidence);return{recorded:true};}
 default:throw Error('未知总管工具');}}
 close(){this.closed=true;return this.conversation?.close();}
}
