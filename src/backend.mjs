import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createMotionMcp } from './motion-mcp.mjs';
import { SpeechQueue } from './speech-queue.mjs';
import { State } from './state.mjs';
import { CodexDesktop } from './codex-ipc.mjs';
import { CodexServer } from './codex-server.mjs';
import { Supervisor } from './supervisor.mjs';
import { Router, loadPrivateConfig } from './router.mjs';
import { Voice, voiceProfiles, referenceConfigPath } from './voice.mjs';

export async function createBackend({dataDir, send, onDemand = true}) {
  const state = new State(join(dataDir, 'state.sqlite'));
  const desktop = new CodexDesktop();
  const server = new CodexServer();
  const supervisor = new Supervisor({state, desktop, server});
  const motionMcp = await createMotionMcp(motion => send({event: 'avatar-motion', data: {motion}}));
  const router = new Router({supervisor, state, config: onDemand ? {} : loadPrivateConfig(), motionMcp});
  let voice, speech, prepared = false, codexStartup, retryTimer, refreshTimer, closing = false;
  let queuedSpeech = 0;
  const profiles = {...voiceProfiles};
  if (!referenceConfigPath(dataDir)) delete profiles.reference;
  const profile = () => {
    const current = voice?.profile || state.get('setting', 'voice')?.profile;
    return Object.hasOwn(profiles,current) ? current : Object.keys(profiles)[0];
  };
  const speechEnabled = () => state.get('setting', 'speech')?.enabled ?? !onDemand;
  function status() {
    const data = {...supervisor.snapshot(), codexStarted: !!codexStartup,
      voice: {ready: !!voice?.asrReady, profile: profile(), profiles, enabled: speechEnabled()},
      router: {ready: !!(router.conversation || router.config.key), model: router.config.model},
      chat: state.list('chat').slice(0, 30).reverse(),
    };
    if (!closing) send({event: 'state', data});
    return data;
  }
  async function connect() {
    if (closing) return;
    try {
      await desktop.connect();
      supervisor.reconcile();
    } catch (error) {
      if (!onDemand) send({event: 'notice', data: {kind: 'error', text: 'Codex 桌面尚未连接：' + error.message}});
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, 5000);
    }
    status();
  }
  function ensureCodex() {
    if (!codexStartup) {
      void connect();
      codexStartup = server.start().catch(error => {
        codexStartup = null;
        if (!closing) supervisor.notice('error', 'Codex 执行服务：' + error.message);
      });
    }
    return codexStartup;
  }
  router.ensureCodex = ensureCodex;
  desktop.on('connection', connected => {
    if (!connected && !closing) { clearTimeout(retryTimer); retryTimer = setTimeout(connect, 3000); }
  });
  function initVoice(options = {}) {
    if (voice) return;
    voice = new Voice({dataDir, profile: profile(), ...options});
    voice.on('ready', status);
    voice.on('problem', text => send({event: 'notice', data: {kind: 'error', text}}));
    speech = new SpeechQueue({voice, send});
  }
  let voiceSetup;
  const resourceLifetime = new AbortController();
  async function prepareVoice(allowDownload = false) {
    if (!prepared && !voiceSetup) {
      voiceSetup = (async () => {
        const {prepareVoiceResources} = await import('./voice-resources.mjs');
        const options = await prepareVoiceResources(dataDir, text => send({event:'notice', data:{kind:'status', text}}), resourceLifetime.signal, allowDownload);
        if (closing) throw Error('应用已关闭');
        initVoice(options);
        await voice.waitForRecognition();
        prepared = true;
      })().finally(() => { voiceSetup = undefined; });
    }
    await voiceSetup;
    return {ready: true};
  }
  async function speak(text, selectedProfile, instruction, allowDownload = false) {
    if (!speech) await prepareVoice(allowDownload);
    const job = speech.enqueue(text, selectedProfile, {instruction});
    if (++queuedSpeech === 1) send({event: 'speech-queue', data: true});
    try { return await job; }
    finally { if (--queuedSpeech === 0) send({event: 'speech-queue', data: false}); }
  }
  supervisor.on('update', () => {
    clearTimeout(refreshTimer);
    if (!closing) refreshTimer = setTimeout(status, 150);
  });
  supervisor.on('notice', data => send({event: 'notice', data}));
  router.on('thinking', data => send({event: 'thinking', data}));
  router.on('reply', reply => {
    send({event: 'reply', data: reply});
    status();
    if (speechEnabled() && prepared) speak(reply.text, undefined, reply.tone).catch(error => send({event: 'notice', data: {kind:'error',text:error.message}}));
  });
  async function request(method, args = {}) {
    switch (method) {
      case 'status': return status();
      case 'chat':
        if (typeof args.text !== 'string' || !args.text.trim() || args.text.length > 12000) throw Error('请输入明确的需求');
        return router.run(args.text);
      case 'follow': await ensureCodex(); return supervisor.manage(args.id);
      case 'unfollow': return supervisor.unmanage(args.id);
      case 'send': await ensureCodex(); return supervisor.send(args.id, args.text);
      case 'create': await ensureCodex(); return supervisor.create(args.cwd);
      case 'interrupt': await ensureCodex(); return supervisor.interrupt(args.id);
      case 'prepare_voice': {
        await prepareVoice(args.allowDownload === true);
        state.put('setting', 'speech', {enabled:true});
        status();
        return {ready:true};
      }
      case 'asr':
        if (!voice) throw Error('请先开启语音');
        return {text: await voice.transcribe(Buffer.from(args.pcm, 'base64'))};
      case 'speak': return speak(args.text, args.profile, args.instruction, args.allowDownload === true);
      case 'stop-speech': speech?.stop(); return {stopped: true};
      case 'voice':
        if (!Object.hasOwn(profiles,args.profile)) throw Error('未知音色');
        if (voice) voice.profile = args.profile;
        state.put('setting', 'voice', {profile: args.profile});
        status();
        return {saved:true};
      case 'speech-enabled':
        if (args.enabled && onDemand) await prepareVoice(args.allowDownload === true);
        state.put('setting','speech',{enabled: args.enabled === true});
        if (!args.enabled) speech?.stop();
        status();
        return {saved:true};
      case 'approval': {
        const row = state.get('approval', String(args.id));
        if (!row || !['accept','decline'].includes(args.decision)) throw Error('审批请求无效');
        server.send({id: row.id, result: {decision: args.decision}});
        state.db.prepare("DELETE FROM objects WHERE kind='approval' AND id=?").run(String(args.id));
        return {sent:true};
      }
      default: throw Error('未知操作');
    }
  }
  for (const action of state.list('action').filter(a => a.status === 'sending')) {
    state.put('action', action.id, {...action, status: 'unknown', error: '程序重启，需先核对送达状态'});
  }
  if (!onDemand) {
    initVoice();
    prepared = true;
    if (speechEnabled()) void speech.warm().catch(e => send({event:'notice', data:{kind:'error', text:e.message}}));
  }
  if (!onDemand || state.list('managed').length > 0) {
    void ensureCodex().then(() => {
      for (const item of state.list('managed').filter(t => t.owned)) {
        if (!closing) void supervisor.attachIdle(item.id).catch(error => supervisor.notice('attention', error.message));
      }
    });
  }
  const interval = setInterval(status, 10000);
  interval.unref();
  return {
    request,
    async activate(connection) { await router.useConnection(connection, dataDir); status(); },
    async close() {
      closing = true;
      resourceLifetime.abort();
      clearTimeout(retryTimer); clearTimeout(refreshTimer); clearInterval(interval);
      speech?.close(); await router.close(); await motionMcp.close();
      supervisor.close(); desktop.close(); server.close(); voice?.close(); state.close();
    },
  };
}

// Compatibility entry point for installations that still launch the previous IPC backend.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const send = value => { if (process.connected) process.send(value); };
  const backend = await createBackend({send, dataDir: resolve(process.env.PANGJINGNIANG_DATA_DIR || '.local-data'), onDemand: false});
  let shuttingDown = false;
  async function close() {
    if (shuttingDown) return;
    shuttingDown = true;
    await backend.close();
    process.exit();
  }
  process.on('message', async message => {
    if (message.type === 'shutdown') return close();
    if (message.type !== 'request') return;
    try { send({id:message.id, result: await backend.request(message.method, message.params) ?? null}); }
    catch (error) { send({id:message.id, error:error.message}); }
  });
  process.on('disconnect', close); process.on('SIGTERM', close); process.on('SIGINT', close);
  send({event: 'ready', data: {pid: process.pid}});
}
