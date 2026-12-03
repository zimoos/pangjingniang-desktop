import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { InMemoryCredentialStore } from '@earendil-works/pi-ai';
import { createHash } from 'node:crypto';
import { getAgentDir, ModelRuntime } from '@earendil-works/pi-coding-agent';
import { isLoopback, resolveLocal } from './local-providers.mjs';

export const presets = [
  { provider: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { provider: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', keyUrl: 'https://platform.openai.com/api-keys' },
];

const customProviderId = 'pangjingniang-connection';

export function endpoint(input, requireModel = true) {
  const preset = input.source === 'preset' ? presets.find(p => p.provider === input.provider) : undefined;
  if (input.source !== 'custom' && (input.source !== 'preset' || !preset)) throw Error('请选择服务商');
  let url;
  try { url = new URL(String(input.baseUrl || preset?.baseUrl || '').trim()); }
  catch { throw Error('接口地址无效，请填写完整的 Base URL'); }
  if (url.username || url.password || url.search || url.hash) throw Error('接口地址不能包含账号、密钥、查询参数或片段');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback(url.hostname))) {
    throw Error('接口地址需要使用 HTTPS，本机服务可使用 HTTP');
  }
  const apiKey = String(input.apiKey || '').trim();
  if (!apiKey && !isLoopback(url.hostname)) throw Error('请填写 API Key');
  if (/[\r\n]/.test(apiKey)) throw Error('API Key 格式无效');
  const model = String(input.model || preset?.model || '').trim();
  if (requireModel && (!model || model.length > 256 || /[\r\n]/.test(model))) throw Error('请选择或填写模型 ID');
  url.pathname = url.pathname.replace(/\/(chat\/completions|responses|models)\/?$/, '').replace(/\/+$/, '');
  const config = { source: input.source, provider: preset?.provider || 'custom', model, baseUrl: url.href.replace(/\/+$/, '') };
  return { config, apiKey };
}

// Keep provider response bodies, auth headers and URL parameters out of UI and logs.
export function connectionError(error) {
  const detail = String(error?.message ?? error);
  if (/401|403|unauthori[sz]ed|authenticat|invalid.api.key|credential/i.test(detail)) return Error('API Key 未通过验证，请检查密钥及模型访问权限');
  if (/402|余额|insufficient.balance|billing/i.test(detail)) return Error('服务商账户余额不足，请检查余额');
  if (/429|quota|rate limit/i.test(detail)) return Error('服务商额度或频率受限，请稍后重试或检查额度');
  if (/context.length|context.window|context.size|exceed.{0,40}context|n_ctx/i.test(detail)) return Error('模型上下文不足，请在模型服务中调大上下文或缩短对话');
  if (/model.not.found|unknown model|no such model|404/i.test(detail)) return Error('未找到模型或接口，请检查模型 ID 和接口地址');
  if (/tool|function.call/i.test(detail)) return Error('模型未完成工具调用，请选择支持工具调用的模型');
  if (/abort|timeout|timed out/i.test(detail)) return Error('连接超时，请检查接口地址或网络后重试');
  if (/400|422/.test(detail)) return Error('模型拒绝了工具请求，请检查模型和接口兼容性');
  return Error('无法连接模型服务，请检查接口地址、网络和模型状态');
}

