import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';

export class State {
  constructor(file){mkdirSync(dirname(file),{recursive:true,mode:0o700});this.db=new DatabaseSync(file);chmodSync(file,0o600);this.db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS objects(kind TEXT,id TEXT,value TEXT,PRIMARY KEY(kind,id)); CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,at INTEGER,value TEXT);');this.depth=0;this.repos=this.repositories();}
  get(kind,id){const row=this.db.prepare('SELECT value FROM objects WHERE kind=? AND id=?').get(kind,id);return row?JSON.parse(row.value):undefined;}
  put(kind,id,value){this.db.prepare('INSERT INTO objects VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value').run(kind,id,JSON.stringify(value));return value;}
  list(kind){return this.db.prepare('SELECT value FROM objects WHERE kind=? ORDER BY rowid DESC').all(kind).map(r=>JSON.parse(r.value));}
  atomic(fn){if(this.depth)return fn();this.db.exec('BEGIN IMMEDIATE');this.depth++;try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}finally{this.depth--;}}
  event(value){this.db.prepare('INSERT INTO events VALUES(?,?,?)').run(randomUUID(),Date.now(),JSON.stringify(value));this.db.prepare('DELETE FROM events WHERE id IN (SELECT id FROM events ORDER BY at DESC LIMIT -1 OFFSET 2000)').run();}
  events(){return this.db.prepare('SELECT at,value FROM events ORDER BY at DESC LIMIT 50').all().map(r=>({at:r.at,...JSON.parse(r.value)}));}
  repositories(){const rows=kind=>({get:id=>this.get(kind,id),save:v=>this.put(kind,v.id??v.key,v)});const triggers=rows('trigger');triggers.disposition=id=>this.get('disposition',id);triggers.saveDisposition=(id,v)=>this.put('disposition',id,v);const threads=rows('thread');threads.list=()=>this.list('thread');threads.active=()=>threads.list().filter(t=>t.pending.length||t.evaluating);const tickets=rows('ticket');tickets.list=()=>this.list('ticket');tickets.open=()=>tickets.list().filter(t=>!t.ended);tickets.active=()=>tickets.list().filter(t=>t.undelivered.length||['pending','running'].includes(t.assignments?.at(-1)?.state));const decisions=rows('decision');decisions.byThread=k=>this.list('decision').filter(d=>d.threadKey===k);return{atomic:fn=>this.atomic(fn),triggers,threads,tickets,decisions};}
  close(){this.db.close();}
}

export function applyPatches(state,patches){
  for(const p of patches){if(!Array.isArray(p.path)||p.path.some(k=>['__proto__','constructor','prototype'].includes(String(k))))throw Error('不兼容的 Codex 状态更新');if(!p.path.length){if(p.op==='replace')state=p.value;else throw Error('不兼容的根状态更新');continue;}let obj=state;for(const k of p.path.slice(0,-1)){if(obj==null||!(k in obj))throw Error('状态更新缺少基础快照');obj=obj[k];}const key=p.path.at(-1);if(p.op==='remove'){if(Array.isArray(obj))obj.splice(Number(key),1);else delete obj[key];}else if(p.op==='add'&&Array.isArray(obj))obj.splice(Number(key),0,p.value);else if(['replace','add'].includes(p.op))obj[key]=p.value;else throw Error('不支持的 Codex 更新类型');}return state;
}
export function threadSummary(snapshot){
  const state=snapshot?.change?.conversationState??snapshot;
  const turns=state?.turnHistory?.kind==='canonical'?Object.values(state.turnHistory.history.entitiesByKey):state?.turns??[];
  const turn=turns.at(-1);const items=turn?.items??[];const requests=state?.requests??[];
  const active=state?.threadRuntimeStatus?.type==='active'||turn?.status==='inProgress';
  const final=items.filter(i=>['agentMessage','assistantMessage'].includes(i.type)).at(-1);
  const command=items.filter(i=>['commandExecution','mcpToolCall','fileChange'].includes(i.type)).at(-1);
  return{id:state.id,title:state.title||'未命名对话',cwd:state.cwd||'',status:requests.length?'needs_attention':active?'working':turn?.status==='failed'?'failed':'idle',turnId:turn?.turnId??turn?.id,latestText:typeof final?.text==='string'?final.text.slice(-2500):'',activity:command?{type:command.type,status:command.status,command:command.command?.slice?.(0,180)}:null,requests:requests.map(r=>({id:r.id,method:r.method,params:r.params})),updatedAt:Date.now()};
}
