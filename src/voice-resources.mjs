import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadVerified, extractArchive, findBinary } from './download.mjs';

const run = promisify(execFile);
const configDir = fileURLToPath(new URL('../config/voice-runtime/', import.meta.url));
const mlxCommit = 'f1818ec44da33302701718e5fb15267ce1cf5e4f';
const mlEngine = {size:1025541,sha256:'2aca992f3f18baedd1522322291ffa19c34c88e2d17e8be9d90ae2cd123fa61b',
  urls:['https://codeload.github.com/Shoofio/breeze-tts2-fast-streaming-api/tar.gz/'+mlxCommit]};
const uvEngine = {size:14648604,sha256:'d905e1a64548255c3ed1235fc933e5f7d0d5b7351d2b458c715d47577fe1412c',
  urls:['https://github.com/astral-sh/uv/releases/download/0.13.12/uv-aarch64-apple-darwin.tar.gz']};
const winEngine = {size:72930161,sha256:'63fb117e5c6b04e33ac513d6ca80c621d01bdbdebcf7a8486f872d181ae3c88f',
  urls:['https://github.com/HoppouAI/Breeze-TTS-2.cpp/releases/download/v0.1.7/breeze-tts-2-v0.1.7-windows-x64-vulkan.zip']};

async function unpack(root, name, artifact, {signal,strip = false,beforeDownload} = {}) {
  const directory = join(root,name);
  if (existsSync(directory)) return directory;
  const archive = await downloadVerified(join(root,name + (name.startsWith('windows')?'.zip':'.tar.gz')),artifact,{signal,beforeDownload});
  const stage = await mkdtemp(join(root,'voice-stage-'));
  try {
    await extractArchive(archive,stage,{signal,strip});
    await rename(stage,directory);
  } finally { await rm(stage,{recursive:true,force:true}); }
  return directory;
}

async function modelFiles(root, spec, notify, options) {
  for (const artifact of spec.files) {
    const urls = ['https://huggingface.co','https://hf-mirror.com'].map(host => host + '/' + spec.repo + '/resolve/' + spec.revision + '/' + artifact.file);
    notify('正在准备 ' + artifact.file);
    await downloadVerified(join(root,artifact.file),{...artifact,urls},options);
  }
}

// Reuse an existing verified Voxa installation on upgrade. Fresh installations live entirely in app data.
export async function prepareVoiceResources(dataDir, notify = () => {}, signal, allowDownload = false) {
  const resources = JSON.parse(await readFile(join(configDir,'models.json'),'utf8'));
  const windows = process.platform === 'win32' && process.arch === 'x64';
  if (!windows && !(process.platform === 'darwin' && process.arch === 'arm64')) throw Error('此版本本地语音支持 Apple 芯片 Mac 和 Windows x64');
  const winWeights = {file:'breeze-tts-2-q8_0.gguf',size:3568844480,sha256:'a02bcc4b69b0601032727f8040c4942149b1b73aa0f69022fe5aaa6a8f0ef879'};
  const shared = resources.mlx.files.filter(f => f.file.startsWith('audio_tokenizer/') || ['LICENSE','NOTICE'].includes(f.file));
  const total = [...resources.asr.files, ...(windows ? [winWeights, ...shared] : resources.mlx.files)].reduce((sum, file) => sum + file.size, 0);
  const beforeDownload = () => {
    if (!allowDownload) throw Error('语音下载确认｜完整语音模型约 ' + (total / 1e9).toFixed(1) + ' GB，另需运行环境。已就绪的资源会直接复用。');
  };
  const transfer = {signal,beforeDownload};
  const root = join(dataDir,'voice-runtime');
  await mkdir(root,{recursive:true});
  const legacySpeech = join(homedir(),'dev/agent-voice-kit/models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17');
  const modelDir = resources.asr.files.every(f => existsSync(join(legacySpeech,f.file))) ? legacySpeech : join(root,'sensevoice');
  if (modelDir !== legacySpeech) await modelFiles(modelDir,resources.asr,notify,transfer);
  if (process.platform === 'darwin' && process.arch === 'arm64') {
    const legacy = join(homedir(),'dev/voxa/data/breeze-tts');
    if (existsSync(join(legacy,'runtime/.venv/bin/python')) && existsSync(join(legacy,'model-8bit/model.safetensors'))) {
      return {modelDir,ttsRuntime:join(legacy,'runtime'),ttsModel:join(legacy,'model-8bit')};
    }
    notify('正在安装胖鲸娘语音运行时');
    const runtime = await unpack(root,'mlx-'+mlxCommit.slice(0,12),mlEngine,{strip:true,...transfer});
    const marker = join(runtime,'.voxa-environment-v1');
    if (!existsSync(marker) || !existsSync(join(runtime,'.venv/bin/python'))) {
      beforeDownload();
      const uvDir = await unpack(root,'uv-0.13.12',uvEngine,{strip:true,...transfer});
      const uv = join(uvDir,'uv');
      const options = {cwd:runtime,signal,windowsHide:true,maxBuffer:16*1024*1024,
        env:{...process.env, UV_PYTHON_INSTALL_DIR:join(root,'python'), UV_HTTP_TIMEOUT:'90', UV_CONCURRENT_DOWNLOADS:'4'}};
      try {
        await run(uv,['venv','--python','3.12.11','--managed-python','--allow-existing','.venv'],options);
        const args = ['pip','sync','--python',join(runtime,'.venv/bin/python'),join(configDir,'requirements-macos.txt')];
        try { await run(uv,args,options); }
        catch {
          signal?.throwIfAborted();
          notify('正在从备用软件源安装语音依赖');
          await run(uv,[...args,'--default-index','https://pypi.tuna.tsinghua.edu.cn/simple'],options);
        }
      } catch (error) { throw Error('语音依赖安装失败，请检查网络后再次开启语音',{cause:error}); }
      await writeFile(marker,mlxCommit);
    }
    const ttsModel = join(root,'Breeze-TTS-2-mlx-8bit');
    await modelFiles(ttsModel,resources.mlx,notify,transfer);
    return {modelDir,ttsRuntime:runtime,ttsModel};
  }
  if (windows) {
    notify('正在安装胖鲸娘语音运行时');
    const directory = await unpack(root,'windows-breeze-0.1.7',winEngine,transfer);
    const ttsExecutable = await findBinary(directory,'breeze-server.exe');
    if (!ttsExecutable) throw Error('语音运行时缺少 breeze-server.exe');
    const weights = join(root,'Breeze-TTS-2-q8');
    await modelFiles(weights,{repo:'HoppouAI/Breeze-TTS-2.cpp',revision:'e4fae6493ffb8bbeacc402d1b36f18dfa18fc8d5',files:[winWeights]},notify,transfer);
    await modelFiles(weights,{...resources.mlx,files:shared},notify,transfer);
    return {modelDir,ttsExecutable,ttsModel:join(weights,winWeights.file)};
  }
  throw Error('此版本本地语音支持 Apple 芯片 Mac 和 Windows x64');
}
