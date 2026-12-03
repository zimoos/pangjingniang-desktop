import net from 'node:net';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {lstat} from 'node:fs/promises';

// Versioned local desktop adapter. The app's private IPC is deliberately isolated
// here; it must fail closed on incompatible framing or revision gaps.
const versions={'thread-stream-state-changed':11,'thread-stream-following-changed':1,'thread-stream-following-status-requested':1,'thread-owner-discovery':1,'thread-follower-start-turn':2,'thread-follower-steer-turn':1,'thread-follower-interrupt-turn':4,'thread-follower-read-model-settings':1,'thread-follower-load-complete-history':1};
export class CodexDesktop extends EventEmitter {
  constructor({socketPath=join(homedir(),'.codex/ipc/ipc.sock')}={}){super();this.socketPath=socketPath;this.pending=new Map();this.followed=new Set();this.snapshots=new Map();this.clientId='initializing-client';this.buffer=Buffer.alloc(0);this.connected=false;this.closed=false;}
  async connect(){
    const info=await lstat(this.socketPath);
    if(!info.isSocket()||info.uid!==process.getuid()||(info.mode&0o077))throw Error('Codex 本机通信入口权限异常');
    await new Promise((resolve,reject)=>{this.socket=net.connect(this.socketPath,resolve);this.socket.once('error',reject);});
    this.socket.on('error',e=>this.emit('connection-error',e.message));
    this.socket.on('data',b=>{try{this.read(b);}catch(e){this.emit('connection-error',e.message);this.socket.destroy();}});
    this.socket.on('close',()=>{this.connected=false;this.emit('connection',false);for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Codex 连接已断开；操作结果未知，请先核对状态'));}this.pending.clear();});
    const init=await this.request('initialize',{clientType:'pangjingniang'});
    this.clientId=init.clientId;this.connected=true;this.emit('connection',true);
    for(const id of this.followed)this.follow(id);
    return this;
  }
  send(message){if(!this.socket?.writable)throw Error('Codex 尚未连接');const body=Buffer.from(JSON.stringify(message));const size=Buffer.alloc(4);size.writeUInt32LE(body.length);this.socket.write(Buffer.concat([size,body]));}
  request(method,params,{targetClientId,timeoutMs=12000}={}){
    const requestId=randomUUID();
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(requestId);reject(Error('Codex 请求超时；请先核对执行状态，勿重复派单'));},timeoutMs);this.pending.set(requestId,{resolve,reject,timer});try{this.send({type:'request',requestId,sourceClientId:this.clientId,method,version:versions[method]??0,params,targetClientId,timeoutMs});}catch(e){clearTimeout(timer);this.pending.delete(requestId);reject(e);}});
  }
  broadcast(method,params,targetClientIds){this.send({type:'broadcast',sourceClientId:this.clientId,method,version:versions[method]??0,params,...(targetClientIds?{targetClientIds}:{})});}
  follow(id){this.followed.add(id);this.broadcast('thread-stream-following-changed',{conversationId:id,hostId:'local',following:true});}
  unfollow(id){this.followed.delete(id);this.snapshots.delete(id);this.broadcast('thread-stream-following-changed',{conversationId:id,hostId:'local',following:false});}
  read(chunk){
    this.buffer=Buffer.concat([this.buffer,chunk]);
    while(this.buffer.length>=4){const n=this.buffer.readUInt32LE(0);if(!n||n>256*1024*1024)throw Error('Codex IPC 数据长度不兼容：'+n);if(this.buffer.length<n+4)return;const value=JSON.parse(this.buffer.subarray(4,n+4).toString());this.buffer=this.buffer.subarray(n+4);this.handle(value);}
  }
  handle(m){
    if(m.type==='response'){const p=this.pending.get(m.requestId);if(!p)return;clearTimeout(p.timer);this.pending.delete(m.requestId);if(m.resultType==='success'&&m.method==='initialize')this.clientId=m.result.clientId;m.resultType==='success'?p.resolve(m.method==='thread-owner-discovery'?{...m.result,ownerClientId:m.handledByClientId}:m.result):p.reject(Error(m.error||'Codex 请求失败'));return;}
    if(m.type==='client-discovery-request'){this.send({type:'client-discovery-response',requestId:m.requestId,response:{canHandle:false}});return;}
    if(m.type!=='broadcast'||m.targetClientIds&&!m.targetClientIds.includes(this.clientId))return;
    if(m.method==='thread-stream-following-status-requested'&&this.followed.has(m.params?.conversationId)){this.follow(m.params.conversationId);return;}
    if(m.method==='client-status-changed'&&m.params?.status==='connected'){for(const id of this.followed)this.broadcast('thread-stream-following-changed',{conversationId:id,hostId:'local',following:true},[m.params.clientId]);}
    if(m.method==='thread-stream-following-changed'&&m.params?.following)this.emit('discovered',m.params.conversationId);
    if(m.method==='thread-stream-state-changed'){
      if(m.version!==versions[m.method]){this.emit('connection-error','Codex 桌面协议已变化，需要更新适配器');return;}
      this.emit('stream',m.params,m.sourceClientId);
    }
  }
  async owner(id){return this.request('thread-owner-discovery',{hostId:'local',conversationId:id},{timeoutMs:22000});}
  async control(id,method,params){if(!this.followed.has(id))throw Error('请先将这个对话交给胖鲸娘跟进');return this.request(method,{conversationId:id,...params});}
  close(){this.closed=true;if(this.connected)for(const id of this.followed){try{this.broadcast('thread-stream-following-changed',{conversationId:id,hostId:'local',following:false});}catch{}}this.socket?.destroy();}
}
