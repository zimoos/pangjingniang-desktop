import { createInterface } from 'node:readline';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { existingConnection, listModels, modelConnection, presets, probeConnection } from './model-connection.mjs';
import { discoverLocal, localProviders } from './local-providers.mjs';

export function createDesktopHost({dataDir, send}) {
  let backend, initialized;
  const getBackend = async () => {
    if (!initialized) {
      initialized = import('./backend.mjs').then(({createBackend}) => createBackend({dataDir, send}))
        .then(result => backend = result).catch(error => { initialized = undefined; throw error; });
    }
    return initialized;
  };
  return {
    async request(method, input = {}) {
      switch (method) {
        case 'get_onboarding': {
          const existing = await existingConnection().catch(() => null);
          return {existing: existing?.config ?? null, saved: null, presets, localProviders};
        }
        case 'list_models': return listModels(input);
        case 'discover_local': return discoverLocal(input);
        case 'validate_connection': {
          const connection = await modelConnection(input);
          await probeConnection(connection);
          return {config: connection.config};
        }
        case 'activate_connection': {
          const connection = await modelConnection({...input.config, apiKey: input.apiKey});
          await (await getBackend()).activate(connection);
          return {active:true};
        }
        default:
          if (!backend) throw Error('请先连接模型');
          return backend.request(method, input);
      }
    },
    async close() { await backend?.close(); },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  // stdout is the native host protocol. Reserve it exclusively for complete JSON records.
  const send = value => process.stdout.write(JSON.stringify(value) + '\n');
  console.log = console.info = (...args) => console.error(...args);
  const host = createDesktopHost({dataDir: process.env.PANGJINGNIANG_DATA_DIR || join(homedir(), '.pangjingniang'), send});
  const lines = createInterface({input: process.stdin, crlfDelay: Infinity});
  let closing = false;
  const close = async id => {
    if (closing) return;
    closing = true;
    try {
      await host.close();
      if (typeof id === 'number') {
        await new Promise(resolve => process.stdout.write(JSON.stringify({id, result: true}) + '\n', resolve));
      }
    } finally { process.exit(); }
  };
  lines.on('line', async line => {
    let id;
    try {
      const message = JSON.parse(line);
      id = message.id;
      if (message.method === 'shutdown') return close(id);
      send({id, result: await host.request(message.method, message.params) ?? null});
    } catch (error) { send({id, error: error.message || '操作失败'}); }
  });
  lines.once('close', close);
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
}