export async function listModels(input) {
  const {config, apiKey} = endpoint(input, false);
  let response;
  try {
    response = await fetch(config.baseUrl + '/models', {
      headers: apiKey ? {Authorization: 'Bearer ' + apiKey} : {},
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) { await response.body?.cancel(); throw Error(String(response.status)); }
    const body = await response.json();
    if (!Array.isArray(body.data)) throw Error('404');
    return [...new Set(body.data.map(x => x?.id).filter(x => typeof x === 'string' && x.length <= 256))].sort();
  } catch (error) { throw connectionError(error); }
}

function piFile(directory, filename) {
  try { return JSON.parse(readFileSync(join(directory, filename), 'utf8')); }
  catch { return {}; }
}

export async function existingConnection(selection) {
  const dir = getAgentDir();
  const settings = piFile(dir, 'settings.json');
  // The SDK also sees ambient provider credentials. Only offer connections explicitly configured in Pi.
  const providers = new Set([
    settings.defaultProvider,
    ...Object.keys(piFile(dir,'auth.json')),
    ...Object.keys(piFile(dir,'models.json').providers || {}),
  ].filter(Boolean));
  if (!providers.size || (selection && !providers.has(selection.provider))) return null;
  const runtime = await ModelRuntime.create({authPath: join(dir,'auth.json'), modelsPath: join(dir,'models.json'), allowModelNetwork:false});
  const candidates = selection ? [selection.provider] : [...providers];
  for (const provider of candidates) {
    const available = await runtime.getAvailable(provider);
    const id = selection?.model ?? (settings.defaultProvider === provider && settings.defaultModel);
    const model = available.find(entry => entry.id === id) ?? (!selection ? available[0] : null);
    if (!model) continue;
    const baseUrl = URL.canParse(model.baseUrl) ? new URL(model.baseUrl).origin : '';
    const endpointId = createHash('sha256').update(model.baseUrl || provider).digest('hex');
    const config = {source:'existing', provider:model.provider, model:model.id, baseUrl, endpointId};
    return {config, model, runtime};
  }
  return null;
}

export async function modelConnection(input) {
  if (input.source === 'existing') {
    const connection = await existingConnection(input.model && input.provider ? input : undefined);
    if (!connection) throw Error('已有 Pi 模型连接不可用，请重新选择模型');
    if ((input.endpointId && input.endpointId !== connection.config.endpointId) || (input.baseUrl && input.baseUrl !== connection.config.baseUrl)) throw Error('已有 Pi 模型的接口地址已变更，请重新验证');
    return connection;
  }
  const local = input.source === 'local';
  const {config, apiKey, contextWindow} = local ? await resolveLocal(input) : endpoint(input);
  const runtime = await ModelRuntime.create({credentials:new InMemoryCredentialStore(), modelsPath:null, refreshOnCreate:false});
  const nativeModel = local ? undefined : runtime.getModel(config.provider, config.model);
  // Keep SDK defaults for official models only when the URL matches their official API.
  let model = nativeModel?.baseUrl.replace(/\/+$/, '') === config.baseUrl ? nativeModel : null;
  const deepseekResponses = config.provider === 'deepseek' && config.baseUrl === presets[0].baseUrl;
  if (!model || deepseekResponses) {
    runtime.registerProvider(customProviderId, {
      name: '胖鲸娘模型连接', baseUrl: config.baseUrl, api: deepseekResponses ? 'openai-responses' : 'openai-completions',
      models: [{
        id: config.model, name: config.model, reasoning: false, input: ['text'],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
        contextWindow: local ? contextWindow : 32768,
        maxTokens: local ? Math.min(2048, contextWindow) : 4096,
        compat: {supportsDeveloperRole: false, supportsStore: false, maxTokensField: 'max_tokens'},
      }],
    });
    model = runtime.getModel(customProviderId, config.model);
  }
  if (!model) throw Error('模型无法加载，请检查模型 ID');
  await runtime.setRuntimeApiKey(model.provider, apiKey || 'local');
  return {config, model, runtime};
}

export async function probeConnection({runtime, model, config}) {
  let result;
  try {
    result = await runtime.completeSimple(model, {
      messages: [{role: 'user', content: '请立即调用 check_connection 工具一次，不需要参数。', timestamp: Date.now()}],
      tools: [{name: 'check_connection', description: '检查是否能调用工具。此工具没有参数。', parameters: {
        type: 'object', properties: {}, required: [], additionalProperties: false,
      }}],
    }, {maxTokens: 256, reasoning: 'off', signal: AbortSignal.timeout(config?.source === 'local' ? 120000 : 60000),
      // Pi reserves 4096 tokens even for this one-line probe. Give small local contexts enough room to emit the call.
      ...(config?.source === 'local' ? {onPayload: payload => ({...payload, max_tokens:Math.min(256,model.maxTokens), temperature:0})} : {}),
    });
    if (result.stopReason === 'error' || result.stopReason === 'aborted') throw Error(result.errorMessage || result.stopReason);
  } catch (error) { throw connectionError(error); }
  if (!result.content.some(part => part.type === 'toolCall' && part.name === 'check_connection' && !part.argumentsError && Object.keys(part.arguments || {}).length === 0)) {
    if (config?.source === 'local' && model.contextWindow <= 8192) {
      throw Error('模型未完成工具调用，请在本地服务中调大上下文或选择支持工具调用的模型');
    }
    throw Error('模型未完成工具调用，请选择支持工具调用的模型');
  }
}
