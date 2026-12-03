const $ = id => document.getElementById(id);
const {invoke} = window.__TAURI__.core;
const {listen} = window.__TAURI__.event;
let data, tab = 'online', busy = false, requestVersion = 0, keyOrigin = '';
let localChosen = false, preferredModel = '', localKeyOrigin = '';
const controls = $('controls');
const keyLabel = document.querySelector('label[for="key"]');
const originOf = raw => { try { const origin = new URL(raw).origin; return origin === 'null' ? '' : origin; } catch { return ''; } };
const messageOf = error => String(error?.message || error);
function feedback(text = '', error = false) {
  $('feedback').textContent = text;
  $('feedback').hidden = !text;
  $('feedback').dataset.error = error;
}
function clearErrors() {
  feedback();
  for (const id of ['key', 'url', 'model']) {
    $(id).removeAttribute('aria-invalid'); $(id+'-error').hidden = true;
  }
}
function showError(error) {
  const text = messageOf(error);
  const id = /API Key|密钥/.test(text) ? 'key' : /未找到模型|模型 ID|工具调用/.test(text) ? 'model' : /地址|Base URL/.test(text) ? 'url' : '';
  if (!id || tab !== 'online' || $('provider').value === 'existing' || $('provider').value === 'saved') {
    feedback(text, true);
    return;
  }
  if (id !== 'key') $('advanced').open = true;
  $(id+'-error').textContent = text;
  $(id+'-error').hidden = false;
  $(id).setAttribute('aria-invalid','true');
  $(id).focus();
}
function updateButton() {
  const button = $('start');
  button.textContent = busy ? '正在验证…' : '验证并开始';
  button.disabled = !data || busy || (tab === 'local' && !$('local-model').value);
}
function selectTab(next) {
  if (busy || !data) return;
  tab = next;
  requestVersion++;
  clearErrors();
  for (const name of ['online','local']) {
    const current = next === name;
    $(name).hidden = !current;
    $(name+'-tab').setAttribute('aria-selected', String(current));
    $(name+'-tab').tabIndex = current ? 0 : -1;
  }
  updateButton();
  if (tab === 'local') refreshLocal(!localChosen);
}
for (const name of ['online','local']) {
  $(name+'-tab').onclick = () => selectTab(name);
  $(name+'-tab').onkeydown = event => {
    if (['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      selectTab(name === 'online' ? 'local' : 'online');
      $(tab+'-tab').focus();
    }
  };
}
function selectProvider() {
  requestVersion++;
  clearErrors();
  const value = $('provider').value;
  const connection = data[value] || data.presets.find(p => p.provider === value);
  const reusable = ['existing','saved'].includes(value);
  $('detected').hidden = true;
  $('key-field').hidden = reusable;
  $('key').value = '';
  $('key').type = 'password';
  $('reveal').setAttribute('aria-pressed','false');
  $('reveal').setAttribute('aria-label','显示密钥');
  $('url').value = connection?.baseUrl || '';
  $('model').value = connection?.model || '';
  $('models').replaceChildren();
  $('advanced').hidden = reusable;
  $('advanced').open = value === 'custom';
  $('advanced').querySelector('summary').hidden = value === 'custom';
  const urlField = $('url-field');
  if (value === 'custom') $('online').insertBefore(urlField, $('key-field'));
  else $('advanced').querySelector('summary').after(urlField);
  $('get-key').hidden = !connection?.keyUrl;
  keyOrigin = originOf($('url').value);
  updateKeyLabel();
}
function updateKeyLabel() {
  const origin = originOf($('url').value);
  const hostname = origin && new URL(origin).hostname;
  const localEndpoint = hostname === 'localhost' || hostname === '[::1]' || /^127\./.test(hostname);
  keyLabel.textContent = $('provider').value === 'custom' && localEndpoint ? 'API Key（本机可留空）' : 'API Key';
}
function payload() {
  const id = $('provider').value;
  if (id === 'existing' || id === 'saved') return {...data[id],source:id};
  return {source:id === 'custom' ? 'custom' : 'preset',provider:id,
    apiKey:$('key').value.trim(),baseUrl:$('url').value.trim(),model:$('model').value.trim()};
}
function localPayload() {
  const provider = $('local-provider').value, baseUrl = $('local-url').value.trim();
  const saved = data.saved;
  return {source:'local', provider, baseUrl, model:$('local-model').value, apiKey:$('local-key').value.trim(),
    reuseLocalKey: Boolean(data.savedHasKey && saved?.source === 'local' && provider === saved.provider &&
      originOf(baseUrl) && originOf(baseUrl) === originOf(saved.baseUrl))};
}
function setLocalProvider(provider) {
  const service = data.localProviders.find(item => item.provider === provider);
  const saved = data.saved?.source === 'local' && data.saved.provider === provider ? data.saved : null;
  $('local-provider').value = provider;
  $('get-local-app').textContent = '下载 ' + service.label + ' ↗';
  $('local-url').value = saved?.baseUrl || service.baseUrl;
  $('local-key').value = '';
  $('local-key').placeholder = saved && data.savedHasKey ? '已保存密钥' : '';
  localKeyOrigin = originOf($('local-url').value);
  preferredModel = saved?.model || '';
  $('local-advanced').open = false;
}
function resetLocalList(label, status = '') {
  const select = $('local-model');
  select.replaceChildren(new Option(label, ''));
  select.disabled = true;
  $('local-status').textContent = status;
  updateButton();
}
async function refreshLocal(detect = false) {
  const version = ++requestVersion;
  const input = localPayload();
  const wanted = $('local-model').value || preferredModel;
  resetLocalList('正在读取模型…');
  $('refresh-local').disabled = true;
  feedback();
  try {
    const inputs = [input];
    if (detect) for (const service of data.localProviders) {
      if (service.provider !== input.provider) inputs.push({source:'local', provider:service.provider, baseUrl:service.baseUrl});
    }
    const results = await Promise.all(inputs.map(input => invoke('discover_local', {input})));
    if (version !== requestVersion) return;
    const statusOrder = ['ready','empty','auth'];
    const best = statusOrder.map(status => results.findIndex(result => result.status === status)).find(i => i >= 0) ?? 0;
    if (best) setLocalProvider(inputs[best].provider);
    const {status, models} = results[best];
    const service = data.localProviders.find(item => item.provider === inputs[best].provider);
    if (status === 'ready') {
      const menu = $('local-model');
      menu.replaceChildren(...models.map(model => new Option(model.id, model.id)));
      const previous = best ? preferredModel : wanted;
      if (previous && models.some(model => model.id === previous)) menu.value = previous;
      else if (models.length > 1 || previous) {
        menu.add(new Option('请选择模型', '', true, true), 0);
        if (previous) $('local-status').textContent = '原来选择的模型已移除，请重新选择。';
      }
      menu.disabled = false;
      updateButton();
      return;
    }
    if (status === 'auth') $('local-advanced').open = true;
    const hint = status === 'empty' ? '在 ' + service.label + ' 中下载支持工具调用的对话模型，再点「刷新模型」。' :
      status === 'auth' ? '请在连接设置中填写此服务的 API Key，再刷新模型。' :
      status === 'incompatible' ? '这个端口没有提供 ' + service.label + ' 的模型列表，请检查连接设置。' :
      service.provider === 'ollama' ? '打开 Ollama，等待本地服务启动，再刷新模型。' : '打开 LM Studio，在 Developer 页启动本地服务，再刷新模型。';
    resetLocalList(status === 'empty' ? '尚无本地对话模型' : status === 'auth' ? '服务需要密钥' : '服务未连接', hint);
  } catch (error) {
    if (version === requestVersion) resetLocalList('未能读取模型', messageOf(error));
  } finally {
    if (version === requestVersion) $('refresh-local').disabled = false;
  }
}
$('local-provider').onchange = () => {
  localChosen = true;
  setLocalProvider($('local-provider').value);
  resetLocalList('正在读取模型…');
  refreshLocal();
};
$('local-url').oninput = $('local-key').oninput = () => {
  localChosen = true;
  ++requestVersion;
  const origin = originOf($('local-url').value);
  if (localKeyOrigin !== origin) $('local-key').value = '';
  localKeyOrigin = origin;
  $('local-key').placeholder = localPayload().reuseLocalKey ? '已保存密钥' : '';
  $('refresh-local').disabled = false;
  feedback();
  resetLocalList('请刷新模型');
};
$('local-model').onchange = () => { preferredModel = $('local-model').value; localChosen = true; feedback(); updateButton(); };
$('refresh-local').onclick = () => { localChosen = true; refreshLocal(); };
$('get-local-app').onclick = () => invoke('open_provider_page', {provider:$('local-provider').value}).catch(showError);
$('provider').onchange = selectProvider;
$('url').oninput = () => {
  requestVersion++;
  if ($('key').value && originOf($('url').value) !== keyOrigin) $('key').value = '';
  keyOrigin = originOf($('url').value);
  updateKeyLabel();
  const preset = data.presets.find(p => p.provider === $('provider').value);
  $('get-key').hidden = !preset || keyOrigin !== originOf(preset.baseUrl);
  $('models').replaceChildren();
  clearErrors();
};
$('key').oninput = () => { keyOrigin = originOf($('url').value); requestVersion++; clearErrors(); };
$('model').oninput = () => {clearErrors();};
$('reveal').onclick = () => {
  const show = $('key').type === 'password';
  $('key').type = show ? 'text' : 'password';
  $('reveal').setAttribute('aria-pressed', String(show));
  $('reveal').setAttribute('aria-label', show ? '隐藏密钥' : '显示密钥');
};
$('get-key').onclick = () => invoke('open_provider_page',{provider:$('provider').value}).catch(showError);
$('get-models').onclick = async () => {
  const version = ++requestVersion;
  $('get-models').disabled = true; clearErrors();
  try {
    const models = await invoke('list_models',{input:payload()});
    if (version !== requestVersion) return;
    $('models').replaceChildren(...models.map(model => new Option(model,model)));
    if (!models.length) throw Error('服务未提供模型列表，请手动填写模型 ID');
    if (!$('model').value || !models.includes($('model').value)) $('model').value = models[0];
    $('model').focus();
    feedback('已获取 ' + models.length + ' 个模型');
  } catch (error) { if (version === requestVersion) showError(error); }
  finally { $('get-models').disabled = false; }
};
async function validate(input) {
  busy = true;
  controls.disabled = true; clearErrors(); updateButton();
  try {
    await invoke('validate_connection',{input});
    $('key').value = '';
    $('local-key').value = '';
  } catch (error) {
    controls.disabled = false;
    showError(error);
  } finally {
    busy = false; controls.disabled = false; updateButton();
  }
}
$('model-form').onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  clearErrors();
  if (tab === 'online') return validate(payload());
  if ($('local-model').value) await validate(localPayload());
};
const audio = $('sample'), preview = $('preview');
function previewState(playing) {
  preview.setAttribute('aria-pressed', String(playing));
  preview.querySelector('span').textContent = playing ? '停止试听' : '试听胖鲸娘的声音';
}
preview.onclick = async () => {
  $('preview-status').textContent = '';
  if (!audio.paused) { audio.pause(); audio.currentTime = 0; return; }
  try { await audio.play(); } catch { $('preview-status').textContent = '试听未能播放，请重试'; }
};
audio.onplaying = () => previewState(true);
audio.onpause = audio.onended = () => previewState(false);
async function load() {
  $('retry-setup').hidden = true;
  try {
    data = await invoke('get_onboarding');
    $('provider').replaceChildren();
    for (const [value,label] of [['saved','使用当前配置'],['existing','使用已有 Pi 配置']]) {
      if (data[value] && data[value].source !== 'local') $('provider').add(new Option(label + ' · ' + data[value].model,value));
    }
    for (const preset of data.presets) $('provider').add(new Option(preset.label,preset.provider));
    $('provider').add(new Option('自定义兼容接口','custom'));
    selectProvider();
    $('local-provider').replaceChildren(...data.localProviders.map(item => new Option(item.label, item.provider)));
    const savedLocal = data.saved?.source === 'local' && data.localProviders.some(item => item.provider === data.saved.provider);
    localChosen = Boolean(savedLocal);
    $('local-migration').hidden = data.saved?.source !== 'local' || savedLocal;
    setLocalProvider(savedLocal ? data.saved.provider : data.localProviders[0].provider);
    resetLocalList('请选择模型');
    selectTab(data.saved?.source === 'local' ? 'local' : 'online');
    controls.disabled = false; updateButton();
    if (!data.saved && !data.existing) $('key').focus();
  } catch (error) {
    feedback(messageOf(error),true); $('retry-setup').hidden = false;
  }
}
$('retry-setup').onclick = load;
await listen('refresh-onboarding', load);
await load();
