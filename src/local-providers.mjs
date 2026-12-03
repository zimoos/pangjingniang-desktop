export const localProviders = [
  {provider: 'ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1'},
  {provider: 'lmstudio', label: 'LM Studio', baseUrl: 'http://127.0.0.1:1234/v1'},
];

export function isLoopback(hostname) {
  return hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);
}

function localEndpoint(input) {
  const service = localProviders.find(item => item.provider === input.provider);
  if (!service) throw Error('请选择 Ollama 或 LM Studio 并重新连接本地模型');
  const url = URL.parse(String(input.baseUrl || service.baseUrl).trim());
  if (!url || !isLoopback(url.hostname) || !['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || url.search || url.hash || !/^\/(v1\/?)?$/.test(url.pathname)) {
    throw Error('请填写本机服务地址，例如 ' + service.baseUrl);
  }
  const apiKey = String(input.apiKey || '').trim();
  if (/[\r\n]/.test(apiKey)) throw Error('API Key 格式无效');
  return {service, origin: url.origin, apiKey};
}

async function metadata(target, path, body) {
  const headers = target.apiKey ? {Authorization: 'Bearer ' + target.apiKey} : {};
  const options = {headers, redirect: 'error', signal: AbortSignal.timeout(3500)};
  if (body) {
    options.method = 'POST';
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(target.origin + path, options);
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(Error('本机服务返回 ' + response.status), {status: response.status});
  }
  return response.json();
}

function catalogEntries(target, body, legacy) {
  const models = new Map();
  function add(id, contextWindow) {
    if (typeof id !== 'string' || !id.trim() || id.length > 256 || /[\r\n]/.test(id)) return;
    models.set(id, {id, contextWindow: Number.isSafeInteger(contextWindow) && contextWindow > 0 ? contextWindow : null});
  }
  const rows = legacy ? body?.data : body?.models;
  if (!Array.isArray(rows)) throw Error('模型列表格式不匹配');
  for (const row of rows) {
    if (!row) continue;
    if (target.service.provider === 'ollama') {
      const id = row.name ?? row.model;
      if (row.remote_model || row.remote_host || /(?:-|:)cloud(?::latest)?$/i.test(id)) continue;
      if (/embed|bert/i.test([id, row.details?.family, ...(row.details?.families || [])].join(' '))) continue;
      add(id);
    } else if (row.type === 'llm' || (legacy && row.type === 'vlm')) {
      if (legacy) add(row.id, row.loaded_context_length);
      else if (row.loaded_instances?.length) {
        for (const instance of row.loaded_instances) add(instance.id, instance.config?.context_length);
      } else add(row.key);
    }
  }
  return [...models.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// Discovery only reads the provider's catalog. No model is loaded or downloaded here.
export async function discoverLocal(input) {
  const target = localEndpoint(input);
  const ollama = target.service.provider === 'ollama';
  let legacy = false;
  try {
    let body;
    try { body = await metadata(target, ollama ? '/api/tags' : '/api/v1/models'); }
    catch (error) {
      if (ollama || error.status !== 404) throw error;
      legacy = true;
      body = await metadata(target, '/api/v0/models');
    }
    const models = catalogEntries(target, body, legacy);
    return {status: models.length ? 'ready' : 'empty', models};
  } catch (error) {
    const status = [401, 403].includes(error.status) ? 'auth' :
      error.cause || ['TypeError', 'TimeoutError', 'AbortError'].includes(error.name) ? 'offline' : 'incompatible';
    return {status, models: []};
  }
}

export async function resolveLocal(input) {
  const target = localEndpoint(input);
  const {status, models} = await discoverLocal(input);
  const label = target.service.label;
  if (status === 'offline') throw Error('无法连接 ' + label + '，请启动本地服务并检查地址');
  if (status === 'auth') throw Error(label + ' 拒绝访问，请检查本地服务的 API Key');
  if (status === 'incompatible') throw Error('此地址未提供 ' + label + ' 的模型列表，请检查服务和端口');
  const selected = models.find(row => row.id === input.model);
  if (!selected) throw Error('当前模型列表中找不到所选模型，请在 ' + label + ' 中准备模型并刷新列表');
  let contextWindow = selected.contextWindow;
  if (target.service.provider === 'ollama') {
    // Older Ollama catalogs omit capabilities and cloud origins. Check the chosen model before inference.
    const info = await metadata(target, '/api/show', {model: selected.id}).catch(() => { throw Error('无法读取 Ollama 模型信息，请刷新模型列表'); });
    if (info.remote_model || info.remote_host) throw Error('请选择已下载到本机的 Ollama 模型');
    if (Array.isArray(info.capabilities) && !info.capabilities.includes('tools')) throw Error('此 Ollama 模型不支持工具调用，请选择其他模型');
    const running = await metadata(target, '/api/ps').catch(() => null);
    contextWindow = running?.models?.find(row => row.name === selected.id || row.model === selected.id)?.context_length;
  }
  return {
    config: {source: 'local', provider: target.service.provider, baseUrl: target.origin + '/v1', model: selected.id},
    apiKey: target.apiKey,
    contextWindow: Number.isSafeInteger(contextWindow) && contextWindow > 0 ? contextWindow : 16384,
  };
}
