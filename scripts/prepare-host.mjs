// Package the same Node ABI and locked production modules used to build on this OS.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, rm, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'src-tauri', 'resources', 'host');
await mkdir(target, {recursive:true});
for (const name of ['src', 'config', 'dist', 'runtime', 'node_modules']) {
  await rm(join(target, name), {recursive:true, force:true});
}
for (const name of ['src', 'config', 'package.json', 'package-lock.json']) {
  await cp(join(root, name), join(target, name), {recursive:true});
}
await mkdir(join(target, 'dist'), {recursive:true});
await cp(join(root, 'dist/superagent.mjs'), join(target, 'dist/superagent.mjs'));
const runtime = join(target, 'runtime');
await mkdir(runtime, {recursive:true});
await cp(process.execPath, join(runtime, process.platform === 'win32' ? 'node.exe' : 'node'));
const npmCli = process.env.npm_execpath;
if (!npmCli || !existsSync(npmCli)) throw Error('请通过 npm run desktop:build 打包');
execFileSync(process.execPath, [npmCli, 'ci', '--omit=dev', '--no-audit', '--no-fund'], {cwd:target, stdio:'inherit'});
// npm bin symlinks are developer conveniences; Tauri copies resources individually.
await rm(join(target, 'node_modules/.bin'), {recursive:true, force:true});
const nodeLicense = [join(root,'vendor/node',process.version+'-LICENSE'), join(dirname(process.execPath), 'LICENSE'), join(dirname(process.execPath), '../share/doc/node/LICENSE')].find(existsSync);
if (nodeLicense) {
  await cp(nodeLicense, join(runtime, 'NODE-LICENSE'));
} else {
  execFileSync('curl', ['--fail','--silent','--show-error','--location','--retry','3','--output',join(runtime,'NODE-LICENSE'),
    'https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE'], {stdio:'inherit'});
}
const installed = JSON.parse(await readFile(join(target, 'node_modules/@earendil-works/pi-coding-agent/package.json'), 'utf8'));
console.log('桌面运行时已就绪，Node', process.version, 'Pi', installed.version);
