import {spawn} from 'node:child_process';
import {EventEmitter} from 'node:events';
import {createInterface} from 'node:readline';
import {existsSync} from 'node:fs';
export const desktopBinary='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
export class CodexServer extends EventEmitter{
 constructor(){super();this.pending=new Map();this.id=0;this.owned=new Set();this.activeTurns=new Map();}
 async start(){this.child=spawn(existsSync(desktopBinary)?desktopBinary:'codex',['app-server','--listen','stdio://'],{stdio:['pipe','pipe','pipe']});this.child.stderr.on('data',()=>{});createInterface({input:this.child.stdout}).on('line',line=>{try{this.receive(JSON.parse(line));}catch(e){this.emit('problem',e.message);}});this.child.on('close',()=>{for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Codex 服务已退出'));}this.pending.clear();this.emit('closed');});this.child.on('error',e=>this.emit('problem',e.message));await this.call('initialize',{clientInfo:{name:'pangjingniang',title:'胖鲸娘',version:'0.1.0'},capabilities:{experimentalApi:true}});this.send({method:'initialized'});return this;}
 send(m){this.child.stdin.write(JSON.stringify(m)+'\n');}
 call(method,params){const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Codex 请求结果未知，请先核对状态'));},60000);this.pending.set(id,{resolve,reject,timer});this.send({id,method,params});});}
 receive(m){if(m.id!=null&&!m.method){const p=this.pending.get(m.id);if(!p)return;clearTimeout(p.timer);this.pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);return;}if(m.method&&m.id!=null){this.emit('approval',m);return;}if(m.method==='turn/started')this.activeTurns.set(m.params.threadId,m.params.turn.id);if(m.method==='turn/completed')this.activeTurns.delete(m.params.threadId);this.emit('notification',m);}
 async create(cwd){const r=await this.call('thread/start',{cwd,approvalPolicy:'on-request',sandbox:'workspace-write',threadSource:'user'});this.owned.add(r.thread.id);return r.thread;}
 async run(id,text){if(!this.owned.has(id))throw Error('该对话不属于本机总管服务');const input=[{type:'text',text,text_elements:[]}],turn=this.activeTurns.get(id);return turn?this.call('turn/steer',{threadId:id,input,expectedTurnId:turn}):this.call('turn/start',{threadId:id,input});}
 close(){this.child?.kill();}
}
