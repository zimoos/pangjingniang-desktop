import { homedir } from 'node:os';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createAgentSession, DefaultResourceLoader, SettingsManager, SessionManager } from '@earendil-works/pi-coding-agent';
import { parseReply, replyFormat } from './reply.mjs';
import { connectionError } from './model-connection.mjs';

export async function createConversation({ connection, dataDir, persona, definitions, execute, background = false, cwd = homedir() }) {
  const agentDir = join(dataDir, 'pi');
  await mkdir(agentDir, { recursive: true, mode: 0o700 });
  const settings = SettingsManager.inMemory({
    retry: {enabled: false},
    // Pi reserves 4096 input-estimation tokens before budgeting a response.
    // Compact the local session while there is still room for a complete tool call.
    ...(connection.config.source === 'local' ? { compaction: {enabled:true,
      reserveTokens:Math.min(6144, Math.floor(connection.model.contextWindow / 2)),
      keepRecentTokens:Math.min(3072, Math.floor(connection.model.contextWindow / 4)),
    } } : {}),
  });
  const formatReply = api => {
    // Keep the established voice direction contract for the built-in remote services.
    api.on('before_provider_request', event => {
      if (connection.config.source === 'local') {
        const payload = {...event.payload, temperature: 0};
        // At Pi's one-token floor, let the local inference server budget the reply from its actual tokenizer.
        if (payload.max_tokens === 1) delete payload.max_tokens;
        return payload;
      }
      if (connection.config.source !== 'preset') return;
      const payload = event.payload;
      if (connection.model.api === 'openai-responses') {
        return {...payload, text: {...payload.text, format: replyFormat}};
      }
    });
  };
  const prompt = persona();
  const instructions = !background && connection.config.source === 'local'
    ? prompt + '\n\n处理工具任务时遵循用户指定的输出格式。用户要求读文件或复核时，每一轮先调用 read 获取磁盘上的最新内容。若用户要求只回复文件内容、代码或编号，逐字复制本轮工具结果中的完整值，保留前缀、大小写和标点，直接结束回复。角色语气用于未指定输出格式的对话。'
    : prompt;
  const loader = new DefaultResourceLoader({
    cwd, agentDir, settingsManager: settings, noExtensions: true, noSkills: true, noThemes: true,
    noPromptTemplates: true, noContextFiles: true, appendSystemPrompt: [instructions],
    extensionFactories: [formatReply],
  });
  await loader.reload();
  const customTools = definitions.map(({function: tool}) => ({
    name: tool.name, label: tool.name, description: tool.description, parameters: tool.parameters,
    async execute(_id, args) {
      const result = await execute(tool.name, args, {background});
      return { content: [{type: 'text', text: JSON.stringify(result ?? null)}], details: {} };
    },
  }));
  const sessionManager = background ? SessionManager.inMemory(cwd) : SessionManager.continueRecent(cwd, join(agentDir, 'sessions'));
  const {session} = await createAgentSession({
    cwd, agentDir, modelRuntime: connection.runtime, model: connection.model, thinkingLevel: 'off',
    resourceLoader: loader, settingsManager: settings, sessionManager,
    tools: [...(background ? [] : ['read', 'ls', 'find', 'grep', 'edit', 'write', process.platform === 'win32' ? 'powershell' : 'bash']), ...customTools.map(tool => tool.name)],
    customTools,
  });
  await session.bindExtensions({});
  return {
    async reply(text) {
      let message;
      const unsubscribe = session.subscribe(event => {
        if (event.type === 'message_end' && event.message.role === 'assistant') message = event.message;
      });
      try { await session.prompt(text); } finally { unsubscribe(); }
      if (!message) throw Error('模型没有返回回复，请检查模型设置');
      if (message.stopReason === 'length') throw Error('模型输出空间不足，请缩短输入或选择上下文更大的模型');
      if (message.stopReason === 'error' || message.stopReason === 'aborted') {
        throw connectionError(new Error(message.errorMessage || '模型请求失败'));
      }
      const answer = message.content.filter(part => part.type === 'text').map(part => part.text).join('').trim();
      if (!answer) throw Error('模型没有返回回复文字');
      try { return parseReply(answer); } catch { return {text: answer, tone: undefined}; }
    },
    async close() { if (session.isStreaming) await session.abort(); session.dispose(); },
  };
}
