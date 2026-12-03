import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {EventEmitter} from 'node:events';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const source=readFileSync(new URL('../src/main.cjs',import.meta.url),'utf8');
function launch(ownsInstance=true){
 let ready=false,resolveReady,spawns=0;
 const windows=[];
 const app=new EventEmitter();
 Object.assign(app,{setName(){},commandLine:{appendSwitch(){}},requestSingleInstanceLock:()=>ownsInstance,quit(){},getPath:()=>'/unused',whenReady:()=>new Promise(r=>{resolveReady=r;})});
 class Window extends EventEmitter{
  constructor(options){super();assert.ok(ready,'window created before app readiness');this.options=options;this.webContents=new EventEmitter();Object.assign(this.webContents,{setWindowOpenHandler(){},send(){}});windows.push(this);}
  loadURL(){} show(){} focus(){} showInactive(){} setVisibleOnAllWorkspaces(){} isDestroyed(){return false;}
 }
 const electron={app,BrowserWindow:Window,ipcMain:new EventEmitter(),protocol:{registerSchemesAsPrivileged(){},handle(){}},net:{},Menu:{buildFromTemplate:x=>x},Tray:class extends EventEmitter{setTitle(){}setToolTip(){}setContextMenu(){}},globalShortcut:{register(){},unregisterAll(){}},systemPreferences:{},nativeImage:{createFromDataURL(){}},screen:{getPrimaryDisplay(){assert.ok(ready,'screen used before app readiness');return {workArea:{x:0,y:0,width:2560,height:1440}};}}};
 electron.ipcMain.handle=()=>{};
 electron.session={defaultSession:{clearCache:async()=>{}}};
 const backend=new EventEmitter();backend.send=m=>queueMicrotask(()=>backend.emit('message',{id:m.id,result:{}}));
 vm.runInNewContext(source,{require(name){if(name==='electron')return electron;if(name==='node:path')return path;if(name==='node:url')return {pathToFileURL};if(name==='node:fs')return {mkdirSync(){},openSync(){return 1;},existsSync(){return true;}};if(name==='node:child_process')return {spawn(){spawns++;return backend;}};throw Error(name);},__dirname:'/repo/src',process:Object.assign(new EventEmitter(),{env:{}}),setTimeout,clearTimeout,Response,URL});
 return {app,windows,get spawns(){return spawns;},async ready(){ready=true;resolveReady();await new Promise(r=>setImmediate(r));}};
}
test('opening again during startup waits for windows and backend readiness',async()=>{
 const run=launch();run.app.emit('second-instance');run.app.emit('second-instance');
 assert.equal(run.windows.length,0);assert.equal(run.spawns,0);
 await run.ready();assert.equal(run.spawns,1);assert.equal(run.windows.length,2);
 assert.deepEqual(run.windows.map(w=>w.options.title),['胖鲸娘','胖鲸娘 · 任务总管']);
 run.app.emit('second-instance');await new Promise(r=>setImmediate(r));assert.equal(run.windows.length,2);
});
test('a process without the single instance lock never starts a backend or window',async()=>{
 const run=launch(false);await run.ready();assert.equal(run.spawns,0);assert.equal(run.windows.length,0);
});
